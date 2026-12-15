# Cumulo — Phase 0: Architecture Proposal

Status: draft for review. No application code exists yet.

## 1. What Cumulo is (my understanding)

Cumulo is a web app that joins many cloud storage accounts into one view. A user signs up,
connects accounts (Google Drive, Dropbox, OneDrive, and more later), and then browses, searches,
and manages all files from one interface. Cumulo stores two things only: file **metadata** and
**encrypted OAuth tokens**. File contents always flow through Cumulo as a stream and are never
written to Cumulo storage.

The hard parts, in order of risk, are:

1. The provider abstraction. It must be correct on day one, because every later feature depends on it.
2. Cross-provider transfer with streaming and resumable upload, because providers have very
   different upload protocols.
3. Provider OAuth review. `drive` and `Files.ReadWrite.All` are restricted scopes. A public app
   needs provider verification before real users can connect. This is a schedule risk, not a code risk.
4. Keeping a metadata index in sync without breaking provider rate limits.

## 2. Assumptions

A1. Single-tenant per user. No teams, no shared workspaces, no orgs. One user owns their accounts and files.
A2. Users bring their own provider accounts. Cumulo has no storage of its own.
A3. Self-hosted deployment (Docker Compose locally, any container host in production). Not Vercel-only.
A4. Postgres 16+ and Redis 7+ are available. Both run in Docker for local dev.
A5. English and Turkish ship in Phase 5. All user-facing strings go through i18n from Phase 1 so the
    keys exist before translation.
A6. File contents are streamed and proxied. Thumbnails are proxied and never cached (confirmed, section 16).
A7. One internal file `id` is the app's own UUID. Provider file ids are stored next to it, never used as
    the app's primary key. Reason: two accounts can hold the same provider file id, and ids can change
    on some providers (copy/move in OneDrive).
A8. A user may connect the same provider twice (two Google accounts). Uniqueness is
    `(userId, provider, providerAccountId)`, not `(userId, provider)`.

## 3. Key design decisions

| # | Decision | Why | Trade-off |
|---|----------|-----|-----------|
| D1 | One monorepo, one Next.js app that serves UI and API route handlers, plus a separate worker process from the same codebase | One deploy unit for the web app, one for jobs. Route handlers can stream, so a separate API service adds a hop and a second auth surface for no gain | Route handlers share a runtime with the UI. Long jobs must never run in a request; they go to BullMQ |
| D2 | `packages/providers` holds the interface and every adapter. The UI imports only types and the registry, never a provider SDK | "New provider = one adapter file + one registry entry" is enforced by the folder boundary | One more workspace package to build |
| D3 | Provider key is a **string**, not a Prisma enum | A new provider must not need a database migration | App-layer Zod validation instead of a DB constraint |
| D4 | **Better Auth** instead of Auth.js/Lucia | Email+password needs database sessions and server-side revocation; Auth.js Credentials only works with JWT sessions. Better Auth gives email+password, Google/Microsoft login, TOTP 2FA + backup codes, PKCE on by default, and DB sessions in one library | Leaves the stack list. Migration cost later if it stalls. It is at v1.7.30, Dec 2026, and active |
| D5 | Storage-provider OAuth is **separate** from sign-in OAuth. Different client ids, different scopes, different tables | Login proves identity. Connecting a drive grants file access. Mixing them makes over-scoped sessions | Two OAuth apps per vendor (Google, Microsoft). More setup in the README |
| D6 | Tokens encrypted with AES-256-GCM in an envelope string that carries the key version | Rotation without a schema change: decrypt with the old key, re-encrypt with the new one | Every token read pays a decrypt |
| D7 | Metadata in Postgres with a generated `tsvector` column plus `pg_trgm` on name, behind a `SearchIndex` port | Fast enough to start, typed SQL, no extra service. The port lets Meilisearch/Typesense drop in later | Postgres FTS needs a manual migration for the generated column and GIN index |
| D8 | Dedup by `(size, checksum)` where the provider gives a checksum, plus a name+size heuristic for provider-native docs that have no checksum | Cheap, no content download, no content storage | Heuristic matches need human review. That matches user story 9 ("review before deleting") |
| D9 | Trash is the provider's own trash, mirrored by an `inTrash` flag | One source of truth. A delete in Cumulo is a provider delete | Providers differ on trash retention. Documented per adapter |
| D10 | Rate limiting lives in Redis per `(userId, accountId, endpoint-class)`, with a token bucket and a shared backoff gate | All workers and route handlers share one budget, matching the provider's per-app limit | One more Redis key space to clear on maintenance |

