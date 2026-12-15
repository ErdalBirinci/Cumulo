import type { ProviderCapabilities, StorageProvider } from "../../types";
import { getDeltaBaseline, getQuota, listDelta, listFolder } from "./api";
import {
  buildAuthorizeUrl,
  exchangeCode,
  getProfile,
  refresh,
  scopesFor,
  type OneDriveConfig,
} from "./oauth";

export type { OneDriveConfig } from "./oauth";

const CAPABILITIES: ProviderCapabilities = {
  // `/me/drive/root/search(q=...)` matches file names, metadata and file content.
  contentSearch: true,
  checksums: ["quickxor", "sha1"],
  resumableUpload: true,
  pushNotifications: true,
  nativeShareLink: true,
  exports: false,
  trash: true,
};

export function createOneDriveProvider(config: OneDriveConfig): StorageProvider {
  return {
    key: "onedrive",
    capabilities: CAPABILITIES,
    scopesFor,
    buildAuthorizeUrl: (input) => buildAuthorizeUrl(config, input),
    exchangeCode: (input) => exchangeCode(config, input),
    refresh: (refreshToken) => refresh(config, refreshToken),
    // No revoke: Microsoft documents no token-revocation endpoint. Disconnect deletes the local
    // tokens and the user can remove the app's access at account.microsoft.com.
    getProfile: (accessToken) => getProfile(config, accessToken),
    listFolder: (ctx, input) => listFolder(config, ctx, input),
    getQuota: (ctx) => getQuota(config, ctx),
    getDeltaBaseline: (ctx) => getDeltaBaseline(config, ctx),
    listDelta: (ctx, input) => listDelta(config, ctx, input),
  };
}
