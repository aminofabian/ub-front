"use client";

import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import {
  Ban,
  ChevronRight,
  FileDown,
  Pencil,
  Search,
} from "lucide-react";

import { ReceiptLookupBanner } from "@/components/sales/receipt-lookup-banner";
import { SaleReceiptActions } from "@/components/sales/sale-receipt-actions";

import {
  dashboardInputClass,
  DashboardFeedback,
} from "@/components/dashboard-page-ui";
import { FormDrawer } from "@/components/form-drawer";
import {
  SalesFeedFilters,
  type SalesDatePreset,
  type StatusFilter,
} from "@/components/sales/sales-feed-filters";
import { Button } from "@/components/ui/button";
import { useMediaLg } from "@/hooks/use-media-lg";
import { APP_ROUTES } from "@/lib/config";
import {
  formatChannelLabel,
  type ChannelFilter,
} from "@/lib/sale-channel-filter";
import {
  formatSalePaymentDisplay,
  type PaymentFilter,
} from "@/lib/sale-payment-filter";
import {
  txDisplayNo,
  type SaleTransaction,
} from "@/lib/sale-transactions";
import type { SaleRecord } from "@/lib/api";
import { cn } from "@/lib/utils";

const salesHair = "border-[var(--op-rule)]";
const salesHairDivide = "divide-[var(--op-rule-soft)]";
const salesInk = "text-[var(--op-ink)]";
const salesMute = "text-[var(--op-muted)]";
const salesSurface =
  "min-w-0 overflow-hidden rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-surface)]";
function salesToolBtnClass() {
  return "inline-flex h-11 items-center justify-center gap-1.5 rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-surface)] px-3 text-[12.5px] font-medium text-[var(--op-ink)] transition-colors hover:bg-[var(--op-bg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--op-accent)] disabled:cursor-not-allowed disabled:opacity-50 sm:h-10";
}

const RUST = "text-[var(--op-highlight)]";

function toNum(n: number | string | null | undefined): number {
  if (n == null) return 0;
  return typeof n === "number" ? n : Number(n);
}

