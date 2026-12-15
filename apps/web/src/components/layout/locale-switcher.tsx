"use client";

import { Check, ChevronDown, Languages } from "lucide-react";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRef, useTransition } from "react";
import { usePathname, useRouter } from "@/i18n/navigation";
import { isLocale, routing, type Locale } from "@/i18n/routing";

/** Short codes for the trigger, and each language written in its own language for the menu. */
const LABELS: Record<Locale, string> = {
  en: "EN",
  tr: "TR",
  de: "DE",
  es: "ES",
  fr: "FR",
  ar: "AR",
};

const NAMES: Record<Locale, string> = {
  en: "English",
  tr: "Türkçe",
  de: "Deutsch",
  es: "Español",
  fr: "Français",
  ar: "العربية",
};

export function LocaleSwitcher() {
  const t = useTranslations("topbar");
  const router = useRouter();
  const pathname = usePathname();
  const params = useParams();
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const [isPending, startTransition] = useTransition();

  const current: Locale = isLocale(String(params.locale)) ? (params.locale as Locale) : routing.defaultLocale;

  function switchLocale(next: Locale) {
    if (detailsRef.current) detailsRef.current.open = false;
    if (next === current) return;
    startTransition(() => {
      router.replace(pathname, { locale: next });
    });
  }

  return (
    <details ref={detailsRef} className="group relative">
      <summary
        className="flex cursor-pointer list-none items-center gap-1 rounded-md px-2 py-1.5 text-sm hover:bg-secondary [&::-webkit-details-marker]:hidden"
        aria-label={`${t("language")}: ${NAMES[current]}`}
        title={`${t("language")}: ${NAMES[current]}`}
      >
        <Languages aria-hidden="true" className="size-4" />
        <span aria-hidden="true">{LABELS[current]}</span>
        <ChevronDown aria-hidden="true" className="size-3.5 text-muted-foreground" />
      </summary>

      <div className="absolute end-0 z-50 mt-2 w-44 rounded-md border bg-popover p-1 text-popover-foreground shadow-lg">
        {routing.locales.map((locale) => (
          <button
            key={locale}
            type="button"
            onClick={() => switchLocale(locale)}
            disabled={isPending}
            aria-current={locale === current ? "true" : undefined}
            lang={locale}
            dir="auto"
            className="flex w-full items-center justify-between gap-2 rounded-sm px-2 py-2 text-start text-sm hover:bg-secondary disabled:opacity-50"
          >
            <span>
              <span className="text-muted-foreground">{LABELS[locale]}</span> {NAMES[locale]}
            </span>
            {locale === current ? <Check aria-hidden="true" className="size-4 shrink-0 text-primary" /> : null}
          </button>
        ))}
      </div>
    </details>
  );
}
