/**
 * Display metadata for storage providers.
 *
 * This is presentation only: the provider adapters and their capabilities live in
 * packages/providers, and the UI reads readiness from the registry, never from this list.
 * Card texts (account type, permission summary, notes) live in `messages` under `accounts`,
 * so every provider is described in each language.
 *
 * `status` tells the truth about each service:
 * - `supported`   an adapter exists in packages/providers and connects with OAuth.
 * - `planned`     the vendor documents a public API, but the adapter is not written yet.
 * - `unavailable` the vendor offers no public file API, so a third-party app cannot connect.
 *
 * Checked against vendor documentation in docs/PROVIDER-VERIFICATION.md.
 */

export type StorageProviderKey =
  | "google-drive"
  | "dropbox"
  | "onedrive"
  | "box"
  | "pcloud"
  | "nextcloud"
  | "mega"
  | "icloud"
  | "proton-drive"
  | "sync-com"
  | "idrive";

export type ProviderStatus = "supported" | "planned" | "unavailable";

export interface ProviderCatalogEntry {
  key: StorageProviderKey;
  name: string;
  accentClass: string;
  status: ProviderStatus;
  /** Optional extra note for the landing page, as a key under `landing.planned`. */
  noteKey?: "selfHosted" | "needsApproval";
}

export const PROVIDER_CATALOG: readonly ProviderCatalogEntry[] = [
  { key: "google-drive", name: "Google Drive", accentClass: "text-amber-600 dark:text-amber-400", status: "supported" },
  { key: "dropbox", name: "Dropbox", accentClass: "text-blue-600 dark:text-blue-400", status: "supported" },
  { key: "onedrive", name: "Microsoft OneDrive", accentClass: "text-sky-600 dark:text-sky-400", status: "supported" },
  { key: "box", name: "Box", accentClass: "text-blue-600 dark:text-blue-400", status: "planned" },
  { key: "pcloud", name: "pCloud", accentClass: "text-cyan-600 dark:text-cyan-400", status: "planned" },
  {
    key: "nextcloud",
    name: "Nextcloud",
    accentClass: "text-indigo-600 dark:text-indigo-400",
    status: "planned",
    noteKey: "selfHosted",
  },
  {
    key: "mega",
    name: "MEGA",
    accentClass: "text-rose-600 dark:text-rose-400",
    status: "planned",
    noteKey: "needsApproval",
  },
  { key: "icloud", name: "iCloud Drive", accentClass: "text-slate-600 dark:text-slate-300", status: "unavailable" },
  { key: "proton-drive", name: "Proton Drive", accentClass: "text-violet-600 dark:text-violet-400", status: "unavailable" },
  { key: "sync-com", name: "Sync.com", accentClass: "text-teal-600 dark:text-teal-400", status: "unavailable" },
  { key: "idrive", name: "IDrive", accentClass: "text-emerald-600 dark:text-emerald-400", status: "unavailable" },
] as const;