function fmtKes(n: number | string | null | undefined): string {
  const v = toNum(n);
  return new Intl.NumberFormat("en-KE", {
    style: "currency",
    currency: "KES",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(v);
}

function formatQty(q: number | string): string {
  const n = toNum(q);
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

function isRefunded(status: string | undefined): boolean {
  return (status?.toLowerCase() ?? "").includes("refund");
}

function isVoided(status: string | undefined): boolean {
  const s = status?.toLowerCase() ?? "";
  return s === "voided" || s.includes("void");
}

function formatSoldTime(
  iso: string,
  nowMs: number,
  options: { relative?: boolean },
): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  if (options.relative) {
    const diffSec = Math.floor((nowMs - d.getTime()) / 1000);
    if (diffSec < 60) return "Just now";
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
    return d.toLocaleTimeString("en-KE", {
      hour: "2-digit",
      minute: "2-digit",
    });
  }
  return d.toLocaleString("en-KE", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function itemPreview(tx: SaleTransaction): string {
  const first = tx.lines[0]?.itemName ?? "Sale";
  if (tx.lineCount <= 1) return first;
  return `${first} + ${tx.lineCount - 1} more`;
}

function saleMetaParts(tx: SaleTransaction): string[] {
  const isOnline = tx.channel === "online_store";
  const parts: string[] = [];
  const pay = formatSalePaymentDisplay(tx.paymentMethod, tx.paymentMethods);
  const payKey = pay.toLowerCase();
  if (
    !isOnline &&
    payKey &&
    payKey !== "online" &&
    payKey !== "online checkout"
  ) {
    parts.push(pay);
  }
  const customer = tx.customerName?.trim() ?? "";
  const cashier = tx.cashierName?.trim() ?? "";
  if (isOnline) {
    if (customer) parts.push(customer);
  } else {
    if (customer) parts.push(customer);
    if (cashier && cashier.toLowerCase() !== customer.toLowerCase()) {
      parts.push(cashier);
    }
  }
  if (tx.customerNo != null) parts.push(`C-${tx.customerNo}`);
  if (tx.customerMaskedHint) parts.push(tx.customerMaskedHint);
  if (tx.paymentReferences?.trim()) parts.push(tx.paymentReferences.trim());
  return parts;
}

function statusForTx(tx: SaleTransaction): {
  label: string;
  className: string;
} {
  const refunded = isRefunded(tx.status);
  const voided = isVoided(tx.status);
  const isOnline = tx.channel === "online_store";
  const label = isOnline
    ? formatChannelLabel(tx.channel)
    : voided
      ? "Voided"
      : refunded
        ? "Refunded"
        : "Completed";
  const className = isOnline
    ? cn(salesHair, "border bg-transparent", salesInk)
    : voided
      ? cn(salesHair, "border bg-transparent", salesMute)
      : refunded
        ? "border-[var(--op-highlight)]/35 bg-transparent text-[var(--op-highlight)]"
        : "border-[color-mix(in_srgb,var(--op-accent)_40%,transparent)] bg-transparent text-[var(--op-accent)]";
  return { label, className };
}

type Summary = {
  revenue: number;
  count: number;
  completed: number;
  units: number;
  refundCount: number;
  refundTotal: number;
  avgTicket: number;
};

export type TransactionsTheatreProps = {
  periodLabel: string;
  lastUpdated: Date | null;
  dateRange: { from: string; to: string } | null;
  summary: Summary;
  filteredCount: number;
  totalCount: number;
  feedFiltered: boolean;
  loading: boolean;
  error: string | null;
  search: string;
  onSearchChange: (value: string) => void;
  branchId: string;
  onBranchChange: (id: string) => void;
  branchLocked: boolean;
  branches: { id: string; name: string }[];
  meBranchId?: string | null;
  datePreset: SalesDatePreset;
  onDatePresetChange: (preset: SalesDatePreset) => void;
  customFrom: string;
  customTo: string;
  onCustomFromChange: (value: string) => void;
  onCustomToChange: (value: string) => void;
  statusFilter: StatusFilter;
  onStatusFilterChange: (value: StatusFilter) => void;
  paymentFilter: PaymentFilter;
  onPaymentFilterChange: (value: PaymentFilter) => void;
  channelFilter: ChannelFilter;
  onChannelFilterChange: (value: ChannelFilter) => void;
  showChannelFilter: boolean;
  filtered: SaleTransaction[];
  nowMs: number;
  showRelativeTime: boolean;
  selectedId: string | null;
  selectedTx: SaleTransaction | null;
  onSelect: (tx: SaleTransaction) => void;
  onClearSelection: () => void;
  mobileShowDetail: boolean;
  canAdjustPayment: boolean;
  canVoid: boolean;
  onAdjustPayment: (tx: SaleTransaction) => void;
  onVoid: (tx: SaleTransaction) => void;
  pdfLoading: boolean;
  onDownloadPdf: () => void;
  listSkeleton?: ReactNode;
  receiptLookup?: {
    receiptNo: number | null;
    sale: SaleRecord | null;
    loading: boolean;
    notFound: boolean;
  };
  mpesaCodeLookup?: {
    code: string | null;
    sale: SaleRecord | null;
    loading: boolean;
    notFound: boolean;
  };
};

function TransactionsContextBanner({
  periodLabel,
  lastUpdated,
  summary,
  filteredCount,
  totalCount,
  feedFiltered,
  dateRange,
}: {
  periodLabel: string;
  lastUpdated: Date | null;
  summary: Summary;
  filteredCount: number;
  totalCount: number;
  feedFiltered: boolean;
  dateRange: { from: string; to: string } | null;
}) {
  const updated =
    lastUpdated != null
      ? lastUpdated.toLocaleTimeString("en-KE", {
          hour: "2-digit",
          minute: "2-digit",
        })
      : null;
  const hasData = dateRange != null;
  const valueClass =
    "mt-2 break-words text-[clamp(1.25rem,5.6vw,1.9rem)] font-semibold leading-none tracking-[-0.03em] tabular-nums text-[var(--op-ink)]";
  const hintClass = "mt-1.5 text-[12px] leading-snug text-[var(--op-muted)]";
  const labelClass =
    "text-[10px] font-semibold uppercase leading-snug tracking-[0.12em] text-[var(--op-muted)]";

  return (
    <div
      aria-label={`Period summary${periodLabel ? ` for ${periodLabel}` : ""}${updated ? `, updated ${updated}` : ""}`}
      className="grid grid-cols-2 gap-px bg-[var(--op-rule)] lg:grid-cols-4"
    >
      <div className="min-w-0 bg-[var(--op-surface)] px-4 py-4 sm:px-5">
        <p className={labelClass}>Taken</p>
        <p className={valueClass}>{hasData ? fmtKes(summary.revenue) : "—"}</p>
        <p className={hintClass}>
          {hasData ? "Completed sales" : "Choose a date range"}
        </p>
      </div>
      <div className="min-w-0 bg-[var(--op-surface)] px-4 py-4 sm:px-5">
        <p className={labelClass}>Receipts</p>
        <p className={valueClass}>
          {hasData ? summary.count.toLocaleString("en-KE") : "—"}
        </p>
        <p
          className={cn(
            hintClass,
            hasData && summary.refundCount > 0 && "text-[var(--op-highlight)]",
          )}
        >
          {hasData
            ? summary.refundCount > 0
              ? `${summary.refundCount} refund${summary.refundCount === 1 ? "" : "s"} · ${fmtKes(summary.refundTotal)}`
              : `${summary.completed.toLocaleString("en-KE")} completed`
            : "—"}
        </p>
      </div>
      <div className="min-w-0 bg-[var(--op-surface)] px-4 py-4 sm:px-5">
        <p className={labelClass}>Units sold</p>
        <p className={valueClass}>
          {hasData
            ? summary.units.toLocaleString("en-KE", {
                maximumFractionDigits: 1,
              })
            : "—"}
        </p>
        <p className={hintClass}>
          {hasData ? "Across completed sales" : "—"}
        </p>
      </div>
      <div className="min-w-0 bg-[var(--op-surface)] px-4 py-4 sm:px-5">
        <p className={labelClass}>Average ticket</p>
        <p className={valueClass}>
          {hasData && summary.completed > 0
            ? fmtKes(summary.avgTicket)
            : "—"}
        </p>
        <p className={hintClass}>
          {hasData ? "Per completed receipt" : "—"}
        </p>
      </div>
      {feedFiltered && filteredCount !== totalCount ? (
        <p className="col-span-2 bg-[var(--op-surface)] px-4 py-2 text-[12px] text-[var(--op-muted)] lg:col-span-4">
          Showing {filteredCount} of {totalCount} receipts after filters.
        </p>
      ) : null}
    </div>
  );
}

function TransactionDetailPanel({
  tx,
  canAdjustPayment,
  canVoid,
  onAdjustPayment,
  onVoid,
}: {
  tx: SaleTransaction;
  canAdjustPayment: boolean;
  canVoid: boolean;
  onAdjustPayment: () => void;
  onVoid: () => void;
}) {
  const refunded = isRefunded(tx.status);
  const voided = isVoided(tx.status);
  const isOnline = tx.channel === "online_store";
  const showAdjust = canAdjustPayment && !isOnline && !refunded && !voided;
  const showVoid = canVoid && !isOnline && !refunded && !voided;
  const payment = formatSalePaymentDisplay(tx.paymentMethod, tx.paymentMethods);
  const meta = saleMetaParts(tx);
  const person =
    (isOnline
      ? tx.customerName
      : tx.customerName?.trim() || tx.cashierName || tx.customerName
    )?.trim() || "—";

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-[var(--op-surface)]">
      <div className={cn("shrink-0 border-b px-3 py-2.5 sm:px-4", salesHair)}>
        <p className={cn("text-[10px] font-semibold uppercase tracking-[0.12em]", salesMute)}>
          Line items
        </p>
        <p className={cn("mt-0.5 text-[12px]", salesMute)}>
          {tx.lineCount} item{tx.lineCount === 1 ? "" : "s"}
          {payment ? ` · ${payment}` : ""}
        </p>
        {meta.length > 0 ? (
          <p className={cn("mt-1 truncate text-[11px]", salesMute)}>
            {meta.join(" · ")}
          </p>
        ) : null}
        {tx.customerId ? (
          <p className="mt-1 text-[11px]">
            <Link
              href={APP_ROUTES.customer(tx.customerId)}
              className="font-medium text-[var(--op-accent)] hover:underline"
            >
              {person}
            </Link>
          </p>
        ) : null}
      </div>
      <ul className="min-h-0 flex-1 overflow-y-auto px-3 py-2 sm:px-4">
        {tx.lines.map((line, i) => {
          const lineRefunded = isRefunded(line.status);
          return (
            <li
              key={`${line.itemId}-${i}`}
              className={cn(
                "flex items-baseline justify-between gap-3 border-b py-2 text-[11px] leading-snug last:border-0 sm:text-xs",
                salesHair,
                salesMute,
              )}
            >
              <span className="min-w-0 truncate">
                <span className="tabular-nums opacity-70">
                  {formatQty(line.quantity)} × {fmtKes(line.unitPrice)}
                </span>
                <span className="mx-1 opacity-40">·</span>
                <span className={lineRefunded ? "line-through opacity-70" : ""}>
                  {line.itemName}
                </span>
              </span>
              <span className="shrink-0 tabular-nums opacity-80">
                {fmtKes(line.lineTotal)}
              </span>
            </li>
          );
        })}
      </ul>
      <div className={cn("shrink-0 border-t px-3 py-2.5 sm:px-4", salesHair)}>
        {!isOnline ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <SaleReceiptActions
              saleId={tx.saleId}
              receiptLabel={txDisplayNo(tx)}
            />
            {showAdjust ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 gap-1 rounded-none px-2 text-[11px] text-[var(--op-muted)] hover:text-[var(--op-ink)]"
                onClick={onAdjustPayment}
              >
                <Pencil className="size-3" aria-hidden />
                Adjust payment
              </Button>
            ) : null}
            {showVoid ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 gap-1 rounded-none px-2 text-[11px] text-[var(--op-highlight)] hover:bg-[color-mix(in_srgb,var(--op-highlight)_6%,white)] hover:text-[var(--op-highlight)]"
                onClick={onVoid}
              >
                <Ban className="size-3" aria-hidden />
                Void
              </Button>
            ) : null}
          </div>
        ) : (
          <p className="text-[11px] text-[var(--op-muted)]">
            Online order — manage in{" "}
            <Link
              href={APP_ROUTES.storefrontWebOrders}
              className="font-medium text-[var(--op-accent)] hover:underline"
            >
              Web orders
            </Link>
          </p>
        )}
      </div>
    </div>
  );
}

