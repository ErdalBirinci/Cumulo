"use client";

import { Download } from "lucide-react";
import { useTranslations } from "next-intl";
import { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { getInstallPrompt, showInstallPrompt, subscribeInstallPrompt } from "@/lib/pwa-install";

/**
 * "Install app" button. It appears only after the browser fires `beforeinstallprompt` and stays
 * hidden on browsers that cannot install the app. The label collapses to the icon on small
 * screens; the accessible name stays the full text.
 */
export function InstallAppButton({ className }: { className?: string }) {
  const t = useTranslations("common");
  const promptEvent = useSyncExternalStore(subscribeInstallPrompt, getInstallPrompt, () => null);

  if (!promptEvent) return null;

  const label = t("installApp");

  return (
    <Button
      variant="ghost"
      size="sm"
      className={cn("px-2 sm:px-3", className)}
      onClick={() => {
        void showInstallPrompt();
      }}
      aria-label={label}
      title={label}
    >
      <Download aria-hidden="true" />
      <span className="hidden sm:inline">{label}</span>
    </Button>
  );
}
