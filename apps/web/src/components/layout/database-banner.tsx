import { DatabaseZap } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

/**
 * Shown when Postgres does not answer. Server-rendered; the reload button is a plain form button
 * so this stays usable even when client JavaScript fails.
 */
export function DatabaseBanner() {
  const t = useTranslations("health");

  return (
    <div
      role="alert"
      className="m-4 flex flex-col gap-3 rounded-lg border border-destructive/40 bg-destructive/10 p-4 sm:flex-row sm:items-center"
    >
      <DatabaseZap aria-hidden="true" className="size-5 shrink-0 text-destructive" />
      <div className="flex-1">
        <p className="text-sm font-semibold">{t("dbUnavailableTitle")}</p>
        <p className="text-sm text-muted-foreground">{t("dbUnavailableBody")}</p>
      </div>
      <form action="">
        <Button type="submit" variant="outline" size="sm">
          {t("retry")}
        </Button>
      </form>
    </div>
  );
}
