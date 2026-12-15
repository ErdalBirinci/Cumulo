import { createSyncEngine, type StartSyncResult, type SyncEngine, type SyncResult } from "@cumulo/sync";
import { env } from "@/lib/env";
import { getProviderRegistry } from "@/lib/providers";
import { getKeyRing } from "@/lib/token-crypto";

/**
 * The sync engine for the web process. The walk itself lives in `@cumulo/sync`, so the worker runs
 * the same code; this file only supplies the provider registry, the token key ring and the budgets.
 * The action still falls back to an in-process task when Redis is not configured.
 */

let engine: SyncEngine | null = null;

function getEngine(): SyncEngine {
  engine ??= createSyncEngine({
    providers: getProviderRegistry(),
    keyRing: getKeyRing(),
    limits: {
      maxFiles: env.SYNC_MAX_FILES,
      maxPages: env.SYNC_MAX_PAGES,
      maxDurationMs: env.SYNC_MAX_DURATION_MS,
    },
  });
  return engine;
}

export function startSyncRun(input: { userId: string; accountId: string }): Promise<StartSyncResult> {
  return getEngine().startSyncRun(input);
}

export function runSyncRun(input: {
  userId: string;
  accountId: string;
  runId: string;
}): Promise<SyncResult> {
  return getEngine().runSyncRun(input);
}

export type { StartSyncResult, SyncResult };
