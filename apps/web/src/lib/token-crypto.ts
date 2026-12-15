import { CryptoError, parseKeyRing, type KeyRing } from "@cumulo/core";
import { env } from "./env";

/**
 * Key ring for provider tokens. The keys never leave the process, and the envelope carries the
 * key version so a rotation can read old rows while new writes use the current key.
 */

export class KeyRingNotConfiguredError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "KeyRingNotConfiguredError";
  }
}

let cached: KeyRing | null = null;

export function getKeyRing(): KeyRing {
  if (cached) return cached;
  if (!env.TOKEN_ENCRYPTION_KEYS) {
    throw new KeyRingNotConfiguredError("TOKEN_ENCRYPTION_KEYS is not set");
  }
  try {
    cached = parseKeyRing(env.TOKEN_ENCRYPTION_KEYS, env.TOKEN_ENCRYPTION_CURRENT_KEY_VERSION);
  } catch (error) {
    throw new KeyRingNotConfiguredError(
      error instanceof CryptoError ? error.message : "TOKEN_ENCRYPTION_KEYS is invalid",
    );
  }
  return cached;
}
