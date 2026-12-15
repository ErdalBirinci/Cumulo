import { z } from "zod";
import { ProviderError } from "../../errors";
import { requestJson } from "../../http";
import type { DeltaChange, DeltaPage, ProviderAccountContext } from "../../types";
import type { GoogleDriveConfig } from "./oauth";
import { mapDriveFile, type DriveFile } from "./mappers";

/**
 * Google Drive incremental sync.
 * changes.getStartPageToken: developers.google.com/drive/api/reference/rest/v3/changes/getStartPageToken
 * changes.list:              developers.google.com/drive/api/reference/rest/v3/changes/list
 *
 * `changes.list` returns every change since the page token, including removals. A page that is not
 * the last one carries `nextPageToken`; the last page carries `newStartPageToken`, which is the
 * token for the next delta run.
 */

const API_BASE = "https://www.googleapis.com/drive/v3";
const PROVIDER = "google-drive" as const;
const MAX_PAGE_SIZE = 1000;

const CHANGE_FILE_FIELDS = [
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

const CHANGE_LIST_FIELDS = `nextPageToken,newStartPageToken,changes(fileId,removed,file(${CHANGE_FILE_FIELDS}))`;

const startPageTokenSchema = z.object({
  startPageToken: z.string().min(1),
});

const changeListSchema = z.object({
  nextPageToken: z.string().optional(),
  newStartPageToken: z.string().optional(),
  changes: z
    .array(
      z.object({
        fileId: z.string().min(1),
        removed: z.boolean().optional(),
        file: z
          .object({
            id: z.string().min(1),
            name: z.string().optional(),
            mimeType: z.string().optional(),
            size: z.string().optional(),
            modifiedTime: z.string().optional(),
            createdTime: z.string().optional(),
            parents: z.array(z.string()).optional(),
            md5Checksum: z.string().optional(),
            trashed: z.boolean().optional(),
            webViewLink: z.string().optional(),
            iconLink: z.string().optional(),
          })
          .optional(),
      }),
    )
    .default([]),
});

/** The token that means "changes from now on". A full walk stores it as the delta baseline. */
export async function getStartPageToken(
  config: GoogleDriveConfig,
  accessToken: string,
): Promise<string> {
  const url = new URL(`${API_BASE}/changes/startPageToken`);
  const data = await requestJson(
    {
      provider: PROVIDER,
      url: url.toString(),
      headers: { authorization: `Bearer ${accessToken}` },
      fetchImpl: config.fetchImpl,
    },
    startPageTokenSchema,
  );
  return data.startPageToken;
}

export async function listChanges(
  config: GoogleDriveConfig,
  ctx: ProviderAccountContext,
  input: { cursor: string },
): Promise<DeltaPage> {
  const url = new URL(`${API_BASE}/changes`);
  url.searchParams.set("pageToken", input.cursor);
  url.searchParams.set("pageSize", String(MAX_PAGE_SIZE));
  url.searchParams.set("includeRemoved", "true");
  url.searchParams.set("fields", CHANGE_LIST_FIELDS);

  const data = await requestJson(
    {
      provider: PROVIDER,
      url: url.toString(),
      headers: { authorization: `Bearer ${ctx.accessToken}` },
      fetchImpl: config.fetchImpl,
    },
    changeListSchema,
  );

  const changes: DeltaChange[] = [];
  for (const change of data.changes) {
    if (change.removed === true || change.file?.trashed === true) {
      changes.push({ kind: "deleted", providerFileId: change.fileId, path: null });
      continue;
    }
    // A change with neither a file nor the removed flag tells us nothing to apply.
    if (!change.file) continue;
    changes.push({ kind: "upsert", file: mapDriveFile(change.file as DriveFile), path: null });
  }

  const cursor = data.nextPageToken ?? data.newStartPageToken;
  if (!cursor) {
    // Documented responses always carry one of the two tokens; without it the run cannot resume.
    throw new ProviderError(
      "PROVIDER_ERROR",
      PROVIDER,
      "google-drive changes page has no continuation token",
      { status: 200 },
    );
  }

  return { changes, cursor, hasMore: Boolean(data.nextPageToken) };
}
