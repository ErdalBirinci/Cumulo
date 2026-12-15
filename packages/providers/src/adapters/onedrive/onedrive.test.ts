import { describe, expect, it, vi } from "vitest";
import { ProviderError } from "../../errors";
import type { ProviderAccountContext } from "../../types";
import { createOneDriveProvider } from "./index";
import {
  GRAPH_SCOPE_FILES_READ,
  GRAPH_SCOPE_FILES_READ_WRITE,
  GRAPH_SCOPE_OFFLINE_ACCESS,
  GRAPH_SCOPE_USER_READ,
} from "./oauth";

/**
 * OneDrive adapter tests against a stubbed fetch. No network: every response is a fixture written
 * from the shapes documented on learn.microsoft.com/graph.
 */

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

type FetchCall = { url: string; init: RequestInit };

function stubFetch(response: Response | (() => Response)) {
  const calls: FetchCall[] = [];
  const impl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init: init ?? {} });
    return typeof response === "function" ? response() : response.clone();
  });
  return { impl: impl as unknown as typeof fetch, calls };
}

const config = (fetchImpl: typeof fetch) => ({
  clientId: "graph-client-id",
  clientSecret: "graph-client-secret",
  tenantId: "common",
  fetchImpl,
});

const context = (): ProviderAccountContext => ({ accessToken: "graph-access-token" });

