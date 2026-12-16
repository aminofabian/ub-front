"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  Armchair,
  Banknote,
  BarChart3,
  CalendarClock,
  HandCoins,
  History,
  LifeBuoy,
  MessageCircle,
  MessagesSquare,
  Percent,
  Scissors,
  UtensilsCrossed,
  BedDouble,
  LayoutGrid,
  ChefHat,
  BookOpenText,
  ChartColumn,
  Send,
  Settings2,
  UserRound,
  Workflow,
  Building2,
  ClipboardCheck,
  ClipboardList,
  Clock,
  DoorOpen,
  CreditCard,
  FilePlus,
  FileUp,
  Flame,
  FolderTree,
  Globe,
  Filter,
  LayoutDashboard,
  LayoutTemplate,
  MapPin,
  Megaphone,
  Monitor,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Palette,
  MessageSquareText,
  Phone,
  Receipt,
  ReceiptText,
  ScanLine,
  Search,
  Scale,
  CalendarDays,
  Settings,
  ShoppingBag,
  Signal,
  SlidersHorizontal,
  Smartphone,
  Pill,
  Store,
  Tags,
  Truck,
  Users,
  Wallet,
  Warehouse,
  type LucideIcon,
  ImageOff,
  PackageCheck,
} from "lucide-react";

import { TenantLogo } from "@/components/brand/tenant-logo";
import { BuyingFlowNav } from "@/components/shell/buying-flow-nav";
import { Input } from "@/components/ui/input";
import { APP_ROUTES } from "@/lib/config";
import { resolveActiveNavSectionId } from "@/lib/nav-active-section";
import { cn } from "@/lib/utils";

export type DesktopNavItem = {
  href: string;
  label: string;
  group?: string;
  featureFlag?: string;
  /** Consecutive items in this group render as a vertical step flow with arrows. */
  flow?: boolean;
  /** A folded family entry (Counts, Restock…): it is active on any of these pages. */
  memberHrefs?: readonly string[];
};

export type DesktopNavSection = {
  id: string;
  title: string;
  shortLabel: string;
  blurb?: string;
  hidePanelHeading?: boolean;
  icon: LucideIcon;
  entryHref: string;
  items: readonly DesktopNavItem[];
};

/**
 * Icon-rail clusters. Space, not rules, separates them: Today stands alone as the door;
 * the counter, the goods, and the shop each sit tight; people, setup and you rest at the foot.
 */
const RAIL_WIDTH = "6.25rem";

const RAIL_CLUSTER_IDS: readonly (readonly string[])[] = [
  ["overview"],
  ["ops", "sales", "payments"],
  ["catalog", "inventory", "procurement"],
  ["customers", "online"],
];
const RAIL_FOOT_CLUSTER_IDS: readonly string[] = ["people", "org", "you"];

/** Spoken name for a multi-item band. Single items speak for themselves. */
function railClusterName(cluster: readonly DesktopNavSection[]): string | undefined {
  if (cluster.length < 2) return undefined;
  const ids = new Set(cluster.map((section) => section.id));
  const only = (...known: string[]) =>
    ids.size === known.length && known.every((id) => ids.has(id));
  if (only("ops", "sales", "payments")) return "The counter";
  if (only("catalog", "inventory", "procurement")) return "The goods";
  if (only("customers", "online")) return "The shop";
  if ([...ids].every((id) => RAIL_FOOT_CLUSTER_IDS.includes(id))) return "The back office";
  return cluster.map((section) => section.shortLabel).join(", ");
}

const SEARCH_MIN_ITEMS = 6;

