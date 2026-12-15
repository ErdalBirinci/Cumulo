import { decryptSecret, logger } from "@cumulo/core";
import { prisma } from "@cumulo/db";
import { writeAuditLog } from "@/lib/audit";
import { getStorageProvider } from "@/lib/providers";
import { getKeyRing } from "@/lib/token-crypto";

/**
 * Disconnects an account: revoke at the provider first (best effort), then delete the row.
 *
 * Files in the provider are never touched. Deleting the CloudAccount row cascades to its File
 * rows, sync runs and webhook channels. If the provider refuses the revoke, the local delete
 * still happens and the audit entry records `provider_revoked: false`.
 */

export interface DisconnectInput {
  userId: string;
  actorEmail: string | null;
  accountId: string;
  ipAddress: string | null;
  userAgent: string | null;
}

export async function disconnectAccount(
  input: DisconnectInput,
): Promise<{ disconnected: boolean; providerRevoked: boolean }> {
  const account = await prisma.cloudAccount.findFirst({
    where: { id: input.accountId, userId: input.userId },
    select: {
      id: true,
      provider: true,
      accessTokenEnc: true,
      refreshTokenEnc: true,
    },
  });
  if (!account) return { disconnected: false, providerRevoked: false };

  let providerRevoked = false;
  const provider = getStorageProvider(account.provider);
  // Microsoft has no revocation endpoint, so only providers with `revoke` are called.
  if (provider?.revoke && (account.accessTokenEnc || account.refreshTokenEnc)) {
    try {
      const ring = getKeyRing();
      const accessToken = account.accessTokenEnc
        ? decryptSecret(account.accessTokenEnc, ring, account.id)
        : "";
      const refreshToken = account.refreshTokenEnc
        ? decryptSecret(account.refreshTokenEnc, ring, account.id)
        : null;
      await provider.revoke({ accessToken, refreshToken });
      providerRevoked = true;
    } catch (error) {
      logger.warn(
        {
          err: error instanceof Error ? error.message : String(error),
          provider: account.provider,
          revoked: false,
        },
        "Provider token revocation failed; removing the local account anyway",
      );
    }
  }

  await prisma.cloudAccount.deleteMany({ where: { id: account.id, userId: input.userId } });

  await writeAuditLog({
    userId: input.userId,
    actorEmail: input.actorEmail,
    action: "ACCOUNT_DISCONNECTED",
    targetType: "cloud_account",
    targetId: account.id,
    metadata: { provider: account.provider, provider_revoked: providerRevoked },
    ipAddress: input.ipAddress,
    userAgent: input.userAgent,
  });

  return { disconnected: true, providerRevoked };
}
