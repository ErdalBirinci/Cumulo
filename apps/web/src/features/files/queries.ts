import { prisma } from "@cumulo/db";

/**
 * Read-side queries for the unified browser. Every query filters on userId, so a crafted
 * accountId in the URL can never reach another user's rows.
 */

export interface AccountOption {
  id: string;
  provider: string;
  displayName: string;
  email: string | null;
}

export interface FileListItem {
  id: string;
  name: string;
  isFolder: boolean;
  sizeBytes: number | null;
  modifiedAt: Date | null;
  accountId: string;
  provider: string;
}

export async function listAccountOptions(userId: string): Promise<AccountOption[]> {
  return prisma.cloudAccount.findMany({
    where: { userId },
    select: { id: true, provider: true, displayName: true, email: true },
    orderBy: { createdAt: "asc" },
    take: 50,
  });
}

/** Top-level items (no parent in Cumulo) across all accounts, or for one account. */
export async function listRootFiles(
  userId: string,
  accountId: string | null,
  limit = 500,
): Promise<FileListItem[]> {
  const rows = await prisma.file.findMany({
    where: {
      userId,
      parentId: null,
      inTrash: false,
      ...(accountId ? { accountId } : {}),
    },
    select: {
      id: true,
      name: true,
      isFolder: true,
      sizeBytes: true,
      providerModifiedAt: true,
      accountId: true,
      account: { select: { provider: true } },
    },
    orderBy: [{ isFolder: "desc" }, { nameLower: "asc" }],
    take: limit,
  });

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    isFolder: row.isFolder,
    // BigInt does not cross the server/client boundary, and a byte count fits comfortably in a
    // double (2^53 bytes is about 9 PB).
    sizeBytes: row.sizeBytes === null ? null : Number(row.sizeBytes),
    modifiedAt: row.providerModifiedAt,
    accountId: row.accountId,
    provider: row.account.provider,
  }));
}
