import type { ReactNode } from "react";
import { setRequestLocale } from "next-intl/server";
import { DatabaseBanner } from "@/components/layout/database-banner";
import { Sidebar } from "@/components/layout/sidebar";
import { TopBar } from "@/components/layout/topbar";
import { redirect } from "@/i18n/navigation";
import { getSessionState } from "@/lib/session";

// The shell is per-user: never prerender it, and never cache it at the edge.
export const dynamic = "force-dynamic";

/**
 * App shell: sidebar, top bar, content. The session is validated here on the server, so a stale
 * cookie never reaches a data page. If the database is down the shell still renders with a banner.
 */
export default async function AppLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const state = await getSessionState();
  if (state.status === "anonymous") {
    redirect({ href: "/login", locale });
  }

  const user =
    state.status === "authenticated"
      ? { name: state.session.user.name ?? null, email: state.session.user.email }
      : { name: null, email: "" };

  return (
    <div className="flex min-h-dvh">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar user={user} />
        {state.status === "unavailable" ? <DatabaseBanner /> : null}
        <main id="main" className="flex-1">
          {children}
        </main>
      </div>
    </div>
  );
}
