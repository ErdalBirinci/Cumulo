import { randomUUID } from "node:crypto";
import { encryptSecret } from "@cumulo/core";
import { prisma } from "@cumulo/db";
import type { ProviderProfile, StorageProvider, TokenSet } from "@cumulo/providers";
import { writeAuditLog } from "@/lib/audit";
import { getKeyRing } from "@/lib/token-crypto";

/**
 * Stores a freshly connected account. A second connect of the same provider account updates the
 * existing row (the uniqueness key is userId + provider + providerAccountId), so a user can hold
 * two Google accounts but never two copies of one.
 *
 * Tokens are encrypted with the CloudAccount id as additional authenticated data, which ties a
 * ciphertext to its row: a token copied to another row fails to decrypt.
 */

export interface SaveConnectedAccountInput {
  userId: string;
  actorEmail: string | null;
  provider: StorageProvider;
  tokens: TokenSet;
  profile: ProviderProfile;
  ipAddress: string | null;
  userAgent: string | null;
}

export async function saveConnectedAccount(
  input: SaveConnectedAccountInput,
): Promise<void> {
  const ring = getKeyRing();
  const { userId, provider, tokens, profile } = input;

  const existing = await prisma.cloudAccount.findUnique({
    where: {
      userId_provider_providerAccountId: {
        userId,
        provider: provider.key,
        providerAccountId: profile.providerAccountId,
      },
    },
    select: { id: true, refreshTokenEnc: true },
  });

  const accountId = existing?.id ?? randomUUID();
  const accessTokenEnc = encryptSecret(tokens.accessToken, ring, accountId);
  const refreshTokenEnc = tokens.refreshToken
    ? encryptSecret(tokens.refreshToken, ring, accountId)
    : (existing?.refreshTokenEnc ?? null);

  const fields = {
    displayName: profile.displayName,
    email: profile.email,
    avatarUrl: profile.avatarUrl,
    status: "ACTIVE" as const,
    scopes: tokens.scopes,
    accessTokenEnc,
    refreshTokenEnc,
    tokenExpiresAt: tokens.expiresAt,
    refreshFailures: 0,
    syncError: null,
  };

  await prisma.cloudAccount.upsert({
    where: {
      userId_provider_providerAccountId: {
        userId,
        provider: provider.key,
        providerAccountId: profile.providerAccountId,
      },
    },
    create: {
      id: accountId,
      userId,
      provider: provider.key,
      providerAccountId: profile.providerAccountId,
      ...fields,
    },
    update: fields,
  });

  await writeAuditLog({
    userId,
    actorEmail: input.actorEmail,
    action: "ACCOUNT_CONNECTED",
    targetType: "cloud_account",
    targetId: accountId,
    metadata: { provider: provider.key, reconnected: Boolean(existing) },
    ipAddress: input.ipAddress,
    userAgent: input.userAgent,
  });
}

export interface ReconnectAccountInput {
  userId: string;
  actorEmail: string | null;
  accountId: string;
  provider: StorageProvider;
  tokens: TokenSet;
  profile: ProviderProfile;
  ipAddress: string | null;
  userAgent: string | null;
}

export type ReconnectResult =
  | { reconnected: true }
  | { reconnected: false; reason: "not_found" | "different_account" };

/**
 * Repairs an existing account after the provider asked for a new sign-in. The row keeps its id
 * and its indexed files; only the tokens and profile fields are replaced.
 *
 * The consent screen can return a different provider account (a user picks another Google
 * account). That is refused instead of silently moving the row to another cloud.
 */
export async function reconnectAccount(input: ReconnectAccountInput): Promise<ReconnectResult> {
  const { userId, accountId, provider, tokens, profile } = input;

  const account = await prisma.cloudAccount.findFirst({
    where: { id: accountId, userId, provider: provider.key },
    select: { id: true, providerAccountId: true },
  });
  if (!account) return { reconnected: false, reason: "not_found" };
  if (account.providerAccountId !== profile.providerAccountId) {
    return { reconnected: false, reason: "different_account" };
  }

  const ring = getKeyRing();
  await prisma.cloudAccount.update({
    where: { id: account.id },
    data: {
      displayName: profile.displayName,
      email: profile.email,
      avatarUrl: profile.avatarUrl,
      status: "ACTIVE",
      scopes: tokens.scopes,
      accessTokenEnc: encryptSecret(tokens.accessToken, ring, account.id),
      refreshTokenEnc: tokens.refreshToken
        ? encryptSecret(tokens.refreshToken, ring, account.id)
        : undefined,
      tokenExpiresAt: tokens.expiresAt,
      refreshFailures: 0,
      syncError: null,
    },
  });

  await writeAuditLog({
    userId,
    actorEmail: input.actorEmail,
    action: "ACCOUNT_CONNECTED",
    targetType: "cloud_account",
    targetId: account.id,
    metadata: { provider: provider.key, reconnected: true, via: "reconnect" },
    ipAddress: input.ipAddress,
    userAgent: input.userAgent,
  });

  return { reconnected: true };
}
