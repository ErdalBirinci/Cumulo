import { prisma } from "@cumulo/db";

/**
 * Duplicate finder over the metadata index. Two files are treated as copies when they share the
 * same lower-cased name and the same size. The index stores names, sizes and paths only, so this
 * runs in one database query and never touches a provider.
 */

export interface DuplicateCopy {
  id: string;
  name: string;
  path: string | null;
  accountName: string;
  provider: string;
}

export interface DuplicateGroup {
  name: string;
  sizeBytes: number;
  copies: DuplicateCopy[];
}

export const DUPLICATE_GROUP_LIMIT = 50;

export async function findDuplicateGroups(userId: string): Promise<DuplicateGroup[]> {
  const keys = await prisma.$queryRaw<Array<{ name_lower: string; size_bytes: bigint }>>`
    SELECT name_lower, size_bytes
    FROM file
    WHERE user_id = ${userId}::uuid
      AND is_folder = false
      AND in_trash = false
      AND size_bytes > 0
    GROUP BY name_lower, size_bytes
    HAVING count(*) > 1
    ORDER BY size_bytes DESC, name_lower ASC
    LIMIT ${DUPLICATE_GROUP_LIMIT}`;

  if (keys.length === 0) return [];

  const rows = await prisma.file.findMany({
    where: {
      userId,
      isFolder: false,
      inTrash: false,
      OR: keys.map((key) => ({ nameLower: key.name_lower, sizeBytes: key.size_bytes })),
    },
    select: {
      id: true,
      name: true,
      nameLower: true,
      sizeBytes: true,
      path: true,
      account: { select: { displayName: true, provider: true } },
    },
    orderBy: [{ nameLower: "asc" }, { accountId: "asc" }, { path: "asc" }],
    take: 1_000,
  });

  const groups = new Map<string, DuplicateGroup>();
  for (const row of rows) {
    if (row.sizeBytes === null) continue;
    const key = `${row.nameLower}|${row.sizeBytes.toString()}`;
    let group = groups.get(key);
    if (!group) {
      group = { name: row.name, sizeBytes: Number(row.sizeBytes), copies: [] };
      groups.set(key, group);
    }
    group.copies.push({
      id: row.id,
      name: row.name,
      path: row.path,
      accountName: row.account.displayName,
      provider: row.account.provider,
    });
  }

  return [...groups.values()]
    .filter((group) => group.copies.length > 1)
    .sort((a, b) => b.sizeBytes - a.sizeBytes);
}
