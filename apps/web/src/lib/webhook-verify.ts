import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

/**
 * Verification helpers for provider push notifications.
 *
 * No database, no env: a route reads the raw body and the configured secret, and these
 * functions decide whether the notification is real. Kept pure so they can be unit tested.
 */

/** Constant-time comparison of two strings. Different lengths return false without leaking content. */
export function safeEqualString(left: string, right: string): boolean {
  const a = Buffer.from(left, "utf8");
  const b = Buffer.from(right, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * Dropbox signs every notification with HMAC-SHA256 of the raw request body, hex encoded,
 * keyed with the app secret. The header is `X-Dropbox-Signature`.
 */
export function verifyDropboxSignature(
  rawBody: string,
  signature: string | null,
  appSecret: string,
): boolean {
  if (!signature || !appSecret) return false;
  const expected = createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex");
  return safeEqualString(expected, signature.trim().toLowerCase());
}

/**
 * Microsoft Graph has no request signature. The subscription carries a shared `clientState`
 * value (up to 128 characters) and Graph echoes it in every notification, so the receiver
 * checks that echo against the value it configured.
 */
export function verifyGraphClientState(
  clientState: string | null | undefined,
  expected: string,
): boolean {
  if (!clientState || !expected) return false;
  return safeEqualString(clientState, expected);
}

const dropboxNotificationSchema = z
  .object({
    list_folder: z.object({ accounts: z.array(z.string()).optional() }).optional(),
    delta: z.object({ users: z.array(z.union([z.number(), z.string()])).optional() }).optional(),
  })
  // An object with neither key is not a Dropbox notification, even though every field is optional.
  .refine((value) => value.list_folder !== undefined || value.delta !== undefined);

/**
 * Extracts the Dropbox account ids named in a notification body. `list_folder.accounts` holds
 * the `dbid:...` ids that also live in `CloudAccount.providerAccountId`. Returns null when the
 * body is not a Dropbox notification.
 */
export function parseDropboxNotification(rawBody: string): { accountIds: string[] } | null {
  let json: unknown;
  try {
    json = JSON.parse(rawBody);
  } catch {
    return null;
  }
  const parsed = dropboxNotificationSchema.safeParse(json);
  if (!parsed.success) return null;
  const accounts = parsed.data.list_folder?.accounts ?? [];
  const users = (parsed.data.delta?.users ?? []).map((value) => String(value));
  return { accountIds: [...new Set([...accounts, ...users])] };
}

const graphNotificationSchema = z.object({
  value: z.array(
    z.object({
      subscriptionId: z.string().min(1),
      clientState: z.string().optional(),
      changeType: z.string().optional(),
      resource: z.string().optional(),
      tenantId: z.string().optional(),
    }),
  ),
});

export interface GraphNotification {
  subscriptionId: string;
  clientState?: string;
  changeType?: string;
  resource?: string;
  tenantId?: string;
}

/** Extracts the notifications from a Graph change-notification body. Null when invalid. */
export function parseGraphNotifications(rawBody: string): GraphNotification[] | null {
  let json: unknown;
  try {
    json = JSON.parse(rawBody);
  } catch {
    return null;
  }
  const parsed = graphNotificationSchema.safeParse(json);
  if (!parsed.success) return null;
  return parsed.data.value;
}
