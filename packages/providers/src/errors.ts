import type { ProviderKey } from "./types";

/**
 * The only error type an adapter throws. The message is safe to log and to show: it never holds
 * a token, a request body or a raw provider payload.
 */

export type ProviderErrorCode =
  | "RATE_LIMITED"
  | "UNAUTHORIZED"
  | "NOT_FOUND"
  | "CONFLICT"
  | "QUOTA_EXCEEDED"
  | "UNSUPPORTED"
  | "TRANSIENT"
  | "PROVIDER_ERROR"
  /** A delta cursor is no longer valid (Graph 410, Dropbox cursor reset). Do a full walk. */
  | "GONE";

export class ProviderError extends Error {
  readonly code: ProviderErrorCode;
  readonly provider: ProviderKey;
  /** HTTP status from the provider, when there was a response. */
  readonly status: number | null;
  /** How long to wait before a retry, when the provider said so. */
  readonly retryAfterMs: number | null;
  /** Provider-side reason code (an enum such as "userRateLimitExceeded"), never free text. */
  readonly reason: string | null;

  constructor(
    code: ProviderErrorCode,
    provider: ProviderKey,
    message: string,
    options: { status?: number | null; retryAfterMs?: number | null; reason?: string | null; cause?: unknown } = {},
  ) {
    super(message, { cause: options.cause });
    this.name = "ProviderError";
    this.code = code;
    this.provider = provider;
    this.status = options.status ?? null;
    this.retryAfterMs = options.retryAfterMs ?? null;
    this.reason = options.reason ?? null;
  }
}

export function isProviderError(error: unknown): error is ProviderError {
  return error instanceof ProviderError;
}
