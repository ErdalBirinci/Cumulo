import { defineRouting } from "next-intl/routing";

/**
 * Supported locales. Every route lives under /{locale}. English is the source language, the
 * default and the fallback; every locale ships a complete message catalogue in the same release.
 */
export const locales = ["en", "tr", "de", "es", "fr", "ar"] as const;

export const routing = defineRouting({
  locales,
  defaultLocale: "en",
  localePrefix: "always",
});

export type Locale = (typeof locales)[number];

export function isLocale(value: string | undefined): value is Locale {
  return value !== undefined && (locales as readonly string[]).includes(value);
}

/** Text direction for a locale. Arabic is right-to-left; every other locale is left-to-right. */
export function localeDirection(locale: Locale): "ltr" | "rtl" {
  return locale === "ar" ? "rtl" : "ltr";
}
