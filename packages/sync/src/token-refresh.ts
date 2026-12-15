import { decryptSecret, encryptSecret, logger, type KeyRing } from "@cumulo/core";
import { prisma } from "@cumulo/db";
import { isProviderError, type ProviderRegistry } from "@cumulo/providers";

/**
 * Token refresh with a per-account Postgres advisory lock.
 *
 * Two sync runs for the same account can reach the refresh point at the same instant (a manual
 * run and the nightly sweep, or two workers). Without a lock both would send the same refresh
 * token; providers that rotate refresh tokens then reject the second call and the account drops
 * to REAUTH_REQUIRED for no reason. The lock makes the check and the refresh one step: the second
 * caller sees a fresh token and does no network call.
 *
 * The lock is transaction-scoped, so a crash releases it with the rollback.
 */

export const TOKEN_REFRESH_MARGIN_MS = 60_000;
const ERROR_TEXT_LIMIT = 300;

export type TokenRefreshOutcome =
  | { status: "refreshed"; accessToken: string }
  | { status: "fresh"; accessToken: string }
  | { status: "no_refresh_token"; accessToken: string }
  | { status: "not_found" }
  | { status: "reauth" }
  | { status: "failed"; message: string };

function safeMessage(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  return text.slice(0, ERROR_TEXT_LIMIT);
}

export async function refreshAccountToken(input: {
  providers: ProviderRegistry;
  keyRing: KeyRing;
  accountId: string;
  /** Refresh even when the token is not close to expiry (a forced refresh from a queue job). */
  force?: boolean;
}): Promise<TokenRefreshOutcome> {
  const { providers, keyRing, accountId } = input;

  return prisma.$transaction(async (tx): Promise<TokenRefreshOutcome> => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${accountId}))`;

    const account = await tx.cloudAccount.findFirst({
      where: { id: accountId },
      select: {
        id: true,
        provider: true,
        accessTokenEnc: true,
        refreshTokenEnc: true,
        tokenExpiresAt: true,
      },
    });
    if (!account?.accessTokenEnc) return { status: "not_found" };

    const currentAccessToken = decryptSecret(account.accessTokenEnc, keyRing, account.id);
    const expiresSoon =
      account.tokenExpiresAt !== null &&
      account.tokenExpiresAt.getTime() - Date.now() < TOKEN_REFRESH_MARGIN_MS;

    // Another caller refreshed while this one waited for the lock.
    if (expiresSoon === false && !input.force) {
      return { status: "fresh", accessToken: currentAccessToken };
    }
    if (!account.refreshTokenEnc) {
      return { status: "no_refresh_token", accessToken: currentAccessToken };
    }

    const provider = providers.get(account.provider);
    if (!provider) return { status: "failed", message: "No provider adapter for this account" };

    try {
      const refreshToken = decryptSecret(account.refreshTokenEnc, keyRing, account.id);
      const refreshed = await provider.refresh(refreshToken);
      await tx.cloudAccount.update({
        where: { id: account.id },
        data: {
          accessTokenEnc: encryptSecret(refreshed.accessToken, keyRing, account.id),
          refreshTokenEnc: refreshed.refreshToken
            ? encryptSecret(refreshed.refreshToken, keyRing, account.id)
            : account.refreshTokenEnc,
          tokenExpiresAt: refreshed.expiresAt,
          lastRefreshedAt: new Date(),
          refreshFailures: 0,
        },
      });
      return { status: "refreshed", accessToken: refreshed.accessToken };
    } catch (error) {
      if (isProviderError(error) && error.code === "UNAUTHORIZED") {
        return { status: "reauth" };
      }
      const message = safeMessage(error);
      logger.warn({ err: message, accountId: account.id }, "Token refresh failed");
      return { status: "failed", message };
    }
  });
}