## 4. Folder structure

```
cumulo/
├─ apps/
│  ├─ web/                          # package "cumulo-web" — Next.js App Router
│  │  ├─ src/app/
│  │  │  ├─ (marketing)/            # landing, /privacy, /terms
│  │  │  ├─ (auth)/login, /signup, /two-factor, /reset
│  │  │  ├─ (app)/
│  │  │  │  ├─ files/[[...path]]/   # unified explorer (grid/list, filters)
│  │  │  │  ├─ search/              # cross-account results
│  │  │  │  ├─ storage/             # quota breakdown
│  │  │  │  ├─ duplicates/
│  │  │  │  ├─ transfers/           # progress, retry, cancel
│  │  │  │  ├─ settings/{accounts,security,data,appearance}
│  │  │  │  └─ audit-log/
│  │  │  └─ api/
│  │  │     ├─ auth/[...all]/       # Better Auth handler
│  │  │     ├─ accounts/            # list, connect, callback, disconnect
│  │  │     ├─ files/               # list, search, ops, stream, share
│  │  │     ├─ transfers/           # start, status, cancel, retry
│  │  │     ├─ webhooks/{google,dropbox,microsoft}/
│  │  │     └─ privacy/             # export, delete
│  │  ├─ src/features/             # one folder per feature: components, hooks, queries, actions
│  │  │  ├─ explorer/ search/ accounts/ transfers/ duplicates/ storage/ settings/ auth/ privacy/
│  │  ├─ src/components/            # layout shell, shared primitives
│  │  ├─ src/i18n/{en,tr}.json + config
│  │  ├─ messages/ playwright/ next.config.ts tailwind.config.ts middleware.ts
│  ├─ worker/                       # package "cumulo-worker" — BullMQ consumers
│  │  └─ src/{main.ts, processors/{sync,transfer,refresh,webhook,privacy}, schedulers}
├─ packages/
│  ├─ providers/                    # "cumulo-providers" — the most important package
│  │  ├─ src/{types.ts, registry.ts, errors.ts, http.ts, pagination.ts}
│  │  ├─ src/adapters/google-drive/{index.ts, api.ts, mappers.ts, oauth.ts, delta.ts, upload.ts}
│  │  ├─ src/adapters/dropbox/{...same shape}
│  │  ├─ src/adapters/onedrive/{...same shape}
│  │  └─ src/adapters/__tests__/    # MSW-based adapter tests
│  ├─ db/                           # "cumulo-db" — Prisma schema, client, repositories
│  ├─ core/                         # "cumulo-core" — crypto, errors, logger, rate-limit, validation, search port, queue contracts
│  └─ ui/                           # "cumulo-ui" — shadcn/ui components, theme tokens, logo mark
├─ e2e/                             # Playwright specs + mock provider server
├─ infra/
│  ├─ Dockerfile                    # multi-stage: web target, worker target
│  ├─ docker-compose.yml            # app, worker, postgres, redis
│  └─ postgres/init.sql             # extensions: pg_trgm, unaccent (uuid-ossp via Prisma)
├─ prisma/schema.prisma
├─ docs/                            # this file, provider-scope notes, security checklist, runbooks
└─ package.json pnpm-workspace.yaml turbo.json? (not required), .env.example, README.md
```

