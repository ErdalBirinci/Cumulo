import { createRegistry, type ProviderRegistry, type StorageProvider } from "@cumulo/providers";
import { env } from "./env";

/**
 * Storage providers that have credentials in this deployment. The registry is the only door to an
 * adapter, so pages and routes never import one directly.
 */

let registry: ProviderRegistry | null = null;

export function getProviderRegistry(): ProviderRegistry {
  if (!registry) {
    registry = createRegistry({
      googleDrive:
        env.GOOGLE_DRIVE_CLIENT_ID && env.GOOGLE_DRIVE_CLIENT_SECRET
          ? { clientId: env.GOOGLE_DRIVE_CLIENT_ID, clientSecret: env.GOOGLE_DRIVE_CLIENT_SECRET }
          : undefined,
      dropbox:
        env.DROPBOX_APP_KEY && env.DROPBOX_APP_SECRET
          ? { appKey: env.DROPBOX_APP_KEY, appSecret: env.DROPBOX_APP_SECRET }
          : undefined,
      oneDrive:
        env.MICROSOFT_GRAPH_CLIENT_ID && env.MICROSOFT_GRAPH_CLIENT_SECRET
          ? {
              clientId: env.MICROSOFT_GRAPH_CLIENT_ID,
              clientSecret: env.MICROSOFT_GRAPH_CLIENT_SECRET,
              tenantId: env.MICROSOFT_GRAPH_TENANT_ID,
            }
          : undefined,
    });
  }
  return registry;
}

export function getStorageProvider(key: string): StorageProvider | null {
  return getProviderRegistry().get(key);
}
