import { Worker, type Queue } from "bullmq";
import type IORedis from "ioredis";
import { logger } from "@cumulo/core";
import { prisma } from "@cumulo/db";
import type { SyncJob } from "@cumulo/sync";
import { getSyncEngine } from "./engine.js";
import { workerEnv } from "./env.js";
import { QUEUE_NAMES, type WebhookJob } from "./queues.js";

/**
 * Webhook processor. A provider notification names an account, not a change, so the job does
 * no provider work of its own: it asks the sync engine for one run and hands it to the normal
 * sync queue. When the account has a delta cursor, that run asks for changes only.
 *
 * The job carries ids only. The route already checked the signature (Dropbox) or the shared
 * client state (Microsoft Graph) before anything reached this queue.
 *
 * A burst (a folder upload sends many notifications) collapses into one sync per account per
 * `WEBHOOK_DEBOUNCE_SECONDS` through a short Redis key.
 */
export function startWebhookWorker(connection: IORedis, syncQueue: Queue<SyncJob>): Worker<WebhookJob> {
  const engine = getSyncEngine();

  const worker = new Worker<WebhookJob>(
    QUEUE_NAMES.webhookProcess,
    async (job) => {
      const { provider, cloudAccountId } = job.data;
      if (!cloudAccountId) return { queued: false, reason: "no_account" };

      if (workerEnv.WEBHOOK_DEBOUNCE_SECONDS > 0) {
        const key = `cumulo:webhook:debounce:${cloudAccountId}`;
        const fresh = await connection.set(
          key,
          "1",
          "EX",
          workerEnv.WEBHOOK_DEBOUNCE_SECONDS,
          "NX",
        );
        if (fresh === null) {
          logger.info(
            { jobId: job.id, accountId: cloudAccountId },
            "Webhook arrives inside the debounce window; skipped",
          );
          return { queued: false, reason: "debounced" };
        }
      }

      const account = await prisma.cloudAccount.findFirst({
        where: { id: cloudAccountId, status: "ACTIVE", disconnectedAt: null },
        select: { id: true, userId: true },
      });
      if (!account) return { queued: false, reason: "not_found" };

      await prisma.webhookChannel.updateMany({
        where: { accountId: account.id, provider },
        data: { lastNotifiedAt: new Date() },
      });

      // `startSyncRun` is atomic: an account that is already syncing is skipped, not queued twice.
      const started = await engine.startSyncRun({ userId: account.userId, accountId: account.id });
      if (!started.started) {
        logger.info(
          { jobId: job.id, accountId: account.id, reason: started.reason },
          "Webhook did not start a sync run",
        );
        return { queued: false, reason: started.reason };
      }

      await syncQueue.add(
        "webhook",
        { userId: account.userId, accountId: account.id, runId: started.runId },
        // One attempt: a failed run is marked FAILED, so a retry would only repeat the error.
        { jobId: `sync-${started.runId}`, attempts: 1 },
      );
      logger.info(
        { jobId: job.id, accountId: account.id, runId: started.runId },
        "Webhook started a sync run",
      );
      return { queued: true };
    },
    { connection, concurrency: workerEnv.WORKER_CONCURRENCY_WEBHOOK },
  );

  worker.on("failed", (job, error) => {
    logger.error(
      { jobId: job?.id, accountId: job?.data.cloudAccountId, err: error.message },
      "Webhook job failed",
    );
  });
  worker.on("error", (error) => {
    logger.error({ err: error.message }, "Webhook worker error");
  });

  return worker;
}