describe("onedrive provider: OAuth", () => {
  it("asks for read-only files plus profile and offline access", () => {
    const provider = createOneDriveProvider(config(stubFetch(jsonResponse({})).impl));
    expect(provider.scopesFor("read-only")).toEqual([
      GRAPH_SCOPE_FILES_READ,
      GRAPH_SCOPE_USER_READ,
      GRAPH_SCOPE_OFFLINE_ACCESS,
    ]);
    expect(provider.scopesFor("read-write")).toEqual([
      GRAPH_SCOPE_FILES_READ_WRITE,
      GRAPH_SCOPE_USER_READ,
      GRAPH_SCOPE_OFFLINE_ACCESS,
    ]);
    expect(provider.scopesFor("read-only")).not.toContain(GRAPH_SCOPE_FILES_READ_WRITE);
  });

  it("builds an authorize URL on the tenant with PKCE and state", () => {
    const provider = createOneDriveProvider(config(stubFetch(jsonResponse({})).impl));
    const url = new URL(
      provider.buildAuthorizeUrl({
        state: "opaque-state",
        codeChallenge: "challenge-value",
        redirectUri: "http://localhost:3000/api/accounts/callback/onedrive",
        scopes: provider.scopesFor("read-only"),
      }),
    );
    expect(`${url.origin}${url.pathname}`).toBe(
      "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
    );
    expect(url.searchParams.get("client_id")).toBe("graph-client-id");
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("response_mode")).toBe("query");
    expect(url.searchParams.get("scope")).toBe(
      "Files.Read User.Read offline_access",
    );
    expect(url.searchParams.get("state")).toBe("opaque-state");
    expect(url.searchParams.get("code_challenge")).toBe("challenge-value");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("redirect_uri")).toBe(
      "http://localhost:3000/api/accounts/callback/onedrive",
    );
  });

  it("exchanges the code with the verifier and maps the token response", async () => {
    const { impl, calls } = stubFetch(
      jsonResponse({
        access_token: "new-access-token",
        expires_in: 3600,
        refresh_token: "new-refresh-token",
        scope: "Files.Read User.Read",
        token_type: "Bearer",
      }),
    );
    const provider = createOneDriveProvider(config(impl));
    const tokens = await provider.exchangeCode({
      code: "auth-code",
      codeVerifier: "verifier-value",
      redirectUri: "http://localhost:3000/api/accounts/callback/onedrive",
    });

    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe("https://login.microsoftonline.com/common/oauth2/v2.0/token");
    const body = new URLSearchParams(String(calls[0]!.init.body));
    expect(body.get("grant_type")).toBe("authorization_code");
    expect(body.get("code")).toBe("auth-code");
    expect(body.get("code_verifier")).toBe("verifier-value");
    expect(body.get("client_secret")).toBe("graph-client-secret");

    expect(tokens.accessToken).toBe("new-access-token");
    expect(tokens.refreshToken).toBe("new-refresh-token");
    expect(tokens.scopes).toEqual(["Files.Read", "User.Read"]);
    expect(tokens.tokenType).toBe("Bearer");
    expect(tokens.expiresAt).toBeInstanceOf(Date);
  });

  it("refreshes with the refresh_token grant", async () => {
    const { impl, calls } = stubFetch(
      jsonResponse({
        access_token: "refreshed-access",
        expires_in: 3600,
        refresh_token: "rotated-refresh",
        token_type: "Bearer",
      }),
    );
    const provider = createOneDriveProvider(config(impl));
    const tokens = await provider.refresh("stored-refresh-token");

    const body = new URLSearchParams(String(calls[0]!.init.body));
    expect(body.get("grant_type")).toBe("refresh_token");
    expect(body.get("refresh_token")).toBe("stored-refresh-token");
    expect(body.get("client_secret")).toBe("graph-client-secret");
    expect(tokens.accessToken).toBe("refreshed-access");
    // Microsoft rotates the refresh token; the caller must store the new one.
    expect(tokens.refreshToken).toBe("rotated-refresh");
  });

  it("has no revoke method because Microsoft has no revocation endpoint", () => {
    const provider = createOneDriveProvider(config(stubFetch(jsonResponse({})).impl));
    expect(provider.revoke).toBeUndefined();
  });

  it("reads /me and falls back to the user principal name when mail is null", async () => {
    const { impl, calls } = stubFetch(
      jsonResponse({
        id: "8f2f3c1e-0000-4000-8000-000000000001",
        mail: null,
        userPrincipalName: "Ada@Example.com",
        displayName: "Ada Lovelace",
      }),
    );
    const provider = createOneDriveProvider(config(impl));
    const profile = await provider.getProfile("graph-access-token");

    const url = new URL(calls[0]!.url);
    expect(`${url.origin}${url.pathname}`).toBe("https://graph.microsoft.com/v1.0/me");
    expect(url.searchParams.get("$select")).toBe("id,mail,userPrincipalName,displayName");
    expect(profile).toEqual({
      providerAccountId: "8f2f3c1e-0000-4000-8000-000000000001",
      email: "ada@example.com",
      displayName: "Ada Lovelace",
      avatarUrl: null,
    });
  });

  it("reads the quota from the drive resource", async () => {
    const { impl, calls } = stubFetch(
      jsonResponse({ quota: { used: 1073741824, total: 16106127360, remaining: 15032385536 } }),
    );
    const provider = createOneDriveProvider(config(impl));
    const quota = await provider.getQuota(context());

    const url = new URL(calls[0]!.url);
    expect(`${url.origin}${url.pathname}`).toBe("https://graph.microsoft.com/v1.0/me/drive");
    expect(url.searchParams.get("$select")).toBe("quota");
    expect(quota).toEqual({ usedBytes: 1073741824, totalBytes: 16106127360 });
  });
});

