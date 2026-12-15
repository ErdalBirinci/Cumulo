# Provider scope and endpoint verification

Checked on 2026-12-14 against official vendor documentation only: developers.google.com,
dropbox.com/developers and docs.dropboxapi.com, learn.microsoft.com. Nothing here comes from memory.
Each item is marked **CONFIRMED**, **CORRECTED** (my Phase 0 text was wrong; the doc now says what the
vendor docs say), or **UNCONFIRMED** (the docs I could read do not state it).

---

## 1. Google Drive

### Confirmed

| Item | What the docs say | Source |
|---|---|---|
| `auth/drive` | "View and manage all your Drive files." Listed as a restricted scope | developers.google.com/drive/api/guides/api-specific-auth |
| `auth/drive.readonly` | "View and download all your Drive files." Restricted | same |
| `auth/drive.file` | Only files the app created or opened through the Picker. Non-sensitive | same |
| `auth/drive.metadata.readonly` | "View metadata for files in your Drive." Restricted | same |
| `drive` needs verification + CASA | Restricted scopes need OAuth app verification; server-side storage of restricted data needs a CASA security assessment | developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification |
| Auth endpoint | `https://accounts.google.com/o/oauth2/v2/auth`, `access_type=offline` returns a refresh token | /identity/protocols/oauth2/web-server |
| Token endpoint | `https://oauth2.googleapis.com/token` | same |
| Revoke | `POST https://oauth2.googleapis.com/revoke?token={token}`, 200 on success, 400 on error | same |
| `files.list` | `GET /drive/v3/files` with `q`, `pageToken`, `pageSize`, `fields` | /drive/api/reference/rest/v3/files/list |
| Uploads | `uploadType=media|multipart|resumable`, resumable headers `X-Upload-Content-Type`, `X-Upload-Content-Length` | /drive/api/guides/manage-uploads |
| Move | `PATCH /drive/v3/files/{id}` with `addParents` and `removeParents` | /drive/api/reference/rest/v3/files/update |
| Trash | `PATCH` body `{"trashed": true}`. `files.delete` is a **permanent** delete, no trash | /drive/api/guides/delete |
| Google Docs export | `GET /drive/v3/files/{id}/export?mimeType=...`, exported content limited to 10 MB | /drive/api/reference/rest/v3/files/export |
| Quota | `GET /drive/v3/about` with a required `fields` parameter; `storageQuota` is an About field | /drive/api/reference/rest/v3/about/get |
| Share link | `POST /drive/v3/files/{id}/permissions` with `type: anyone`, `role: reader` (both are documented allowed values) | /drive/api/reference/rest/v3/permissions/create |
| Thumbnails | `thumbnailLink` on the files resource, described as "a short-lived link", populated only when the app can access content | /drive/api/reference/rest/v3/files |
| Delta | `changes.getStartPageToken`, then `changes.list` with `pageToken`; response has `nextPageToken` and `newStartPageToken` | /drive/api/reference/rest/v3/changes/list |
| Search operators | `name contains 'x'` is prefix matching only; `fullText contains 'x'` matches whole tokens and needs double quotes for phrases; only `contains` is valid for `fullText` | /drive/api/guides/ref-search-terms |

### Corrected in the Phase 0 doc

1. **Push notifications are not Pub/Sub for the Drive API.** `files.watch` and `changes.watch` use a
   channel with `"type": "web_hook"` and `"address": "https://your-domain/notifications"`. `topicName`
   belongs to the separate Google Workspace Events API. I removed `GOOGLE_PUBSUB_TOPIC` and
   `GOOGLE_PUBSUB_VERIFICATION_TOKEN` from the environment list.
2. **Channel lifetime:** 86,400 s (1 day) for `files`, 604,800 s (1 week) for `changes`, default 3,600 s
   if `expiration` is omitted. The doc now states these numbers.
3. **Google Docs/Sheets/Slides do have a `size`.** The field docs say size is populated for "blobs and
   Google Workspace editor files" and is absent only for shortcuts and folders. `md5Checksum` applies
   only to files with binary content, and `sha1Checksum`/`sha256Checksum` are "not populated for Docs
   Editors". So dedup must not rely on `size == null` to spot native docs.
4. **Rate limits are quota units, not queries per minute.** Documented defaults: 1,000,000 quota units
   per minute per project, 325,000 per minute per user per project, 1 TB egress per day per project.
   Method costs: read 5, list 100, edit 50, download 200. Limits were updated on 2026-05-01.

