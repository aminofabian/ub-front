"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import {
  AlertTriangle,
  Banknote,
  Building2,
  Calculator,
  ChevronRight,
  ClipboardList,
  Clock,
  DoorOpen,
  Coins,
  FileText,
  HandCoins,
  Layers,
  MapPin,
  Pencil,
  Receipt,
  Scale,
  Search,
  Wallet,
  X,
} from "lucide-react";

import {
  DASHBOARD_MAX_WIDE,
  DASHBOARD_TABLE_SURFACE,
  DashboardAccessDenied,
  DashboardFeedback,
  DashboardLoading,
  DashboardPageHero,
  DashboardQuickLinks,
} from "@/components/dashboard-page-ui";
import { Button } from "@/components/ui/button";
import { useDashboard } from "@/components/dashboard-provider";
import { useSyncBranchFilter } from "@/hooks/use-session-scope";
import { APP_ROUTES } from "@/lib/config";
import { useRouter, useSearchParams } from "next/navigation";
import {
  fetchBranches,
  fetchCurrentShift,
  fetchDrawerBalances,
  postCloseShift,
  fetchShiftDetail,
  fetchShiftDrawouts,
  fetchShifts,
  fetchDrawout,
  fetchPendingDrawouts,
  type BranchRecord,
  type DenominationRecord,
  type DrawerBalanceRecord,
  type DrawerBalanceRowRecord,
  type DrawoutRecord,
  type ShiftListItem,
  type ShiftRecord,
} from "@/lib/api";
import { hasPermission, Permission } from "@/lib/permissions";
import { cashierMayRecordDrawout } from "@/lib/pos-cashier-capabilities";
import { humanTillLabel } from "@/lib/till-device";
import { cn } from "@/lib/utils";
import { IS_DESKTOP } from "@/lib/runtime";
import { useFeatureFlags } from "@/components/providers/tenant-provider";
import { isShiftsDisabled } from "@/lib/shift-settings";
import { useTurnOffShifts } from "@/components/setup/use-turn-off-shifts";

import {
  KES_DENOMINATIONS,
  VARIANCE_THRESHOLD_RED,
  moneyStr,
  varianceColor,
  denomTotal,
  denomsToQuantities,
  OpenShiftModal,
  EditOpeningCountModal,
  CloseShiftModal,
  DrawoutModal,
  DRAWOUT_CATEGORIES,
} from "@/components/shifts/shift-action-modals";
import { DrawoutApprovalActions } from "@/components/shifts/drawout-approval-actions";
import {
  SalesPeriodChip,
  salesHair,
  salesPaper,
  salesSurface,
} from "@/components/sales/sales-surface";

const ROSTER_WASH =
  "bg-[color-mix(in_srgb,var(--order-ink,#15231f)_2%,#f9fbfa)]";

/* Shifts theatre — roster | dossier (Sales room language). */

const STATUS_OPTIONS = [
  { value: "", label: "All shifts" },
  { value: "open", label: "Open" },
  ...(IS_DESKTOP ? [{ value: "open_remote", label: "Open online" } as const] : []),
  { value: "suspended", label: "Suspended" },
  { value: "closed", label: "Closed" },
  { value: "reconciled", label: "Reconciled" },
] as const;

const DRAWOUT_STATUS_BADGE: Record<string, string> = {
  PENDING_APPROVAL:
    "border-amber-700/30 text-amber-900 bg-[color-mix(in_srgb,#b45309_6%,white)]",
  APPROVED:
    "border-[color-mix(in_srgb,var(--pos-primary,#0f766e)_40%,transparent)] text-[var(--pos-primary,#0f766e)] bg-[color-mix(in_srgb,var(--pos-primary,#0f766e)_6%,white)]",
  REJECTED: "border-destructive/30 text-destructive bg-destructive/[0.04]",
  VOIDED: "border-[color-mix(in_srgb,var(--order-ink,#15231f)_14%,transparent)] text-muted-foreground line-through",
  EXPIRED: "border-[color-mix(in_srgb,var(--order-ink,#15231f)_14%,transparent)] text-muted-foreground",
};

/** Ledger convention: money renders in monospace tabular figures. */
const NUM = "font-mono tabular-nums";

/** Soft Sales panel shell. */
const CARD = cn(salesSurface, "overflow-hidden");

// ─── Helpers ───────────────────────────────────────────────────────────────

function moneyStrCompact(v: number | string | null | undefined): string {
  if (v == null) return "—";
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return String(v);
  if (Math.abs(n) >= 1_000_000) return (n / 1_000_000).toFixed(1) + "M";
  if (Math.abs(n) >= 1_000) return (n / 1_000).toFixed(1) + "K";
  return n.toFixed(0);
}

function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  try {
    return new Intl.DateTimeFormat("en-KE", {
      dateStyle: "short",
      timeStyle: "short",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function fmtShortDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  try {
    return new Intl.DateTimeFormat("en-KE", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function varianceBgColor(v: number | string | null | undefined): string {
  if (v == null) return "";
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return "";
  const abs = Math.abs(n);
  if (abs === 0)
    return "border-[color-mix(in_srgb,var(--pos-primary,#0f766e)_40%,transparent)] text-[var(--pos-primary,#0f766e)]";
  if (abs < VARIANCE_THRESHOLD_RED)
    return "border-amber-700/30 text-amber-900";
  return "border-[#9a2e16]/35 text-[#9a2e16]";
}

function liveDrawoutTotals(drawouts: DrawoutRecord[]) {
  let approved = 0;
  let pending = 0;
  for (const d of drawouts) {
    const n = typeof d.amount === "number" ? d.amount : Number(d.amount);
    if (!Number.isFinite(n)) continue;
    if (d.status === "APPROVED") approved += n;
    else if (d.status === "PENDING_APPROVAL") pending += n;
  }
  return { approved, pending, live: approved + pending };
}

function toNum(v: number | string | null | undefined): number | null {
  if (v == null) return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * Net cash movement (Closing − Opening) is directional, not a variance, so it
 * never reuses the red/amber severity scale. Zero is muted; inflow and outflow
 * get subtle, neutral directional cues for scanning.
 */
function changeColor(v: number | null | undefined): string {
  if (v == null || v === 0) return "text-muted-foreground";
  return v > 0
    ? "text-emerald-700 dark:text-emerald-400"
    : "text-orange-700 dark:text-orange-400";
}

function signedMoney(v: number): string {
  return `${v > 0 ? "+" : v < 0 ? "−" : ""}${moneyStr(Math.abs(v))}`;
}

function statusBadgeClass(status: string): string {
  switch (status) {
    case "open":
    case "open_remote":
      return "border-[color-mix(in_srgb,var(--pos-primary,#0f766e)_40%,transparent)] text-[var(--pos-primary,#0f766e)]";
    case "suspended":
      return "border-amber-700/30 text-amber-900";
    case "closed":
      return "border-[#9a2e16]/35 text-[#9a2e16]";
    case "reconciled":
      return "border-[color-mix(in_srgb,var(--order-ink,#15231f)_25%,transparent)] text-foreground";
    default:
      return "border-[color-mix(in_srgb,var(--order-ink,#15231f)_14%,transparent)] text-muted-foreground";
  }
}

function statusLabel(status: string): string {
  switch (status) {
    case "open":
      return "Open";
    // Desktop: a shift open in the online shop or on another till. Shown,
    // never sold into or closed from here.
    case "open_remote":
      return "Open online";
    case "suspended":
      return "Suspended";
    case "closed":
      return "Closed";
    case "reconciled":
      return "Reconciled";
    default:
      return status;
  }
}

/** Severity square for a variance figure — shared with the legend. */
function varianceDot(v: number | null | undefined): string | null {
  if (v == null) return null;
  const abs = Math.abs(v);
  if (abs === 0) return "bg-[var(--pos-primary,#0f766e)]";
  if (abs < VARIANCE_THRESHOLD_RED) return "bg-amber-700";
  return "bg-[#9a2e16]";
}

/** Status square — the board's row-state vocabulary. */
function statusDotClass(status: string): string {
  switch (status) {
    case "open":
    case "open_remote":
      return "bg-[var(--pos-primary,#0f766e)]";
    case "suspended":
      return "bg-amber-700";
    case "closed":
      return "bg-[#9a2e16]";
    case "reconciled":
      return "bg-[var(--order-ink,#15231f)]";
    default:
      return "bg-muted-foreground";
  }
}

/** Two-letter monogram for a cashier, e.g. "John Doe" → "JD". */
function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

// ─── Shared atoms ──────────────────────────────────────────────────────────

/** Variant badge for shift status. */
function StatusBadge({ status }: { status: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.06em]",
        statusBadgeClass(status),
      )}
    >
      <span
        className={cn("size-1.5 shrink-0", statusDotClass(status))}
        aria-hidden
      />
      {statusLabel(status)}
    </span>
  );
}

/** Compact key explaining the variance colour scale. */
function VarianceLegend({ className }: { className?: string }) {
  const items = [
    { dot: "bg-[var(--pos-primary,#0f766e)]", label: "Balanced" },
    { dot: "bg-amber-700", label: `Minor · <${VARIANCE_THRESHOLD_RED}` },
    { dot: "bg-[#9a2e16]", label: `Review · ≥${VARIANCE_THRESHOLD_RED}` },
  ];
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-medium",
        className ?? "text-muted-foreground",
      )}
    >
      {items.map((it) => (
        <span key={it.label} className="inline-flex items-center gap-1.5">
          <span className={cn("size-1.5 shrink-0", it.dot)} aria-hidden />
          <span className="tabular-nums">{it.label}</span>
        </span>
      ))}
    </div>
  );
}

/** Centered empty / prompt state for a pane. */
function PanelEmptyState({
  icon: Icon,
  title,
  hint,
}: {
  icon: LucideIcon;
  title: string;
  hint?: string;
}) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
      <span className="flex size-12 items-center justify-center border border-border/60 bg-muted/40 text-muted-foreground/70 shadow-none">
        <Icon className="size-5" aria-hidden />
      </span>
      <div className="space-y-1">
        <p className="text-sm font-medium text-foreground">{title}</p>
        {hint ? (
          <p className="mx-auto max-w-[220px] text-xs leading-relaxed text-muted-foreground">
            {hint}
          </p>
        ) : null}
      </div>
    </div>
  );
}