describe("onedrive provider: browsing", () => {
  const rootPath = "/v1.0/me/drive/root/children";
  const itemPath = "/v1.0/me/drive/items/folder-1/children";

  it("lists the root children with $select and maps files and folders", async () => {
    const { impl, calls } = stubFetch(
      jsonResponse({
        "@odata.nextLink": "https://graph.microsoft.com/v1.0/me/drive/root/children?$skiptoken=abc",
        value: [
          {
            id: "folder-1",
            name: "Photos",
            size: 0,
            folder: { childCount: 12 },
            parentReference: { id: "root-id" },
            lastModifiedDateTime: "2026-12-01T10:00:00Z",
            createdDateTime: "2026-11-01T09:00:00Z",
            webUrl: "https://onedrive.live.com/?id=folder-1",
          },
          {
            id: "file-1",
            name: "Invoices.pdf",
            size: 204800,
            file: {
              mimeType: "application/pdf",
              hashes: {
                quickXorHash: "quickxor-value",
                sha1Hash: "sha1-value",
              },
            },
            parentReference: { id: "root-id" },
            lastModifiedDateTime: "2026-12-02T10:00:00Z",
            createdDateTime: "2026-11-02T09:00:00Z",
            webUrl: "https://onedrive.live.com/?id=file-1",
          },
        ],
      }),
    );
    const provider = createOneDriveProvider(config(impl));
    const page = await provider.listFolder(context(), { folderId: null });

    const url = new URL(calls[0]!.url);
    expect(`${url.origin}${url.pathname}`).toBe(`https://graph.microsoft.com${rootPath}`);
    expect(url.searchParams.get("$select")).toBe(
      "id,name,size,file,folder,parentReference,lastModifiedDateTime,createdDateTime,webUrl",
    );
    expect(calls[0]!.init.headers).toMatchObject({ authorization: "Bearer graph-access-token" });

    expect(page.nextPageToken).toBe(
      "https://graph.microsoft.com/v1.0/me/drive/root/children?$skiptoken=abc",
    );
    expect(page.items).toHaveLength(2);
    expect(page.items[0]).toMatchObject({
      providerFileId: "folder-1",
      name: "Photos",
      isFolder: true,
      mimeType: null,
      parentProviderId: "root-id",
      checksum: null,
      checksumKind: null,
      webUrl: "https://onedrive.live.com/?id=folder-1",
    });
    expect(page.items[1]).toMatchObject({
      providerFileId: "file-1",
      name: "Invoices.pdf",
      isFolder: false,
      mimeType: "application/pdf",
      sizeBytes: 204800,
      parentProviderId: "root-id",
      checksum: "quickxor-value",
      checksumKind: "quickxor",
    });
  });

  it("falls back to sha1Hash when quickXorHash is absent", async () => {
    const { impl } = stubFetch(
      jsonResponse({
        value: [
          {
            id: "file-2",
            name: "Notes.txt",
            size: 10,
            file: { mimeType: "text/plain", hashes: { sha1Hash: "sha1-only" } },
          },
        ],
      }),
    );
    const provider = createOneDriveProvider(config(impl));
    const page = await provider.listFolder(context(), { folderId: null });
    expect(page.items[0]).toMatchObject({ checksum: "sha1-only", checksumKind: "sha1" });
  });

  it("lists a folder by its encoded item id and uses the page token as-is", async () => {
    const { impl, calls } = stubFetch(jsonResponse({ value: [] }));
    const provider = createOneDriveProvider(config(impl));
    await provider.listFolder(context(), { folderId: "folder-1" });

    const first = new URL(calls[0]!.url);
    expect(`${first.origin}${first.pathname}`).toBe(`https://graph.microsoft.com${itemPath}`);

    const nextLink = "https://graph.microsoft.com/v1.0/me/drive/items/folder-1/children?$skiptoken=p2";
    await provider.listFolder(context(), { folderId: "folder-1", pageToken: nextLink });
    expect(calls[1]!.url).toBe(nextLink);
  });
});