`pnpm` workspaces. Turborepo is optional; I will skip it unless asked.

## 5. Provider abstraction layer

The interface every adapter implements. Every method takes an account context with already-decrypted
tokens, so adapters never touch the database and never see ciphertext.

```ts
// packages/providers/src/types.ts
export type ProviderKey = 'google-drive' | 'dropbox' | 'onedrive' | (string & {});

export interface ProviderAccountContext {
  accessToken: string;        // decrypted, short-lived
}

export interface OAuthAdapter {
  key: ProviderKey;
  scopesFor(mode: 'read-only' | 'read-write'): string[];
  buildAuthorizeUrl(input: { state: string; codeChallenge: string; redirectUri: string; scopes: string[] }): string;
  exchangeCode(input: { code: string; codeVerifier: string; redirectUri: string }): Promise<TokenSet>;
  refresh(refreshToken: string): Promise<TokenSet>;
  revoke(tokens: { accessToken: string; refreshToken: string | null }): Promise<void>;
  getProfile(accessToken: string): Promise<ProviderProfile>; // email, displayName, providerAccountId
}

export interface StorageProvider extends OAuthAdapter {
  listFolder(ctx, input: { folderId: string | null; pageToken?: string }): Promise<FilePage>;
  getFile(ctx, fileId: string): Promise<NormalizedFile>;
  search(ctx, input: { query: string; pageToken?: string; scope?: 'name' | 'content' | 'all' }): Promise<FilePage>;
  download(ctx, fileId: string, range?: ByteRange): Promise<ReadableStream>; // + obtainExportFormat for Google Docs
  upload(ctx, input: UploadInput): Promise<NormalizedFile>;                 // stream, known length, resumable session
  createFolder(ctx, input: { name: string; parentId: string | null }): Promise<NormalizedFile>;
  rename(ctx, fileId: string, name: string): Promise<NormalizedFile>;
  move(ctx, fileId: string, newParentId: string | null): Promise<NormalizedFile>;
  copy(ctx, input: { fileId: string; newParentId: string | null; name?: string }): Promise<NormalizedFile>;
  delete(ctx, fileId: string, mode: 'trash' | 'permanent'): Promise<void>;
  getQuota(ctx): Promise<Quota>;
  createShareLink(ctx, fileId: string, input: { role: 'viewer'; expiresAt?: Date }): Promise<ShareLink>;
  getThumbnail(ctx, fileId: string, size: 's' | 'm' | 'l'): Promise<{ url: string; expiresAt: Date } | null>;
  getPreviewUrl?(ctx, fileId: string): Promise<{ url: string; kind: 'provider-iframe' | 'direct' } | null>;
  // Incremental sync: one method, two shapes. Providers without delta tokens return null and the
  // scheduler falls back to a scoped full rescan of that folder subtree.
  getChanges?(ctx, cursor: string | null): Promise<{ files: NormalizedFile[]; deletedIds: string[]; nextCursor: string }>;
  capabilities: ProviderCapabilities; // flags: contentSearch, checksums, resumableUpload, pushNotifications, nativeShareLink, copyAcrossFolders, exports
}
```

Design points:

- **Capabilities are data, not `if (provider === ...)`.** The UI and core read `capabilities` to hide or
  disable a feature, so a new adapter inherits correct behavior with zero UI changes.
- **One error type.** Adapters throw `ProviderError` with a normalized `code`
  (`RATE_LIMITED`, `UNAUTHORIZED`, `NOT_FOUND`, `CONFLICT`, `QUOTA_EXCEEDED`, `UNSUPPORTED`, `TRANSIENT`, `PROVIDER_ERROR`),
  a `retryAfterMs`, and the provider's request id. Nothing else escapes an adapter. Route handlers map
  codes to HTTP status and to translated messages.