const ITEM_ICON_BY_HREF: Partial<Record<string, LucideIcon>> = {
  [APP_ROUTES.business]: LayoutDashboard,
  [APP_ROUTES.businessSettings]: Settings,
  [APP_ROUTES.businessConfiguration]: SlidersHorizontal,
  [APP_ROUTES.businessBranding]: Palette,
  [APP_ROUTES.businessThemes]: LayoutTemplate,
  [APP_ROUTES.businessMobile]: Smartphone,
  [APP_ROUTES.businessDomains]: Globe,
  [APP_ROUTES.branches]: MapPin,
  [APP_ROUTES.users]: Users,
  [APP_ROUTES.payroll]: HandCoins,
  [APP_ROUTES.myProfile]: UserRound,
  [APP_ROUTES.inbox]: MessageCircle,
  [APP_ROUTES.inboxSettings]: Settings2,
  [APP_ROUTES.inboxAutomations]: Workflow,
  [APP_ROUTES.inboxBroadcasts]: Send,
  [APP_ROUTES.messages]: MessagesSquare,
  [APP_ROUTES.support]: LifeBuoy,
  [APP_ROUTES.businessLogs]: History,
  [APP_ROUTES.servicesFloor]: Armchair,
  [APP_ROUTES.servicesAppointments]: CalendarClock,
  [APP_ROUTES.servicesCalendar]: CalendarDays,
  [APP_ROUTES.servicesSell]: Banknote,
  [APP_ROUTES.services]: Scissors,
  [APP_ROUTES.restaurantFloor]: LayoutGrid,
  [APP_ROUTES.restaurantCounter]: UtensilsCrossed,
  [APP_ROUTES.restaurantKitchen]: ChefHat,
  [APP_ROUTES.restaurantMenu]: BookOpenText,
  [APP_ROUTES.restaurantPantry]: Package,
  [`${APP_ROUTES.businessSettings}?section=storefront`]: Store,
  [`${APP_ROUTES.business}?manageTills=1`]: Monitor,
  [APP_ROUTES.restaurantReports]: ChartColumn,
  [APP_ROUTES.rooms]: BedDouble,
  [APP_ROUTES.commissions]: Percent,
  [APP_ROUTES.myEarnings]: Wallet,
  [APP_ROUTES.businessImport]: FileUp,
  [APP_ROUTES.promoCampaigns]: Megaphone,
  [APP_ROUTES.desktopSettings]: Monitor,
  [APP_ROUTES.inventoryStockTakeDailyAuditReview]: ClipboardCheck,
  [APP_ROUTES.inventoryStockTakeRestock]: ClipboardCheck,
  [APP_ROUTES.inventoryStockTakeRestockOrders]: ClipboardCheck,
  [APP_ROUTES.products]: Package,
  [APP_ROUTES.itemTypes]: Tags,
  [APP_ROUTES.categories]: FolderTree,
  [APP_ROUTES.suppliers]: Truck,
  [APP_ROUTES.findSuppliers]: Store,
  [APP_ROUTES.marketplace]: Store,
  [APP_ROUTES.order]: FilePlus,
  [APP_ROUTES.orderReceive]: ClipboardCheck,
  [APP_ROUTES.purchasingAddSupplies]: Package,
  [APP_ROUTES.purchasingIntelligence]: BarChart3,
  [APP_ROUTES.purchasingApAging]: Receipt,
  [APP_ROUTES.purchasingRecordPayment]: CreditCard,
  [APP_ROUTES.store]: Store,
  [APP_ROUTES.pharmacy]: Pill,
  [APP_ROUTES.inventorySupplyBatches]: Warehouse,
  [APP_ROUTES.inventoryStock]: Warehouse,
  [APP_ROUTES.inventoryRestock]: Package,
  [APP_ROUTES.inventoryValuation]: BarChart3,
  [APP_ROUTES.inventoryCostIssues]: Receipt,
  [APP_ROUTES.inventoryTransfers]: Truck,
  [APP_ROUTES.inventoryMissingBarcodes]: ScanLine,
  [APP_ROUTES.inventoryMissingImages]: ImageOff,
  [APP_ROUTES.businessIntegrationsPickupMtaani]: PackageCheck,
  [APP_ROUTES.inventoryStockTake]: ClipboardList,
  [APP_ROUTES.inventoryStockTakeDailyAudit]: ClipboardCheck,
  [APP_ROUTES.inventoryStockTakeBatches]: ClipboardList,
  [APP_ROUTES.inventoryStockTakeInvestigations]: ClipboardList,
  [APP_ROUTES.inventoryStockTakeReconciliation]: ClipboardCheck,
  [APP_ROUTES.pricing]: Tags,
  [APP_ROUTES.discounts]: Tags,
  [APP_ROUTES.shifts]: Clock,
  [APP_ROUTES.drawerOpens]: DoorOpen,
  [APP_ROUTES.paymentsSettings]: CreditCard,
  [APP_ROUTES.integrationsEasyTax]: Receipt,
  [APP_ROUTES.paymentsDayLedger]: Receipt,
  [APP_ROUTES.expenses]: Scale,
  [APP_ROUTES.profitPocketing]: CalendarDays,
  [APP_ROUTES.taxVat]: ReceiptText,
  [APP_ROUTES.fixedCosts]: Building2,
  [APP_ROUTES.paymentsKioskPay]: Wallet,
  [APP_ROUTES.airtime]: Signal,
  [APP_ROUTES.onlineAirtime]: Smartphone,
  [APP_ROUTES.creditsOnTab]: CreditCard,
  [APP_ROUTES.customers]: Users,
  [APP_ROUTES.customerSegments]: Filter,
  [APP_ROUTES.customerPhones]: Phone,
  [APP_ROUTES.customerSms]: MessageSquareText,
  [APP_ROUTES.creditsPaymentClaims]: Receipt,
  [APP_ROUTES.sales]: ShoppingBag,
  [APP_ROUTES.salesBestSellers]: Flame,
  [APP_ROUTES.salesByHour]: Clock,
  [APP_ROUTES.salesTransactions]: Receipt,
  [APP_ROUTES.salesPendingCarts]: ShoppingBag,
  [APP_ROUTES.analytics]: BarChart3,
  [APP_ROUTES.analyticsActivity]: Activity,
  [APP_ROUTES.analyticsCustomers]: Users,
  [APP_ROUTES.salesReports]: BarChart3,
  [APP_ROUTES.storefrontWebOrders]: Store,
  [APP_ROUTES.salesQuick]: ScanLine,
  [APP_ROUTES.cashier]: ScanLine,
  [APP_ROUTES.butcher]: ScanLine,
  [APP_ROUTES.butcherSuppliers]: Truck,
  [APP_ROUTES.grocery]: Store,
  [APP_ROUTES.groceryInvoices]: Receipt,
};

