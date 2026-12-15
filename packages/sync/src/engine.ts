import { randomUUID } from "node:crypto";
import { z } from "zod";
import { decryptSecret, logger, type KeyRing } from "@cumulo/core";
import { prisma, Prisma } from "@cumulo/db";
import {
  isProviderError,
  type DeltaChange,
  type NormalizedFile,
  type ProviderAccountContext,
  type ProviderRegistry,
  type Quota,
  type StorageProvider,
} from "@cumulo/providers";
import { refreshAccountToken } from "./token-refresh";

/**
 * Full metadata sync for one connected account, built to survive a large account.
 *
 * Sync never runs inside a user request for long. The **Sync now** action calls `startSyncRun`
 * (one QUEUED run row) and returns at once; a background task then calls `runSyncRun`, which walks
 * for at most `SYNC_MAX_FILES` files, `SYNC_MAX_PAGES` provider calls and `SYNC_MAX_DURATION_MS`.
 * When a walk stops early it returns `partial: true`:
 *
 *   - every row written so far stays and stays visible;
 *   - nothing is pruned, so no file disappears from the index because the walk stopped early;
 *   - a cursor is kept (`CloudAccount.walkCursor`: current folder, page token, how many items of
 *     that page were already handled, the folders still to visit, and when the walk started), so
 *     the next run continues from the same item instead of starting over.
 *
 * Only a walk that reaches the end clears the cursor and prunes rows stamped before the walk began.
 * A crash leaves the same state: the last saved cursor and a RUNNING run that the next start closes
 * as CANCELED. Only metadata is stored; no file content is fetched.
 */

const WRITE_BATCH_SIZE = 200;
const TOKEN_REFRESH_MARGIN_MS = 60_000;
const ERROR_TEXT_LIMIT = 300;
const PROGRESS_WRITE_INTERVAL_MS = 1_000;
/** A QUEUED or RUNNING run older than this is treated as abandoned (crash, deploy). */
const STALE_RUN_MS = 10 * 60 * 1000;

/** Walk sentinel for the account root. A provider folder id is never the string "root". */
const ROOT_WALK_ID = "root";
const CURSOR_VERSION = 1;

/** Budgets for one run, from the caller's environment. */
export interface SyncLimits {
  maxFiles: number;
  maxPages: number;
  maxDurationMs: number;
}

export interface SyncEngineOptions {
  providers: ProviderRegistry;
  keyRing: KeyRing;
  limits: SyncLimits;
}

export interface SyncEngine {
  startSyncRun(input: { userId: string; accountId: string }): Promise<StartSyncResult>;
  runSyncRun(input: { userId: string; accountId: string; runId: string }): Promise<SyncResult>;
}

/**
 * Builds the sync engine for one process (the web app or the worker). The caller passes the
 * provider registry, the token key ring and the run budgets; nothing here reads env or globals.
 */
export function createSyncEngine(options: SyncEngineOptions): SyncEngine {
  return {
    startSyncRun: (input) => startSyncRun(input),
    runSyncRun: (input) => runSyncRun(input, options),
  };
}

export interface SyncResult {
  filesSeen: number;
  filesChanged: number;
  filesDeleted: number;
  /** True when the run stopped at its file, page or time budget with work left. */
  partial: boolean;
}

export type StartSyncResult =
  | { started: true; runId: string }
  | { started: false; reason: "not_found" | "already_running" };

interface WalkCursor {
  version: number;
  /** Folder being paged right now, or the root sentinel. */
  current: string;
  /** Folders discovered but not started yet, in breadth-first order. */
  queue: string[];
  /** Page token that produces the page being handled; null means its first page. */
  pageToken: string | null;
  /** Items of that page already handled. The next run skips them. */
  skip: number;
  /** Start of the whole walk across all runs. Prune cut-off. */
  walkStartedAt: string;
}

const walkCursorSchema = z.object({
  version: z.literal(CURSOR_VERSION),
  current: z.string().min(1),
  queue: z.array(z.string()),
  pageToken: z.string().nullable(),
  skip: z.number().int().min(0),
  walkStartedAt: z.string().refine((value) => !Number.isNaN(Date.parse(value))),
});

interface KnownFile {
  id: string;
  path: string;
  depth: number;
  providerModifiedAt: Date | null;
}