/** Receipt-style row with a dotted leader connecting label to figure. */
function LeaderRow({
  label,
  value,
  valueClassName,
  strong,
}: {
  label: ReactNode;
  value: ReactNode;
  valueClassName?: string;
  strong?: boolean;
}) {
  return (
    <div className="flex items-baseline gap-2">
      <dt
        className={cn(
          "shrink-0 text-muted-foreground",
          strong && "font-medium text-foreground",
        )}
      >
        {label}
      </dt>
      <span
        className="min-w-4 flex-1 translate-y-[-3px] border-b border-dotted border-border/60"
        aria-hidden
      />
      <dd
        className={cn(
          "shrink-0 font-medium text-foreground",
          NUM,
          valueClassName,
        )}
      >
        {value}
      </dd>
    </div>
  );
}

/** Free-text note / reason block with an icon label. */
function NoteBlock({
  icon: Icon,
  label,
  text,
  tone = "default",
}: {
  icon: LucideIcon;
  label: string;
  text: string;
  tone?: "default" | "flag";
}) {
  const flag = tone === "flag";
  return (
    <div
      className={cn(
        "space-y-1.5 border p-3",
        flag
          ? "border-amber-500/30 bg-amber-500/[0.06]"
          : "border-border/60 bg-muted/15",
      )}
    >
      <div className="flex items-center gap-1.5">
        <Icon
          className={cn(
            "size-3.5 shrink-0",
            flag ? "text-amber-600 dark:text-amber-400" : "text-foreground/45",
          )}
          aria-hidden
        />
        <span className="font-sans text-[11px] font-semibold tracking-[-0.02em] text-foreground/70">
          {label}
        </span>
      </div>
      <p className="whitespace-pre-line text-sm leading-relaxed text-foreground">
        {text}
      </p>
    </div>
  );
}

/** Small section heading with a leading icon. */
function SectionLabel({
  icon: Icon,
  text,
}: {
  icon: LucideIcon;
  text: string;
}) {
  return (
    <h4 className="flex items-center gap-1.5 font-sans text-[11px] font-semibold tracking-[-0.02em] text-foreground/70">
      <Icon className="size-3.5 text-foreground/45" aria-hidden />
      {text}
    </h4>
  );
}

// ─── KPI card ──────────────────────────────────────────────────────────────

function KpiCard({
  label,
  value,
  icon: Icon,
  valueClassName,
  dotClassName,
}: {
  label: string;
  value: string;
  icon?: LucideIcon;
  valueClassName?: string;
  dotClassName?: string | null;
}) {
  return (
    <div className={cn(salesSurface, "p-3")}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
          {label}
        </p>
        {dotClassName ? (
          <span
            className={cn("size-1.5 shrink-0", dotClassName)}
            aria-hidden
          />
        ) : Icon ? (
          <Icon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
        ) : null}
      </div>
      <p
        className={cn(
          "mt-1.5 text-lg font-semibold leading-none tracking-[-0.03em] sm:text-xl",
          NUM,
          valueClassName || "text-foreground",
        )}
        style={{ fontFamily: "var(--font-heading)" }}
      >
        {value}
      </p>
    </div>
  );
}

// ─── Board row ─────────────────────────────────────────────────────────────

/**
 * One shift on the roster. Selected fills teal like the store directory;
 * variance stamps use ink / amber / rust.
 */
function ShiftRow({
  shift,
  isSelected,
  onSelect,
  compact = false,
}: {
  shift: ShiftListItem;
  isSelected: boolean;
  onSelect: () => void;
  compact?: boolean;
}) {
  const v = shift.variance;
  const varNum = v != null ? (typeof v === "number" ? v : Number(v)) : null;
  const needsReview =
    varNum != null && Math.abs(varNum) >= VARIANCE_THRESHOLD_RED;

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={isSelected}
      className={cn(
        "group w-full rounded-xl text-left ring-1 transition-colors duration-150",
        isSelected
          ? "bg-[color-mix(in_srgb,var(--pos-primary,#0f766e)_8%,white)] ring-[color-mix(in_srgb,var(--pos-primary,#0f766e)_35%,transparent)]"
          : cn(
              "bg-white ring-black/[0.05]",
              "hover:bg-[color-mix(in_srgb,var(--order-ink,#15231f)_2.5%,white)]",
            ),
        compact && "p-2.5",
      )}
    >
      <div
        className={cn(
          "flex items-start justify-between gap-2",
          compact ? "" : "p-3",
        )}
      >
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <span
            className={cn(
              "flex size-8 shrink-0 items-center justify-center border text-[11px] font-bold tracking-tight",
              isSelected
                ? "border-[var(--pos-primary,#0f766e)] bg-[var(--pos-primary,#0f766e)] text-white"
                : cn(salesHair, "bg-white text-foreground"),
            )}
            aria-hidden
          >
            {initials(shift.cashierName)}
          </span>
          <div className="min-w-0 flex-1">
            <span
              className={cn(
                "block truncate text-sm font-semibold",
                isSelected ? "text-[var(--pos-primary,#0f766e)]" : "text-foreground",
              )}
            >
              {shift.cashierName}
            </span>
            {shift.autoManaged ? (
              <span className="block truncate text-[11px] text-muted-foreground">
                Automatic · shifts were off
              </span>
            ) : null}
            {shift.ownedByTill ? (
              <span className="block truncate text-[11px] text-muted-foreground">
                On the shop computer
              </span>
            ) : null}
            <span className="mt-0.5 flex items-center gap-1 truncate text-xs text-muted-foreground">
              <MapPin className="size-3 shrink-0" aria-hidden />
              <span className="truncate">{shift.branchName}</span>
            </span>
          </div>
        </div>
        <StatusBadge status={shift.status} />
      </div>

      <div
        className={cn(
          "flex items-center gap-2 text-xs text-muted-foreground",
          compact ? "mt-2" : "mt-0 px-3 pb-3",
        )}
      >
        <span className="inline-flex shrink-0 items-center gap-1">
          <Clock className="size-3" aria-hidden />
          <span className={NUM}>{fmtShortDate(shift.openedAt)}</span>
        </span>
        <span className="h-3 w-px bg-[color-mix(in_srgb,var(--order-ink,#15231f)_14%,transparent)]" aria-hidden />
        <span className="inline-flex shrink-0 items-baseline gap-0.5">
          <span>Float</span>
          <span className={cn("font-medium text-foreground", NUM)}>
            {moneyStrCompact(shift.openingFloat)}
          </span>
        </span>

        {varNum !== null ? (
          <>
            <span className="ml-auto" aria-hidden />
            <span
              className={cn(
                "inline-flex shrink-0 items-center gap-1 border px-1.5 py-0.5 font-medium",
                NUM,
                varianceBgColor(v),
              )}
            >
              {needsReview ? (
                <AlertTriangle
                  className="size-3 text-[#9a2e16]"
                  aria-label="Needs review"
                />
              ) : null}
              {varNum >= 0 ? "+" : ""}
              {moneyStrCompact(v)}
            </span>
          </>
        ) : shift.status === "open" ? (
          <>
            <span className="ml-auto" aria-hidden />
            <ChevronRight
              className="size-3.5 shrink-0 text-muted-foreground/50 transition-transform group-hover:translate-x-0.5"
              aria-hidden
            />
          </>
        ) : null}
      </div>
    </button>
  );
}

// ─── Denominations ─────────────────────────────────────────────────────────