/** One-word (or short) rail labels — avoids "Stock take" truncating to duplicate "Stock". */
const RAIL_SHORT_LABEL_BY_HREF: Partial<Record<string, string>> = {
  [APP_ROUTES.inventoryStock]: "Stock",
  [APP_ROUTES.inventoryRestock]: "Out",
  [APP_ROUTES.inventoryStockTake]: "Full count",
  [APP_ROUTES.inventoryStockTakeDailyAudit]: "Audit",
  [APP_ROUTES.inventoryStockTakeBatches]: "Batches",
  [APP_ROUTES.inventoryStockTakeDailyAuditReview]: "Review",
  [APP_ROUTES.inventoryStockTakeRestock]: "Restock",
  [APP_ROUTES.inventoryStockTakeRestockOrders]: "Orders",
  [APP_ROUTES.inventoryStockTakeInvestigations]: "Cases",
  [APP_ROUTES.inventoryStockTakeReconciliation]: "Recon",
  [APP_ROUTES.inventorySupplyBatches]: "Batches",
  [APP_ROUTES.inventoryValuation]: "Value",
  [APP_ROUTES.inventoryTransfers]: "Moves",
  [APP_ROUTES.purchasingAddSupplies]: "Bills",
  [APP_ROUTES.order]: "Orders",
  [APP_ROUTES.orderReceive]: "Receive",
  [APP_ROUTES.purchasingApAging]: "Unpaid",
  [APP_ROUTES.purchasingRecordPayment]: "Pay",
  [APP_ROUTES.purchasingIntelligence]: "Compare",
  [APP_ROUTES.paymentsDayLedger]: "Takings",
  [APP_ROUTES.businessLogs]: "Diary",
  [APP_ROUTES.analyticsActivity]: "Activity",
  [APP_ROUTES.inventoryMissingImages]: "Pictures",
  [APP_ROUTES.expenses]: "Profit",
  [APP_ROUTES.profitPocketing]: "Pocket",
  [APP_ROUTES.fixedCosts]: "Fixed",
  [APP_ROUTES.paymentsKioskPay]: "Kiosk Pay",
  [APP_ROUTES.airtime]: "Airtime",
  [APP_ROUTES.onlineAirtime]: "Online",
  [APP_ROUTES.salesQuick]: "Sale",
  [APP_ROUTES.butcher]: "Counter",
  [APP_ROUTES.butcherSuppliers]: "Suppliers",
  [APP_ROUTES.groceryInvoices]: "Invoices",
};

function railShortLabel(item: DesktopNavItem): string {
  const mapped = RAIL_SHORT_LABEL_BY_HREF[item.href];
  if (mapped) return mapped;
  const first = item.label.trim().split(/\s+/)[0];
  return first || item.label;
}

function normalizePath(pathname: string): string {
  return pathname.split("?")[0] ?? pathname;
}

function isFullCountPath(path: string): boolean {
  return (
    path === APP_ROUTES.inventoryStockTake ||
    path.startsWith(`${APP_ROUTES.inventoryStockTakeMyStats}`) ||
    path.startsWith(`${APP_ROUTES.inventoryStockTakeBarUsage}`)
  );
}