describe("onedrive provider: delta", () => {
  it("starts a baseline with token=latest and returns its delta link", async () => {
    const { impl, calls } = stubFetch(
      jsonResponse({
        value: [],
        "@odata.deltaLink": "https://graph.microsoft.com/v1.0/me/drive/root/delta?token=baseline",
      }),
    );
    const provider = createOneDriveProvider(config(impl));
    const page = await provider.listDelta!(context(), { cursor: "" });

    const url = new URL(calls[0]!.url);
    expect(`${url.origin}${url.pathname}`).toBe("https://graph.microsoft.com/v1.0/me/drive/root/delta");
    expect(url.searchParams.get("token")).toBe("latest");
    expect(page.changes).toEqual([]);
    expect(page.cursor).toBe("https://graph.microsoft.com/v1.0/me/drive/root/delta?token=baseline");
    expect(page.hasMore).toBe(false);
  });

  it("returns changed items, a next link and deleted items", async () => {
    const { impl, calls } = stubFetch(
      jsonResponse({
        "@odata.nextLink": "https://graph.microsoft.com/v1.0/me/drive/root/delta?$skiptoken=p2",
        value: [
          {
            id: "file-9",
            name: "New.docx",
            size: 4000,
            file: { mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" },
            parentReference: { id: "folder-1" },
            lastModifiedDateTime: "2026-12-10T10:00:00Z",
          },
          { id: "file-8", deleted: {} },
        ],
      }),
    );
    const provider = createOneDriveProvider(config(impl));
    const page = await provider.listDelta!(context(), {
      cursor: "https://graph.microsoft.com/v1.0/me/drive/root/delta?token=old",
    });

    expect(calls[0]!.url).toBe("https://graph.microsoft.com/v1.0/me/drive/root/delta?token=old");
    expect(page.hasMore).toBe(true);
    expect(page.cursor).toBe("https://graph.microsoft.com/v1.0/me/drive/root/delta?$skiptoken=p2");
    expect(page.changes).toHaveLength(2);
    expect(page.changes[0]).toMatchObject({
      kind: "upsert",
      path: null,
      file: { providerFileId: "file-9", name: "New.docx", isFolder: false },
    });
    expect(page.changes[1]).toEqual({ kind: "deleted", providerFileId: "file-8", path: null });
  });

  it("ends a change set with the delta link", async () => {
    const { impl } = stubFetch(
      jsonResponse({
        value: [],
        "@odata.deltaLink": "https://graph.microsoft.com/v1.0/me/drive/root/delta?token=next",
      }),
    );
    const provider = createOneDriveProvider(config(impl));
    const page = await provider.listDelta!(context(), {
      cursor: "https://graph.microsoft.com/v1.0/me/drive/root/delta?token=old",
    });
    expect(page.hasMore).toBe(false);
    expect(page.cursor).toBe("https://graph.microsoft.com/v1.0/me/drive/root/delta?token=next");
  });
});

describe("onedrive provider: errors", () => {
  it("maps a stale delta token (410 Gone) to GONE", async () => {
    const { impl } = stubFetch(
      jsonResponse({ error: { code: "resyncChangesApplyDifferences" } }, 410),
    );
    const provider = createOneDriveProvider(config(impl));
    await expect(
      provider.listDelta!(context(), { cursor: "https://graph.microsoft.com/v1.0/me/drive/root/delta?token=old" }),
    ).rejects.toMatchObject({ code: "GONE", status: 410 });
  });

  it("maps 401 to UNAUTHORIZED and never puts the token in the message", async () => {
    const { impl } = stubFetch(jsonResponse({ error: { code: "InvalidAuthenticationToken" } }, 401));
    const provider = createOneDriveProvider(config(impl));
    await expect(provider.getProfile("secret-token-value")).rejects.toSatisfy(
      (error: unknown) =>
        error instanceof ProviderError &&
        error.code === "UNAUTHORIZED" &&
        error.status === 401 &&
        !error.message.includes("secret-token-value"),
    );
  });

  it("maps 429 to RATE_LIMITED with the retry delay", async () => {
    const { impl } = stubFetch(jsonResponse({ error: { code: "TooManyRequests" } }, 429, { "retry-after": "5" }));
    const provider = createOneDriveProvider(config(impl));
    await expect(provider.getQuota(context())).rejects.toMatchObject({
      code: "RATE_LIMITED",
      retryAfterMs: 5000,
    });
  });
});