### Unconfirmed

- That `drive.metadata.readonly` "cannot download content". The docs only say "View metadata".
  I will not claim this in code or UI. The adapter requests `drive.readonly` for Phase 2 anyway.
- PKCE for **web server** apps. `code_challenge` / `code_challenge_method=S256` are documented on the
  installed-app page only; the web-server page's parameter list does not mention them. I will still send
  PKCE (server-side confidential client, harmless), but I call it a defence-in-depth measure, not a
  documented requirement.
- Any domain-verification requirement for Drive `watch`. The doc requires HTTPS with a valid
  certificate and forbids self-signed certificates. No domain-verification step is stated.

---

## 2. Dropbox

### Confirmed

| Item | What the docs say | Source |
|---|---|---|
| `account_info.read` | Required on the app; does not have to be requested per authorization | dropbox.tech/developers/customizing-scopes-in-oauth-flow |
| `files.metadata.read` | Required for webhook notifications | dropbox.com/developers/reference/webhooks |
| `files.content.write` | Required for `/2/files/upload` | dropbox.com/developers/documentation/http/documentation |
| Authorize | `https://www.dropbox.com/oauth2/authorize`, `token_access_type=offline` for refresh tokens, `code_challenge` + `code_challenge_method` (`S256` recommended) | developers.dropbox.com/oauth-guide |
| Token | `/oauth2/token`; the code flow sends `client_secret`. PKCE (`code_verifier` instead of `client_id`) is gated by the "Allow public clients" app toggle | same |
| Hosts | RPC on `api.dropboxapi.com`, content on `content.dropboxapi.com`, arguments in `Dropbox-API-Arg` | /developers/documentation/http/documentation |
| Simple upload cap | "Do not use this to upload a file larger than 150 MiB" | same |
| Upload session max | 2^41 − 2^22 bytes; a single request should not exceed 150 MiB | same |
| `content_hash` | SHA-256 per 4 MiB block, concatenated, then SHA-256 again, hex output; no block for an empty file | /developers/reference/content-hash |
| Cursor sync | Webhooks tell you which users changed; you call `/files/list_folder/continue` and keep the latest cursor | /developers/reference/webhooks |
| Webhooks | GET verification echoes the `challenge` query parameter; each notification carries `X-Dropbox-Signature`, an HMAC-SHA256 of the raw body keyed with the app secret; URI is registered per app in the App Console, there is no fixed Dropbox URL | same |
| Rate limits | Applied per authorization (per user, or per team for Business). HTTP 429 with `Retry-After`; wait the given seconds | developers.dropbox.com/dbx-performance-guide, /en-us/error-handling-guide |

### Corrected in the Phase 0 doc

5. **`files.permanent_delete` exists as a scope**, and `/2/files/permanently_delete` is "only available
   for Dropbox Business apps". My scope table said "No `files.permanent_delete`", which read as if the
   scope did not exist. Cumulo still does not request it (personal apps cannot call the route), and the
   doc now says why.
6. **150 MiB, not 150 MB.** Adapter threshold updated to the documented value.
7. **`/2/files/list_folder/longpoll` is still in the official reference.** I had implied it was
   deprecated. Nothing in the docs says so. It is not needed for Cumulo because webhooks plus `continue`
   cover incremental sync.

### Unconfirmed

- The exact strings `files.metadata.write`, `files.content.read`, `sharing.read` and `sharing.write`
  were referenced in my Phase 0 table. The pages I could load (the reference index, the OAuth guide, the
  upload endpoint page, the webhooks page) did **not** print them. They are widely used and appear in
  the App Console permission list, but I did not read them on an official page, so the doc marks them
  "to confirm in the App Console during Phase 3". The adapter will request nothing until the Console
  shows the exact string.
- The documented **minimum chunk size** for an upload session. The official pages state a 150 MiB
  per-request upper bound, not a lower bound. Phase 3 will use 8 MiB chunks and note the uncertainty.
- Whether `content_hash` is present on **every** file metadata object. The algorithm page confirms the
  field exists on `FileMetadata`; I did not read the full field table.
- The full token URL string `https://api.dropboxapi.com/oauth2/token`. The docs name the path
  `/oauth2/token` and the host list separately. Phase 3 will use the documented host + path.

---

## 3. Microsoft Graph / OneDrive

### Confirmed

