"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { useRouter } from "@/i18n/navigation";

/**
 * Live progress for a running sync. Polls the status route while the run is QUEUED or RUNNING,
 * shows how many files the run has seen so far, and refreshes the page once when the run ends so
 * the server-rendered text takes over (finished, paused, or failed).
 */

const POLL_INTERVAL_MS = 1_500;

interface SyncStatus {
  status: string | null;
  filesSeen: number;
}

export function SyncProgress({
  accountId,
  initialCount,
}: {
  accountId: string;
  initialCount: number;
}) {
  const t = useTranslations("accounts");
  const router = useRouter();
  const [count, setCount] = useState(initialCount);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function poll(): Promise<void> {
      try {
        const response = await fetch(
          `/api/accounts/sync-status?accountId=${encodeURIComponent(accountId)}`,
          { cache: "no-store" },
        );
        if (response.ok) {
          const data = (await response.json()) as SyncStatus;
          if (stopped) return;
          if (data.filesSeen > 0) setCount(data.filesSeen);
          if (data.status !== "QUEUED" && data.status !== "RUNNING") {
            router.refresh();
            return;
          }
        }
      } catch {
        // A failed poll is not fatal: keep polling until the run ends.
      }
      if (!stopped) timer = setTimeout(() => void poll(), POLL_INTERVAL_MS);
    }

    timer = setTimeout(() => void poll(), 800);
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, [accountId, router]);

  return (
    <div className="mt-2 flex max-w-64 flex-col gap-1" role="status" aria-live="polite">
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
        <div className="animate-sync-bar h-full w-1/3 rounded-full bg-primary" />
      </div>
      <p className="text-xs text-muted-foreground">{t("syncProgress", { count })}</p>
    </div>
  );
}
