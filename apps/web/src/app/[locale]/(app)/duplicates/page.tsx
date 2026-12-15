import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeading } from "@/components/layout/empty-state";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { findDuplicateGroups, type DuplicateGroup } from "@/features/files/duplicates";
import { formatBytes } from "@/lib/format";
import { PROVIDER_CATALOG } from "@/lib/provider-catalog";
import { getSession } from "@/lib/session";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "nav" });
  return { title: t("duplicates") };
}

function providerName(provider: string): string {
  return PROVIDER_CATALOG.find((entry) => entry.key === provider)?.name ?? provider;
}

function providerAccent(provider: string): string {
  return PROVIDER_CATALOG.find((entry) => entry.key === provider)?.accentClass ?? "";
}

export default async function DuplicatesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("duplicates");
  const tNav = await getTranslations("nav");
  const session = await getSession();

  let groups: DuplicateGroup[] = [];
  if (session) {
    try {
      groups = await findDuplicateGroups(session.user.id);
    } catch {
      // The app layout shows the database banner when Postgres is down.
      groups = [];
    }
  }

  return (
    <div className="p-4 md:p-6">
      <PageHeading title={tNav("duplicates")} subtitle={t("subtitle")} />

      {groups.length === 0 ? (
        <p className="max-w-4xl rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
          {t("noResults")}
        </p>
      ) : (
        <div className="flex max-w-4xl flex-col gap-3">
          <p className="text-sm text-muted-foreground">{t("groups", { count: groups.length })}</p>
          <ul className="flex flex-col gap-3">
            {groups.map((group) => (
              <li key={`${group.name}-${group.sizeBytes}`}>
                <Card>
                  <CardContent className="flex flex-col gap-2 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="min-w-0 truncate text-sm font-medium" title={group.name}>
                        {group.name}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {formatBytes(group.sizeBytes)} · {t("copies", { count: group.copies.length })}
                      </p>
                    </div>
                    <ul className="flex flex-col gap-1">
                      {group.copies.map((copy) => (
                        <li
                          key={copy.id}
                          className="flex items-center justify-between gap-3 text-xs text-muted-foreground"
                        >
                          <span className="min-w-0 truncate" title={copy.path ?? undefined}>
                            {copy.accountName}
                            {copy.path ? ` · ${copy.path}` : ""}
                          </span>
                          <Badge className={providerAccent(copy.provider)}>
                            {providerName(copy.provider)}
                          </Badge>
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
