import type { ProviderCapabilities, StorageProvider } from "../../types";
import { getQuota, listFolder } from "./api";
import { getStartPageToken, listChanges } from "./delta";
import {
  buildAuthorizeUrl,
  exchangeCode,
  getProfile,
  refresh,
  revoke,
  scopesFor,
  type GoogleDriveConfig,
} from "./oauth";

export type { GoogleDriveConfig } from "./oauth";

const CAPABILITIES: ProviderCapabilities = {
  contentSearch: true,
  checksums: ["md5"],
  resumableUpload: true,
  pushNotifications: true,
  nativeShareLink: true,
  exports: true,
  trash: true,
};

export function createGoogleDriveProvider(config: GoogleDriveConfig): StorageProvider {
  return {
    key: "google-drive",
    capabilities: CAPABILITIES,
    scopesFor,
    buildAuthorizeUrl: (input) => buildAuthorizeUrl(config, input),
    exchangeCode: (input) => exchangeCode(config, input),
    refresh: (refreshToken) => refresh(config, refreshToken),
    revoke: (tokens) => revoke(config, tokens.refreshToken ?? tokens.accessToken),
    getProfile: (accessToken) => getProfile(config, accessToken),
    listFolder: (ctx, input) => listFolder(config, ctx, input),
    getQuota: (ctx) => getQuota(config, ctx),
    getDeltaBaseline: (ctx) => getStartPageToken(config, ctx.accessToken),
    listDelta: (ctx, input) => listChanges(config, ctx, input),
  };
}
