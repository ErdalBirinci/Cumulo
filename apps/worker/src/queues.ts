/**
 * Queue contracts shared by the web app (producer) and the worker (consumer).
 * Payloads carry ids only: no tokens, no file contents.
 */

export const QUEUE_NAMES = {
  sync: "sync",
  /** One repeatable job per night that hands stale accounts to the sync queue. */
  sweep: "sync-sweep",
  transfer: "transfer",
  tokenRefresh: "token-refresh",
  webhookProcess: "webhook-process",
  privacy: "privacy",
} as const;

export type QueueName = (typeof QUEUE_NAMES)[keyof typeof QUEUE_NAMES];

export interface TransferJobPayload {
  userId: string;
  transferJobId: string;
}

export interface TokenRefreshJob {
  cloudAccountId: string;
  /** Refresh now, even when the token is not close to expiry. */
  force?: boolean;
}

export interface WebhookJob {
  provider: string;
  cloudAccountId?: string;
  receivedAt: string;
}

export interface PrivacyJob {
  userId: string;
  privacyRequestId: string;
}

/** Default retry policy: exponential backoff with jitter, five attempts. */
export const DEFAULT_JOB_OPTIONS = {
  attempts: 5,
  backoff: { type: "exponential" as const, delay: 5_000 },
  removeOnComplete: { age: 24 * 60 * 60, count: 1_000 },
  removeOnFail: { age: 7 * 24 * 60 * 60 },
};