- **Pagination is normalized** to `{ items, nextPageToken }`.
- **Registry:** `providers/registry.ts` exports `getOAuthAdapter(key)` and `getStorageProvider(key)` from a
  typed map. Connect-flow UI and job code use the registry only. A new provider therefore needs no UI edit.
- **Tests** run adapters against MSW with recorded fixtures. No live calls in unit tests.

Adding a provider (Phase 6 README section, verified by a checklist test):
1. Add `src/adapters/<key>/` that implements `StorageProvider`.
2. Add one line to the registry map and one row to the capability table.
3. Add its env vars to `.env.example` and its OAuth app steps to the README.
4. Add fixtures and adapter tests.
No changes to `apps/web` or `apps/worker`.

## 6. Unified file model

Normalization rules, identical for every adapter:

| Field | Rule |
|---|---|
| `id` | Cumulo UUID. Never the provider id |
| `accountId` / `provider` | Server-side, from the account context |
| `name` | Provider display name, trimmed. Providers allow `/` in names, so never build raw paths from `name` alone |
| `isFolder` | From provider flag or mime type |
| `mimeType` | Provider mime type, or a mapped type for provider-native docs (Google Docs, Paper, OneNote) |
| `sizeBytes` | `null` when the provider does not report it (Google Docs) |
| `modifiedAt` | Provider value, stored as UTC |
| `parentId` | Provider parent id. Multiple parents (Drive) keep the first and note it |
| `path` | Materialized name path, for breadcrumbs fallback when the parent chain is not indexed yet |
| `checksum` + `checksumKind` | Only when the provider supplies one (`md5` for Drive blobs, `content_hash` for Dropbox, `quickXorHash`/`sha256` for OneDrive) |
| `thumbnailUrl` / `webUrl` | Provider-supplied, or null |
| `inTrash` | Mirrors the provider's trash state |

Never normalized into the index: file contents, file bytes, previews, or user comments.

## 7. Data flows

**Connect an account.** `GET /api/accounts/connect/{provider}` (session required) creates a PKCE
verifier + challenge and an opaque `state` (32 random bytes), seals
`{state, codeVerifier, provider, userId, expiresAt}` with the token key ring into an HttpOnly cookie
scoped to `/api/accounts` for 10 minutes, then redirects to `authorizeUrl`. The callback
`GET /api/accounts/callback/{provider}` checks the session, compares `state` with the sealed copy in
constant time, checks provider and user, clears the cookie on every path, exchanges the code with the
verifier, calls `getProfile`, encrypts the tokens (AAD = `CloudAccount.id`), upserts `CloudAccount`
(unique per `userId + provider + providerAccountId`), and writes `AuditLog ACCOUNT_CONNECTED`.
A full sync starts from **Sync now** on `/settings/accounts`: `startSyncRun` reserves one run, the
response goes out, and the action adds a `sync:full` job. The worker's sync processor calls
`runSyncRun` from `@cumulo/sync`; without Redis the web app runs the same call in an `after()` task.

**Browse.** `GET /api/files?accountId=&parentId=&sort=&cursor=` reads Postgres only. A cold folder
(no rows synced) triggers a scoped `sync:folder` job and returns a `SYNCING` state so the UI shows a
skeleton, never an error.

**Search.** `GET /api/files/search?q=` uses Postgres FTS over `name` (+ `path`), `websearch_to_tsquery`
with a `pg_trgm` fallback for prefix/fuzzy matches, filtered by the user's accounts. Content search runs
only when `capabilities.contentSearch` is true, is offered as an explicit toggle, and is proxied live to
the provider (never indexed).

**Sync.** Full sync walks the tree breadth-first, writes `File` rows in batches of 500, then stores a
delta cursor. Incremental sync uses Drive `changes`, Dropbox `files/list_folder/continue`, and Graph
`delta`, applied to the index in one transaction per page. Decremental sync from the delta APIs gives
deletes, so we never need to diff the whole tree.

