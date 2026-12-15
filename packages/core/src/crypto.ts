import { createCipheriv, createDecipheriv, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Token encryption at rest, AES-256-GCM.
 *
 * Envelope format: v1:<keyVersion>:<base64 iv>:<base64 authTag>:<base64 ciphertext>
 *
 * The key version travels with the ciphertext, so a rotation can decrypt old rows with the
 * old key and re-encrypt them with the current one. The additional authenticated data (AAD)
 * binds a ciphertext to a row (for example the CloudAccount id), so a copied token cannot be
 * replayed against a different account.
 */

const VERSION_PREFIX = "v1";
const IV_BYTES = 12; // 96-bit nonce, GCM standard
const KEY_BYTES = 32; // AES-256
const TAG_BYTES = 16;

export interface KeyRing {
  /** Version used for new writes. */
  currentVersion: number;
  /** version -> 32-byte key */
  keys: ReadonlyMap<number, Buffer>;
}

export class CryptoError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CryptoError";
  }
}

/**
 * Build a key ring from the environment representation: a JSON object of version -> base64 key.
 * Throws on malformed input so a bad deployment fails at boot, not at the first token write.
 */
export function parseKeyRing(rawJson: string, currentVersion: number): KeyRing {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new CryptoError("TOKEN_ENCRYPTION_KEYS must be a JSON object of version -> base64 key");
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new CryptoError("TOKEN_ENCRYPTION_KEYS must be a JSON object");
  }

  const keys = new Map<number, Buffer>();
  for (const [rawVersion, rawKey] of Object.entries(parsed as Record<string, unknown>)) {
    const version = Number(rawVersion);
    if (!Number.isInteger(version) || version < 1) {
      throw new CryptoError(`Invalid key version: ${rawVersion}`);
    }
    if (typeof rawKey !== "string" || rawKey.length === 0) {
      throw new CryptoError(`Missing key material for version ${rawVersion}`);
    }
    const key = Buffer.from(rawKey, "base64");
    if (key.length !== KEY_BYTES) {
      throw new CryptoError(`Key version ${rawVersion} must decode to 32 bytes (got ${key.length})`);
    }
    keys.set(version, key);
  }

  if (keys.size === 0) {
    throw new CryptoError("TOKEN_ENCRYPTION_KEYS has no keys");
  }
  if (!keys.has(currentVersion)) {
    throw new CryptoError(`Current key version ${currentVersion} is not present in the key ring`);
  }

  return { currentVersion, keys };
}

export function encryptSecret(plaintext: string, ring: KeyRing, aad?: string): string {
  const key = ring.keys.get(ring.currentVersion);
  if (!key) {
    throw new CryptoError(`Current key version ${ring.currentVersion} is not present in the key ring`);
  }
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  if (aad !== undefined) {
    cipher.setAAD(Buffer.from(aad, "utf8"));
  }
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();

  return [
    VERSION_PREFIX,
    String(ring.currentVersion),
    iv.toString("base64"),
    tag.toString("base64"),
    ciphertext.toString("base64"),
  ].join(":");
}

export function decryptSecret(envelope: string, ring: KeyRing, aad?: string): string {
  const parts = envelope.split(":");
  if (parts.length !== 5 || parts[0] !== VERSION_PREFIX) {
    throw new CryptoError("Malformed secret envelope");
  }
  const [, rawVersion, rawIv, rawTag, rawCiphertext] = parts as [
    string,
    string,
    string,
    string,
    string,
  ];
  const version = Number(rawVersion);
  const key = ring.keys.get(version);
  if (!key) {
    throw new CryptoError(`No key for envelope version ${rawVersion}`);
  }

  const iv = Buffer.from(rawIv, "base64");
  const tag = Buffer.from(rawTag, "base64");
  if (iv.length !== IV_BYTES) {
    throw new CryptoError("Malformed envelope IV");
  }
  if (tag.length !== TAG_BYTES) {
    throw new CryptoError("Malformed envelope auth tag");
  }

  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  if (aad !== undefined) {
    decipher.setAAD(Buffer.from(aad, "utf8"));
  }
  decipher.setAuthTag(tag);

  try {
    return Buffer.concat([
      decipher.update(Buffer.from(rawCiphertext, "base64")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    // Never include the ciphertext or any key material in the error.
    throw new CryptoError("Secret failed authentication (wrong key, wrong AAD, or tampering)");
  }
}

/** Constant-time comparison for opaque secrets such as state values. */
export function secretsEqual(a: string, b: string): boolean {
  const left = Buffer.from(a, "utf8");
  const right = Buffer.from(b, "utf8");
  if (left.length !== right.length) {
    return false;
  }
  return timingSafeEqual(left, right);
}
