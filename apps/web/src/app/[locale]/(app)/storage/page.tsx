import type { Metadata } from "next";
import { PieChart } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { EmptyState, PageHeading } from "@/components/layout/empty-state";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "nav" });
  return { title: t("storage") };
}

export default async function StoragePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("empty");
  const tNav = await getTranslations("nav");

  return (
    <div className="p-4 md:p-6">
      <PageHeading title={tNav("storage")} />
      <EmptyState
        icon={<PieChart aria-hidden="true" className="size-6" />}
        title={t("storageTitle")}
        body={t("storageBody")}
      />
    </div>
  );
}
