import { NextResponse, type NextRequest } from "next/server";
import { logger } from "@cumulo/core";
import { env } from "@/lib/env";
import {
  CONNECT_STATE_COOKIE,
  CONNECT_STATE_MAX_AGE_SECONDS,
  CONNECT_STATE_PATH,
  createPkcePair,
  createStateToken,
  sealConnectState,
} from "@/lib/oauth-state";
import { getStorageProvider } from "@/lib/providers";
import { getSession } from "@/lib/session";

export const dynamic = "force-dynamic";

/**
 * Starts the connect flow for a storage provider: creates the PKCE pair and the opaque state,
 * seals both into an HttpOnly cookie and redirects to the provider's consent screen.
 */

function accountsUrl(query: Record<string, string>): URL {
  const url = new URL("/en/settings/accounts", env.APP_URL);
  for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
  return url;
}

function loginUrl(): URL {
  const url = new URL("/en/login", env.APP_URL);
  url.searchParams.set("next", "/settings/accounts");
  return url;
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ provider: string }> },
): Promise<NextResponse> {
  const { provider: providerKey } = await params;

  const session = await getSession();
  if (!session) return NextResponse.redirect(loginUrl());

  const provider = getStorageProvider(providerKey);
  if (!provider) return NextResponse.redirect(accountsUrl({ error: "provider" }));

  const { verifier, challenge } = createPkcePair();
  const state = createStateToken();
  const redirectUri = new URL(`/api/accounts/callback/${provider.key}`, env.APP_URL).toString();

  let sealedState: string;
  let authorizeUrl: string;
  try {
    sealedState = sealConnectState({
      state,
      codeVerifier: verifier,
      provider: provider.key,
      userId: session.user.id,
    });
    authorizeUrl = provider.buildAuthorizeUrl({
      state,
      codeChallenge: challenge,
      redirectUri,
      scopes: provider.scopesFor("read-only"),
    });
  } catch (error) {
    logger.error(
      { err: error instanceof Error ? error.message : String(error), provider: providerKey },
      "Could not start the provider connect flow",
    );
    return NextResponse.redirect(accountsUrl({ error: "config" }));
  }

  const response = NextResponse.redirect(authorizeUrl);
  response.cookies.set(CONNECT_STATE_COOKIE, sealedState, {
    httpOnly: true,
    sameSite: "lax",
    secure: env.isProduction,
    path: CONNECT_STATE_PATH,
    maxAge: CONNECT_STATE_MAX_AGE_SECONDS,
  });
  return response;
}
