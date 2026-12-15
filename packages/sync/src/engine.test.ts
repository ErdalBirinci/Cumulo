import { beforeEach, describe, expect, it, vi } from "vitest";
import { ProviderError, type FilePage, type NormalizedFile, type StorageProvider } from "@cumulo/providers";
import type { KeyRing } from "@cumulo/core";

/**
 * Sync engine tests. They run the real engine against an in-memory Prisma double, so the run
 * claim, the walk cursor, the prune rule and the delta failure paths are all exercised without a
 * database. The engine is the largest untested surface in the project; these tests lock its
 * contract.
 */

type Row = Record<string, unknown>;

const db = vi.hoisted(() => {
  const accounts = new Map<string, Row>();
  const runs = new Map<string, Row>();
  const files = new Map<string, Row>();

  function fileKey(row: Row): string {
    return `${String(row.accountId)}:${String(row.providerFileId)}`;
  }

  function matchesWhere(row: Row, where: Row | undefined): boolean {
    if (!where) return true;
    for (const [key, value] of Object.entries(where)) {
      if (value === undefined) continue;
      if (key === "OR") {
        if (!(value as Row[]).some((branch) => matchesWhere(row, branch))) return false;
        continue;
      }
      if (key === "accountId_providerFileId") {
        const unique = value as Row;
        if (row.accountId !== unique.accountId) return false;
        if (row.providerFileId !== unique.providerFileId) return false;
        continue;
      }
      const actual = row[key];
      if (value instanceof Date) {
        if (!(actual instanceof Date) || actual.getTime() !== value.getTime()) return false;
        continue;
      }
      if (value !== null && typeof value === "object" && !(value instanceof Date)) {
        const filter = value as Row;
        if ("in" in filter) {
          if (!(filter.in as unknown[]).includes(actual)) return false;
          continue;
        }
        if ("lt" in filter) {
          if (!(actual instanceof Date) || !(actual < (filter.lt as Date))) return false;
          continue;
        }
        if ("startsWith" in filter) {
          if (typeof actual !== "string" || !actual.startsWith(String(filter.startsWith))) {
            return false;
          }
          continue;
        }
      }
      if (actual !== value) return false;
    }
    return true;
  }

  /** Prisma sets a column to NULL when the value is `Prisma.DbNull`; mirror that here. */
  function applyData(row: Row, data: Row): void {
    for (const [key, value] of Object.entries(data)) {
      row[key] = typeof value === "symbol" ? null : value;
    }
  }

  const prisma = {
    cloudAccount: {
      findFirst: async ({ where }: { where?: Row } = {}) =>
        [...accounts.values()].find((row) => matchesWhere(row, where)) ?? null,
      update: async ({ where, data }: { where: { id: string }; data: Row }) => {
        const row = accounts.get(where.id);
        if (!row) throw new Error("account not found");
        applyData(row, data);
        return row;
      },
    },
    syncRun: {
      create: async ({ data }: { data: Row }) => {
        const id = `run-${runs.size + 1}`;
        runs.set(id, { id, filesSeen: 0, filesChanged: 0, filesDeleted: 0, error: null, ...data });
        return { id };
      },
      findFirst: async ({ where }: { where?: Row } = {}) =>
        [...runs.values()].find((row) => matchesWhere(row, where)) ?? null,
      updateMany: async ({ where, data }: { where: Row; data: Row }) => {
        const hits = [...runs.values()].filter((row) => matchesWhere(row, where));
        for (const row of hits) applyData(row, data);
        return { count: hits.length };
      },
      update: async ({ where, data }: { where: { id: string }; data: Row }) => {
        const row = runs.get(where.id);
        if (!row) throw new Error("run not found");
        applyData(row, data);
        return row;
      },
    },
    file: {
      findMany: async ({ where }: { where?: Row } = {}) =>
        [...files.values()].filter((row) => matchesWhere(row, where)),
      upsert: async ({ where, create, update }: { where: Row; create: Row; update: Row }) => {
        const existing = [...files.values()].find((row) => matchesWhere(row, where));
        if (existing) {
          Object.assign(existing, update);
          return existing;
        }
        files.set(fileKey(create), create);
        return create;
      },
      deleteMany: async ({ where }: { where?: Row } = {}) => {
        const hits = [...files.values()].filter((row) => matchesWhere(row, where));
        for (const row of hits) files.delete(fileKey(row));
        return { count: hits.length };
      },
    },
    $executeRaw: async () => 1,
    $transaction: async (input: unknown) =>
      Array.isArray(input) ? Promise.all(input) : (input as (tx: unknown) => Promise<unknown>)(prisma),
  };

  return {
    prisma,
    accounts,
    runs,
    files,
    reset() {
      accounts.clear();
      runs.clear();
      files.clear();
    },
    seedAccount(id: string, overrides: Row = {}) {
      accounts.set(id, {
        id,
        userId: "user-1",
        provider: "dropbox",
        scopes: [],
        accessTokenEnc: "token",
        refreshTokenEnc: null,
        tokenExpiresAt: null,
        walkCursor: null,
        syncCursor: null,
        status: "ACTIVE",
        ...overrides,
      });
    },
    seedRun(id: string, status: string, overrides: Row = {}) {
      runs.set(id, {
        id,
        userId: "user-1",
        accountId: "account-1",
        kind: "FULL",
        status,
        filesSeen: 0,
        filesChanged: 0,
        filesDeleted: 0,
        error: null,
        createdAt: new Date(),
        ...overrides,
      });
    },
  };
});