function itemIsActive(pathname: string, href: string): boolean {
  const path = normalizePath(pathname);
  if (href === "/") return path === "/";
  if (href === APP_ROUTES.butcher) {
    return path === APP_ROUTES.butcher;
  }
  // `/order/receive` must not light up "Orders" (`/order`); new and history should.
  if (href === APP_ROUTES.order) {
    return (
      path === APP_ROUTES.order ||
      path.startsWith(`${APP_ROUTES.order}?`) ||
      path === APP_ROUTES.orderNew ||
      path === APP_ROUTES.orderHistory
    );
  }
  if (href === APP_ROUTES.shifts) {
    return path === href;
  }
  // Full count is the parent path of the other count and restock pages; it owns only itself
  // and its own sub-pages.
  if (href === APP_ROUTES.inventoryStockTake) {
    return isFullCountPath(path);
  }
  if (href === APP_ROUTES.products) {
    return path === href || path.startsWith(`${APP_ROUTES.products}/p/`);
  }
  // The floor, bookings, calendar and till under `/services/…` have entries of their own, so
  // "Services" (the menu of what is offered) lights up only for itself and its set-up page.
  if (href === APP_ROUTES.services) {
    return path === href || path.startsWith(`${href}?`) || path.startsWith(`${APP_ROUTES.servicesSetup}`);
  }
  return path === href || path.startsWith(`${href}/`) || path.startsWith(`${href}?`);
}

/** Active on its own page, or — for a folded family entry — on any page of the family. */
function navItemActive(
  pathname: string,
  item: { href: string; memberHrefs?: readonly string[] },
): boolean {
  return (
    itemIsActive(pathname, item.href) ||
    (item.memberHrefs ?? []).some((href) => itemIsActive(pathname, href))
  );
}

/** Each family member as its own row, so finding the active section sees every page. */
function withMemberRows<T extends { items: readonly DesktopNavItem[] }>(section: T): T {
  return {
    ...section,
    items: section.items.flatMap((item) => [
      item,
      ...(item.memberHrefs ?? []).map((href) => ({ ...item, href, memberHrefs: undefined })),
    ]),
  };
}

function sectionHasActiveItem(
  pathname: string,
  items: readonly DesktopNavItem[],
): boolean {
  return items.some((item) => navItemActive(pathname, item));
}

function iconForItem(item: DesktopNavItem, fallback: LucideIcon): LucideIcon {
  return ITEM_ICON_BY_HREF[item.href] ?? fallback;
}

type ItemGroup = {
  label: string | null;
  items: DesktopNavItem[];
};

/** Preserve first-seen group order from the section config. */
function groupNavItems(items: readonly DesktopNavItem[]): ItemGroup[] {
  const groups: ItemGroup[] = [];
  const indexByLabel = new Map<string | null, number>();

  for (const item of items) {
    const label = item.group?.trim() || null;
    const existing = indexByLabel.get(label);
    if (existing === undefined) {
      indexByLabel.set(label, groups.length);
      groups.push({ label, items: [item] });
    } else {
      groups[existing].items.push(item);
    }
  }

  return groups;
}

function clusterVisibleSections(
  sections: readonly DesktopNavSection[],
  leadSectionIds: readonly string[] = [],
): DesktopNavSection[][] {
  const byId = new Map(sections.map((section) => [section.id, section]));
  const used = new Set<string>();
  const clusters: DesktopNavSection[][] = [];

  // A shop may name the sections that are its daily work (a salon's Services and Customers):
  // they form their own cluster straight after the first one instead of trailing at the end.
  const lead = leadSectionIds
    .map((id) => byId.get(id))
    .filter((section): section is DesktopNavSection => Boolean(section));
  const groups: (readonly string[])[] =
    lead.length > 0
      ? [RAIL_CLUSTER_IDS[0]!, lead.map((section) => section.id), ...RAIL_CLUSTER_IDS.slice(1)]
      : [...RAIL_CLUSTER_IDS];

  for (const ids of groups) {
    const cluster = ids
      .map((id) => byId.get(id))
      .filter((section): section is DesktopNavSection => Boolean(section) && !used.has(section!.id));
    if (cluster.length === 0) continue;
    for (const section of cluster) used.add(section.id);
    clusters.push(cluster);
  }

  // Sections not named above (a business type's own section that is not leading) sit above the
  // foot, so the foot stays the rarely used people and setup.
  const leftovers = sections.filter(
    (section) => !used.has(section.id) && !RAIL_FOOT_CLUSTER_IDS.includes(section.id),
  );
  if (leftovers.length > 0) {
    for (const section of leftovers) used.add(section.id);
    clusters.push(leftovers);
  }
  const foot = RAIL_FOOT_CLUSTER_IDS.map((id) => byId.get(id)).filter(
    (section): section is DesktopNavSection => Boolean(section) && !used.has(section!.id),
  );
  if (foot.length > 0) {
    clusters.push(foot);
  }

  return clusters;
}

