import type { Metadata } from "next";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeading } from "@/components/layout/empty-state";
import { Card, CardContent } from "@/components/ui/card";
import { prisma } from "@cumulo/db";
import { getSession } from "@/lib/session";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "activity" });
  return { title: t("title") };
}

/** Translated labels for the audit actions the app writes today. Unknown ones show their code. */
const ACTION_LABEL_KEY: Record<string, string> = {
  ACCOUNT_CONNECTED: "actionConnected",
  ACCOUNT_DISCONNECTED: "actionDisconnected",
  ACCOUNT_REAUTH_REQUIRED: "actionReauth",
  ACCOUNT_DELETED: "actionAccountDeleted",
  INDEX_DELETED: "actionIndexDeleted",
  DATA_EXPORTED: "actionDataExported",
  LOGIN_SUCCEEDED: "actionLogin",
  LOGIN_FAILED: "actionLoginFailed",
  LOGOUT: "actionLogout",
  TWO_FACTOR_ENABLED: "actionTwoFactorEnabled",
  TWO_FACTOR_DISABLED: "actionTwoFactorDisabled",
};

export default async function ActivityPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);

  const session = await getSession();
  let rows: Array<{ id: string; action: string; targetType: string | null; createdAt: Date }> = [];
  if (session) {
    try {
      rows = await prisma.auditLog.findMany({
        where: { userId: session.user.id },
        orderBy: { createdAt: "desc" },
        take: 50,
        select: { id: true, action: true, targetType: true, createdAt: true },
      });
    } catch {
      // Database unavailable: the layout shows a banner, the page shows the empty state.
      rows = [];
    }
  }

  const t = await getTranslations("activity");
  const format = await getFormatter();

  return (
    <div className="p-4 md:p-6">
      <PageHeading title={t("title")} subtitle={t("subtitle")} />

      {rows.length === 0 ? (
        <p className="max-w-4xl rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
          {t("empty")}
        </p>
      ) : (
        <ul className="flex max-w-4xl flex-col gap-2">
          {rows.map((row) => {
            const labelKey = ACTION_LABEL_KEY[row.action];
            return (
            <li key={row.id}>
              <Card>
                <CardContent className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                  <span className="font-medium">{labelKey ? t(labelKey) : row.action}</span>
                  <span className="text-xs text-muted-foreground">
                    {format.dateTime(row.createdAt, { dateStyle: "medium", timeStyle: "short" })}
                  </span>
                </CardContent>
              </Card>
            </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
