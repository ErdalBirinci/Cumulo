import { createHash, randomBytes } from "node:crypto";
import { decryptSecret, encryptSecret } from "@cumulo/core";
import { getKeyRing } from "./token-crypto";

/**
 * OAuth connect state, carried in an encrypted, HttpOnly cookie.
 *
 * The cookie holds the PKCE verifier, the opaque state, the provider key, the user id and an
 * expiry. It is sealed with the token key ring, so the browser cannot read or change it. On the
 * callback the state parameter must match the sealed copy, and the cookie is cleared at once.
 * A cookie avoids a shared store (Redis) for a value that lives for ten minutes and belongs to
 * one browser.
 */

export const CONNECT_STATE_COOKIE = "cumulo_connect_state";
export const CONNECT_STATE_PATH = "/api/accounts";
export const CONNECT_STATE_MAX_AGE_SECONDS = 600;

const STATE_AAD = "cumulo:oauth-connect";
const STATE_TTL_MS = CONNECT_STATE_MAX_AGE_SECONDS * 1000;

export interface ConnectState {
  state: string;
  codeVerifier: string;
  provider: string;
  userId: string;
  expiresAt: number;
  /** Set when the flow repairs an existing account instead of adding a new one. */
  reconnectAccountId?: string;
}

export function createPkcePair(): { verifier: string; challenge: string } {
  const verifier = randomBytes(48).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

export function createStateToken(): string {
  return randomBytes(32).toString("base64url");
}

export function sealConnectState(input: Omit<ConnectState, "expiresAt">): string {
  const payload: ConnectState = { ...input, expiresAt: Date.now() + STATE_TTL_MS };
  return encryptSecret(JSON.stringify(payload), getKeyRing(), STATE_AAD);
}

export function openConnectState(value: string | undefined): ConnectState | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(decryptSecret(value, getKeyRing(), STATE_AAD)) as Partial<ConnectState>;
    if (
      typeof parsed.state !== "string" ||
      typeof parsed.codeVerifier !== "string" ||
      typeof parsed.provider !== "string" ||
      typeof parsed.userId !== "string" ||
      typeof parsed.expiresAt !== "number"
    ) {
      return null;
    }
    if (parsed.expiresAt < Date.now()) return null;
    if (parsed.reconnectAccountId !== undefined && typeof parsed.reconnectAccountId !== "string") {
      return null;
    }
    return parsed as ConnectState;
  } catch {
    // Wrong key, tampered value or malformed JSON: treat as absent.
    return null;
  }
}
