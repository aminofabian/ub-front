"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  Banknote,
  ChevronDown,
  ChevronRight,
  Compass,
  Lock,
  LogOut,
  MapPin,
  Search,
  UserRound,
  X,
  type LucideIcon,
} from "lucide-react";

import { TenantLogo } from "@/components/brand/tenant-logo";
import { BranchSwitcher } from "@/components/branches/branch-switcher";
import { NotificationBell } from "@/components/notification-bell";
import { ChromeSlot } from "@/components/shell/chrome-slot";
import type { BranchRecord } from "@/lib/api";
import {
  SHELL_WORKSPACE_BY_HREF,
  type ShellWorkspaceId,
} from "@/lib/shell-workspaces";
import { ALL_DEPARTMENTS_LABEL, ALL_SHELF_ZONES_LABEL, UNASSIGNED_SHELF_ZONE_VALUE } from "@/hooks/use-session-scope";
import { resolveActiveNavSectionId } from "@/lib/nav-active-section";
import { shellPageTitle } from "@/lib/shell-page-titles";
import { requestOpenGuideChat } from "@/lib/guide-open";
import { requestOpenSupportChat } from "@/lib/support-open";
import { cn } from "@/lib/utils";

export type TabletNavSection = {
  id: string;
  title: string;
  blurb: string;
  icon: LucideIcon;
  items: readonly { href: string; label: string }[];
};

export type TabletBottomTab = {
  id: string;
  label: string;
  icon: LucideIcon;
  href?: string;
  matchSectionIds: string[];
  /** Open as a shell FormDrawer instead of navigating. */
  workspace?: ShellWorkspaceId;
  /** Raised, filled center affordance (e.g. "Sell"). */
  primary?: boolean;
};

export type MoreQuickLink = {
  id: string;
  label: string;
  hint: string;
  icon: LucideIcon;
  /** Open as shell FormDrawer instead of navigating. */
  workspace?: ShellWorkspaceId;
  href?: string;
  /** Special actions that aren't routes. */
  action?: "support" | "guide";
};

export type HeaderPosLink = {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Four letters at most, for the narrow tablet header; the label's first four are used without it. */
  shortLabel?: string;
};

function headerPosLinkActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return (
    pathname === href ||
    pathname.startsWith(`${href}/`) ||
    pathname.startsWith(`${href}?`)
  );
}

export function HeaderPosLinks({
  links,
  pathname,
  variant = "tablet",
}: {
  links: readonly HeaderPosLink[];
  pathname: string;
  variant?: "tablet" | "desktop";
}) {
  if (links.length === 0) return null;

  if (variant === "desktop") {
    return (
      <div className="flex items-center gap-2">
        {links.map(({ href, label, icon: Icon }) => {
          const active = headerPosLinkActive(pathname, href);
          return (
            <Link
              key={href}
              href={href}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-[2px] border px-2.5 text-xs font-semibold transition-colors",
                active
                  ? "border-[var(--op-accent,#1d4b3b)]/35 bg-[var(--op-accent-soft,#eef3ef)] text-[var(--op-accent,#1d4b3b)]"
                  : "border-[var(--op-rule,rgba(18,26,22,0.1))] bg-transparent text-[var(--op-muted,#556159)] hover:bg-[var(--op-surface,#fcfaf5)] hover:text-[var(--op-ink,#121a16)]",
              )}
              aria-current={active ? "page" : undefined}
            >
              <Icon className="size-3.5 shrink-0" aria-hidden />
              {label}
            </Link>
          );
        })}
      </div>
    );
  }

  return (
    <div className="tablet-header-till flex items-stretch">
      {links.map(({ href, label, shortLabel, icon: Icon }) => {
        const active = headerPosLinkActive(pathname, href);
        return (
          <Link
            key={href}
            href={href}
            aria-label={label}
            title={label}
            aria-current={active ? "page" : undefined}
            className={cn(
              "tablet-header-till-btn group relative inline-flex h-full min-w-10 flex-col items-center justify-center gap-0.5 px-2.5 transition-colors",
              active
                ? "bg-[var(--tablet-header-ink,#14201b)] text-[var(--tablet-header-paper,#eef3f0)]"
                : "text-[var(--tablet-header-ink,#14201b)]/70 hover:bg-[var(--tablet-header-ink,#14201b)]/8 hover:text-[var(--tablet-header-ink,#14201b)]",
            )}
          >
            <Icon className="size-4" strokeWidth={active ? 2.35 : 2} aria-hidden />
            <span className="font-mono text-[8px] font-bold uppercase tracking-[0.14em]">
              {shortLabel ?? label.slice(0, 4)}
            </span>
            <span
              className={cn(
                "absolute inset-x-0 bottom-0 h-0.5 origin-left bg-[var(--tablet-header-accent,#1D4B3B)] transition-transform duration-300",
                active ? "scale-x-100" : "scale-x-0 group-hover:scale-x-100",
              )}
              aria-hidden
            />
          </Link>
        );
      })}
    </div>
  );
}

type TabletAppHeaderProps = {
  tenantTitle: string;
  businessName?: string | null;
  logoUrl?: string | null;
  faviconUrl?: string | null;
  primaryColor?: string | null;
  storeTypes?: readonly string[] | null;
  pageTitle?: string;
  branchName?: string | null;
  branchId?: string;
  branches?: readonly BranchRecord[];
  branchesLoading?: boolean;
  branchLocked?: boolean;
  showBranchPicker?: boolean;
  canManageBranches?: boolean;
  onBranchChange?: (branchId: string) => void;
  onBranchCreated?: (branch: BranchRecord) => void | Promise<void>;
  departmentName?: string | null;
  shelfZoneName?: string | null;
  userInitial: string;
  /** Optional tools rendered before the notification bell (e.g. Kiosk Pay). */
  headerTools?: ReactNode;
  posLinks?: readonly HeaderPosLink[];
  onOpenMore: () => void;
};