type RailLinkProps = {
  href: string;
  label: string;
  tooltip: string;
  icon: LucideIcon;
  active: boolean;
  /** Door is Today (a stamp). Foot is the back office. Work is the day's list. */
  tone?: "door" | "work" | "foot";
};

function RailLink({ href, label, tooltip, icon: Icon, active, tone = "work" }: RailLinkProps) {
  const door = tone === "door";
  const foot = tone === "foot";
  return (
    <Link
      href={href}
      title={tooltip}
      className={cn(
        "group relative flex w-full flex-col items-center rounded-[2px] outline-none transition-colors duration-200 hover:bg-[color-mix(in_srgb,var(--op-ink,#121a16)_4%,transparent)] focus-visible:ring-2 focus-visible:ring-[var(--op-accent,#1d4b3b)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--op-bg,#f4f1ea)]",
        door ? "gap-1 py-1" : "gap-0.5 py-1",
        // Short laptops keep the whole day on screen without a scrollbar.
        "[@media(max-height:860px)]:gap-0 [@media(max-height:860px)]:py-0.5",
      )}
      aria-current={active ? "page" : undefined}
      aria-label={tooltip}
    >
      <span
        className={cn(
          "flex items-center justify-center transition-colors duration-200",
          door
            ? "size-8 rounded-[2px] [@media(max-height:860px)]:size-7"
            : "size-6 [@media(max-height:860px)]:size-5",
          door && active && "bg-[var(--op-accent,#1d4b3b)] text-[var(--op-surface,#fcfaf5)]",
          door &&
            !active &&
            "border border-[var(--op-rule,rgba(18,26,22,0.1))] text-[var(--op-muted,#556159)] group-hover:text-[var(--op-ink,#121a16)]",
          !door && active && "text-[var(--op-accent,#1d4b3b)]",
          !door &&
            !active &&
            "text-[var(--op-muted,#556159)] group-hover:text-[var(--op-ink,#121a16)]",
        )}
      >
        <Icon
          className={door ? "size-4" : "size-[15px] [@media(max-height:860px)]:size-3.5"}
          strokeWidth={active ? 2 : 1.75}
          aria-hidden
        />
      </span>
      <span
        className={cn(
          "max-w-full whitespace-nowrap text-center leading-none tracking-[-0.015em]",
          door ? "text-[11px]" : foot ? "text-[10px]" : "text-[10.5px]",
          "[@media(max-height:860px)]:text-[10px]",
          active
            ? "font-semibold text-[var(--op-accent,#1d4b3b)]"
            : "font-medium text-[var(--op-muted,#556159)] group-hover:text-[var(--op-ink,#121a16)]",
        )}
      >
        {label}
      </span>
      {door ? null : (
        <span
          aria-hidden
          className={cn(
            "pointer-events-none absolute bottom-0.5 left-1/2 h-px w-3.5 -translate-x-1/2",
            active ? "bg-[var(--op-accent,#1d4b3b)]" : "bg-transparent",
          )}
        />
      )}
    </Link>
  );
}

type SubNavLinkProps = {
  href: string;
  label: string;
  icon: LucideIcon;
  active: boolean;
  compact?: boolean;
  badge?: number;
};

function SubNavLink({
  href,
  label,
  icon: Icon,
  active,
  compact = false,
  badge = 0,
}: SubNavLinkProps) {
  return (
    <Link
      href={href}
      title={label}
      className={cn(
        "group relative flex items-center rounded-[2px] outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-[var(--op-accent,#1d4b3b)]",
        compact
          ? "justify-center py-1.5"
          : "gap-2 px-2.5 py-1.5 text-[13px] leading-snug",
        active
          ? "font-semibold text-[var(--op-accent,#1d4b3b)]"
          : "text-[var(--op-muted,#556159)] hover:bg-[color-mix(in_srgb,var(--op-ink,#121a16)_4%,transparent)] hover:text-[var(--op-ink,#121a16)]",
      )}
      aria-current={active ? "page" : undefined}
      aria-label={label}
    >
      {active && !compact ? (
        <span
          aria-hidden
          className="absolute inset-y-1.5 left-0 w-px bg-[var(--op-accent,#1d4b3b)]"
        />
      ) : null}
      <span
        className={cn(
          "flex shrink-0 items-center justify-center",
          compact ? "size-8" : "size-6",
          active
            ? "text-[var(--op-accent,#1d4b3b)]"
            : "text-[var(--op-muted,#556159)] group-hover:text-[var(--op-ink,#121a16)]",
        )}
      >
        <Icon
          className={compact ? "size-[1.05rem]" : "size-4"}
          strokeWidth={1.75}
          aria-hidden
        />
      </span>
      {!compact ? (
        <span className="flex min-w-0 flex-1 items-center gap-1.5">
          <span className="truncate">{label}</span>
          {badge > 0 ? (
            <span className="inline-flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold leading-none text-primary-foreground">
              {badge > 9 ? "9+" : badge}
            </span>
          ) : null}
        </span>
      ) : null}
    </Link>
  );
}

