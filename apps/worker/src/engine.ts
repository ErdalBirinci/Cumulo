import { logger, parseKeyRing, type KeyRing } from "@cumulo/core";
import { createRegistry, type ProviderRegistry } from "@cumulo/providers";
import { createSyncEngine, type SyncEngine } from "@cumulo/sync";
import { workerEnv } from "./env.js";

/**
 * One provider registry, one key ring and one sync engine per worker process. Every processor
 * (manual runs, the nightly sweep and token refresh) uses these, so all of them see the same
 * providers and the same run budgets.
 */

let providers: ProviderRegistry | null = null;
let keyRing: KeyRing | null = null;
let engine: SyncEngine | null = null;

export function getProviderRegistry(): ProviderRegistry {
  if (!providers) {
    providers = createRegistry({
      googleDrive:
        workerEnv.GOOGLE_DRIVE_CLIENT_ID && workerEnv.GOOGLE_DRIVE_CLIENT_SECRET
          ? {
              clientId: workerEnv.GOOGLE_DRIVE_CLIENT_ID,
              clientSecret: workerEnv.GOOGLE_DRIVE_CLIENT_SECRET,
            }
          : undefined,
      dropbox:
        workerEnv.DROPBOX_APP_KEY && workerEnv.DROPBOX_APP_SECRET
          ? { appKey: workerEnv.DROPBOX_APP_KEY, appSecret: workerEnv.DROPBOX_APP_SECRET }
          : undefined,
      oneDrive:
        workerEnv.MICROSOFT_GRAPH_CLIENT_ID && workerEnv.MICROSOFT_GRAPH_CLIENT_SECRET
          ? {
              clientId: workerEnv.MICROSOFT_GRAPH_CLIENT_ID,
              clientSecret: workerEnv.MICROSOFT_GRAPH_CLIENT_SECRET,
              tenantId: workerEnv.MICROSOFT_GRAPH_TENANT_ID,
            }
          : undefined,
    });
  }
  return providers;
}

export function getKeyRing(): KeyRing {
  if (!keyRing) {
    keyRing = parseKeyRing(
      workerEnv.TOKEN_ENCRYPTION_KEYS,
      workerEnv.TOKEN_ENCRYPTION_CURRENT_KEY_VERSION,
    );
  }
  return keyRing;
}

export function getSyncEngine(): SyncEngine {
  if (!engine) {
    engine = createSyncEngine({
      providers: getProviderRegistry(),
      keyRing: getKeyRing(),
      limits: {
        maxFiles: workerEnv.SYNC_MAX_FILES,
        maxPages: workerEnv.SYNC_MAX_PAGES,
        maxDurationMs: workerEnv.SYNC_MAX_DURATION_MS,
      },
    });
    logger.info({ maxFiles: workerEnv.SYNC_MAX_FILES }, "Sync engine ready");
  }
  return engine;
}
