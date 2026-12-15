import { ArrowRight, ArrowUpRight } from "lucide-react";
import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import { AppPreview } from "./app-preview";
import {
  FeatureGrid,
  FinalCta,
  HowItWorks,
  PlannedProviders,
  ProviderStrip,
  RoadmapSection,
  SecurityBand,
  StackSection,
  StatsBand,
} from "./sections";
import { Container } from "./primitives";
import { SiteFooter, SiteHeader } from "./site-chrome";

/**
 * Marketing page. Fully static: no client JavaScript beyond the theme and locale buttons in the
 * header, and every effect is CSS. Copy lives in `messages/{locale}.json` under `landing`.
 */

function HeroBackdrop() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
      <div className="absolute inset-0 bg-[linear-gradient(180deg,#d9edff_0%,#f2f9ff_48%,var(--background)_100%)] dark:bg-[linear-gradient(180deg,#04101f_0%,#071527_46%,var(--background)_100%)]" />

      <div className="absolute inset-x-0 top-0 h-[600px] sm:h-[720px]">
        <Image
          src="/landing/cumulus-day.jpg"
          alt=""
          fill
          priority
          sizes="100vw"
          className="object-cover object-top opacity-75 dark:hidden"
        />
        <Image
          src="/landing/cumulus-night.jpg"
          alt=""
          fill
          priority
          sizes="100vw"
          className="hidden object-cover object-top opacity-45 dark:block"
        />
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(246,251,255,0)_0%,rgba(246,251,255,0.3)_55%,var(--background)_100%)] dark:bg-[linear-gradient(180deg,rgba(7,21,39,0)_0%,rgba(7,21,39,0.45)_55%,var(--background)_100%)]" />
      </div>

      <div className="bg-grid-soft absolute inset-x-0 top-0 h-[760px] opacity-60 dark:opacity-25" />

      <div className="landing-float absolute -left-28 top-36 size-[24rem] rounded-full bg-teal-300/30 blur-[110px] dark:bg-teal-500/15" />
      <div className="landing-float absolute -right-24 top-16 size-[22rem] rounded-full bg-indigo-300/30 blur-[110px] [animation-delay:-4s] dark:bg-indigo-500/20" />
      <div className="absolute left-1/2 top-0 h-72 w-[38rem] -translate-x-1/2 rounded-full bg-white/60 blur-[110px] dark:bg-sky-400/10" />

      <div className="bg-grain absolute inset-0 opacity-40 dark:opacity-25" />
    </div>
  );
}

export async function LandingPage() {
  const t = await getTranslations("landing");

  return (
    <div className="relative isolate flex min-h-dvh flex-col overflow-x-clip">
      <SiteHeader />

      <main id="main" className="flex-1">
        <section className="relative pb-6 pt-16 sm:pt-24">
          <HeroBackdrop />

          <Container className="relative">
            <div className="mx-auto max-w-4xl text-center">
              <span className="inline-flex items-center gap-2 rounded-full border border-sky-500/20 bg-white/70 px-3 py-1 text-xs font-medium text-sky-700 shadow-sm backdrop-blur dark:border-sky-400/25 dark:bg-white/5 dark:text-sky-300">
                <span className="relative flex size-2">
                  <span className="absolute inline-flex size-full animate-ping rounded-full bg-sky-400 opacity-70 motion-reduce:animate-none" />
                  <span className="relative inline-flex size-2 rounded-full bg-sky-500" />
                </span>
                {t("hero.badge")}
              </span>

              <h1 className="mt-7 text-balance text-5xl font-semibold leading-[1.04] tracking-[-0.045em] sm:text-6xl lg:text-7xl">
                {t("hero.title")}
                <span className="mt-1 block bg-gradient-to-r from-sky-600 via-teal-500 to-indigo-500 bg-clip-text pb-2 text-transparent dark:from-sky-300 dark:via-teal-200 dark:to-indigo-300">
                  {t("hero.accent")}
                </span>
              </h1>

              <p className="mx-auto mt-6 max-w-2xl text-pretty text-lg leading-8 text-slate-600 dark:text-slate-300">
                {t("hero.subtitle")}
              </p>

              <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
                <Link
                  href="/signup"
                  className={cn(
                    buttonVariants({ size: "lg" }),
                    "w-full bg-gradient-to-r from-sky-600 via-sky-500 to-teal-500 text-white shadow-lg shadow-sky-500/25 transition hover:from-sky-500 hover:via-sky-400 hover:to-teal-400 hover:shadow-xl hover:shadow-sky-500/30 sm:w-auto",
                  )}
                >
                  {t("hero.ctaPrimary")}
                  <ArrowRight aria-hidden="true" />
                </Link>
                <a
                  href="#how"
                  className={cn(
                    buttonVariants({ variant: "outline", size: "lg" }),
                    "w-full border-sky-900/10 bg-white/70 backdrop-blur hover:bg-white sm:w-auto dark:border-white/15 dark:bg-white/5 dark:hover:bg-white/10",
                  )}
                >
                  {t("hero.ctaSecondary")}
                  <ArrowUpRight aria-hidden="true" />
                </a>
              </div>

              <p className="mt-7 text-[11px] uppercase tracking-[0.18em] text-slate-500 dark:text-slate-400">
                {t("hero.note")}
              </p>
            </div>

            <AppPreview />
          </Container>
        </section>

        <ProviderStrip />
        <PlannedProviders />
        <StatsBand />
        <FeatureGrid />
        <HowItWorks />
        <SecurityBand />
        <StackSection />
        <RoadmapSection />
        <FinalCta />
      </main>

      <SiteFooter />
    </div>
  );
}
