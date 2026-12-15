import { z } from "zod";
import type { NormalizedFile } from "../../types";

/**
 * Dropbox response schemas and entry mapping.
 *
 * Metadata entries are a tagged union: `.tag` is "file", "folder" or "deleted". Dropbox reports no
 * mime type, no created time and no per-child parent id in a listing, so those values are null or
 * filled in by the caller that knows which folder it listed.
 * Reference: docs.dropboxapi.com/dropbox-api/api-reference/user-endpoints/files/list-folder
 */

const entryBase = {
  name: z.string(),
  // Null when the folder holding the entry is not mounted.
  path_display: z.string().nullable().optional(),
  path_lower: z.string().nullable().optional(),
};

export const fileEntrySchema = z.object({
  ".tag": z.literal("file"),
  id: z.string().min(1),
  ...entryBase,
  size: z.number().optional(),
  server_modified: z.string().optional(),
  client_modified: z.string().optional(),
  content_hash: z.string().optional(),
});

export const folderEntrySchema = z.object({
  ".tag": z.literal("folder"),
  id: z.string().min(1),
  ...entryBase,
});

// A deleted entry carries a path but no id, so the index must remove it by path.
export const deletedEntrySchema = z.object({
  ".tag": z.literal("deleted"),
  ...entryBase,
});

export const entrySchema = z.discriminatedUnion(".tag", [
  fileEntrySchema,
  folderEntrySchema,
  deletedEntrySchema,
]);

export type DropboxEntry = z.infer<typeof entrySchema>;

export const listFolderSchema = z.object({
  entries: z.array(entrySchema).default([]),
  cursor: z.string().min(1),
  has_more: z.boolean(),
});

export const cursorSchema = z.object({
  cursor: z.string().min(1),
});

export const accountSchema = z.object({
  account_id: z.string().min(1),
  email: z.string().optional(),
  name: z.object({ display_name: z.string().optional() }).optional(),
  profile_photo_url: z.string().optional(),
});

export const spaceUsageSchema = z.object({
  used: z.number(),
  allocation: z.object({ ".tag": z.string().optional(), allocated: z.number().optional() }).optional(),
});

function parseDate(value: string | undefined): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Maps a live file or folder entry. A deleted entry returns null; a listing of live items cannot
 * contain one (the request sends `include_deleted: false`).
 */
export function mapEntry(entry: DropboxEntry, parentProviderId: string | null): NormalizedFile | null {
  if (entry[".tag"] === "deleted") return null;

  const base = {
    providerFileId: entry.id,
    name: entry.name.trim() || "Untitled",
    parentProviderId,
    // Dropbox reports neither a mime type nor a created time.
    mimeType: null,
    createdAt: null,
    webUrl: null,
    iconUrl: null,
    inTrash: false,
  };

  if (entry[".tag"] === "folder") {
    return { ...base, isFolder: true, sizeBytes: null, modifiedAt: null, checksum: null, checksumKind: null };
  }

  return {
    ...base,
    isFolder: false,
    sizeBytes: entry.size ?? null,
    modifiedAt: parseDate(entry.server_modified),
    // Dropbox content_hash is its own algorithm, not md5 or sha256.
    checksum: entry.content_hash ?? null,
    checksumKind: entry.content_hash ? "dropbox-content-hash" : null,
  };
}

/** Path of a delta entry, used for upserts and for removals (which have no id). */
export function entryPath(entry: DropboxEntry): string | null {
  return entry.path_display ?? entry.path_lower ?? null;
}
