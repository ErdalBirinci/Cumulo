import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@cumulo/db";
import { getSession } from "@/lib/session";

export const dynamic = "force-dynamic";

/**
 * Progress for one connected account, polled by the accounts page while a sync runs.
 * Scoped by the session user id; a foreign account id returns the same empty answer as no run.
 */

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NO_STORE = { "cache-control": "no-store" };
const EMPTY = { status: null, filesSeen: 0 };

export async function GET(request: NextRequest): Promise<NextResponse> {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(EMPTY, { status: 401, headers: NO_STORE });
  }

  const accountId = request.nextUrl.searchParams.get("accountId");
  if (!accountId || !UUID_PATTERN.test(accountId)) {
    return NextResponse.json(EMPTY, { status: 400, headers: NO_STORE });
  }

  const run = await prisma.syncRun.findFirst({
    where: { userId: session.user.id, accountId },
    orderBy: { createdAt: "desc" },
    select: { status: true, filesSeen: true },
  });

  return NextResponse.json(
    { status: run?.status ?? null, filesSeen: run?.filesSeen ?? 0 },
    { headers: NO_STORE },
  );
}
