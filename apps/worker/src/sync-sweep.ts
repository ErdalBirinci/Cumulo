import { Worker, type Queue } from "bullmq";
import type IORedis from "ioredis";
import { logger } from "@cumulo/core";
import { prisma } from "@cumulo/db";
import type { SyncJob } from "@cumulo/sync";
import { getSyncEngine } from "./engine.js";
import { workerEnv } from "./env.js";
import { QUEUE_NAMES, type TokenRefreshJob } from "./queues.js";

/**
 * Nightly sync sweep.
 *
 * A user should not have to press "Sync now" to keep the index fresh. Once a day the sweep looks
 * for accounts whose last full sync is older than `SYNC_MIN_AGE_HOURS`, reserves a QUEUED run for
 * each one and hands the run to the normal sync queue. The sweep itself does no provider work, so
 * a slow provider never blocks the next account, and one worker crash loses nothing: the run rows
 * are already in the database and the engine closes stale runs.
 */

export interface SweepJob {
  requestedAt: string;
}

const SWEEP_SCHEDULER_ID = "nightly-sync";

/** Registers the repeatable sweep job. An empty `SYNC_SCHEDULE` turns the sweep off. */
export async function scheduleSyncSweep(queue: Queue): Promise<void> {
  if (!workerEnv.SYNC_SCHEDULE.trim()) {
    logger.info("Scheduled sync is off (SYNC_SCHEDULE is empty)");
    return;
  }

  try {
    await queue.upsertJobScheduler(
      SWEEP_SCHEDULER_ID,
      { pattern: workerEnv.SYNC_SCHEDULE, tz: "UTC" },
      {
        name: SWEEP_SCHEDULER_ID,
        data: { requestedAt: new Date().toISOString() },
        opts: { attempts: 1, removeOnComplete: { age: 86_400, count: 50 } },
      },
    );
    logger.info(
      { pattern: workerEnv.SYNC_SCHEDULE, batch: workerEnv.SYNC_SWEEP_BATCH },
      "Scheduled sync is set",
    );
  } catch (error) {
    logger.error(
      { err: error instanceof Error ? error.message : String(error) },
      "Could not set the sync schedule; manual sync still works",
    );
  }
}

export function startSyncSweepWorker(
  connection: IORedis,
  syncQueue: Queue<SyncJob>,
  tokenRefreshQueue: Queue<TokenRefreshJob>,
): Worker<SweepJob> {
  const worker = new Worker<SweepJob>(
    QUEUE_NAMES.sweep,
    async (job) => {
      const now = Date.now();
      const staleBefore = new Date(now - workerEnv.SYNC_MIN_AGE_HOURS * 3_600_000);
      const expiringBefore = new Date(now + 24 * 3_600_000);
      const dayKey = new Date(now).toISOString().slice(0, 10);
      const accounts = await prisma.cloudAccount.findMany({
        where: {
          status: "ACTIVE",
          OR: [{ lastFullSyncAt: null }, { lastFullSyncAt: { lt: staleBefore } }],
        },
        select: { id: true, userId: true, tokenExpiresAt: true, refreshTokenEnc: true },
        orderBy: [{ lastFullSyncAt: "asc" }, { createdAt: "asc" }],
        take: workerEnv.SYNC_SWEEP_BATCH,
      });

      const engine = getSyncEngine();
      let queued = 0;
      let refreshed = 0;
      for (const account of accounts) {
        // A token that expires within a day is refreshed ahead of the run, off the run's budget.
        if (
          account.refreshTokenEnc &&
          account.tokenExpiresAt &&
          account.tokenExpiresAt < expiringBefore
        ) {
          await tokenRefreshQueue.add(
            "scheduled",
            { cloudAccountId: account.id },
            // One job per account per day: the sweep may run again after a deploy.
            { jobId: `refresh-${account.id}-${dayKey}`, attempts: 2 },
          );
          refreshed += 1;
        }

        // `startSyncRun` is atomic: an account already syncing is skipped instead of queued twice.
        const started = await engine.startSyncRun({ userId: account.userId, accountId: account.id });
        if (!started.started) continue;
        await syncQueue.add(
          "scheduled",
          { userId: account.userId, accountId: account.id, runId: started.runId },
          // One attempt: a failed run is marked FAILED, so a retry would only repeat the error.
          { jobId: `sync-${started.runId}`, attempts: 1 },
        );
        queued += 1;
      }

      logger.info(
        { jobId: job.id, checked: accounts.length, queued, refreshed },
        "Scheduled sync sweep finished",
      );
      return { checked: accounts.length, queued, refreshed };
    },
    { connection, concurrency: 1 },
  );

  worker.on("failed", (job, error) => {
    logger.error({ jobId: job?.id, err: error.message }, "Scheduled sync sweep failed");
  });
  worker.on("error", (error) => {
    logger.error({ err: error.message }, "Sync sweep worker error");
  });

  return worker;
}
