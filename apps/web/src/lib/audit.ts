import { logger, redact } from "@cumulo/core";
import { prisma, type AuditAction, type Prisma } from "@cumulo/db";

/**
 * Audit trail for sensitive actions. Metadata is redacted before it is stored, and a failed write
 * is logged but never breaks the user action that triggered it.
 */

export interface AuditInput {
  userId: string;
  actorEmail?: string | null;
  action: AuditAction;
  targetType?: string;
  targetId?: string | null;
  metadata?: Record<string, unknown>;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export async function writeAuditLog(input: AuditInput): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        userId: input.userId,
        actorEmail: input.actorEmail ?? null,
        action: input.action,
        targetType: input.targetType ?? null,
        targetId: input.targetId ?? null,
        metadata: input.metadata
          ? (redact(input.metadata) as Prisma.InputJsonValue)
          : undefined,
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent ?? null,
      },
    });
  } catch (error) {
    logger.error(
      { err: error instanceof Error ? error.message : String(error), action: input.action },
      "Audit log write failed",
    );
  }
}

/** First address in an x-forwarded-for header value, or null. */
export function clientIp(forwardedFor: string | null): string | null {
  if (!forwardedFor) return null;
  const first = forwardedFor.split(",")[0]?.trim();
  return first ? first.slice(0, 64) : null;
}
