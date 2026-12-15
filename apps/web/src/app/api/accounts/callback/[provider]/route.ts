import { NextResponse, type NextRequest } from "next/server";
import { logger, secretsEqual } from "@cumulo/core";
import { clientIp } from "@/lib/audit";
import { env } from "@/lib/env";
import { CONNECT_STATE_COOKIE, CONNECT_STATE_PATH, openConnectState } from "@/lib/oauth-state";
import { getStorageProvider } from "@/lib/providers";
import { getSession } from "@/lib/session";
import { reconnectAccount, saveConnectedAccount } from "@/features/accounts/connect";

export const dynamic = "force-dynamic";

/**
 * OAuth redirect target for every storage provider: /api/accounts/callback/{provider}.
 *
 * Checks, in order: an authenticated session, the sealed state cookie, a matching state parameter,
 * the same provider and the same user. Only then is the code exchanged. The cookie is single-use
 * (cleared on every response path) and expires after ten minutes.
 */

function accountsUrl(query: Record<string, string>): URL {
  const url = new URL("/en/settings/accounts", env.APP_URL);
  for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
  return url;
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ provider: string }> },
): Promise<NextResponse> {
  const { provider: providerKey } = await params;

  function finish(response: NextResponse): NextResponse {
    response.cookies.set(CONNECT_STATE_COOKIE, "", {
      httpOnly: true,
      sameSite: "lax",
      secure: env.isProduction,
      path: CONNECT_STATE_PATH,
      maxAge: 0,
    });
    return response;
  }

  function fail(reason: string): NextResponse {
    return finish(NextResponse.redirect(accountsUrl({ error: reason })));
  }

  const session = await getSession();
  if (!session) {
    const login = new URL("/en/login", env.APP_URL);
    login.searchParams.set("next", "/settings/accounts");
    return finish(NextResponse.redirect(login));
  }

  // The consent screen returned an error: "access_denied" when the user pressed Cancel.
  const providerError = request.nextUrl.searchParams.get("error");
  if (providerError) return fail(providerError === "access_denied" ? "denied" : "connect");

  const code = request.nextUrl.searchParams.get("code");
  const returnedState = request.nextUrl.searchParams.get("state");
  const stored = openConnectState(request.cookies.get(CONNECT_STATE_COOKIE)?.value);

  if (!code || !returnedState || !stored) return fail("state");
  if (!secretsEqual(returnedState, stored.state)) return fail("state");
  if (stored.provider !== providerKey || stored.userId !== session.user.id) return fail("state");

  const provider = getStorageProvider(providerKey);
  if (!provider) return fail("provider");

  let tokens;
  let profile;
  try {
    const redirectUri = new URL(`/api/accounts/callback/${provider.key}`, env.APP_URL).toString();
    tokens = await provider.exchangeCode({
      code,
      codeVerifier: stored.codeVerifier,
      redirectUri,
    });
    profile = await provider.getProfile(tokens.accessToken);
  } catch (error) {
    logger.error(
      { err: error instanceof Error ? error.message : String(error), provider: providerKey },
      "Provider connect failed",
    );
    return fail("connect");
  }

  const ipAddress = clientIp(request.headers.get("x-forwarded-for"));
  const userAgent = request.headers.get("user-agent")?.slice(0, 300) ?? null;

  try {
    if (stored.reconnectAccountId) {
      const result = await reconnectAccount({
        userId: session.user.id,
        actorEmail: session.user.email,
        accountId: stored.reconnectAccountId,
        provider,
        tokens,
        profile,
        ipAddress,
        userAgent,
      });
      if (!result.reconnected) {
        return fail(result.reason === "different_account" ? "account" : "invalid");
      }
      return finish(NextResponse.redirect(accountsUrl({ reconnected: provider.key })));
    }

    await saveConnectedAccount({
      userId: session.user.id,
      actorEmail: session.user.email,
      provider,
      tokens,
      profile,
      ipAddress,
      userAgent,
    });
  } catch (error) {
    logger.error(
      { err: error instanceof Error ? error.message : String(error), provider: providerKey },
      "Could not store the connected account",
    );
    return fail("connect");
  }

  return finish(NextResponse.redirect(accountsUrl({ connected: provider.key })));
}
