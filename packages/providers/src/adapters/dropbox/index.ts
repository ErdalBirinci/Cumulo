import type { ProviderCapabilities, StorageProvider } from "../../types";
import { getDeltaBaseline, listDelta, listFolder } from "./api";
import {
  buildAuthorizeUrl,
  exchangeCode,
  getProfile,
  getQuota,
  refresh,
  revoke,
  scopesFor,
  type DropboxConfig,
} from "./oauth";

export type { DropboxConfig } from "./oauth";

const CAPABILITIES: ProviderCapabilities = {
  // files/search_v2 matches names and contents; Cumulo still searches its own index first.
  contentSearch: true,
  checksums: ["dropbox-content-hash"],
  resumableUpload: true,
  pushNotifications: true,
  nativeShareLink: true,
  exports: false,
  trash: true,
};

export function createDropboxProvider(config: DropboxConfig): StorageProvider {
  return {
    key: "dropbox",
    capabilities: CAPABILITIES,
    scopesFor,
    buildAuthorizeUrl: (input) => buildAuthorizeUrl(config, input),
    exchangeCode: (input) => exchangeCode(config, input),
    refresh: (refreshToken) => refresh(config, refreshToken),
    revoke: (tokens) => revoke(config, tokens.refreshToken ?? tokens.accessToken),
    getProfile: (accessToken) => getProfile(config, accessToken),
    listFolder: (ctx, input) => listFolder(config, ctx, input),
    getQuota: (ctx) => getQuota(config, ctx.accessToken),
    getDeltaBaseline: (ctx) => getDeltaBaseline(config, ctx),
    listDelta: (ctx, input) => listDelta(config, ctx, input),
  };
}
