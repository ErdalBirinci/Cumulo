import { z } from "zod";
import { requestJson, requestOk } from "../../http";
import type { AccessMode, ProviderProfile, Quota, TokenSet } from "../../types";
import { accountSchema, spaceUsageSchema } from "./mappers";

/**
 * Dropbox OAuth, profile and quota calls.
 * Endpoints and parameters follow docs.dropboxapi.com/dropbox-api/docs/oauth,
 * .../api-reference/user-endpoints/auth/token-revoke,
 * .../api-reference/user-endpoints/users/get-current-account and .../users/get-space-usage
 * (see docs/PROVIDER-VERIFICATION.md).
 */

export interface DropboxConfig {
  appKey: string;
  appSecret: string;
  fetchImpl?: typeof fetch;
}

const AUTHORIZE_URL = "https://www.dropbox.com/oauth2/authorize";
const TOKEN_URL = "https://api.dropboxapi.com/oauth2/token";
const RPC_BASE = "https://api.dropboxapi.com/2";
const PROVIDER = "dropbox" as const;

/** Read-only scopes: metadata and content. account_info.read is needed for the profile call. */
export const DROPBOX_SCOPES_READ_ONLY = [
  "account_info.read",
  "files.metadata.read",
  "files.content.read",
] as const;

/** Uploads need content write; Phase 4 upgrades to read-write. */
export const DROPBOX_SCOPE_WRITE = "files.content.write";

const tokenResponseSchema = z.object({
  access_token: z.string().min(1),
  expires_in: z.number().optional(),
  refresh_token: z.string().optional(),
  scope: z.string().optional(),
  token_type: z.string().optional(),
});

function toTokenSet(data: z.infer<typeof tokenResponseSchema>): TokenSet {
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? null,
    expiresAt: data.expires_in ? new Date(Date.now() + data.expires_in * 1000) : null,
    scopes: data.scope ? data.scope.split(/\s+/).filter(Boolean) : [],
    tokenType: data.token_type ?? "Bearer",
  };
}

export function scopesFor(mode: AccessMode): string[] {
  const scopes: string[] = [...DROPBOX_SCOPES_READ_ONLY];
  if (mode === "read-write") scopes.push(DROPBOX_SCOPE_WRITE);
  return scopes;
}

export function buildAuthorizeUrl(
  config: DropboxConfig,
  input: { state: string; codeChallenge: string; redirectUri: string; scopes: string[] },
): string {
  const url = new URL(AUTHORIZE_URL);
  url.searchParams.set("client_id", config.appKey);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("redirect_uri", input.redirectUri);
  url.searchParams.set("scope", input.scopes.join(" "));
  url.searchParams.set("state", input.state);
  // Offline access returns a refresh token, so a sync can run without the user present.
  url.searchParams.set("token_access_type", "offline");
  url.searchParams.set("code_challenge", input.codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  return url.toString();
}

export async function exchangeCode(
  config: DropboxConfig,
  input: { code: string; codeVerifier: string; redirectUri: string },
): Promise<TokenSet> {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code: input.code,
    redirect_uri: input.redirectUri,
    client_id: config.appKey,
    client_secret: config.appSecret,
    code_verifier: input.codeVerifier,
  });
  const data = await requestJson(
    {
      provider: PROVIDER,
      url: TOKEN_URL,
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: body.toString(),
      fetchImpl: config.fetchImpl,
    },
    tokenResponseSchema,
  );
  return toTokenSet(data);
}

export async function refresh(config: DropboxConfig, refreshToken: string): Promise<TokenSet> {
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: refreshToken,
    client_id: config.appKey,
    client_secret: config.appSecret,
  });
  const data = await requestJson(
    {
      provider: PROVIDER,
      url: TOKEN_URL,
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: body.toString(),
      fetchImpl: config.fetchImpl,
    },
    tokenResponseSchema,
  );
  // Dropbox does not return a new refresh token on a refresh; the stored one stays valid.
  return { ...toTokenSet(data), refreshToken: null };
}

/** Revokes the whole authorization; either token disables the access and refresh tokens. */
export async function revoke(config: DropboxConfig, token: string): Promise<void> {
  await requestOk({
    provider: PROVIDER,
    url: `${RPC_BASE}/auth/token/revoke`,
    method: "POST",
    headers: { authorization: `Bearer ${token}` },
    fetchImpl: config.fetchImpl,
  });
}

export async function getProfile(config: DropboxConfig, accessToken: string): Promise<ProviderProfile> {
  const data = await requestJson(
    {
      provider: PROVIDER,
      url: `${RPC_BASE}/users/get_current_account`,
      method: "POST",
      headers: { authorization: `Bearer ${accessToken}` },
      fetchImpl: config.fetchImpl,
    },
    accountSchema,
  );
  const email = data.email?.trim().toLowerCase() || null;
  const displayName = data.name?.display_name?.trim() || email || data.account_id;
  return {
    // account_id is the stable Dropbox id; the email can change.
    providerAccountId: data.account_id,
    email,
    displayName,
    avatarUrl: data.profile_photo_url ?? null,
  };
}

export async function getQuota(config: DropboxConfig, accessToken: string): Promise<Quota> {
  const data = await requestJson(
    {
      provider: PROVIDER,
      url: `${RPC_BASE}/users/get_space_usage`,
      method: "POST",
      headers: { authorization: `Bearer ${accessToken}` },
      fetchImpl: config.fetchImpl,
    },
    spaceUsageSchema,
  );
  // A team account reports allocation.allocated too; the field is absent for an odd allocation.
  return {
    usedBytes: data.used,
    totalBytes: data.allocation?.allocated ?? null,
  };
}