**Transfer (cross-provider).** The worker opens `download()` on the source, watches the byte count,
and pipes into `upload()`. For providers with resumable upload the adapter opens a session on the first
chunk and returns a session URL; the worker stores the session and offset on `TransferJob`, so a retry
resumes instead of restarting. Backpressure comes from the stream itself: `pipe` with a bounded
`Transform` and no array buffering. Progress is written at most once a second. Cancel aborts both sides
and closes the session.

**Disconnect.** Revoke at the provider first (best effort, logged), then delete tokens, then delete
`File` rows for the account in the same transaction, then delete the `CloudAccount` row. If revocation
fails, the local delete still happens and the audit log records `revoke_failed`.

## 8. Database schema

Full draft in [`prisma/schema.prisma`](../prisma/schema.prisma). Shape:

- Auth (owned by Better Auth): `User`, `Session`, `AuthAccount`, `Verification`, `TwoFactor`.
- Storage: `CloudAccount`, `File`, `Favorite`, `RecentItem`, `ShareLink`, `WebhookChannel`, `SyncRun`,
  `TransferJob`, `DuplicateDismissal`, `AuditLog`, `PrivacyRequest`.
- Every table that holds user data has `userId` and every query filters on it. Isolation is enforced in
  repositories (`packages/db`), not left to callers. A lint rule fails the build on a raw Prisma call
  outside `packages/db`.
- Manual migrations on top of Prisma: the `tsvector` column plus a trigger and GIN index on `File`,
  `pg_trgm` GIN index on `File.name`, `citext` on `User.email`, and a partial index on
  `File(userId, parentId) WHERE NOT in_trash`. The column is maintained by a trigger, not by a
  GENERATED expression: Prisma's migration engine treats a generation expression as drift and tries
  to rewrite it on every `migrate dev`.

## 9. Search swap path

`packages/core/src/search.ts` defines `SearchIndex` with `upsert(files)`, `remove(ids)`,
`query({q, accountIds, ...})`. The Postgres implementation ships now. A Meilisearch/Typesense
implementation later needs a backfill job and no route-handler change.

Verified on a real database during Phase 1: the Postgres text parser keeps a file extension inside
the token, so `Invoices.pdf` becomes the single lexeme `invoices.pdf` and the query `invoices` does
not match it. Full-text search alone therefore misses most file names. The Postgres implementation
must always run the `pg_trgm` name match (`ILIKE`/`similarity`) next to the `tsvector` match, and
strip the extension into a separate indexed term. This is a Phase 3 requirement, recorded here
because it is easy to miss when the search column tests green on extension-less strings.

## 10. Security model

**Scopes and why** (minimum for the feature set, per provider):

| Provider | Scope | Why it is needed |
|---|---|---|
| Google Drive | `https://www.googleapis.com/auth/drive` | Read and write every file in the user's Drive. `drive.file` only sees files the app created, and `drive.metadata.readonly` cannot download or write. Phase 2 requests `drive.readonly` and upgrades at Phase 4 when write operations exist |
| Google (login) | `openid email profile` | Identity only |
| Dropbox | `account_info.read`, `files.metadata.read`, `files.metadata.write`, `files.content.read`, `files.content.write`, `sharing.read`, `sharing.write` | Read profile/quota, list and change metadata, download and upload content, read and create share links. No `files.permanent_delete` |
| Microsoft Graph | `User.Read`, `Files.ReadWrite.All`, `offline_access` | Profile and `/me/drive` quota, full Drive access, refresh tokens |

Restricted-scope review is a real gate: Google requires OAuth verification plus a CASA security
assessment for `drive` in a public app, and Microsoft requires publisher verification for
`Files.ReadWrite.All`. Until then, the app stays in testing mode with allow-listed test users. This is
in the README and in known limitations.