export function TabletAppHeader({
  tenantTitle,
  businessName,
  logoUrl,
  faviconUrl,
  primaryColor,
  storeTypes,
  pageTitle,
  branchName,
  branchId = "",
  branches = [],
  branchesLoading = false,
  branchLocked = false,
  showBranchPicker = false,
  canManageBranches = false,
  onBranchChange,
  onBranchCreated,
  departmentName,
  shelfZoneName,
  userInitial,
  headerTools,
  posLinks = [],
  onOpenMore,
}: TabletAppHeaderProps) {
  const pathname = usePathname();
  const title = pageTitle ?? shellPageTitle(pathname);
  const accent = primaryColor?.trim() || "#1D4B3B";

  const meta = [
    businessName?.trim() && businessName.trim() !== tenantTitle.trim()
      ? businessName.trim()
      : null,
    departmentName?.trim(),
    shelfZoneName?.trim(),
  ]
    .filter(Boolean)
    .join(" · ");

  const branchLabel = branchName?.trim() ?? "";
  // One control for both phone and tablet. Only the panel placement changes
  // with the viewport (see BranchSwitcher).
  const branchControl =
    showBranchPicker && onBranchChange ? (
      <BranchSwitcher
        variant="masthead"
        branches={branches}
        branchId={branchId}
        onChange={onBranchChange}
        loading={branchesLoading}
        canManage={canManageBranches}
        onCreated={onBranchCreated}
        className="max-w-full"
      />
    ) : branchLabel ? (
      <span className="inline-flex h-8 max-w-[13rem] items-center gap-1.5 text-[11px] font-medium text-[var(--op-muted,#556159)]">
        {branchLocked ? (
          <Lock className="size-3 shrink-0" aria-hidden />
        ) : (
          <MapPin className="size-3 shrink-0" aria-hidden />
        )}
        <span className="truncate">{branchLabel}</span>
      </span>
    ) : null;

  return (
    <header
      className="tablet-app-header sticky top-0 z-40 shrink-0 pt-[env(safe-area-inset-top,0px)]"
      style={
        {
          "--tablet-header-accent": accent,
          "--tablet-header-ink": "#121A16",
          "--tablet-header-paper": "#FCFAF5",
          "--tablet-header-leaf": "#1D4B3B",
        } as CSSProperties
      }
    >
      {/* Phone: one quiet app bar with the page and its branch. */}
      <div className="relative border-b border-[var(--op-rule,rgba(18,26,22,0.1))] bg-[var(--op-bg,#f4f1ea)] sm:hidden">
        <div className="flex h-[3.75rem] items-center gap-2.5 px-3">
          <div className="relative flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-[2px] bg-[var(--op-accent,#1d4b3b)]">
            <TenantLogo
              brand={tenantTitle}
              logoUrl={logoUrl}
              faviconUrl={faviconUrl}
              primaryColor={primaryColor}
              storeTypes={storeTypes}
              variant="sidebar-mark"
            />
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate font-serif text-[1.15rem] leading-none text-[var(--op-ink,#121a16)]">
              {title}
            </p>
            {branchControl ? (
              <div className="mt-1 flex min-w-0 items-center">
                {branchControl}
              </div>
            ) : null}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {/* Phone keeps only the badge + menu. Kiosk Pay / SMS credits move
                into the More sheet's Wallet band so the title is never squeezed. */}
            <ChromeSlot slot="phone">
              <NotificationBell />
            </ChromeSlot>
            <button
              type="button"
              onClick={onOpenMore}
              aria-label="Open menu"
              className="inline-flex size-9 items-center justify-center rounded-[2px] border border-[var(--op-rule,rgba(18,26,22,0.1))] bg-[var(--op-surface,#fcfaf5)] text-[12px] font-semibold text-[var(--op-accent,#1d4b3b)] transition-colors hover:bg-[var(--op-accent-soft,#eef3ef)]"
            >
              {userInitial}
            </button>
          </div>
        </div>
      </div>

      <div className="tablet-header-fascia relative hidden border-b sm:block">
        <div className="relative flex min-h-[4.25rem] items-stretch">
          <div className="tablet-header-stamp flex shrink-0 items-center gap-3 px-4 py-2.5 text-[var(--tablet-header-paper)]">
            <div className="tablet-header-logo relative flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-[2px] bg-[var(--tablet-header-paper)]">
              <TenantLogo
                brand={tenantTitle}
                logoUrl={logoUrl}
                faviconUrl={faviconUrl}
                primaryColor={primaryColor}
                storeTypes={storeTypes}
                variant="sidebar-mark"
              />
              <span
                className="pointer-events-none absolute inset-0 ring-1 ring-inset ring-[var(--tablet-header-ink)]/20"
                aria-hidden
              />
            </div>
            <div className="min-w-0 max-w-[15rem]">
              <h1 className="tablet-header-brand truncate font-serif text-[1.45rem] leading-none tracking-[-0.02em]">
                {tenantTitle}
              </h1>
            </div>
          </div>

          <div className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2 sm:px-4">
            <div className="tablet-header-aisle min-w-0 flex-1">
              <div className="flex min-w-0 items-baseline">
                <p className="tablet-header-title truncate font-serif text-[1.45rem] leading-none text-[var(--tablet-header-ink)]">
                  {title}
                </p>
              </div>
              <div className="mt-1 flex min-w-0 items-center gap-2">
                {branchControl}
                {meta ? (
                  <span className="min-w-0 truncate text-[10.5px] font-medium text-[var(--op-muted,#556159)]">
                    {meta}
                  </span>
                ) : null}
              </div>
            </div>

            <div className="tablet-header-tools flex shrink-0 items-center gap-1 self-stretch">
              <HeaderPosLinks links={posLinks} pathname={pathname} />
              {headerTools}
              <span className="tablet-header-tool inline-flex items-center justify-center px-0.5">
                <ChromeSlot slot="tablet">
                  <NotificationBell />
                </ChromeSlot>
              </span>
              <button
                type="button"
                onClick={onOpenMore}
                aria-label="Open menu"
                className="tablet-header-avatar inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-[2px] border border-[var(--op-rule,rgba(18,26,22,0.1))] bg-[var(--op-surface,#fcfaf5)] text-[12px] font-semibold text-[var(--op-accent,#1d4b3b)] transition-colors hover:bg-[var(--op-accent-soft,#eef3ef)]"
              >
                {userInitial}
              </button>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}

type TabletBottomNavProps = {
  tabs: readonly TabletBottomTab[];
  activeTabId: string | null;
  onMore: () => void;
  onOpenWorkspace?: (workspace: ShellWorkspaceId) => void;
  /** Equal-width grid tabs for kiosk roles with several direct destinations. */
  layout?: "default" | "compact";
};

export function TabletBottomNav({
  tabs,
  activeTabId,
  onMore,
  onOpenWorkspace,
  layout: _layout = "default",
}: TabletBottomNavProps) {
  void _layout;

  // Full ordered tab list (including "more"), with the primary tab relocated to
  // the middle so the raised "Sell" affordance sits centered in the bar.
  const orderedTabs = useMemo(() => {
    const all = [...tabs];
    const primaryIndex = all.findIndex((tab) => tab.primary);
    if (primaryIndex === -1) return all;
    const rest = all.filter((_, index) => index !== primaryIndex);
    const middle = Math.floor(all.length / 2);
    rest.splice(Math.min(middle, rest.length), 0, all[primaryIndex]);
    return rest;
  }, [tabs]);

  const tabCount = orderedTabs.length;

  return (
    <nav
      aria-label="Main navigation"
      className="tablet-bottom-nav fixed inset-x-0 bottom-0 z-40 overflow-visible pointer-events-none"
    >
      {/* Height here must equal `--shell-tab-bar` in globals.css, which the
          `--shell-bottom-inset` token and all page bottom bars key off. */}
      <div
        className={cn(
          "tablet-bottom-nav-dock pointer-events-auto w-full",
          "border-t border-border/70 bg-background/95",
          "pb-[max(0.35rem,env(safe-area-inset-bottom,0px))] pt-1",
          "backdrop-blur-xl supports-[backdrop-filter]:bg-background/88",
          "dark:border-border/50 dark:bg-background/92",
          "grid gap-0 overflow-visible",
        )}
        style={{
          gridTemplateColumns: `repeat(${tabCount}, minmax(0, 1fr))`,
        }}
      >
        {orderedTabs.map((tab) => {
          if (tab.id === "more") {
            return (
              <CompactMoreTab
                key={tab.id}
                tab={tab}
                isActive={activeTabId === tab.id}
                onMore={onMore}
              />
            );
          }

          const Icon = tab.icon;
          const isActive = activeTabId === tab.id;

          if (tab.primary) {
            const primaryClass = cn(
              "tablet-nav-tab-primary relative flex min-h-12 min-w-0 flex-col items-center justify-center gap-0.5 px-1 py-1.5 transition-colors duration-150",
              "active:opacity-90",
            );
            const primaryBody = (
              <>
                <span className="relative flex size-[1.35rem] items-center justify-center">
                  <span className="absolute inset-0 m-auto flex size-[3.25rem] -translate-y-3 items-center justify-center rounded-full bg-[#1D4B3B] text-white shadow-[0_8px_20px_-8px_rgba(29,75,59,0.35)]">
                    <Icon
                      className="size-[1.45rem]"
                      strokeWidth={2.25}
                      aria-hidden
                    />
                  </span>
                </span>
                <span className="w-full truncate text-center text-[11px] font-semibold leading-none tracking-[-0.01em] text-[#1D4B3B]">
                  {tab.label}
                </span>
              </>
            );

            if (tab.workspace && onOpenWorkspace) {
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onOpenWorkspace(tab.workspace!)}
                  aria-current={isActive ? "page" : undefined}
                  aria-label={tab.label}
                  className={primaryClass}
                >
                  {primaryBody}
                </button>
              );
            }

            return (
              <Link
                key={tab.id}
                href={tab.href ?? "#"}
                aria-current={isActive ? "page" : undefined}
                aria-label={tab.label}
                className={primaryClass}
              >
                {primaryBody}
              </Link>
            );
          }

          const tabClass = cn(
            "tablet-nav-tab relative flex min-h-12 min-w-0 flex-col items-center justify-center gap-0.5 px-1 py-1.5 transition-colors duration-150",
            "active:bg-muted/60",
            isActive && "tablet-nav-tab-active",
          );
          const tabBody = (
            <>
              {isActive ? (
                <span
                  className="absolute inset-x-3 top-0 h-0.5 bg-primary"
                  aria-hidden
                />
              ) : null}
              <Icon
                className={cn(
                  "size-[1.35rem]",
                  isActive ? "text-primary" : "text-muted-foreground",
                )}
                strokeWidth={isActive ? 2.35 : 1.9}
                aria-hidden
              />
              <span
                className={cn(
                  "w-full truncate text-center text-[11px] font-semibold leading-none tracking-[-0.01em]",
                  isActive ? "text-primary" : "text-muted-foreground",
                )}
              >
                {tab.label}
              </span>
            </>
          );

          if (tab.workspace && onOpenWorkspace) {
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onOpenWorkspace(tab.workspace!)}
                aria-current={isActive ? "page" : undefined}
                aria-label={tab.label}
                className={tabClass}
              >
                {tabBody}
              </button>
            );
          }

          return (
            <Link
              key={tab.id}
              href={tab.href ?? "#"}
              aria-current={isActive ? "page" : undefined}
              className={tabClass}
            >
              {tabBody}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

function CompactMoreTab({
  tab,
  isActive,
  onMore,
}: {
  tab: TabletBottomTab;
  isActive: boolean;
  onMore: () => void;
}) {
  const Icon = tab.icon;

  return (
    <button
      type="button"
      onClick={onMore}
      aria-label={tab.label}
      aria-current={isActive ? "page" : undefined}
      className={cn(
        "tablet-nav-tab relative flex min-h-12 min-w-0 flex-col items-center justify-center gap-0.5 px-1 py-1.5 transition-colors duration-150",
        "active:bg-muted/60",
        isActive && "tablet-nav-tab-active",
      )}
    >
      {isActive ? (
        <span
          className="absolute inset-x-3 top-0 h-0.5 bg-primary"
          aria-hidden
        />
      ) : null}
      <Icon
        className={cn(
          "size-[1.35rem]",
          isActive ? "text-primary" : "text-muted-foreground",
        )}
        strokeWidth={isActive ? 2.35 : 1.9}
        aria-hidden
      />
      <span
        className={cn(
          "w-full truncate text-center text-[11px] font-semibold leading-none tracking-[-0.01em]",
          isActive ? "text-primary" : "text-muted-foreground",
        )}
      >
        {tab.label}
      </span>
    </button>
  );
}

type TabletMoreSheetProps = {
  open: boolean;
  onClose: () => void;
  userDisplayName: string;
  userEmail?: string | null;
  tenantTitle: string;
  logoUrl?: string | null;
  faviconUrl?: string | null;
  userInitial: string;
  primaryColor?: string | null;
  storeTypes?: readonly string[] | null;
  sections: readonly TabletNavSection[];
  /** Searched by "Jump to any screen": every page, including each page of a folded family. */
  searchSections?: readonly TabletNavSection[];
  pathname: string;
  branchName?: string | null;
  branchLocked: boolean;
  branches: readonly BranchRecord[];
  branchId: string;
  branchesLoading: boolean;
  onBranchChange: (id: string) => void;
  showBranchPicker: boolean;
  canManageBranches?: boolean;
  onBranchCreated?: (branch: BranchRecord) => void | Promise<void>;
  itemTypes: { id: string; label: string; isDefault?: boolean }[];
  itemTypeId: string;
  itemTypesLoading: boolean;
  onItemTypeChange: (id: string) => void;
  departmentLocked?: boolean;
  aisles?: { id: string; name: string; code: string; productCount?: number }[];
  aisleId?: string;
  aislesLoading?: boolean;
  onAisleChange?: (id: string) => void;
  showShelfZonePicker?: boolean;
  showUnassignedAisleOption?: boolean;
  onLogout: () => void;
  itemIsActive: (pathname: string, href: string) => boolean;
  /** Cashier / stock manager / grocery: flat link list instead of launcher grid. */
  compactNav?: boolean;
  /** Live unread counts keyed by nav href (e.g. the support thread). */
  badgeByHref?: Readonly<Record<string, number>>;
  /** Personal staff payslip portal link. */
  myPayHref?: string | null;
  /** Staff profile — pay, advances, workplace concern. */
  profileHref?: string | null;
  /** Owner shortcuts shown above section browse. */
  quickLinks?: readonly MoreQuickLink[];
  /** Wallet chips (Kiosk Pay / SMS credits) surfaced on phones, where the app bar stays minimal. */
  walletTools?: ReactNode;
  /** Open Order / Credits / Settings as drawers instead of pages. */
  onOpenWorkspace?: (workspace: ShellWorkspaceId) => void;
};

function greetingForHour(hour: number): string {
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function resolveSectionId(
  sections: readonly TabletNavSection[],
  pathname: string,
  itemIsActive: (pathname: string, href: string) => boolean,
): string {
  return (
    resolveActiveNavSectionId(sections, pathname, itemIsActive) ??
    sections[0]?.id ??
    ""
  );
}

function MoreDestControl({
  href,
  onClose,
  onOpenWorkspace,
  className,
  style,
  children,
}: {
  href: string;
  onClose: () => void;
  onOpenWorkspace?: (workspace: ShellWorkspaceId) => void;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  const workspace = SHELL_WORKSPACE_BY_HREF[href];
  if (workspace && onOpenWorkspace) {
    return (
      <button
        type="button"
        className={className}
        style={style}
        onClick={() => {
          onClose();
          window.setTimeout(() => onOpenWorkspace(workspace), 40);
        }}
      >
        {children}
      </button>
    );
  }
  return (
    <Link href={href} onClick={onClose} className={className} style={style}>
      {children}
    </Link>
  );
}

function MoreWorkspaceConsole({
  accent,
  branchName,
  branchLocked,
  branches,
  branchId,
  branchesLoading,
  onBranchChange,
  showBranchPicker,
  canManageBranches = false,
  onBranchCreated,
  itemTypes,
  itemTypeId,
  itemTypesLoading,
  onItemTypeChange,
  departmentLocked = false,
  aisles = [],
  aisleId = "",
  aislesLoading = false,
  onAisleChange,
  showShelfZonePicker = false,
  showUnassignedAisleOption = true,
}: {
  accent: string;
  branchName?: string | null;
  branchLocked: boolean;
  branches: readonly BranchRecord[];
  branchId: string;
  branchesLoading: boolean;
  onBranchChange: (id: string) => void;
  showBranchPicker: boolean;
  canManageBranches?: boolean;
  onBranchCreated?: (branch: BranchRecord) => void | Promise<void>;
  itemTypes: { id: string; label: string; isDefault?: boolean }[];
  itemTypeId: string;
  itemTypesLoading: boolean;
  onItemTypeChange: (id: string) => void;
  departmentLocked?: boolean;
  aisles?: { id: string; name: string; code: string; productCount?: number }[];
  aisleId?: string;
  aislesLoading?: boolean;
  onAisleChange?: (id: string) => void;
  showShelfZonePicker?: boolean;
  showUnassignedAisleOption?: boolean;
}) {
  const field =
    "w-full appearance-none bg-transparent py-2.5 pl-0 pr-6 text-[13px] font-medium tracking-[-0.01em] text-[var(--order-ink,#15231f)] focus:outline-none disabled:opacity-50";
  const row =
    "border-b border-[color-mix(in_srgb,var(--order-ink,#15231f)_10%,transparent)] last:border-b-0";

  return (
    <section
      className="overflow-hidden border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white"
      aria-label="Workspace scope"
    >
      <div className="flex items-center justify-between gap-2 border-b border-[color-mix(in_srgb,var(--order-ink,#15231f)_10%,transparent)] bg-[color-mix(in_srgb,var(--pos-primary,#1D4B3B)_6%,white)] px-3 py-2">
        <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--pos-primary,#1D4B3B)]">
          <Compass className="size-3" aria-hidden />
          Scope
        </p>
        <span
          className="size-1.5 shrink-0 rounded-full"
          style={{ background: accent }}
          aria-hidden
        />
      </div>

      <div className="px-3">
        <div className={row}>
          <label className="pt-2.5 block text-[10px] font-semibold uppercase tracking-[0.08em] text-[color-mix(in_srgb,var(--order-ink,#15231f)_48%,transparent)]">
            Branch
          </label>
          {showBranchPicker ? (
            <BranchSwitcher
              variant="inline"
              branches={branches}
              branchId={branchId}
              onChange={onBranchChange}
              loading={branchesLoading}
              canManage={canManageBranches}
              onCreated={onBranchCreated}
            />
          ) : branchName ? (
            <p className="flex items-center gap-2 py-2.5 text-[13px] font-medium text-[var(--order-ink,#15231f)]">
              {branchLocked ? (
                <Lock className="size-3.5 shrink-0 text-[color-mix(in_srgb,var(--order-ink,#15231f)_45%,transparent)]" />
              ) : (
                <MapPin className="size-3.5 shrink-0 text-[var(--pos-primary,#1D4B3B)]" />
              )}
              <span className="truncate">{branchName}</span>
            </p>
          ) : null}
        </div>

        <div className={row}>
          <label className="pt-2.5 block text-[10px] font-semibold uppercase tracking-[0.08em] text-[color-mix(in_srgb,var(--order-ink,#15231f)_48%,transparent)]">
            Department
          </label>
          {departmentLocked ? (
            <p className="flex items-center gap-2 py-2.5 text-[13px] font-medium text-[var(--order-ink,#15231f)]">
              <Lock className="size-3.5 shrink-0 text-[color-mix(in_srgb,var(--order-ink,#15231f)_45%,transparent)]" />
              <span className="truncate">
                {itemTypes.find((t) => t.id === itemTypeId)?.label ??
                  "Department"}
              </span>
            </p>
          ) : (
            <div className="relative">
              <select
                className={field}
                value={itemTypeId}
                onChange={(e) => onItemTypeChange(e.target.value)}
                disabled={itemTypesLoading || itemTypes.length === 0}
              >
                {itemTypes.length === 0 ? (
                  <option value="">
                    {itemTypesLoading ? "Loading…" : "No departments"}
                  </option>
                ) : (
                  <>
                    <option value="">{ALL_DEPARTMENTS_LABEL}</option>
                    {itemTypes.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label}
                        {t.isDefault ? " ★" : ""}
                      </option>
                    ))}
                  </>
                )}
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-0 top-1/2 size-3.5 -translate-y-1/2 text-[color-mix(in_srgb,var(--order-ink,#15231f)_40%,transparent)]"
                aria-hidden
              />
            </div>
          )}
        </div>

        {showShelfZonePicker && onAisleChange ? (
          <div className={row}>
            <label className="pt-2.5 block text-[10px] font-semibold uppercase tracking-[0.08em] text-[color-mix(in_srgb,var(--order-ink,#15231f)_48%,transparent)]">
              Shelf zone
            </label>
            <div className="relative">
              <select
                className={field}
                value={aisleId}
                onChange={(e) => onAisleChange(e.target.value)}
                disabled={aislesLoading || aisles.length === 0}
                aria-label="Select shelf zone"
              >
                {aisles.length === 0 ? (
                  <option value="">
                    {aislesLoading
                      ? "Loading…"
                      : itemTypeId.trim()
                        ? "No zones in department"
                        : "No shelf zones"}
                  </option>
                ) : (
                  <>
                    <option value="">{ALL_SHELF_ZONES_LABEL}</option>
                    {showUnassignedAisleOption ? (
                      <option value={UNASSIGNED_SHELF_ZONE_VALUE}>
                        No shelf zone
                      </option>
                    ) : null}
                    {aisles.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({a.code})
                        {itemTypeId.trim() && a.productCount != null
                          ? ` · ${a.productCount}`
                          : ""}
                      </option>
                    ))}
                  </>
                )}
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-0 top-1/2 size-3.5 -translate-y-1/2 text-[color-mix(in_srgb,var(--order-ink,#15231f)_40%,transparent)]"
                aria-hidden
              />
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}

export function TabletMoreSheet({
  open,
  onClose,
  userDisplayName,
  userEmail,
  tenantTitle,
  logoUrl,
  faviconUrl,
  userInitial,
  primaryColor,
  storeTypes,
  sections,
  searchSections,
  pathname,
  branchName,
  branchLocked,
  branches,
  branchId,
  branchesLoading,
  onBranchChange,
  showBranchPicker,
  canManageBranches = false,
  onBranchCreated,
  itemTypes,
  itemTypeId,
  itemTypesLoading,
  onItemTypeChange,
  departmentLocked = false,
  aisles = [],
  aisleId = "",
  aislesLoading = false,
  onAisleChange,
  showShelfZonePicker = false,
  showUnassignedAisleOption = true,
  onLogout,
  itemIsActive,
  compactNav = false,
  badgeByHref,
  myPayHref,
  profileHref,
  quickLinks = [],
  walletTools,
  onOpenWorkspace,
}: TabletMoreSheetProps) {
  const accent = "#1D4B3B";
  const greeting = greetingForHour(new Date().getHours());
  const [search, setSearch] = useState("");
  const [sectionId, setSectionId] = useState(() =>
    resolveSectionId(sections, pathname, itemIsActive),
  );

  useEffect(() => {
    if (!open) {
      setSearch("");
      return;
    }
    setSectionId(resolveSectionId(sections, pathname, itemIsActive));
  }, [open, sections, pathname, itemIsActive]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  const searchHits = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    const hits: {
      href: string;
      label: string;
      section: TabletNavSection;
    }[] = [];
    for (const section of searchSections ?? sections) {
      for (const item of section.items) {
        if (
          compactNav &&
          profileHref &&
          item.href === profileHref
        ) {
          continue;
        }
        if (item.label.toLowerCase().includes(q)) {
          hits.push({ ...item, section });
        }
      }
    }
    return hits;
  }, [search, sections, searchSections, compactNav, profileHref]);

  const activeSection = useMemo(
    () => sections.find((s) => s.id === sectionId) ?? sections[0],
    [sections, sectionId],
  );

  let currentItem: {
    item: TabletNavSection["items"][number];
    section: TabletNavSection;
  } | null = null;
  for (const section of sections) {
    for (const item of section.items) {
      if (itemIsActive(pathname, item.href)) {
        currentItem = { item, section };
        break;
      }
    }
    if (currentItem) break;
  }

  const compactSections = useMemo(() => {
    if (!compactNav || !profileHref) return sections;
    return sections
      .map((section) => ({
        ...section,
        items: section.items.filter((item) => item.href !== profileHref),
      }))
      .filter((section) => section.items.length > 0);
  }, [compactNav, profileHref, sections]);

  const runQuickLink = (link: MoreQuickLink) => {
    if (link.action === "support") {
      onClose();
      requestOpenSupportChat();
      return;
    }
    if (link.action === "guide") {
      onClose();
      requestOpenGuideChat();
      return;
    }
    if (link.workspace && onOpenWorkspace) {
      onClose();
      window.setTimeout(() => onOpenWorkspace(link.workspace!), 40);
      return;
    }
    onClose();
  };

  if (!open) return null;

  const sheetStyle = {
    "--tablet-accent": "#1D4B3B",
    "--pos-primary": "#1D4B3B",
    "--order-ink": "#121A16",
  } as CSSProperties;

  const ink = "text-[var(--order-ink,#15231f)]";
  const mute =
    "text-[color-mix(in_srgb,var(--order-ink,#15231f)_52%,transparent)]";
  const hair =
    "border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)]";

  return (
    <div
      className="tablet-more-sheet premium-portal fixed inset-0 z-50 flex flex-col bg-[var(--op-bg)]"
      role="dialog"
      aria-modal="true"
      aria-label="App menu"
      style={sheetStyle}
    >
      {/* Identity */}
      <header
        className="relative shrink-0 border-b bg-[var(--op-surface)] px-4 pb-3 pt-[max(0.5rem,env(safe-area-inset-top))] sm:px-5"
        style={{
          borderColor:
            "color-mix(in srgb, var(--order-ink, #15231f) 10%, transparent)",
        }}
      >
        <div className="mx-auto mb-2 flex justify-center sm:hidden" aria-hidden>
          <span className="h-0.5 w-8 bg-[color-mix(in_srgb,var(--order-ink,#15231f)_22%,transparent)]" />
        </div>
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <div
              className="relative flex size-10 shrink-0 items-center justify-center bg-[var(--op-accent)] text-[14px] font-semibold tracking-[-0.02em] text-[var(--op-surface)]"
              aria-hidden
            >
              {userInitial}
              <span className="pointer-events-none absolute -bottom-0.5 -right-0.5 flex size-4 items-center justify-center overflow-hidden bg-[var(--op-surface)] ring-2 ring-[var(--op-surface)]">
                <TenantLogo
                  brand={tenantTitle}
                  logoUrl={logoUrl}
                  faviconUrl={faviconUrl}
                  primaryColor={primaryColor}
                  storeTypes={storeTypes}
                  variant="sidebar-mark"
                />
              </span>
            </div>
            <div className="min-w-0">
              <p
                className={cn(
                  "truncate text-[15px] font-semibold leading-tight tracking-[-0.02em]",
                  ink,
                )}
              >
                {userDisplayName}
              </p>
              <p className={cn("truncate text-[11px]", mute)}>
                {currentItem
                  ? currentItem.item.label
                  : greeting}
                {userEmail?.trim() && userEmail !== userDisplayName && !currentItem
                  ? ` · ${tenantTitle}`
                  : null}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={cn(
              "flex size-9 shrink-0 items-center justify-center border bg-[var(--op-surface)] transition-colors",
              hair,
              mute,
              "hover:border-[var(--pos-primary,#1D4B3B)] hover:text-[var(--pos-primary,#1D4B3B)]",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--pos-primary,#1D4B3B)]",
            )}
            aria-label="Close menu"
          >
            <X className="size-4" />
          </button>
        </div>
      </header>

      {walletTools ? (
        <div className="shrink-0 px-4 pt-3 sm:px-5">
          <p
            className={cn(
              "mb-2 px-0.5 text-[10px] font-bold uppercase tracking-[0.14em]",
              mute,
            )}
          >
            Wallet
          </p>
          <div
            className={cn(
              "flex flex-wrap items-center gap-2 border bg-[var(--op-surface)] p-2.5",
              hair,
            )}
          >
            {walletTools}
          </div>
        </div>
      ) : null}

      {profileHref || myPayHref ? (
        <div className="shrink-0 px-4 pt-3 sm:px-5">
          {profileHref ? (
            <Link
              href={profileHref}
              onClick={onClose}
              className={cn(
                "group flex items-center gap-3 border bg-white px-3.5 py-3 transition-colors",
                hair,
                "hover:border-[var(--pos-primary,#1D4B3B)]",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--pos-primary,#1D4B3B)]",
              )}
            >
              <span className="flex size-9 shrink-0 items-center justify-center bg-[color-mix(in_srgb,var(--pos-primary,#1D4B3B)_12%,white)] text-[var(--pos-primary,#1D4B3B)]">
                <UserRound className="size-4" strokeWidth={1.75} aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className={cn("block text-[13px] font-semibold tracking-[-0.01em]", ink)}>
                  My profile
                </span>
                <span className={cn("block text-[11px]", mute)}>
                  Pay & concerns
                </span>
              </span>
              <ChevronRight
                className={cn(
                  "size-4 shrink-0 transition-transform group-hover:translate-x-0.5",
                  mute,
                )}
                aria-hidden
              />
            </Link>
          ) : myPayHref ? (
            <Link
              href={myPayHref}
              onClick={onClose}
              className={cn(
                "group flex items-center gap-3 border bg-white px-3.5 py-3 transition-colors",
                hair,
                "hover:border-[var(--pos-primary,#1D4B3B)]",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--pos-primary,#1D4B3B)]",
              )}
            >
              <span className="flex size-9 shrink-0 items-center justify-center bg-[color-mix(in_srgb,var(--pos-primary,#1D4B3B)_12%,white)] text-[var(--pos-primary,#1D4B3B)]">
                <Banknote className="size-4" strokeWidth={1.75} aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className={cn("block text-[13px] font-semibold tracking-[-0.01em]", ink)}>
                  My pay
                </span>
                <span className={cn("block text-[11px]", mute)}>
                  Advances & slips
                </span>
              </span>
              <ChevronRight
                className={cn(
                  "size-4 shrink-0 transition-transform group-hover:translate-x-0.5",
                  mute,
                )}
                aria-hidden
              />
            </Link>
          ) : null}
        </div>
      ) : null}

      {quickLinks.length > 0 ? (
        <div className="shrink-0 px-4 pt-3 sm:px-5">
          <p
            className={cn(
              "mb-2 px-0.5 text-[10px] font-bold uppercase tracking-[0.14em]",
              mute,
            )}
          >
            Jump to
          </p>
          <div className="grid grid-cols-3 gap-px overflow-hidden border bg-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)]" style={{ borderColor: "color-mix(in srgb, var(--order-ink, #15231f) 12%, transparent)" }}>
            {quickLinks.map((link) => {
              const Icon = link.icon;
              const className = cn(
                "group flex min-h-[4.5rem] flex-col items-center justify-center gap-1.5 bg-white px-1.5 py-2.5 text-center transition-colors",
                "active:bg-[color-mix(in_srgb,var(--pos-primary,#1D4B3B)_8%,white)]",
                "hover:bg-[color-mix(in_srgb,var(--pos-primary,#1D4B3B)_5%,white)]",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--pos-primary,#1D4B3B)]",
              );
              const body = (
                <>
                  <span className="flex size-8 items-center justify-center bg-[color-mix(in_srgb,var(--pos-primary,#1D4B3B)_10%,white)] text-[var(--pos-primary,#1D4B3B)]">
                    <Icon className="size-4" strokeWidth={1.9} aria-hidden />
                  </span>
                  <span
                    className={cn(
                      "max-w-full truncate text-[11px] font-semibold leading-tight tracking-[-0.02em]",
                      ink,
                    )}
                  >
                    {link.label}
                  </span>
                </>
              );
              if (link.workspace || link.action) {
                return (
                  <button
                    key={link.id}
                    type="button"
                    onClick={() => runQuickLink(link)}
                    className={className}
                    title={link.hint}
                    aria-label={link.hint ? `${link.label}: ${link.hint}` : link.label}
                  >
                    {body}
                  </button>
                );
              }
              return (
                <Link
                  key={link.id}
                  href={link.href ?? "#"}
                  onClick={onClose}
                  className={className}
                  title={link.hint}
                  aria-label={link.hint ? `${link.label}: ${link.hint}` : link.label}
                >
                  {body}
                </Link>
              );
            })}
            {Array.from({
              length: (3 - (quickLinks.length % 3)) % 3,
            }).map((_, index) => (
              <span
                key={`jump-filler-${index}`}
                aria-hidden
                className="min-h-[4.5rem] bg-[var(--op-surface)]"
              />
            ))}
          </div>
        </div>
      ) : null}

      <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden px-4 pt-3 sm:px-5">
        <MoreWorkspaceConsole
          accent={accent}
          branchName={branchName}
          branchLocked={branchLocked}
          branches={branches}
          branchId={branchId}
          branchesLoading={branchesLoading}
          onBranchChange={onBranchChange}
          showBranchPicker={showBranchPicker}
          canManageBranches={canManageBranches}
          onBranchCreated={onBranchCreated}
          itemTypes={itemTypes}
          itemTypeId={itemTypeId}
          itemTypesLoading={itemTypesLoading}
          onItemTypeChange={onItemTypeChange}
          departmentLocked={departmentLocked}
          aisles={aisles}
          aisleId={aisleId}
          aislesLoading={aislesLoading}
          onAisleChange={onAisleChange}
          showShelfZonePicker={showShelfZonePicker}
          showUnassignedAisleOption={showUnassignedAisleOption}
        />

        <div className="relative mt-3 shrink-0">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-[color-mix(in_srgb,var(--order-ink,#15231f)_40%,transparent)]"
            aria-hidden
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Jump to any screen…"
            className={cn(
              "h-10 w-full border bg-white pl-9 pr-9 text-[13px] tracking-[-0.01em]",
              hair,
              ink,
              "placeholder:text-[color-mix(in_srgb,var(--order-ink,#15231f)_40%,transparent)]",
              "focus-visible:border-[var(--pos-primary,#1D4B3B)] focus-visible:outline-none",
              "focus-visible:ring-1 focus-visible:ring-[var(--pos-primary,#1D4B3B)]",
            )}
            aria-label="Search navigation"
          />
          {search ? (
            <button
              type="button"
              onClick={() => setSearch("")}
              className={cn(
                "absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5",
                mute,
                "hover:text-[var(--order-ink,#15231f)]",
              )}
              aria-label="Clear search"
            >
              <X className="size-3.5" />
            </button>
          ) : null}
        </div>

        <div className="mt-3 min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[max(1rem,env(safe-area-inset-bottom))]">
          {compactNav ? (
            <div className="space-y-5">
              {(search.trim()
                ? [
                    {
                      id: "search",
                      title: searchHits.length
                        ? `${searchHits.length} match${searchHits.length === 1 ? "" : "es"}`
                        : "No matches",
                      blurb: "",
                      icon: Search,
                      items: searchHits.map(({ href, label }) => ({
                        href,
                        label,
                      })),
                    } satisfies TabletNavSection,
                  ]
                : compactSections
              ).map((section) => {
                const Icon = section.icon;
                const sectionHasActive = section.items.some((item) =>
                  itemIsActive(pathname, item.href),
                );
                if (search.trim() && section.items.length === 0) {
                  return (
                    <p
                      key={section.id}
                      className={cn(
                        "border border-dashed bg-white px-4 py-10 text-center text-[13px]",
                        hair,
                        mute,
                      )}
                    >
                      Try a different keyword — stock, order, support…
                    </p>
                  );
                }
                return (
                  <div key={section.id}>
                    <div className="mb-2 flex items-center gap-2 px-0.5">
                      <Icon
                        className={cn(
                          "size-3.5 shrink-0",
                          sectionHasActive
                            ? "text-[var(--pos-primary,#1D4B3B)]"
                            : mute,
                        )}
                        strokeWidth={1.75}
                        aria-hidden
                      />
                      <p
                        className={cn(
                          "text-[10px] font-bold uppercase tracking-[0.14em]",
                          sectionHasActive
                            ? "text-[var(--pos-primary,#1D4B3B)]"
                            : mute,
                        )}
                      >
                        {section.title}
                      </p>
                    </div>
                    <ul className={cn("divide-y border bg-white", hair)}>
                      {section.items.map((item, index) => {
                        const active = itemIsActive(pathname, item.href);
                        return (
                          <li key={item.href}>
                            <MoreDestControl
                              href={item.href}
                              onClose={onClose}
                              onOpenWorkspace={onOpenWorkspace}
                              className={cn(
                                "tablet-more-link-tile group flex min-h-12 w-full items-center gap-3 px-3.5 py-3 text-left transition-colors",
                                active
                                  ? "bg-[color-mix(in_srgb,var(--pos-primary,#1D4B3B)_9%,white)]"
                                  : "hover:bg-[color-mix(in_srgb,var(--order-ink,#15231f)_3%,white)]",
                                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--pos-primary,#1D4B3B)]",
                              )}
                              style={{ animationDelay: `${index * 0.025}s` }}
                            >
                              <span
                                className={cn(
                                  "size-1.5 shrink-0",
                                  active
                                    ? "bg-[var(--pos-primary,#1D4B3B)]"
                                    : "bg-[color-mix(in_srgb,var(--order-ink,#15231f)_18%,transparent)]",
                                )}
                                aria-hidden
                              />
                              <span
                                className={cn(
                                  "min-w-0 flex-1 truncate text-[13px] tracking-[-0.01em]",
                                  active
                                    ? "font-semibold text-[var(--pos-primary,#1D4B3B)]"
                                    : cn("font-medium", ink),
                                )}
                              >
                                {item.label}
                              </span>
                              {badgeByHref?.[item.href] ? (
                                <span className="inline-flex h-[18px] min-w-[18px] shrink-0 items-center justify-center bg-[var(--pos-primary,#1D4B3B)] px-1 text-[10px] font-bold leading-none text-white">
                                  {badgeByHref[item.href] > 9
                                    ? "9+"
                                    : badgeByHref[item.href]}
                                </span>
                              ) : null}
                              <ChevronRight
                                className={cn(
                                  "size-4 shrink-0 opacity-35 transition-transform group-hover:translate-x-0.5 group-hover:opacity-70",
                                  active &&
                                    "text-[var(--pos-primary,#1D4B3B)] opacity-100",
                                )}
                                aria-hidden
                              />
                            </MoreDestControl>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })}
            </div>
          ) : search.trim() ? (
            <div>
              <p
                className={cn(
                  "mb-2 px-0.5 text-[10px] font-bold uppercase tracking-[0.14em]",
                  mute,
                )}
              >
                {searchHits.length > 0
                  ? `${searchHits.length} match${searchHits.length === 1 ? "" : "es"}`
                  : "No matches"}
              </p>
              {searchHits.length > 0 ? (
                <ul className={cn("divide-y border bg-white", hair)}>
                  {searchHits.map((hit, index) => {
                    const active = itemIsActive(pathname, hit.href);
                    const SectionIcon = hit.section.icon;
                    return (
                      <li key={`${hit.href}-${hit.section.id}`}>
                        <MoreDestControl
                          href={hit.href}
                          onClose={onClose}
                          onOpenWorkspace={onOpenWorkspace}
                          className={cn(
                            "tablet-more-link-tile flex min-h-12 w-full items-center gap-3 px-3.5 py-3 text-left transition-colors",
                            active
                              ? "bg-[color-mix(in_srgb,var(--pos-primary,#1D4B3B)_9%,white)]"
                              : "hover:bg-[color-mix(in_srgb,var(--order-ink,#15231f)_3%,white)]",
                          )}
                          style={{ animationDelay: `${index * 0.025}s` }}
                        >
                          <SectionIcon
                            className={cn("size-4 shrink-0", mute)}
                            strokeWidth={1.75}
                            aria-hidden
                          />
                          <span className="min-w-0 flex-1">
                            <span
                              className={cn(
                                "block truncate text-[13px] font-medium",
                                active
                                  ? "font-semibold text-[var(--pos-primary,#1D4B3B)]"
                                  : ink,
                              )}
                            >
                              {hit.label}
                            </span>
                            <span className={cn("block text-[10px]", mute)}>
                              {hit.section.title}
                            </span>
                          </span>
                          {badgeByHref?.[hit.href] ? (
                            <span className="inline-flex h-[18px] min-w-[18px] shrink-0 items-center justify-center bg-[var(--pos-primary,#1D4B3B)] px-1 text-[10px] font-bold leading-none text-white">
                              {badgeByHref[hit.href] > 9
                                ? "9+"
                                : badgeByHref[hit.href]}
                            </span>
                          ) : null}
                        </MoreDestControl>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p
                  className={cn(
                    "border border-dashed bg-white px-4 py-10 text-center text-[13px]",
                    hair,
                    mute,
                  )}
                >
                  Try a different keyword — products, stock, settings…
                </p>
              )}
            </div>
          ) : (
            <>
              <div className="mb-3 flex gap-1.5 overflow-x-auto pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {sections.map((section) => {
                  const Icon = section.icon;
                  const selected = section.id === sectionId;
                  const hasActive = section.items.some((item) =>
                    itemIsActive(pathname, item.href),
                  );
                  return (
                    <button
                      key={section.id}
                      type="button"
                      onClick={() => setSectionId(section.id)}
                      className={cn(
                        "tablet-more-section-pill flex shrink-0 items-center gap-2 border px-3 py-2 text-left transition-colors",
                        selected
                          ? "border-[var(--pos-primary,#1D4B3B)] bg-[var(--pos-primary,#1D4B3B)] text-white"
                          : cn(
                              hair,
                              "bg-white",
                              ink,
                              "hover:border-[color-mix(in_srgb,var(--order-ink,#15231f)_22%,transparent)]",
                            ),
                      )}
                    >
                      <Icon
                        className={cn(
                          "size-3.5 shrink-0",
                          selected
                            ? "text-white"
                            : hasActive
                              ? "text-[var(--pos-primary,#1D4B3B)]"
                              : mute,
                        )}
                        strokeWidth={1.75}
                        aria-hidden
                      />
                      <span className="max-w-[7.5rem] truncate text-[12px] font-semibold tracking-[-0.01em]">
                        {section.title}
                      </span>
                    </button>
                  );
                })}
              </div>

              {activeSection ? (
                <div>
                  <p className={cn("mb-2 px-0.5 text-[12px]", mute)}>
                    {activeSection.blurb}
                  </p>
                  <ul className={cn("divide-y border bg-white sm:grid sm:grid-cols-2 sm:gap-px sm:divide-y-0 sm:border-0 sm:bg-[color-mix(in_srgb,var(--order-ink,#15231f)_10%,transparent)]", hair)}>
                    {activeSection.items.map((item, index) => {
                      const active = itemIsActive(pathname, item.href);
                      return (
                        <li key={item.href} className="sm:bg-white">
                          <MoreDestControl
                            href={item.href}
                            onClose={onClose}
                            onOpenWorkspace={onOpenWorkspace}
                            className={cn(
                              "tablet-more-link-tile group flex min-h-12 w-full items-center gap-3 px-3.5 py-3.5 text-left transition-colors sm:min-h-[4.25rem] sm:flex-col sm:items-start sm:justify-between",
                              active
                                ? "bg-[color-mix(in_srgb,var(--pos-primary,#1D4B3B)_9%,white)]"
                                : "hover:bg-[color-mix(in_srgb,var(--order-ink,#15231f)_3%,white)]",
                            )}
                            style={{ animationDelay: `${index * 0.03}s` }}
                          >
                            <span className="flex w-full items-center justify-between gap-2">
                              <span
                                className={cn(
                                  "size-1.5 shrink-0 sm:mt-1",
                                  active
                                    ? "bg-[var(--pos-primary,#1D4B3B)]"
                                    : "bg-[color-mix(in_srgb,var(--order-ink,#15231f)_18%,transparent)]",
                                )}
                                aria-hidden
                              />
                              <ChevronRight
                                className={cn(
                                  "size-4 shrink-0 opacity-30 transition-transform group-hover:translate-x-0.5 sm:ml-auto",
                                  active &&
                                    "text-[var(--pos-primary,#1D4B3B)] opacity-100",
                                )}
                                aria-hidden
                              />
                            </span>
                            <span
                              className={cn(
                                "flex min-w-0 flex-1 items-center justify-between gap-2 text-[13px] font-semibold tracking-[-0.01em] sm:mt-2 sm:w-full",
                                active
                                  ? "text-[var(--pos-primary,#1D4B3B)]"
                                  : ink,
                              )}
                            >
                              <span className="truncate">{item.label}</span>
                              {badgeByHref?.[item.href] ? (
                                <span className="inline-flex h-[18px] min-w-[18px] shrink-0 items-center justify-center bg-[var(--pos-primary,#1D4B3B)] px-1 text-[10px] font-bold leading-none text-white">
                                  {badgeByHref[item.href] > 9
                                    ? "9+"
                                    : badgeByHref[item.href]}
                                </span>
                              ) : null}
                            </span>
                          </MoreDestControl>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : null}
            </>
          )}

          <div className="mt-6 flex flex-col items-center gap-2 border-t border-[color-mix(in_srgb,var(--order-ink,#15231f)_10%,transparent)] pt-4">
            <button
              type="button"
              onClick={onLogout}
              className={cn(
                "inline-flex h-10 w-full max-w-xs items-center justify-center gap-2 border bg-white text-[13px] font-medium transition-colors",
                hair,
                "text-rose-700 hover:border-rose-600/40 hover:bg-rose-50",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-600/40",
              )}
            >
              <LogOut className="size-4" aria-hidden />
              Sign out
            </button>
            <p className={cn("text-[10px] tracking-[-0.01em]", mute)}>
              {tenantTitle}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
