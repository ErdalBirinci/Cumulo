import { requestJson } from "../../http";
import type { FilePage, ProviderAccountContext, Quota } from "../../types";
import type { GoogleDriveConfig } from "./oauth";
import { driveAboutSchema, driveFileListSchema, mapDriveFile, parseDriveSize } from "./mappers";

/**
 * Google Drive read calls.
 * files.list: developers.google.com/drive/api/reference/rest/v3/files/list
 * about.get:  developers.google.com/drive/api/reference/rest/v3/about/get
 */

const API_BASE = "https://www.googleapis.com/drive/v3";
const PROVIDER = "google-drive" as const;
const MAX_PAGE_SIZE = 1000;

const FILE_FIELDS = [
  "id",
  "name",
  "mimeType",
  "size",
  "modifiedTime",
  "createdTime",
  "parents",
  "md5Checksum",
  "trashed",
  "webViewLink",
  "iconLink",
].join(",");

const LIST_FIELDS = `nextPageToken,files(${FILE_FIELDS})`;

/** Escapes a value for a single-quoted Drive query string. */
export function escapeDriveQueryValue(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

export async function listFolder(
  config: GoogleDriveConfig,
  ctx: ProviderAccountContext,
  input: { folderId: string | null; pageToken?: string },
): Promise<FilePage> {
  const url = new URL(`${API_BASE}/files`);
  const parent = input.folderId ?? "root";
  url.searchParams.set("q", `'${escapeDriveQueryValue(parent)}' in parents and trashed = false`);
  url.searchParams.set("fields", LIST_FIELDS);
  url.searchParams.set("pageSize", String(MAX_PAGE_SIZE));
  if (input.pageToken) url.searchParams.set("pageToken", input.pageToken);

  const data = await requestJson(
    {
      provider: PROVIDER,
      url: url.toString(),
      headers: { authorization: `Bearer ${ctx.accessToken}` },
      fetchImpl: config.fetchImpl,
    },
    driveFileListSchema,
  );

  return {
    items: data.files.map(mapDriveFile),
    nextPageToken: data.nextPageToken ?? null,
  };
}

export async function getQuota(
  config: GoogleDriveConfig,
  ctx: ProviderAccountContext,
): Promise<Quota> {
  const url = new URL(`${API_BASE}/about`);
  url.searchParams.set("fields", "storageQuota(limit,usage)");
  const data = await requestJson(
    {
      provider: PROVIDER,
      url: url.toString(),
      headers: { authorization: `Bearer ${ctx.accessToken}` },
      fetchImpl: config.fetchImpl,
    },
    driveAboutSchema,
  );
  // `limit` is absent when the account has no storage limit.
  return {
    usedBytes: parseDriveSize(data.storageQuota?.usage),
    totalBytes: parseDriveSize(data.storageQuota?.limit),
  };
}
