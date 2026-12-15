import { NextResponse } from "next/server";
import { logger } from "@cumulo/core";
import { prisma } from "@cumulo/db";
import { env } from "@/lib/env";
import { enqueueWebhookNotifications } from "@/lib/webhook-queue";
import { parseGraphNotifications, verifyGraphClientState } from "@/lib/webhook-verify";

export const dynamic = "force-dynamic";

const PLAIN_HEADERS = {
  "content-type": "text/plain; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
} as const;

/**
 * Microsoft Graph change notifications for OneDrive.
 *
 * Graph does not sign its requests. Two checks replace a signature:
 *   1. Subscription validation: right after `POST /subscriptions` Graph sends the same URL with
 *      `?validationToken=...` and expects the token back as plain text within 10 seconds. The
 *      echo contains nothing secret.
 *   2. `clientState`: every notification echoes the shared value stored on the subscription.
 *      A notification whose `clientState` does not equal `MICROSOFT_GRAPH_WEBHOOK_CLIENT_STATE`
 *      is rejected. A subscription id is only matched against `WebhookChannel.externalId` after
 *      that check.
 *
 * The subscription itself must exist at Graph and its id must be in `webhook_channel`
 * (`provider = 'onedrive'`). Creating subscriptions is not automated yet; see README.
 */
export async function POST(request: Request): Promise<Response> {
  const validationToken = new URL(request.url).searchParams.get("validationToken");
  if (validationToken) {
    return new Response(validationToken, { status: 200, headers: PLAIN_HEADERS });
  }

  const expectedState = env.MICROSOFT_GRAPH_WEBHOOK_CLIENT_STATE;
  if (!expectedState) {
    logger.warn("Graph notification received but MICROSOFT_GRAPH_WEBHOOK_CLIENT_STATE is not set");
    return new Response("Webhook is not configured", { status: 503 });
  }

  const rawBody = await request.text();
  const notifications = parseGraphNotifications(rawBody);
  if (!notifications) return new Response("Invalid body", { status: 400 });

  const valid = notifications.filter((notification) =>
    verifyGraphClientState(notification.clientState, expectedState),
  );
  if (valid.length === 0) {
    logger.warn({ received: notifications.length }, "Graph notification client state is not valid");
    return new Response("Invalid client state", { status: 401 });
  }

  const subscriptionIds = [...new Set(valid.map((notification) => notification.subscriptionId))];

  let channels: Array<{ accountId: string }>;
  try {
    channels = await prisma.webhookChannel.findMany({
      where: {
        provider: "onedrive",
        externalId: { in: subscriptionIds },
        account: { status: "ACTIVE", disconnectedAt: null },
      },
      select: { accountId: true },
    });
  } catch (error) {
    logger.error(
      { err: error instanceof Error ? error.message : String(error) },
      "Could not look up Graph subscriptions for a webhook",
    );
    return new Response("Database unavailable", { status: 503 });
  }

  const accountIds = [...new Set(channels.map((channel) => channel.accountId))];
  if (accountIds.length === 0) {
    return NextResponse.json({ ok: true, matched: 0 }, { status: 202 });
  }

  const receivedAt = new Date().toISOString();
  const queued = await enqueueWebhookNotifications(
    accountIds.map((cloudAccountId) => ({
      provider: "onedrive" as const,
      cloudAccountId,
      receivedAt,
    })),
  );
  if (!queued) return new Response("Queue unavailable", { status: 503 });

  logger.info({ matched: accountIds.length }, "Graph webhook queued");
  return NextResponse.json({ ok: true, matched: accountIds.length }, { status: 202 });
}
