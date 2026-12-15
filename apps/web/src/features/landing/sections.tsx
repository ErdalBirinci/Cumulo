import {
  ArrowRight,
  CheckCircle2,
  Circle,
  Code2,
  Database,
  FolderTree,
  KeyRound,
  Layers,
  Lock,
  Plug,
  RefreshCw,
  ScrollText,
  Search,
  ShieldCheck,
  Sparkles,
  Workflow,
  type LucideIcon,
} from "lucide-react";
import { getTranslations } from "next-intl/server";
import { PROVIDER_CATALOG } from "@/lib/provider-catalog";
import type { ReactNode } from "react";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import { CARD, CARD_LIFT, Eyebrow, Section, SectionHeading, Tag } from "./primitives";
import { ProviderMark, PROVIDER_NAME, PROVIDER_TINT, type ProviderId } from "./provider-marks";

/**
 * Landing sections below the hero. Each one is a server component: the page ships almost no
 * JavaScript, and every animation is CSS.
 */

/** The small drawn preview at the top of a feature card. */
function VisualFrame({ children }: { children: ReactNode }) {
  return (
    <div
      aria-hidden="true"
      className="relative mb-5 flex h-32 flex-col justify-center overflow-hidden rounded-xl border border-slate-900/5 bg-gradient-to-br from-slate-50 to-white p-4 dark:border-white/10 dark:from-white/[0.05] dark:to-transparent"
    >
      {children}
    </div>
  );
}

/** Sample rows for the feature visuals. They are drawings, not live data. */
const cloudRows: Array<{ id: ProviderId; count: string; width: string }> = [
  { id: "drive", count: "2,140", width: "w-24" },
  { id: "dropbox", count: "836", width: "w-16" },
  { id: "onedrive", count: "1,208", width: "w-20" },
];

const searchRows: Array<{ id: ProviderId; time: string }> = [
  { id: "dropbox", time: "0.08 s" },
  { id: "drive", time: "0.04 s" },
];

const progressRows = [
  { name: "Product", percent: "100%", done: true },
  { name: "Q4 plan", percent: "100%", done: true },
  { name: "Team photos", percent: "62%", done: false },
  { name: "Brand kit", percent: "18%", done: false },
];

const workerSteps = ["queued", "run", "cursor"];

const roadmapStatusStyle = {
  done: "border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300",
  next: "border-sky-500/20 bg-sky-500/10 text-sky-600 dark:text-sky-300",
  planned: "border-border bg-muted/60 text-muted-foreground",
} as const;

const roadmapStatusIcon = { done: CheckCircle2, next: ArrowRight, planned: Circle } as const;

export async function ProviderStrip() {
  const t = await getTranslations("landing.providers");
  const providers: Array<{ id: ProviderId; body: string }> = [
    { id: "drive", body: t("driveBody") },
    { id: "dropbox", body: t("dropboxBody") },
    { id: "onedrive", body: t("oneDriveBody") },
  ];

  return (
    <Section>
      <SectionHeading eyebrow={t("eyebrow")} title={t("title")} subtitle={t("subtitle")} />
      <div className="mt-12 grid gap-4 sm:grid-cols-3">
        {providers.map((provider) => (
          <div key={provider.id} className={cn(CARD, CARD_LIFT, "p-6")}>
            <div className="flex items-center justify-between">
              <span
                className={cn(
                  "flex size-11 items-center justify-center rounded-xl",
                  PROVIDER_TINT[provider.id],
                )}
              >
                <ProviderMark id={provider.id} className="size-6" />
              </span>
              <Tag>{t("readOnly")}</Tag>
            </div>
            <h3 className="mt-5 text-lg font-semibold">{PROVIDER_NAME[provider.id]}</h3>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">{provider.body}</p>
          </div>
        ))}
      </div>
    </Section>
  );
}

/**
 * Honest follow-up list, built from the provider catalog so the names live in one place:
 * services with a public API that Cumulo has not built yet (`planned`), and services that cannot
 * be added at all because their vendor offers no public file API (`unavailable`).
 */
