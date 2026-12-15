import { NextResponse } from "next/server";
import { logger } from "@cumulo/core";
import { prisma } from "@cumulo/db";
import { clientIp, writeAuditLog } from "@/lib/audit";
import { getSession } from "@/lib/session";

export const dynamic = "force-dynamic";

const FILE_LIMIT = 50_000;

/**
 * "Download my data": one JSON file with everything Cumulo stores about the signed-in user.
 * Metadata only: no access tokens, no refresh tokens, no file contents (none are stored).
 */
export async function GET(request: Request): Promise<Response> {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const userId = session.user.id;

  try {
    const [user, accounts, files, favorites, recent, audit] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, email: true, name: true, locale: true, createdAt: true, twoFactorEnabled: true },
      }),
      prisma.cloudAccount.findMany({
        where: { userId },
        select: {
          id: true,
          provider: true,
          displayName: true,
          email: true,
          status: true,
          createdAt: true,
          lastFullSyncAt: true,
          lastDeltaSyncAt: true,
        },
      }),
      prisma.file.findMany({
        where: { userId },
        select: {
          id: true,
          accountId: true,
          name: true,
          path: true,
          isFolder: true,
          sizeBytes: true,
          mimeType: true,
          checksum: true,
          checksumKind: true,
          providerModifiedAt: true,
          inTrash: true,
          isFavorite: true,
        },
        take: FILE_LIMIT,
      }),
      prisma.favorite.findMany({ where: { userId }, select: { fileId: true, createdAt: true } }),
      prisma.recentItem.findMany({
        where: { userId },
        select: { fileId: true, lastOpenedAt: true, openCount: true },
      }),
      prisma.auditLog.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
        take: 500,
        select: { action: true, targetType: true, createdAt: true },
      }),
    ]);

    const payload = {
      exportedAt: new Date().toISOString(),
      note: "Cumulo stores file metadata only. No file content and no OAuth tokens are included.",
      user,
      accounts,
      files: files.map((file) => ({
        ...file,
        sizeBytes: file.sizeBytes === null ? null : Number(file.sizeBytes),
      })),
      favorites,
      recent,
      audit,
    };

    await prisma.privacyRequest.create({
      data: { userId, type: "EXPORT", status: "COMPLETED", finishedAt: new Date() },
    });
    await writeAuditLog({
      userId,
      actorEmail: session.user.email,
      action: "DATA_EXPORTED",
      targetType: "user",
      targetId: userId,
      metadata: { files: files.length, accounts: accounts.length },
      ipAddress: clientIp(request.headers.get("x-forwarded-for")),
      userAgent: request.headers.get("user-agent")?.slice(0, 300) ?? null,
    });

    const day = new Date().toISOString().slice(0, 10);
    return new Response(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "content-disposition": `attachment; filename="cumulo-export-${day}.json"`,
        "cache-control": "no-store",
      },
    });
  } catch (error) {
    logger.error(
      { err: error instanceof Error ? error.message : String(error), userId },
      "Data export failed",
    );
    return NextResponse.json({ error: "Export failed" }, { status: 500 });
  }
}
