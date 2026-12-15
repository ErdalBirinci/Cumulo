import { describe, expect, it, vi } from "vitest";
import { ProviderError } from "../../errors";
import type { ProviderAccountContext } from "../../types";
import { createDropboxProvider } from "./index";

/**
 * Dropbox adapter tests against a stubbed fetch. No network: every response is a fixture written
 * from the shapes on docs.dropboxapi.com (see docs/PROVIDER-VERIFICATION.md).
 */

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

type FetchCall = { url: string; init: RequestInit };

function stubFetch(...responses: Array<Response | (() => Response)>) {
  const calls: FetchCall[] = [];
  let index = 0;
  const impl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init: init ?? {} });
    const response = responses[Math.min(index, responses.length - 1)]!;
    index += 1;
    return typeof response === "function" ? response() : response.clone();
  });
  return { impl: impl as unknown as typeof fetch, calls };
}

const config = (fetchImpl: typeof fetch) => ({
  appKey: "app-key",
  appSecret: "app-secret",
  fetchImpl,
});

const context = (): ProviderAccountContext => ({ accessToken: "access-token-value" });

const noopFetch = stubFetch(jsonResponse({})).impl;

describe("dropbox provider: OAuth", () => {
  it("requests read-only scopes in Phase 3 and adds content write for read-write", () => {
    const provider = createDropboxProvider(config(noopFetch));
    expect(provider.scopesFor("read-only")).toEqual([
      "account_info.read",
      "files.metadata.read",
      "files.content.read",
    ]);
    expect(provider.scopesFor("read-write")).toEqual([
      "account_info.read",
      "files.metadata.read",
      "files.content.read",
      "files.content.write",
    ]);
  });

  it("builds an authorize URL with offline access, PKCE and state", () => {
    const provider = createDropboxProvider(config(noopFetch));
    const url = new URL(
      provider.buildAuthorizeUrl({
        state: "opaque-state",
        codeChallenge: "challenge-value",
        redirectUri: "http://localhost:3000/api/accounts/callback/dropbox",
        scopes: provider.scopesFor("read-only"),
      }),
    );
    expect(`${url.origin}${url.pathname}`).toBe("https://www.dropbox.com/oauth2/authorize");
    expect(url.searchParams.get("client_id")).toBe("app-key");
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("redirect_uri")).toBe(
      "http://localhost:3000/api/accounts/callback/dropbox",
    );
    expect(url.searchParams.get("scope")).toBe(
      "account_info.read files.metadata.read files.content.read",
    );
    expect(url.searchParams.get("token_access_type")).toBe("offline");
    expect(url.searchParams.get("state")).toBe("opaque-state");
    expect(url.searchParams.get("code_challenge")).toBe("challenge-value");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
  });

  it("exchanges the code with the PKCE verifier and maps the token response", async () => {
    const { impl, calls } = stubFetch(
      jsonResponse({
        access_token: "new-access-token",
        expires_in: 14400,
        refresh_token: "new-refresh-token",
        scope: "account_info.read files.metadata.read files.content.read",
        token_type: "bearer",
      }),
    );
    const provider = createDropboxProvider(config(impl));
    const tokens = await provider.exchangeCode({
      code: "auth-code",
      codeVerifier: "verifier-value",
      redirectUri: "http://localhost:3000/api/accounts/callback/dropbox",
    });

    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe("https://api.dropboxapi.com/oauth2/token");
    expect(calls[0]!.init.method).toBe("POST");
    const body = new URLSearchParams(String(calls[0]!.init.body));
    expect(body.get("grant_type")).toBe("authorization_code");
    expect(body.get("code")).toBe("auth-code");
    expect(body.get("code_verifier")).toBe("verifier-value");
    expect(body.get("client_id")).toBe("app-key");
    expect(body.get("client_secret")).toBe("app-secret");
    expect(body.get("redirect_uri")).toBe("http://localhost:3000/api/accounts/callback/dropbox");

    expect(tokens.accessToken).toBe("new-access-token");
    expect(tokens.refreshToken).toBe("new-refresh-token");
    expect(tokens.scopes).toEqual([
      "account_info.read",
      "files.metadata.read",
      "files.content.read",
    ]);
    expect(tokens.expiresAt instanceof Date).toBe(true);
  });

  it("refreshes with the refresh_token grant and reports no new refresh token", async () => {
    const { impl, calls } = stubFetch(
      jsonResponse({ access_token: "refreshed-access", expires_in: 14400, token_type: "bearer" }),
    );
    const provider = createDropboxProvider(config(impl));
    const tokens = await provider.refresh("stored-refresh-token");

    const body = new URLSearchParams(String(calls[0]!.init.body));
    expect(body.get("grant_type")).toBe("refresh_token");
    expect(body.get("refresh_token")).toBe("stored-refresh-token");
    expect(body.get("client_secret")).toBe("app-secret");
    expect(tokens.accessToken).toBe("refreshed-access");
    // Dropbox does not rotate the refresh token, so the caller keeps the stored one.
    expect(tokens.refreshToken).toBeNull();
  });

  it("revokes with the refresh token, or the access token when there is none", async () => {
    const first = stubFetch(new Response("{}", { status: 200 }));
    await createDropboxProvider(config(first.impl)).revoke!({
      accessToken: "access",
      refreshToken: "refresh-value",
    });
    expect(first.calls[0]!.url).toBe("https://api.dropboxapi.com/2/auth/token/revoke");
    expect(first.calls[0]!.init.method).toBe("POST");
    expect(first.calls[0]!.init.headers).toMatchObject({ authorization: "Bearer refresh-value" });
    expect(first.calls[0]!.init.body).toBeUndefined();

    const second = stubFetch(new Response("{}", { status: 200 }));
    await createDropboxProvider(config(second.impl)).revoke!({
      accessToken: "access",
      refreshToken: null,
    });
    expect(second.calls[0]!.init.headers).toMatchObject({ authorization: "Bearer access" });
  });

  it("reads the profile and uses the stable account id", async () => {
    const { impl, calls } = stubFetch(
      jsonResponse({
        account_id: "dbid:AAH4f99T0taONIb-OurWxbNQ6ywGRopQngc",
        email: "Ada@Example.com",
        name: { display_name: "Ada Lovelace" },
        profile_photo_url: "https://example.invalid/ada.jpg",
      }),
    );
    const provider = createDropboxProvider(config(impl));
    const profile = await provider.getProfile("access");

    expect(calls[0]!.url).toBe("https://api.dropboxapi.com/2/users/get_current_account");
    expect(calls[0]!.init.headers).toMatchObject({ authorization: "Bearer access" });
    expect(profile).toEqual({
      providerAccountId: "dbid:AAH4f99T0taONIb-OurWxbNQ6ywGRopQngc",
      email: "ada@example.com",
      displayName: "Ada Lovelace",
      avatarUrl: "https://example.invalid/ada.jpg",
    });
  });

  it("reads the quota for an individual and a team allocation", async () => {
    const individual = stubFetch(
      jsonResponse({ used: 314159265, allocation: { ".tag": "individual", allocated: 10000000000 } }),
    );
    expect(
      await createDropboxProvider(config(individual.impl)).getQuota(context()),
    ).toEqual({ usedBytes: 314159265, totalBytes: 10000000000 });

    const team = stubFetch(
      jsonResponse({ used: 5, allocation: { ".tag": "team", allocated: 2000000000 } }),
    );
    expect(await createDropboxProvider(config(team.impl)).getQuota(context())).toEqual({
      usedBytes: 5,
      totalBytes: 2000000000,
    });
    expect(team.calls[0]!.url).toBe("https://api.dropboxapi.com/2/users/get_space_usage");
  });
});

