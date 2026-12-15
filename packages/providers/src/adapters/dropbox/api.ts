import type { ZodType } from "zod";
import { ProviderError, isProviderError } from "../../errors";
import { requestJson } from "../../http";
import type { DeltaChange, DeltaPage, FilePage, ProviderAccountContext } from "../../types";
import type { DropboxConfig } from "./oauth";
import { cursorSchema, entryPath, listFolderSchema, mapEntry } from "./mappers";

/**
 * Dropbox read calls.
 * files/list_folder:          docs.dropboxapi.com/dropbox-api/api-reference/user-endpoints/files/list-folder
 * files/list_folder/continue: .../files/list-folder-continue
 * files/list_folder/get_latest_cursor: .../files/list-folder-get-latest-cursor
 */

const RPC_BASE = "https://api.dropboxapi.com/2";
const PROVIDER = "dropbox" as const;

async function post<T>(
  config: DropboxConfig,
  ctx: ProviderAccountContext,
  path: string,
  body: unknown,
  schema: ZodType<T>,
): Promise<T> {
  return requestJson(
    {
      provider: PROVIDER,
      url: `${RPC_BASE}${path}`,
      method: "POST",
      headers: {
        authorization: `Bearer ${ctx.accessToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
      fetchImpl: config.fetchImpl,
    },
    schema,
  );
}

export async function listFolder(
  config: DropboxConfig,
  ctx: ProviderAccountContext,
  input: { folderId: string | null; pageToken?: string },
): Promise<FilePage> {
  // A page token is a Dropbox cursor; every later page of the same folder comes from /continue.
  const data = input.pageToken
    ? await post(config, ctx, "/files/list_folder/continue", { cursor: input.pageToken }, listFolderSchema)
    : await post(
        config,
        ctx,
        "/files/list_folder",
        // A Dropbox entry id ("id:...") is an accepted path value. "" is the account root.
        { path: input.folderId ?? "", recursive: false, include_deleted: false },
        listFolderSchema,
      );

  return {
    // Dropbox reports no per-child parent id, so the listed folder is the parent of every entry.
    items: data.entries
      .map((entry) => mapEntry(entry, input.folderId))
      .filter((item) => item !== null),
    nextPageToken: data.has_more ? data.cursor : null,
  };
}

/**
 * A cursor that means "from now on", taken without listing the tree. It is stored after a full
 * walk, so the next sync only asks for changes.
 */
export async function getDeltaBaseline(config: DropboxConfig, ctx: ProviderAccountContext): Promise<string> {
  const data = await post(
    config,
    ctx,
    "/files/list_folder/get_latest_cursor",
    { path: "", recursive: true, include_deleted: false },
    cursorSchema,
  );
  return data.cursor;
}

/**
 * Changes since `cursor`. The cursor from list_folder/continue covers the whole tree when it came
 * from a recursive listing, which is what the baseline does. A reset cursor answers 409; that
 * becomes GONE so the caller can start a full walk again.
 */
export async function listDelta(
  config: DropboxConfig,
  ctx: ProviderAccountContext,
  input: { cursor: string },
): Promise<DeltaPage> {
  let data;
  try {
    data = await post(config, ctx, "/files/list_folder/continue", { cursor: input.cursor }, listFolderSchema);
  } catch (error) {
    if (isProviderError(error) && error.status === 409) {
      throw new ProviderError("GONE", PROVIDER, "dropbox delta cursor was reset", { status: 409 });
    }
    throw error;
  }

  const changes: DeltaChange[] = [];
  for (const entry of data.entries) {
    if (entry[".tag"] === "deleted") {
      // A deleted entry has a path and no id.
      changes.push({ kind: "deleted", providerFileId: null, path: entryPath(entry) });
    } else {
      const file = mapEntry(entry, null);
      if (file) changes.push({ kind: "upsert", file, path: entryPath(entry) });
    }
  }

  return { changes, cursor: data.cursor, hasMore: data.has_more };
}
