import {
  ArrowLeftRight,
  Clock,
  Copy,
  Files,
  HardDrive,
  History,
  Link2,
  Search,
  ShieldAlert,
  ShieldCheck,
  Star,
  Trash2,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

/**
 * Navigation shared by the desktop sidebar and the mobile menu.
 * Items that need indexed files are disabled until an account is connected.
 */
type NavItem = {
  key: string;
  href?: string;
  icon: typeof Files;
  disabled?: boolean;
};

const FILE_ITEMS: NavItem[] = [
  { key: "allFiles", href: "/files", icon: Files },
  { key: "recent", icon: Clock, disabled: true },
  { key: "favorites", icon: Star, disabled: true },
  { key: "trash", icon: Trash2, disabled: true },
];

const TOOL_ITEMS: NavItem[] = [
  { key: "search", href: "/search", icon: Search },
  { key: "storage", href: "/storage", icon: HardDrive },
  { key: "duplicates", href: "/duplicates", icon: Copy },
  { key: "transfers", href: "/transfers", icon: ArrowLeftRight },
];

const SETTINGS_ITEMS: NavItem[] = [
  { key: "accounts", href: "/settings/accounts", icon: Link2 },
  { key: "security", href: "/settings/security", icon: ShieldCheck },
  { key: "activity", href: "/settings/activity", icon: History },
  { key: "privacy", href: "/settings/privacy", icon: ShieldAlert },
];

export function AppNav({ layout }: { layout: "sidebar" | "menu" }) {
  const t = useTranslations("nav");
  const laterPhase = useTranslations("common")("laterPhase");

  const itemClass = cn(
    "flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors",
    "text-sidebar-foreground hover:bg-accent hover:text-accent-foreground",
  );

  function renderItems(items: NavItem[]) {
    return items.map((item) => {
      const Icon = item.icon;
      const label = t(item.key);
      if (item.disabled || !item.href) {
        return (
          <span
            key={item.key}
            aria-disabled="true"
            title={laterPhase}
            className={cn(itemClass, "cursor-not-allowed opacity-55 hover:bg-transparent")}
          >
            <Icon aria-hidden="true" className="size-4 shrink-0" />
            {label}
          </span>
        );
      }
      return (
        <Link key={item.key} href={item.href} className={itemClass}>
          <Icon aria-hidden="true" className="size-4 shrink-0" />
          {label}
        </Link>
      );
    });
  }

  return (
    <div className={cn("flex flex-col gap-1", layout === "menu" && "p-2")}>
      <ul className="flex flex-col gap-1">{renderItems(FILE_ITEMS)}</ul>
      <div className="my-2 h-px bg-sidebar-border" />
      <ul className="flex flex-col gap-1">{renderItems(TOOL_ITEMS)}</ul>
      <div className="my-2 h-px bg-sidebar-border" />
      <ul className="flex flex-col gap-1">{renderItems(SETTINGS_ITEMS)}</ul>
    </div>
  );
}
