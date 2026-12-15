import type { Metadata } from "next";
import { CheckCircle2, Plus, RefreshCw, Unplug } from "lucide-react";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeading } from "@/components/layout/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { prisma } from "@cumulo/db";
import { cn } from "@/lib/utils";
import { getSession } from "@/lib/session";
import { PROVIDER_CATALOG } from "@/lib/provider-catalog";
import { getStorageProvider } from "@/lib/providers";
import { deleteIndexAction, disconnectAccountAction, syncAccountAction } from "@/features/accounts/actions";
import { SyncProgress } from "@/features/accounts/sync-progress";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "accounts" });
  return { title: t("title") };
}

interface ConnectedAccount {
  id: string;
  provider: string;
  displayName: string;
  email: string | null;
  status: string;
  lastFullSyncAt: Date | null;
  fileCount: number;
  /** Newest sync run, used to show progress while a large walk is paused or running. */
  lastRunStatus: string | null;
  lastRunFilesSeen: number;
}

/** Reads the caller's connected accounts with their indexed file counts. Always scoped by userId. */
async function loadAccounts(userId: string): Promise<ConnectedAccount[]> {
  try {
    const rows = await prisma.cloudAccount.findMany({
      where: { userId },
      select: {
        id: true,
        provider: true,
        displayName: true,
        email: true,
        status: true,
        lastFullSyncAt: true,
        _count: { select: { files: true } },
      },
      orderBy: { createdAt: "asc" },
      take: 50,
    });

    const runs = await prisma.syncRun.findMany({
      where: { userId, accountId: { in: rows.map((row) => row.id) } },
      orderBy: { createdAt: "desc" },
      distinct: ["accountId"],
      select: { accountId: true, status: true, filesSeen: true },
    });
    const lastRun = new Map(runs.map((run) => [run.accountId, run]));

    return rows.map((row) => ({
      ...row,
      fileCount: row._count.files,
      lastRunStatus: lastRun.get(row.id)?.status ?? null,
      lastRunFilesSeen: lastRun.get(row.id)?.filesSeen ?? 0,
    }));
  } catch {
    // Database unavailable: the layout shows a banner, the page shows an empty list.
    return [];
  }
}

const STATUS_LABEL_KEY: Record<string, string> = {
  ACTIVE: "statusActive",
  REAUTH_REQUIRED: "statusReauth",
  ERROR: "statusError",
};

function errorMessageKey(reason: string): string {
  switch (reason) {
    case "denied":
      return "errorDenied";
    case "state":
      return "errorState";
    case "provider":
      return "errorProvider";
    case "config":
      return "errorConfig";
    case "account":
      return "errorAccount";
    default:
      return "errorGeneric";
  }
}

function providerName(key: string): string {
  return PROVIDER_CATALOG.find((entry) => entry.key === key)?.name ?? key;
}

