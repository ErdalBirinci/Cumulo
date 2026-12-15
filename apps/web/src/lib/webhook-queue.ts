import { randomUUID } from "node:crypto";
import { Queue } from "bullmq";
import IORedis from "ioredis";
import { logger } from "@cumulo/core";
import { env } from "./env";

/**
 * Producer for the webhook-process queue. The job carries ids only: the provider payload never
 * leaves the route, the worker only asks for a delta sync of the named account.
 *
 * Same shape as `WebhookJob` in apps/worker/src/queues.ts. Keep the two in step.
 */
export interface WebhookNotificationJob {
  provider: "dropbox" | "onedrive";
  cloudAccountId: string;
  receivedAt: string;
}

const QUEUE_NAME = "webhook-process";
const ENQUEUE_TIMEOUT_MS = 4_000;

interface QueueJobData {
  provider: string;
  cloudAccountId: string;
  receivedAt: string;
}

let queue: Queue<QueueJobData> | null = null;

function getQueue(): Queue<QueueJobData> | null {
  if (!env.REDIS_URL) return null;
  if (!queue) {
    const connection = new IORedis(env.REDIS_URL, {
      maxRetriesPerRequest: null,
      enableReadyCheck: true,
      retryStrategy: (attempt) => Math.min(attempt * 500, 5_000),
    });
    connection.on("error", (error: Error) => {
      logger.warn({ err: error.message }, "Webhook queue Redis error");
    });
    queue = new Queue<QueueJobData>(QUEUE_NAME, {
      connection,
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: "exponential", delay: 5_000 },
        removeOnComplete: { age: 24 * 60 * 60, count: 1_000 },
        removeOnFail: { age: 7 * 24 * 60 * 60 },
      },
    });
  }
  return queue;
}

/**
 * Adds one job per affected account. True when all jobs were accepted. False when Redis is not
 * configured or did not answer in time; the route then returns 503 so the provider retries.
 */
export async function enqueueWebhookNotifications(
  jobs: WebhookNotificationJob[],
): Promise<boolean> {
  if (jobs.length === 0) return true;
  const target = getQueue();
  if (!target) return false;

  const added = Promise.all(
    jobs.map((job) =>
      target.add("webhook", job, {
        // Unique id per notification: a provider retry must not merge with an earlier job.
        jobId: `webhook-${randomUUID()}`,
      }),
    ),
  )
    .then(() => true)
    .catch((error: unknown) => {
      logger.warn(
        { err: error instanceof Error ? error.message : String(error), jobs: jobs.length },
        "Could not add webhook jobs to Redis",
      );
      return false;
    });

  const timeout = new Promise<boolean>((resolve) => {
    setTimeout(() => resolve(false), ENQUEUE_TIMEOUT_MS).unref();
  });

  return Promise.race([added, timeout]);
}
