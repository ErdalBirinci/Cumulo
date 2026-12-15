import { getRequestConfig } from "next-intl/server";
import { isLocale, routing, type Locale } from "./routing";

/**
 * Loads the message catalogue for the active locale. Messages are static JSON, so they can be
 * bundled; a locale that is not in the routing table falls back to English.
 */
export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale: Locale = isLocale(requested) ? requested : routing.defaultLocale;

  return {
    locale,
    timeZone: "UTC",
    messages: (await import(`../../messages/${locale}.json`)).default,
  };
});
