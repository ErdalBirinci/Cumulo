/**
 * Small helper that removes credential-shaped keys from an object before it is logged or stored
 * in the audit log. Defence in depth: the logger also redacts, but audit metadata is persisted.
 */

const SENSITIVE_KEYS = new Set([
  "accesstoken",
  "refreshtoken",
  "idtoken",
  "token",
  "password",
  "passwordhash",
  "code",
  "state",
  "codeverifier",
  "clientsecret",
  "authorization",
  "cookie",
  "set-cookie",
  "secret",
  "apikey",
  "refresh_token",
  "access_token",
  "id_token",
]);

/** Returns a copy with sensitive values replaced by "[redacted]". */
export function redact<T>(input: T, depth = 0): T {
  if (depth > 6 || input === null || typeof input !== "object") {
    return input;
  }
  if (Array.isArray(input)) {
    return input.map((item) => redact(item, depth + 1)) as unknown as T;
  }

  const output: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (SENSITIVE_KEYS.has(key.toLowerCase())) {
      output[key] = "[redacted]";
    } else {
      output[key] = redact(value, depth + 1);
    }
  }
  return output as T;
}
