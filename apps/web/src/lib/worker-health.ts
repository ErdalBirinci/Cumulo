import IORedis from "ioredis";
import { env } from "./env";

/**
 * Reads the worker heartbeat from Redis for the health endpoint. The worker writes the key every
 * 20 seconds with a 120 second TTL, so a missing key means "no worker", not "old data".
 *
 * Every probe has a hard timeout: a health check must answer, even when Redis hangs.
 */

const HEARTBEAT_KEY = "cumulo:worker:heartbeat";
const PROBE_TIMEOUT_MS = 800;

export interface WorkerHealth {
  /** True when the heartbeat key exists and is fresh. */
  alive: boolean;
  /** Last beat, ISO string. */
  beatAt: string | null;
  /** When the worker process started, ISO string. */
  startedAt: string | null;
  pid: number | null;
}

let client: IORedis | null = null;
let clientAttempted = false;

function getClient(): IORedis | null {
  if (!env.REDIS_URL) return null;
  if (!clientAttempted) {
    clientAttempted = true;
    client = new IORedis(env.REDIS_URL, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      enableReadyCheck: true,
      retryStrategy: () => null,
    });
    // The health endpoint reports the state; it never throws on a Redis error.
    client.on("error", () => undefined);
  }
  return client;
}

function withTimeout<T>(promise: Promise<T>, fallback: T): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((resolve) => {
      setTimeout(() => resolve(fallback), PROBE_TIMEOUT_MS).unref();
    }),
  ]);
}

export async function readWorkerHealth(): Promise<WorkerHealth | null> {
  const redis = getClient();
  if (!redis) return null;

  const raw = await withTimeout(
    redis.get(HEARTBEAT_KEY).catch(() => null),
    null,
  );
  if (!raw) return { alive: false, beatAt: null, startedAt: null, pid: null };

  try {
    const parsed = JSON.parse(raw) as { beatAt?: string; startedAt?: string; pid?: number };
    return {
      alive: true,
      beatAt: parsed.beatAt ?? null,
      startedAt: parsed.startedAt ?? null,
      pid: typeof parsed.pid === "number" ? parsed.pid : null,
    };
  } catch {
    return { alive: false, beatAt: null, startedAt: null, pid: null };
  }
}
