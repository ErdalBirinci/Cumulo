import { Queue, type Worker } from "bullmq";
import IORedis from "ioredis";
import { logger } from "@cumulo/core";
import { isDatabaseReachable } from "@cumulo/db";
import { workerEnv } from "./env.js";
import { startHeartbeat } from "./heartbeat.js";
import { DEFAULT_JOB_OPTIONS, QUEUE_NAMES, type QueueName } from "./queues.js";
import { startSyncWorker } from "./sync-processor.js";
import { scheduleSyncSweep, startSyncSweepWorker } from "./sync-sweep.js";
import { startTokenRefreshWorker } from "./token-refresh.js";
import { startWebhookWorker } from "./webhook-processor.js";

/**
 * Cumulo worker bootstrap.
 *
 * Checks both dependencies, creates the queues the web app produces into, and registers the job
 * processors that exist today:
 *   - sync             full and delta metadata sync
 *   - sync-sweep       one nightly job that hands stale accounts to the sync queue
 *   - token-refresh    refreshes tokens that expire soon, under a per-account lock
 *   - webhook-process  turns a provider push notification into a delta sync run
 *   - transfer         Phase 4
 *   - privacy          Phase 5
 */

const connection = new IORedis(workerEnv.REDIS_URL, {
  maxRetriesPerRequest: null, // required by BullMQ
  enableReadyCheck: true,
  lazyConnect: false,
});

connection.on("error", (error: Error) => {
  logger.error({ err: error.message }, "Redis connection error");
});

const queues = new Map<QueueName, Queue>();
const workers: Worker[] = [];
let heartbeat: NodeJS.Timeout | null = null;

function buildQueues(): void {
  for (const name of Object.values(QUEUE_NAMES)) {
    queues.set(
      name,
      new Queue(name, {
        connection,
        defaultJobOptions: DEFAULT_JOB_OPTIONS,
      }),
    );
  }
}

function getQueue(name: QueueName): Queue {
  const queue = queues.get(name);
  if (!queue) throw new Error(`Queue ${name} was not built`);
  return queue;
}

async function checkDependencies(): Promise<void> {
  const databaseOk = await isDatabaseReachable();
  if (!databaseOk) {
    logger.warn("Postgres is not reachable. Jobs that write to the index will fail until it is up.");
  }

  const redisOk = connection.status === "ready";
  if (!redisOk) {
    logger.warn({ status: connection.status }, "Redis is not ready yet");
  } else {
    logger.info({ queues: [...queues.keys()] }, "Worker connected to Redis");
  }
}

let shuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, "Worker shutting down");

  if (heartbeat) clearInterval(heartbeat);
  await Promise.all(workers.map((worker) => worker.close()));
  await Promise.all([...queues.values()].map((queue) => queue.close()));
  await connection.quit();
  process.exit(0);
}

async function main(): Promise<void> {
  buildQueues();
  await checkDependencies();

  workers.push(startSyncWorker(connection));
  workers.push(startTokenRefreshWorker(connection));
  workers.push(startWebhookWorker(connection, getQueue(QUEUE_NAMES.sync)));
  workers.push(
    startSyncSweepWorker(
      connection,
      getQueue(QUEUE_NAMES.sync),
      getQueue(QUEUE_NAMES.tokenRefresh),
    ),
  );
  await scheduleSyncSweep(getQueue(QUEUE_NAMES.sweep));

  heartbeat = startHeartbeat(connection, [...queues.keys()]);
  logger.info(
    {
      concurrencySync: workerEnv.WORKER_CONCURRENCY_SYNC,
      workers: workers.length,
      schedule: workerEnv.SYNC_SCHEDULE || "off",
    },
    "Cumulo worker started. Sync, scheduled sync and health heartbeat are running.",
  );

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("unhandledRejection", (reason) => {
    logger.error({ reason: String(reason) }, "Unhandled promise rejection");
  });
}

main().catch((error: unknown) => {
  logger.error({ err: error instanceof Error ? error.message : String(error) }, "Worker failed to start");
  process.exit(1);
});
