import { cn } from "@/lib/utils";

/**
 * Cumulo mark: two clouds overlapping into one, for "many clouds, one place".
 * Pure SVG, currentColor, so it inherits the theme.
 */
export function CumuloMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={cn("size-7", className)}
    >
      <g fill="currentColor" opacity="0.45">
        <circle cx="12.5" cy="11" r="4.2" />
        <circle cx="18.6" cy="11.8" r="3.4" />
        <rect x="8.6" y="10.8" width="13.6" height="4.4" rx="2.2" />
      </g>
      <g fill="currentColor">
        <circle cx="11.4" cy="17.6" r="5" />
        <circle cx="18.6" cy="18.6" r="4" />
        <rect x="7.6" y="17.2" width="15.4" height="5.4" rx="2.7" />
      </g>
    </svg>
  );
}

export function CumuloLogo({
  className,
  wordmarkClassName,
}: {
  className?: string;
  wordmarkClassName?: string;
}) {
  return (
    <span className={cn("inline-flex items-center gap-2 text-primary", className)}>
      <CumuloMark />
      <span className={cn("text-lg font-semibold tracking-tight text-foreground", wordmarkClassName)}>
        Cumulo
      </span>
    </span>
  );
}
