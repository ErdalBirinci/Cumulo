import { z } from "zod";
import type { DeltaChange, NormalizedFile } from "../../types";

/**
 * Microsoft Graph schemas and mapping.
 * driveItem: learn.microsoft.com/graph/api/resources/driveitem
 * hashes:    learn.microsoft.com/graph/api/resources/hashes
 *
 * sha256Hash is documented as "not supported. Don't use." so it is ignored here. quickXorHash is
 * the only hash Microsoft guarantees for both home and work/school OneDrive; sha1Hash is a fallback.
 */

const hashesSchema = z
  .object({
    quickXorHash: z.string().optional(),
    sha1Hash: z.string().optional(),
  })
  .optional();

const driveItemSchema = z.object({
  id: z.string().min(1),
  name: z.string().optional(),
  size: z.number().optional(),
  file: z
    .object({
      mimeType: z.string().optional(),
      hashes: hashesSchema,
    })
    .optional(),
  folder: z.object({ childCount: z.number().optional() }).optional(),
  parentReference: z.object({ id: z.string().optional() }).optional(),
  lastModifiedDateTime: z.string().optional(),
  createdDateTime: z.string().optional(),
  webUrl: z.string().optional(),
  deleted: z.record(z.string(), z.unknown()).optional(),
});

export type GraphDriveItem = z.infer<typeof driveItemSchema>;

export const graphChildrenSchema = z.object({
  value: z.array(driveItemSchema).default([]),
  "@odata.nextLink": z.string().optional(),
});

export const graphDeltaSchema = z.object({
  value: z.array(driveItemSchema).default([]),
  "@odata.nextLink": z.string().optional(),
  "@odata.deltaLink": z.string().optional(),
});

export const graphMeSchema = z.object({
  id: z.string().min(1),
  mail: z.string().nullable().optional(),
  userPrincipalName: z.string().optional(),
  displayName: z.string().optional(),
});

export const graphDriveSchema = z.object({
  quota: z
    .object({
      used: z.number().optional(),
      total: z.number().optional(),
    })
    .optional(),
});

function parseGraphDate(value: string | undefined): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function checksumOf(item: GraphDriveItem): {
  checksum: string | null;
  checksumKind: NormalizedFile["checksumKind"];
} {
  const hashes = item.file?.hashes;
  if (hashes?.quickXorHash) return { checksum: hashes.quickXorHash, checksumKind: "quickxor" };
  if (hashes?.sha1Hash) return { checksum: hashes.sha1Hash, checksumKind: "sha1" };
  return { checksum: null, checksumKind: null };
}

export function mapGraphItem(item: GraphDriveItem): NormalizedFile {
  const { checksum, checksumKind } = checksumOf(item);
  return {
    providerFileId: item.id,
    name: item.name?.trim() || "Untitled",
    isFolder: item.folder !== undefined,
    mimeType: item.file?.mimeType ?? null,
    // A folder may report a size; the index keeps whatever the provider says.
    sizeBytes: item.size ?? null,
    modifiedAt: parseGraphDate(item.lastModifiedDateTime),
    createdAt: parseGraphDate(item.createdDateTime),
    parentProviderId: item.parentReference?.id ?? null,
    checksum,
    checksumKind,
    webUrl: item.webUrl ?? null,
    iconUrl: null,
    inTrash: false,
  };
}

export function isDeletedItem(item: GraphDriveItem): boolean {
  return item.deleted !== undefined;
}

/**
 * One delta entry becomes one change. Graph does not populate parentReference.path in delta
 * responses, so the upsert carries no path; the caller keeps the path it already stored.
 */
export function mapGraphDeltaChange(item: GraphDriveItem): DeltaChange {
  if (isDeletedItem(item)) {
    return { kind: "deleted", providerFileId: item.id, path: null };
  }
  return { kind: "upsert", file: mapGraphItem(item), path: null };
}