export default async function AccountsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{
    connected?: string;
    reconnected?: string;
    disconnected?: string;
    indexDeleted?: string;
    error?: string;
  }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const query = await searchParams;

  const session = await getSession();
  const accounts = session ? await loadAccounts(session.user.id) : [];

  const t = await getTranslations("accounts");
  const format = await getFormatter();

  let banner: { tone: "ok" | "error"; text: string } | null = null;
  if (query.connected) {
    banner = { tone: "ok", text: t("connectedBanner") };
  } else if (query.reconnected) {
    banner = { tone: "ok", text: t("reconnectedBanner") };
  } else if (query.disconnected) {
    banner = { tone: "ok", text: t("disconnectedBanner") };
  } else if (query.indexDeleted !== undefined) {
    const count = Number.parseInt(query.indexDeleted, 10);
    banner = { tone: "ok", text: t("indexDeletedBanner", { count: Number.isFinite(count) ? count : 0 }) };
  } else if (query.error) {
    banner = { tone: "error", text: t(errorMessageKey(query.error)) };
  }

  return (
    <div className="p-4 md:p-6">
      <PageHeading title={t("title")} subtitle={t("subtitle")} />

      {banner ? (
        <div
          role={banner.tone === "error" ? "alert" : "status"}
          className={cn(
            "mb-6 max-w-4xl rounded-lg border p-4 text-sm",
            banner.tone === "error"
              ? "border-destructive/40 bg-destructive/10"
              : "border-primary/40 bg-primary/10",
          )}
        >
          {banner.text}
        </div>
      ) : null}

      <section aria-labelledby="connected-heading" className="mb-8 max-w-4xl">
        <h2
          id="connected-heading"
          className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground"
        >
          {t("title")}
        </h2>
        {accounts.length === 0 ? (
          <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
            {t("emptyState")}
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {accounts.map((account) => (
              <li key={account.id}>
                <Card>
                  <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
                    <CheckCircle2 aria-hidden="true" className="hidden size-5 shrink-0 text-primary sm:block" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{account.displayName}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {account.email ?? providerName(account.provider)}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {t("fileCount", { count: account.fileCount })}
                      </p>
                      {account.lastRunStatus === "RUNNING" || account.lastRunStatus === "QUEUED" ? (
                        <SyncProgress
                          accountId={account.id}
                          initialCount={account.lastRunFilesSeen}
                        />
                      ) : (
                        <p className="mt-1 text-xs text-muted-foreground">
                          {account.lastRunStatus === "PARTIAL"
                            ? t("syncPartial", { count: account.lastRunFilesSeen })
                            : account.lastRunStatus === "FAILED"
                              ? t("syncFailed")
                              : account.lastFullSyncAt
                                ? t("lastSync", {
                                    date: format.dateTime(account.lastFullSyncAt, {
                                      dateStyle: "medium",
                                      timeStyle: "short",
                                    }),
                                  })
                                : t("neverSynced")}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge>{providerName(account.provider)}</Badge>
                      <Badge className={account.status === "ACTIVE" ? "text-primary" : "text-destructive"}>
                        {t(STATUS_LABEL_KEY[account.status] ?? "statusError")}
                      </Badge>
                      {account.status === "REAUTH_REQUIRED" ? (
                        /* Repairs this row in place: same id, same indexed files. */
                        <a
                          href={`/api/accounts/reconnect/${account.id}`}
                          className={cn(buttonVariants({ size: "sm" }))}
                        >
                          <RefreshCw aria-hidden="true" />
                          {t("reconnect")}
                        </a>
                      ) : null}
                      <form action={syncAccountAction}>
                        <input type="hidden" name="accountId" value={account.id} />
                        <input type="hidden" name="locale" value={locale} />
                        <Button type="submit" variant="outline" size="sm">
                          <RefreshCw aria-hidden="true" />
                          {t("syncNow")}
                        </Button>
                      </form>
                      <form action={disconnectAccountAction}>
                        <input type="hidden" name="accountId" value={account.id} />
                        <input type="hidden" name="locale" value={locale} />
                        <Button type="submit" variant="outline" size="sm">
                          <Unplug aria-hidden="true" />
                          {t("disconnect")}
                        </Button>
                      </form>
                    </div>
                  </CardContent>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="providers-heading">
        <h2
          id="providers-heading"
          className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground"
        >
          {t("connect")}
        </h2>
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {PROVIDER_CATALOG.map((provider) => {
            // A provider can be connected only when it has an adapter and that adapter has credentials.
            const status = provider.status;
            const ready = status === "supported" && getStorageProvider(provider.key) !== null;
            return (
              <li key={provider.key}>
                <Card className="h-full">
                  <CardHeader>
                    <div className="flex items-center justify-between gap-2">
                      <CardTitle>{provider.name}</CardTitle>
                      <span className={`text-xs font-medium ${provider.accentClass}`}>
                        {t(`catalog.${provider.key}.accountType`)}
                      </span>
                    </div>
                    <CardDescription>
                      {t("permissionLabel")}: {t(`catalog.${provider.key}.permissionSummary`)}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      {status === "supported" ? (
                        <Badge className={ready ? "text-primary" : "text-muted-foreground"}>
                          {ready ? t("configured") : t("notConfigured")}
                        </Badge>
                      ) : (
                        /* No adapter yet: say why, and offer no button that cannot work. */
                        <Badge className="text-muted-foreground">
                          {status === "planned" ? t("statusPlanned") : t("statusUnavailable")}
                        </Badge>
                      )}
                    </div>
                    {status !== "supported" ? (
                      <p className="text-xs text-muted-foreground">
                        {t(`providerNote.${provider.key}`)}
                      </p>
                    ) : ready ? (
                      <>
                        <a href={`/api/accounts/connect/${provider.key}`} className={cn(buttonVariants())}>
                          <Plus aria-hidden="true" />
                          {t("connect")}
                        </a>
                        <p className="text-xs text-muted-foreground">{t("connectHint")}</p>
                      </>
                    ) : (
                      <>
                        <Button disabled title={t("configuredHint")}>
                          <Plus aria-hidden="true" />
                          {t("connect")}
                        </Button>
                        <p className="text-xs text-muted-foreground">{t("configuredHint")}</p>
                      </>
                    )}
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="index-heading" className="mt-10 max-w-4xl">
        <h2
          id="index-heading"
          className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground"
        >
          {t("indexTitle")}
        </h2>
        <Card>
          <CardContent className="flex flex-col gap-3 p-4">
            <p className="text-sm text-muted-foreground">{t("indexBody")}</p>
            <details className="text-sm">
              <summary className="cursor-pointer text-destructive">{t("indexDelete")}</summary>
              <form action={deleteIndexAction} className="mt-3 flex flex-col gap-2">
                <input type="hidden" name="locale" value={locale} />
                <p className="text-xs text-muted-foreground">{t("indexConfirm")}</p>
                <Button type="submit" variant="destructive" size="sm" className="self-start">
                  {t("indexDeleteConfirm")}
                </Button>
              </form>
            </details>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
