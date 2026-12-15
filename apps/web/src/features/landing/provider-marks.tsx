import { cn } from "@/lib/utils";

/**
 * Stylised provider marks. They are drawn here rather than copied from vendor artwork: enough
 * colour and shape to tell the clouds apart, consistent enough to sit in one row.
 */

export type ProviderId = "drive" | "dropbox" | "onedrive";

export const PROVIDER_NAME: Record<ProviderId, string> = {
  drive: "Google Drive",
  dropbox: "Dropbox",
  onedrive: "OneDrive",
};

export const PROVIDER_SHORT: Record<ProviderId, string> = {
  drive: "Drive",
  dropbox: "Dropbox",
  onedrive: "OneDrive",
};

export const PROVIDER_TINT: Record<ProviderId, string> = {
  drive: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-300",
  dropbox: "bg-sky-500/10 text-sky-600 dark:text-sky-300",
  onedrive: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-300",
};

export const PROVIDER_DOT: Record<ProviderId, string> = {
  drive: "bg-emerald-500",
  dropbox: "bg-sky-500",
  onedrive: "bg-indigo-500",
};

export function ProviderMark({ id, className }: { id: ProviderId; className?: string }) {
  if (id === "drive") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" className={cn("size-5", className)}>
        <defs>
          <linearGradient id="cumulo-drive-mark" x1="2" y1="21" x2="22" y2="3" gradientUnits="userSpaceOnUse">
            <stop stopColor="#34A853" />
            <stop offset="0.5" stopColor="#FBBC05" />
            <stop offset="1" stopColor="#4285F4" />
          </linearGradient>
        </defs>
        <path
          d="M12 3.4 21.6 20.6H2.4Z"
          fill="none"
          stroke="url(#cumulo-drive-mark)"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  if (id === "dropbox") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" className={cn("size-5", className)}>
        <g fill="#0061FF">
          <path d="M6.8 3 1.2 6.6l5.6 3.6 5.2-3.6Z" />
          <path d="M17.2 3 22.8 6.6 17.2 10.2 12 6.6Z" />
          <path d="M1.2 13.8 6.8 10.2 12 13.8 6.8 17.4Z" />
          <path d="M17.2 10.2l5.6 3.6-5.6 3.6L12 13.8Z" />
          <path d="M6.8 18.6 12 15.4l5.2 3.2L12 22Z" opacity="0.9" />
        </g>
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={cn("size-5", className)}>
      <defs>
        <linearGradient id="cumulo-onedrive-mark" x1="4" y1="18" x2="20" y2="6" gradientUnits="userSpaceOnUse">
          <stop stopColor="#0364B8" />
          <stop offset="1" stopColor="#28A8EA" />
        </linearGradient>
      </defs>
      <path
        d="M7.7 18.6h9.5a3.7 3.7 0 0 0 .5-7.4 5.5 5.5 0 0 0-10.4-1.2 4.3 4.3 0 0 0 .4 8.6Z"
        fill="url(#cumulo-onedrive-mark)"
      />
    </svg>
  );
}
