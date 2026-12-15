import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { CumuloLogo } from "@/components/brand/logo";
import { LocaleSwitcher } from "@/components/layout/locale-switcher";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { Link } from "@/i18n/navigation";

/** Centred, quiet layout for sign in and sign up. */
export default async function AuthLayout({ children }: { children: ReactNode }) {
  const t = await getTranslations("common");

  return (
    <div className="flex min-h-dvh flex-col bg-secondary/40">
      <header className="mx-auto flex w-full max-w-md items-center justify-between px-4 py-5">
        <Link href="/" aria-label={t("appName")}>
          <CumuloLogo />
        </Link>
        <div className="flex items-center gap-1">
          <LocaleSwitcher />
          <ThemeToggle />
        </div>
      </header>

      <main id="main" className="flex flex-1 items-start justify-center px-4 pb-16 pt-4 sm:pt-10">
        <div className="w-full max-w-md rounded-xl border bg-card p-6 shadow-sm sm:p-8">{children}</div>
      </main>
    </div>
  );
}
