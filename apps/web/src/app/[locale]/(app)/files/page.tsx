import type { Metadata } from "next";
import { CloudCog, FolderOpen } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { EmptyState, PageHeading } from "@/components/layout/empty-state";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import { getSession } from "@/lib/session";
import { FileBrowser } from "@/features/files/file-browser";
import { listAccountOptions, listRootFiles, type AccountOption, type FileListItem } from "@/features/files/queries";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "nav" });
  return { title: t("allFiles") };
}

export default async function FilesPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ account?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { account: requestedAccount } = await searchParams;

  const session = await getSession();
  const t = await getTranslations("files");
  const tNav = await getTranslations("nav");

  let accounts: AccountOption[] = [];
  let files: FileListItem[] = [];
  let activeAccountId: string | null = null;
  if (session) {
    try {
      accounts = await listAccountOptions(session.user.id);
      // Ignore an account id that is not one of the caller's accounts.
      activeAccountId = accounts.find((entry) => entry.id === requestedAccount)?.id ?? null;
      if (accounts.length > 0) {
        files = await listRootFiles(session.user.id, activeAccountId);
      }
    } catch {
      // The app layout shows the database banner when Postgres is down.
      accounts = [];
      files = [];
    }
  }

  return (
    <div className="p-4 md:p-6">
      <PageHeading title={tNav("allFiles")} />

      {accounts.length === 0 ? (
        <EmptyState
          icon={<CloudCog aria-hidden="true" className="size-6" />}
          title={t("noCloudTitle")}
          body={t("noCloudBody")}
          action={
            <Link href="/settings/accounts" className={cn(buttonVariants())}>
              {t("noCloudAction")}
            </Link>
          }
        />
      ) : files.length === 0 ? (
        <EmptyState
          icon={<FolderOpen aria-hidden="true" className="size-6" />}
          title={t("noFilesTitle")}
          body={t("noFilesBody")}
          action={
            <Link href="/settings/accounts" className={cn(buttonVariants())}>
              {t("noFilesAction")}
            </Link>
          }
        />
      ) : (
        <FileBrowser accounts={accounts} files={files} activeAccountId={activeAccountId} />
      )}
    </div>
  );
}
