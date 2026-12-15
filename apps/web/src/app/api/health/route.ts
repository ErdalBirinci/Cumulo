import { NextResponse } from "next/server";
import { isDatabaseReachable } from "@cumulo/db";
import { readSyncQueueCounts } from "@/lib/sync-queue";
import { readWorkerHealth } from "@/lib/worker-health";

export const dynamic = "force-dynamic";

/**
 * Liveness plus dependency probes. No secrets, no version strings from dependencies.
 *
 * The overall status follows the database, because without it the app cannot serve a page.
 * The worker and queue blocks are informational: a missing worker means syncs queue up, not that
 * the site is down.
 */
export async function GET(): Promise<NextResponse> {
  const [database, worker, queue] = await Promise.all([
    isDatabaseReachable(),
    readWorkerHealth(),
    readSyncQueueCounts(),
  ]);

  return NextResponse.json(
    {
      status: database ? "ok" : "degraded",
      service: "cumulo-web",
      checks: {
        database,
        // Null when Redis is not configured for this deployment.
        worker,
        queue,
      },
      time: new Date().toISOString(),
    },
    {
      status: database ? 200 : 503,
      headers: { "cache-control": "no-store" },
    },
  );
}
