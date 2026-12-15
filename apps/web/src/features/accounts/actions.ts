"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { after } from "next/server";
import { z } from "zod";
import { logger } from "@cumulo/core";
import { isLocale } from "@/i18n/routing";
import { prisma, Prisma } from "@cumulo/db";
import { clientIp, writeAuditLog } from "@/lib/audit";
import { getSession } from "@/lib/session";
import { enqueueSyncRun } from "@/lib/sync-queue";
import { readWorkerHealth } from "@/lib/worker-health";
import { disconnectAccount } from "./disconnect";
import { runSyncRun, startSyncRun } from "./sync";

/**
 * Server actions for the connected-accounts page. Next.js checks the Origin header on server
 * actions, so a cross-site form cannot trigger them. Every action resolves the account through
 * the session user id, so an id from another user does nothing.
 */

const formSchema = z.object({
  accountId: z.string().uuid(),
  locale: z.string(),
});

function parseForm(formData: FormData): { accountId: string; locale: string } | null {
  const parsed = formSchema.safeParse({
    accountId: formData.get("accountId"),
    locale: formData.get("locale"),
  });
  if (!parsed.success) return null;
  return {
    accountId: parsed.data.accountId,
    locale: isLocale(parsed.data.locale) ? parsed.data.locale : "en",
  };
}

function accountsPath(locale: string, query: Record<string, string>): string {
  const params = new URLSearchParams(query).toString();
  return `/${locale}/settings/accounts?${params}`;
}

/**
 * Starts a sync and answers at once. The walk runs in the BullMQ worker when Redis is configured,
 * and as a task after the response otherwise. Both paths use the same engine and the same caps
 * (`SYNC_MAX_FILES`, `SYNC_MAX_PAGES`, `SYNC_MAX_DURATION_MS`), so a large account never holds the
 * request open. The page shows live progress from the run row; a second click is ignored.
 */
export async function syncAccountAction(formData: FormData): Promise<void> {
  const session = await getSession();
  if (!session) redirect("/en/login");

  const form = parseForm(formData);
  if (!form) return;

  const userId = session.user.id;

  try {
    const started = await startSyncRun({ userId, accountId: form.accountId });
    if (started.started) {
      const { runId } = started;
      // A job added to Redis with no worker around would wait forever. Only queue when the worker
      // heartbeat is fresh; otherwise run the same engine in this process after the response.
      const workerAlive = (await readWorkerHealth())?.alive ?? false;
      const queued = workerAlive && (await enqueueSyncRun({ userId, accountId: form.accountId, runId }));
      if (!queued) {
        // No Redis, no worker, or the queue did not answer: run after the response instead. The
        // run claim makes a double execution harmless if the job also reaches the worker later.
        after(async () => {
          try {
            await runSyncRun({ userId, accountId: form.accountId, runId });
          } catch (error) {
            logger.error(
              { err: error instanceof Error ? error.message : String(error), accountId: form.accountId },
              "Background sync run failed",
            );
          }
        });
      }
    }
  } catch (error) {
    logger.error(
      { err: error instanceof Error ? error.message : String(error), accountId: form.accountId },
      "Could not start a sync run",
    );
  }

  revalidatePath("/", "layout");
}

/**
 * Deletes every indexed row for the caller. Files in the cloud are never touched. The sync
 * cursors are cleared in the same transaction, so the next sync walks each account again
 * instead of asking for changes since a cursor that no longer has an index to match.
 */
export async function deleteIndexAction(formData: FormData): Promise<void> {
  const session = await getSession();
  if (!session) redirect("/en/login");

  const locale = isLocale(String(formData.get("locale"))) ? String(formData.get("locale")) : "en";
  const requestHeaders = await headers();
  const userId = session.user.id;

  let deleted = 0;
  try {
    deleted = await prisma.$transaction(async (tx) => {
      const result = await tx.file.deleteMany({ where: { userId } });
      await tx.cloudAccount.updateMany({
        where: { userId },
        data: { syncCursor: null, walkCursor: Prisma.DbNull },
      });
      return result.count;
    });
  } catch (error) {
    logger.error(
      { err: error instanceof Error ? error.message : String(error), userId },
      "Could not delete the index",
    );
    redirect(accountsPath(locale, { error: "failed" }));
  }

  await writeAuditLog({
    userId,
    actorEmail: session.user.email,
    action: "INDEX_DELETED",
    targetType: "user",
    targetId: userId,
    metadata: { files_deleted: deleted },
    ipAddress: clientIp(requestHeaders.get("x-forwarded-for")),
    userAgent: requestHeaders.get("user-agent")?.slice(0, 300) ?? null,
  });

  revalidatePath("/", "layout");
  redirect(accountsPath(locale, { indexDeleted: String(deleted) }));
}

export async function disconnectAccountAction(formData: FormData): Promise<void> {
  const session = await getSession();
  if (!session) redirect("/en/login");

  const form = parseForm(formData);
  if (!form) redirect(accountsPath("en", { error: "invalid" }));

  const requestHeaders = await headers();
  let target: string;
  try {
    const result = await disconnectAccount({
      userId: session.user.id,
      actorEmail: session.user.email,
      accountId: form.accountId,
      ipAddress: clientIp(requestHeaders.get("x-forwarded-for")),
      userAgent: requestHeaders.get("user-agent")?.slice(0, 300) ?? null,
    });
    target = result.disconnected
      ? accountsPath(form.locale, { disconnected: "1" })
      : accountsPath(form.locale, { error: "invalid" });
  } catch (error) {
    logger.error(
      { err: error instanceof Error ? error.message : String(error) },
      "Account disconnect failed",
    );
    target = accountsPath(form.locale, { error: "failed" });
  }

  revalidatePath("/", "layout");
  redirect(target);
}
