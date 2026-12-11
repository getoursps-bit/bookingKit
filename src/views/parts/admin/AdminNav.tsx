"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { serviceIcon } from "@/brand";
import { Icon, type IconName } from "@/views/parts/ui/Icon";
import { useI18n } from "@/i18n/client";
import type { MessageKey } from "@/i18n/t";
import { LanguageSwitch } from "./LanguageSwitch";

/** Each section with the permission it needs (src/core/platform/staff/permissions.ts); the page itself checks it again. */
const LINKS: { href: string; key: MessageKey; icon: IconName; permission: string }[] = [
  { href: "/admin", key: "admin.nav.today", icon: "home", permission: "bookings.view" },
  { href: "/admin/calendar", key: "admin.nav.calendar", icon: "calendar", permission: "bookings.view" },
  { href: "/admin/bookings", key: "admin.nav.bookings", icon: "list", permission: "bookings.view" },
  { href: "/admin/inbox", key: "admin.nav.inbox", icon: "bell", permission: "bookings.view" },
  { href: "/admin/customers", key: "admin.nav.customers", icon: "user", permission: "customers.view" },
  { href: "/admin/stats", key: "admin.nav.stats", icon: "chart", permission: "stats.view" },
  { href: "/admin/catalog", key: "admin.nav.catalog", icon: serviceIcon, permission: "content.edit" },
  { href: "/admin/hours", key: "admin.nav.hours", icon: "clock", permission: "hours.edit" },
  { href: "/admin/staff", key: "admin.nav.staff", icon: "team", permission: "staff.manage" },
  { href: "/admin/settings", key: "admin.nav.settings", icon: "settings", permission: "settings.edit" },
];

/**
 * The admin sections: a scrolling row on phones, a column on wide screens.
 * `extra` are the screens extensions bring, after "today". `allowed` is what
 * the signed-in staff member may do; sections that need more are left out.
 */
export function AdminNav({
  extra = [],
  allowed,
}: {
  extra?: { href: string; label: string; icon: string; permission: string }[];
  allowed: readonly string[];
}) {
  const pathname = usePathname();
  const { t, locale } = useI18n();
  return (
    <nav aria-label={t("admin.navLabel")}>
      <ul className="flex gap-1 overflow-x-auto pb-1 md:flex-col md:overflow-visible">
        {[
          LINKS[0]!,
          ...extra.map((link) => ({
            href: link.href,
            icon: link.icon as IconName,
            label: link.label,
            permission: link.permission,
          })),
          ...LINKS.slice(1),
        ]
          .filter((link) => allowed.includes(link.permission))
          .map((link) => {
            const current = link.href === "/admin" ? pathname === "/admin" : pathname.startsWith(link.href);
            return (
              <li key={link.href} className="shrink-0">
                <Link
                  href={link.href}
                  aria-current={current ? "page" : undefined}
                  className={`flex min-h-11 items-center gap-2 rounded-full px-4 font-semibold transition-colors md:rounded-xl ${
                    current ? "bg-brand text-brand-ink" : "hover:bg-brand-soft"
                  }`}
                >
                  <Icon name={link.icon} size={18} />
                  {"key" in link ? t(link.key) : link.label}
                </Link>
              </li>
            );
          })}
        <li className="shrink-0 self-center px-4 md:self-start md:pt-2">
          <LanguageSwitch locale={locale} back={pathname} />
        </li>
      </ul>
    </nav>
  );
}