describe("dropbox provider: browsing", () => {
  const listing = {
    cursor: "cursor-2",
    has_more: true,
    entries: [
      {
        ".tag": "folder",
        id: "id:folder-1",
        name: "Photos",
        path_display: "/Photos",
        path_lower: "/photos",
      },
      {
        ".tag": "file",
        id: "id:file-1",
        name: "Invoices.pdf",
        size: 204800,
        server_modified: "2026-12-02T10:00:00Z",
        client_modified: "2026-12-01T10:00:00Z",
        content_hash: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
        path_display: "/Invoices.pdf",
      },
      {
        ".tag": "file",
        id: "id:file-2",
        name: "no-hash.txt",
        size: 10,
        server_modified: "2026-12-03T10:00:00Z",
      },
    ],
  };

  it("lists the root folder and maps every entry", async () => {
    const { impl, calls } = stubFetch(jsonResponse(listing));
    const provider = createDropboxProvider(config(impl));
    const page = await provider.listFolder(context(), { folderId: null });

    const request = calls[0]!;
    expect(request.url).toBe("https://api.dropboxapi.com/2/files/list_folder");
    const body = JSON.parse(String(request.init.body)) as Record<string, unknown>;
    expect(body).toEqual({ path: "", recursive: false, include_deleted: false });

    expect(page.nextPageToken).toBe("cursor-2");
    expect(page.items).toHaveLength(3);
    expect(page.items[0]).toMatchObject({
      providerFileId: "id:folder-1",
      name: "Photos",
      isFolder: true,
      sizeBytes: null,
      parentProviderId: null,
      checksum: null,
      checksumKind: null,
      createdAt: null,
    });
    expect(page.items[1]).toMatchObject({
      providerFileId: "id:file-1",
      name: "Invoices.pdf",
      isFolder: false,
      sizeBytes: 204800,
      modifiedAt: new Date("2026-12-02T10:00:00Z"),
      checksum: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
      checksumKind: "dropbox-content-hash",
      parentProviderId: null,
    });
    expect(page.items[2]).toMatchObject({ name: "no-hash.txt", checksum: null, checksumKind: null });
  });

  it("lists a subfolder by entry id and marks it as the parent", async () => {
    const { impl, calls } = stubFetch(jsonResponse({ cursor: "c", has_more: false, entries: [] }));
    const provider = createDropboxProvider(config(impl));
    await provider.listFolder(context(), { folderId: "id:folder-1" });

    const body = JSON.parse(String(calls[0]!.init.body)) as Record<string, unknown>;
    expect(body.path).toBe("id:folder-1");
  });

  it("continues with the cursor when a page token is passed", async () => {
    const { impl, calls } = stubFetch(jsonResponse(listing));
    const provider = createDropboxProvider(config(impl));
    await provider.listFolder(context(), { folderId: null, pageToken: "cursor-2" });

    expect(calls[0]!.url).toBe("https://api.dropboxapi.com/2/files/list_folder/continue");
    const body = JSON.parse(String(calls[0]!.init.body)) as Record<string, unknown>;
    expect(body).toEqual({ cursor: "cursor-2" });
  });

  it("skips a deleted entry in a live listing", async () => {
    const { impl } = stubFetch(
      jsonResponse({
        cursor: "c",
        has_more: false,
        entries: [{ ".tag": "deleted", name: "old.txt", path_display: "/old.txt" }],
      }),
    );
    const page = await createDropboxProvider(config(impl)).listFolder(context(), { folderId: null });
    expect(page.items).toEqual([]);
  });
});