**Token storage.** AES-256-GCM, 96-bit random IV per encryption, 128-bit tag, additional authenticated
data bound to `CloudAccount.id`. Envelope: `v1:<keyVersion>:<b64iv>:<b64tag>:<b64ct>`. Keys come from
`TOKEN_ENCRYPTION_KEYS` (JSON map `version -> base64 32-byte key`) and
`TOKEN_ENCRYPTION_CURRENT_KEY_VERSION`. Rotation runbook: add a new version, run the re-encrypt job, then
retire the old version. Token refresh happens lazily on 401 plus a scheduled refresh 10 minutes before
expiry, with a Redis lock per account so two workers never refresh at once.

**Other controls.**
- CSRF: SameSite=Lax cookies, plus a double-submit token on state-changing requests, plus Origin/Referer
  checks on route handlers.
- Validation: Zod at every boundary (query params, bodies, provider responses). Provider JSON is parsed
  into Zod schemas, so a provider change fails loudly instead of corrupting the index.
- Headers: CSP with `default-src 'self'`, `frame-src` limited to provider preview domains, HSTS,
  `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`,
  `Permissions-Policy` denying camera/mic/geolocation.
- Downloads are proxied with `Content-Disposition: attachment` and a strict `Content-Type` from the index,
  never from the provider response.
- Rate limits on auth endpoints (per IP and per email) in Redis, plus a login lockout after repeated
  failures.
- Logging: pino with a redaction list (`authorization`, `access_token`, `refresh_token`, `code`, `state`,
  `cookie`, `set-cookie`, `password`). Requests are logged with method, path, status, duration, request id.
  Provider request bodies never logged.
- Audit log rows: connect, disconnect, delete, permanent delete, share, download, transfer, export,
  account delete, 2FA change, login.
- GDPR/KVKK: `/settings/data` offers export (JSON of user, accounts, index metadata, audit log) and
  delete (revoke all tokens, purge all rows, delete auth records, queue a tombstone). `/privacy` states
  exactly what is stored: metadata, encrypted tokens, audit events.

## 11. Background jobs

BullMQ queues: `sync` (full, folder, delta), `transfer`, `token-refresh`, `webhook-process`,
`privacy`. Default job options: 5 attempts, exponential backoff starting at 5s with jitter, remove on
complete after 1 day, remove on fail after 7 days. All repeatable jobs are registered by the worker, not
by web requests (no double scheduling). Progress and status are written to Postgres so the UI never
reads Redis.

## 12. Environment variables

| Name | Required | Purpose |
|---|---|---|
| `NODE_ENV` | yes | `development` / `production` |
| `APP_URL` | yes | Public base URL, used for redirect URIs and links |
| `DATABASE_URL` | yes | Postgres connection string |
| `REDIS_URL` | yes | Redis connection string for BullMQ and rate limits |
| `BETTER_AUTH_SECRET` | yes | Session signing/encryption secret (32+ bytes) |
| `BETTER_AUTH_URL` | yes | Auth base URL (usually `APP_URL`) |
| `TOKEN_ENCRYPTION_KEYS` | yes | JSON map `{"1":"<base64 32 bytes>","2":"..."}` |
| `TOKEN_ENCRYPTION_CURRENT_KEY_VERSION` | yes | Version used for new writes |
| `GOOGLE_OAUTH_CLIENT_ID` / `_SECRET` | yes | Google app for **sign-in** |
| `MICROSOFT_OAUTH_CLIENT_ID` / `_SECRET` / `_TENANT_ID` | yes | Microsoft app for **sign-in** |
| `GOOGLE_DRIVE_CLIENT_ID` / `_SECRET` | yes | Google app for **Drive access** (`drive` scope) |
| `DROPBOX_APP_KEY` / `_SECRET` | yes | Dropbox scoped app |
| `MICROSOFT_GRAPH_CLIENT_ID` / `_SECRET` / `_TENANT_ID` | yes | Microsoft app for **file access** |
| `GOOGLE_PUBSUB_TOPIC` | no | Drive push notifications topic (Phase 3) |
| `GOOGLE_PUBSUB_VERIFICATION_TOKEN` | no | Shared secret in the Pub/Sub request |
| `MICROSOFT_GRAPH_WEBHOOK_CLIENT_STATE` | no | Shared secret for Graph change notifications |
| `DROPBOX_WEBHOOK_APP_SECRET` | no | Dropbox notification signature check (Phase 3) |
| `CRON_SECRET` | yes | Bearer token for internal scheduler endpoints |
| `WORKER_CONCURRENCY_SYNC` / `_TRANSFER` | no | Per-queue concurrency, default 4 / 2 |
| `MAX_UPLOAD_BYTES` | no | Upload guard, default 5 GiB |
| `LOG_LEVEL` | no | pino level, default `info` |
| `SMTP_URL` / `EMAIL_FROM` | no | Password reset and email OTP (skipped if unset; UI hides those flows) |
| `SENTRY_DSN` | no | Error reporting |

