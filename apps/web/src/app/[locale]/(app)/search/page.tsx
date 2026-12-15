import type { Metadata } from "next";
import { SearchX } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { EmptyState, PageHeading } from "@/components/layout/empty-state";
import { getSession } from "@/lib/session";
import { PROVIDER_CATALOG } from "@/lib/provider-catalog";
import { SearchResults } from "@/features/files/search-results";
import { MIN_SEARCH_LENGTH, searchFiles, type SearchResultItem } from "@/features/files/search";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "nav" });
  return { title: t("search") };
}

function parsePage(raw: string | undefined): number {
  const value = Number.parseInt(raw ?? "1", 10);
  return Number.isFinite(value) && value > 0 ? value : 1;
}

export default async function SearchPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ q?: string; provider?: string; type?: string; page?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { q, provider: rawProvider, type: rawType, page: rawPage } = await searchParams;
  const query = (q ?? "").trim();
  // Unknown filter values are ignored, never passed to the query.
  const provider = PROVIDER_CATALOG.some((entry) => entry.key === rawProvider) ? rawProvider : undefined;
  const kind = rawType === "file" || rawType === "folder" ? rawType : undefined;
  const page = parsePage(rawPage);

  const t = await getTranslations("search");
  const tNav = await getTranslations("nav");
  const session = await getSession();

  let results: SearchResultItem[] = [];
  let hasMore = false;
  if (session && query.length >= MIN_SEARCH_LENGTH) {
    try {
      const result = await searchFiles(session.user.id, query, { provider, kind, page });
      results = result.items;
      hasMore = result.hasMore;
    } catch {
      // The app layout shows the database banner when Postgres is down.
      results = [];
    }
  }

  const searched = query.length >= MIN_SEARCH_LENGTH;

  return (
    <div className="p-4 md:p-6">
      <PageHeading title={tNav("search")} subtitle={query ? `“${query}”` : t("subtitle")} />

      {!searched ? (
        <EmptyState
          icon={<SearchX aria-hidden="true" className="size-6" />}
          title={t("emptyTitle")}
          body={t("emptyBody")}
        />
      ) : session ? (
        <SearchResults
          results={results}
          query={query}
          provider={provider}
          kind={kind}
          page={page}
          hasMore={hasMore}
        />
      ) : null}
    </div>
  );
}