export async function PlannedProviders() {
  const t = await getTranslations("landing.planned");
  const planned = PROVIDER_CATALOG.filter((provider) => provider.status === "planned");
  const blocked = PROVIDER_CATALOG.filter((provider) => provider.status === "unavailable");

  if (planned.length === 0 && blocked.length === 0) return null;

  return (
    <Section>
      <SectionHeading
        eyebrow={t("eyebrow")}
        title={t("title")}
        subtitle={t("subtitle", { count: planned.length })}
      />
      <div className="mx-auto mt-10 grid max-w-4xl gap-4 sm:grid-cols-2">
        <div className={cn(CARD, "p-5")}>
          <p className="text-sm font-semibold">{t("plannedTitle")}</p>
          <ul className="mt-3 flex flex-col gap-2 text-sm text-muted-foreground">
            {planned.map((provider) => (
              <li key={provider.key} className="flex items-center justify-between gap-3">
                <span className="font-medium text-foreground">{provider.name}</span>
                <span className="text-xs">
                  {provider.noteKey ? t(provider.noteKey) : t("viaApi")}
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div className={cn(CARD, "p-5")}>
          <p className="text-sm font-semibold">{t("blockedTitle")}</p>
          <ul className="mt-3 flex flex-col gap-2 text-sm text-muted-foreground">
            {blocked.map((provider) => (
              <li key={provider.key} className="flex items-center justify-between gap-3">
                <span className="font-medium text-foreground">{provider.name}</span>
                <span className="text-xs">{t("noApi")}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Section>
  );
}

export async function FeatureGrid() {
  const t = await getTranslations("landing.features");

  const features: Array<{ icon: LucideIcon; title: string; body: string; visual: ReactNode }> = [
    {
      icon: Layers,
      title: t("unifiedTitle"),
      body: t("unifiedBody"),
      visual: (
        <div className="space-y-2">
          {cloudRows.map((row) => (
            <div
              key={row.id}
              className="flex items-center gap-2 rounded-md border border-slate-900/5 bg-white/80 px-2 py-1.5 dark:border-white/10 dark:bg-white/5"
            >
              <ProviderMark id={row.id} className="size-3.5" />
              <span className={cn("h-1.5 rounded-full bg-slate-300/80 dark:bg-white/20", row.width)} />
              <span className="ml-auto text-[9px] text-slate-400">{row.count}</span>
            </div>
          ))}
        </div>
      ),
    },
    {
      icon: Search,
      title: t("searchTitle"),
      body: t("searchBody"),
      visual: (
        <div className="space-y-2">
          <div className="flex items-center gap-2 rounded-md border border-sky-500/20 bg-white/90 px-2.5 py-1.5 text-[10px] text-slate-400 shadow-sm dark:bg-white/5">
            <Search className="size-3 text-sky-500" aria-hidden="true" />
            qu
            <span className="ml-0.5 h-3 w-px animate-pulse bg-sky-500" />
          </div>
          {searchRows.map((row) => (
            <div
              key={row.id}
              className="flex items-center gap-2 px-1 text-[10px] text-slate-500 dark:text-slate-400"
            >
              <ProviderMark id={row.id} className="size-3.5" />
              <span className="h-1.5 w-20 rounded-full bg-slate-200 dark:bg-white/15" />
              <span className="ml-auto text-[9px]">{row.time}</span>
            </div>
          ))}
        </div>
      ),
    },
    {
      icon: RefreshCw,
      title: t("deltaTitle"),
      body: t("deltaBody"),
      visual: (
        <div className="flex flex-col gap-3">
          <div className="relative flex items-center">
            <span className="h-px flex-1 bg-gradient-to-r from-sky-400/0 via-sky-400 to-teal-400" />
            <span className="mx-1 flex size-6 items-center justify-center rounded-full border border-sky-400/30 bg-sky-400/10">
              <RefreshCw className="size-3 text-sky-500" aria-hidden="true" />
            </span>
            <span className="h-px flex-1 bg-gradient-to-r from-teal-400 to-teal-400/0" />
          </div>
          <div className="flex justify-between text-[9px] uppercase tracking-wider text-slate-400">
            <span>full</span>
            <span className="text-sky-500">delta</span>
            <span>delta</span>
          </div>
          <span className="mx-auto rounded-full bg-emerald-500/10 px-2 py-0.5 text-[9px] font-medium text-emerald-600 dark:text-emerald-300">
            cursor · saved
          </span>
        </div>
      ),
    },
    {
      icon: Workflow,
      title: t("workerTitle"),
      body: t("workerBody"),
      visual: (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-[9px] uppercase tracking-wider text-slate-400">
            <span>sync</span>
            <span className="tabular-nums">2,418 / 5,000</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-slate-900/5 dark:bg-white/10">
            <div className="h-full w-[48%] rounded-full bg-gradient-to-r from-sky-400 via-teal-400 to-emerald-400" />
          </div>
          <div className="flex gap-1.5">
            {workerSteps.map((step, index) => (
              <span
                key={step}
                className={cn(
                  "flex-1 rounded-full border px-1.5 py-0.5 text-center text-[8px] uppercase tracking-wider",
                  index < 2
                    ? "border-sky-400/30 bg-sky-400/10 text-sky-600 dark:text-sky-300"
                    : "border-slate-900/10 text-slate-400 dark:border-white/10",
                )}
              >
                {step}
              </span>
            ))}
          </div>
        </div>
      ),
    },
    {
      icon: Lock,
      title: t("tokensTitle"),
      body: t("tokensBody"),
      visual: (
        <div className="flex flex-col items-center gap-2">
          <span className="relative flex size-12 items-center justify-center rounded-full border border-sky-400/30 bg-sky-400/10">
            <span className="absolute inset-0 animate-ping rounded-full border border-sky-400/20 [animation-duration:3s]" />
            <Lock className="size-5 text-sky-500" aria-hidden="true" />
          </span>
          <div className="flex gap-1.5">
            {["AES-256-GCM", "AAD"].map((label) => (
              <span
                key={label}
                className="rounded-full border border-slate-900/10 px-2 py-0.5 text-[8px] uppercase tracking-wider text-slate-500 dark:border-white/10 dark:text-slate-400"
              >
                {label}
              </span>
            ))}
          </div>
        </div>
      ),
    },
    {
      icon: FolderTree,
      title: t("progressTitle"),
      body: t("progressBody"),
      visual: (
        <div className="space-y-2">
          {progressRows.map((row) => (
            <div key={row.name} className="flex items-center gap-2">
              <span
                className={cn(
                  "size-1.5 rounded-full",
                  row.done ? "bg-emerald-500" : "animate-pulse bg-sky-500",
                )}
              />
              <span className="h-1.5 flex-1 rounded-full bg-slate-200 dark:bg-white/15" />
              <span className="w-6 text-right text-[8px] tabular-nums text-slate-400">
                {row.percent}
              </span>
            </div>
          ))}
        </div>
      ),
    },
  ];

  return (
    <Section id="features">
      <SectionHeading eyebrow={t("eyebrow")} title={t("title")} subtitle={t("subtitle")} />
      <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {features.map((feature) => {
          const Icon = feature.icon;
          return (
            <article
              key={feature.title}
              className={cn(
                CARD,
                CARD_LIFT,
                "p-5 hover:border-sky-300/60 dark:hover:border-sky-400/30",
              )}
            >
              <VisualFrame>{feature.visual}</VisualFrame>
              <div className="flex items-center gap-2">
                <Icon className="size-4 text-primary" aria-hidden="true" />
                <h3 className="text-base font-semibold">{feature.title}</h3>
              </div>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">{feature.body}</p>
            </article>
          );
        })}
      </div>
    </Section>
  );
}

export async function HowItWorks() {
  const t = await getTranslations("landing.how");
  const steps = [
    { title: t("step1Title"), body: t("step1Body"), tag: t("step1Tag"), icon: Plug },
    { title: t("step2Title"), body: t("step2Body"), tag: t("step2Tag"), icon: FolderTree },
    { title: t("step3Title"), body: t("step3Body"), tag: t("step3Tag"), icon: Sparkles },
  ];

  return (
    <Section id="how">
      <SectionHeading eyebrow={t("eyebrow")} title={t("title")} subtitle={t("subtitle")} />
      <div className="relative mt-14">
        <div
          aria-hidden="true"
          className="absolute inset-x-16 top-11 hidden h-px bg-gradient-to-r from-transparent via-primary/30 to-transparent lg:block"
        />
        <ol className="grid gap-4 lg:grid-cols-3">
          {steps.map((step, index) => {
            const Icon = step.icon;
            return (
              <li key={step.title} className={cn(CARD, "relative p-6")}>
                <div className="flex items-center justify-between">
                  <span className="flex size-11 items-center justify-center rounded-full bg-gradient-to-br from-sky-500 to-teal-500 text-base font-semibold text-white shadow-lg shadow-sky-500/25">
                    {index + 1}
                  </span>
                  <Icon className="size-5 text-primary/70" aria-hidden="true" />
                </div>
                <h3 className="mt-5 text-lg font-semibold">{step.title}</h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">{step.body}</p>
                <Tag className="mt-5">{step.tag}</Tag>
              </li>
            );
          })}
        </ol>
      </div>
    </Section>
  );
}

export async function StatsBand() {
  const t = await getTranslations("landing.stats");
  const stats = [
    { value: t("providersValue"), label: t("providersLabel") },
    { value: t("contentsValue"), label: t("contentsLabel") },
    { value: t("cryptoValue"), label: t("cryptoLabel") },
    { value: t("langsValue"), label: t("langsLabel") },
  ];

  return (
    <Section className="py-8">
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-border/70 bg-border/70 sm:grid-cols-4">
        {stats.map((stat) => (
          <div key={stat.label} className="bg-background/80 p-6 text-center backdrop-blur">
            <dd className="bg-gradient-to-br from-sky-600 to-teal-500 bg-clip-text text-3xl font-semibold tracking-tight text-transparent dark:from-sky-300 dark:to-teal-200">
              {stat.value}
            </dd>
            <dt className="mt-1 text-xs leading-5 text-muted-foreground">{stat.label}</dt>
          </div>
        ))}
      </dl>
    </Section>
  );
}

export async function SecurityBand() {
  const t = await getTranslations("landing.security");
  const bullets = [
    { icon: ShieldCheck, title: t("b1Title"), body: t("b1Body") },
    { icon: KeyRound, title: t("b2Title"), body: t("b2Body") },
    { icon: Plug, title: t("b3Title"), body: t("b3Body") },
    { icon: ScrollText, title: t("b4Title"), body: t("b4Body") },
  ];

  return (
    <Section id="security">
      <div className="relative overflow-hidden rounded-[2rem] bg-[#081726] px-6 py-14 text-sky-50 shadow-2xl sm:px-12 lg:px-16">
        <div
          aria-hidden="true"
          className="absolute -right-24 -top-24 size-[28rem] rounded-full bg-[radial-gradient(circle,_rgba(56,189,248,0.28),_transparent_65%)]"
        />
        <div
          aria-hidden="true"
          className="absolute -bottom-32 -left-16 size-[24rem] rounded-full bg-[radial-gradient(circle,_rgba(45,212,191,0.18),_transparent_65%)]"
        />
        <div aria-hidden="true" className="bg-grain absolute inset-0 opacity-20" />

        <div className="relative grid gap-12 lg:grid-cols-[1.05fr_1fr] lg:items-center">
          <div>
            <Eyebrow className="text-sky-300">{t("eyebrow")}</Eyebrow>
            <h2 className="mt-3 text-balance text-3xl font-semibold tracking-[-0.03em] text-white sm:text-4xl">
              {t("title")}
            </h2>
            <p className="mt-4 max-w-lg text-pretty text-base leading-7 text-sky-100/80">{t("body")}</p>
            <Link
              href="/privacy"
              className={cn(
                buttonVariants({ variant: "outline", size: "lg" }),
                "mt-8 border-white/25 bg-white/5 text-white hover:bg-white/10 hover:text-white",
              )}
            >
              {t("link")}
              <ArrowRight aria-hidden="true" />
            </Link>
          </div>

          <ul className="grid gap-5 sm:grid-cols-2">
            {bullets.map((bullet) => {
              const Icon = bullet.icon;
              return (
                <li key={bullet.title} className="rounded-xl border border-white/10 bg-white/[0.04] p-4">
                  <Icon className="size-4 text-sky-300" aria-hidden="true" />
                  <h3 className="mt-3 text-sm font-semibold text-white">{bullet.title}</h3>
                  <p className="mt-1.5 text-xs leading-5 text-sky-100/70">{bullet.body}</p>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </Section>
  );
}

export async function StackSection() {
  const t = await getTranslations("landing.stack");
  const items = [
    { icon: Code2, title: t("webTitle"), body: t("webBody") },
    { icon: Database, title: t("dbTitle"), body: t("dbBody") },
    { icon: Workflow, title: t("queueTitle"), body: t("queueBody") },
    { icon: Plug, title: t("providerTitle"), body: t("providerBody") },
  ];

  return (
    <Section id="stack">
      <SectionHeading eyebrow={t("eyebrow")} title={t("title")} subtitle={t("subtitle")} />
      <div className="mt-12 grid gap-4 sm:grid-cols-2">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.title} className={cn(CARD, "flex gap-4 p-5")}>
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Icon className="size-5" aria-hidden="true" />
              </span>
              <div>
                <h3 className="text-base font-semibold">{item.title}</h3>
                <p className="mt-1.5 text-sm leading-6 text-muted-foreground">{item.body}</p>
              </div>
            </div>
          );
        })}
      </div>
    </Section>
  );
}

export async function RoadmapSection() {
  const t = await getTranslations("landing.roadmap");
  const phases = [
    { title: t("p1Title"), body: t("p1Body"), status: "done" as const },
    { title: t("p2Title"), body: t("p2Body"), status: "done" as const },
    { title: t("p3Title"), body: t("p3Body"), status: "done" as const },
    { title: t("p4Title"), body: t("p4Body"), status: "next" as const },
    { title: t("p5Title"), body: t("p5Body"), status: "planned" as const },
    { title: t("p6Title"), body: t("p6Body"), status: "planned" as const },
  ];
  const statusLabel = { done: t("done"), next: t("next"), planned: t("planned") };

  return (
    <Section id="roadmap">
      <SectionHeading eyebrow={t("eyebrow")} title={t("title")} subtitle={t("subtitle")} />
      <ol className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {phases.map((phase, index) => {
          const StatusIcon = roadmapStatusIcon[phase.status];
          return (
            <li key={phase.title} className={cn(CARD, "p-5")}>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold tabular-nums text-muted-foreground">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider",
                    roadmapStatusStyle[phase.status],
                  )}
                >
                  <StatusIcon className="size-3" aria-hidden="true" />
                  {statusLabel[phase.status]}
                </span>
              </div>
              <h3 className="mt-3 text-base font-semibold">{phase.title}</h3>
              <p className="mt-1.5 text-sm leading-6 text-muted-foreground">{phase.body}</p>
            </li>
          );
        })}
      </ol>
    </Section>
  );
}

export async function FinalCta() {
  const t = await getTranslations("landing.cta");

  return (
    <Section className="pb-24 pt-6">
      <div className="relative overflow-hidden rounded-[2rem] bg-[linear-gradient(120deg,#0369a1_0%,#0e7490_38%,#0ea5e9_70%,#6366f1_100%)] px-6 py-16 text-center text-white shadow-[0_40px_120px_-40px_rgba(2,132,199,0.65)] sm:px-12">
        <div aria-hidden="true" className="absolute -left-28 -top-28 size-80 rounded-full border border-white/15" />
        <div aria-hidden="true" className="absolute -left-16 -top-16 size-56 rounded-full border border-white/15" />
        <div aria-hidden="true" className="absolute -bottom-32 -right-20 size-96 rounded-full border border-white/15" />
        <div aria-hidden="true" className="bg-grain absolute inset-0 opacity-20" />

        <div className="relative mx-auto max-w-2xl">
          <Eyebrow className="text-sky-100/90">{t("eyebrow")}</Eyebrow>
          <h2 className="mt-3 text-balance text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">
            {t("title")}
          </h2>
          <p className="mt-4 text-pretty text-base leading-7 text-sky-50/85">{t("body")}</p>
          <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link
              href="/signup"
              className={cn(
                buttonVariants({ size: "lg" }),
                "bg-white text-sky-900 shadow-xl shadow-sky-950/20 hover:bg-sky-50",
              )}
            >
              {t("primary")}
              <ArrowRight aria-hidden="true" />
            </Link>
            <Link
              href="/login"
              className={cn(
                buttonVariants({ variant: "outline", size: "lg" }),
                "border-white/30 bg-white/10 text-white backdrop-blur hover:bg-white/20 hover:text-white",
              )}
            >
              {t("secondary")}
            </Link>
          </div>
        </div>
      </div>
    </Section>
  );
}
