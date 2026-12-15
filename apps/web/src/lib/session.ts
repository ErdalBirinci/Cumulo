import { headers } from "next/headers";
import { auth, type AuthSession } from "./auth";
import { logger } from "@cumulo/core";

/**
 * Reads the current session on the server.
 *
 * Returns null when there is no session AND when the database is unreachable. A dead database must
 * not turn every page into a stack trace, so the shell renders a clear banner instead. The two
 * cases stay distinguishable through `getSessionState`.
 */
export type SessionState =
  | { status: "authenticated"; session: AuthSession }
  | { status: "anonymous" }
  | { status: "unavailable" };

/**
 * Next.js signals `redirect()`, `notFound()` and "this route is dynamic" by throwing. Those errors
 * must never be swallowed by the database fallback below, or the app would render a fake outage.
 */
function isFrameworkControlFlowError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const digest = (error as { digest?: unknown }).digest;
  if (typeof digest !== "string") return false;
  return (
    digest.startsWith("NEXT_REDIRECT") ||
    digest.startsWith("NEXT_HTTP_ERROR_FALLBACK") ||
    digest.startsWith("DYNAMIC_SERVER_USAGE") ||
    digest === "BAILOUT_TO_CLIENT_SIDE_RENDERING"
  );
}

export async function getSessionState(): Promise<SessionState> {
  try {
    const session = await auth.api.getSession({ headers: await headers() });
    return session ? { status: "authenticated", session } : { status: "anonymous" };
  } catch (error) {
    if (isFrameworkControlFlowError(error)) {
      throw error;
    }
    logger.error(
      { err: error instanceof Error ? error.message : String(error) },
      "Session lookup failed; treating the database as unavailable",
    );
    return { status: "unavailable" };
  }
}

export async function getSession(): Promise<AuthSession | null> {
  const state = await getSessionState();
  return state.status === "authenticated" ? state.session : null;
}
