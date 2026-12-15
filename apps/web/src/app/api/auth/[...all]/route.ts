import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/lib/auth";

/**
 * Better Auth handler: sign in, sign up, OAuth callbacks, 2FA and session endpoints.
 * CSRF protection, PKCE and the `state` check are handled inside Better Auth.
 */
export const { GET, POST } = toNextJsHandler(auth);
