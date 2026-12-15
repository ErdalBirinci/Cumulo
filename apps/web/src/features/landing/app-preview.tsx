import {
  Clock3,
  FileSpreadsheet,
  FileText,
  Folder,
  HardDrive,
  PenTool,
  RefreshCw,
  Search,
  ShieldCheck,
  Star,
  type LucideIcon,
} from "lucide-react";
import { getTranslations } from "next-intl/server";
import { cn } from "@/lib/utils";
import {
  ProviderMark,
  PROVIDER_DOT,
  PROVIDER_SHORT,
  type ProviderId,
} from "./provider-marks";

/**
 * A drawn product window, not a screenshot: it stays sharp on every screen, follows the theme,
 * and never drifts away from the real UI.
 */

type SampleFile = {
  name: string;
  icon: LucideIcon;
  provider: ProviderId;
  size: string;
  modified: string;
  highlight?: boolean;
};

const files: SampleFile[] = [
  { name: "Product design", icon: Folder, provider: "drive", size: "—", modified: "Today" },
  { name: "Q4 plan.pdf", icon: FileText, provider: "dropbox", size: "2.4 MB", modified: "12 Dec", highlight: true },
  { name: "Team photos", icon: Folder, provider: "onedrive", size: "—", modified: "11 Dec" },
  { name: "Brand guidelines.fig", icon: PenTool, provider: "drive", size: "18 MB", modified: "10 Dec" },
  { name: "Invoices 2026.xlsx", icon: FileSpreadsheet, provider: "dropbox", size: "640 KB", modified: "09 Dec" },
];

const accounts: Array<{ id: ProviderId; count: string }> = [
  { id: "drive", count: "2,140" },
  { id: "dropbox", count: "836" },
  { id: "onedrive", count: "1,208" },
];

const filters: ProviderId[] = ["drive", "dropbox", "onedrive"];

