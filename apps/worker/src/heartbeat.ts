import type IORedis from "ioredis";
import { logger } from "@cumulo/core";
import { workerEnv } from "./env.js";

/**
 * Worker heartbeat. The worker writes a small JSON value to Redis on a short interval with a
 * short TTL. If the process stops, the key expires and the web health endpoint reports the worker
 * as gone instead of showing a stale "alive".
 */

export const WORKER_HEARTBEAT_KEY = "cumulo:worker:heartbeat";
export const WORKER_HEARTBEAT_TTL_SECONDS = 120;

export function startHeartbeat(connection: IORedis, queues: string[]): NodeJS.Timeout {
  const startedAt = new Date().toISOString();

  const beat = async (): Promise<void> => {
    const payload = JSON.stringify({
      startedAt,
      pid: process.pid,
      queues,
      beatAt: new Date().toISOString(),
    });
    try {
      await connection.set(WORKER_HEARTBEAT_KEY, payload, "EX", WORKER_HEARTBEAT_TTL_SECONDS);
    } catch (error) {
      // A missed beat must never stop the worker.
      logger.warn(
        { err: error instanceof Error ? error.message : String(error) },
        "Could not write the worker heartbeat",
      );
    }
  };

  void beat();
  const timer = setInterval(() => void beat(), workerEnv.HEARTBEAT_INTERVAL_MS);
  timer.unref();
  return timer;
}
