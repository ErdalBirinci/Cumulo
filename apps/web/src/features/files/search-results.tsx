import { FileText, Folder } from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import { formatBytes } from "@/lib/format";
import { PROVIDER_CATALOG } from "@/lib/provider-catalog";
import type { SearchResultItem } from "./search";

/**
 * Results of a cross-account search: one row per file, with the account and provider that hold it.
 * A result row is not a link yet; opening a file needs a provider-specific URL that Phase 4 adds.
 * Provider and type chips narrow the same query; the pager walks through the matching rows.
 */

function providerName(provider: string): string {
  return PROVIDER_CATALOG.find((entry) => entry.key === provider)?.name ?? provider;
}

function providerAccent(provider: string): string {
  return PROVIDER_CATALOG.find((entry) => entry.key === provider)?.accentClass ?? "";
}

const chipBase =
  "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors";
const chipActive = "border-primary bg-primary/10 text-foreground";
const chipIdle = "border-border text-muted-foreground hover:bg-secondary";

export async function SearchResults({
  results,
  query,
  provider,
  kind,
  page,
  hasMore,
}: {
  results: SearchResultItem[];
  query: string;
  provider?: string;
  kind?: "file" | "folder";
  page: number;
  hasMore: boolean;
}) {
  const t = await getTranslations("search");
  const format = await getFormatter();

  const providers = PROVIDER_CATALOG.filter((entry) => entry.status === "supported");

  function href(next: { provider?: string; type?: "file" | "folder"; page?: number }) {
    const params: Record<string, string> = { q: query };
    const nextProvider = "provider" in next ? next.provider : provider;
    const nextType = "type" in next ? next.type : kind;
    const nextPage = next.page ?? 1;
    if (nextProvider) params.provider = nextProvider;
    if (nextType) params.type = nextType;
    if (nextPage > 1) params.page = String(nextPage);
    return { pathname: "/search", query: params };
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2" role="group" aria-label={t("filtersLabel")}>
        <Link
          href={href({ provider: undefined })}
          aria-current={!provider ? "page" : undefined}
          className={cn(chipBase, !provider ? chipActive : chipIdle)}
        >
          {t("allProviders")}
        </Link>
        {providers.map((entry) => (
          <Link
            key={entry.key}
            href={href({ provider: entry.key })}
            aria-current={provider === entry.key ? "page" : undefined}
            className={cn(chipBase, provider === entry.key ? chipActive : chipIdle)}
          >
            {entry.name}
          </Link>
        ))}
        <span aria-hidden="true" className="w-px bg-border" />
        <Link
          href={href({ type: undefined })}
          aria-current={!kind ? "page" : undefined}
          className={cn(chipBase, !kind ? chipActive : chipIdle)}
        >
          {t("typeAll")}
        </Link>
        <Link
          href={href({ type: "file" })}
          aria-current={kind === "file" ? "page" : undefined}
          className={cn(chipBase, kind === "file" ? chipActive : chipIdle)}
        >
          {t("typeFiles")}
        </Link>
        <Link
          href={href({ type: "folder" })}
          aria-current={kind === "folder" ? "page" : undefined}
          className={cn(chipBase, kind === "folder" ? chipActive : chipIdle)}
        >
          {t("typeFolders")}
        </Link>
      </div>

      {results.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
          {t("noResults", { query })}
        </p>
      ) : (
        <>
          <ul className="divide-y rounded-lg border bg-card">
            {results.map((file) => (
              <li
                key={file.id}
                className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-4 py-3 sm:grid-cols-[1fr_10rem_9rem]"
              >
                <div className="flex min-w-0 items-center gap-3">
                  {file.isFolder ? (
                    <Folder aria-hidden="true" className="size-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  ) : (
                    <FileText aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-sm" title={file.name}>
                      {file.name}
                    </p>
                    <p className="truncate text-xs text-muted-foreground" title={file.path ?? undefined}>
                      {file.accountName}
                      {file.path ? ` · ${file.path}` : ""}
                    </p>
                  </div>
                </div>

                <div className="col-start-2 row-start-1 sm:col-start-auto sm:row-start-auto">
                  <Badge className={providerAccent(file.provider)}>{providerName(file.provider)}</Badge>
                </div>

                <div className="col-start-2 row-start-2 text-right text-xs text-muted-foreground sm:col-start-auto sm:row-start-auto sm:text-sm">
                  {file.isFolder ? "—" : formatBytes(file.sizeBytes)}
                  {file.modifiedAt ? ` · ${format.dateTime(file.modifiedAt, { dateStyle: "medium" })}` : ""}
                </div>
              </li>
            ))}
          </ul>

          {page > 1 || hasMore ? (
            <nav className="flex items-center justify-between gap-3 text-sm" aria-label={t("pagerLabel")}>
              {page > 1 ? (
                <Link href={href({ page: page - 1 })} className="text-primary underline-offset-4 hover:underline">
                  {t("prev")}
                </Link>
              ) : (
                <span />
              )}
              <span className="text-xs text-muted-foreground">{t("pageInfo", { page })}</span>
              {hasMore ? (
                <Link href={href({ page: page + 1 })} className="text-primary underline-offset-4 hover:underline">
                  {t("next")}
                </Link>
              ) : (
                <span />
              )}
            </nav>
          ) : null}
        </>
      )}
    </div>
  );
}
