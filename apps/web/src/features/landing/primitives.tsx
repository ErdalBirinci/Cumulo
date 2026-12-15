import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Shared landing building blocks. The card, container and heading classes live here once, so a
 * style change is a one-line edit instead of a search across five sections.
 */

/** Frosted card used by every section grid. */
export const CARD =
  "rounded-2xl border border-white/70 bg-white/70 shadow-sm backdrop-blur dark:border-white/10 dark:bg-white/[0.03]";

/** Optional lift for cards that invite a hover. */
export const CARD_LIFT = "transition duration-300 hover:-translate-y-1 hover:shadow-xl";

export function Container({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("mx-auto w-full max-w-6xl px-5 sm:px-8", className)}>{children}</div>;
}

/** A page section with the shared vertical rhythm and container. `id` also adds the anchor offset. */
export function Section({
  id,
  className,
  children,
}: {
  id?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className={cn("py-20 sm:py-24", id && "scroll-mt-24", className)}>
      <Container>{children}</Container>
    </section>
  );
}

export function Eyebrow({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <p className={cn("text-xs font-semibold uppercase tracking-[0.2em] text-primary", className)}>
      {children}
    </p>
  );
}

export function SectionHeading({
  eyebrow,
  title,
  subtitle,
}: {
  eyebrow: string;
  title: string;
  subtitle?: string;
}) {
  return (
    <div className="mx-auto max-w-2xl text-center">
      <Eyebrow>{eyebrow}</Eyebrow>
      <h2 className="mt-3 text-balance text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">{title}</h2>
      {subtitle ? (
        <p className="mt-4 text-pretty text-base leading-7 text-muted-foreground">{subtitle}</p>
      ) : null}
    </div>
  );
}

/** Small uppercase pill for a status or a tag. */
export function Tag({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex rounded-full border border-border/70 px-2.5 py-1 text-[10px] uppercase tracking-[0.12em] text-muted-foreground",
        className,
      )}
    >
      {children}
    </span>
  );
}
