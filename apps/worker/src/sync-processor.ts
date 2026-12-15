import { Worker } from "bullmq";
import type IORedis from "ioredis";
import { logger } from "@cumulo/core";
import { SYNC_QUEUE_NAME, type SyncJob } from "@cumulo/sync";
import { workerEnv } from "./env.js";
import { getSyncEngine } from "./engine.js";

/**
 * Sync processor. It runs the same engine as the web app with the same budgets, so a job and an
 * in-process run behave identically. The job carries ids only; the run row and its cursor hold
 * the state, which makes a retry safe: the run is claimed once, and a second claim finds it is
 * no longer QUEUED.
 */

export function startSyncWorker(connection: IORedis): Worker<SyncJob> {
  const engine = getSyncEngine();

  const worker = new Worker<SyncJob>(
    SYNC_QUEUE_NAME,
    async (job) => {
      const { userId, accountId, runId } = job.data;
      logger.info({ jobId: job.id, accountId, runId }, "Sync job started");
      const result = await engine.runSyncRun({ userId, accountId, runId });
      logger.info({ jobId: job.id, accountId, runId, ...result }, "Sync job finished");
      return result;
    },
    { connection, concurrency: workerEnv.WORKER_CONCURRENCY_SYNC },
  );

  worker.on("failed", (job, error) => {
    logger.error(
      {
        jobId: job?.id,
        runId: job?.data.runId,
        accountId: job?.data.accountId,
        attempts: job?.attemptsMade,
        err: error.message,
      },
      "Sync job failed",
    );
  });

  worker.on("error", (error) => {
    logger.error({ err: error.message }, "Sync worker error");
  });

  return worker;
}