describe("dropbox provider: delta", () => {
  it("turns a changed page into upserts and path removals", async () => {
    const { impl, calls } = stubFetch(
      jsonResponse({
        cursor: "cursor-next",
        has_more: true,
        entries: [
          {
            ".tag": "file",
            id: "id:file-9",
            name: "plan.pdf",
            size: 12,
            server_modified: "2026-12-10T10:00:00Z",
            content_hash: "abc",
            path_display: "/Docs/plan.pdf",
          },
          { ".tag": "deleted", name: "old.txt", path_display: "/old.txt" },
        ],
      }),
    );
    const page = await createDropboxProvider(config(impl)).listDelta!(context(), {
      cursor: "cursor-old",
    });

    expect(calls[0]!.url).toBe("https://api.dropboxapi.com/2/files/list_folder/continue");
    const body = JSON.parse(String(calls[0]!.init.body)) as Record<string, unknown>;
    expect(body).toEqual({ cursor: "cursor-old" });

    expect(page.cursor).toBe("cursor-next");
    expect(page.hasMore).toBe(true);
    expect(page.changes).toHaveLength(2);
    const upsert = page.changes[0]!;
    expect(upsert.kind === "upsert" && upsert.path).toBe("/Docs/plan.pdf");
    expect(upsert.kind === "upsert" && upsert.file.providerFileId).toBe("id:file-9");
    expect(upsert.kind === "upsert" && upsert.file.checksumKind).toBe("dropbox-content-hash");
    expect(page.changes[1]).toEqual({
      kind: "deleted",
      providerFileId: null,
      path: "/old.txt",
    });
  });

  it("turns a reset cursor (409) into GONE so the caller can do a full walk", async () => {
    const { impl } = stubFetch(
      jsonResponse(
        { error: { ".tag": "reset" }, error_summary: "reset/..." },
        409,
      ),
    );
    const provider = createDropboxProvider(config(impl));
    await expect(provider.listDelta!(context(), { cursor: "stale" })).rejects.toSatisfy(
      (error: unknown) => error instanceof ProviderError && error.code === "GONE",
    );
  });
});

describe("dropbox provider: errors", () => {
  it("maps 401 to UNAUTHORIZED and never puts the token in the message", async () => {
    const { impl } = stubFetch(
      jsonResponse({ error: { ".tag": "invalid_access_token" }, error_summary: "invalid_access_token/" }, 401),
    );
    const provider = createDropboxProvider(config(impl));
    await expect(provider.getProfile("secret-token-value")).rejects.toSatisfy(
      (error: unknown) =>
        error instanceof ProviderError &&
        error.code === "UNAUTHORIZED" &&
        error.status === 401 &&
        !error.message.includes("secret-token-value"),
    );
  });

  it("maps 429 with Retry-After to RATE_LIMITED with a delay", async () => {
    const { impl } = stubFetch(
      jsonResponse(
        { error: { reason: { ".tag": "too_many_requests" }, retry_after: 3 } },
        429,
        { "retry-after": "3" },
      ),
    );
    const provider = createDropboxProvider(config(impl));
    await expect(provider.getQuota(context())).rejects.toMatchObject({
      code: "RATE_LIMITED",
      retryAfterMs: 3000,
    });
  });

  it("rejects a body that is not JSON", async () => {
    const notJson = new Response("<html>not json</html>", {
      status: 200,
      headers: { "content-type": "text/html" },
    });
    const provider = createDropboxProvider(config(stubFetch(notJson).impl));
    await expect(provider.listFolder(context(), { folderId: null })).rejects.toMatchObject({
      code: "PROVIDER_ERROR",
    });
  });
});