export async function AppPreview() {
  const t = await getTranslations("landing.preview");

  const nav = [
    { label: t("navAll"), icon: Folder, active: true },
    { label: t("navRecent"), icon: Clock3, active: false },
    { label: t("navFavorites"), icon: Star, active: false },
    { label: t("navStorage"), icon: HardDrive, active: false },
  ];

  return (
    <div className="relative mt-16 w-full">
      <div
        aria-hidden="true"
        className="absolute -inset-x-6 -top-6 bottom-4 -z-10 rounded-[2.5rem] bg-gradient-to-tr from-sky-400/25 via-teal-300/20 to-indigo-400/25 blur-2xl dark:from-sky-500/20 dark:via-teal-400/10 dark:to-indigo-500/20"
      />

      <div className="overflow-hidden rounded-2xl border border-white/70 bg-white/80 shadow-[0_40px_120px_-50px_rgba(2,132,199,0.65)] backdrop-blur-xl dark:border-white/10 dark:bg-[#0a1424]/85 dark:shadow-[0_40px_120px_-50px_rgba(2,132,199,0.5)]">
        <div className="flex items-center gap-3 border-b border-slate-900/5 px-4 py-3 dark:border-white/10">
          <div className="flex gap-1.5" aria-hidden="true">
            <span className="size-2.5 rounded-full bg-rose-400/80" />
            <span className="size-2.5 rounded-full bg-amber-400/80" />
            <span className="size-2.5 rounded-full bg-emerald-400/80" />
          </div>
          <div className="mx-auto flex min-w-0 flex-1 items-center justify-center gap-2 rounded-md bg-slate-900/[0.04] px-3 py-1 text-[11px] text-slate-500 dark:bg-white/5 dark:text-slate-400">
            <ShieldCheck className="size-3 shrink-0" aria-hidden="true" />
            <span className="truncate">{t("address")}</span>
          </div>
          <span className="hidden items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-1 text-[10px] font-medium text-emerald-700 sm:inline-flex dark:text-emerald-300">
            <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
            {t("synced")}
          </span>
        </div>

        <div className="grid lg:grid-cols-[224px_minmax(0,1fr)]">
          <aside className="hidden flex-col gap-6 border-r border-slate-900/5 bg-slate-50/60 p-4 lg:flex dark:border-white/10 dark:bg-white/[0.02]">
            <nav aria-label={t("navAll")} className="flex flex-col gap-1">
              {nav.map((item) => {
                const Icon = item.icon;
                return (
                  <span
                    key={item.label}
                    className={cn(
                      "flex items-center gap-2.5 rounded-md px-2 py-1.5 text-xs",
                      item.active
                        ? "bg-white font-medium text-slate-900 shadow-sm dark:bg-white/10 dark:text-white"
                        : "text-slate-500 dark:text-slate-400",
                    )}
                  >
                    <Icon className="size-3.5" aria-hidden="true" />
                    {item.label}
                  </span>
                );
              })}
            </nav>
            <div>
              <p className="px-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400">
                {t("clouds")}
              </p>
              <ul className="mt-2 flex flex-col gap-1">
                {accounts.map((account) => (
                  <li key={account.id} className="flex items-center gap-2.5 rounded-md px-2 py-1.5 text-xs">
                    <ProviderMark id={account.id} className="size-4" />
                    <span className="flex-1 truncate text-slate-700 dark:text-slate-200">
                      {PROVIDER_SHORT[account.id]}
                    </span>
                    <span className="text-[10px] tabular-nums text-slate-400">{account.count}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-auto rounded-lg border border-sky-500/15 bg-sky-500/[0.06] p-3 dark:border-sky-400/20 dark:bg-sky-400/10">
              <div className="flex items-center gap-1.5 text-[10px] font-medium text-slate-600 dark:text-slate-300">
                <RefreshCw className="size-3 text-sky-500" aria-hidden="true" />
                {t("deltaTitle")}
                <span className="ml-auto text-[8px] uppercase tracking-wide text-emerald-600 dark:text-emerald-300">
                  {t("live")}
                </span>
              </div>
              <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">{t("deltaBody")}</p>
              <div className="mt-2 h-1 overflow-hidden rounded-full bg-slate-900/10 dark:bg-white/10">
                <div className="h-full w-[62%] rounded-full bg-gradient-to-r from-sky-400 to-teal-400" />
              </div>
              <p className="mt-1 text-[9px] text-slate-400">{t("deltaMeta")}</p>
            </div>
          </aside>

          <div className="p-4 sm:p-6">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">{t("title")}</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">{t("subtitle")}</p>
              </div>
              <div className="flex items-center gap-1 rounded-lg border border-slate-900/5 bg-white/70 p-0.5 text-[11px] dark:border-white/10 dark:bg-white/5">
                <span className="rounded-md bg-slate-900 px-2 py-1 font-medium text-white dark:bg-white dark:text-slate-900">
                  {t("filterAll")}
                </span>
                {filters.map((id) => (
                  <span
                    key={id}
                    className={cn(
                      "px-2 py-1 text-slate-500 dark:text-slate-400",
                      id === "onedrive" && "hidden sm:inline",
                    )}
                  >
                    {PROVIDER_SHORT[id]}
                  </span>
                ))}
              </div>
            </div>

            <div className="mt-4 flex items-center gap-2 rounded-lg border border-slate-900/5 bg-white/80 px-3 py-2 text-xs text-slate-400 dark:border-white/10 dark:bg-white/5">
              <Search className="size-3.5" aria-hidden="true" />
              {t("search")}
              <kbd className="ml-auto rounded border border-slate-900/10 px-1.5 py-0.5 text-[10px] text-slate-400 dark:border-white/10">
                ⌘K
              </kbd>
            </div>

            <div className="mt-4 overflow-hidden rounded-xl border border-slate-900/5 dark:border-white/10">
              <div className="grid grid-cols-[minmax(0,1.7fr)_minmax(0,0.9fr)_80px] gap-2 bg-slate-50/80 px-3 py-2 text-[10px] font-medium uppercase tracking-[0.12em] text-slate-400 sm:grid-cols-[minmax(0,1.8fr)_minmax(0,0.9fr)_72px_84px] dark:bg-white/[0.03]">
                <span>{t("colName")}</span>
                <span>{t("colCloud")}</span>
                <span className="hidden sm:block">{t("colSize")}</span>
                <span className="text-right">{t("colModified")}</span>
              </div>
              <ul>
                {files.map((file) => {
                  const Icon = file.icon;
                  return (
                    <li
                      key={file.name}
                      className={cn(
                        "grid grid-cols-[minmax(0,1.7fr)_minmax(0,0.9fr)_80px] items-center gap-2 border-t border-slate-900/[0.04] px-3 py-2.5 text-xs sm:grid-cols-[minmax(0,1.8fr)_minmax(0,0.9fr)_72px_84px] dark:border-white/[0.06]",
                        file.highlight && "bg-sky-500/[0.07] dark:bg-sky-400/10",
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <Icon className="size-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                        <span className="truncate font-medium text-slate-700 dark:text-slate-200">
                          {file.name}
                        </span>
                      </span>
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span
                          className={cn("size-1.5 shrink-0 rounded-full", PROVIDER_DOT[file.provider])}
                          aria-hidden="true"
                        />
                        <span className="truncate text-slate-500 dark:text-slate-400">
                          {PROVIDER_SHORT[file.provider]}
                        </span>
                      </span>
                      <span className="hidden text-slate-400 sm:block">{file.size}</span>
                      <span className="text-right text-slate-400">{file.modified}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
