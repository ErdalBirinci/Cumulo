import { z } from "zod";
import { ProviderError } from "../../errors";
import { requestJson, requestOk } from "../../http";
import type { AccessMode, ProviderProfile, TokenSet } from "../../types";
import { driveAboutSchema } from "./mappers";

/**
 * Google Drive OAuth and profile calls.
 * Endpoints and parameters follow developers.google.com/identity/protocols/oauth2/web-server and
 * developers.google.com/drive/api/reference/rest/v3/about/get (see docs/PROVIDER-VERIFICATION.md).
 */

export interface GoogleDriveConfig {
  clientId: string;
  clientSecret: string;
  fetchImpl?: typeof fetch;
}

export const DRIVE_SCOPE_READ_ONLY = "https://www.googleapis.com/auth/drive.readonly";
export const DRIVE_SCOPE_READ_WRITE = "https://www.googleapis.com/auth/drive";

const AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const REVOKE_URL = "https://oauth2.googleapis.com/revoke";
const API_BASE = "https://www.googleapis.com/drive/v3";
const PROVIDER = "google-drive" as const;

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
  // Phase 2 asks for read-only access. Write access is requested only when write features exist.
  return [mode === "read-only" ? DRIVE_SCOPE_READ_ONLY : DRIVE_SCOPE_READ_WRITE];
}

export function buildAuthorizeUrl(
  config: GoogleDriveConfig,
  input: { state: string; codeChallenge: string; redirectUri: string; scopes: string[] },
): string {
  const url = new URL(AUTHORIZE_URL);
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("redirect_uri", input.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", input.scopes.join(" "));
  // Offline access returns a refresh token; the consent prompt makes Google return one again on a
  // reconnect, since it only sends a refresh token on the first approval by default.
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("state", input.state);
  // PKCE for a confidential web client: defence in depth (Google documents it for installed apps).
  url.searchParams.set("code_challenge", input.codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  return url.toString();
}

export async function exchangeCode(
  config: GoogleDriveConfig,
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

export async function refresh(
  config: GoogleDriveConfig,
  refreshToken: string,
): Promise<TokenSet> {
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: refreshToken,
    client_id: config.clientId,
    client_secret: config.clientSecret,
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
  // Google keeps the existing refresh token on a refresh and does not return it again.
  return { ...toTokenSet(data), refreshToken: data.refresh_token ?? null };
}

export async function revoke(config: GoogleDriveConfig, token: string): Promise<void> {
  const url = new URL(REVOKE_URL);
  url.searchParams.set("token", token);
  await requestOk({
    provider: PROVIDER,
    url: url.toString(),
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    fetchImpl: config.fetchImpl,
  });
}

export async function getProfile(
  config: GoogleDriveConfig,
  accessToken: string,
): Promise<ProviderProfile> {
  const url = new URL(`${API_BASE}/about`);
  // `about` requires an explicit fields parameter.
  url.searchParams.set("fields", "user(displayName,emailAddress)");
  const data = await requestJson(
    {
      provider: PROVIDER,
      url: url.toString(),
      headers: { authorization: `Bearer ${accessToken}` },
      fetchImpl: config.fetchImpl,
    },
    driveAboutSchema,
  );
  const email = data.user?.emailAddress?.trim().toLowerCase();
  if (!email) {
    throw new ProviderError("PROVIDER_ERROR", PROVIDER, "google-drive profile has no email address", {
      status: 200,
    });
  }
  return {
    // The Google account email identifies the connected Drive for one user.
    providerAccountId: email,
    email,
    displayName: data.user?.displayName?.trim() || email,
    avatarUrl: null,
  };
}
