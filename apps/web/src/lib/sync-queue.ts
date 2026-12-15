import { Queue } from "bullmq";
import IORedis from "ioredis";
import { logger } from "@cumulo/core";
import { SYNC_QUEUE_NAME, type SyncJob } from "@cumulo/sync";
import { env } from "./env";

/**
 * Producer for the sync queue. One connection and one Queue per process, created on first use.
 * The job holds ids only; the run row is the state. A job id of `sync-<runId>` makes a double
 * add impossible.
 *
 * When Redis is not configured this module does nothing, and the caller runs the sync in the web
 * process instead. If Redis is configured but does not answer quickly, the caller gets `false`
 * and also falls back, so a dead queue never blocks a user action.
 */

const ENQUEUE_TIMEOUT_MS = 4_000;
const COUNT_TIMEOUT_MS = 800;

let queue: Queue<SyncJob> | null = null;

function getQueue(): Queue<SyncJob> | null {
  if (!env.REDIS_URL) return null;
  if (!queue) {
    const connection = new IORedis(env.REDIS_URL, {
      maxRetriesPerRequest: null,
      enableReadyCheck: true,
      retryStrategy: (attempt) => Math.min(attempt * 500, 5_000),
    });
    connection.on("error", (error: Error) => {
      logger.warn({ err: error.message }, "Sync queue Redis error");
    });
    queue = new Queue<SyncJob>(SYNC_QUEUE_NAME, {
      connection,
      defaultJobOptions: {
        attempts: 1,
        removeOnComplete: { age: 24 * 60 * 60, count: 1_000 },
        removeOnFail: { age: 7 * 24 * 60 * 60 },
      },
    });
  }
  return queue;
}

/** Adds one sync job. False when Redis is not configured or did not accept the job in time. */
export async function enqueueSyncRun(job: SyncJob): Promise<boolean> {
  const target = getQueue();
  if (!target) return false;

  const added = target
    .add("full", job, { jobId: `sync-${job.runId}` })
    .then(() => true)
    .catch((error: unknown) => {
      logger.warn(
        { err: error instanceof Error ? error.message : String(error), runId: job.runId },
        "Could not add the sync job to Redis",
      );
      return false;
    });

  const timeout = new Promise<boolean>((resolve) => {
    setTimeout(() => resolve(false), ENQUEUE_TIMEOUT_MS).unref();
  });

  const queued = await Promise.race([added, timeout]);
  if (!queued) {
    logger.warn({ runId: job.runId }, "Sync job was not queued; running it in the web process");
  }
  return queued;
}

export interface SyncQueueCounts {
  waiting: number;
  active: number;
  delayed: number;
  failed: number;
}

/**
 * Depth of the sync queue for the health endpoint. Null when Redis is not configured or does not
 * answer in time: a health check must never hang on the queue.
 */
export async function readSyncQueueCounts(): Promise<SyncQueueCounts | null> {
  const target = getQueue();
  if (!target) return null;

  try {
    const counts = await Promise.race([
      target.getJobCounts("waiting", "active", "delayed", "failed"),
      new Promise<null>((resolve) => {
        const timer = setTimeout(() => resolve(null), COUNT_TIMEOUT_MS);
        timer.unref();
      }),
    ]);
    if (!counts) return null;
    return {
      waiting: counts.waiting ?? 0,
      active: counts.active ?? 0,
      delayed: counts.delayed ?? 0,
      failed: counts.failed ?? 0,
    };
  } catch (error) {
    logger.warn(
      { err: error instanceof Error ? error.message : String(error) },
      "Could not read the sync queue depth",
    );
    return null;
  }
}
