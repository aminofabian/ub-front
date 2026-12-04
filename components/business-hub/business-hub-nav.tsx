"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  CreditCard,
  Settings,
  SlidersHorizontal,
  Users,
  Warehouse,
  type LucideIcon,
} from "lucide-react";

import { useDashboard } from "@/components/dashboard-provider";
import { sellsGoodsBusiness } from "@/lib/business-store-type";
import { APP_ROUTES } from "@/lib/config";
import { hasPermission, Permission } from "@/lib/permissions";
import { IS_DESKTOP } from "@/lib/runtime";
import { cn } from "@/lib/utils";

export type BusinessHubTab = {
  href: string;
  label: string;
  hint: string;
  icon: LucideIcon;
  match: (pathname: string) => boolean;
};

export const BUSINESS_HUB_TABS: BusinessHubTab[] = [
  {
    href: APP_ROUTES.business,
    label: "Today",
    hint: "Takings & till",
    icon: Activity,
    match: (p) =>
      p === APP_ROUTES.business || p.startsWith(`${APP_ROUTES.business}?`),
  },
  {
    href: APP_ROUTES.businessSettings,
    label: "Settings",
    hint: "Profile & storefront",
    icon: Settings,
    match: (p) => p.startsWith(APP_ROUTES.businessSettings),
  },
  {
    href: APP_ROUTES.paymentsSettings,
    label: "Payments",
    hint: "Gateways & payouts",
    icon: CreditCard,
    match: (p) => p.startsWith("/payments"),
  },
  {
    href: APP_ROUTES.businessConfiguration,
    label: "Configuration",
    hint: "How the shop runs",
    icon: SlidersHorizontal,
    match: (p) =>
      p.startsWith(APP_ROUTES.businessConfiguration) ||
      p.startsWith(APP_ROUTES.businessBranding) ||
      p.startsWith(APP_ROUTES.businessThemes) ||
      p.startsWith(APP_ROUTES.businessMobile) ||
      p.startsWith(APP_ROUTES.businessDomains),
  },
  {
    href: APP_ROUTES.store,
    label: "Store",
    hint: "Store room",
    icon: Warehouse,
    match: (p) =>
      p === APP_ROUTES.store || p.startsWith(`${APP_ROUTES.store}/`),
  },
  {
    href: APP_ROUTES.users,
    label: "Users",
    hint: "Staff & access",
    icon: Users,
    match: (p) => p.startsWith(APP_ROUTES.users),
  },
];

/**
 * The hub pages this person can actually open, mirroring the sidebar's gates in app-shell:
 * Settings and Configuration need the settings permission, Payments is cloud-only and needs the
 * gateways permission, the store room needs a shop that sells goods, Users needs the user list.
 */
export function useVisibleHubTabs(): BusinessHubTab[] {
  const { me, business, canManageBusinessSettings, canListUsers } = useDashboard();
  return BUSINESS_HUB_TABS.filter((tab) => {
    switch (tab.href) {
      case APP_ROUTES.businessSettings:
      case APP_ROUTES.businessConfiguration:
        return canManageBusinessSettings;
      case APP_ROUTES.paymentsSettings:
        return !IS_DESKTOP && hasPermission(me?.permissions, Permission.PaymentsGatewaysRead);
      case APP_ROUTES.store:
        return (
          (IS_DESKTOP || sellsGoodsBusiness(business)) &&
          hasPermission(me?.permissions, Permission.CatalogItemsRead)
        );
      case APP_ROUTES.users:
        return canListUsers;
      default:
        return true;
    }
  });
}

/** Resolve a hub page's display copy, honouring the first-run rename of Today. */
export function hubTabCopy(tab: BusinessHubTab, setupHome: boolean) {
  const isHome = tab.href === APP_ROUTES.business;
  if (!isHome || !setupHome) return tab;
  return {
    ...tab,
    label: "Shop",
    hint: "Open the floor",
  };
}

/**
 * Tablet and up: the hub's pages as a horizontal strip. Phones reach the same
 * pages through the identity row's menu, so this never renders below `sm`.
 */
export function BusinessHubNav({
  className,
  setupHome = false,
}: {
  className?: string;
  setupHome?: boolean;
}) {
  const pathname = usePathname();
  // The layout always draws this strip's frame, so Pulse stays even when it is the only page.
  const tabs = useVisibleHubTabs();

  return (
    <nav
      className={cn(
        "flex gap-0.5 overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
        className,
      )}
      aria-label="Your shop pages"
    >
      {tabs.map((tab) => {
        const copy = hubTabCopy(tab, setupHome);
        const active = tab.match(pathname);
        const Icon = tab.icon;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            title={copy.hint}
            aria-current={active ? "page" : undefined}
            className={cn(
              "group relative flex h-11 flex-none items-center gap-2 px-3.5 transition-colors",
              "border-b-2 border-transparent",
              active
                ? "border-[var(--hub-accent,#1D4B3B)] text-[var(--hub-ink,#121A16)]"
                : "text-[color-mix(in_srgb,var(--hub-ink,#121A16)_58%,transparent)] hover:text-[var(--hub-ink,#121A16)]",
            )}
          >
            <Icon
              className={cn(
                "size-3.5 shrink-0 transition-colors",
                active
                  ? "text-[var(--hub-accent,#1D4B3B)]"
                  : "text-[color-mix(in_srgb,var(--hub-ink,#121A16)_45%,transparent)] group-hover:text-[var(--hub-accent,#1D4B3B)]",
              )}
              strokeWidth={active ? 2.25 : 2}
              aria-hidden
            />
            <span className="truncate text-[12.5px] font-medium tracking-[0.005em]">
              {copy.label}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
