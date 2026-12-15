import { Grid2X2, List, Menu, Search, Upload } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InstallAppButton } from "./install-app-button";
import { LocaleSwitcher } from "./locale-switcher";
import { ThemeToggle } from "./theme-toggle";
import { UserMenu } from "./user-menu";
import { AppNav } from "./app-nav";

/**
 * Top bar: global search, upload, view toggle, theme, language and account menu.
 * Upload and the view toggle are disabled until file operations exist (Phase 4).
 */
export async function TopBar({ user }: { user: { name: string | null; email: string } }) {
  const t = await getTranslations("topbar");
  const tNav = await getTranslations("nav");
  const locale = await getLocale();

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b border-border bg-background/95 px-3 backdrop-blur supports-[backdrop-filter]:bg-background/80">
      <details className="group relative lg:hidden">
        <summary
          className="flex cursor-pointer list-none items-center rounded-md p-2 hover:bg-secondary [&::-webkit-details-marker]:hidden"
          aria-label={tNav("menu")}
        >
          <Menu aria-hidden="true" className="size-5" />
        </summary>
        <div className="absolute left-0 z-50 mt-2 w-64 rounded-md border bg-popover p-1 shadow-lg">
          <AppNav layout="menu" />
        </div>
      </details>

      <form action={`/${locale}/search`} method="get" role="search" className="min-w-0 flex-1">
        <div className="relative max-w-xl">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <label htmlFor="global-search" className="sr-only">
            {t("searchPlaceholder")}
          </label>
          <Input
            id="global-search"
            name="q"
            type="search"
            placeholder={t("searchPlaceholder")}
            className="pl-9"
            autoComplete="off"
          />
        </div>
      </form>

      <Button variant="outline" size="sm" disabled title={t("uploadDisabledHint")} className="hidden sm:inline-flex">
        <Upload aria-hidden="true" />
        {t("upload")}
      </Button>

      <div
        className="hidden items-center rounded-md border border-border md:flex"
        role="group"
        aria-label={t("viewLabel")}
      >
        <Button variant="ghost" size="sm" disabled title={t("uploadDisabledHint")} aria-label={t("grid")}>
          <Grid2X2 aria-hidden="true" />
        </Button>
        <Button variant="ghost" size="sm" disabled title={t("uploadDisabledHint")} aria-label={t("list")}>
          <List aria-hidden="true" />
        </Button>
      </div>

      <div className="flex items-center gap-1">
        <InstallAppButton />
        <LocaleSwitcher />
        <ThemeToggle />
        <UserMenu name={user.name} email={user.email} />
      </div>
    </header>
  );
}
