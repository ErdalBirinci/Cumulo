import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { CumuloLogo } from "@/components/brand/logo";
import { Link } from "@/i18n/navigation";
import { AppNav } from "./app-nav";

/**
 * Desktop sidebar: brand, navigation, the list of connected clouds and a connect shortcut.
 * Below `lg` the same links live in the mobile menu in the top bar.
 */
export function Sidebar() {
  const t = useTranslations("nav");

  return (
    <aside className="hidden w-64 shrink-0 border-r border-sidebar-border bg-sidebar text-sidebar-foreground lg:flex lg:flex-col">
      <div className="px-4 py-4">
        <Link href="/files" aria-label={t("allFiles")}>
          <CumuloLogo />
        </Link>
      </div>

      <nav aria-label={t("mainNav")} className="flex-1 overflow-y-auto px-2 pb-4">
        <AppNav layout="sidebar" />

        <div className="mt-6 px-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {t("clouds")}
        </div>
        <p className="px-3 py-2 text-sm text-muted-foreground">{t("noAccounts")}</p>
        <Link
          href="/settings/accounts"
          className="mx-1 flex items-center gap-2 rounded-md border border-dashed border-sidebar-border px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
        >
          <Plus aria-hidden="true" className="size-4" />
          {t("accounts")}
        </Link>
      </nav>

      <div className="border-t border-sidebar-border px-4 py-3 text-xs text-muted-foreground">
        Cumulo · Phase 1
      </div>
    </aside>
  );
}
