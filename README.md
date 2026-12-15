# Cumulo

<img src="docs/screenshots/landing-light.jpg" alt="Cumulo landing page: All your clouds. One calm place." width="100%">

**One calm place for all your clouds.** Cumulo connects Google Drive, Dropbox and Microsoft OneDrive
and shows every file in one browser, with search, transfers and clear provider badges.

Cumulo is a hub, not a storage service. It stores **file metadata** and **encrypted OAuth tokens**.
File contents always stream through and are never written to Cumulo storage.

[![Next.js 16](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)](https://nextjs.org)
[![TypeScript strict](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![PostgreSQL 16](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)](https://www.postgresql.org)
[![Prisma 6](https://img.shields.io/badge/Prisma-6-2D3748?logo=prisma&logoColor=white)](https://www.prisma.io)
[![PWA](https://img.shields.io/badge/PWA-installable-5A0FC8?logo=pwa&logoColor=white)](https://web.dev/explore/progressive-web-apps)
[![i18n](https://img.shields.io/badge/i18n-6%20languages-0EA5E9)](https://next-intl.dev)
[![License: MIT](https://img.shields.io/badge/License-MIT-3DA639)](LICENSE)

**Status: Phase 3 complete.** Accounts, sign-in, the app shell, the provider package with three
adapters (Google Drive, Dropbox, OneDrive), the OAuth connect flow, a read-only unified browser,
incremental delta sync, cross-account search and a BullMQ worker that runs the sync jobs work. See
[Phase status](#phase-status) and [Running the worker](#running-the-worker).

**Live:** [app on Render](https://cumulo-web.onrender.com/en) ·
[static overview on GitHub Pages](https://erdalbirinci.github.io/Cumulo/) (six languages)

---

## Contents

- [Screenshots](#screenshots)
- [What Cumulo does](#what-cumulo-does)
- [How it works](#how-it-works)
- [Architecture](#architecture)
- [Stack](#stack)
- [Quick start](#quick-start)
- [Environment](#environment)
- [Registering the OAuth apps](#registering-the-oauth-apps)
- [Push notifications (webhooks)](#push-notifications-webhooks)
- [Adding a new provider](#adding-a-new-provider)
- [Project layout](#project-layout)
- [Static overview site (GitHub Pages)](#static-overview-site-github-pages)
- [Progressive web app (PWA)](#progressive-web-app-pwa)
- [Security notes](#security-notes)
- [Testing](#testing)
- [Phase status](#phase-status)
- [Large-account sync](#large-account-sync)
- [Delta sync](#delta-sync)
- [Cross-account search](#cross-account-search)
- [Known limitations (Phase 3)](#known-limitations-phase-3)
- [License](#license)

## Screenshots

The screenshots come from a local production build with a fresh demo account. The app screens show
the empty state because no cloud is connected there.

### Landing page

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/landing-light.jpg" alt="Landing page in light theme"></td>
    <td width="50%"><img src="docs/screenshots/landing-dark.jpg" alt="Landing page in dark theme"></td>
  </tr>
  <tr>
    <td align="center"><sub>Light theme</sub></td>
    <td align="center"><sub>Dark theme</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/landing-mobile.jpg" alt="Landing page on a phone"></td>
    <td width="50%"><img src="docs/screenshots/landing-tr.jpg" alt="Landing page in Turkish"></td>
  </tr>
  <tr>
    <td align="center"><sub>Phone layout</sub></td>
    <td align="center"><sub>Turkish, one of six languages</sub></td>
  </tr>
</table>

### Inside the app

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/files.png" alt="All files screen with no cloud connected"></td>
    <td width="50%"><img src="docs/screenshots/settings-accounts.png" alt="Connected accounts screen with provider cards"></td>
  </tr>
  <tr>
    <td align="center"><sub>All files: one list for every cloud</sub></td>
    <td align="center"><sub>Connected accounts: one card per provider</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/search.png" alt="Search screen with provider and type filters"></td>
    <td width="50%"><img src="docs/screenshots/settings-activity.png" alt="Activity log screen"></td>
  </tr>
  <tr>
    <td align="center"><sub>Search across every account, with filters</sub></td>
    <td align="center"><sub>Activity log: every sensitive action</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/login.png" alt="Sign in screen"></td>
    <td width="50%"><img src="docs/screenshots/signup.png" alt="Create account screen"></td>
  </tr>
  <tr>
    <td align="center"><sub>Sign in</sub></td>
    <td align="center"><sub>Create an account</sub></td>
  </tr>
</table>

### Landing sections

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/section-features.jpg" alt="Features section"></td>
    <td width="50%"><img src="docs/screenshots/section-how.jpg" alt="How it works section"></td>
  </tr>
  <tr>
    <td align="center"><sub>What it does</sub></td>
    <td align="center"><sub>How it works</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/section-security.jpg" alt="Privacy and security section"></td>
    <td width="50%"><img src="docs/screenshots/section-roadmap.jpg" alt="Roadmap section"></td>
  </tr>
  <tr>
    <td align="center"><sub>Privacy by default</sub></td>
    <td align="center"><sub>Roadmap</sub></td>
  </tr>
</table>

## What Cumulo does

- **One list for every cloud.** Google Drive, Dropbox and OneDrive side by side. Filter to one
  provider or one account without leaving the page.
- **One search across all accounts.** Cumulo queries its own Postgres index, not each provider, so
  results come back without a network round-trip. Names and paths only; content search is a later
  phase.
- **Delta sync, not full rescans.** After the first walk Cumulo asks each provider what changed,
  applies one page per transaction and saves the new cursor after each page.
- **Sync runs in the background.** A BullMQ worker walks large accounts outside the request. A run
  that stops at a cap keeps its cursor and continues on the next click.
- **Progress you can watch.** The accounts page reads the run row and shows files seen so far.
- **Tokens sealed with AES-256-GCM.** Each token is encrypted with a key that never touches the
  database and is bound to its account id. Rotate keys without a migration.
- **Read-only by design.** All three providers request read-only scopes in Phase 3. Write access
  arrives in Phase 4.
- **Installable and translated.** A progressive web app in six languages (English, Turkish, German,
  Spanish, French, Arabic) with light and dark themes.

## How it works

1. **Connect.** Pick a cloud and finish on the provider's own consent screen. Cumulo asks for
   read-only scopes and stores encrypted tokens only.
2. **Index.** Cumulo walks the tree breadth-first and stores names, folders, sizes, dates and
   checksums. A cursor saves after every page.
3. **Find and move.** Search every cloud at once, filter to one account, and open a file at its
   provider. Streaming transfers come next.

## Architecture

```mermaid
flowchart LR
  Browser["Browser<br/>Next.js UI, PWA"] --> Web["cumulo-web<br/>route handlers, Better Auth"]
  Web --> DB[("PostgreSQL<br/>metadata, users, tokens")]
  Web --> Redis[("Redis<br/>BullMQ queues, cache")]
  Redis --> Worker["cumulo-worker<br/>sync and webhook jobs"]
  Worker --> DB
  Web --> Providers["Google Drive<br/>Dropbox<br/>Microsoft OneDrive"]
  Worker --> Providers
  Providers -.->|"webhooks"| Web
```

- `apps/web` renders the UI and owns auth, the API routes and the OAuth callbacks.
- `apps/worker` consumes the `sync` queue and runs the same engine as the web fallback.
- `packages/providers` holds the `StorageProvider` interface and one adapter per vendor.
- `packages/db` wraps Prisma; `packages/core` holds logging, errors and token crypto.
- File bytes never enter Cumulo storage: the browser and the worker stream them from the provider.

## Stack

| Layer | Choice |
|---|---|
| Frontend | Next.js 16 (App Router), React 19, TypeScript strict, Tailwind CSS 4 |
| UI | shadcn/ui pattern, hand-rolled in `apps/web/src/components/ui` |
| Data fetching | TanStack Query (mounted, used from Phase 2) |
| API | Next.js route handlers in `cumulo-web` |
| Database | PostgreSQL 16 + Prisma 6 |
| Queue | BullMQ + Redis (worker process) |
| Auth | Better Auth 1.7: email + password, Google, Microsoft, TOTP 2FA, database sessions |
| i18n | next-intl, six languages: English (default), Turkish, German, Spanish, French, Arabic |
| Tests | Vitest (unit), Playwright (E2E) |

Deviations from the original stack list, with reasons:

1. **Better Auth instead of Auth.js/Lucia.** Auth.js `Credentials` only works with JWT sessions, so
   email+password would lose server-side session revocation. Lucia is no longer maintained as a
   library. Better Auth gives database sessions, TOTP 2FA with backup codes and PKCE by default.
2. **npm workspaces instead of pnpm.** `pnpm` is not installed on this machine; npm workspaces need
   no global install. The layout is the same.
3. **`packages/ui` is not created yet.** Components live in `apps/web/src/components/ui` because the
   web app is their only consumer. A shared package is a Phase 5 decision.

## Quick start

```bash
cp .env.example .env
# fill in BETTER_AUTH_SECRET and TOKEN_ENCRYPTION_KEYS at minimum:
#   openssl rand -base64 32

docker compose up -d          # postgres, redis (web and worker are optional)
npm install
npx prisma migrate deploy     # apply the committed migrations
npm run dev                   # http://localhost:3000
```

Open http://localhost:3000. The app redirects to `/en`. Create an account with email and password,
or sign in with Google/Microsoft once those clients are configured.

```
npm run dev:worker     # BullMQ worker (needs REDIS_URL)
npm run typecheck      # strict TypeScript across all workspaces
npm run test           # Vitest unit tests
npm run build          # production build of cumulo-web
npm run lint           # ESLint (flat config)
```

### Running the worker

Docker Compose starts Redis. Without Docker (as on this machine), run a portable Redis build and the
worker by hand:

```bash
# once: github.com/tporadowski/redis/releases -> Redis-x64-5.0.14.1.zip, unpack anywhere
redis-server.exe cumulo.conf        # bind 127.0.0.1, port 6379, no persistence

# next to the web app
npm run dev:worker                  # loads .env; needs REDIS_URL, DATABASE_URL, TOKEN_ENCRYPTION_KEYS
```

The worker logs `Cumulo worker started. The sync processor is running.` and consumes the `sync`
queue. With `REDIS_URL` set, **Sync now** adds a `sync:full` job; without it (or when Redis does not
answer within 4 s) the action logs a warning and runs the same engine in a Next.js `after()` task.
The sync engine lives in `packages/sync`, so both processes run the same code with the same caps.

Without Docker, Cumulo still starts: pages load, and the app shell shows a clear banner when
Postgres does not answer. Sign-up and sign-in need the database.

## Environment

Every variable is documented in `.env.example` and validated by `apps/web/src/lib/env.ts`.
The ones that matter on day one:

| Variable | Purpose |
|---|---|
| `APP_URL` | Public base URL; used for redirect URIs and cookies |
| `DATABASE_URL` | Postgres connection string |
| `REDIS_URL` | BullMQ and cache |
| `BETTER_AUTH_SECRET` | Session signing (32+ bytes) |
| `TOKEN_ENCRYPTION_KEYS` | JSON map `version -> base64 32-byte key` for AES-256-GCM |
| `TOKEN_ENCRYPTION_CURRENT_KEY_VERSION` | Key version used for new writes |

Production refuses to boot without `BETTER_AUTH_SECRET`. Development falls back to a fixed,
obviously fake secret and logs no token material.

### Key rotation

1. Add a new entry to `TOKEN_ENCRYPTION_KEYS` (`{"1":"...","2":"..."}`) and point
   `TOKEN_ENCRYPTION_CURRENT_KEY_VERSION` at it.
2. Deploy. New writes use version 2; old rows still decrypt with version 1.
3. Run the re-encrypt job (Phase 2) to move existing tokens to version 2.
4. Remove version 1 from the map only after step 3 reports zero rows left.

## Registering the OAuth apps

Cumulo uses **two different OAuth apps per vendor**: one for sign-in (identity) and one for file
access (storage). Keep them separate so a session never carries file permissions it does not need.

Redirect URIs use `APP_URL`; the local values below assume `http://localhost:3000`.

### Google — sign-in app

1. Create a project at https://console.cloud.google.com.
2. APIs & Services → OAuth consent screen. Choose External, add your test users while unverified.
3. Credentials → Create credentials → OAuth client ID → Web application.
4. Authorised redirect URI: `{APP_URL}/api/auth/callback/google`.
5. Copy the client id and secret to `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET`.
6. Scopes requested: `openid`, `email`, `profile`. Nothing else.

### Google — Drive app (Phase 2)

Separate OAuth client. Redirect URI: `{APP_URL}/api/accounts/callback/google-drive`.
Set `GOOGLE_DRIVE_CLIENT_ID` and `GOOGLE_DRIVE_CLIENT_SECRET`.

Phase 2 requests `https://www.googleapis.com/auth/drive.readonly`; Phase 4 upgrades to
`https://www.googleapis.com/auth/drive`. Both are **restricted scopes**: a public app needs OAuth
verification plus a CASA security assessment (annual). While unverified, only allow-listed test
users can connect. This is a schedule constraint, not a code change.

### Dropbox (Phase 3)

1. Create an app at https://www.dropbox.com/developers/apps with **scoped access**.
2. Permissions tab: enable exactly `account_info.read`, `files.metadata.read`,
   `files.metadata.write`, `files.content.read`, `files.content.write`, `sharing.read`,
   `sharing.write`. Do not enable `files.permanent_delete` (Business apps only).
3. Redirect URI: `{APP_URL}/api/accounts/callback/dropbox`.
4. Set `DROPBOX_APP_KEY`, `DROPBOX_APP_SECRET`. For webhooks, add
   `{APP_URL}/api/webhooks/dropbox` in the app console and set `DROPBOX_WEBHOOK_APP_SECRET`.

### Microsoft — sign-in app

1. https://entra.microsoft.com → App registrations → New registration.
2. Redirect URI (Web): `{APP_URL}/api/auth/callback/microsoft`.
3. Certificates & secrets → new client secret.
4. Set `MICROSOFT_OAUTH_CLIENT_ID`, `MICROSOFT_OAUTH_CLIENT_SECRET`,
   `MICROSOFT_OAUTH_TENANT_ID` (`common` for personal + work accounts).
5. Scopes: `openid`, `profile`, `email`, `User.Read`.

### Microsoft — Graph app (Phase 3)

Separate registration. Redirect URI: `{APP_URL}/api/accounts/callback/onedrive`. Set
`MICROSOFT_GRAPH_CLIENT_ID`, `MICROSOFT_GRAPH_CLIENT_SECRET`, `MICROSOFT_GRAPH_TENANT_ID`.

Delegated scopes: `User.Read`, `Files.ReadWrite`, `offline_access`. `Files.ReadWrite` covers the
signed-in user's own drive, which is what Cumulo needs. `Files.ReadWrite.All` is not requested: it
would reach files other people shared with the user. Delegated `Files.ReadWrite.All` does not
require admin consent, but some tenants force admin consent by policy for unverified multi-tenant
apps.

Set `MICROSOFT_GRAPH_WEBHOOK_CLIENT_STATE` when you enable Graph change notifications.

> Verified against vendor documentation on 2026-12-14. Details, corrections and the items the docs
> do not state are in [`docs/PROVIDER-VERIFICATION.md`](docs/PROVIDER-VERIFICATION.md).

### Push notifications (webhooks)

Both endpoints answer 503 until their secret is set. Nothing is indexed from a request that fails
its check.

| Variable | Read by | Purpose |
|---|---|---|
| `DROPBOX_WEBHOOK_APP_SECRET` | web | Key for the `X-Dropbox-Signature` check (HMAC-SHA256 of the raw body) |
| `MICROSOFT_GRAPH_WEBHOOK_CLIENT_STATE` | web | Shared value every Graph notification must echo (max 128 chars) |
| `WEBHOOK_DEBOUNCE_SECONDS` | worker | One sync per account per window; `0` turns it off (default 30) |
| `WORKER_CONCURRENCY_WEBHOOK` | worker | How many webhook jobs one worker handles at once (default 4) |

**Dropbox**

1. App Console → your app → Webhooks → enter `{APP_URL}/api/webhooks/dropbox`.
2. Dropbox sends `GET .../api/webhooks/dropbox?challenge=...` and Cumulo echoes the value as
   plain text. The page then shows "Enabled".
3. Copy the app secret from the app's Settings tab to `DROPBOX_WEBHOOK_APP_SECRET`.
4. A notification names Dropbox account ids (`dbid:...`). Cumulo matches them against
   `CloudAccount.providerAccountId` and adds one `webhook-process` job per active match.

**Microsoft Graph**

1. Set `MICROSOFT_GRAPH_WEBHOOK_CLIENT_STATE` to a random string of at most 128 characters.
2. Create a subscription for each connected drive with the user's access token:

   ```http
   POST https://graph.microsoft.com/v1.0/subscriptions
   Authorization: Bearer <access token>
   Content-Type: application/json

   {
     "changeType": "updated",
     "notificationUrl": "{APP_URL}/api/webhooks/microsoft",
     "resource": "/me/drive/root",
     "expirationDateTime": "2026-12-20T00:00:00Z",
     "clientState": "<same value as MICROSOFT_GRAPH_WEBHOOK_CLIENT_STATE>"
   }
   ```

3. Graph validates the URL by calling it with `?validationToken=...`; Cumulo echoes the token.
4. Every notification must carry the same `clientState`. A different or missing value is rejected
   with 401 before any database lookup.
5. Store the returned subscription id in `webhook_channel` (`provider = 'onedrive'`,
   `external_id = <subscription id>`, `account_id = <cloud account id>`, `expires_at` = the
   subscription expiry). The route matches `subscriptionId` against `external_id` only after the
   `clientState` check.

**Subscription creation is not automated yet.** Until a job registers subscriptions, no row exists
in `webhook_channel`, so a valid Graph notification matches no account and the route answers
`{ "ok": true, "matched": 0 }` with 202.

A drive-root subscription accepts only `changeType: "updated"` and lives at most 42,300 minutes.
Renew it before `expires_at`.

**Worker**

`webhook-process` does no provider work itself. It calls `startSyncRun` (same path as the nightly
sweep) and adds the run to the `sync` queue; with a delta cursor the run asks the provider for
changes only. A notification that arrives while the account is already syncing is skipped, not
queued twice. A short Redis key collapses a burst of notifications into one sync per account.

## Adding a new provider

`packages/providers` holds the interface and the adapters. The rule that must not break: a new
provider needs one adapter folder plus one registry entry, and no change in `apps/web`.

1. Create `packages/providers/src/adapters/<key>/` that implements `StorageProvider` (OAuth and
   profile in `oauth.ts`, read calls in `api.ts`, response schemas and mapping in `mappers.ts`).
2. Set its capability flags (`contentSearch`, `checksums`, `resumableUpload`, `pushNotifications`,
   `nativeShareLink`, `exports`, `trash`) so the UI adapts without code changes.
3. Add one entry to `createRegistry` in `packages/providers/src/registry.ts` and one line to
   `apps/web/src/lib/providers.ts` that passes its credentials from env.
4. Add the provider's OAuth env vars to `.env.example` and its app-registration steps here.
5. Add adapter tests against a stubbed `fetch` with response fixtures (see
   `src/adapters/google-drive/google-drive.test.ts`).

## Project layout

```
apps/web            cumulo-web — Next.js UI, route handlers, Better Auth
apps/worker         cumulo-worker — BullMQ consumers
packages/core       logging, error model, AES-256-GCM token crypto (+ tests)
packages/db         Prisma client and repositories
packages/providers  StorageProvider interface, registry, three adapters (+ tests)
packages/sync       sync engine shared by the worker and the web fallback
prisma              schema and migrations
e2e                 Playwright tests (landing, PWA install, smoke, webhooks)
scripts             build-pages-site.mjs — static overview site for GitHub Pages
site                generated static landing page, six languages
infra               Dockerfile, postgres init SQL
docs                architecture, provider verification, deployment, screenshots
```

Docker: `docker-compose.yml` runs `postgres`, `redis`, `web` and `worker`. `infra/Dockerfile` has
two targets, `web` and `worker`.

Deploying: [`render.yaml`](render.yaml) defines the web service, the worker, PostgreSQL and Redis
for Render. Step-by-step instructions for Render and for a VPS are in
[`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md). The Phase 0 design record is in
[`docs/PHASE-0-ARCHITECTURE.md`](docs/PHASE-0-ARCHITECTURE.md).

## Static overview site (GitHub Pages)

[`site/`](site) is a static copy of the landing page, published at
https://erdalbirinci.github.io/Cumulo/. It exists so the project has a fast, dependency-free
overview page.

- `scripts/build-pages-site.mjs` captures `/en`, `/tr`, `/de`, `/es`, `/fr` and `/ar` from a running
  production build, inlines the compiled stylesheet, copies the images and icons, and strips the
  Next.js runtime. Each language is written to `site/<locale>/index.html`; English also stays at
  `site/index.html`.
- The language menu on the static page links to the static page of that language. Sign in, sign up
  and privacy links go to the live app.
- `.github/workflows/pages.yml` rebuilds the copy on every change to `apps/web`, `site`, the build
  script or the workflow, then deploys it. The static design cannot drift from the app.
- `site/sw.js` caches the six pages, the manifest, the icons and the landing images for offline use.

To rebuild it by hand:

```bash
npm run build
npm run start --workspace cumulo-web        # serves http://127.0.0.1:3000
node scripts/build-pages-site.mjs           # writes site/
```

## Progressive web app (PWA)

Cumulo is installable as a progressive web app. The manifest is served at
`/manifest.webmanifest` (`apps/web/src/app/manifest.ts`): standalone display, start URL `/en`,
and 192px, 512px and maskable icons. The **Install app** button in the landing header and the app
top bar appears only when the browser offers an install prompt. Browsers that do not offer the
prompt keep the button hidden.

| Device | How to install |
|---|---|
| Android (Chrome, Edge) | Tap **Install app**, or browser menu → **Install app** |
| iPhone, iPad (Safari) | Share → **Add to Home Screen**. Safari sends no install prompt, so the button stays hidden |
| Windows, macOS, Linux, ChromeOS (Chrome, Edge) | Install icon in the address bar, or the **Install app** button |
| macOS (Safari 17+) | **File → Add to Dock** |
| Firefox | No install prompt; the app still runs in a normal tab |

The install prompt needs HTTPS (or `localhost`) and a registered service worker. The service
worker registers in production builds only.

### Service worker cache

`apps/web/public/sw.js` is the service worker. Its cache is named `cumulo-shell-v1` and holds:

- `/offline.html` — the page shown when a navigation request fails because there is no network.
- `/icons/icon-192.png` and `/icons/icon-512.png` — install icons, cached at install.
- Static files fetched at runtime: `/_next/static/*` (JavaScript and CSS bundles), `/icons/*` and
  `/landing/*` (landing images). These are served from the cache first and stored after the first
  fetch.

It does not cache `/api/*` responses, signed-in HTML or any other page. Page requests always go
to the network first; the cached `/offline.html` is used only when that fails. An upgraded worker
deletes older caches when it activates.

## Security notes

- Session cookies are HttpOnly, Secure in production, SameSite=Lax (Better Auth defaults).
- Sign-in tokens from Google/Microsoft are encrypted by the Better Auth adapter. Storage-provider
  tokens never live in the auth tables.
- Storage tokens use AES-256-GCM with a versioned envelope: `v1:<keyVersion>:<iv>:<tag>:<ciphertext>`,
  with AAD bound to the `CloudAccount` id. See `packages/core/src/crypto.ts`.
- Security headers (CSP, HSTS, nosniff, referrer policy, permissions policy) are set in
  `apps/web/next.config.ts`.
- Auth endpoints are rate limited (Better Auth, in process). Phase 6 moves the limiter to Redis so
  every instance shares one budget.
- The logger redacts `authorization`, `cookie`, `set-cookie` and every token-shaped field.
- Every user-owned query filters on `userId`. `apps/web/src/app/[locale]/(app)/settings/accounts/page.tsx`
  is the first example.
- `/api/health` returns a database probe only, never configuration.

## Testing

```bash
npm run test          # Vitest: 84 unit tests across 7 files
npx playwright test   # Playwright: 10 end-to-end tests in 4 files
```

- Unit tests cover token crypto, provider mappers, the sync engine, env validation and the provider
  registry.
- Playwright covers the landing page, the PWA install button, sign-in and the signed-in screens, and
  the webhook routes. It needs the app on `http://localhost:3000` and the same database.
- CI (`.github/workflows/ci.yml`) runs `verify` (typecheck, lint, unit tests, build) and `e2e` on
  every push and pull request.

## Phase status

| Phase | Scope | State |
|---|---|---|
| 0 | Architecture, schema, env list, provider verification | Done |
| 1 | Monorepo, Docker, Prisma, auth, app shell, i18n, theming | Done |
| 2 | Provider abstraction, Google Drive adapter, connect flow, read-only browser | Done |
| 3 | Dropbox + OneDrive adapters, delta sync, cross-account search | Done |
| 4 | File operations, streaming transfers, share links | — |
| 5 | Previews, storage analytics, duplicate finder, a11y, Turkish polish | — |
| 6 | E2E tests, security review, deployment guide | In progress: E2E tests and the deployment guide exist; the security review is open |

## Large-account sync

A full sync walks the Drive tree breadth-first. To keep it safe for a large account:

- **Sync now** never waits for the walk. The action creates one `QUEUED` run row and returns. It
  then adds a job to the BullMQ `sync` queue, and the worker calls `runSyncRun`, which is capped at
  `SYNC_MAX_FILES` files, `SYNC_MAX_PAGES` provider calls and `SYNC_MAX_DURATION_MS`. Without
  `REDIS_URL` the same call runs in a Next.js `after()` task of the web process. A second click while
  a run is active is ignored; two clicks at the same moment are serialized by a per-account lock.
- **Live progress**: while the run is `QUEUED` or `RUNNING`, the accounts page polls
  `/api/accounts/sync-status` and shows a bar with "Syncing… N files seen so far". The count comes
  from `SyncRun.filesSeen`, updated about once a second. When the run ends the page refreshes once.
- **Cursor**: after every page, and when the file cap is hit inside a page, the walk cursor is saved
  on `CloudAccount.walkCursor`: the current folder, its page token, how many items of that page are
  done (`skip`), the folders still to visit, and when the whole walk started.
- **Stop at the file cap inside a page**: the cursor keeps the same page token and the number of
  items already handled. The next run re-reads that page and continues at the next item (one
  repeated page call per stop). If Drive changed that page in between, a few items can be skipped
  or repeated until the next complete walk.
- A run that reaches the end clears the cursor, prunes index rows stamped before the walk started,
  refreshes the quota and sets `lastFullSyncAt`.

What a cut-off run leaves behind:

| Situation | Index rows | Cursor | Run row | Account |
|---|---|---|---|---|
| Hit the file, page or time cap | All rows written so far, kept | Saved at the stop point | `PARTIAL` with counts | Active; `lastFullSyncAt` unchanged |
| Provider error or timeout | All rows written so far, kept | Last saved point | `FAILED` with the message | `ERROR`, or `REAUTH_REQUIRED` on 401 |
| Process killed mid-run | All rows written so far, kept | Last saved point | Closed as `CANCELED` by the next Sync now | Unchanged |
| Server restarted during the background task | Same as a killed run | Last saved point | Closed as `CANCELED` after 10 minutes | Unchanged |

In every case nothing is pruned and the next **Sync now** continues from the saved point instead of
starting over. A folder that disappeared between runs is skipped, not retried forever.

## Delta sync

After a full walk the sync stores a delta token on `CloudAccount.syncCursor`: Drive
`changes.getStartPageToken`, Dropbox `files/list_folder/get_latest_cursor`, Graph
`me/drive/root/delta?token=latest`. **Sync now** then runs a delta run (`SyncRun.kind = DELTA`): the
provider returns only new, changed and removed items, one page is applied per transaction, and the
new token is saved after each page. A removed folder takes its indexed children with it. A stale
token (Graph 410, Dropbox cursor reset) clears the stored token, records `FAILED` with a clear
message, and the next **Sync now** walks the tree again. An interrupted full walk keeps priority: it finishes first, then a fresh delta baseline is taken.

## Cross-account search

`/search` (and the top-bar box) searches the Postgres metadata index over every connected account
in one query: a case-insensitive contains match on the file name or its path, newest folders first,
100 results. It needs no provider call and no content download. Content search at the provider is a
later phase.

## Known limitations (Phase 3)

- OneDrive has no token revocation endpoint. Disconnect deletes the local tokens and records
  `provider_revoked: false`; the user can remove the app's access in their Microsoft account.
- Search matches names and paths only, not file content. Typing fewer than two letters does not
  search.
- The connect button needs `GOOGLE_DRIVE_CLIENT_ID`, `GOOGLE_DRIVE_CLIENT_SECRET` and a valid
  `TOKEN_ENCRYPTION_KEYS` in `.env`. Without them the card shows `OAuth app missing` or the connect
  request ends with a configuration message.
- Sync runs on demand with **Sync now** on `/settings/accounts`. The run executes in the BullMQ
  worker (`sync` queue, processor in `apps/worker/src/sync-processor.ts`), or in the web process
  only when Redis is not configured.
- **Sync now** returns at once. The run is capped at
  `SYNC_MAX_FILES` (default 5000 files), `SYNC_MAX_PAGES` (default 100 pages of up to 1000 items)
  and `SYNC_MAX_DURATION_MS` (default 15 s), so a large account never holds the request open. When
  a run stops at a cap it keeps everything it wrote, prunes nothing, saves a cursor, and records
  the run as `PARTIAL`; the next **Sync now** continues from the same item. The page polls
  `/api/accounts/sync-status` and shows live progress. See [Large-account sync](#large-account-sync).
  A worker job is not retried after a provider error: the run records `FAILED` and the next
  **Sync now** continues from the saved cursor.
- The browser shows the top level of each account. Opening folders and the grid view are later
  phases.
- All three providers request read-only scopes. Write access is added in Phase 4.
- A deploy or restart can still cut a run, in the worker or in the web process. The cursor lets the
  next run continue.
- Progress is unknown in percent: no provider reports a total item count. The page shows the count
  of files seen so far.
- Recent, Favorites and Trash are visible but disabled until files are indexed.
- Upload and the grid/list toggle are disabled until Phase 4.
- CSP allows `'unsafe-inline'` for scripts because Next injects inline bootstrap code; Phase 6
  replaces it with a nonce.
- Password reset and email codes are hidden because no mailer is configured. Add `SMTP_URL` and
  Better Auth's mail hooks in a later phase.

## License

MIT © 2026 [Erdal Birinci](https://github.com/ErdalBirinci). See [LICENSE](LICENSE).
