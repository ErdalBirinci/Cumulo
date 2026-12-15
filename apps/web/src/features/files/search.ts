import { prisma } from "@cumulo/db";

/**
 * Cross-account search over the metadata index. Postgres only: no provider call, so the result
 * covers every connected account in one query and never leaves the user's own rows.
 */

export interface SearchResultItem {
  id: string;
  name: string;
  isFolder: boolean;
  sizeBytes: number | null;
  modifiedAt: Date | null;
  path: string | null;
  accountId: string;
  accountName: string;
  provider: string;
}

export interface SearchOptions {
  /** Provider registry key, for example "dropbox". */
  provider?: string;
  kind?: "file" | "folder";
  /** 1-based page number. */
  page?: number;
}

export interface SearchResult {
  items: SearchResultItem[];
  /** True when the next page exists. */
  hasMore: boolean;
}

/** Short queries are not searched: a two-letter contains match is mostly noise. */
export const MIN_SEARCH_LENGTH = 2;
export const SEARCH_PAGE_SIZE = 50;

export async function searchFiles(
  userId: string,
  rawQuery: string,
  options: SearchOptions = {},
): Promise<SearchResult> {
  const query = rawQuery.trim();
  if (query.length < MIN_SEARCH_LENGTH) return { items: [], hasMore: false };

  const page = Math.max(1, Math.floor(options.page ?? 1));

  const rows = await prisma.file.findMany({
    where: {
      userId,
      inTrash: false,
      OR: [
        { name: { contains: query, mode: "insensitive" } },
        { path: { contains: query, mode: "insensitive" } },
      ],
      ...(options.provider ? { account: { provider: options.provider } } : {}),
      ...(options.kind ? { isFolder: options.kind === "folder" } : {}),
    },
    select: {
      id: true,
      name: true,
      isFolder: true,
      sizeBytes: true,
      providerModifiedAt: true,
      path: true,
      accountId: true,
      account: { select: { displayName: true, provider: true } },
    },
    orderBy: [{ isFolder: "desc" }, { nameLower: "asc" }, { id: "asc" }],
    take: SEARCH_PAGE_SIZE + 1,
    skip: (page - 1) * SEARCH_PAGE_SIZE,
  });

  const hasMore = rows.length > SEARCH_PAGE_SIZE;

  return {
    items: rows.slice(0, SEARCH_PAGE_SIZE).map((row) => ({
      id: row.id,
      name: row.name,
      isFolder: row.isFolder,
      sizeBytes: row.sizeBytes === null ? null : Number(row.sizeBytes),
      modifiedAt: row.providerModifiedAt,
      path: row.path,
      accountId: row.accountId,
      accountName: row.account.displayName,
      provider: row.account.provider,
    })),
    hasMore,
  };
}
