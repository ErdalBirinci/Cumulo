import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeading } from "@/components/layout/empty-state";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TwoFactorPanel } from "@/features/security/two-factor-panel";
import { getSession } from "@/lib/session";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "security" });
  return { title: t("title") };
}

export default async function SecurityPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("security");
  const session = await getSession();

  return (
    <div className="p-4 md:p-6">
      <PageHeading title={t("title")} subtitle={t("subtitle")} />

      <div className="flex max-w-3xl flex-col gap-4">
        <Card>
          <CardContent className="p-5">
            <TwoFactorPanel initialEnabled={session?.user.twoFactorEnabled ?? false} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("sessionsTitle")}</CardTitle>
            <CardDescription>{t("sessionsBody")}</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">
              {session?.session.expiresAt
                ? new Date(session.session.expiresAt).toISOString().slice(0, 10)
                : "—"}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("dataTitle")}</CardTitle>
            <CardDescription>{t("dataBody")}</CardDescription>
          </CardHeader>
        </Card>
      </div>
    </div>
  );
}