type SubNavPanelProps = {
  section: DesktopNavSection;
  pathname: string;
  compact: boolean;
  badgeByHref?: Readonly<Record<string, number>>;
  onCollapse: () => void;
  onExpand: () => void;
};

function SubNavPanel({
  section,
  pathname,
  compact,
  badgeByHref,
  onCollapse,
  onExpand,
}: SubNavPanelProps) {
  const [query, setQuery] = useState("");
  const [routeDismissed, setRouteDismissed] = useState(false);

  useEffect(() => {
    try {
      if (window.localStorage.getItem("ub.buyingRoute.dismissed") === "1") {
        setRouteDismissed(true);
      }
    } catch {
      // Private mode: keep the route visible.
    }
  }, []);

  // Reset filter when switching sections so leftover text doesn't hide items.
  useEffect(() => {
    setQuery("");
  }, [section.id]);

  const showSearch = !compact && section.items.length >= SEARCH_MIN_ITEMS;

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return section.items;
    return section.items.filter((item) => item.label.toLowerCase().includes(q));
  }, [query, section.items]);

  const groups = useMemo(() => groupNavItems(filteredItems), [filteredItems]);
  const hasLabeledGroups = groups.some((group) => group.label);
  const hasFlow = section.items.some((item) => item.flow);

  return (
    <aside
      className={cn(
        "flex h-screen shrink-0 flex-col border-r border-[var(--op-rule,rgba(18,26,22,0.1))] bg-[var(--op-surface,#fcfaf5)] transition-[width] duration-200",
        compact ? "w-14" : section.id === "procurement" ? "w-[16.5rem]" : "w-52",
      )}
    >
      <div
        className={cn(
          "flex border-b border-border/50",
          compact
            ? "flex-col items-center gap-1 px-1.5 py-3"
            : section.hidePanelHeading
              ? "justify-end px-2 py-2"
              : "items-start justify-between gap-3 px-3 py-3",
        )}
      >
        {compact ? (
          <button
            type="button"
            onClick={onExpand}
            title={`Show ${section.title} pages`}
            aria-label={`Show ${section.title} pages`}
            className="flex size-8 items-center justify-center rounded-md text-muted-foreground outline-none transition-colors hover:bg-muted/70 hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary/30"
          >
            <PanelLeftOpen className="size-4" strokeWidth={1.75} aria-hidden />
          </button>
        ) : (
          <>
            {!section.hidePanelHeading ? (
              <div className="min-w-0 flex-1 pr-1">
                <p className="text-sm font-semibold tracking-tight text-foreground">
                  {section.title}
                </p>
                {section.blurb && !hasFlow ? (
                  <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                    {section.blurb}
                  </p>
                ) : null}
              </div>
            ) : null}
            <button
              type="button"
              onClick={onCollapse}
              title="Collapse to icons"
              aria-label="Collapse to icons"
              className="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-none transition-colors hover:bg-muted/70 hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary/30"
            >
              <PanelLeftClose className="size-4" strokeWidth={1.75} aria-hidden />
            </button>
          </>
        )}
      </div>

      {showSearch ? (
        <div className="border-b border-border/50 bg-muted/35 px-3 py-2.5">
          <label className="relative block">
            <span className="sr-only">Filter {section.title} pages</span>
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
              strokeWidth={1.75}
              aria-hidden
            />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={`Filter ${section.title.toLowerCase()} pages`}
              className="h-8 border-border/80 bg-background pl-8 text-xs shadow-none"
            />
          </label>
        </div>
      ) : null}

      <nav
        className={cn(
          "flex flex-1 flex-col overflow-y-auto",
          compact ? "gap-1 p-1.5" : "gap-1 px-2 py-2.5",
        )}
        aria-label={section.title}
      >
        {filteredItems.length === 0 ? (
          <p className="px-2 py-3 text-center text-[11px] text-muted-foreground">
            No matches
          </p>
        ) : compact ? (
          filteredItems.map((item) => (
            <SubNavLink
              key={item.href}
              href={item.href}
              label={item.label}
              icon={iconForItem(item, section.icon)}
              active={navItemActive(pathname, item)}
              compact
            />
          ))
        ) : (
          groups.map((group, groupIndex) => {
            const isFlow =
              group.items.length > 1 && group.items.every((item) => item.flow);
            const activeFlowIndex = isFlow
              ? group.items.findIndex((item) =>
                  navItemActive(pathname, item),
                )
              : -1;

            if (isFlow && routeDismissed) return null;

            return (
              <div
                key={group.label ?? `ungrouped-${groupIndex}`}
                className={cn(
                  "flex flex-col",
                  isFlow ? "gap-0" : "gap-1",
                  groupIndex > 0 && hasLabeledGroups ? "mt-3" : null,
                )}
              >
                {group.label && hasLabeledGroups && !isFlow ? (
                  <p className="px-2.5 pb-1 pt-0.5 text-[11px] font-medium text-[var(--op-faint,#626d66)]">
                    {group.label}
                  </p>
                ) : null}
                {isFlow ? (
                  <BuyingFlowNav
                    items={group.items}
                    activeIndex={activeFlowIndex}
                    badgeByHref={badgeByHref}
                    onDismiss={() => {
                      setRouteDismissed(true);
                      try {
                        window.localStorage.setItem("ub.buyingRoute.dismissed", "1");
                      } catch {
                        // The route stays hidden for this visit.
                      }
                    }}
                  />
                ) : (
                  group.items.map((item) => (
                    <SubNavLink
                      key={item.href}
                      href={item.href}
                      label={item.label}
                      icon={iconForItem(item, section.icon)}
                      active={navItemActive(pathname, item)}
                      badge={badgeByHref?.[item.href] ?? 0}
                    />
                  ))
                )}
              </div>
            );
          })
        )}
      </nav>
      {section.id === "procurement" && routeDismissed && !compact ? (
        <button
          type="button"
          className="mx-3 mb-3 text-left text-[12px] font-semibold text-[var(--pos-primary,#0f766e)]"
          onClick={() => {
            setRouteDismissed(false);
            try {
              window.localStorage.removeItem("ub.buyingRoute.dismissed");
            } catch {
              // Shown again for this visit.
            }
          }}
        >
          Show buying steps
        </button>
      ) : null}
    </aside>
  );
}

