import type { z } from "zod";
import { ProviderError } from "../../errors";
import { requestJson } from "../../http";
import type {
  DeltaPage,
  FilePage,
  ProviderAccountContext,
  Quota,
} from "../../types";
import type { OneDriveConfig } from "./oauth";
import {
  graphChildrenSchema,
  graphDeltaSchema,
  graphDriveSchema,
  mapGraphDeltaChange,
  mapGraphItem,
} from "./mappers";

/**
 * OneDrive read calls.
 * driveItem-list-children: learn.microsoft.com/graph/api/driveitem-list-children
 * drive:                   learn.microsoft.com/graph/api/drive-get
 * driveItem-delta:         learn.microsoft.com/graph/api/driveitem-delta
 */

const GRAPH = "https://graph.microsoft.com/v1.0";
const PROVIDER = "onedrive" as const;

/** `$select` for driveItem collections. Nested facets are not selected on assumption. */
const ITEM_SELECT = "id,name,size,file,folder,parentReference,lastModifiedDateTime,createdDateTime,webUrl";

async function getJson<T>(
  config: OneDriveConfig,
  accessToken: string,
  url: string,
  schema: z.ZodType<T>,
): Promise<T> {
  return requestJson(
    {
      provider: PROVIDER,
      url,
      headers: { authorization: `Bearer ${accessToken}` },
      fetchImpl: config.fetchImpl,
    },
    schema,
  );
}

export async function listFolder(
  config: OneDriveConfig,
  ctx: ProviderAccountContext,
  input: { folderId: string | null; pageToken?: string },
): Promise<FilePage> {
  // Graph pages by absolute URL, so a page token from an earlier call is used as it is.
  const url =
    input.pageToken ??
    (input.folderId === null
      ? `${GRAPH}/me/drive/root/children?$select=${encodeURIComponent(ITEM_SELECT)}`
      : `${GRAPH}/me/drive/items/${encodeURIComponent(input.folderId)}/children?$select=${encodeURIComponent(ITEM_SELECT)}`);

  const data = await getJson(config, ctx.accessToken, url, graphChildrenSchema);
  return {
    items: data.value.map(mapGraphItem),
    nextPageToken: data["@odata.nextLink"] ?? null,
  };
}

export async function getQuota(config: OneDriveConfig, ctx: ProviderAccountContext): Promise<Quota> {
  const data = await getJson(
    config,
    ctx.accessToken,
    `${GRAPH}/me/drive?$select=quota`,
    graphDriveSchema,
  );
  return {
    usedBytes: data.quota?.used ?? null,
    totalBytes: data.quota?.total ?? null,
  };
}

/**
 * `token=latest` asks for no items, only the current delta link: a "from now on" baseline.
 * The stored delta link is a full URL, which the next delta call uses as it is.
 */
export async function getDeltaBaseline(
  config: OneDriveConfig,
  ctx: ProviderAccountContext,
): Promise<string> {
  const data = await getJson(
    config,
    ctx.accessToken,
    `${GRAPH}/me/drive/root/delta?token=latest`,
    graphDeltaSchema,
  );
  const deltaLink = data["@odata.deltaLink"];
  if (!deltaLink) {
    throw new ProviderError("PROVIDER_ERROR", PROVIDER, "onedrive returned no delta link");
  }
  return deltaLink;
}

export async function listDelta(
  config: OneDriveConfig,
  ctx: ProviderAccountContext,
  input: { cursor: string },
): Promise<DeltaPage> {
  // An empty cursor means "start a delta baseline now" (used by the web layer after a full walk).
  if (input.cursor === "") {
    return { changes: [], cursor: await getDeltaBaseline(config, ctx), hasMore: false };
  }

  const data = await getJson(config, ctx.accessToken, input.cursor, graphDeltaSchema);
  const nextLink = data["@odata.nextLink"];
  const deltaLink = data["@odata.deltaLink"];
  const cursor = nextLink ?? deltaLink;
  if (!cursor) {
    throw new ProviderError("PROVIDER_ERROR", PROVIDER, "onedrive returned no delta continuation");
  }
  return {
    changes: data.value.map(mapGraphDeltaChange),
    cursor,
    hasMore: nextLink !== undefined,
  };
}
