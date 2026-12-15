/**
 * Provider abstraction.
 *
 * Adapters receive already-decrypted tokens and never touch the database, the key ring or the
 * logger. Every value they return is normalized, so the rest of the app never branches on a
 * provider name: feature differences come from `capabilities`.
 *
 * Phase 2 covers read-only access (OAuth, profile, folder listing, quota). Write methods arrive
 * in Phase 4 with the adapters that implement them.
 */

export type ProviderKey = "google-drive" | "dropbox" | "onedrive";

export type AccessMode = "read-only" | "read-write";

export interface TokenSet {
  accessToken: string;
  /** Null when the provider did not return one (a reconnect may reuse the stored token). */
  refreshToken: string | null;
  expiresAt: Date | null;
  scopes: string[];
  tokenType: string;
}

export interface ProviderProfile {
  /** Stable id of the connected cloud account at the provider, used for uniqueness per user. */
  providerAccountId: string;
  email: string | null;
  displayName: string;
  avatarUrl: string | null;
}

export interface ProviderAccountContext {
  accessToken: string;
}

export type ChecksumKind = "md5" | "sha1" | "sha256" | "quickxor" | "dropbox-content-hash";

export interface NormalizedFile {
  providerFileId: string;
  name: string;
  isFolder: boolean;
  mimeType: string | null;
  /** Null when the provider does not report a size. */
  sizeBytes: number | null;
  modifiedAt: Date | null;
  createdAt: Date | null;
  /** First parent id reported by the provider. Null for items directly under the root. */
  parentProviderId: string | null;
  checksum: string | null;
  checksumKind: ChecksumKind | null;
  webUrl: string | null;
  iconUrl: string | null;
  inTrash: boolean;
}

export interface FilePage {
  items: NormalizedFile[];
  nextPageToken: string | null;
}

/** One item of a delta page: an item that exists now, or an item that was removed. */
export type DeltaChange =
  | { kind: "upsert"; file: NormalizedFile; path: string | null }
  | { kind: "deleted"; providerFileId: string | null; path: string | null };

export interface DeltaPage {
  changes: DeltaChange[];
  /** Token for the next delta call. Always present, also when `hasMore` is false. */
  cursor: string;
  /** True when the provider has more pages ready for this change set. */
  hasMore: boolean;
}

export interface Quota {
  usedBytes: number | null;
  /** Null when the provider reports no limit (for example unlimited storage). */
  totalBytes: number | null;
}

export interface ProviderCapabilities {
  /** The provider can search file contents (never indexed by Cumulo; proxied live). */
  contentSearch: boolean;
  /** Checksum kinds the provider supplies in file metadata. */
  checksums: readonly ChecksumKind[];
  resumableUpload: boolean;
  pushNotifications: boolean;
  nativeShareLink: boolean;
  /** Provider-native documents that download only as an export format. */
  exports: boolean;
  trash: boolean;
}

export interface StorageProvider {
  readonly key: ProviderKey;
  readonly capabilities: ProviderCapabilities;

  scopesFor(mode: AccessMode): string[];
  buildAuthorizeUrl(input: {
    state: string;
    codeChallenge: string;
    redirectUri: string;
    scopes: string[];
  }): string;
  exchangeCode(input: {
    code: string;
    codeVerifier: string;
    redirectUri: string;
  }): Promise<TokenSet>;
  refresh(refreshToken: string): Promise<TokenSet>;
  /**
   * Revokes the grant. Throws ProviderError when the provider rejects the call. Missing when the
   * provider has no revocation endpoint (Microsoft), so disconnect just deletes the local tokens.
   */
  revoke?(tokens: { accessToken: string; refreshToken: string | null }): Promise<void>;
  getProfile(accessToken: string): Promise<ProviderProfile>;

  /** Lists the direct children of a folder. `folderId: null` means the account root. */
  listFolder(
    ctx: ProviderAccountContext,
    input: { folderId: string | null; pageToken?: string },
  ): Promise<FilePage>;
  getQuota(ctx: ProviderAccountContext): Promise<Quota>;

  /**
   * A delta token that means "from now on": stored after a full walk so the next sync only asks
   * for changes. Missing when the provider has no delta API.
   */
  getDeltaBaseline?(ctx: ProviderAccountContext): Promise<string>;
  /**
   * Changes since `cursor`: new and changed items, and removals. Missing when the provider has no
   * delta API. A stale cursor throws ProviderError with code GONE; the caller then does a full walk.
   */
  listDelta?(ctx: ProviderAccountContext, input: { cursor: string }): Promise<DeltaPage>;
}