type DesktopNavRailProps = {
  pathname: string;
  homeHref: string;
  tenantTitle: string;
  logoUrl?: string | null;
  faviconUrl?: string | null;
  primaryColor?: string | null;
  storeTypes?: readonly string[] | null;
  sections: readonly DesktopNavSection[];
  /** Restricted roles: one icon per allowed page (no section grouping). */
  flat?: boolean;
  /** Live unread counts keyed by nav href (e.g. the support thread). */
  badgeByHref?: Readonly<Record<string, number>>;
  /** Section ids to show as their own cluster right after the first one. Product shops pass none. */
  leadSectionIds?: readonly string[];
  /** Optional affordance pinned to the foot of the icon rail (e.g. "+ Add a product line"). */
  footerSlot?: React.ReactNode;
};

const NAV_PANEL_COLLAPSED_KEY = "ub.navPanel.collapsed";

export function DesktopNavRail({
  pathname,
  homeHref,
  tenantTitle,
  logoUrl,
  faviconUrl,
  primaryColor,
  storeTypes,
  sections,
  flat = false,
  badgeByHref,
  leadSectionIds,
  footerSlot,
}: DesktopNavRailProps) {
  const [collapsed, setCollapsed] = useState(false);

  // Restore the user's last choice after mount (kept out of the initial render
  // to avoid a hydration mismatch).
  useEffect(() => {
    try {
      if (window.localStorage.getItem(NAV_PANEL_COLLAPSED_KEY) === "1") {
        setCollapsed(true);
      }
    } catch {
      // localStorage unavailable (private mode / SSR) — fall back to expanded.
    }
  }, []);

  const setPanelCollapsed = (next: boolean) => {
    setCollapsed(next);
    try {
      window.localStorage.setItem(NAV_PANEL_COLLAPSED_KEY, next ? "1" : "0");
    } catch {
      // Non-fatal: preference just won't persist.
    }
  };

  const activeSectionId = resolveActiveNavSectionId(
    sections.map(withMemberRows),
    pathname,
    itemIsActive,
  );
  const activeSection = sections.find((section) => section.id === activeSectionId);

  const flatItems = flat
    ? sections.flatMap((section) =>
        section.items.map((item) => ({
          ...item,
          shortLabel: railShortLabel(item),
          icon: iconForItem(item, section.icon),
        })),
      )
    : [];

  const railClusters = useMemo(
    () => (flat ? [] : clusterVisibleSections(sections, leadSectionIds)),
    [flat, sections, leadSectionIds],
  );

  // The expanded sub-nav column always mirrors the section you're currently in
  // (falling back to the first section on off-nav routes) so its width stays put.
  const panelSection = flat ? undefined : activeSection ?? sections[0];

  return (
    <>
      <aside
        className="sticky top-0 z-40 h-screen w-[6.25rem] shrink-0 border-r border-[var(--op-rule,rgba(18,26,22,0.1))] bg-[color-mix(in_srgb,var(--op-ink,#121a16)_3.5%,var(--op-bg,#f4f1ea))]"
        style={{ ["--kiosk-nav-rail" as string]: RAIL_WIDTH }}
      >
        <div className="flex h-full flex-col items-center px-1 py-3">
          <Link
            href={homeHref}
            className="flex size-10 items-center justify-center rounded-[2px] outline-none transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-[var(--op-accent,#1d4b3b)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--op-bg,#f4f1ea)]"
            aria-label={tenantTitle}
          >
            {logoUrl?.trim() ? (
              <TenantLogo
                brand={tenantTitle}
                logoUrl={logoUrl}
                faviconUrl={faviconUrl}
                primaryColor={primaryColor}
                storeTypes={storeTypes}
                variant="sidebar-mark"
              />
            ) : (
              <TenantLogo
                brand={tenantTitle}
                primaryColor={primaryColor}
                storeTypes={storeTypes}
                variant="sidebar-mark"
              />
            )}
          </Link>
          <span
            aria-hidden
            className="my-3 h-px w-5 shrink-0 bg-[var(--op-rule,rgba(18,26,22,0.1))] [@media(max-height:860px)]:my-2"
          />

          <nav
            className="flex w-full flex-1 flex-col overflow-y-auto px-0.5 pb-2"
            aria-label="Main"
          >
            {flat
              ? flatItems.map((item) => (
                  <RailLink
                    key={item.href}
                    href={item.href}
                    label={item.shortLabel}
                    tooltip={item.label}
                    icon={item.icon}
                    active={navItemActive(pathname, item)}
                  />
                ))
              : railClusters.map((cluster, clusterIndex) => {
                  const foot =
                    clusterIndex > 0 &&
                    clusterIndex === railClusters.length - 1 &&
                    cluster.every((section) => RAIL_FOOT_CLUSTER_IDS.includes(section.id));
                  const name = railClusterName(cluster);
                  return (
                  <div
                    key={cluster.map((section) => section.id).join("-")}
                    role={name ? "group" : undefined}
                    aria-label={name}
                    className={cn(
                      "flex flex-col",
                      clusterIndex > 0 && !foot
                        ? "mt-3.5 [@media(max-height:860px)]:mt-2"
                        : null,
                      // The back office rests at the foot, under one rule, when there is room.
                      foot
                        ? "mt-auto border-t border-[var(--op-rule,rgba(18,26,22,0.1))] pt-2 [@media(max-height:860px)]:pt-1.5"
                        : null,
                    )}
                  >
                    {cluster.map((section) => {
                      const active =
                        activeSection?.id === section.id ||
                        sectionHasActiveItem(pathname, section.items);
                      const tone = RAIL_FOOT_CLUSTER_IDS.includes(section.id)
                        ? "foot"
                        : section.id === "overview"
                          ? "door"
                          : "work";
                      return (
                        <RailLink
                          key={section.id}
                          href={section.entryHref}
                          label={section.shortLabel}
                          tooltip={
                            section.blurb
                              ? `${section.title} — ${section.blurb}`
                              : section.title
                          }
                          icon={section.icon}
                          active={active}
                          tone={tone}
                        />
                      );
                    })}
                  </div>
                  );
                })}
          </nav>

          {footerSlot ? (
            <div className="mt-2 w-full border-t border-[var(--op-rule,rgba(18,26,22,0.1))] px-1.5 pt-2">
              {footerSlot}
            </div>
          ) : null}
        </div>
      </aside>

      {panelSection ? (
        <SubNavPanel
          section={panelSection}
          pathname={pathname}
          compact={collapsed}
          badgeByHref={badgeByHref}
          onCollapse={() => setPanelCollapsed(true)}
          onExpand={() => setPanelCollapsed(false)}
        />
      ) : null}
    </>
  );
}
