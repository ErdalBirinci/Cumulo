import type { Metadata } from "next";
import { Download, ShieldAlert } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeading } from "@/components/layout/empty-state";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { deleteAccountAction } from "@/features/privacy/actions";
import { getSession } from "@/lib/session";
import { cn } from "@/lib/utils";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "privacy" });
  return { title: t("title") };
}

export default async function PrivacyPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { error } = await searchParams;
  const t = await getTranslations("privacy");
  const session = await getSession();

  return (
    <div className="p-4 md:p-6">
      <PageHeading title={t("title")} subtitle={t("subtitle")} />

      <div className="flex max-w-3xl flex-col gap-4">
        {error ? (
          <p role="alert" className="rounded-md border border-destructive/40 px-3 py-2 text-sm text-destructive">
            {error === "confirm" ? t("confirmMismatch") : t("failed")}
          </p>
        ) : null}

        <Card>
          <CardHeader>
            <CardTitle>{t("exportTitle")}</CardTitle>
            <CardDescription>{t("exportBody")}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <a
              href="/api/privacy/export"
              className={cn(buttonVariants({ variant: "outline" }), "self-start")}
            >
              <Download aria-hidden="true" />
              {t("exportButton")}
            </a>
            <p className="text-xs text-muted-foreground">{t("exportNote")}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("deleteTitle")}</CardTitle>
            <CardDescription>{t("deleteBody")}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <p className="text-xs text-muted-foreground">{t("deleteWarn")}</p>
            <details>
              <summary className="cursor-pointer text-sm text-destructive">{t("deleteSummary")}</summary>
              <form action={deleteAccountAction} className="mt-3 flex flex-col gap-2">
                <input type="hidden" name="locale" value={locale} />
                <Label htmlFor="privacy-confirm">{t("confirmLabel")}</Label>
                <Input
                  id="privacy-confirm"
                  name="confirm"
                  autoComplete="off"
                  placeholder="DELETE"
                  aria-describedby="privacy-confirm-hint"
                  required
                />
                <p id="privacy-confirm-hint" className="text-xs text-muted-foreground">
                  {t("confirmHint")}
                </p>
                <Button type="submit" variant="destructive" className="self-start" disabled={!session}>
                  <ShieldAlert aria-hidden="true" />
                  {t("deleteButton")}
                </Button>
              </form>
            </details>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
