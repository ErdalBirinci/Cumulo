import { createDropboxProvider } from "./adapters/dropbox";
import { createGoogleDriveProvider } from "./adapters/google-drive";
import { createOneDriveProvider } from "./adapters/onedrive";
import type { StorageProvider } from "./types";

/**
 * Provider registry. The web app and the worker ask the registry for a provider; they never
 * import an adapter module directly. Adding a provider means one adapter folder and one line here.
 */

export interface ProviderCredentials {
  googleDrive?: { clientId: string; clientSecret: string };
  dropbox?: { appKey: string; appSecret: string };
  oneDrive?: { clientId: string; clientSecret: string; tenantId: string };
}

export interface ProviderRegistry {
  get(key: string): StorageProvider | null;
}

export function createRegistry(credentials: ProviderCredentials, fetchImpl?: typeof fetch): ProviderRegistry {
  const providers = new Map<string, StorageProvider>();

  if (credentials.googleDrive?.clientId && credentials.googleDrive.clientSecret) {
    providers.set(
      "google-drive",
      createGoogleDriveProvider({ ...credentials.googleDrive, fetchImpl }),
    );
  }
  if (credentials.dropbox?.appKey && credentials.dropbox.appSecret) {
    providers.set(
      "dropbox",
      createDropboxProvider({
        appKey: credentials.dropbox.appKey,
        appSecret: credentials.dropbox.appSecret,
        fetchImpl,
      }),
    );
  }
  if (credentials.oneDrive?.clientId && credentials.oneDrive.clientSecret) {
    providers.set(
      "onedrive",
      createOneDriveProvider({
        clientId: credentials.oneDrive.clientId,
        clientSecret: credentials.oneDrive.clientSecret,
        tenantId: credentials.oneDrive.tenantId,
        fetchImpl,
      }),
    );
  }

  return {
    get: (key) => providers.get(key) ?? null,
  };
}
