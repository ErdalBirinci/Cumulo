import type { ZodType } from "zod";
import { ProviderError, type ProviderErrorCode } from "./errors";
import type { ProviderKey } from "./types";

/**
 * Shared HTTP layer for adapters: timeout, status mapping and response validation.
 *
 * Every call gets the same 20 s timeout here, so callers never pass a signal.
 * Nothing here logs, and no error message contains a header, a URL query or a response body.
 * The provider reason code is read from a short prefix of the body and only kept when it looks
 * like an identifier (`userRateLimitExceeded`), so free text cannot leak into a message.
 */

const TIMEOUT_MS = 20_000;
const REASON_PATTERN = /"reason"\s*:\s*"([A-Za-z0-9_.-]{1,64})"/;

export interface JsonRequest {
  provider: ProviderKey;
  url: string;
  method?: "GET" | "POST";
  headers?: Record<string, string>;
  body?: string;
  fetchImpl?: typeof fetch;
}

function retryAfterMs(headers: Headers): number | null {
  const raw = headers.get("retry-after");
  if (!raw) return null;
  const seconds = Number(raw);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.round(seconds * 1000);
  const date = Date.parse(raw);
  if (!Number.isNaN(date)) return Math.max(0, date - Date.now());
  return null;
}

function classify(status: number, reason: string | null): ProviderErrorCode {
  if (status === 429) return "RATE_LIMITED";
  if (reason === "storageQuotaExceeded") return "QUOTA_EXCEEDED";
  if (
    reason === "rateLimitExceeded" ||
    reason === "userRateLimitExceeded" ||
    reason === "sharingRateLimitExceeded" ||
    reason === "dailyLimitExceeded"
  ) {
    return "RATE_LIMITED";
  }
  if (status === 401 || status === 403) return "UNAUTHORIZED";
  if (status === 404) return "NOT_FOUND";
  if (status === 409) return "CONFLICT";
  // Graph answers 410 Gone when a delta token is too old; the caller restarts a full walk.
  if (status === 410) return "GONE";
  if (status >= 500) return "TRANSIENT";
  return "PROVIDER_ERROR";
}

function errorFor(
  request: JsonRequest,
  status: number,
  headers: Headers,
  reason: string | null,
): ProviderError {
  const code = classify(status, reason);
  const detail = reason ? `, reason ${reason}` : "";
  return new ProviderError(code, request.provider, `${request.provider} request failed (HTTP ${status}${detail})`, {
    status,
    retryAfterMs: retryAfterMs(headers),
    reason,
  });
}

async function send(request: JsonRequest): Promise<Response> {
  const fetchImpl = request.fetchImpl ?? fetch;
  try {
    return await fetchImpl(request.url, {
      method: request.method ?? "GET",
      headers: request.headers,
      body: request.body,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: "follow",
    });
  } catch (error) {
    throw new ProviderError("TRANSIENT", request.provider, `${request.provider} request did not complete`, {
      cause: error,
    });
  }
}

/** Sends a request and parses the JSON body into `schema`. Any non-2xx answer becomes ProviderError. */
export async function requestJson<T>(request: JsonRequest, schema: ZodType<T>): Promise<T> {
  const response = await send(request);
  const text = await response.text().catch(() => "");

  if (!response.ok) {
    const reason = REASON_PATTERN.exec(text.slice(0, 4096))?.[1] ?? null;
    throw errorFor(request, response.status, response.headers, reason);
  }

  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (error) {
    throw new ProviderError("PROVIDER_ERROR", request.provider, `${request.provider} returned a non-JSON body`, {
      status: response.status,
      cause: error,
    });
  }

  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    throw new ProviderError("PROVIDER_ERROR", request.provider, `${request.provider} returned an unexpected body`, {
      status: response.status,
    });
  }
  return parsed.data;
}

/** Sends a request that has no useful body (for example a revoke call). Throws on a non-2xx answer. */
export async function requestOk(request: JsonRequest): Promise<void> {
  const response = await send(request);
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    const reason = REASON_PATTERN.exec(text.slice(0, 4096))?.[1] ?? null;
    throw errorFor(request, response.status, response.headers, reason);
  }
  // Drain the body so the connection can be reused.
  await response.arrayBuffer().catch(() => undefined);
}