vi.mock("@cumulo/db", () => ({
  prisma: db.prisma,
  Prisma: { DbNull: Symbol("DbNull"), JsonNull: Symbol("JsonNull") },
}));

vi.mock("@cumulo/core", () => ({
  decryptSecret: (value: string) => value,
  encryptSecret: (value: string) => value,
  logger: { info: () => undefined, warn: () => undefined, error: () => undefined, debug: () => undefined },
}));

const { createSyncEngine } = await import("./engine");

const USER_ID = "user-1";
const ACCOUNT_ID = "account-1";
const RUN_ID = "run-1";

function makeFile(id: string, name: string, parent: string | null = null, isFolder = false): NormalizedFile {
  return {
    providerFileId: id,
    name,
    isFolder,
    mimeType: null,
    sizeBytes: null,
    modifiedAt: new Date("2026-01-01T00:00:00.000Z"),
    createdAt: null,
    parentProviderId: parent,
    checksum: null,
    checksumKind: null,
    webUrl: null,
    iconUrl: null,
    inTrash: false,
  };
}

interface ProviderInput {
  /** Pages per folder id; the root folder uses the key "root". */
  folders?: Record<string, FilePage[]>;
  baseline?: string | null;
  deltaError?: Error;
  refreshError?: Error;
}

function makeProvider(input: ProviderInput = {}) {
  const calls = { listFolder: 0, listDelta: 0, refresh: 0, deleteCalls: 0 };
  const pageIndex: Record<string, number> = {};

  const provider: StorageProvider = {
    key: "dropbox",
    capabilities: {
      contentSearch: false,
      checksums: [],
      resumableUpload: false,
      pushNotifications: false,
      nativeShareLink: false,
      exports: false,
      trash: true,
    },
    scopesFor: () => ["files.metadata.read"],
    buildAuthorizeUrl: () => "https://example.test/authorize",
    exchangeCode: async () => ({
      accessToken: "token-2",
      refreshToken: null,
      expiresAt: null,
      scopes: [],
      tokenType: "Bearer",
    }),
    refresh: async () => {
      calls.refresh += 1;
      if (input.refreshError) throw input.refreshError;
      return {
        accessToken: "token-refreshed",
        refreshToken: "refresh-2",
        expiresAt: new Date(Date.now() + 3_600_000),
        scopes: [],
        tokenType: "Bearer",
      };
    },
    getProfile: async () => ({
      providerAccountId: "provider-user",
      email: null,
      displayName: "Provider user",
      avatarUrl: null,
    }),
    listFolder: async (_ctx, { folderId }) => {
      calls.listFolder += 1;
      const key = folderId ?? "root";
      const pages = input.folders?.[key] ?? [];
      const index = pageIndex[key] ?? 0;
      pageIndex[key] = index + 1;
      return pages[index] ?? { items: [], nextPageToken: null };
    },
    getQuota: async () => ({ usedBytes: 512, totalBytes: 4_096 }),
    listDelta: async () => {
      calls.listDelta += 1;
      throw input.deltaError ?? new Error("no delta in this test");
    },
    ...(input.baseline === null
      ? {}
      : { getDeltaBaseline: async () => input.baseline ?? "baseline-1" }),
  };

  return { provider, calls };
}

function engineWith(provider: StorageProvider, limits = { maxFiles: 100, maxPages: 50, maxDurationMs: 60_000 }) {
  return createSyncEngine({
    providers: { get: () => provider },
    keyRing: {} as KeyRing,
    limits,
  });
}

beforeEach(() => {
  db.reset();
});

describe("sync engine: run claim", () => {
  it("does nothing when the run is no longer QUEUED", async () => {
    db.seedAccount(ACCOUNT_ID);
    db.seedRun(RUN_ID, "RUNNING");
    const { provider, calls } = makeProvider({ folders: { root: [{ items: [], nextPageToken: null }] } });

    await expect(
      engineWith(provider).runSyncRun({ userId: USER_ID, accountId: ACCOUNT_ID, runId: RUN_ID }),
    ).rejects.toThrow("Sync run is not queued");

    // The provider was never asked for anything: the second claim does no work.
    expect(calls.listFolder).toBe(0);
    expect(db.files.size).toBe(0);
  });
});

