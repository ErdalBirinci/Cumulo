import { describe, expect, it, vi } from "vitest";
import { ProviderError } from "../../errors";
import { createRegistry } from "../../registry";
import type { ProviderAccountContext } from "../../types";
import { getStartPageToken } from "./delta";
import { createGoogleDriveProvider } from "./index";
import { DRIVE_SCOPE_READ_ONLY, DRIVE_SCOPE_READ_WRITE } from "./oauth";

/**
 * Adapter tests against a stubbed fetch. No network: every response is a fixture written from
 * the shapes documented on developers.google.com/drive/api/reference/rest/v3.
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
  clientId: "client-id.apps.googleusercontent.com",
  clientSecret: "client-secret",
  fetchImpl,
});

const context = (): ProviderAccountContext => ({ accessToken: "access-token-value" });

describe("google-drive provider: OAuth", () => {
  it("requests the read-only scope in Phase 2 and drive in Phase 4", () => {
    const provider = createGoogleDriveProvider(config(stubFetch(jsonResponse({})).impl));
    expect(provider.scopesFor("read-only")).toEqual([DRIVE_SCOPE_READ_ONLY]);
    expect(provider.scopesFor("read-write")).toEqual([DRIVE_SCOPE_READ_WRITE]);
    expect(provider.scopesFor("read-only")).not.toContain(DRIVE_SCOPE_READ_WRITE);
  });

  it("builds an authorize URL with offline access, PKCE and state", () => {
    const provider = createGoogleDriveProvider(config(stubFetch(jsonResponse({})).impl));
    const url = new URL(
      provider.buildAuthorizeUrl({
        state: "opaque-state",
        codeChallenge: "challenge-value",
        redirectUri: "http://localhost:3000/api/accounts/callback/google-drive",
        scopes: provider.scopesFor("read-only"),
      }),
    );
    expect(`${url.origin}${url.pathname}`).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(url.searchParams.get("client_id")).toBe("client-id.apps.googleusercontent.com");
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("access_type")).toBe("offline");
    expect(url.searchParams.get("prompt")).toBe("consent");
    expect(url.searchParams.get("scope")).toBe(DRIVE_SCOPE_READ_ONLY);
    expect(url.searchParams.get("state")).toBe("opaque-state");
    expect(url.searchParams.get("code_challenge")).toBe("challenge-value");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("redirect_uri")).toBe(
      "http://localhost:3000/api/accounts/callback/google-drive",
    );
  });

  it("exchanges the code with the PKCE verifier and maps the token response", async () => {
    const { impl, calls } = stubFetch(
      jsonResponse({
        access_token: "new-access-token",
        expires_in: 3599,
        refresh_token: "new-refresh-token",
        scope: `${DRIVE_SCOPE_READ_ONLY} https://www.googleapis.com/auth/drive.metadata`,
        token_type: "Bearer",
      }),
    );
    const provider = createGoogleDriveProvider(config(impl));
    const tokens = await provider.exchangeCode({
      code: "auth-code",
      codeVerifier: "verifier-value",
      redirectUri: "http://localhost:3000/api/accounts/callback/google-drive",
    });

    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe("https://oauth2.googleapis.com/token");
    const body = new URLSearchParams(String(calls[0]!.init.body));
    expect(body.get("grant_type")).toBe("authorization_code");
    expect(body.get("code")).toBe("auth-code");
    expect(body.get("code_verifier")).toBe("verifier-value");
    expect(body.get("client_secret")).toBe("client-secret");

    expect(tokens.accessToken).toBe("new-access-token");
    expect(tokens.refreshToken).toBe("new-refresh-token");
    expect(tokens.tokenType).toBe("Bearer");
    expect(tokens.scopes).toEqual([
      DRIVE_SCOPE_READ_ONLY,
      "https://www.googleapis.com/auth/drive.metadata",
    ]);
    expect(tokens.expiresAt).toBeInstanceOf(Date);
    expect(tokens.expiresAt!.getTime()).toBeGreaterThan(Date.now());
  });

  it("refreshes with the refresh_token grant and keeps the old refresh token when none is returned", async () => {
    const { impl, calls } = stubFetch(
      jsonResponse({ access_token: "refreshed-access", expires_in: 3599, token_type: "Bearer" }),
    );
    const provider = createGoogleDriveProvider(config(impl));
    const tokens = await provider.refresh("stored-refresh-token");

    const body = new URLSearchParams(String(calls[0]!.init.body));
    expect(body.get("grant_type")).toBe("refresh_token");
    expect(body.get("refresh_token")).toBe("stored-refresh-token");
    expect(tokens.accessToken).toBe("refreshed-access");
    expect(tokens.refreshToken).toBeNull();
  });

  it("revokes the refresh token at Google's revoke endpoint", async () => {
    const { impl, calls } = stubFetch(new Response("", { status: 200 }));
    const provider = createGoogleDriveProvider(config(impl));
    await provider.revoke!({ accessToken: "access", refreshToken: "refresh-value" });

    const url = new URL(calls[0]!.url);
    expect(`${url.origin}${url.pathname}`).toBe("https://oauth2.googleapis.com/revoke");
    expect(url.searchParams.get("token")).toBe("refresh-value");
    expect(calls[0]!.init.method).toBe("POST");
  });

  it("reads the profile and uses the lower-cased email as the account id", async () => {
    const { impl, calls } = stubFetch(
      jsonResponse({ user: { displayName: "Ada Lovelace", emailAddress: "Ada@Example.com" } }),
    );
    const provider = createGoogleDriveProvider(config(impl));
    const profile = await provider.getProfile("access");

    const url = new URL(calls[0]!.url);
    expect(`${url.origin}${url.pathname}`).toBe("https://www.googleapis.com/drive/v3/about");
    expect(url.searchParams.get("fields")).toContain("user(");
    expect(profile).toEqual({
      providerAccountId: "ada@example.com",
      email: "ada@example.com",
      displayName: "Ada Lovelace",
      avatarUrl: null,
    });
  });
});

describe("google-drive provider: errors", () => {
  it("maps 401 to UNAUTHORIZED and never puts the token in the message", async () => {
    const { impl } = stubFetch(
      jsonResponse({ error: { code: 401, message: "Invalid Credentials" } }, 401),
    );
    const provider = createGoogleDriveProvider(config(impl));
    await expect(provider.getProfile("secret-token-value")).rejects.toSatisfy(
      (error: unknown) =>
        error instanceof ProviderError &&
        error.code === "UNAUTHORIZED" &&
        error.status === 401 &&
        !error.message.includes("secret-token-value"),
    );
  });

  it("maps 429 with Retry-After to RATE_LIMITED with a delay", async () => {
    const { impl } = stubFetch(jsonResponse({ error: { code: 429 } }, 429, { "retry-after": "3" }));
    const provider = createGoogleDriveProvider(config(impl));
    await expect(provider.getProfile("token")).rejects.toMatchObject({
      code: "RATE_LIMITED",
      retryAfterMs: 3000,
    });
  });

  it("maps a 403 userRateLimitExceeded to RATE_LIMITED, not UNAUTHORIZED", async () => {
    const { impl } = stubFetch(
      jsonResponse({ error: { code: 403, errors: [{ reason: "userRateLimitExceeded" }] } }, 403),
    );
    const provider = createGoogleDriveProvider(config(impl));
    await expect(provider.getProfile("token")).rejects.toMatchObject({
      code: "RATE_LIMITED",
      reason: "userRateLimitExceeded",
      status: 403,
    });
  });

  it("maps 404 to NOT_FOUND and 503 to TRANSIENT", async () => {
    for (const [status, code] of [
      [404, "NOT_FOUND"],
      [503, "TRANSIENT"],
    ] as const) {
      const { impl } = stubFetch(jsonResponse({ error: { code: status } }, status));
      const provider = createGoogleDriveProvider(config(impl));
      await expect(provider.getProfile("token")).rejects.toMatchObject({
        code,
        status,
      });
    }
  });

  it("rejects a body that does not match the expected shape", async () => {
    const notJson = new Response("<html>not json</html>", {
      status: 200,
      headers: { "content-type": "text/html" },
    });
    const provider = createGoogleDriveProvider(config(stubFetch(notJson).impl));
    await expect(provider.getProfile("token")).rejects.toMatchObject({
      code: "PROVIDER_ERROR",
    });

    const wrongShape = stubFetch(jsonResponse({ files: "not-an-array" }));
    const api = createGoogleDriveProvider(config(wrongShape.impl));
    await expect(
      api.listFolder(context(), { folderId: null }),
    ).rejects.toMatchObject({ code: "PROVIDER_ERROR" });
  });

  it("rejects a profile response without an email address", async () => {
    const { impl } = stubFetch(jsonResponse({ user: { displayName: "No Email" } }));
    const provider = createGoogleDriveProvider(config(impl));
    await expect(provider.getProfile("token")).rejects.toMatchObject({
      code: "PROVIDER_ERROR",
    });
  });

  it("turns a network failure into TRANSIENT", async () => {
    const impl = vi.fn(async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    const provider = createGoogleDriveProvider(config(impl));
    await expect(provider.getProfile("token")).rejects.toMatchObject({
      code: "TRANSIENT",
    });
  });
});

describe("google-drive provider: browsing", () => {
  it("lists the root folder with the documented query, fields and page size", async () => {
    const { impl, calls } = stubFetch(
      jsonResponse({
        nextPageToken: "page-2",
        files: [
          {
            id: "folder-1",
            name: "Photos",
            mimeType: "application/vnd.google-apps.folder",
            modifiedTime: "2026-12-01T10:00:00.000Z",
            parents: ["root-id"],
            iconLink: "https://example.invalid/folder.png",
          },
          {
            id: "file-1",
            name: "Invoices.pdf",
            mimeType: "application/pdf",
            size: "204800",
            modifiedTime: "2026-12-02T10:00:00.000Z",
            createdTime: "2026-11-01T09:00:00.000Z",
            parents: ["folder-1"],
            md5Checksum: "d41d8cd98f00b204e9800998ecf8427e",
            webViewLink: "https://drive.google.com/file/d/file-1/view",
          },
          {
            id: "doc-1",
            name: "Budget",
            mimeType: "application/vnd.google-apps.spreadsheet",
            modifiedTime: "2026-12-03T10:00:00.000Z",
            parents: ["folder-1"],
          },
        ],
      }),
    );
    const provider = createGoogleDriveProvider(config(impl));
    const page = await provider.listFolder(context(), { folderId: null });

    const url = new URL(calls[0]!.url);
    expect(`${url.origin}${url.pathname}`).toBe("https://www.googleapis.com/drive/v3/files");
    expect(url.searchParams.get("q")).toBe("'root' in parents and trashed = false");
    expect(url.searchParams.get("pageSize")).toBe("1000");
    expect(url.searchParams.get("fields")).toBe(
      "nextPageToken,files(id,name,mimeType,size,modifiedTime,createdTime,parents,md5Checksum,trashed,webViewLink,iconLink)",
    );
    expect(calls[0]!.init.headers).toMatchObject({ authorization: "Bearer access-token-value" });

    expect(page.nextPageToken).toBe("page-2");
    expect(page.items).toHaveLength(3);
    expect(page.items[0]).toMatchObject({
      providerFileId: "folder-1",
      name: "Photos",
      isFolder: true,
      sizeBytes: null,
      checksum: null,
      checksumKind: null,
      parentProviderId: "root-id",
      modifiedAt: new Date("2026-12-01T10:00:00.000Z"),
    });
    expect(page.items[1]).toMatchObject({
      providerFileId: "file-1",
      name: "Invoices.pdf",
      isFolder: false,
      mimeType: "application/pdf",
      sizeBytes: 204800,
      checksum: "d41d8cd98f00b204e9800998ecf8427e",
      checksumKind: "md5",
      webUrl: "https://drive.google.com/file/d/file-1/view",
      parentProviderId: "folder-1",
    });
    // A Google Sheet has a size but no checksum.
    expect(page.items[2]).toMatchObject({
      name: "Budget",
      isFolder: false,
      sizeBytes: null,
      checksum: null,
      checksumKind: null,
    });
  });

  it("scopes the query to a folder, sends the page token and escapes quotes", async () => {
    const { impl, calls } = stubFetch(jsonResponse({ files: [] }));
    const provider = createGoogleDriveProvider(config(impl));
    await provider.listFolder(context(), {
      folderId: "folder-'quoted'",
      pageToken: "page-2",
    });

    const url = new URL(calls[0]!.url);
    expect(url.searchParams.get("q")).toBe(
      "'folder-\\'quoted\\'' in parents and trashed = false",
    );
    expect(url.searchParams.get("pageToken")).toBe("page-2");
  });

  it("reads the quota and treats a missing limit as unlimited", async () => {
    const first = stubFetch(jsonResponse({ storageQuota: { usage: "1073741824" } }));
    const unlimited = await createGoogleDriveProvider(config(first.impl)).getQuota(
      context(),
    );
    expect(unlimited).toEqual({ usedBytes: 1073741824, totalBytes: null });

    const second = stubFetch(
      jsonResponse({ storageQuota: { limit: "16106127360", usage: "1073741824" } }),
    );
    const limited = await createGoogleDriveProvider(config(second.impl)).getQuota(
      context(),
    );
    expect(limited).toEqual({ usedBytes: 1073741824, totalBytes: 16106127360 });
  });
});

describe("google-drive provider: incremental sync", () => {
  it("gets a start page token to use as the delta baseline", async () => {
    const { impl, calls } = stubFetch(jsonResponse({ startPageToken: "start-token-1" }));
    const token = await getStartPageToken(config(impl), "access-token-value");

    expect(token).toBe("start-token-1");
    const url = new URL(calls[0]!.url);
    expect(`${url.origin}${url.pathname}`).toBe(
      "https://www.googleapis.com/drive/v3/changes/startPageToken",
    );
    expect(calls[0]!.init.headers).toMatchObject({ authorization: "Bearer access-token-value" });
  });

  it("reads one changes page with updates and removals", async () => {
    const { impl, calls } = stubFetch(
      jsonResponse({
        nextPageToken: "page-2",
        changes: [
          {
            fileId: "file-1",
            file: {
              id: "file-1",
              name: "Invoices.pdf",
              mimeType: "application/pdf",
              size: "204800",
              modifiedTime: "2026-12-02T10:00:00.000Z",
              parents: ["folder-1"],
              md5Checksum: "d41d8cd98f00b204e9800998ecf8427e",
              webViewLink: "https://drive.google.com/file/d/file-1/view",
            },
          },
          { fileId: "file-2", removed: true },
        ],
      }),
    );
    const provider = createGoogleDriveProvider(config(impl));
    const page = await provider.listDelta!(context(), { cursor: "start-token-1" });

    const url = new URL(calls[0]!.url);
    expect(`${url.origin}${url.pathname}`).toBe("https://www.googleapis.com/drive/v3/changes");
    expect(url.searchParams.get("pageToken")).toBe("start-token-1");
    expect(url.searchParams.get("pageSize")).toBe("1000");
    expect(url.searchParams.get("includeRemoved")).toBe("true");
    expect(url.searchParams.get("fields")).toContain("newStartPageToken");
    expect(url.searchParams.get("fields")).toContain("changes(fileId,removed,file(");
    expect(calls[0]!.init.headers).toMatchObject({ authorization: "Bearer access-token-value" });

    expect(page.hasMore).toBe(true);
    expect(page.cursor).toBe("page-2");
    expect(page.changes).toHaveLength(2);
    expect(page.changes[0]).toMatchObject({
      kind: "upsert",
      path: null,
      file: {
        providerFileId: "file-1",
        name: "Invoices.pdf",
        isFolder: false,
        sizeBytes: 204800,
        checksum: "d41d8cd98f00b204e9800998ecf8427e",
        checksumKind: "md5",
        parentProviderId: "folder-1",
        modifiedAt: new Date("2026-12-02T10:00:00.000Z"),
      },
    });
    expect(page.changes[1]).toEqual({ kind: "deleted", providerFileId: "file-2", path: null });
  });

  it("uses newStartPageToken on the last page and resumes from it next time", async () => {
    const { impl } = stubFetch(
      jsonResponse({ newStartPageToken: "next-start-token", changes: [] }),
    );
    const provider = createGoogleDriveProvider(config(impl));
    const page = await provider.listDelta!(context(), { cursor: "start-token-1" });

    expect(page.hasMore).toBe(false);
    expect(page.cursor).toBe("next-start-token");
    expect(page.changes).toEqual([]);
  });

  it("treats a trashed file as a removal", async () => {
    const { impl } = stubFetch(
      jsonResponse({
        newStartPageToken: "next-start-token",
        changes: [
          { fileId: "file-3", file: { id: "file-3", name: "Old.txt", trashed: true } },
        ],
      }),
    );
    const provider = createGoogleDriveProvider(config(impl));
    const page = await provider.listDelta!(context(), { cursor: "start-token-1" });

    expect(page.changes).toEqual([
      { kind: "deleted", providerFileId: "file-3", path: null },
    ]);
  });

  it("skips a change that has neither a file nor the removed flag", async () => {
    const { impl } = stubFetch(
      jsonResponse({
        newStartPageToken: "next-start-token",
        changes: [{ fileId: "file-4" }],
      }),
    );
    const provider = createGoogleDriveProvider(config(impl));
    const page = await provider.listDelta!(context(), { cursor: "start-token-1" });

    expect(page.changes).toEqual([]);
    expect(page.cursor).toBe("next-start-token");
  });

  it("rejects a changes page with no continuation token", async () => {
    const { impl } = stubFetch(jsonResponse({ changes: [] }));
    const provider = createGoogleDriveProvider(config(impl));
    await expect(provider.listDelta!(context(), { cursor: "start-token-1" })).rejects.toMatchObject(
      { code: "PROVIDER_ERROR" },
    );
  });
});

describe("registry", () => {
  it("returns the Drive provider only when credentials are present", () => {
    const empty = createRegistry({});
    expect(empty.get("google-drive")).toBeNull();

    const registry = createRegistry({ googleDrive: { clientId: "id", clientSecret: "secret" } });
    expect(registry.get("google-drive")?.key).toBe("google-drive");
    expect(registry.get("dropbox")).toBeNull();
  });
});
