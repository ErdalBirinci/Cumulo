import { createNavigation } from "next-intl/navigation";
import { routing } from "./routing";

/**
 * Locale-aware navigation helpers. Always import Link, redirect and useRouter from here so the
 * active locale prefix is preserved without repeating it at each call site.
 */
export const { Link, redirect, usePathname, useRouter, getPathname } = createNavigation(routing);