interface WalkOutcome {
  filesSeen: number;
  filesChanged: number;
  partial: boolean;
  walkStartedAt: string;
}

interface AccountRow {
  id: string;
  provider: string;
  scopes: string[];
  accessTokenEnc: string | null;
  refreshTokenEnc: string | null;
  tokenExpiresAt: Date | null;
  walkCursor: Prisma.JsonValue | null;
  /** Delta token from the last full walk or delta run; null means "walk the tree next time". */
  syncCursor: string | null;
}

function safeErrorMessage(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  return text.slice(0, ERROR_TEXT_LIMIT);
}

function readWalkCursor(raw: Prisma.JsonValue | null): WalkCursor | null {
  const parsed = walkCursorSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

async function loadAccount(userId: string, accountId: string): Promise<AccountRow> {
  const account = await prisma.cloudAccount.findFirst({
    where: { id: accountId, userId },
    select: {
      id: true,
      provider: true,
      scopes: true,
      accessTokenEnc: true,
      refreshTokenEnc: true,
      tokenExpiresAt: true,
      walkCursor: true,
      syncCursor: true,
    },
  });
  if (!account) {
    throw new Error("Account not found for this user");
  }
  return account;
}

/**
 * Reserves one sync run without doing any provider work. The caller answers the request and then
 * calls `runSyncRun` in the background. Double clicks are ignored while a run is active: a
 * per-account Postgres advisory lock makes the check and the insert one atomic step.
 */
async function startSyncRun(input: {
  userId: string;
  accountId: string;
}): Promise<StartSyncResult> {
  return prisma.$transaction(async (tx): Promise<StartSyncResult> => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${input.accountId}))`;

    const account = await tx.cloudAccount.findFirst({
      where: { id: input.accountId, userId: input.userId },
      select: { id: true },
    });
    if (!account) return { started: false, reason: "not_found" };

    await tx.syncRun.updateMany({
      where: {
        accountId: account.id,
        status: { in: ["QUEUED", "RUNNING"] },
        createdAt: { lt: new Date(Date.now() - STALE_RUN_MS) },
      },
      data: { status: "CANCELED", finishedAt: new Date(), error: "Interrupted" },
    });

    const active = await tx.syncRun.findFirst({
      where: { accountId: account.id, status: { in: ["QUEUED", "RUNNING"] } },
      select: { id: true },
    });
    if (active) return { started: false, reason: "already_running" };

    const run = await tx.syncRun.create({
      data: { userId: input.userId, accountId: account.id, kind: "FULL", status: "QUEUED" },
      select: { id: true },
    });
    return { started: true, runId: run.id };
  });
}

/** Runs a QUEUED run created by `startSyncRun`. Safe to call from a background task or a worker. */
async function runSyncRun(
  input: { userId: string; accountId: string; runId: string },
  options: SyncEngineOptions,
): Promise<SyncResult> {
  const account = await loadAccount(input.userId, input.accountId);
  const claimed = await prisma.syncRun.updateMany({
    where: { id: input.runId, accountId: account.id, userId: input.userId, status: "QUEUED" },
    data: { status: "RUNNING", startedAt: new Date() },
  });
  if (claimed.count === 0) {
    throw new Error("Sync run is not queued");
  }
  // A delta cursor with no paused full walk means this run only asks the provider for changes.
  const kind = account.syncCursor !== null && account.walkCursor === null ? "DELTA" : "FULL";
  await prisma.syncRun.update({ where: { id: input.runId }, data: { kind } });
  return executeSync(account, input.userId, input.runId, options);
}

async function executeSync(
  account: AccountRow,
  userId: string,
  runId: string,
  options: SyncEngineOptions,
): Promise<SyncResult> {
  const provider = options.providers.get(account.provider);
  if (!provider) {
    await failRun(account.id, runId, "No provider adapter for this account", false);
    throw new Error("No provider adapter for this account");
  }

  const ring = options.keyRing;
  let accessToken = account.accessTokenEnc
    ? decryptSecret(account.accessTokenEnc, ring, account.id)
    : null;
  const refreshToken = account.refreshTokenEnc
    ? decryptSecret(account.refreshTokenEnc, ring, account.id)
    : null;

  if (!accessToken) {
    await failRun(account.id, runId, "Account has no access token", true);
    throw new Error("Account has no access token");
  }

  // Refresh shortly before expiry. The helper holds a per-account lock, so two runs for the same
  // account never send the same refresh token. A rejected token means the user must reconnect.
  const expiresSoon =
    account.tokenExpiresAt !== null &&
    account.tokenExpiresAt.getTime() - Date.now() < TOKEN_REFRESH_MARGIN_MS;
  if (expiresSoon && refreshToken) {
    const outcome = await refreshAccountToken({
      providers: options.providers,
      keyRing: ring,
      accountId: account.id,
    });
    if (
      outcome.status === "refreshed" ||
      outcome.status === "fresh" ||
      outcome.status === "no_refresh_token"
    ) {
      accessToken = outcome.accessToken;
    } else if (outcome.status === "reauth") {
      await failRun(account.id, runId, "Provider rejected the refresh token", true);
      throw new Error("Provider rejected the refresh token");
    } else {
      const message =
        outcome.status === "failed" ? outcome.message : "Account not found for this user";
      await failRun(account.id, runId, message, false);
      throw new Error(message);
    }
  }

  const walk: WalkCursor = readWalkCursor(account.walkCursor) ?? {
    version: CURSOR_VERSION,
    current: ROOT_WALK_ID,
    queue: [],
    pageToken: null,
    skip: 0,
    walkStartedAt: new Date().toISOString(),
  };

  const ctx: ProviderAccountContext = { accessToken };

  if (account.syncCursor !== null && account.walkCursor === null && provider.listDelta) {
    return runDelta({
      provider,
      ctx,
      userId,
      account,
      runId,
      cursor: account.syncCursor,
      limits: options.limits,
    });
  }

  try {
    const outcome = await walkAndIndex({
      provider,
      ctx,
      userId,
      accountId: account.id,
      runId,
      walk,
      maxPages: options.limits.maxPages,
      maxFiles: options.limits.maxFiles,
      maxDurationMs: options.limits.maxDurationMs,
    });

    if (outcome.partial) {
      await prisma.syncRun.update({
        where: { id: runId },
        data: {
          status: "PARTIAL",
          filesSeen: outcome.filesSeen,
          filesChanged: outcome.filesChanged,
          finishedAt: new Date(),
          error: `Paused at the run budget after ${outcome.filesSeen} files`,
        },
      });
      return {
        filesSeen: outcome.filesSeen,
        filesChanged: outcome.filesChanged,
        filesDeleted: 0,
        partial: true,
      };
    }

    // The walk reached the end: rows the walk did not touch are gone from the provider.
    const pruned = await prisma.file.deleteMany({
      where: {
        userId,
        accountId: account.id,
        syncedAt: { lt: new Date(outcome.walkStartedAt) },
      },
    });

    // Store a "changes from now" token so the next run can use delta sync.
    const baseline = await readDeltaBaseline(provider, ctx);
    const quota = await readQuota(provider, ctx, account.id);
    await prisma.cloudAccount.update({
      where: { id: account.id },
      data: {
        ...quotaFields(quota),
        ...(baseline ? { syncCursor: baseline } : {}),
        lastFullSyncAt: new Date(),
        syncError: null,
        status: "ACTIVE",
      },
    });

    await prisma.syncRun.update({
      where: { id: runId },
      data: {
        status: "SUCCEEDED",
        filesSeen: outcome.filesSeen,
        filesChanged: outcome.filesChanged,
        filesDeleted: pruned.count,
        finishedAt: new Date(),
      },
    });

    return {
      filesSeen: outcome.filesSeen,
      filesChanged: outcome.filesChanged,
      filesDeleted: pruned.count,
      partial: false,
    };
  } catch (error) {
    const message = safeErrorMessage(error);
    const reauth = isProviderError(error) && error.code === "UNAUTHORIZED";
    logger.error({ err: message, accountId: account.id }, "Account sync failed");
    // The cursor is kept, so a retry resumes instead of starting over.
    await failRun(account.id, runId, message, reauth);
    throw error;
  }
}

async function failRun(
  accountId: string,
  runId: string,
  message: string,
  reauth: boolean,
): Promise<void> {
  await prisma.$transaction([
    prisma.syncRun.update({
      where: { id: runId },
      data: { status: "FAILED", error: message, finishedAt: new Date() },
    }),
    prisma.cloudAccount.update({
      where: { id: accountId },
      data: { syncError: message, status: reauth ? "REAUTH_REQUIRED" : "ERROR" },
    }),
  ]);
}

function quotaFields(quota: Quota | null) {
  if (!quota) return {};
  return {
    quotaUsedBytes: quota.usedBytes === null ? null : BigInt(quota.usedBytes),
    quotaTotalBytes: quota.totalBytes === null ? null : BigInt(quota.totalBytes),
    quotaCheckedAt: new Date(),
  };
}

/** Quota is informational: a failure here must not fail the sync. */
async function readQuota(
  provider: StorageProvider,
  ctx: ProviderAccountContext,
  accountId: string,
): Promise<Quota | null> {
  try {
    return await provider.getQuota(ctx);
  } catch (error) {
    logger.warn(
      { err: safeErrorMessage(error), accountId },
      "Quota check failed after a successful sync",
    );
    return null;
  }
}

/** A "changes from now" token. A failure must not fail a walk that already succeeded. */
async function readDeltaBaseline(
  provider: StorageProvider,
  ctx: ProviderAccountContext,
): Promise<string | null> {
  if (!provider.getDeltaBaseline) return null;
  try {
    return await provider.getDeltaBaseline(ctx);
  } catch (error) {
    logger.warn(
      { err: safeErrorMessage(error) },
      "Could not store a delta token after the full sync; the next sync walks again",
    );
    return null;
  }
}

/**
 * Delta run: asks the provider only for changes since `syncCursor`, applies one page per
 * transaction and saves the new cursor after each page. Same budgets as a full walk: a run that
 * hits one pauses with its cursor, and the next run continues from that page.
 */
async function runDelta(input: {
  provider: StorageProvider;
  ctx: ProviderAccountContext;
  userId: string;
  account: AccountRow;
  runId: string;
  cursor: string;
  limits: SyncLimits;
}): Promise<SyncResult> {
  const { provider, ctx, userId, account, runId, limits } = input;
  const listDelta = provider.listDelta;
  if (!listDelta) throw new Error("Provider has no delta API");

  const startedAt = Date.now();
  let cursor = input.cursor;
  let pages = 0;
  let filesSeen = 0;
  let filesChanged = 0;
  let filesDeleted = 0;
  let lastProgressWrite = 0;

  try {
    for (;;) {
      if (
        pages >= limits.maxPages ||
        Date.now() - startedAt >= limits.maxDurationMs ||
        filesSeen >= limits.maxFiles
      ) {
        await prisma.syncRun.update({
          where: { id: runId },
          data: {
            status: "PARTIAL",
            filesSeen,
            filesChanged,
            filesDeleted,
            finishedAt: new Date(),
            error: `Paused at the run budget after ${filesSeen} changes`,
          },
        });
        return { filesSeen, filesChanged, filesDeleted, partial: true };
      }

      const page = await listDelta(ctx, { cursor });
      pages += 1;
      const applied = await applyDeltaPage({ userId, accountId: account.id, changes: page.changes });
      filesSeen += applied.filesSeen;
      filesChanged += applied.filesChanged;
      filesDeleted += applied.filesDeleted;

      cursor = page.cursor;
      await prisma.cloudAccount.update({
        where: { id: account.id },
        data: { syncCursor: cursor },
      });

      if (Date.now() - lastProgressWrite >= PROGRESS_WRITE_INTERVAL_MS) {
        lastProgressWrite = Date.now();
        await prisma.syncRun
          .update({ where: { id: runId }, data: { filesSeen, filesChanged, filesDeleted } })
          .catch(() => undefined);
      }

      if (!page.hasMore) break;
    }

    const quota = await readQuota(provider, ctx, account.id);
    await prisma.cloudAccount.update({
      where: { id: account.id },
      data: {
        ...quotaFields(quota),
        lastDeltaSyncAt: new Date(),
        syncError: null,
        status: "ACTIVE",
      },
    });
    await prisma.syncRun.update({
      where: { id: runId },
      data: {
        status: "SUCCEEDED",
        filesSeen,
        filesChanged,
        filesDeleted,
        finishedAt: new Date(),
      },
    });
    return { filesSeen, filesChanged, filesDeleted, partial: false };
  } catch (error) {
    if (isProviderError(error) && error.code === "GONE") {
      // The token is too old. Drop it so the next Sync now walks the tree again.
      await prisma.cloudAccount.update({
        where: { id: account.id },
        data: { syncCursor: null },
      });
      await failRun(account.id, runId, "Delta token expired; the next sync walks the tree", false);
      throw error;
    }
    const message = safeErrorMessage(error);
    const reauth = isProviderError(error) && error.code === "UNAUTHORIZED";
    logger.error({ err: message, accountId: account.id }, "Delta sync failed");
    await failRun(account.id, runId, message, reauth);
    throw error;
  }
}

/**
 * Applies one delta page in one transaction: removals first (so a rename's delete cannot remove
 * the new row), then upserts. A folder removal takes its indexed children with it.
 */
async function applyDeltaPage(input: {
  userId: string;
  accountId: string;
  changes: DeltaChange[];
}): Promise<{ filesSeen: number; filesChanged: number; filesDeleted: number }> {
  const { userId, accountId, changes } = input;
  const touchedIds = new Set<string>();
  for (const change of changes) {
    if (change.kind === "upsert") {
      touchedIds.add(change.file.providerFileId);
      if (change.file.parentProviderId) touchedIds.add(change.file.parentProviderId);
    } else if (change.providerFileId) {
      touchedIds.add(change.providerFileId);
    }
  }
  const existing = await prisma.file.findMany({
    where: { userId, accountId, providerFileId: { in: [...touchedIds] } },
    select: {
      id: true,
      providerFileId: true,
      parentId: true,
      parentProviderId: true,
      path: true,
      depth: true,
      providerModifiedAt: true,
    },
  });
  const known = new Map<string, KnownFile & { parentId: string | null; parentProviderId: string | null }>(
    existing.map((row) => [
      row.providerFileId,
      {
        id: row.id,
        path: row.path ?? "",
        depth: row.depth,
        providerModifiedAt: row.providerModifiedAt,
        parentId: row.parentId,
        parentProviderId: row.parentProviderId,
      },
    ]),
  );

  const deleteIds = new Set<string>();
  const deletePaths = new Set<string>();
  const upserts: Prisma.PrismaPromise<unknown>[] = [];
  let filesSeen = 0;
  let filesChanged = 0;

  for (const change of changes) {
    if (change.kind === "deleted") {
      if (change.providerFileId) deleteIds.add(change.providerFileId);
      if (change.path) deletePaths.add(change.path);
      continue;
    }

    const file = change.file;
    const previous = known.get(file.providerFileId);
    const parent = file.parentProviderId ? known.get(file.parentProviderId) : undefined;
    const path =
      change.path ?? previous?.path ?? (parent?.path ? `${parent.path}/${file.name}` : `/${file.name}`);
    const depth = parent ? parent.depth + 1 : (previous?.depth ?? 0);
    const row = {
      id: previous?.id ?? randomUUID(),
      userId,
      accountId,
      providerFileId: file.providerFileId,
      name: file.name,
      nameLower: file.name.toLowerCase(),
      isFolder: file.isFolder,
      mimeType: file.mimeType,
      sizeBytes: file.sizeBytes === null ? null : BigInt(Math.trunc(file.sizeBytes)),
      providerModifiedAt: file.modifiedAt,
      providerCreatedAt: file.createdAt,
      parentId: parent?.id ?? previous?.parentId ?? null,
      parentProviderId: file.parentProviderId ?? previous?.parentProviderId ?? null,
      path,
      depth,
      checksum: file.checksum,
      checksumKind: file.checksumKind,
      webUrl: file.webUrl,
      iconUrl: file.iconUrl,
      inTrash: file.inTrash,
      syncedAt: new Date(),
    };

    filesSeen += 1;
    if (
      !previous ||
      previous.providerModifiedAt?.getTime() !== file.modifiedAt?.getTime() ||
      previous.path !== path
    ) {
      filesChanged += 1;
    }
    known.set(file.providerFileId, {
      id: row.id,
      path,
      depth,
      providerModifiedAt: file.modifiedAt,
      parentId: row.parentId,
      parentProviderId: row.parentProviderId,
    });

    upserts.push(
      prisma.file.upsert({
        where: { accountId_providerFileId: { accountId, providerFileId: file.providerFileId } },
        create: row,
        update: {
          name: row.name,
          nameLower: row.nameLower,
          isFolder: row.isFolder,
          mimeType: row.mimeType,
          sizeBytes: row.sizeBytes,
          providerModifiedAt: row.providerModifiedAt,
          providerCreatedAt: row.providerCreatedAt,
          parentId: row.parentId,
          parentProviderId: row.parentProviderId,
          path: row.path,
          depth: row.depth,
          checksum: row.checksum,
          checksumKind: row.checksumKind,
          webUrl: row.webUrl,
          iconUrl: row.iconUrl,
          inTrash: false,
          syncedAt: row.syncedAt,
        },
      }),
    );
  }

  // A remove-by-id still has to take the indexed children of a folder with it.
  if (deleteIds.size > 0) {
    const removed = await prisma.file.findMany({
      where: { userId, accountId, providerFileId: { in: [...deleteIds] } },
      select: { path: true },
    });
    for (const row of removed) if (row.path) deletePaths.add(row.path);
  }

  const deletes: Prisma.PrismaPromise<{ count: number }>[] = [];
  if (deleteIds.size > 0) {
    deletes.push(
      prisma.file.deleteMany({
        where: { userId, accountId, providerFileId: { in: [...deleteIds] } },
      }),
    );
  }
  if (deletePaths.size > 0) {
    const paths = [...deletePaths];
    deletes.push(
      prisma.file.deleteMany({
        where: {
          userId,
          accountId,
          OR: paths.flatMap((path) => [{ path }, { path: { startsWith: `${path}/` } }]),
        },
      }),
    );
  }

  const results = await prisma.$transaction([...deletes, ...upserts]);
  let filesDeleted = 0;
  for (let index = 0; index < deletes.length; index += 1) {
    filesDeleted += (results[index] as { count: number }).count;
  }

  return { filesSeen, filesChanged, filesDeleted };
}

async function walkAndIndex(input: {
  provider: StorageProvider;
  ctx: ProviderAccountContext;
  userId: string;
  accountId: string;
  runId: string;
  walk: WalkCursor;
  maxPages: number;
  maxFiles: number;
  maxDurationMs: number;
}): Promise<WalkOutcome> {
  const { provider, ctx, userId, accountId, runId, walk } = input;
  const startedAt = Date.now();

  const existing = await prisma.file.findMany({
    where: { userId, accountId },
    select: { id: true, providerFileId: true, path: true, depth: true, providerModifiedAt: true },
  });
  const known = new Map<string, KnownFile>(
    existing.map((row) => [
      row.providerFileId,
      {
        id: row.id,
        path: row.path ?? "",
        depth: row.depth,
        providerModifiedAt: row.providerModifiedAt,
      },
    ]),
  );

  const queue = [...walk.queue];
  let current = walk.current;
  let pageToken: string | undefined = walk.pageToken ?? undefined;
  let skip = walk.skip;
  let pages = 0;
  let filesSeen = 0;
  let filesChanged = 0;
  let pending: Prisma.PrismaPromise<unknown>[] = [];
  let lastProgressWrite = 0;

  async function flush(): Promise<void> {
    if (pending.length === 0) return;
    const batch = pending;
    pending = [];
    await prisma.$transaction(batch);
  }

  async function saveCursor(): Promise<void> {
    const cursor: WalkCursor = {
      version: CURSOR_VERSION,
      current,
      queue: [...queue],
      pageToken: pageToken ?? null,
      skip,
      walkStartedAt: walk.walkStartedAt,
    };
    await prisma.cloudAccount.update({
      where: { id: accountId },
      data: { walkCursor: cursor as unknown as Prisma.InputJsonValue },
    });
  }

  async function saveProgress(): Promise<void> {
    const now = Date.now();
    if (now - lastProgressWrite < PROGRESS_WRITE_INTERVAL_MS) return;
    lastProgressWrite = now;
    await prisma.syncRun
      .update({ where: { id: runId }, data: { filesSeen, filesChanged } })
      .catch(() => undefined);
  }

  async function finishWalk(): Promise<WalkOutcome> {
    await flush();
    await prisma.cloudAccount.update({
      where: { id: accountId },
      data: { walkCursor: Prisma.DbNull },
    });
    return { filesSeen, filesChanged, partial: false, walkStartedAt: walk.walkStartedAt };
  }

  for (;;) {
    if (pages >= input.maxPages || Date.now() - startedAt >= input.maxDurationMs) {
      await flush();
      await saveCursor();
      await saveProgress();
      return { filesSeen, filesChanged, partial: true, walkStartedAt: walk.walkStartedAt };
    }

    const folderId = current === ROOT_WALK_ID ? null : current;
    let page;
    try {
      page = await provider.listFolder(ctx, { folderId, pageToken });
    } catch (error) {
      // A folder that vanished between runs must not block the rest of the walk.
      if (isProviderError(error) && error.code === "NOT_FOUND" && current !== ROOT_WALK_ID) {
        logger.warn({ folderId: current, accountId }, "Folder disappeared during sync; skipping it");
        const nextFolder = queue.shift();
        pageToken = undefined;
        skip = 0;
        if (nextFolder === undefined) return finishWalk();
        current = nextFolder;
        continue;
      }
      throw error;
    }
    pages += 1;

    // Items before `skip` were handled by an earlier run of this walk.
    const items = page.items.slice(skip);
    let consumed = skip;
    let pausedForFiles = false;

    for (const item of items) {
      if (filesSeen >= input.maxFiles) {
        pausedForFiles = true;
        break;
      }
      filesSeen += 1;
      consumed += 1;
      const row = buildRow(item, { known, userId, accountId });
      const previous = known.get(item.providerFileId);
      const changed =
        !previous ||
        previous.providerModifiedAt?.getTime() !== item.modifiedAt?.getTime() ||
        previous.path !== row.path;
      if (changed) filesChanged += 1;

      known.set(item.providerFileId, {
        id: row.id,
        path: row.path,
        depth: row.depth,
        providerModifiedAt: item.modifiedAt,
      });
      if (item.isFolder) queue.push(item.providerFileId);

      pending.push(
        prisma.file.upsert({
          where: { accountId_providerFileId: { accountId, providerFileId: item.providerFileId } },
          create: row,
          update: {
            name: row.name,
            nameLower: row.nameLower,
            isFolder: row.isFolder,
            mimeType: row.mimeType,
            sizeBytes: row.sizeBytes,
            providerModifiedAt: row.providerModifiedAt,
            providerCreatedAt: row.providerCreatedAt,
            parentId: row.parentId,
            parentProviderId: row.parentProviderId,
            path: row.path,
            depth: row.depth,
            checksum: row.checksum,
            checksumKind: row.checksumKind,
            webUrl: row.webUrl,
            iconUrl: row.iconUrl,
            inTrash: false,
            syncedAt: row.syncedAt,
          },
        }),
      );
      if (pending.length >= WRITE_BATCH_SIZE) await flush();
    }

    if (pausedForFiles) {
      // Stop inside the page: keep the same page token and remember how many items are done, so
      // the next run re-reads this page and continues at the next item.
      skip = consumed;
      await flush();
      await saveCursor();
      await saveProgress();
      return { filesSeen, filesChanged, partial: true, walkStartedAt: walk.walkStartedAt };
    }

    skip = 0;
    if (page.nextPageToken) {
      pageToken = page.nextPageToken;
    } else {
      pageToken = undefined;
      const nextFolder = queue.shift();
      if (nextFolder === undefined) return finishWalk();
      current = nextFolder;
    }

    await flush();
    await saveCursor();
    await saveProgress();
  }
}

function buildRow(
  item: NormalizedFile,
  input: { known: Map<string, KnownFile>; userId: string; accountId: string },
) {
  const parent = item.parentProviderId ? input.known.get(item.parentProviderId) : undefined;
  const depth = parent ? parent.depth + 1 : 0;
  const path = parent && parent.path ? `${parent.path}/${item.name}` : `/${item.name}`;
  const existing = input.known.get(item.providerFileId);

  return {
    id: existing?.id ?? randomUUID(),
    userId: input.userId,
    accountId: input.accountId,
    providerFileId: item.providerFileId,
    name: item.name,
    nameLower: item.name.toLowerCase(),
    isFolder: item.isFolder,
    mimeType: item.mimeType,
    sizeBytes: item.sizeBytes === null ? null : BigInt(Math.trunc(item.sizeBytes)),
    providerModifiedAt: item.modifiedAt,
    providerCreatedAt: item.createdAt,
    parentId: parent?.id ?? null,
    parentProviderId: item.parentProviderId,
    path,
    depth,
    checksum: item.checksum,
    checksumKind: item.checksumKind,
    webUrl: item.webUrl,
    iconUrl: item.iconUrl,
    inTrash: item.inTrash,
    syncedAt: new Date(),
  };
}
