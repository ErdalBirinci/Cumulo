"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { logger } from "@cumulo/core";
import { prisma } from "@cumulo/db";
import { routing } from "@/i18n/routing";
import { clientIp } from "@/lib/audit";
import { getSession } from "@/lib/session";

const schema = z.object({
  locale: z.enum(routing.locales),
  confirm: z.string(),
});

/**
 * Deletes the Cumulo account and every row Cumulo holds for it: sessions, connected accounts
 * (with their encrypted tokens), the file index, favorites, activity and requests.
 * Files in the clouds are NOT touched: Cumulo only ever stored a metadata index.
 *
 * The user must type DELETE (or SIL) first. The audit row keeps the email after the user row is
 * gone (AuditLog.userId is set to null by the foreign key), so the deletion stays on record.
 */
export async function deleteAccountAction(formData: FormData): Promise<void> {
  const session = await getSession();
  if (!session) redirect("/en/login");

  const parsed = schema.safeParse({
    locale: formData.get("locale"),
    confirm: formData.get("confirm"),
  });
  const locale = parsed.success ? parsed.data.locale : "en";
  if (!parsed.success) redirect(`/${locale}/settings/privacy?error=confirm`);

  const typed = parsed.data.confirm.trim().toUpperCase();
  if (typed !== "DELETE" && typed !== "SIL") {
    redirect(`/${locale}/settings/privacy?error=confirm`);
  }

  const userId = session.user.id;
  const email = session.user.email;
  const requestHeaders = await headers();

  try {
    await prisma.$transaction(async (tx) => {
      await tx.auditLog.create({
        data: {
          userId,
          actorEmail: email,
          action: "ACCOUNT_DELETED",
          targetType: "user",
          targetId: userId,
          metadata: { via: "settings" },
          ipAddress: clientIp(requestHeaders.get("x-forwarded-for")),
          userAgent: requestHeaders.get("user-agent")?.slice(0, 300) ?? null,
        },
      });
      // Sessions, auth accounts, cloud accounts, files, favorites, requests all cascade.
      await tx.user.delete({ where: { id: userId } });
    });
  } catch (error) {
    logger.error(
      { err: error instanceof Error ? error.message : String(error), userId },
      "Account deletion failed",
    );
    redirect(`/${locale}/settings/privacy?error=failed`);
  }

  redirect(`/${locale}?deleted=1`);
}
