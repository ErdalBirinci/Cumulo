import createMiddleware from "next-intl/middleware";
import { NextResponse, type NextRequest } from "next/server";
import { routing } from "@/i18n/routing";

/**
 * Locale routing plus a cheap auth gate. Next.js 16 calls this file "proxy".
 *
 * The gate only checks that a session cookie is present. It does not validate it: Better Auth
 * validates the session in the server layout. This keeps a needless database round trip out of
 * every request while still bouncing anonymous visitors away from the app shell.
 */

const intlMiddleware = createMiddleware(routing);

const PROTECTED_PREFIXES = [
  "/files",
  "/search",
  "/storage",
  "/duplicates",
  "/transfers",
  "/settings",
] as const;

// Better Auth defaults (lib/auth.ts sets no cookiePrefix). Secure cookies drop the `__Secure-` prefix
// in development, so both spellings are checked.
const SESSION_COOKIE_NAMES = [
  "better-auth.session_token",
  "__Secure-better-auth.session_token",
] as const;

function hasSessionCookie(request: NextRequest): boolean {
  return SESSION_COOKIE_NAMES.some((name) => request.cookies.has(name));
}

function splitLocale(pathname: string): { locale: string | null; rest: string } {
  const segments = pathname.split("/").filter(Boolean);
  const first = segments[0];
  if (first && (routing.locales as readonly string[]).includes(first)) {
    return { locale: first, rest: `/${segments.slice(1).join("/")}` };
  }
  return { locale: null, rest: pathname };
}

export default function proxy(request: NextRequest): NextResponse {
  const { locale, rest } = splitLocale(request.nextUrl.pathname);
  const needsAuth = PROTECTED_PREFIXES.some(
    (prefix) => rest === prefix || rest.startsWith(`${prefix}/`),
  );

  if (needsAuth && !hasSessionCookie(request)) {
    const url = request.nextUrl.clone();
    const prefix = locale ? `/${locale}` : `/${routing.defaultLocale}`;
    url.pathname = `${prefix}/login`;
    url.search = "";
    url.searchParams.set("next", request.nextUrl.pathname);
    return NextResponse.redirect(url);
  }

  return intlMiddleware(request);
}

export const config = {
  // Skip API routes, Next internals and static files.
  matcher: ["/((?!api|_next|_vercel|.*\\..*).*)"],
};