| Item | What the docs say | Source |
|---|---|---|
| `User.Read` | Read the signed-in user's profile. Delegated admin consent: No | learn.microsoft.com/graph/permissions-reference |
| `offline_access` | Required to receive refresh tokens on the v2 endpoint | /entra/identity-platform/scopes-oidc |
| Auth / token endpoints | `https://login.microsoftonline.com/{issuer}/oauth2/v2.0/authorize` and `/token`; issuer may be `common`, `organizations`, `consumers` or a tenant id | /entra/identity-platform/v2-protocols |
| PKCE | `code_challenge` + `code_challenge_method=S256` documented; "recommended for all application types", token call sends `code_verifier` | /entra/identity-platform/v2-oauth2-auth-code-flow |
| Logout | `https://login.microsoftonline.com/{tenant}/oauth2/v2.0/logout` ends the user's session; the app must also clear its own cookies | /entra/identity-platform/v2-protocols-oidc |
| Drive + quota | `GET /me/drive`; the drive resource has `quota` | /graph/api/drive-get, /graph/api/resources/drive |
| Children | `/me/drive/root/children`, `/me/drive/items/{id}/children` | /graph/api/resources/onedrive |
| Delta | `GET /me/drive/root/delta` with `@odata.nextLink` and `@odata.deltaLink`; deleted items carry a `deleted` facet | /graph/api/driveitem-delta |
| Search | `/me/drive/root/search(q='...')` and `/me/drive/search(q='...')` | /graph/api/driveitem-search |
| Download | `GET /me/drive/items/{id}/content`; also `@microsoft.graph.downloadUrl`, "authentication isn't required with this URL" and it is short-lived | /graph/api/driveitem-get-content, /graph/api/resources/driveitem |
| Simple upload | `PUT /me/drive/items/{parent-id}:/{filename}:/content`, "only supports files up to 250 MB" | /graph/api/driveitem-put-content |
| Resumable upload | `createUploadSession`; interim `202` body has `nextExpectedRanges` | /graph/api/driveitem-createuploadsession |
| Share link | `POST /me/drive/items/{id}/createLink` with `type` = `view`, `edit` or `embed` | /graph/api/driveitem-createlink |
| Copy | `POST /me/drive/items/{id}/copy` is asynchronous: `202 Accepted` plus a monitor URL | /graph/api/driveitem-copy |
| Rename / move | `PATCH /me/drive/items/{id}` with a new `parentReference` | /graph/api/driveitem-move |
| Delete | `DELETE /me/drive/items/{id}` "sends the item to the recycle bin" | /graph/api/driveitem-delete |
| Permanent delete | `POST /drives/{drive-id}/items/{id}/permanentDelete`, `204 No Content` | /graph/api/driveitem-permanentdelete |
| Thumbnails | `GET /me/drive/items/{id}/thumbnails`, responds `302 Found` to the thumbnail URL | /graph/api/driveitem-list-thumbnails |
| Hashes | `file.hashes` has `crc32Hash`, `quickXorHash`, `sha1Hash`, `sha256Hash`. `sha256Hash` is "not supported. Don't use." `quickXorHash` is "the only value that is guaranteed to be available for both OneDrive for work or school and OneDrive for home" | /graph/api/resources/hashes |
| Subscriptions | `POST /subscriptions`; drive root supports only `updated`; `clientState` max 128 chars; OneDrive driveItem max lifetime 42,300 minutes | /graph/api/subscription-post-subscriptions, /graph/api/resources/subscription |
| Throttling | 429 with `Retry-After`; documented extra headers `x-ms-throttle-limit-percentage` and `x-ms-resource-unit`; exponential backoff if no header | /graph/throttling, /graph/throttling-limits |

### Corrected in the Phase 0 doc

8. **`Files.ReadWrite` is the least-privileged write scope for the user's own drive.** `Files.ReadWrite`
   = "the signed-in user's files"; `Files.ReadWrite.All` = "all files the signed-in user can access".
   The doc now requests `Files.ReadWrite` and keeps `.All` only as an optional upgrade if shared
   libraries become a requirement.
9. **Delegated `Files.ReadWrite.All` does not require admin consent.** The permission reference lists
   `AdminConsentRequired: No` for the delegated permission; only the application permission requires it.
   Tenant policy can still force a step-up to admin consent for unverified multi-tenant apps. I removed
   the "Microsoft requires publisher verification" claim and replaced it with the accurate statement.