`.env.example` ships with placeholders and a comment per variable. No secret is ever committed.

## 13. Docker and local dev

`infra/docker-compose.yml`: `postgres:16` (extensions enabled by init SQL, named volume), `redis:7`,
`web` (Dockerfile target `web`), `worker` (Dockerfile target `worker`). Healthchecks on postgres and
redis; web depends on both being healthy. Local dev outside Docker only needs `docker compose up -d
postgres redis` plus `pnpm dev` and `pnpm dev:worker`.

## 14. Known limitations and provider constraints

1. Google restricted-scope verification (and CASA) is mandatory for the `drive` scope. Testing mode
   limits the app to allow-listed accounts.
2. Google native docs (Docs, Sheets, Slides) have no byte size and no checksum. They download only as an
   export format. The adapter reports `exports` capability; the UI offers the export choice.
3. Google Docs cannot be uploaded back as Docs. Cross-provider copy of a Google Doc becomes an
   Office/PDF file. Stated in the transfer confirmation.
4. Dropbox files over the non-resumable limit need upload sessions. The adapter uses sessions for the
   whole transfer path.
5. OneDrive personal vs business differ in checksum type and some limits. The adapter reads the drive
   type and adapts.
6. Provider push notifications need public HTTPS endpoints, so webhooks are Phase 3 and not part of the
   Docker-only local flow (the mock webhook sender covers tests).
7. Duplicate detection for provider-native docs falls back to name+size heuristics.
8. Dropbox trash/purge semantics differ from Drive. `delete(mode)` is mapped per adapter and documented.

## 15. Phase mapping

- Phase 1: monorepo, Docker, Prisma + migrations, Better Auth (email+password, Google, Microsoft, 2FA),
  base shell with Cumulo branding, light/dark, i18n scaffold, security headers, logger, empty states.
- Phase 2: `packages/providers` + registry + Google Drive adapter (read-only scopes), connect/disconnect,
  full sync of Drive metadata, unified browser with filters and provider badges.
- Phase 3: Dropbox + OneDrive adapters, delta sync + webhooks, cross-account search.
- Phase 4: file operations, streaming transfer with resumable upload and progress, share links.
- Phase 5: previews, storage analytics, duplicate finder, keyboard shortcuts, virtualization, a11y pass,
  Turkish translation.
- Phase 6: adapter/service unit tests, Playwright E2E against a mock provider server, security checklist,
  README (OAuth app setup per provider, adding a provider), deployment guide.

## 16. Decisions confirmed (2026-12-14)

| Question | Decision |
|---|---|
| Auth library | Better Auth with database sessions. One deviation from the stack list, reason in D4 |
| API shape | Next route handlers in `cumulo-web` plus a separate worker process. No separate `cumulo-api` service |
| Tenancy | Personal accounts only. No teams or orgs in any phase (A1 confirmed) |
| Thumbnails | Proxy the provider URL, cache nothing. Cumulo never holds image bytes (A6 confirmed) |
| Google Drive scope | `drive.readonly` in Phase 2, upgrade to `drive` in Phase 4 with a re-consent prompt |
| Trash | Mirror each provider's own trash (D9 confirmed) |

