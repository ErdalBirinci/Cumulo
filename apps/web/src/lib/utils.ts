import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/** Merge conditional class names and resolve Tailwind conflicts. */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/** Human-readable byte size. Used by storage views; unknown sizes render as an em dash. */
export function formatBytes(bytes: number | bigint | null | undefined, locale = "en"): string {
  if (bytes === null || bytes === undefined) return "—";
  const value = typeof bytes === "bigint" ? Number(bytes) : bytes;
  if (!Number.isFinite(value) || value < 0) return "—";
  if (value === 0) return "0 B";

  const units = ["B", "KB", "MB", "GB", "TB", "PB"];
  const exponent = Math.min(Math.floor(Math.log(value) / Math.log(1024)), units.length - 1);
  const scaled = value / 1024 ** exponent;
  const formatter = new Intl.NumberFormat(locale, {
    maximumFractionDigits: scaled >= 100 || exponent === 0 ? 0 : 1,
  });
  return `${formatter.format(scaled)} ${units[exponent]}`;
}

/** Short, deterministic label for a provider key. */
export function providerLabel(provider: string): string {
  switch (provider) {
    case "google-drive":
      return "Google Drive";
    case "dropbox":
      return "Dropbox";
    case "onedrive":
      return "OneDrive";
    default:
      return provider;
  }
}
