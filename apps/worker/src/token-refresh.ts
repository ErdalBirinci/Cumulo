import { Worker } from "bullmq";
import type IORedis from "ioredis";
import { logger } from "@cumulo/core";
import { prisma } from "@cumulo/db";
import { refreshAccountToken } from "@cumulo/sync";
import { getKeyRing, getProviderRegistry } from "./engine.js";
import { QUEUE_NAMES, type TokenRefreshJob } from "./queues.js";

/**
 * Token refresh processor.
 *
 * The sync engine already refreshes a token that is about to expire, but it does so inside a run,
 * under that run's budget. The nightly sweep also hands tokens that expire within a day to this
 * queue, so the refresh happens ahead of time and a busy night does not turn into a line of
 * expiring accounts.
 *
 * `refreshAccountToken` holds a per-account advisory lock, so this job and a sync run can never
 * send the same refresh token at the same time.
 */

export function startTokenRefreshWorker(connection: IORedis): Worker<TokenRefreshJob> {
  const worker = new Worker<TokenRefreshJob>(
    QUEUE_NAMES.tokenRefresh,
    async (job) => {
      const accountId = job.data.cloudAccountId;
      const outcome = await refreshAccountToken({
        providers: getProviderRegistry(),
        keyRing: getKeyRing(),
        accountId,
        force: job.data.force ?? false,
      });

      if (outcome.status === "reauth") {
        // The user has to sign in again. The accounts page offers a reconnect button for this.
        await prisma.cloudAccount.updateMany({
          where: { id: accountId },
          data: { status: "REAUTH_REQUIRED", syncError: "Provider rejected the refresh token" },
        });
      }

      logger.info({ jobId: job.id, accountId, status: outcome.status }, "Token refresh job finished");
      return { status: outcome.status };
    },
    { connection, concurrency: 2 },
  );

  worker.on("failed", (job, error) => {
    logger.error(
      { jobId: job?.id, accountId: job?.data.cloudAccountId, err: error.message },
      "Token refresh job failed",
    );
  });
  worker.on("error", (error) => {
    logger.error({ err: error.message }, "Token refresh worker error");
  });

  return worker;
}