Remaining small decisions that Phase 1 will settle without blocking:
1. Pin the Prisma major version. The draft schema validates with Prisma 6.19.3; the current stable major
   gets pinned in Phase 1.
2. Package manager stays `pnpm`. Turborepo is skipped unless you ask for it.
3. Email sending (password reset, email OTP) stays optional. Without `SMTP_URL` the UI hides those flows
   instead of failing.

## 17. Phase 2 implementation notes (2026-12-14)

Changes from this plan, made while building Phase 2 and 3:

- **Connect state lives in a sealed cookie, not Redis.** A shared Redis key was not worth adding for a
  ten-minute, single-browser value. The cookie is single-use and cleared on every callback path.
- **No `mode` parameter yet.** Phase 2 requests `scopesFor("read-only")` only.
- **Full sync runs on demand and is capped.** The **Sync now** server action creates a QUEUED run and
  returns at once; the action adds a job to the BullMQ `sync` queue, and the worker's processor calls
  `runSyncRun` from `@cumulo/sync`. When Redis is not configured the web process runs the same call
  in a Next.js `after()` task. One run is limited by
  `SYNC_MAX_FILES`, `SYNC_MAX_PAGES` and `SYNC_MAX_DURATION_MS` (defaults 5000 files / 100 pages /
  15 s). A cursor (`CloudAccount.walkCursor`: current folder, page token, `skip` within that page,
  pending folders, walk start time) is saved after every page and at any stop inside a page. A run
  that hits a limit ends as `SyncStatus.PARTIAL`, keeps its rows, prunes nothing, and the next run
  resumes from the same item. Only a walk that reaches the end prunes rows stamped before it began.
  `SyncRun.filesSeen` is updated about once a second and polled by the accounts page through
  `/api/accounts/sync-status` for live progress. The worker consumes `sync:full` and runs the same
  engine; the job carries ids only and a run is claimed once, so a retry cannot sync it twice.
- **One active run per account, enforced in the database.** `startSyncRun` takes a per-account
  Postgres advisory lock inside one transaction, then closes abandoned runs, checks for an active
  one and inserts. Two clicks at the same moment cannot create two runs.
- **Provider calls carry no signal and no per-call timeout.** The HTTP layer applies one 20 s timeout
  to every request, so the adapter interface stays small.
- **Delta sync uses two small hooks, not the planned `getChanges`.** `getDeltaBaseline(ctx)` gets a
  "changes from now" token; `listDelta(ctx, {cursor})` returns one page of upserts and removals with
  the next token. Drive uses `changes`, Dropbox `files/list_folder/continue` on a
  `get_latest_cursor` baseline, OneDrive `root/delta`. A stale token is `ProviderError.GONE`
  (Graph 410, Dropbox cursor reset); the web layer clears the token and the next run walks the tree.
  `ProviderAccountContext` is just `{accessToken}`, and provider calls have no signal parameters.
- **Three adapters exist: Drive, Dropbox, OneDrive.** OneDrive has no `revoke` because Microsoft
  documents no token-revocation endpoint; disconnect deletes the local tokens only. Dropbox
  listings give no per-child parent id and no created time, so the listed folder is used as the
  parent and `createdAt` stays null.
- **Search is a substring match over the index, not FTS yet.** `searchFiles` is one Prisma query
  over `name` and `path` (case-insensitive contains, 100 results, newest first), scoped by userId.
  `websearch_to_tsquery`, the trigram fallback and provider content search are later work.
- **Provider email is the Drive account id.** `about?fields=user(displayName,emailAddress)` gives the
  email and display name; `providerAccountId` is the lower-cased email.
- **Adapter tests use a stubbed `fetch`**, not MSW. Same coverage, no extra dependency.
- Package manager is npm workspaces (pnpm was not installed on this machine).
