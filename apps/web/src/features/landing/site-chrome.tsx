import { getTranslations } from "next-intl/server";
import { CumuloLogo } from "@/components/brand/logo";
import { InstallAppButton } from "@/components/layout/install-app-button";
import { LocaleSwitcher } from "@/components/layout/locale-switcher";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import { Container } from "./primitives";

const sectionLinks = [
  { href: "#features", key: "features" },
  { href: "#how", key: "how" },
  { href: "#stack", key: "stack" },
  { href: "#roadmap", key: "roadmap" },
] as const;

const footerColumns = {
  product: [
    { href: "#features", key: "features" },
    { href: "#how", key: "how" },
    { href: "#security", key: "security" },
  ],
  project: [
    { href: "#stack", key: "stack" },
    { href: "#roadmap", key: "roadmap" },
  ],
} as const;

const footerHeading = "text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground";
const linkClass = "transition-colors hover:text-foreground";

export async function SiteHeader() {
  const t = await getTranslations("landing");
  const tCommon = await getTranslations("common");
  const tNav = await getTranslations("nav");

  return (
    <header className="sticky top-0 z-40 border-b border-sky-900/5 bg-white/70 backdrop-blur-xl dark:border-white/10 dark:bg-[#071527]/70">
      <Container className="flex h-16 items-center justify-between gap-2 px-4 sm:gap-4 sm:px-8">
        <Link href="/" className="flex items-center gap-2" aria-label={tCommon("appName")}>
          {/* The wordmark is hidden on small screens so both auth links fit in the header. */}
          <CumuloLogo wordmarkClassName="hidden sm:inline" />
        </Link>

        <nav
          aria-label={tNav("mainNav")}
          className="hidden items-center gap-7 text-sm text-muted-foreground md:flex"
        >
          {sectionLinks.map((link) => (
            <a key={link.href} href={link.href} className={linkClass}>
              {t(`nav.${link.key}`)}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-0.5 sm:gap-1">
          <LocaleSwitcher />
          {/* Below 360px the theme toggle gives way so both auth links stay in the header. */}
          <span className="hidden min-[360px]:inline-flex">
            <ThemeToggle />
          </span>
          <InstallAppButton />
          <Link
            href="/login"
            className={cn(
              buttonVariants({ variant: "ghost", size: "sm" }),
              "px-2 text-xs sm:px-3 sm:text-sm",
            )}
          >
            {tCommon("signIn")}
          </Link>
          <Link
            href="/signup"
            className={cn(buttonVariants({ size: "sm" }), "px-2 text-xs sm:px-3 sm:text-sm")}
          >
            {tCommon("signUp")}
          </Link>
        </div>
      </Container>
    </header>
  );
}

export async function SiteFooter() {
  const t = await getTranslations("landing.footer");
  const tCommon = await getTranslations("common");
  const year = new Date().getFullYear();

  return (
    <footer className="border-t border-border/70 bg-background/70">
      <Container className="grid gap-10 py-14 sm:grid-cols-[1.6fr_1fr_1fr]">
        <div>
          <CumuloLogo />
          <p className="mt-4 max-w-sm text-sm leading-6 text-muted-foreground">{t("tagline")}</p>
          <p className="mt-3 text-xs uppercase tracking-[0.16em] text-muted-foreground/80">
            {t("note")}
          </p>
        </div>

        <div>
          <p className={footerHeading}>{t("product")}</p>
          <ul className="mt-4 flex flex-col gap-2.5 text-sm text-muted-foreground">
            {footerColumns.product.map((link) => (
              <li key={link.href}>
                <a href={link.href} className={linkClass}>
                  {t(link.key)}
                </a>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <p className={footerHeading}>{t("project")}</p>
          <ul className="mt-4 flex flex-col gap-2.5 text-sm text-muted-foreground">
            {footerColumns.project.map((link) => (
              <li key={link.href}>
                <a href={link.href} className={linkClass}>
                  {t(link.key)}
                </a>
              </li>
            ))}
            <li>
              <Link href="/privacy" className={linkClass}>
                {t("privacy")}
              </Link>
            </li>
            <li>
              <a
                href="https://github.com/ErdalBirinci/Cumulo/blob/main/LICENSE"
                target="_blank"
                rel="noreferrer"
                className={linkClass}
              >
                {t("license")}
              </a>
            </li>
            <li>
              <Link href="/login" className={linkClass}>
                {t("signIn")}
              </Link>
            </li>
          </ul>
        </div>
      </Container>

      <div className="border-t border-border/70">
        <Container className="flex flex-col gap-2 py-6 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>
            © {year} {tCommon("appName")} · {tCommon("tagline")}
          </p>
          <p>{t("note")}</p>
        </Container>
      </div>
    </footer>
  );
}