/** Denomination list rendered as a clean ledger card. */
function DenomStackList({
  title,
  denoms,
  total,
}: {
  title: string;
  denoms: DenominationRecord[];
  total: number;
}) {
  const qtyMap = denomsToQuantities(denoms);
  const rows = KES_DENOMINATIONS.map((d) => ({
    d,
    qty: qtyMap[d.value] || 0,
  })).filter((r) => r.qty > 0);

  return (
    <div className={CARD}>
      <div className="flex items-center justify-between border-b border-border/50 bg-muted/25 px-3 py-2">
        <SectionLabel icon={Layers} text={title} />
        <span className={cn("text-sm font-bold text-foreground", NUM)}>
          {moneyStr(total)}
        </span>
      </div>
      <div className="divide-y divide-border/30">
        {rows.map(({ d, qty }) => {
          const amount = d.value * qty;
          return (
            <div
              key={d.value}
              className="flex items-center justify-between px-3 py-1.5 text-xs transition-colors hover:bg-muted/20"
            >
              <span className="flex items-center gap-1.5">
                {d.type === "NOTE" ? (
                  <Banknote className="size-3 text-foreground/40" aria-hidden />
                ) : (
                  <Coins className="size-3 text-foreground/40" aria-hidden />
                )}
                <span className={cn("font-medium text-muted-foreground", NUM)}>
                  {d.value.toLocaleString("en-KE")}
                </span>
                <span className="text-[10px] font-medium text-muted-foreground/70">
                  × {qty}
                </span>
              </span>
              <span className={cn("font-semibold text-foreground", NUM)}>
                {moneyStr(amount)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Denomination comparison view (opening vs closing, plus ledger-expected when available). */
function DenominationComparison({
  openingDenoms,
  closingDenoms,
  expectedDenoms,
  expectedClosingCash,
  countedClosingCash,
  closingVariance,
}: {
  openingDenoms: DenominationRecord[];
  closingDenoms: DenominationRecord[];
  /** Expected ledger quantities (opening + movements) per denomination. */
  expectedDenoms?: DrawerBalanceRowRecord[];
  expectedClosingCash: number | string | null;
  countedClosingCash: number | string | null;
  closingVariance: number | string | null;
}) {
  const openQty = denomsToQuantities(openingDenoms);
  const closeQty = denomsToQuantities(closingDenoms);
  const expectedQty: Record<number, number> = {};
  if (expectedDenoms) {
    for (const row of expectedDenoms) {
      expectedQty[row.denomination] = row.quantity;
    }
  }
  const hasExpected = expectedDenoms != null && expectedDenoms.length > 0;
  const openTotal = denomTotal(openingDenoms);
  const closeTotal = denomTotal(closingDenoms);
  const expectedTotal = Object.entries(expectedQty).reduce(
    (sum, [denom, qty]) => sum + Number(denom) * qty,
    0,
  );
  const netChange = closeTotal - openTotal;
  const expected = toNum(expectedClosingCash);
  const counted = toNum(countedClosingCash);
  const variance = toNum(closingVariance);
  const showReconciliation =
    expected != null || counted != null || variance != null;

  const deltaColor = (v: number) =>
    v < 0
      ? "text-red-600 dark:text-red-400"
      : v > 0
        ? "text-amber-600 dark:text-amber-400"
        : "text-muted-foreground";

  return (
    <div className="space-y-3">
      <div className={cn(DASHBOARD_TABLE_SURFACE, "overflow-hidden")}>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-border/50 bg-muted/25">
                <th
                  scope="col"
                  className="px-3 py-2 text-left font-sans text-[11px] font-semibold tracking-[-0.02em] text-foreground/65 sm:px-4"
                >
                  Denom
                  <span className="ml-1 font-normal normal-case tracking-normal text-muted-foreground/60">
                    (KES)
                  </span>
                </th>
                <th
                  scope="col"
                  className="px-3 py-2 text-right font-sans text-[11px] font-semibold tracking-[-0.02em] text-foreground/65 sm:px-4"
                >
                  Opening
                  <span className="block text-[9px] font-normal normal-case tracking-normal text-muted-foreground/55">
                    qty · total
                  </span>
                </th>
                {hasExpected ? (
                  <th
                    scope="col"
                    title="Opening + ledger movements"
                    className="px-3 py-2 text-right font-sans text-[11px] font-semibold tracking-[-0.02em] text-foreground/65 sm:px-4"
                  >
                    Expected
                    <span className="block text-[9px] font-normal normal-case tracking-normal text-muted-foreground/55">
                      qty · total
                    </span>
                  </th>
                ) : null}
                <th
                  scope="col"
                  className="px-3 py-2 text-right font-sans text-[11px] font-semibold tracking-[-0.02em] text-foreground/65 sm:px-4"
                >
                  Closing
                  <span className="block text-[9px] font-normal normal-case tracking-normal text-muted-foreground/55">
                    qty · total
                  </span>
                </th>
                <th
                  scope="col"
                  title={
                    hasExpected
                      ? "Closing − Expected (per denomination)"
                      : "Net cash movement during the shift (Closing − Opening)"
                  }
                  className="px-3 py-2 text-right font-sans text-[11px] font-semibold tracking-[-0.02em] text-foreground/65 sm:px-4"
                >
                  {hasExpected ? "Variance" : "Change"}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/40">
              {KES_DENOMINATIONS.map((d) => {
                const oQty = openQty[d.value] || 0;
                const eQty = expectedQty[d.value] || 0;
                const cQty = closeQty[d.value] || 0;
                const oTotal = d.value * oQty;
                const eTotal = d.value * eQty;
                const cTotal = d.value * cQty;
                const change = cTotal - oTotal;
                const deltaQty = hasExpected ? cQty - eQty : 0;
                const deltaMoney = hasExpected ? cTotal - eTotal : 0;
                const hasData = oQty > 0 || cQty > 0 || eQty !== 0;
                if (!hasData) return null;
                return (
                  <tr
                    key={d.value}
                    className="transition-colors hover:bg-muted/25"
                  >
                    <td className="px-3 py-1.5 font-medium font-mono tabular-nums sm:px-4">
                      {d.value.toLocaleString("en-KE")}
                    </td>
                    <td className="whitespace-nowrap px-3 py-1.5 text-right sm:px-4">
                      <span className="font-mono tabular-nums text-muted-foreground">
                        {oQty}
                      </span>
                      <span className="mx-1 text-muted-foreground/40">·</span>
                      <span className="font-mono tabular-nums text-foreground">
                        {moneyStr(oTotal)}
                      </span>
                    </td>
                    {hasExpected ? (
                      <td className="whitespace-nowrap px-3 py-1.5 text-right sm:px-4">
                        <span className="font-mono tabular-nums text-muted-foreground">
                          {eQty}
                        </span>
                        <span className="mx-1 text-muted-foreground/40">·</span>
                        <span className="font-mono tabular-nums text-foreground">
                          {moneyStr(eTotal)}
                        </span>
                      </td>
                    ) : null}
                    <td className="whitespace-nowrap px-3 py-1.5 text-right sm:px-4">
                      <span className="font-mono tabular-nums text-muted-foreground">
                        {cQty}
                      </span>
                      <span className="mx-1 text-muted-foreground/40">·</span>
                      <span className="font-mono tabular-nums text-foreground">
                        {moneyStr(cTotal)}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-1.5 text-right sm:px-4">
                      {hasExpected ? (
                        <span className="inline-flex items-center justify-end gap-1.5">
                          {deltaQty !== 0 ? (
                            <span
                              className={cn(
                                "rounded px-1 py-px text-[10px] font-semibold tabular-nums",
                                deltaQty < 0
                                  ? "bg-red-500/15 text-red-700 dark:text-red-300"
                                  : "bg-amber-500/15 text-amber-700 dark:text-amber-300",
                              )}
                            >
                              {deltaQty < 0
                                ? `Short ${-deltaQty}`
                                : `Long ${deltaQty}`}
                            </span>
                          ) : null}
                          <span
                            className={cn(
                              "font-medium font-mono tabular-nums",
                              deltaColor(deltaMoney),
                            )}
                          >
                            {signedMoney(deltaMoney)}
                          </span>
                        </span>
                      ) : (
                        <span
                          className={cn(
                            "font-medium font-mono tabular-nums",
                            changeColor(change),
                          )}
                        >
                          {signedMoney(change)}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot className="border-t border-border/50 bg-muted/30 font-semibold">
              <tr>
                <td className="px-3 py-2 text-[11px] font-semibold tracking-[-0.02em] text-foreground/65 sm:px-4">
                  Total
                </td>
                <td className="whitespace-nowrap px-3 py-2 text-right sm:px-4">
                  <span className="font-mono tabular-nums text-muted-foreground">
                    {Object.values(openQty).reduce((a, b) => a + b, 0)}
                  </span>
                  <span className="mx-1 text-muted-foreground/40">·</span>
                  <span className="font-mono tabular-nums text-foreground">
                    {moneyStr(openTotal)}
                  </span>
                </td>
                {hasExpected ? (
                  <td className="whitespace-nowrap px-3 py-2 text-right sm:px-4">
                    <span className="font-mono tabular-nums text-muted-foreground">
                      {Object.values(expectedQty).reduce((a, b) => a + b, 0)}
                    </span>
                    <span className="mx-1 text-muted-foreground/40">·</span>
                    <span className="font-mono tabular-nums text-foreground">
                      {moneyStr(expectedTotal)}
                    </span>
                  </td>
                ) : null}
                <td className="whitespace-nowrap px-3 py-2 text-right sm:px-4">
                  <span className="font-mono tabular-nums text-muted-foreground">
                    {Object.values(closeQty).reduce((a, b) => a + b, 0)}
                  </span>
                  <span className="mx-1 text-muted-foreground/40">·</span>
                  <span className="font-mono tabular-nums text-foreground">
                    {moneyStr(closeTotal)}
                  </span>
                </td>
                <td
                  className={cn(
                    "px-3 py-2 text-right font-mono tabular-nums sm:px-4",
                    hasExpected
                      ? deltaColor(closeTotal - expectedTotal)
                      : changeColor(netChange),
                  )}
                >
                  {hasExpected
                    ? signedMoney(closeTotal - expectedTotal)
                    : signedMoney(netChange)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {showReconciliation ? (
        <div className={cn(CARD, "p-3.5")}>
          <div className="mb-2 flex items-center gap-1.5">
            <Scale className="size-3.5 text-muted-foreground/70" aria-hidden />
            <h5 className="font-sans text-[11px] font-semibold tracking-[-0.02em] text-foreground/70">
              Drawer Reconciliation
            </h5>
          </div>
          <dl className="space-y-1 text-xs">
            <LeaderRow
              label="Expected"
              value={expected != null ? moneyStr(expected) : "—"}
            />
            <LeaderRow
              label="Counted"
              value={counted != null ? moneyStr(counted) : "—"}
            />
            <div className="flex items-baseline gap-2 border-t border-dashed border-border/60 pt-2">
              <dt className="shrink-0 text-[11px] font-bold tracking-[-0.02em] text-foreground">
                Variance
              </dt>
              <span
                className="min-w-4 flex-1 translate-y-[-3px] border-b border-dotted border-border/60"
                aria-hidden
              />
              <dd
                className={cn(
                  "shrink-0 text-sm font-bold",
                  NUM,
                  varianceColor(variance),
                )}
              >
                {variance != null ? signedMoney(variance) : "—"}
              </dd>
            </div>
          </dl>
          <p className="mt-2 border-t border-border/40 pt-2 text-[10px] leading-relaxed text-muted-foreground">
            {hasExpected
              ? "Variance = Closing − Expected (opening + ledger movements). Short means notes/coins are missing; Long means they are in excess."
              : "Variance = Counted − Expected. The Change column above is Closing − Opening (cash movement), not variance."}
          </p>
        </div>
      ) : null}
    </div>
  );
}

// ─── Expected drawer (live ledger) ──────────────────────────────────────────

/** Read-only live view of the ledger-projected drawer for an open shift. */
function ExpectedDrawerCard({ balances }: { balances: DrawerBalanceRecord }) {
  return (
    <div className={cn(DASHBOARD_TABLE_SURFACE, "overflow-hidden")}>
      <div className="flex items-center justify-between border-b border-border/50 bg-muted/25 px-3 py-2">
        <span className="font-sans text-[11px] font-semibold tracking-[-0.02em] text-foreground/65">
          Expected drawer · live
        </span>
        <span
          className={cn(
            "border px-1.5 py-px text-[10px] font-semibold",
            balances.consistent
              ? "border-[color-mix(in_srgb,var(--pos-primary,#0f766e)_40%,transparent)] text-[var(--pos-primary,#0f766e)]"
              : "border-amber-700/30 text-amber-900",
          )}
        >
          {balances.consistent ? "Reconciled" : "Ledger drift"}
        </span>
      </div>
      <div className="divide-y divide-border/40">
        {KES_DENOMINATIONS.map((d) => {
          const row = balances.balances.find((r) => r.denomination === d.value);
          if (!row) return null;
          return (
            <div
              key={d.value}
              className="flex items-center justify-between px-3 py-1.5 text-xs"
            >
              <span className="font-medium text-foreground">{d.label}</span>
              <span className="font-mono tabular-nums text-foreground">
                {row.quantity}
                <span className="mx-1 text-muted-foreground/40">·</span>
                {moneyStr(row.total)}
              </span>
            </div>
          );
        })}
      </div>
      <div className="flex items-center justify-between border-t border-border/50 bg-muted/30 px-3 py-2 text-xs font-semibold">
        <span className="text-[11px] font-semibold tracking-[-0.02em] text-foreground/65">
          Total
        </span>
        <span className="font-mono tabular-nums text-foreground">
          {moneyStr(balances.ledgerTotal)}
        </span>
      </div>
    </div>
  );
}

// ─── Drawouts ──────────────────────────────────────────────────────────────

function DrawoutList({
  drawouts,
  canApprove,
  onChanged,
  highlightId,
}: {
  drawouts: DrawoutRecord[];
  canApprove?: boolean;
  onChanged?: () => void;
  highlightId?: string | null;
}) {
  if (drawouts.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No drawouts recorded for this shift.
      </p>
    );
  }

  const approvedTotal = drawouts
    .filter((d) => d.status === "APPROVED")
    .reduce(
      (s, d) =>
        s + (typeof d.amount === "number" ? d.amount : Number(d.amount)),
      0,
    );
  const pendingTotal = drawouts
    .filter((d) => d.status === "PENDING_APPROVAL")
    .reduce(
      (s, d) =>
        s + (typeof d.amount === "number" ? d.amount : Number(d.amount)),
      0,
    );
  const voidedTotal = drawouts
    .filter((d) => d.status === "VOIDED")
    .reduce(
      (s, d) =>
        s + (typeof d.amount === "number" ? d.amount : Number(d.amount)),
      0,
    );

  return (
    <div className="space-y-3">
      <div className={cn(DASHBOARD_TABLE_SURFACE, "overflow-hidden")}>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-border/50 bg-muted/25">
                <th
                  scope="col"
                  className="px-3 py-2.5 text-left font-sans text-[11px] font-semibold tracking-[-0.02em] text-foreground/65 sm:px-4"
                >
                  Time
                </th>
                <th
                  scope="col"
                  className="px-3 py-2.5 text-left font-sans text-[11px] font-semibold tracking-[-0.02em] text-foreground/65 sm:px-4"
                >
                  Category
                </th>
                <th
                  scope="col"
                  className="px-3 py-2.5 text-left font-sans text-[11px] font-semibold tracking-[-0.02em] text-foreground/65 sm:px-4"
                >
                  Description
                </th>
                <th
                  scope="col"
                  className="px-3 py-2.5 text-left font-sans text-[11px] font-semibold tracking-[-0.02em] text-foreground/65 sm:px-4"
                >
                  Recipient
                </th>
                <th
                  scope="col"
                  className="px-3 py-2.5 text-right font-sans text-[11px] font-semibold tracking-[-0.02em] text-foreground/65 sm:px-4"
                >
                  Amount
                </th>
                <th
                  scope="col"
                  className="px-3 py-2.5 text-center font-sans text-[11px] font-semibold tracking-[-0.02em] text-foreground/65 sm:px-4"
                >
                  Status
                </th>
                {canApprove ? (
                  <th
                    scope="col"
                    className="px-3 py-2.5 text-right font-sans text-[11px] font-semibold tracking-[-0.02em] text-foreground/65 sm:px-4"
                  >
                    Action
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-border/40">
              {drawouts.map((d) => (
                <tr
                  key={d.id}
                  id={`drawout-${d.id}`}
                  className={cn(
                    "transition-colors hover:bg-muted/25",
                    d.status === "VOIDED" && "opacity-60",
                    highlightId === d.id && "bg-amber-50 dark:bg-amber-950/30",
                  )}
                >
                  <td className="whitespace-nowrap px-3 py-2 font-mono tabular-nums sm:px-4">
                    {fmtShortDate(d.createdAt)}
                  </td>
                  <td className="px-3 py-2 sm:px-4">
                    {DRAWOUT_CATEGORIES[d.category] || d.category}
                  </td>
                  <td
                    className="max-w-[140px] truncate px-3 py-2 sm:px-4"
                    title={d.description}
                  >
                    {d.description}
                  </td>
                  <td className="px-3 py-2 sm:px-4">{d.recipientName}</td>
                  <td className="px-3 py-2 text-right font-medium font-mono tabular-nums sm:px-4">
                    {moneyStr(d.amount)}
                  </td>
                  <td className="px-3 py-2 text-center sm:px-4">
                    <span
                      className={cn(
                        "inline-block border px-1.5 py-0.5 text-[10px] font-medium",
                        DRAWOUT_STATUS_BADGE[d.status] || "",
                      )}
                    >
                      {d.status === "PENDING_APPROVAL"
                        ? "Pending"
                        : d.status === "APPROVED"
                          ? "Done"
                          : d.status === "REJECTED"
                            ? "Rejected"
                            : d.status === "VOIDED"
                              ? "Voided"
                              : d.status}
                    </span>
                  </td>
                  {canApprove ? (
                    <td className="px-3 py-2 text-right sm:px-4">
                      <DrawoutApprovalActions
                        drawout={d}
                        onChanged={() => onChanged?.()}
                      />
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Totals */}
      <dl className={cn(CARD, "space-y-1 p-3.5 text-xs")}>
        {approvedTotal > 0 && (
          <LeaderRow
            label="Approved drawouts"
            value={moneyStr(approvedTotal)}
            valueClassName="text-emerald-600 dark:text-emerald-400"
          />
        )}
        {pendingTotal > 0 && (
          <LeaderRow
            label="Pending drawouts"
            value={moneyStr(pendingTotal)}
            valueClassName="text-amber-600 dark:text-amber-400"
          />
        )}
        {voidedTotal > 0 && (
          <LeaderRow
            label="Voided drawouts"
            value={moneyStr(voidedTotal)}
            valueClassName="text-muted-foreground"
          />
        )}
      </dl>
    </div>
  );
}

// ─── Detail pane ───────────────────────────────────────────────────────────

function ShiftDetail({
  shiftId,
  canUpdateOpening,
  canApproveDrawouts,
  canEndShopComputerShift,
  highlightDrawoutId,
  refreshKey,
  onOpeningUpdated,
  onDrawoutsChanged,
  onRequestClose,
  onShiftEnded,
}: {
  shiftId: string | null;
  canUpdateOpening?: boolean;
  canApproveDrawouts?: boolean;
  /** Owner or admin: close or void a shift that belongs to the shop computer. */
  canEndShopComputerShift?: boolean;
  highlightDrawoutId?: string | null;
  refreshKey?: number;
  onOpeningUpdated?: () => void;
  onDrawoutsChanged?: () => void;
  onRequestClose?: (shift: ShiftRecord) => void;
  onShiftEnded?: () => void;
}) {
  const [detail, setDetail] = useState<ShiftRecord | null>(null);
  const [activeTab, setActiveTab] = useState("overview");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [drawouts, setDrawouts] = useState<DrawoutRecord[]>([]);
  const [drawoutsLoading, setDrawoutsLoading] = useState(false);
  const [expectedBalances, setExpectedBalances] =
    useState<DrawerBalanceRecord | null>(null);
  const [editOpeningOpen, setEditOpeningOpen] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);
  const [confirmVoid, setConfirmVoid] = useState(false);
  const [voiding, setVoiding] = useState(false);
  const [actionError, setActionError] = useState("");

  useEffect(() => {
    setConfirmVoid(false);
    setActionError("");
  }, [shiftId]);

  useEffect(() => {
    if (!shiftId) {
      setDetail(null);
      setDrawouts([]);
      setExpectedBalances(null);
      setEditOpeningOpen(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError("");
    fetchShiftDetail(shiftId)
      .then((d) => {
        if (!cancelled) setDetail(d);
      })
      .catch((e) => {
        if (!cancelled)
          setError(e instanceof Error ? e.message : "Failed to load");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    setDrawoutsLoading(true);
    fetchShiftDrawouts(shiftId)
      .then((list) => {
        if (!cancelled) setDrawouts(list);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setDrawoutsLoading(false);
      });

    // Expected per-denomination balances (ledger projection) for the counts tab.
    fetchDrawerBalances(shiftId)
      .then((b) => {
        if (!cancelled) setExpectedBalances(b);
      })
      .catch(() => {
        if (!cancelled) setExpectedBalances(null);
      });

    return () => {
      cancelled = true;
    };
  }, [shiftId, reloadToken, refreshKey]);

  useEffect(() => {
    if (highlightDrawoutId) {
      setActiveTab("drawouts");
    }
  }, [highlightDrawoutId, shiftId]);

  useEffect(() => {
    if (!highlightDrawoutId || drawoutsLoading) return;
    const el = document.getElementById(`drawout-${highlightDrawoutId}`);
    el?.scrollIntoView({ block: "nearest" });
  }, [highlightDrawoutId, drawoutsLoading, drawouts]);

  if (!shiftId) {
    return (
      <PanelEmptyState
        icon={ClipboardList}
        title="No shift selected"
        hint="Choose a shift on the board to inspect its overview, counts and drawouts."
      />
    );
  }

  if (loading) return <DashboardLoading label="Loading shift details..." />;
  if (error) return <DashboardFeedback kind="error" text={error} />;
  if (!detail) return null;

  const openingDenoms = detail.openingDenominations || [];
  const closingDenoms = detail.closingDenominations || [];
  const opening = toNum(detail.openingCash);
  const expected = toNum(detail.expectedClosingCash);
  const counted = toNum(detail.countedClosingCash);
  const variance = toNum(detail.closingVariance);
  const takenOut = toNum(detail.cashTakenOut);
  const leftInTill =
    counted != null && takenOut != null && takenOut > 0
      ? counted - takenOut
      : null;
  const drawoutTotals = liveDrawoutTotals(drawouts);
  const cashIn =
    opening != null && expected != null
      ? expected - opening + drawoutTotals.live
      : null;
  const cashMovement =
    opening != null && expected != null ? expected - opening : null;
  const showTillWalk = !drawoutsLoading && drawoutTotals.live > 0;
  const isOpenShift = detail.status === "open";
  // A Kiosk Desktop till's shift. Cashiers change it on that computer.
  // An owner or admin may close or void it here (ADR 0077 S4).
  const ownedByTill = detail.ownedByTill === true;
  const showEditOpening = Boolean(canUpdateOpening && isOpenShift && !ownedByTill);
  const canEndHere = Boolean(canEndShopComputerShift && isOpenShift && ownedByTill);

  const voidShift = async () => {
    const expected =
      toNum(detail.expectedClosingCash) ?? toNum(detail.openingCash) ?? 0;
    setActionError("");
    setVoiding(true);
    try {
      await postCloseShift(detail.id, {
        countedClosingCash: expected,
        notes:
          "Voided from Shifts. Closed at the expected cash without a drawer count.",
      });
      setConfirmVoid(false);
      onShiftEnded?.();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Could not void this shift.");
    } finally {
      setVoiding(false);
    }
  };

  const tabs = [
    { id: "overview", label: "Overview", icon: ClipboardList },
    { id: "counts", label: "Counts", icon: Layers },
    { id: "drawouts", label: "Drawouts", icon: HandCoins },
  ];

  return (
    <div className="flex h-full flex-col">
      {ownedByTill ? (
        <div className="space-y-2 border-b border-border/50 px-3 py-2">
          <p className="text-xs text-muted-foreground">
            {canEndHere
              ? "This shift was opened on the shop computer. You can close it with a count, or void it so it closes at the expected cash. Float edits, drawouts and sale voids still belong on that computer."
              : "This shift runs on the shop computer. Close it, change its float, record drawouts and void or refund its sales there."}
          </p>
          {canEndHere && confirmVoid ? (
            <div className="space-y-2">
              <p className="text-xs text-foreground">
                Void this shift? It closes at the expected cash, with no drawer count.
                The shop computer is not changed, and a later upload while it is still
                open there will not reopen this shift.
              </p>
              {actionError ? (
                <DashboardFeedback kind="error" text={actionError} />
              ) : null}
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  className="h-8 rounded-none shadow-none"
                  disabled={voiding}
                  onClick={() => void voidShift()}
                >
                  {voiding ? "Voiding…" : "Void shift"}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 rounded-none shadow-none"
                  disabled={voiding}
                  onClick={() => {
                    setConfirmVoid(false);
                    setActionError("");
                  }}
                >
                  Cancel
                </Button>
              </div>
            </div>
          ) : canEndHere ? (
            <div className="space-y-2">
              {actionError ? (
                <DashboardFeedback kind="error" text={actionError} />
              ) : null}
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  className="h-8 rounded-none shadow-none"
                  onClick={() => onRequestClose?.(detail)}
                >
                  Close shift
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 rounded-none shadow-none"
                  onClick={() => {
                    setActionError("");
                    setConfirmVoid(true);
                  }}
                >
                  Void shift
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
      {/* Segmented tab bar */}
      <div className="border-b border-border/50 p-2">
        <div className="flex gap-1 border border-border/50 bg-muted/20 p-1">
          {tabs.map((tab) => {
            const TabIcon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                aria-pressed={active}
                className={cn(
                  "flex flex-1 items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium transition-all duration-150",
                  active
                    ? "bg-card text-foreground shadow-none"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <TabIcon
                  className={cn(
                    "size-3.5",
                    active ? "text-primary" : "text-muted-foreground/70",
                  )}
                  aria-hidden
                />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab content */}
      <div className="flex-1 overflow-y-auto p-3 sm:p-4">
        {activeTab === "overview" && (
          <div className="space-y-4">
            {/* Cash KPIs */}
            <div className="grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-4">
              <KpiCard
                label="Opening Float"
                value={moneyStr(detail.openingCash)}
                icon={Wallet}
              />
              <KpiCard
                label="Expected Cash"
                value={expected != null ? moneyStr(expected) : "—"}
                icon={Calculator}
              />
              <KpiCard
                label="Counted Cash"
                value={counted != null ? moneyStr(counted) : "—"}
                icon={Coins}
                valueClassName={
                  counted != null ? "text-foreground" : "text-muted-foreground"
                }
              />
              <KpiCard
                label="Variance"
                value={variance != null ? signedMoney(variance) : "—"}
                icon={Scale}
                dotClassName={varianceDot(variance)}
                valueClassName={varianceColor(variance)}
              />
            </div>

            {/* Cash movement */}
            {showTillWalk ? (
              <div className={cn(CARD, "space-y-2 p-3.5")}>
                <SectionLabel icon={HandCoins} text="Till walk" />
                <dl className="space-y-1.5 text-xs">
                  <LeaderRow
                    label="Opening float"
                    value={opening != null ? moneyStr(opening) : "—"}
                  />
                  <LeaderRow
                    label="Cash in"
                    value={cashIn != null ? signedMoney(cashIn) : "—"}
                    valueClassName={changeColor(cashIn)}
                  />
                  <LeaderRow
                    label={
                      drawoutTotals.pending > 0 && drawoutTotals.approved > 0
                        ? "Drawouts (incl. pending)"
                        : drawoutTotals.pending > 0
                          ? "Drawouts (pending)"
                          : "Drawouts"
                    }
                    value={signedMoney(-drawoutTotals.live)}
                    valueClassName="text-orange-700 dark:text-orange-400"
                  />
                  <LeaderRow
                    label="Expected cash"
                    value={expected != null ? moneyStr(expected) : "—"}
                    strong
                  />
                  {counted != null ? (
                    <LeaderRow label="Counted cash" value={moneyStr(counted)} />
                  ) : null}
                  {takenOut != null ? (
                    <LeaderRow
                      label="Taken out at close"
                      value={moneyStr(takenOut)}
                    />
                  ) : null}
                  {leftInTill != null ? (
                    <LeaderRow
                      label="Left in the till"
                      value={moneyStr(leftInTill)}
                      strong
                    />
                  ) : null}
                  {variance != null ? (
                    <LeaderRow
                      label="Variance"
                      value={signedMoney(variance)}
                      valueClassName={varianceColor(variance)}
                      strong
                    />
                  ) : null}
                </dl>
                <p className="pt-1 text-[10px] leading-relaxed text-muted-foreground">
                  Drawouts leave the till when they are recorded, including
                  amounts still waiting for approval.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab("drawouts")}
                  className="text-[11px] font-medium text-primary underline-offset-2 hover:underline"
                >
                  View drawouts
                </button>
              </div>
            ) : cashMovement != null ? (
              <div className="flex items-center justify-between gap-2 border border-border/60 bg-muted/20 px-3.5 py-2.5">
                <div className="min-w-0">
                  <p className="font-sans text-[10px] font-semibold tracking-[-0.02em] text-foreground/70">
                    Cash movement
                  </p>
                  <p className="truncate text-[10px] text-muted-foreground">
                    Expected − Opening
                  </p>
                </div>
                <p
                  className={cn(
                    "shrink-0 text-sm font-semibold",
                    NUM,
                    changeColor(cashMovement),
                  )}
                >
                  {signedMoney(cashMovement)}
                </p>
              </div>
            ) : null}

            {!showTillWalk && takenOut != null ? (
              <div className="flex flex-wrap items-baseline justify-between gap-2 border border-border/60 bg-muted/20 px-3.5 py-2.5 text-xs">
                <p className="font-medium text-foreground">Taken out at close</p>
                <p className={cn("font-semibold", NUM)}>{moneyStr(takenOut)}</p>
                {leftInTill != null ? (
                  <p className="w-full text-[11px] text-muted-foreground">
                    Left in the till {moneyStr(leftInTill)}
                  </p>
                ) : null}
              </div>
            ) : null}

            {/* Timeline */}
            <div className="space-y-2">
              <SectionLabel icon={Clock} text="Timeline" />
              <div className="relative space-y-2 pl-1 text-xs">
                <span
                  className="absolute bottom-1.5 left-[4px] top-1.5 w-px bg-border"
                  aria-hidden
                />
                <div className="relative flex items-center gap-2.5">
                  <span className="z-10 size-1.5 bg-[var(--pos-primary,#0f766e)] ring-2 ring-background" />
                  <span className="text-muted-foreground">Opened</span>
                  <span
                    className={cn("ml-auto font-medium text-foreground", NUM)}
                  >
                    {fmtShortDate(detail.openedAt)}
                  </span>
                </div>
                {detail.closedAt ? (
                  <div className="relative flex items-center gap-2.5">
                    <span className="z-10 size-1.5 bg-[#9a2e16] ring-2 ring-background" />
                    <span className="text-muted-foreground">Closed</span>
                    <span
                      className={cn("ml-auto font-medium text-foreground", NUM)}
                    >
                      {fmtShortDate(detail.closedAt)}
                    </span>
                  </div>
                ) : null}
              </div>
            </div>

            {/* Notes */}
            {detail.varianceReason ? (
              <NoteBlock
                icon={AlertTriangle}
                label="Variance reason"
                text={detail.varianceReason}
                tone={variance ? "flag" : "default"}
              />
            ) : null}
            {detail.openingNotes || detail.closingNotes ? (
              <div className="space-y-2">
                {detail.openingNotes ? (
                  <NoteBlock
                    icon={FileText}
                    label="Opening notes"
                    text={detail.openingNotes}
                  />
                ) : null}
                {detail.closingNotes ? (
                  <NoteBlock
                    icon={FileText}
                    label="Closing notes"
                    text={detail.closingNotes}
                  />
                ) : null}
              </div>
            ) : null}

            {showEditOpening ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-8 w-full gap-1.5 rounded-none text-xs"
                onClick={() => setEditOpeningOpen(true)}
              >
                <Pencil className="size-3" aria-hidden />
                Edit opening float
              </Button>
            ) : null}
          </div>
        )}

        {activeTab === "counts" && (
          <div className="space-y-3">
            {showEditOpening ? (
              <div className="flex items-center justify-end">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 gap-1.5 rounded-none px-2 text-xs"
                  onClick={() => setEditOpeningOpen(true)}
                >
                  <Pencil className="size-3" aria-hidden />
                  Edit opening
                </Button>
              </div>
            ) : null}
            {isOpenShift &&
            expectedBalances &&
            expectedBalances.balances.length > 0 ? (
              <ExpectedDrawerCard balances={expectedBalances} />
            ) : openingDenoms.length > 0 ||
              closingDenoms.length > 0 ||
              (expectedBalances?.balances.length ?? 0) > 0 ? (
              <DenominationComparison
                openingDenoms={openingDenoms}
                closingDenoms={closingDenoms}
                expectedDenoms={expectedBalances?.balances ?? []}
                expectedClosingCash={detail.expectedClosingCash}
                countedClosingCash={detail.countedClosingCash}
                closingVariance={detail.closingVariance}
              />
            ) : (
              <p className="text-sm text-muted-foreground">
                No denomination data recorded for this shift.
                {showEditOpening ? " Use Edit opening to add a count." : null}
              </p>
            )}
          </div>
        )}

        {activeTab === "drawouts" && (
          <div>
            {drawoutsLoading ? (
              <DashboardLoading label="Loading drawouts..." />
            ) : (
              <DrawoutList
                drawouts={drawouts}
                canApprove={canApproveDrawouts && !ownedByTill}
                highlightId={highlightDrawoutId}
                onChanged={() => {
                  setReloadToken((n) => n + 1);
                  onDrawoutsChanged?.();
                }}
              />
            )}
          </div>
        )}
      </div>

      <EditOpeningCountModal
        open={editOpeningOpen}
        onClose={() => setEditOpeningOpen(false)}
        shift={detail}
        onUpdated={() => {
          setReloadToken((n) => n + 1);
          onOpeningUpdated?.();
        }}
      />
    </div>
  );
}

// ─── Main page ─────────────────────────────────────────────────────────────

export default function ShiftsPage() {
  const { me, business, canManageBusinessSettings } = useDashboard();
  const { turnOff: turnOffShifts } = useTurnOffShifts();
  const featureFlags = useFeatureFlags();
  const shiftsDisabled = isShiftsDisabled(featureFlags);
  const canOpen = hasPermission(me?.permissions, Permission.ShiftsOpen);
  const canClose = hasPermission(me?.permissions, Permission.ShiftsClose);
  const canRead = hasPermission(me?.permissions, Permission.ShiftsRead);
  const canUpdateOpening = hasPermission(
    me?.permissions,
    Permission.ShiftsUpdate,
  );
  const canApproveDrawouts = hasPermission(
    me?.permissions,
    Permission.ShiftsDrawoutsApprove,
  );
  const roleKey = me?.role?.key?.trim().toLowerCase() ?? "";
  const canEndShopComputerShift =
    canClose && (roleKey === "owner" || roleKey === "admin");
  const canRecordDrawout =
    (canOpen || canClose) &&
    cashierMayRecordDrawout(featureFlags, roleKey, {
      userId: me?.id,
      access: business?.cashierDrawout,
    });
  const allowed = canOpen || canClose || canRead;

  // Data
  const [branches, setBranches] = useState<BranchRecord[]>([]);
  const [shifts, setShifts] = useState<ShiftListItem[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [page, setPage] = useState(0);

  // Selection
  const [selectedShiftId, setSelectedShiftId] = useState<string | null>(null);
  const [detailRefreshKey, setDetailRefreshKey] = useState(0);
  const [highlightDrawoutId, setHighlightDrawoutId] = useState<string | null>(
    null,
  );
  const [pendingDrawouts, setPendingDrawouts] = useState<DrawoutRecord[]>([]);

  // Filters
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [branchFilter, setBranchFilter] = useState("");
  const branchIds = useMemo(() => branches.map((b) => b.id), [branches]);
  // Report page: follow the header branch, allowing an empty "All branches" view.
  const { branchLocked: isBranchLockedRole } = useSyncBranchFilter({
    value: branchFilter,
    setValue: setBranchFilter,
    availableIds: branches.length > 0 ? branchIds : undefined,
    allowAll: true,
  });

  // Modal state
  const [openModal, setOpenModal] = useState(false);
  const [closeModal, setCloseModal] = useState(false);
  const [closingShift, setClosingShift] = useState<ShiftRecord | null>(null);
  const closingShiftIdRef = useRef<string | null>(null);
  const [drawoutModal, setDrawoutModal] = useState(false);
  const [openShiftPreferredBranchId, setOpenShiftPreferredBranchId] = useState<
    string | null
  >(null);

  const router = useRouter();
  const searchParams = useSearchParams();
  const posActionHandledRef = useRef<string | null>(null);

  // Feedback
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);
  /**
   * `useSyncBranchFilter` copies the header branch in after mount. Fetching the
   * list before that adds an unscoped twin of the branch-scoped query.
   */
  const [branchesReady, setBranchesReady] = useState(false);

  // Load branches on mount
  useEffect(() => {
    if (!allowed) return;
    let cancelled = false;
    fetchBranches()
      .then((list) => {
        if (!cancelled) setBranches(list.filter((b) => b.active));
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setBranchesReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [allowed]);

  // Load shifts
  const loadShifts = useCallback(
    async (pageNum: number, append = false) => {
      if (!branchesReady) return;
      setError("");
      setLoading(true);
      try {
        const result = await fetchShifts({
          branchId: branchFilter || undefined,
          status: statusFilter || undefined,
          openedBy: search || undefined,
          page: pageNum,
          size: 50,
        });
        if (append) {
          setShifts((prev) => [...prev, ...result.shifts]);
        } else {
          setShifts(result.shifts);
        }
        setTotalCount(result.totalCount);
        setHasMore(result.hasMore);
        setPage(pageNum);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to load shifts.");
      } finally {
        setLoading(false);
      }
    },
    [branchFilter, branchesReady, statusFilter, search],
  );

  // Load shifts on mount and when filters change
  useEffect(() => {
    loadShifts(0, false);
  }, [loadShifts]);

  // Filtered shifts (client-side search as well)
  const filteredShifts = useMemo(() => {
    if (!search.trim()) return shifts;
    const q = search.toLowerCase();
    return shifts.filter(
      (s) =>
        s.cashierName.toLowerCase().includes(q) ||
        s.branchName.toLowerCase().includes(q),
    );
  }, [shifts, search]);

  // Current open shift for the board's "now" row
  const [currentOpenShift, setCurrentOpenShift] = useState<ShiftRecord | null>(
    null,
  );

  const refreshOpenShift = useCallback(async () => {
    if (!branches.length) return;

    const pickBannerShift = async (branchIds: string[]) => {
      for (const bid of branchIds) {
        try {
          const s = await fetchCurrentShift(bid);
          if (s.status === "open") {
            return s;
          }
        } catch {
          // no till/branch-scoped open on this register
        }
      }
      if (isBranchLockedRole) {
        return null;
      }
      // Managers: surface any open shift on the branch (other tills).
      for (const bid of branchIds) {
        try {
          const listed = await fetchShifts({
            branchId: bid,
            status: "open",
            size: 20,
          });
          const first = listed.shifts.find((row) => row.status === "open");
          if (!first) continue;
          try {
            return await fetchShiftDetail(first.id);
          } catch {
            return {
              id: first.id,
              branchId: first.branchId,
              branchName: first.branchName,
              status: first.status,
              openingCash: first.openingFloat,
              expectedClosingCash: first.expectedCash,
              countedClosingCash: first.actualCountedCash,
              closingVariance: first.variance,
              openingNotes: null,
              closingNotes: null,
              varianceReason: null,
              openedBy: first.cashierId,
              openedByName: first.cashierName,
              closedBy: null,
              closedByName: null,
              openedAt: first.openedAt,
              closedAt: first.closedAt,
              closeJournalEntryId: null,
              tillLabel: first.registerName ?? null,
            } satisfies ShiftRecord;
          }
        } catch {
          // continue
        }
      }
      return null;
    };

    if (isBranchLockedRole) {
      const bid = me?.branchId?.trim();
      if (!bid || !branches.some((b) => b.id === bid)) {
        setCurrentOpenShift(null);
        return;
      }
      setCurrentOpenShift(await pickBannerShift([bid]));
      return;
    }

    setCurrentOpenShift(await pickBannerShift(branches.map((b) => b.id)));
  }, [branches, isBranchLockedRole, me?.branchId]);

  useEffect(() => {
    refreshOpenShift().catch(() => undefined);
  }, [refreshOpenShift]);

  useEffect(() => {
    if (!canApproveDrawouts) {
      setPendingDrawouts([]);
      return;
    }
    let cancelled = false;
    fetchPendingDrawouts()
      .then((list) => {
        if (!cancelled) setPendingDrawouts(list);
      })
      .catch(() => {
        if (!cancelled) setPendingDrawouts([]);
      });
    return () => {
      cancelled = true;
    };
  }, [canApproveDrawouts, detailRefreshKey]);

  useEffect(() => {
    const drawoutId = searchParams.get("drawout")?.trim();
    if (!drawoutId || !allowed) return;
    let cancelled = false;
    fetchDrawout(drawoutId)
      .then((row) => {
        if (cancelled) return;
        setSelectedShiftId(row.shiftId);
        setHighlightDrawoutId(row.id);
      })
      .catch(() => {
        if (cancelled || !canApproveDrawouts) return;
        fetchPendingDrawouts()
          .then((list) => {
            const found = list.find((row) => row.id === drawoutId);
            if (!found || cancelled) return;
            setSelectedShiftId(found.shiftId);
            setHighlightDrawoutId(found.id);
          })
          .catch(() => undefined);
      });
    return () => {
      cancelled = true;
    };
  }, [allowed, canApproveDrawouts, searchParams]);

  /** Deep links from cashier POS (`?action=&branchId=`). */
  useEffect(() => {
    if (!allowed) return;
    const action = searchParams.get("action")?.trim();
    if (!action) {
      posActionHandledRef.current = null;
      return;
    }
    const bid = searchParams.get("branchId")?.trim() ?? "";
    const token = `${action}:${bid}`;
    if (posActionHandledRef.current === token) return;
    posActionHandledRef.current = token;

    const clearQuery = () => {
      router.replace(APP_ROUTES.shifts, { scroll: false });
    };

    if (action === "open-shift") {
      if (canOpen) {
        const assigned = me?.branchId?.trim();
        setOpenShiftPreferredBranchId(
          isBranchLockedRole ? assigned || null : bid || null,
        );
        setOpenModal(true);
      }
      clearQuery();
      return;
    }

    if (!bid || !canClose) {
      clearQuery();
      return;
    }

    if (isBranchLockedRole) {
      const assigned = me?.branchId?.trim();
      if (!assigned || bid !== assigned) {
        setError("That register is not available for your account.");
        clearQuery();
        return;
      }
    }

    if (action !== "close-shift" && action !== "new-drawout") {
      clearQuery();
      return;
    }

    void (async () => {
      try {
        const s = await fetchCurrentShift(bid);
        if (s.status !== "open") {
          setError("No open shift for that register.");
          return;
        }
        setCurrentOpenShift(s);
        if (action === "close-shift") {
          closingShiftIdRef.current = s.id;
          setClosingShift(s);
          setCloseModal(true);
        } else if (action === "new-drawout" && canRecordDrawout) {
          setDrawoutModal(true);
        }
      } catch {
        setError("No open shift for that register.");
      } finally {
        clearQuery();
      }
    })();
  }, [
    allowed,
    searchParams,
    canOpen,
    canClose,
    canRecordDrawout,
    router,
    isBranchLockedRole,
    me?.branchId,
  ]);

  const handleShiftOpened = useCallback(
    (shift: ShiftRecord) => {
      setCurrentOpenShift(shift);
      setNotice("Shift opened successfully!");
      loadShifts(0, false);
    },
    [loadShifts],
  );

  const beginClose = useCallback((shift: ShiftRecord) => {
    closingShiftIdRef.current = shift.id;
    setClosingShift(shift);
    setCloseModal(true);
  }, []);

  const handleShiftClosed = useCallback(() => {
    const closedId = closingShiftIdRef.current;
    setCurrentOpenShift((cur) => (cur?.id === closedId ? null : cur));
    setNotice("Shift closed.");
    setDetailRefreshKey((n) => n + 1);
    loadShifts(0, false);
  }, [loadShifts]);

  if (!allowed) {
    return (
      <DashboardAccessDenied
        title="Shifts"
        description={
          <>
            You need one of{" "}
            <code className="text-xs">{Permission.ShiftsOpen}</code>,{" "}
            <code className="text-xs">{Permission.ShiftsClose}</code>, or{" "}
            <code className="text-xs">{Permission.ShiftsRead}</code>.
          </>
        }
        backHref={APP_ROUTES.business}
        backLabel="Business settings"
      />
    );
  }

  const selectedShift = shifts.find((s) => s.id === selectedShiftId);

  const quickLinks = [
    { href: APP_ROUTES.drawerOpens, label: "Drawer log", icon: DoorOpen },
    ...(isBranchLockedRole
      ? []
      : [{ href: APP_ROUTES.branches, label: "Branches", icon: MapPin }]),
    roleKey === "cashier"
      ? { href: APP_ROUTES.cashier, label: "Sell", icon: Receipt }
      : { href: APP_ROUTES.salesQuick, label: "Quick sale", icon: Receipt },
    ...(roleKey === "cashier"
      ? []
      : [{ href: APP_ROUTES.business, label: "Business", icon: Building2 }]),
  ];

  return (
    <div className={cn(DASHBOARD_MAX_WIDE, salesPaper, "gap-1.5")}>
      <DashboardPageHero
        icon={Clock}
        title="Shifts"
        description="Open the till, watch the board, close the count."
        showActiveScope
      >
        <DashboardQuickLinks
          compact
          links={quickLinks.map(({ href, label, icon }) => ({
            href,
            label,
            desc: label,
            icon,
          }))}
        />
        {canOpen && !shiftsDisabled ? (
          <Button
            type="button"
            size="sm"
            className="h-8 gap-1.5 rounded-none shadow-none"
            onClick={() => setOpenModal(true)}
          >
            Open shift
          </Button>
        ) : null}
      </DashboardPageHero>

      {shiftsDisabled ? (
        <p
          role="status"
          className="border border-[var(--op-rule)] bg-[var(--op-surface)] px-3 py-2 text-[13px] leading-relaxed text-[var(--op-muted)]"
        >
          Shifts are switched off for this business. Tills sell without anyone opening
          one, and each till keeps one automatic shift for its sales. Those are marked
          Automatic in the list below.{" "}
          {canManageBusinessSettings ? (
            <>
              You can turn shifts back on in{" "}
              <Link
                href={`${APP_ROUTES.businessConfiguration}#settings-shifts`}
                className="underline underline-offset-2 hover:text-[var(--op-ink)]"
              >
                Business configuration
              </Link>
              .
            </>
          ) : (
            "An owner can turn them back on in Business configuration."
          )}
        </p>
      ) : null}

      {notice || error || (canApproveDrawouts && pendingDrawouts.length > 0) ? (
        <div className="flex flex-col gap-2">
          {notice ? <DashboardFeedback kind="success" text={notice} /> : null}
          {error ? <DashboardFeedback kind="error" text={error} /> : null}
          {canApproveDrawouts && pendingDrawouts.length > 0 ? (
            <div
              className={cn(
                "flex flex-wrap items-center justify-between gap-2 border bg-[color-mix(in_srgb,#b45309_6%,white)] px-3 py-2 text-sm text-amber-950",
                "border-amber-700/25",
              )}
            >
              <p>
                {pendingDrawouts.length === 1
                  ? "1 drawout is waiting for your approval."
                  : `${pendingDrawouts.length} drawouts are waiting for your approval.`}{" "}
                They are already deducted from the expected till.
              </p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 rounded-none shadow-none"
                onClick={() => {
                  const first = pendingDrawouts[0];
                  if (!first) return;
                  setSelectedShiftId(first.shiftId);
                  setHighlightDrawoutId(first.id);
                }}
              >
                Review
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      {currentOpenShift ? (
        <section
          aria-label="Open shift"
          className={cn(
            salesSurface,
            "flex flex-wrap items-center gap-x-4 gap-y-2 bg-[color-mix(in_srgb,var(--pos-primary,#0f766e)_6%,white)] px-3 py-2.5 sm:px-4",
          )}
        >
          <span className="relative flex items-center gap-2.5">
            <span
              className="size-1.5 bg-[var(--pos-primary,#0f766e)]"
              aria-hidden
            />
            <p
              className="text-sm font-semibold tracking-[-0.02em] text-foreground"
              style={{ fontFamily: "var(--font-heading)" }}
            >
              {currentOpenShift.openedByName || "Cashier"}
              <span className="font-normal text-muted-foreground"> at </span>
              {humanTillLabel(currentOpenShift.tillLabel) ||
                currentOpenShift.branchName}
            </p>
          </span>
          <p className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <Clock className="size-3.5" aria-hidden />
            Since{" "}
            <span className={NUM}>
              {fmtShortDate(currentOpenShift.openedAt)}
            </span>
          </p>
          <p className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <Wallet className="size-3.5" aria-hidden />
            Float{" "}
            <span className={cn("font-semibold text-foreground", NUM)}>
              {moneyStr(currentOpenShift.openingCash)}
            </span>
          </p>
          <div className="ml-auto flex items-center gap-2">
            {canRecordDrawout ? (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 rounded-none shadow-none"
                  onClick={() => setDrawoutModal(true)}
                >
                  New drawout
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  className="h-8 rounded-none shadow-none"
                  onClick={() => {
                    if (currentOpenShift) beginClose(currentOpenShift);
                  }}
                >
                  Close shift
                </Button>
              </>
            ) : canClose ? (
              <Button
                type="button"
                size="sm"
                variant="destructive"
                className="h-8 rounded-none shadow-none"
                onClick={() => {
                  if (currentOpenShift) beginClose(currentOpenShift);
                }}
              >
                Close shift
              </Button>
            ) : null}
          </div>
        </section>
      ) : null}

      {/* Theatre — roster | dossier */}
      <div
        className={cn(
          salesSurface,
          "hidden overflow-hidden lg:grid",
          "h-[min(80dvh,52rem)]",
          "lg:grid-cols-[minmax(17rem,22rem)_minmax(0,1fr)]",
        )}
      >
        <div
          className={cn(
            "flex min-h-0 flex-col border-r",
            salesHair,
            ROSTER_WASH,
          )}
        >
          <div
            className={cn(
              "shrink-0 space-y-2 border-b px-2.5 py-2 sm:px-3",
              salesHair,
            )}
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <h2
                  className="text-[15px] font-semibold tracking-[-0.02em] text-foreground"
                  style={{ fontFamily: "var(--font-heading)" }}
                >
                  Board
                </h2>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {loading
                    ? "Loading…"
                    : `${filteredShifts.length} shift${filteredShifts.length === 1 ? "" : "s"}`}
                  {statusFilter
                    ? ` · ${STATUS_OPTIONS.find((o) => o.value === statusFilter)?.label ?? statusFilter}`
                    : ""}
                </p>
              </div>
              {currentOpenShift && canRecordDrawout ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 rounded-none px-3 text-[11px] font-semibold shadow-none"
                  onClick={() => setDrawoutModal(true)}
                >
                  Drawout
                </Button>
              ) : null}
            </div>

            <div className="relative rounded-xl bg-white ring-1 ring-black/[0.05]">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                className="h-9 w-full rounded-xl bg-transparent pl-8 pr-9 text-[13px] outline-none placeholder:text-muted-foreground/50"
                placeholder="Cashier or branch…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Search shifts"
              />
              {search ? (
                <button
                  type="button"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-muted-foreground hover:text-foreground"
                  onClick={() => setSearch("")}
                  aria-label="Clear search"
                >
                  <X className="size-3.5" />
                </button>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {STATUS_OPTIONS.map((opt) => (
                <SalesPeriodChip
                  key={opt.value || "all-status"}
                  active={statusFilter === opt.value}
                  onClick={() => setStatusFilter(opt.value)}
                  className="!h-8"
                >
                  {opt.value === "" ? "All" : opt.label}
                </SalesPeriodChip>
              ))}
            </div>

            {!isBranchLockedRole && branches.length > 0 ? (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                <SalesPeriodChip
                  active={!branchFilter}
                  onClick={() => setBranchFilter("")}
                  className="!h-8"
                >
                  All branches
                </SalesPeriodChip>
                {branches
                  .filter((b) => b.active !== false)
                  .map((b) => (
                    <SalesPeriodChip
                      key={b.id}
                      active={branchFilter === b.id}
                      onClick={() =>
                        setBranchFilter((cur) => (cur === b.id ? "" : b.id))
                      }
                      className="!h-8"
                    >
                      {b.name}
                    </SalesPeriodChip>
                  ))}
              </div>
            ) : null}
          </div>

          <div className="min-h-0 flex-1 space-y-1 overflow-y-auto p-2">
            {filteredShifts.map((s) => (
              <ShiftRow
                key={s.id}
                shift={s}
                isSelected={selectedShiftId === s.id}
                onSelect={() => setSelectedShiftId(s.id)}
              />
            ))}
            {filteredShifts.length === 0 && !loading ? (
              <div className="flex flex-col items-center gap-2 py-10 text-center">
                <p className="text-sm font-medium text-foreground">
                  {shifts.length === 0 ? "No shifts yet" : "No shifts match"}
                </p>
                <p className="max-w-[16rem] text-xs leading-relaxed text-muted-foreground">
                  {shifts.length === 0
                    ? "Open a shift to begin tracking cash for the day."
                    : "Broaden your search or clear the filters."}
                </p>
              </div>
            ) : null}
            {hasMore ? (
              <div className="pt-1 text-center">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="rounded-none shadow-none"
                  disabled={loading}
                  onClick={() => loadShifts(page + 1, true)}
                >
                  {loading ? "Loading…" : "Load more"}
                </Button>
              </div>
            ) : null}
          </div>
        </div>

        <div className="relative flex min-h-0 flex-col overflow-hidden bg-white">
          {selectedShift ? (
            <div className={cn("flex items-center gap-3 border-b px-4 py-2.5", salesHair)}>
              <span
                className={cn(
                  "flex size-8 shrink-0 items-center justify-center border bg-[var(--pos-primary,#0f766e)] text-[11px] font-bold tracking-tight text-white",
                  salesHair,
                )}
                aria-hidden
              >
                {initials(selectedShift.cashierName)}
              </span>
              <div className="min-w-0 flex-1">
                <h3
                  className="truncate text-sm font-semibold leading-tight tracking-[-0.02em] text-foreground"
                  style={{ fontFamily: "var(--font-heading)" }}
                >
                  {selectedShift.cashierName}
                </h3>
                <p className="flex items-center gap-1 truncate text-[11px] leading-tight text-muted-foreground">
                  <MapPin className="size-3 shrink-0" aria-hidden />
                  <span className="truncate">{selectedShift.branchName}</span>
                  <span aria-hidden>·</span>
                  <span className={NUM}>
                    {fmtShortDate(selectedShift.openedAt)}
                  </span>
                </p>
              </div>
              <StatusBadge status={selectedShift.status} />
            </div>
          ) : (
            <div className={cn("border-b px-4 py-2.5", salesHair)}>
              <h3
                className="text-sm font-semibold tracking-[-0.02em] text-foreground"
                style={{ fontFamily: "var(--font-heading)" }}
              >
                Shift details
              </h3>
              <p className="text-[11px] text-muted-foreground">
                Pick a shift from the board
              </p>
            </div>
          )}
          <div className="absolute bottom-3 left-4 z-[1] pointer-events-none">
            <VarianceLegend />
          </div>
          <div className="min-h-0 flex-1 overflow-hidden">
            <ShiftDetail
              shiftId={selectedShiftId}
              canUpdateOpening={canUpdateOpening}
              canApproveDrawouts={canApproveDrawouts}
              canEndShopComputerShift={canEndShopComputerShift}
              highlightDrawoutId={highlightDrawoutId}
              refreshKey={detailRefreshKey}
              onRequestClose={beginClose}
              onShiftEnded={handleShiftClosed}
              onDrawoutsChanged={() => {
                setDetailRefreshKey((n) => n + 1);
                void refreshOpenShift();
                void loadShifts(page, false);
              }}
              onOpeningUpdated={() => {
                setNotice("Opening count updated.");
                setDetailRefreshKey((n) => n + 1);
                void loadShifts(page, false);
              }}
            />
          </div>
        </div>
      </div>

      {/* Mobile: stacked roster + detail */}
      <div className="flex min-h-0 flex-col gap-1.5 lg:hidden">
        <div className={cn(salesSurface, "overflow-hidden", ROSTER_WASH)}>
          <div className={cn("space-y-2 border-b px-2.5 py-2", salesHair)}>
            <div className="flex flex-wrap items-center gap-1.5">
              {STATUS_OPTIONS.map((opt) => (
                <SalesPeriodChip
                  key={opt.value || "all-m"}
                  active={statusFilter === opt.value}
                  onClick={() => setStatusFilter(opt.value)}
                  className="!h-8"
                >
                  {opt.value === "" ? "All" : opt.label}
                </SalesPeriodChip>
              ))}
            </div>
            <div className="relative rounded-xl bg-white ring-1 ring-black/[0.05]">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                className="h-9 w-full rounded-xl bg-transparent pl-8 pr-9 text-[13px] outline-none placeholder:text-muted-foreground/50"
                placeholder="Cashier or branch…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Search shifts"
              />
            </div>
            {!isBranchLockedRole && branches.length > 0 ? (
              <div className="flex items-center gap-1.5 overflow-x-auto">
                <SalesPeriodChip
                  active={!branchFilter}
                  onClick={() => setBranchFilter("")}
                  className="!h-8"
                >
                  All branches
                </SalesPeriodChip>
                {branches
                  .filter((b) => b.active !== false)
                  .map((b) => (
                    <SalesPeriodChip
                      key={b.id}
                      active={branchFilter === b.id}
                      onClick={() =>
                        setBranchFilter((cur) => (cur === b.id ? "" : b.id))
                      }
                      className="!h-8"
                    >
                      {b.name}
                    </SalesPeriodChip>
                  ))}
              </div>
            ) : null}
          </div>
          <div className="max-h-[40dvh] space-y-1 overflow-y-auto p-2">
            {filteredShifts.map((s) => (
              <ShiftRow
                key={s.id}
                shift={s}
                isSelected={selectedShiftId === s.id}
                onSelect={() =>
                  setSelectedShiftId((cur) => (cur === s.id ? null : s.id))
                }
              />
            ))}
            {hasMore ? (
              <div className="pt-1 text-center">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="rounded-none shadow-none"
                  disabled={loading}
                  onClick={() => loadShifts(page + 1, true)}
                >
                  {loading ? "Loading…" : "Load more"}
                </Button>
              </div>
            ) : null}
          </div>
        </div>

        {selectedShiftId ? (
          <div className={cn(CARD, "overflow-hidden")}>
            <div
              className={cn(
                "flex h-8 items-center justify-between border-b bg-white px-2.5 text-[11px] font-semibold tracking-[-0.02em] text-muted-foreground",
                salesHair,
              )}
            >
              <span>Detail</span>
              <button
                type="button"
                onClick={() => setSelectedShiftId(null)}
                aria-label="Close shift details"
                className="p-0.5 hover:text-foreground"
              >
                <X className="size-4" />
              </button>
            </div>
            <ShiftDetail
              shiftId={selectedShiftId}
              canUpdateOpening={canUpdateOpening}
              canApproveDrawouts={canApproveDrawouts}
              canEndShopComputerShift={canEndShopComputerShift}
              highlightDrawoutId={highlightDrawoutId}
              refreshKey={detailRefreshKey}
              onRequestClose={beginClose}
              onShiftEnded={handleShiftClosed}
              onDrawoutsChanged={() => {
                setDetailRefreshKey((n) => n + 1);
                void refreshOpenShift();
                void loadShifts(page, false);
              }}
              onOpeningUpdated={() => {
                setNotice("Opening count updated.");
                setDetailRefreshKey((n) => n + 1);
                void loadShifts(page, false);
              }}
            />
          </div>
        ) : null}
      </div>

      {/* ── Modals ─────────────────────────────────────────────── */}
      <OpenShiftModal
        open={openModal}
        onClose={() => {
          setOpenModal(false);
          setOpenShiftPreferredBranchId(null);
        }}
        branches={branches}
        preferredBranchId={openShiftPreferredBranchId}
        lockBranchSelectionTo={
          isBranchLockedRole ? (me?.branchId ?? null) : null
        }
        onOpened={handleShiftOpened}
        onSkipShifts={turnOffShifts ?? undefined}
      />
      <CloseShiftModal
        open={closeModal}
        onClose={() => {
          setCloseModal(false);
          setClosingShift(null);
        }}
        shift={closingShift}
        onClosed={handleShiftClosed}
        onSkipShifts={turnOffShifts ?? undefined}
      />
      {currentOpenShift && (
        <DrawoutModal
          open={drawoutModal}
          onClose={() => setDrawoutModal(false)}
          shiftId={currentOpenShift.id}
          onCreated={() => {
            setNotice(
              "Drawout recorded. It is already deducted from the expected till.",
            );
            setDrawoutModal(false);
            setDetailRefreshKey((n) => n + 1);
            void refreshOpenShift();
            void loadShifts(page, false);
          }}
        />
      )}
    </div>
  );
}
