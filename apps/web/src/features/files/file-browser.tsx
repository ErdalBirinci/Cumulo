import { FileText, Folder } from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import { formatBytes } from "@/lib/format";
import { PROVIDER_CATALOG } from "@/lib/provider-catalog";
import type { AccountOption, FileListItem } from "./queries";

/**
 * Read-only unified file browser: one list across every connected account, with account filter
 * chips and a provider badge on each row.
 */

function providerLabel(provider: string): string {
  return PROVIDER_CATALOG.find((entry) => entry.key === provider)?.name ?? provider;
}

function providerAccent(provider: string): string {
  return PROVIDER_CATALOG.find((entry) => entry.key === provider)?.accentClass ?? "";
}

const chipBase =
  "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors";

export async function FileBrowser({
  accounts,
  files,
  activeAccountId,
}: {
  accounts: AccountOption[];
  files: FileListItem[];
  activeAccountId: string | null;
}) {
  const t = await getTranslations("files");
  const tNav = await getTranslations("nav");
  const format = await getFormatter();

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t("filterLabel")}>
        <Link
          href="/files"
          aria-current={activeAccountId === null ? "page" : undefined}
          className={cn(
            chipBase,
            activeAccountId === null
              ? "border-primary bg-primary/10 text-foreground"
              : "border-border text-muted-foreground hover:bg-secondary",
          )}
        >
          {t("filterAll")}
        </Link>
        {accounts.map((account) => (
          <Link
            key={account.id}
            href={{ pathname: "/files", query: { account: account.id } }}
            aria-current={activeAccountId === account.id ? "page" : undefined}
            className={cn(
              chipBase,
              activeAccountId === account.id
                ? "border-primary bg-primary/10 text-foreground"
                : "border-border text-muted-foreground hover:bg-secondary",
            )}
          >
            {account.displayName}
          </Link>
        ))}
      </div>

      {files.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
          {t("emptyFolder")}
        </p>
      ) : (
        <ul className="divide-y rounded-lg border bg-card" aria-label={tNav("allFiles")}>
          {files.map((file) => (
            <li
              key={file.id}
              className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-4 py-3 sm:grid-cols-[1fr_9rem_6rem_10rem]"
            >
              <div className="flex min-w-0 items-center gap-3">
                {file.isFolder ? (
                  <Folder aria-hidden="true" className="size-4 shrink-0 text-amber-600 dark:text-amber-400" />
                ) : (
                  <FileText aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                )}
                <span className="truncate text-sm" title={file.name}>
                  {file.name}
                </span>
              </div>

              <div className="col-start-2 row-start-1 sm:col-start-auto sm:row-start-auto">
                <Badge className={providerAccent(file.provider)}>{providerLabel(file.provider)}</Badge>
              </div>

              <div className="col-start-1 row-start-2 text-xs text-muted-foreground sm:col-start-auto sm:row-start-auto sm:text-right sm:text-sm">
                {file.isFolder ? "—" : formatBytes(file.sizeBytes)}
              </div>

              <div className="col-start-2 row-start-2 text-right text-xs text-muted-foreground sm:col-start-auto sm:row-start-auto sm:text-sm">
                {file.modifiedAt
                  ? format.dateTime(file.modifiedAt, { dateStyle: "medium" })
                  : "—"}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
