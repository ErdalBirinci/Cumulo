"use client";

import { ChevronDown, LogOut } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { useRouter } from "@/i18n/navigation";

/** Account menu. Uses <details> so it works with the keyboard and without extra JavaScript. */
export function UserMenu({ name, email }: { name: string | null; email: string }) {
  const t = useTranslations("common");
  const tTopbar = useTranslations("topbar");
  const router = useRouter();
  const [pending, setPending] = useState(false);

  const initials = (name ?? email)
    .split(/[\s@._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");

  async function signOut() {
    setPending(true);
    try {
      await authClient.signOut();
      router.push("/login");
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <details className="group relative">
      <summary
        className="flex cursor-pointer list-none items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-secondary [&::-webkit-details-marker]:hidden"
        aria-label={tTopbar("accountMenu")}
      >
        <span className="grid size-8 place-items-center rounded-full bg-primary/15 text-xs font-semibold text-primary">
          {initials || "C"}
        </span>
        <span className="hidden max-w-32 truncate sm:block">{name ?? email}</span>
        <ChevronDown aria-hidden="true" className="size-4 text-muted-foreground" />
      </summary>

      <div className="absolute right-0 z-50 mt-2 w-64 rounded-md border bg-popover p-2 text-popover-foreground shadow-lg">
        <div className="px-2 py-1.5">
          <p className="truncate text-sm font-medium">{name ?? email}</p>
          <p className="truncate text-xs text-muted-foreground">{email}</p>
        </div>
        <div className="my-1 h-px bg-border" />
        <button
          type="button"
          onClick={signOut}
          disabled={pending}
          className="flex w-full items-center gap-2 rounded-sm px-2 py-2 text-left text-sm hover:bg-secondary disabled:opacity-50"
        >
          <LogOut aria-hidden="true" className="size-4" />
          {t("signOut")}
        </button>
      </div>
    </details>
  );
}
