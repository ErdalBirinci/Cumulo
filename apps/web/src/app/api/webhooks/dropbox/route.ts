import { NextResponse } from "next/server";
import { logger } from "@cumulo/core";
import { prisma } from "@cumulo/db";
import { env } from "@/lib/env";
import { enqueueWebhookNotifications } from "@/lib/webhook-queue";
import { parseDropboxNotification, verifyDropboxSignature } from "@/lib/webhook-verify";

export const dynamic = "force-dynamic";

/**
 * Dropbox push notifications.
 *
 * GET  verification handshake: Dropbox sends `?challenge=...` when the URL is saved in the App
 *      Console and expects the same value back as plain text. Nothing secret is involved; the
 *      body and the header are checked on every real notification.
 *
 * POST every notification is signed with `X-Dropbox-Signature`: HMAC-SHA256 of the raw body,
 *      keyed with the app secret. An unsigned or wrongly signed body is rejected before it can
 *      touch the database. The body names Dropbox account ids, never Cumulo ids.
 *
 * Register `{APP_URL}/api/webhooks/dropbox` in the Dropbox App Console and set
 * `DROPBOX_WEBHOOK_APP_SECRET`. Without the secret the route answers 503.
 */
export async function GET(request: Request): Promise<Response> {
  const challenge = new URL(request.url).searchParams.get("challenge");
  if (!challenge) return new Response("Missing challenge", { status: 400 });
  return new Response(challenge, {
    status: 200,
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}

export async function POST(request: Request): Promise<Response> {
  const appSecret = env.DROPBOX_WEBHOOK_APP_SECRET;
  if (!appSecret) {
    logger.warn("Dropbox webhook received but DROPBOX_WEBHOOK_APP_SECRET is not set");
    return new Response("Webhook is not configured", { status: 503 });
  }

  const rawBody = await request.text();
  const signature = request.headers.get("x-dropbox-signature");
  if (!verifyDropboxSignature(rawBody, signature, appSecret)) {
    logger.warn({ signaturePresent: Boolean(signature) }, "Dropbox webhook signature is not valid");
    return new Response("Invalid signature", { status: 401 });
  }

  const notification = parseDropboxNotification(rawBody);
  if (!notification) return new Response("Invalid body", { status: 400 });
  if (notification.accountIds.length === 0) {
    return NextResponse.json({ ok: true, matched: 0 });
  }

  let accounts: Array<{ id: string }>;
  try {
    accounts = await prisma.cloudAccount.findMany({
      where: {
        provider: "dropbox",
        providerAccountId: { in: notification.accountIds },
        status: "ACTIVE",
        disconnectedAt: null,
      },
      select: { id: true },
    });
  } catch (error) {
    logger.error(
      { err: error instanceof Error ? error.message : String(error) },
      "Could not look up Dropbox accounts for a webhook",
    );
    return new Response("Database unavailable", { status: 503 });
  }

  if (accounts.length === 0) {
    return NextResponse.json({ ok: true, matched: 0 });
  }

  const receivedAt = new Date().toISOString();
  const queued = await enqueueWebhookNotifications(
    accounts.map((account) => ({
      provider: "dropbox" as const,
      cloudAccountId: account.id,
      receivedAt,
    })),
  );
  if (!queued) return new Response("Queue unavailable", { status: 503 });

  logger.info({ matched: accounts.length }, "Dropbox webhook queued");
  return NextResponse.json({ ok: true, matched: accounts.length });
}