10. **OneDrive subscription lifetime is 42,300 minutes**, not 4,230. 4,230 is the group-conversation
    limit.
11. **Delta continuation uses a `token` parameter plus `@odata.nextLink` / `@odata.deltaLink`**, not
    `$skiptoken`. `/me/drive/items/{item-id}/delta` is not in the documented route list; only
    `.../root/delta` and the drive-level variants are. The adapter will use `/me/drive/root/delta` and
    drop the per-item variant.
12. **Trash versus permanent delete is two different routes**, and there is no `PATCH {deleted: ...}`.
    `DELETE` → recycle bin, `permanentDelete` → gone. My `delete(mode)` mapping now states exactly this.
13. **`sha256Hash` must not be used.** Use `quickXorHash` and store `checksumKind = "quickxor"`. Equality
    across providers then has to go through Cumulo's own comparison, which the duplicate finder already
    does.
14. **Share-link role is `view`, not `viewer`.** Renamed in the adapter contract.

### Unconfirmed

- A documented statement that Microsoft has **no token revocation endpoint**. The docs say access tokens
  "can't be revoked" and that Entra ID cannot revoke an app session token, and revocation is described
  for refresh tokens and sign-in sessions (`revokeSignInSessions`, password reset). No page says
  "there is no revocation endpoint". **This matters for user story 10:** disconnecting a OneDrive
  account can delete and revoke nothing on Microsoft's side. Cumulo deletes the tokens locally, tells the
  user their files stay untouched, and links to the Microsoft account page where they can remove the
  app's access. Phase 4 will add that link plus an audit entry.
- A 302 redirect on `/content`. Only the thumbnails page documents a 302. The adapter will follow
  redirects and use `@microsoft.graph.downloadUrl` when present.
- `/me/drive/items/{item-id}/search`. Absent from the Graph v1.0 search page, present in the OneDrive
  developer resource page. Cumulo uses `/me/drive/search` only.
- Any generic `x-ms-throttle-*` header. Only `x-ms-throttle-limit-percentage` and `x-ms-resource-unit`
  are documented.
- A 250 GB consumer OneDrive upload limit. 250 GB is documented for Microsoft 365 (SharePoint and
  OneDrive for work or school). Consumer limits are not stated in the pages I read.
- Any behavioural difference in `search` between personal and business drives.

---

## 4. What changes in the code plan

1. `GOOGLE_PUBSUB_TOPIC` and `GOOGLE_PUBSUB_VERIFICATION_TOKEN` are removed. Drive push uses a webhook
   address; the webhook route validates a per-channel token that Cumulo generates and stores.
2. OneDrive requests `Files.ReadWrite` instead of `Files.ReadWrite.All`.
3. OneDrive disconnect is honest: local revoke only, with a UI note and a link to Microsoft's consent
   management. Audit action `ACCOUNT_DISCONNECTED` carries `provider_revoked: false`.
4. Dedup: Drive blobs give `md5`, Dropbox gives `content_hash`, OneDrive gives `quickxor`. Cross-provider
   equality needs Cumulo's own hash. Phase 5 will compute a Cumulo hash only when the user asks for a
   duplicate scan, streamed and never stored as content.
5. Google Docs do report `size`, so the index can show sizes for them. `checksum` stays null.
6. Transfer chunk sizes: Dropbox 8 MiB (minimum unconfirmed), Graph 10 MiB multiples of 320 KiB, Drive
   resumable in 8 MiB chunks. All three respect the documented 150 MiB / 60 MiB-ish per-request guidance.

Sources: developers.google.com/drive/api/guides/api-specific-auth, /identity/protocols/oauth2/web-server,
/drive/api/reference/rest/v3/*, /drive/api/guides/{manage-uploads,delete,limits,push,ref-search-terms},
/identity/protocols/oauth2/production-readiness/restricted-scope-verification,
developers.dropbox.com/{oauth-guide,dbx-performance-guide,error-handling-guide},
dropbox.com/developers/reference/{webhooks,content-hash}, dropbox.com/developers/documentation/http/documentation,
learn.microsoft.com/graph/{permissions-reference,throttling,throttling-limits},
/entra/identity-platform/{v2-protocols,v2-oauth2-auth-code-flow,v2-protocols-oidc,scopes-oidc},
/graph/api/{driveitem-*,drive-get,subscription-post-subscriptions}.