function ListSkeletonInner() {
  return (
    <div className="space-y-0">
      {Array.from({ length: 8 }).map((_, i) => (
        <div
          key={i}
          className={cn(
            "space-y-2 border-b px-3 py-3 last:border-0",
            salesHair,
          )}
        >
          <div className="h-3 w-24 animate-pulse bg-[color-mix(in_srgb,var(--op-ink)_8%,transparent)]" />
          <div className="h-3 w-40 animate-pulse bg-[color-mix(in_srgb,var(--op-ink)_6%,transparent)]" />
        </div>
      ))}
    </div>
  );
}

export function TransactionsTheatre(props: TransactionsTheatreProps) {
  const {
    periodLabel,
    lastUpdated,
    dateRange,
    summary,
    filteredCount,
    totalCount,
    feedFiltered,
    loading,
    error,
    search,
    onSearchChange,
    branchId,
    onBranchChange,
    branchLocked,
    branches,
    meBranchId,
    datePreset,
    onDatePresetChange,
    customFrom,
    customTo,
    onCustomFromChange,
    onCustomToChange,
    statusFilter,
    onStatusFilterChange,
    paymentFilter,
    onPaymentFilterChange,
    channelFilter,
    onChannelFilterChange,
    showChannelFilter,
    filtered,
    nowMs,
    showRelativeTime,
    selectedId,
    selectedTx,
    onSelect,
    onClearSelection,
    mobileShowDetail,
    canAdjustPayment,
    canVoid,
    onAdjustPayment,
    onVoid,
    pdfLoading,
    onDownloadPdf,
    listSkeleton,
    receiptLookup,
    mpesaCodeLookup,
  } = props;

  const isLg = useMediaLg();
  const [dockRoot, setDockRoot] = useState<HTMLDivElement | null>(null);
  const mobileDetailOpen = mobileShowDetail && !!selectedTx;

  const recentRefunds = useMemo(
    () =>
      filtered.filter((tx) => isRefunded(tx.status)).slice(0, 3),
    [filtered],
  );

  const roster = (opts?: { fill?: boolean; denser?: boolean }) => {
    const fill = opts?.fill ?? false;
    const denser = opts?.denser ?? false;

    return (
      <div
        className={cn(
          "flex min-h-0 flex-col",
          fill ? "h-full bg-transparent" : "bg-[var(--op-surface)]",
        )}
      >
        <div
          className={cn(
            "shrink-0 space-y-2 border-b px-2.5 py-2 sm:px-3",
            salesHair,
            fill ? "bg-transparent" : "sticky top-0 z-[1] bg-[var(--op-surface)]",
          )}
        >
          <label className="relative block min-w-0">
            <Search
              className={cn(
                "pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2",
                salesMute,
              )}
              aria-hidden
            />
            <input
              className={cn(
                dashboardInputClass(),
                "pl-7 text-[13px] sm:h-9 lg:h-8 lg:text-[12px]",
              )}
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Receipt, M-Pesa code, product…"
              aria-label="Search transactions"
            />
          </label>
          <select
            value={branchId}
            onChange={(e) => onBranchChange(e.target.value)}
            className={cn(
              dashboardInputClass(),
              "w-full text-[13px] sm:h-9 lg:h-8 lg:text-[12px]",
            )}
            aria-label="Branch"
            disabled={branchLocked}
          >
            <option value="">All branches</option>
            {branches
              .filter((b) => !branchLocked || b.id === meBranchId)
              .map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
          </select>
          <div className="max-sm:[&_button]:min-h-11">
            <SalesFeedFilters
              datePreset={datePreset}
              onDatePresetChange={onDatePresetChange}
              customFrom={customFrom}
              customTo={customTo}
              onCustomFromChange={onCustomFromChange}
              onCustomToChange={onCustomToChange}
              statusFilter={statusFilter}
              onStatusFilterChange={onStatusFilterChange}
              paymentFilter={paymentFilter}
              onPaymentFilterChange={onPaymentFilterChange}
              channelFilter={channelFilter}
              onChannelFilterChange={onChannelFilterChange}
              showChannelFilter={showChannelFilter}
              compact
            />
          </div>
          {feedFiltered && filteredCount !== totalCount ? (
            <p className={cn("text-[11px]", salesMute)}>
              {filteredCount} of {totalCount} match filters
            </p>
          ) : null}
        </div>

        {receiptLookup?.receiptNo != null ? (
          <ReceiptLookupBanner
            receiptNo={receiptLookup.receiptNo}
            sale={receiptLookup.sale}
            loading={receiptLookup.loading}
            notFound={receiptLookup.notFound}
          />
        ) : null}
        {mpesaCodeLookup?.code != null ? (
          <ReceiptLookupBanner
            code={mpesaCodeLookup.code}
            sale={mpesaCodeLookup.sale}
            loading={mpesaCodeLookup.loading}
            notFound={mpesaCodeLookup.notFound}
          />
        ) : null}

        <div
          className={cn(
            "min-h-0 flex-1 overflow-y-auto",
            denser ? "text-[12px]" : "text-[13px]",
          )}
        >
          {loading ? (
            listSkeleton ?? <ListSkeletonInner />
          ) : filtered.length === 0 ? (
            <p className={cn("px-3 py-10 text-center text-[12px]", salesMute)}>
              {!dateRange
                ? "Pick a from and to date."
                : feedFiltered
                  ? "No transactions match your filters."
                  : "No transactions in this period."}
            </p>
          ) : (
            <ul className={cn("divide-y", salesHairDivide)}>
              {filtered.map((tx) => {
                const selected = selectedId === tx.saleId;
                const refunded = isRefunded(tx.status);
                const { label, className: statusClass } = statusForTx(tx);
                return (
                  <li key={tx.saleId}>
                    <button
                      type="button"
                      onClick={() => onSelect(tx)}
                      className={cn(
                        "flex w-full items-start gap-2 px-2.5 py-2.5 text-left transition-colors sm:px-3",
                        selected
                          ? "bg-[color-mix(in_srgb,var(--op-accent)_8%,white)]"
                          : "hover:bg-[color-mix(in_srgb,var(--op-ink)_2.5%,white)]",
                        refunded &&
                          !selected &&
                          "bg-[color-mix(in_srgb,var(--op-highlight)_3%,white)]",
                      )}
                    >
                      <ChevronRight
                        className={cn(
                          "mt-0.5 size-3.5 shrink-0 text-[var(--op-muted)] transition-transform",
                          selected && "rotate-90 text-[var(--op-accent)]",
                        )}
                        aria-hidden
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="font-mono text-[10px] font-semibold tracking-wide text-[var(--op-ink)]">
                            #{txDisplayNo(tx)}
                          </span>
                          <span
                            className={cn(
                              "px-1 py-0.5 text-[9px] font-semibold",
                              statusClass,
                            )}
                          >
                            {label}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate font-medium text-[var(--op-ink)]">
                          {itemPreview(tx)}
                        </p>
                        <p className="text-[10px] text-[var(--op-muted)]">
                          {formatSoldTime(tx.soldAt, nowMs, {
                            relative: showRelativeTime,
                          })}
                        </p>
                      </div>
                      <span
                        className={cn(
                          "shrink-0 text-right text-[13px] font-semibold tabular-nums tracking-[-0.03em]",
                          refunded ? RUST : "text-[var(--op-ink)]",
                        )}
                        style={{ fontFamily: "var(--font-heading)" }}
                      >
                        {refunded && tx.total > 0 ? "−" : ""}
                        {fmtKes(Math.abs(tx.total))}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    );
  };

  const inspect = selectedTx ? (
    <TransactionDetailPanel
      tx={selectedTx}
      canAdjustPayment={canAdjustPayment}
      canVoid={canVoid}
      onAdjustPayment={() => onAdjustPayment(selectedTx)}
      onVoid={() => onVoid(selectedTx)}
    />
  ) : (
    <div className="flex h-full flex-col justify-between bg-[var(--op-surface)] px-4 py-6">
      <div>
        <p className={cn("text-[10px] font-semibold uppercase tracking-[0.14em]", salesMute)}>
          Receipt details
        </p>
        <h3
          className={cn(
            "mt-2 text-[1.35rem] font-semibold leading-none tracking-[-0.03em]",
            salesInk,
          )}
          style={{ fontFamily: "var(--font-heading)" }}
        >
          Pick a receipt
        </h3>
        <p className={cn(salesMute, "mt-3 max-w-[16rem] text-[12px] leading-snug")}>
          Pick a receipt from the register to see its line items, payment
          details, and receipt actions.
        </p>
      </div>
      <div className="space-y-2">
        <button
          type="button"
          className={cn(salesToolBtnClass(), "h-8 w-full justify-center")}
          onClick={onDownloadPdf}
          disabled={loading || !dateRange || pdfLoading}
        >
          <FileDown className="size-3.5" aria-hidden />
          {pdfLoading ? "PDF…" : "Download PDF"}
        </button>
        {recentRefunds.length > 0 ? (
          <div>
            <p className={cn("text-[10px] font-semibold uppercase tracking-[0.12em]", salesMute)}>
              Recent refunds
            </p>
            <ul className="mt-2 space-y-1">
              {recentRefunds.map((tx) => (
                <li key={tx.saleId}>
                  <button
                    type="button"
                    onClick={() => onSelect(tx)}
                    className="text-left text-[12px] font-semibold text-[var(--op-highlight)] underline-offset-2 hover:underline"
                  >
                    #{txDisplayNo(tx)} · {fmtKes(Math.abs(tx.total))}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </div>
  );

  return (
    <div className={cn(salesSurface, "flex min-h-0 flex-col overflow-hidden ring-0 shadow-none")}>
      <TransactionsContextBanner
        periodLabel={periodLabel}
        lastUpdated={lastUpdated}
        summary={summary}
        filteredCount={filteredCount}
        totalCount={totalCount}
        feedFiltered={feedFiltered}
        dateRange={dateRange}
      />

      {error ? (
        <div className="px-3 py-2">
          <DashboardFeedback kind="error" text={error} />
        </div>
      ) : null}

      <div
        className={cn(
          "hidden h-[min(80dvh,52rem)] overflow-hidden lg:grid",
          "lg:grid-cols-[minmax(0,1fr)_minmax(20rem,24rem)]",
        )}
      >
        <div
          className={cn(
            "flex h-full min-h-0 flex-col border-r bg-[color-mix(in_srgb,var(--op-ink)_2%,white)]",
            salesHair,
          )}
        >
          {roster({ fill: true, denser: true })}
        </div>
        <div
          ref={setDockRoot}
          className={cn(
            "relative flex h-full min-h-0 flex-col overflow-hidden border-l bg-[var(--op-surface)]",
            salesHair,
          )}
        >
          {isLg && selectedTx ? null : inspect}
        </div>
      </div>

      <div className={cn("overflow-hidden lg:hidden", salesHair, "border-t")}>
        {roster({ fill: false, denser: false })}
      </div>

      <FormDrawer
        open={mobileDetailOpen}
        onOpenChange={(open) => {
          if (!open) onClearSelection();
        }}
        contextLabel="Receipt"
        title={
          selectedTx ? `#${txDisplayNo(selectedTx)}` : "Transaction"
        }
        description={
          selectedTx
            ? [
                itemPreview(selectedTx),
                formatSalePaymentDisplay(
                  selectedTx.paymentMethod,
                  selectedTx.paymentMethods,
                ),
              ]
                .filter(Boolean)
                .join(" · ")
            : undefined
        }
        headerDensity="compact"
        bodyLayout="fill"
        appearance="sharp"
        docked={isLg}
        dockRoot={dockRoot}
      >
        {selectedTx ? (
          <div
            className={cn(
              "flex min-h-0 flex-col overflow-hidden bg-[var(--op-surface)]",
              isLg
                ? "h-full"
                : "h-[min(82dvh,42rem)] sm:h-auto sm:min-h-0 sm:flex-1",
            )}
          >
            <TransactionDetailPanel
              tx={selectedTx}
              canAdjustPayment={canAdjustPayment}
              canVoid={canVoid}
              onAdjustPayment={() => onAdjustPayment(selectedTx)}
              onVoid={() => onVoid(selectedTx)}
            />
          </div>
        ) : null}
      </FormDrawer>
    </div>
  );
}
