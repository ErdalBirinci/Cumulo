import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { LandingPage } from "@/features/landing/landing-page";
import { isLocale, routing, type Locale } from "@/i18n/routing";

/** Open Graph locale codes for the social preview. */
const OG_LOCALE: Record<Locale, string> = {
  en: "en_US",
  tr: "tr_TR",
  de: "de_DE",
  es: "es_ES",
  fr: "fr_FR",
  ar: "ar_AR",
};

/** Social preview images exist for English and Turkish; other locales fall back to English. */
const OG_IMAGE_LOCALES: readonly Locale[] = ["en", "tr"];

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const active = isLocale(locale) ? locale : routing.defaultLocale;
  const t = await getTranslations({ locale: active, namespace: "landing.meta" });

  const title = t("title");
  const description = t("description");
  const imageLocale = OG_IMAGE_LOCALES.includes(active) ? active : routing.defaultLocale;
  const image = {
    url: `/landing/og-${imageLocale}.png`,
    width: 1200,
    height: 630,
    alt: t("imageAlt"),
  };

  return {
    // The root layout adds "· Cumulo" to every title; the landing title already carries the name.
    title: { absolute: title },
    description,
    alternates: {
      canonical: `/${active}`,
      languages: Object.fromEntries(routing.locales.map((item) => [item, `/${item}`])),
    },
    openGraph: {
      type: "website",
      siteName: "Cumulo",
      url: `/${active}`,
      locale: OG_LOCALE[active],
      alternateLocale: routing.locales
        .filter((item) => item !== active)
        .map((item) => OG_LOCALE[item]),
      title,
      description,
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [image],
    },
  };
}

export default async function LandingRoute({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);

  return <LandingPage />;
}
