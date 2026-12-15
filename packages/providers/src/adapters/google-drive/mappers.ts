import { z } from "zod";
import type { NormalizedFile } from "../../types";

/** Google Drive mime type for folders. */
export const FOLDER_MIME_TYPE = "application/vnd.google-apps.folder";

const driveFileSchema = z.object({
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
});

export type DriveFile = z.infer<typeof driveFileSchema>;

export const driveFileListSchema = z.object({
  nextPageToken: z.string().optional(),
  files: z.array(driveFileSchema).default([]),
});

export const driveAboutSchema = z.object({
  user: z
    .object({
      displayName: z.string().optional(),
      emailAddress: z.string().optional(),
    })
    .optional(),
  storageQuota: z
    .object({
      limit: z.string().optional(),
      usage: z.string().optional(),
    })
    .optional(),
});

export function parseDriveSize(value: string | undefined): number | null {
  if (value === undefined) return null;
  const size = Number(value);
  return Number.isFinite(size) && size >= 0 ? size : null;
}

function parseDriveDate(value: string | undefined): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function mapDriveFile(file: DriveFile): NormalizedFile {
  const mimeType = file.mimeType ?? null;
  return {
    providerFileId: file.id,
    name: file.name?.trim() || "Untitled",
    isFolder: mimeType === FOLDER_MIME_TYPE,
    mimeType,
    sizeBytes: parseDriveSize(file.size),
    modifiedAt: parseDriveDate(file.modifiedTime),
    createdAt: parseDriveDate(file.createdTime),
    parentProviderId: file.parents?.[0] ?? null,
    // Drive reports md5Checksum only for binary content; Docs, Sheets and folders have none.
    checksum: file.md5Checksum ?? null,
    checksumKind: file.md5Checksum ? "md5" : null,
    webUrl: file.webViewLink ?? null,
    iconUrl: file.iconLink ?? null,
    inTrash: file.trashed ?? false,
  };
}
