import { z } from "zod";
import { requestJson } from "../../http";
import type { AccessMode, ProviderProfile, TokenSet } from "../../types";
import { graphMeSchema } from "./mappers";

/**
 * Microsoft Graph OAuth and profile calls for OneDrive.
 *
 * Endpoints follow learn.microsoft.com/entra/identity-platform/v2-oauth2-auth-code-flow and
 * learn.microsoft.com/graph/api/user-get (see docs/PROVIDER-VERIFICATION.md).
 * Microsoft has no token-revocation endpoint, so this adapter has no `revoke`.
 */

export interface OneDriveConfig {
  clientId: string;
  clientSecret: string;
  /** "common", "organizations", "consumers" or a tenant id. */
  tenantId: string;
  fetchImpl?: typeof fetch;
}

export const GRAPH_SCOPE_FILES_READ = "Files.Read";
export const GRAPH_SCOPE_FILES_READ_WRITE = "Files.ReadWrite";
export const GRAPH_SCOPE_USER_READ = "User.Read";
export const GRAPH_SCOPE_OFFLINE_ACCESS = "offline_access";

const GRAPH = "https://graph.microsoft.com/v1.0";
const PROVIDER = "onedrive" as const;

function tokenUrl(config: OneDriveConfig): string {
  return `https://login.microsoftonline.com/${config.tenantId}/oauth2/v2.0/token`;
}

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
  // Phase 3 asks for read-only access. Files.ReadWrite is the least-privileged write scope: it
  // reaches the signed-in user's own drive, not files other people shared with them.
  const files = mode === "read-only" ? GRAPH_SCOPE_FILES_READ : GRAPH_SCOPE_FILES_READ_WRITE;
  return [files, GRAPH_SCOPE_USER_READ, GRAPH_SCOPE_OFFLINE_ACCESS];
}

export function buildAuthorizeUrl(
  config: OneDriveConfig,
  input: { state: string; codeChallenge: string; redirectUri: string; scopes: string[] },
): string {
  const url = new URL(`https://login.microsoftonline.com/${config.tenantId}/oauth2/v2.0/authorize`);
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("redirect_uri", input.redirectUri);
  url.searchParams.set("response_mode", "query");
  url.searchParams.set("scope", input.scopes.join(" "));
  url.searchParams.set("state", input.state);
  url.searchParams.set("code_challenge", input.codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  return url.toString();
}

export async function exchangeCode(
  config: OneDriveConfig,
  input: { code: string; codeVerifier: string; redirectUri: string },
): Promise<TokenSet> {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code: input.code,
    client_id: config.clientId,
    client_secret: config.clientSecret,
    redirect_uri: input.redirectUri,
    code_verifier: input.codeVerifier,
  });
  const data = await requestJson(
    {
      provider: PROVIDER,
      url: tokenUrl(config),
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: body.toString(),
      fetchImpl: config.fetchImpl,
    },
    tokenResponseSchema,
  );
  return toTokenSet(data);
}

export async function refresh(config: OneDriveConfig, refreshToken: string): Promise<TokenSet> {
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: refreshToken,
    client_id: config.clientId,
    client_secret: config.clientSecret,
  });
  const data = await requestJson(
    {
      provider: PROVIDER,
      url: tokenUrl(config),
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: body.toString(),
      fetchImpl: config.fetchImpl,
    },
    tokenResponseSchema,
  );
  // Microsoft rotates the refresh token on every use, so the caller always stores the new one.
  return toTokenSet(data);
}

export async function getProfile(
  config: OneDriveConfig,
  accessToken: string,
): Promise<ProviderProfile> {
  const url = new URL(`${GRAPH}/me`);
  url.searchParams.set("$select", "id,mail,userPrincipalName,displayName");
  const data = await requestJson(
    {
      provider: PROVIDER,
      url: url.toString(),
      headers: { authorization: `Bearer ${accessToken}` },
      fetchImpl: config.fetchImpl,
    },
    graphMeSchema,
  );
  // Personal accounts often have no `mail`; the user principal name is the sign-in address.
  const email = (data.mail ?? data.userPrincipalName)?.trim().toLowerCase() ?? null;
  return {
    // The Graph user id identifies the account and does not change when the address does.
    providerAccountId: data.id,
    email,
    displayName: data.displayName?.trim() || email || data.id,
    avatarUrl: null,
  };
}
