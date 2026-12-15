/**
 * Error model for Cumulo.
 *
 * Every layer throws AppError with a stable code. Route handlers and server actions translate the
 * code to an HTTP status and to a translated user message. Provider failures become ProviderError
 * with a normalized code, so the UI never shows a raw vendor payload.
 */

export const ErrorCode = {
  UNAUTHENTICATED: "UNAUTHENTICATED",
  FORBIDDEN: "FORBIDDEN",
  NOT_FOUND: "NOT_FOUND",
  VALIDATION_FAILED: "VALIDATION_FAILED",
  CONFLICT: "CONFLICT",
  RATE_LIMITED: "RATE_LIMITED",
  UNSUPPORTED: "UNSUPPORTED",
  ACCOUNT_REAUTH_REQUIRED: "ACCOUNT_REAUTH_REQUIRED",
  UPSTREAM_ERROR: "UPSTREAM_ERROR",
  INTERNAL: "INTERNAL",
} as const;

export type ErrorCodeValue = (typeof ErrorCode)[keyof typeof ErrorCode];

export class AppError extends Error {
  readonly code: ErrorCodeValue;
  readonly status: number;
  /** Safe, user-facing text. Never contains provider payloads or secrets. */
  readonly userMessage: string | undefined;
  readonly details: Record<string, unknown> | undefined;

  constructor(
    code: ErrorCodeValue,
    message: string,
    options: {
      status?: number;
      userMessage?: string;
      details?: Record<string, unknown>;
      cause?: unknown;
    } = {},
  ) {
    super(message, { cause: options.cause });
    this.name = "AppError";
    this.code = code;
    this.status = options.status ?? statusForCode(code);
    this.userMessage = options.userMessage;
    this.details = options.details;
  }
}

export function statusForCode(code: ErrorCodeValue): number {
  switch (code) {
    case ErrorCode.UNAUTHENTICATED:
      return 401;
    case ErrorCode.FORBIDDEN:
      return 403;
    case ErrorCode.NOT_FOUND:
      return 404;
    case ErrorCode.VALIDATION_FAILED:
      return 400;
    case ErrorCode.CONFLICT:
      return 409;
    case ErrorCode.RATE_LIMITED:
      return 429;
    case ErrorCode.UNSUPPORTED:
      return 501;
    case ErrorCode.ACCOUNT_REAUTH_REQUIRED:
      return 409;
    case ErrorCode.UPSTREAM_ERROR:
      return 502;
    case ErrorCode.INTERNAL:
      return 500;
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}