describe("sync engine: full walk", () => {
  it("pauses at the file budget, keeps the cursor and deletes nothing", async () => {
    db.seedAccount(ACCOUNT_ID);
    db.seedRun(RUN_ID, "QUEUED");
    const { provider } = makeProvider({
      folders: {
        root: [
          {
            items: [makeFile("file-a", "a.txt"), makeFile("file-b", "b.txt")],
            nextPageToken: null,
          },
        ],
      },
    });

    const result = await engineWith(provider, { maxFiles: 1, maxPages: 50, maxDurationMs: 60_000 })
      .runSyncRun({ userId: USER_ID, accountId: ACCOUNT_ID, runId: RUN_ID });

    expect(result).toEqual({ filesSeen: 1, filesChanged: 1, filesDeleted: 0, partial: true });
    expect(db.runs.get(RUN_ID)?.status).toBe("PARTIAL");
    expect(db.files.size).toBe(1);

    const cursor = db.accounts.get(ACCOUNT_ID)?.walkCursor as { current: string; skip: number };
    expect(cursor.current).toBe("root");
    expect(cursor.skip).toBe(1);
  });

  it("finishes the walk, prunes stale rows and stores a delta baseline", async () => {
    db.seedAccount(ACCOUNT_ID);
    db.seedRun(RUN_ID, "QUEUED");
    db.files.set("account-1:gone", {
      id: "gone-row",
      userId: USER_ID,
      accountId: ACCOUNT_ID,
      providerFileId: "gone",
      name: "gone.txt",
      path: "/gone.txt",
      depth: 0,
      syncedAt: new Date("2020-01-01T00:00:00.000Z"),
    });

    const { provider } = makeProvider({
      folders: {
        root: [
          {
            items: [makeFile("folder-1", "Docs", null, true), makeFile("file-a", "a.txt")],
            nextPageToken: null,
          },
        ],
        "folder-1": [
          { items: [makeFile("file-b", "b.txt", "folder-1")], nextPageToken: null },
        ],
      },
      baseline: "baseline-7",
    });

    const result = await engineWith(provider).runSyncRun({
      userId: USER_ID,
      accountId: ACCOUNT_ID,
      runId: RUN_ID,
    });

    expect(result.partial).toBe(false);
    expect(result.filesSeen).toBe(3);
    // The untouched row is gone, the three walked rows stay.
    expect(db.files.has("account-1:gone")).toBe(false);
    expect(db.files.size).toBe(3);
    // The path of a file inside a folder uses the parent path.
    expect(db.files.get("account-1:file-b")?.path).toBe("/Docs/b.txt");

    const account = db.accounts.get(ACCOUNT_ID);
    expect(account?.syncCursor).toBe("baseline-7");
    expect(account?.walkCursor ?? null).toBe(null);
    expect(account?.status).toBe("ACTIVE");
    expect(db.runs.get(RUN_ID)?.status).toBe("SUCCEEDED");
  });
});

describe("sync engine: failure paths", () => {
  it("drops the delta cursor when the provider reports GONE, so the next run walks again", async () => {
    db.seedAccount(ACCOUNT_ID, { syncCursor: "delta-1" });
    db.seedRun(RUN_ID, "QUEUED");
    const { provider } = makeProvider({
      deltaError: new ProviderError("GONE", "dropbox", "delta cursor reset"),
    });

    await expect(
      engineWith(provider).runSyncRun({ userId: USER_ID, accountId: ACCOUNT_ID, runId: RUN_ID }),
    ).rejects.toThrow();

    expect(db.accounts.get(ACCOUNT_ID)?.syncCursor ?? null).toBe(null);
    expect(db.runs.get(RUN_ID)?.status).toBe("FAILED");
  });

  it("asks the user to reconnect when the refresh token is rejected", async () => {
    db.seedAccount(ACCOUNT_ID, {
      refreshTokenEnc: "refresh-1",
      tokenExpiresAt: new Date(Date.now() - 1_000),
    });
    db.seedRun(RUN_ID, "QUEUED");
    const { provider, calls } = makeProvider({
      refreshError: new ProviderError("UNAUTHORIZED", "dropbox", "refresh token rejected"),
    });

    await expect(
      engineWith(provider).runSyncRun({ userId: USER_ID, accountId: ACCOUNT_ID, runId: RUN_ID }),
    ).rejects.toThrow();

    expect(calls.refresh).toBe(1);
    expect(calls.listFolder).toBe(0);
    expect(db.accounts.get(ACCOUNT_ID)?.status).toBe("REAUTH_REQUIRED");
    expect(db.runs.get(RUN_ID)?.status).toBe("FAILED");
  });
});
