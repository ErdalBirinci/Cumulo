import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  CryptoError,
  decryptSecret,
  encryptSecret,
  parseKeyRing,
  secretsEqual,
} from "./crypto";

const key1 = randomBytes(32).toString("base64");
const key2 = randomBytes(32).toString("base64");

function ring(overrides: { current?: number; raw?: string } = {}) {
  return parseKeyRing(
    overrides.raw ?? JSON.stringify({ "1": key1, "2": key2 }),
    overrides.current ?? 1,
  );
}

describe("parseKeyRing", () => {
  it("accepts a valid key ring", () => {
    const parsed = ring();
    expect(parsed.currentVersion).toBe(1);
    expect(parsed.keys.size).toBe(2);
    expect(parsed.keys.get(1)?.length).toBe(32);
  });

  it("rejects non-JSON input", () => {
    expect(() => ring({ raw: "not json" })).toThrow(CryptoError);
  });

  it("rejects a key of the wrong length", () => {
    expect(() => ring({ raw: JSON.stringify({ "1": "short" }) })).toThrow(/32 bytes/);
  });

  it("rejects a current version that is not in the ring", () => {
    expect(() => ring({ current: 9 })).toThrow(/not present/);
  });

  it("rejects an empty key ring", () => {
    expect(() => ring({ raw: "{}" })).toThrow(/no keys/);
  });
});

describe("encryptSecret / decryptSecret", () => {
  it("round-trips a token", () => {
    const secret = "ya29.a0AfB_byC-refresh-token-value";
    const envelope = encryptSecret(secret, ring());
    expect(envelope.startsWith("v1:1:")).toBe(true);
    expect(envelope).not.toContain(secret);
    expect(decryptSecret(envelope, ring())).toBe(secret);
  });

  it("uses a fresh IV for every call", () => {
    const a = encryptSecret("same-input", ring());
    const b = encryptSecret("same-input", ring());
    expect(a).not.toBe(b);
  });

  it("decrypts an old envelope after a key rotation", () => {
    const oldEnvelope = encryptSecret("old-token", ring());
    const rotated = ring({ current: 2 });
    expect(decryptSecret(oldEnvelope, rotated)).toBe("old-token");
    expect(encryptSecret("new-token", rotated).startsWith("v1:2:")).toBe(true);
  });

  it("binds the ciphertext to the AAD", () => {
    const envelope = encryptSecret("token", ring(), "account-a");
    expect(decryptSecret(envelope, ring(), "account-a")).toBe("token");
    expect(() => decryptSecret(envelope, ring(), "account-b")).toThrow(CryptoError);
  });

  it("rejects a tampered ciphertext", () => {
    const envelope = encryptSecret("token", ring());
    const parts = envelope.split(":");
    const flipped = Buffer.from(parts[4] as string, "base64");
    flipped[0] = (flipped[0] ?? 0) ^ 0xff;
    parts[4] = flipped.toString("base64");
    expect(() => decryptSecret(parts.join(":"), ring())).toThrow(CryptoError);
  });

  it("rejects an unknown envelope version", () => {
    const envelope = encryptSecret("token", ring());
    const parts = envelope.split(":");
    parts[1] = "7";
    expect(() => decryptSecret(parts.join(":"), ring())).toThrow(/No key for envelope version/);
  });

  it("rejects a malformed envelope", () => {
    expect(() => decryptSecret("garbage", ring())).toThrow(CryptoError);
    expect(() => decryptSecret("v1:1:abc", ring())).toThrow(CryptoError);
  });

  it("never leaks the plaintext in an error message", () => {
    const envelope = encryptSecret("super-secret-token", ring(), "a");
    try {
      decryptSecret(envelope, ring(), "b");
      expect.unreachable("decrypt should have thrown");
    } catch (error) {
      expect((error as Error).message).not.toContain("super-secret-token");
    }
  });
});

describe("secretsEqual", () => {
  it("compares equal and unequal values", () => {
    expect(secretsEqual("abc123", "abc123")).toBe(true);
    expect(secretsEqual("abc123", "abc124")).toBe(false);
    expect(secretsEqual("abc", "abcd")).toBe(false);
  });
});
