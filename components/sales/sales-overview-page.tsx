"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Ban,
  BadgeCheck,
  ChevronDown,
  Download,
  Pencil,
  Plus,
  RefreshCw,
  Receipt,
  Search,
  SlidersHorizontal,
} from "lucide-react";

import { ReceiptLookupBanner } from "@/components/sales/receipt-lookup-banner";
import { SaleReceiptActions } from "@/components/sales/sale-receipt-actions";
import { useReceiptLookup } from "@/components/sales/use-receipt-lookup";
import { useMpesaCodeLookup } from "@/components/sales/use-mpesa-code-lookup";

import {
  DASHBOARD_MAX_WIDE,
  DashboardAccessDenied,
  DashboardFeedback,
  dashboardInputClass,
} from "@/components/dashboard-page-ui";
import { Button } from "@/components/ui/button";
import { useDashboard } from "@/components/dashboard-provider";
import {
  ALL_SHELF_ZONES_LABEL,
  useSessionAisle,
  useSessionBranch,
  useSessionItemType,
  useSyncBranchFilter,
} from "@/hooks/use-session-scope";
import { AdjustSalePaymentDialog } from "@/components/sales/adjust-sale-payment-dialog";
import { VoidSaleDialog } from "@/components/sales/void-sale-dialog";
import {
  SalesFeedFilters,
  DATE_FILTER_OPTIONS,
  type SalesDatePreset,
  type StatusFilter,
} from "@/components/sales/sales-feed-filters";
import { cn } from "@/lib/utils";
import { textMatchesQuery } from "@/lib/text-search";
import {
  groupLinesIntoTransactions,
  txDisplayNo,
  type SaleTransaction,
} from "@/lib/sale-transactions";
import { formatDateRangeLabel, presetRange } from "@/lib/analytics-date-range";
import { buildRevenueTrend } from "@/lib/sales-trend";
import {
  fetchBranches,
  type BranchRecord,
  type RecentSaleRow,
} from "@/lib/api";
import { fetchMergedSalesActivity } from "@/lib/sales-activity";
import {
  matchesChannelFilter,
  matchesStatusWithChannel,
  normalizeSaleChannel,
  type ChannelFilter,
} from "@/lib/sale-channel-filter";
import { APP_ROUTES } from "@/lib/config";
import { hasPermission, Permission } from "@/lib/permissions";
import { ReportsExportPanel } from "@/components/reports/reports-export-panel";
import {
  formatPaymentMethodLabel,
  formatSalePaymentDisplay,
  matchesPaymentFilter,
  salePaymentCategories,
  type PaymentFilter,
} from "@/lib/sale-payment-filter";
import {
  buildSalesActivityPdf,
  downloadBlob,
  salesActivityPdfFilename,
} from "@/lib/sales-activity-pdf";

const POLL_MS = 8_000;
const HOUR_BAR_MAX_PX = 92;
const HOUR_CHART_PX = 114;
const NEAR_PEAK_SHARE = 0.85;
const SUMMARY_SURFACE =
  "min-w-0 overflow-hidden rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-surface)]";

const PAYMENT_TINTS: Record<string, string> = {
  mpesa: "#1D4B3B",
  cash: "#638373",
  split: "#8CA495",
  credit: "#A55237",
  wallet: "#AAB9AF",
  loyalty: "#C7D1C8",
  other: "#D7D3C7",
};

/** The single payment bucket a sale is attributed to in the payment-mix card. */
function primaryPaymentKey(
  paymentMethod: string,
  paymentMethods?: string | null,
): PaymentFilter {
  const cats = salePaymentCategories(paymentMethod, paymentMethods);
  if (cats.has("split")) return "split";
  for (const key of ["mpesa", "cash", "credit", "wallet", "loyalty"] as const) {
    if (cats.has(key)) return key;
  }
  return "other";
}

function toNum(n: number | string | null | undefined): number {
  if (n == null) return 0;
  return typeof n === "number" ? n : Number(n);
}

function fmtAmount(n: number | string | null | undefined): string {
  return new Intl.NumberFormat("en-KE", {
    maximumFractionDigits: 0,
  }).format(Math.round(toNum(n)));
}

function fmtKes(n: number | string | null | undefined): string {
  return `Ksh ${fmtAmount(n)}`;
}

function takenCaption(preset: SalesDatePreset): string {
  switch (preset) {
    case "today":
      return "Taken today";
    case "yesterday":
      return "Taken yesterday";
    case "last3":
      return "Taken, last 3 days";
    case "last7":
      return "Taken, last 7 days";
    case "last30":
      return "Taken, last 30 days";
    case "thisMonth":
      return "Taken this month";
    default:
      return "Taken";
  }
}

function axisTick(label: string, hourly: boolean): string {
  if (hourly) return label.slice(0, 2);
  return String(Number(label.slice(-2)));
}

function peakWhenLabel(label: string, hourly: boolean): string {
  if (hourly) return label;
  const [month, day] = label.split("-");
  const monthNum = Number(month);
  const dayNum = Number(day);
  if (!monthNum || !dayNum) return label;
  return new Date(2000, monthNum - 1, dayNum).toLocaleDateString("en-KE", {
    day: "numeric",
    month: "short",
  });
}

function barHeightPx(value: number, max: number): number {
  if (value <= 0 || max <= 0) return 0;
  return Math.max(4, Math.round((value / max) * HOUR_BAR_MAX_PX));
}

function barColor(value: number, max: number, peak: boolean): string {
  if (peak) return "var(--op-highlight)";
  if (max > 0 && value / max >= NEAR_PEAK_SHARE) {
    return "rgba(29,75,59,0.58)";
  }
  return "rgba(29,75,59,0.3)";
}

function clockLabel(nowMs: number): string {
  return new Date(nowMs).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function SalesScopeLine({ periodLabel }: { periodLabel: string }) {
  const { branchName } = useSessionBranch();
  const { itemTypeLabel } = useSessionItemType();
  const { aisleLabel } = useSessionAisle();
  const parts: string[] = [];
  if (branchName) parts.push(branchName);
  if (itemTypeLabel) parts.push(itemTypeLabel);
  if (aisleLabel && aisleLabel !== ALL_SHELF_ZONES_LABEL) parts.push(aisleLabel);
  if (periodLabel) parts.push(periodLabel);

  return (
    <p className="mt-2 text-[13px] leading-relaxed text-[var(--op-muted)]">
      {parts.join(" · ") || "Today"}
    </p>
  );
}

function formatQty(q: number | string): string {
  const n = toNum(q);
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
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

function rowKey(row: RecentSaleRow, index: number): string {
  return `${row.saleId}-${row.itemId}-${row.soldAt}-${index}`;
}

function isRefunded(status: string | undefined): boolean {
  return (status?.toLowerCase() ?? "").includes("refund");
}

/** POS sales that are still live: not online, refunded or already voided. */
function isMutableSale(tx: SaleTransaction): boolean {
  if (tx.channel === "online_store") return false;
  const status = tx.status?.toLowerCase() ?? "";
  if (status.includes("refund") || status.includes("void")) return false;
  return true;
}

/** A void is refused for any sale with a refund, including a partial one. */
function canVoidSale(tx: SaleTransaction): boolean {
  return isMutableSale(tx) && !tx.lines.some((line) => isRefunded(line.status));
}

function LedgerBar({
  value,
  max,
  tick,
  title,
  peak,
  showTick,
}: {
  value: number;
  max: number;
  tick: string;
  title: string;
  peak: boolean;
  showTick: boolean;
}) {
  return (
    <div
      title={title}
      className="flex h-full min-w-0 flex-1 flex-col justify-end gap-2"
    >
      <div
        className="min-h-px rounded-t-[2px] motion-reduce:transition-none"
        style={{
          height: barHeightPx(value, max),
          background: barColor(value, max, peak),
          transition: "height 280ms cubic-bezier(0.22, 1, 0.36, 1)",
        }}
      />
      <span
        className={cn(
          "text-center text-[10.5px] tabular-nums leading-none sm:text-[11px]",
          peak
            ? "font-semibold text-[var(--op-highlight)]"
            : "font-medium text-[var(--op-muted)]",
          !showTick && "invisible",
        )}
      >
        {tick}
      </span>
    </div>
  );
}

function LedgerBars({
  values,
  labels,
  hourly,
}: {
  values: number[];
  labels: string[];
  hourly: boolean;
}) {
  const max = Math.max(...values, 1);
  const peakIdx = values.reduce(
    (best, v, i) => (v > (values[best] ?? 0) ? i : best),
    0,
  );
  const peakValue = values[peakIdx] ?? 0;
  if (peakValue <= 0 || values.length < 2) return null;
  const from = hourly ? labels[0] : peakWhenLabel(labels[0] ?? "", false);
  const to = hourly
    ? labels[labels.length - 1]
    : peakWhenLabel(labels[labels.length - 1] ?? "", false);
  const when = peakWhenLabel(labels[peakIdx] ?? "", hourly);
  const dense = labels.length > 16;
  const edgeTicksCollideWithPeak = Math.max(2, Math.ceil(values.length / 18));
  const activeIndices = values.reduce<number[]>((out, value, index) => {
    if (value > 0) out.push(index);
    return out;
  }, []);
  const labelActiveDays =
    activeIndices.length > 0 &&
    activeIndices.length <= 4 &&
    activeIndices.every(
      (index, position) =>
        position === 0 || index - (activeIndices[position - 1] ?? 0) > 2,
    );

  return (
    <div
      role="img"
      aria-label={`Sales ${hourly ? "by hour" : "by day"} from ${from} to ${to}. Peak at ${when} with ${fmtKes(peakValue)}.`}
      className="flex w-full min-w-0 items-end gap-1 sm:gap-2"
      style={{ height: HOUR_CHART_PX }}
    >
      {values.map((value, i) => {
        const label = labels[i] ?? "";
        const peak = value > 0 && value === peakValue;
        return (
          <LedgerBar
            key={`${label}-${i}`}
            value={value}
            max={max}
            tick={axisTick(label, hourly)}
            title={`${hourly ? label : peakWhenLabel(label, false)} · ${fmtKes(value)}${peak ? " (peak)" : ""}`}
            peak={peak}
            showTick={
              !dense ||
              (labelActiveDays
                ? value > 0
                : peak ||
                  (i === 0 && peakIdx > edgeTicksCollideWithPeak) ||
                  (i === values.length - 1 &&
                    values.length - 1 - peakIdx > edgeTicksCollideWithPeak))
            }
          />
        );
      })}
    </div>
  );
}

function SummaryMetric({
  label,
  value,
  hint,
  warn,
  textual,
  className,
}: {
  label: string;
  value: string;
  hint?: string;
  warn?: boolean;
  textual?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("min-w-0", className)}>
      <dt className="text-[10px] font-semibold uppercase leading-tight tracking-[0.12em] text-[var(--op-muted)]">
        {label}
      </dt>
      <dd
        title={textual ? value : undefined}
        className={cn(
          "mt-1.5 break-words font-semibold tracking-[-0.025em]",
          textual
            ? "line-clamp-2 text-[15px] leading-snug"
            : "text-[1.3rem] leading-none tabular-nums sm:text-[1.45rem]",
          warn
            ? "text-[var(--op-highlight)]"
            : "text-[var(--op-ink)]",
        )}
      >
        {value}
      </dd>
      {hint ? (
        <dd className="mt-1 text-[11.5px] leading-snug text-[var(--op-muted)]">
          {hint}
        </dd>
      ) : null}
    </div>
  );
}

function SummarySkeleton() {
  return (
    <div className={SUMMARY_SURFACE} aria-hidden>
      <div className="grid gap-px bg-[var(--op-rule)] lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.15fr)]">
        <div className="min-w-0 bg-[var(--op-surface)] p-4 sm:p-5">
          <div className="h-3 w-28 animate-pulse rounded-[1px] bg-[#E4DFD3]" />
          <div className="mt-4 h-12 w-56 max-w-full animate-pulse rounded-[1px] bg-[#E9E4D9]" />
          <div className="mt-3 h-3 w-32 animate-pulse rounded-[1px] bg-[#E4DFD3]" />
        </div>
        <div className="min-w-0 bg-[var(--op-surface)] p-4 sm:p-5">
          <div className="h-4 w-32 animate-pulse rounded-[1px] bg-[#E4DFD3]" />
          <div className="mt-3 h-[114px] w-full animate-pulse rounded-[1px] bg-[#E4DFD3]" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4 border-t border-[var(--op-rule)] px-4 py-4 sm:grid-cols-3 sm:px-5">
        {[0, 1, 2].map((i) => (
          <div key={i} className="space-y-2">
            <div className="h-3 w-20 animate-pulse rounded-[1px] bg-[#E4DFD3]" />
            <div className="h-5 w-24 max-w-full animate-pulse rounded-[1px] bg-[#E9E4D9]" />
          </div>
        ))}
      </div>
      <div className="border-t border-[var(--op-rule)] px-4 pb-4 pt-4 sm:px-5">
        <div className="h-4 w-28 animate-pulse rounded-[1px] bg-[#E4DFD3]" />
        <div className="mt-3 h-2 w-full animate-pulse rounded-[1px] bg-[#E4DFD3]" />
      </div>
    </div>
  );
}

function PaymentMix({
  mix,
  total,
}: {
  mix: { method: string; amount: number; count: number }[];
  total: number;
}) {
  if (mix.length === 0 || total <= 0) return null;
  return (
    <section
      aria-label="Payment mix"
      className="border-t border-[var(--op-rule)] px-4 pb-4 pt-4 sm:px-5"
    >
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-serif text-[1.5rem] font-semibold leading-none tracking-[-0.02em] text-[var(--op-ink)]">
          Payment mix
        </h2>
        <p className="text-[11.5px] tabular-nums text-[var(--op-muted)]">
          {fmtKes(total)} total
        </p>
      </div>
      <div
        aria-hidden
        className="mt-3 flex h-2 overflow-hidden rounded-[1px] bg-[#E9E5DA]"
      >
        {mix.map(({ method, amount }) => (
          <div
            key={method}
            title={`${formatPaymentMethodLabel(method)} ${fmtKes(amount)}`}
            style={{
              flexGrow: amount,
              flexBasis: 0,
              background: PAYMENT_TINTS[method] ?? PAYMENT_TINTS.other,
            }}
          />
        ))}
      </div>
      <ul className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
        {mix.map(({ method, amount, count }) => {
          const pct = Math.round((amount / total) * 100);
          return (
            <li key={method} className="flex min-w-0 items-center gap-2">
              <span
                aria-hidden
                className="size-2 shrink-0 rounded-[2px]"
                style={{
                  background: PAYMENT_TINTS[method] ?? PAYMENT_TINTS.other,
                }}
              />
              <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-[var(--op-ink)]">
                {formatPaymentMethodLabel(method)}
              </span>
              <span className="flex shrink-0 items-baseline gap-1.5 text-[12px] tabular-nums">
                <span className="font-semibold text-[var(--op-ink)]">
                  {fmtKes(amount)}
                </span>
                <span
                  className="text-[11px] text-[var(--op-muted)]"
                  title={`${count} ticket${count === 1 ? "" : "s"} · ${pct}%`}
                >
                  {count} · {pct}%
                </span>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function peakFromTrend(
  trend: { values: number[]; labels: string[] },
  hourly: boolean,
): { caption: string; when: string; amount: number } | null {
  if (trend.values.length === 0) return null;
  const peakIdx = trend.values.reduce(
    (best, v, i) => (v > (trend.values[best] ?? 0) ? i : best),
    0,
  );
  const amount = trend.values[peakIdx] ?? 0;
  if (amount <= 0) return null;
  return {
    caption: hourly ? "Peak hour" : "Peak day",
    when: peakWhenLabel(trend.labels[peakIdx] ?? "", hourly),
    amount,
  };
}

function SalesLedger({
  datePreset,
  hourly,
  needsDates,
  error,
  loading,
  summary,
  trend,
}: {
  datePreset: SalesDatePreset;
  hourly: boolean;
  needsDates: boolean;
  error: string | null;
  loading: boolean;
  summary: {
    revenue: number;
    transactions: number;
    units: number;
    lineCount: number;
    refundLines: number;
    refundTotal: number;
    avgTicket: number;
    topItem: string;
    paymentMix: { method: string; amount: number; count: number }[];
  };
  trend: { values: number[]; labels: string[] };
}) {
  if (loading && !needsDates && !error) {
    return <SummarySkeleton />;
  }

  const quietFailure =
    Boolean(error) && summary.revenue <= 0 && summary.transactions === 0;
  const showData = !needsDates && !quietFailure;
  const peak = needsDates || quietFailure ? null : peakFromTrend(trend, hourly);
  const chart =
    needsDates || quietFailure || trend.values.filter((v) => v > 0).length < 2 ? null : (
      <LedgerBars values={trend.values} labels={trend.labels} hourly={hourly} />
    );
  const note = needsDates
    ? "Pick a start and end date."
    : error || chart || summary.revenue > 0
      ? null
      : "Nothing sold in this period.";
  const refunds = summary.refundLines > 0;
  const showMetrics =
    showData && (summary.transactions > 0 || summary.refundLines > 0);

  return (
    <section className={SUMMARY_SURFACE} aria-label="Sales summary">
      <div
        className={cn(
          "grid gap-px bg-[var(--op-rule)]",
          chart && "lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.15fr)]",
        )}
      >
        <div className="min-w-0 bg-[var(--op-surface)] p-4 sm:p-5">
          <p className="text-[10px] font-semibold uppercase leading-snug tracking-[0.12em] text-[var(--op-muted)]">
            {takenCaption(datePreset)}
          </p>
          <p className="mt-2 font-heading text-[clamp(2.5rem,4.2vw,3.6rem)] font-semibold leading-[0.9] tracking-[-0.04em] tabular-nums text-[var(--op-ink)]">
            {fmtKes(showData ? summary.revenue : 0)}
          </p>
          {showData ? (
            <p className="mt-2.5 text-[12.5px] leading-none text-[var(--op-muted)]">
              {summary.transactions.toLocaleString("en-KE")} ticket
              {summary.transactions === 1 ? "" : "s"}
              <span aria-hidden> · </span>
              {summary.units.toLocaleString("en-KE", {
                maximumFractionDigits: 1,
              })}{" "}
              units sold
            </p>
          ) : null}
          {!chart && peak ? (
            <p className="mt-3 text-[12px] text-[var(--op-muted)]">
              {peak.caption}{" "}
              <span className="font-medium text-[var(--op-ink)]">
                {peak.when}
              </span>
              <span> · {fmtKes(peak.amount)}</span>
            </p>
          ) : null}
          {note ? (
            <p className="mt-4 max-w-[42ch] text-[13px] leading-relaxed text-[var(--op-muted)]">
              {note}
            </p>
          ) : null}
        </div>

        {chart ? (
          <div className="min-w-0 bg-[var(--op-surface)] p-4 pt-3.5 sm:p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h3 className="font-serif text-[1.5rem] font-semibold leading-none tracking-[-0.02em] text-[var(--op-ink)]">
                {hourly ? "Sales by hour" : "Daily sales"}
              </h3>
              {peak ? (
                <p className="text-[11.5px] text-[var(--op-muted)]">
                  {peak.caption}{" "}
                  <span className="font-medium text-[var(--op-ink)]">
                    {peak.when}
                  </span>
                  <span> · {fmtKes(peak.amount)}</span>
                </p>
              ) : null}
            </div>
            <div className="mt-2">{chart}</div>
          </div>
        ) : null}
      </div>

      {showMetrics ? (
        <dl className="grid grid-cols-2 gap-x-5 gap-y-4 border-t border-[var(--op-rule)] px-4 py-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.35fr)] sm:px-5">
          <SummaryMetric
            label="Average ticket"
            value={summary.transactions > 0 ? fmtKes(summary.avgTicket) : "—"}
            hint={
              summary.transactions > 0 ? "Across all tickets" : "No tickets yet"
            }
          />
          <SummaryMetric
            label="Units sold"
            value={summary.units.toLocaleString("en-KE", {
              maximumFractionDigits: 1,
            })}
            hint={
              summary.lineCount > 0
                ? `${summary.lineCount.toLocaleString("en-KE")} lines`
                : undefined
            }
          />
          <SummaryMetric
            className="col-span-2 sm:col-span-1"
            textual={!refunds}
            label={refunds ? "Refunds" : "Top product"}
            value={
              refunds ? fmtKes(summary.refundTotal) : summary.topItem || "—"
            }
            hint={
              refunds
                ? `${summary.refundLines} refunded line${summary.refundLines === 1 ? "" : "s"}`
                : summary.topItem
                  ? datePreset === "today"
                    ? "Highest revenue today"
                    : "Highest revenue"
                  : "Nothing sold yet"
            }
            warn={refunds}
          />
        </dl>
      ) : null}
      {showData ? (
        <PaymentMix mix={summary.paymentMix} total={summary.revenue} />
      ) : null}
    </section>
  );
}

function FeedSkeleton() {
  return (
    <div className="divide-y divide-black/[0.06]" aria-hidden>
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="space-y-2.5 px-4 py-3.5">
          <div className="flex justify-between gap-4">
            <div className="flex items-center gap-2">
              <div className="h-3.5 w-12 animate-pulse rounded bg-muted" />
              <div className="h-5 w-20 animate-pulse rounded-full bg-muted/70" />
            </div>
            <div className="h-4 w-16 animate-pulse rounded bg-muted" />
          </div>
          <div className="h-3 w-40 animate-pulse rounded bg-muted/70" />
          <div className="ml-0.5 h-3 w-56 animate-pulse rounded bg-muted/50" />
        </div>
      ))}
    </div>
  );
}

function saleMetaParts(tx: SaleTransaction): string[] {
  const isOnline = tx.channel === "online_store";
  const parts: string[] = [];
  const pay = formatSalePaymentDisplay(tx.paymentMethod, tx.paymentMethods);
  const payKey = pay.toLowerCase();
  // Online rows already show an Online badge — skip repeating "Online checkout".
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

const TICKET_ACTION =
  "h-8 gap-1.5 rounded-[2px] border border-[var(--op-rule)] bg-transparent px-2.5 text-[12px] font-medium text-[var(--op-ink)] shadow-none hover:bg-[var(--op-bg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D3B2E]/30";

function TicketStatus({
  refunded,
  online,
}: {
  refunded: boolean;
  online: boolean;
}) {
  const color = refunded
    ? "var(--op-highlight)"
    : online
      ? "var(--op-muted)"
      : "var(--op-accent)";
  const label = refunded ? "Refunded" : online ? "Online" : "Completed";
  return (
    <span
      className="inline-flex items-center gap-1.5 text-[12.5px] font-medium"
      style={{ color }}
    >
      <span aria-hidden className="size-1.5 rounded-full" style={{ background: color }} />
      {label}
    </span>
  );
}

function SaleGroup({
  tx,
  nowMs,
  showRelativeTime,
  isNew,
  open,
  canAdjust,
  canVoid,
  onToggle,
  onAdjust,
  onVoid,
}: {
  tx: SaleTransaction;
  nowMs: number;
  showRelativeTime: boolean;
  isNew?: boolean;
  open: boolean;
  canAdjust: boolean;
  canVoid: boolean;
  onToggle: () => void;
  onAdjust: () => void;
  onVoid: () => void;
}) {
  const refunded = isRefunded(tx.status);
  const isOnline = tx.channel === "online_store";
  const receipt = txDisplayNo(tx);
  const showReceiptActions = !isOnline;
  const hasActions = showReceiptActions || canAdjust || canVoid;
  const detail = [
    ...saleMetaParts(tx),
    formatSoldTime(tx.soldAt, nowMs, { relative: showRelativeTime }),
    `${tx.lineCount}\u00a0item${tx.lineCount === 1 ? "" : "s"}`,
  ];

  return (
    <article
      className={cn(
        "border-b border-[var(--op-rule-soft)] px-4 py-3.5 last:border-b-0 sm:px-5",
        refunded && "bg-[rgba(165,82,55,0.035)]",
        isNew && "bg-[rgba(29,75,59,0.06)]",
      )}
    >
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[14px] font-semibold tabular-nums text-[var(--op-ink)]">
              #{receipt}
            </span>
            <TicketStatus refunded={refunded} online={isOnline} />
            {tx.mpesaVerified && !refunded ? (
              <span
                title="M-Pesa confirmed"
                className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--op-accent)]"
              >
                <BadgeCheck className="size-3.5" aria-hidden />
                Verified
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-[12px] leading-relaxed text-[var(--op-muted)]">
            {tx.customerId ? (
              <Link
                href={APP_ROUTES.customer(tx.customerId)}
                className="underline-offset-2 hover:text-[var(--op-accent)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D3B2E]/30"
              >
                {detail.join(" · ")}
              </Link>
            ) : (
              detail.join(" · ")
            )}
            {tx.customerId && !tx.customerPhoneVerified && tx.customerMaskedHint
              ? " · Unverified number"
              : null}
          </p>
        </div>
        <p
          className={cn(
            "shrink-0 text-[17px] font-semibold tabular-nums leading-none tracking-[-0.02em]",
            refunded
              ? "text-[var(--op-highlight)]"
              : "text-[var(--op-ink)]",
          )}
        >
          {refunded && tx.total > 0 ? "−" : ""}
          {fmtKes(Math.abs(tx.total))}
        </p>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-label={open ? `Hide sale ${receipt}` : `Show sale ${receipt}`}
          className="mt-0.5 inline-flex size-11 shrink-0 items-center justify-center rounded-[2px] border border-transparent text-[var(--op-muted)] transition-colors hover:border-[var(--op-rule)] hover:bg-[var(--op-bg)] hover:text-[var(--op-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D3B2E]/30 sm:size-8"
        >
          <ChevronDown
            className={cn("size-4 transition-transform duration-200", open && "rotate-180")}
            aria-hidden
          />
        </button>
      </div>

      {open ? (
        <ul className="mt-3 space-y-1.5 border-t border-[var(--op-rule-soft)] pt-2.5">
          {tx.lines.map((line, i) => {
            const lineRefunded = isRefunded(line.status);
            return (
              <li
                key={`${line.itemId}-${i}`}
                className="flex items-baseline justify-between gap-3 text-[12.5px] leading-snug"
              >
                <span className="min-w-0">
                  <span className="mr-1.5 tabular-nums text-[var(--op-muted)]">
                    {formatQty(line.quantity)}×
                  </span>
                  <span
                    className={cn(
                      "text-[var(--op-ink)]",
                      lineRefunded && "line-through opacity-60",
                    )}
                  >
                    {line.itemName}
                  </span>
                  <span className="ml-1.5 whitespace-nowrap tabular-nums text-[var(--op-muted)]">
                    @ {fmtKes(line.unitPrice)}
                  </span>
                </span>
                <span
                  className={cn(
                    "shrink-0 tabular-nums",
                    lineRefunded
                      ? "text-[var(--op-highlight)]"
                      : "text-[var(--op-muted)]",
                  )}
                >
                  {lineRefunded ? "−" : ""}
                  {fmtKes(line.lineTotal)}
                </span>
              </li>
            );
          })}
        </ul>
      ) : null}

      {open && hasActions ? (
        <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-[var(--op-rule-soft)] pt-2.5">
          {showReceiptActions ? (
            <SaleReceiptActions
              saleId={tx.saleId}
              receiptLabel={receipt}
              buttonClassName={TICKET_ACTION}
            />
          ) : null}
          {canAdjust ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className={TICKET_ACTION}
              onClick={onAdjust}
              aria-label={`Adjust payment for sale ${receipt}`}
            >
              <Pencil className="size-3.5" aria-hidden />
              Adjust payment
            </Button>
          ) : null}
          {canVoid ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 gap-1.5 rounded-[2px] border border-[color-mix(in_srgb,var(--op-highlight)_35%,transparent)] bg-transparent px-2.5 text-[12px] font-medium text-[var(--op-highlight)] shadow-none hover:bg-[color-mix(in_srgb,var(--op-highlight)_6%,transparent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A55237]/30"
              onClick={onVoid}
              aria-label={`Void sale ${receipt}`}
            >
              <Ban className="size-3.5" aria-hidden />
              Void
            </Button>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}

export function SalesOverviewPage() {
  const {
    me,
    business,
    setBranchId: setHeaderBranchId,
    itemTypeId,
    headerScopeReady,
  } = useDashboard();
  const allowed =
    hasPermission(me?.permissions, Permission.SalesIntelligenceRead) ||
    hasPermission(me?.permissions, Permission.SalesSell);
  const canViewWebOrders = hasPermission(
    me?.permissions,
    Permission.StorefrontOrdersRead,
  );
  const canAdjustPayment = hasPermission(
    me?.permissions,
    Permission.SalesPaymentAdjust,
  );
  const canVoid =
    hasPermission(me?.permissions, Permission.SalesVoidAny) ||
    hasPermission(me?.permissions, Permission.SalesVoidOwn);

  const [branches, setBranches] = useState<BranchRecord[]>([]);
  /**
   * `useSyncBranchFilter` applies the header branch in an effect after mount.
   * Loading before that lands the (large) all-branches report and then repeats
   * the same query scoped to the branch, so wait for the scope first.
   */
  const [branchesReady, setBranchesReady] = useState(false);
  const [adjustSaleId, setAdjustSaleId] = useState<string | null>(null);
  const [adjustReceiptLabel, setAdjustReceiptLabel] = useState<
    string | undefined
  >();
  const [voidSaleId, setVoidSaleId] = useState<string | null>(null);
  const [voidReceiptLabel, setVoidReceiptLabel] = useState<
    string | undefined
  >();
  const [pdfLoading, setPdfLoading] = useState(false);
  const [branchId, setBranchId] = useState("");
  const branchIds = useMemo(() => branches.map((b) => b.id), [branches]);
  const { branchLocked } = useSyncBranchFilter({
    value: branchId,
    setValue: setBranchId,
    availableIds: branches.length > 0 ? branchIds : undefined,
    allowAll: true,
  });
  const onChangeBranch = useCallback(
    (id: string) => {
      setBranchId(id);
      setHeaderBranchId(id.trim());
    },
    [setHeaderBranchId],
  );
  const [datePreset, setDatePreset] = useState<SalesDatePreset>("today");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [paymentFilter, setPaymentFilter] = useState<PaymentFilter>("all");
  const [channelFilter, setChannelFilter] = useState<ChannelFilter>("all");
  const searchParams = useSearchParams();
  // `?q=1563` lets the activity diary jump straight to a receipt.
  const [search, setSearch] = useState(() => searchParams.get("q")?.trim() ?? "");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [openSaleId, setOpenSaleId] = useState<string | null>("");
  const [trackedListKey, setTrackedListKey] = useState("");
  const [lines, setLines] = useState<RecentSaleRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [newSaleIds, setNewSaleIds] = useState<Set<string>>(new Set());

  const knownKeysRef = useRef<Set<string>>(new Set());

  const dateRange = useMemo(() => {
    if (datePreset === "custom") {
      if (!customFrom || !customTo) return null;
      return { from: customFrom, to: customTo };
    }
    return presetRange(datePreset);
  }, [datePreset, customFrom, customTo]);

  const isLivePeriod = datePreset === "today" && dateRange != null;
  const onDatePresetChange = useCallback(
    (next: SalesDatePreset) => {
      if (
        next === "custom" &&
        datePreset !== "custom" &&
        !customFrom &&
        !customTo &&
        dateRange
      ) {
        setCustomFrom(dateRange.from);
        setCustomTo(dateRange.to);
      }
      setDatePreset(next);
    },
    [customFrom, customTo, datePreset, dateRange],
  );

  const periodLabel = useMemo(() => {
    if (!dateRange) {
      return datePreset === "custom" ? "Choose a start and end date." : "";
    }
    return formatDateRangeLabel(dateRange.from, dateRange.to);
  }, [dateRange, datePreset]);

  useEffect(() => {
    void fetchBranches()
      .then(setBranches)
      .catch(() => setBranches([]))
      .finally(() => setBranchesReady(true));
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const load = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!allowed || !headerScopeReady || !branchesReady) return;
      const silent = opts?.silent ?? false;
      if (!silent) setLoading(true);
      setError(null);

      if (!dateRange) {
        setLines([]);
        setLoading(false);
        return;
      }

      try {
        const rows = await fetchMergedSalesActivity(
          dateRange.from,
          dateRange.to,
          branchId.trim() || undefined,
          {
            includeOnlineStore: canViewWebOrders,
            itemTypeId: itemTypeId.trim() || undefined,
          },
        );

        const incomingKeys = new Set<string>();
        const freshSaleIds = new Set<string>();
        rows.forEach((row, index) => {
          const key = rowKey(row, index);
          incomingKeys.add(key);
          if (!knownKeysRef.current.has(key)) freshSaleIds.add(row.saleId);
        });

        if (isLivePeriod && silent && freshSaleIds.size > 0) {
          setNewSaleIds(freshSaleIds);
          window.setTimeout(() => setNewSaleIds(new Set()), 4_000);
        }

        knownKeysRef.current = incomingKeys;
        setLines(rows);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to load sales.");
        if (!silent) setLines([]);
      } finally {
        setLoading(false);
      }
    },
    [
      allowed,
      branchId,
      branchesReady,
      canViewWebOrders,
      dateRange,
      headerScopeReady,
      isLivePeriod,
      itemTypeId,
    ],
  );

  useEffect(() => {
    knownKeysRef.current = new Set();
    void load();
  }, [load]);

  useEffect(() => {
    if (!allowed || loading || !isLivePeriod) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void load({ silent: true });
      }
    }, POLL_MS);
    return () => window.clearInterval(id);
  }, [allowed, loading, load, isLivePeriod]);

  const filteredLines = useMemo(() => {
    const q = search.trim().toLowerCase();
    return lines.filter((row) => {
      if (!matchesChannelFilter(channelFilter, row.channel)) return false;
      if (!matchesStatusWithChannel(statusFilter, row.status, row.channel)) {
        return false;
      }
      if (
        !matchesPaymentFilter(
          paymentFilter,
          row.paymentMethod,
          row.paymentMethods,
        )
      ) {
        return false;
      }
      if (!q) return true;
      return textMatchesQuery(
        q,
        row.itemName,
        row.itemSku,
        row.itemBarcode,
        row.cashierName,
        row.customerName,
        row.paymentMethod,
        row.paymentMethods,
        row.paymentReferences,
        row.saleId,
        row.receiptNo,
      );
    });
  }, [lines, search, statusFilter, paymentFilter, channelFilter]);

  const transactions = useMemo(
    () => groupLinesIntoTransactions(filteredLines),
    [filteredLines],
  );

  const receiptAlreadyVisible = useMemo(() => {
    const q = search.trim().toLowerCase().replace(/^#+/, "");
    if (!q) return false;
    return transactions.some(
      (tx) =>
        (tx.receiptNo != null && String(tx.receiptNo) === q) ||
        tx.saleId.toLowerCase().includes(q) ||
        (tx.paymentReferences ?? "").toLowerCase().includes(q),
    );
  }, [transactions, search]);

  const receiptLookup = useReceiptLookup(search, receiptAlreadyVisible);
  const mpesaCodeLookup = useMpesaCodeLookup(search, receiptAlreadyVisible);

  const filteredSummary = useMemo(() => {
    let revenue = 0;
    let units = 0;
    for (const tx of transactions) {
      if (!isRefunded(tx.status)) revenue += tx.total;
      for (const line of tx.lines) {
        if (!isRefunded(line.status)) units += toNum(line.quantity);
      }
    }
    return { revenue, units, count: transactions.length };
  }, [transactions]);

  const downloadPdf = useCallback(() => {
    if (!dateRange || pdfLoading) return;
    setPdfLoading(true);
    try {
      const branchLabel = branchId.trim()
        ? (branches.find((b) => b.id === branchId)?.name ?? "Branch")
        : "All branches";
      const blob = buildSalesActivityPdf({
        title: "Sales activity",
        businessLabel: business?.name ?? null,
        branchLabel,
        periodLabel: periodLabel || "Selected period",
        revenue: filteredSummary.revenue,
        transactionCount: filteredSummary.count,
        unitsSold: filteredSummary.units,
        transactions,
      });
      downloadBlob(
        blob,
        salesActivityPdfFilename({
          title: "sales-activity",
          from: dateRange.from,
          to: dateRange.to,
        }),
      );
    } finally {
      setPdfLoading(false);
    }
  }, [
    dateRange,
    pdfLoading,
    branchId,
    branches,
    business?.name,
    periodLabel,
    filteredSummary,
    transactions,
  ]);

  const summary = useMemo(() => {
    let revenue = 0;
    let refundTotal = 0;
    let refundLines = 0;
    const saleIds = new Set<string>();
    let units = 0;
    const byItem = new Map<string, { name: string; revenue: number }>();
    // Revenue by payment method + channel, counted once per sale (not per line).
    const byPayment = new Map<string, number>();
    // Distinct sales settled on each method, so the mix can show a txn count.
    const salesByPayment = new Map<string, Set<string>>();
    let walkInRevenue = 0;
    let onlineRevenue = 0;
    const seenSaleTotals = new Map<string, number>();

    for (const row of lines) {
      const refunded = (row.status?.toLowerCase() ?? "").includes("refund");
      const total = toNum(row.lineTotal);
      if (refunded) {
        refundTotal += total;
        refundLines += 1;
        continue;
      }
      revenue += total;
      saleIds.add(row.saleId);
      units += toNum(row.quantity);
      const key = row.itemId || row.itemName;
      const prev = byItem.get(key);
      byItem.set(key, {
        name: row.itemName,
        revenue: (prev?.revenue ?? 0) + total,
      });

      // Attribute this line's revenue to its sale's payment method + channel.
      const method = primaryPaymentKey(row.paymentMethod, row.paymentMethods);
      byPayment.set(method, (byPayment.get(method) ?? 0) + total);
      let methodSales = salesByPayment.get(method);
      if (!methodSales) {
        methodSales = new Set<string>();
        salesByPayment.set(method, methodSales);
      }
      methodSales.add(row.saleId);
      if (normalizeSaleChannel(row.channel) === "online_store") {
        onlineRevenue += total;
      } else {
        walkInRevenue += total;
      }
      seenSaleTotals.set(row.saleId, (seenSaleTotals.get(row.saleId) ?? 0) + total);
    }

    let topItem = "";
    let topItemRevenue = 0;
    for (const { name, revenue: itemRev } of byItem.values()) {
      if (itemRev > topItemRevenue) {
        topItem = name;
        topItemRevenue = itemRev;
      }
    }

    const paymentMix = [...byPayment.entries()]
      .map(([method, amount]) => ({
        method,
        amount,
        count: salesByPayment.get(method)?.size ?? 0,
      }))
      .sort((a, b) => b.amount - a.amount);

    const count = saleIds.size;
    return {
      revenue,
      transactions: count,
      units,
      lineCount: lines.length,
      refundLines,
      refundTotal,
      avgTicket: count > 0 ? revenue / count : 0,
      topItem,
      paymentMix,
      walkInRevenue,
      onlineRevenue,
    };
  }, [lines]);

  const revenueTrend = useMemo(() => {
    if (!dateRange || lines.length === 0) {
      return { values: [] as number[], labels: [] as string[] };
    }
    const hourly = datePreset === "today" || datePreset === "yesterday";
    return buildRevenueTrend(lines, {
      hourly,
      from: dateRange.from,
      to: dateRange.to,
    });
  }, [lines, dateRange, datePreset]);

  const feedFiltered =
    search.trim() !== "" ||
    statusFilter !== "all" ||
    paymentFilter !== "all" ||
    channelFilter !== "all";

  if (!allowed) {
    return (
      <DashboardAccessDenied
        title="Sales"
        description="You do not have permission to view sales activity."
        backHref={APP_ROUTES.business}
        backLabel="Business"
      />
    );
  }

  const listKey = [
    datePreset,
    branchId,
    search,
    statusFilter,
    paymentFilter,
    channelFilter,
  ].join("|");
  if (trackedListKey !== listKey) {
    setTrackedListKey(listKey);
    setOpenSaleId("");
  }
  const expandedSaleId =
    openSaleId === "" ? null : (openSaleId ?? transactions[0]?.saleId ?? null);
  const hourlyTrend = datePreset === "today" || datePreset === "yesterday";

  const ticketCountLabel = loading
    ? "Loading…"
    : feedFiltered
      ? `${transactions.length.toLocaleString("en-KE")} of ${summary.transactions.toLocaleString("en-KE")} tickets`
      : `${transactions.length.toLocaleString("en-KE")} ticket${transactions.length === 1 ? "" : "s"}`;

  const ticketFilterCount =
    (statusFilter !== "all" ? 1 : 0) +
    (paymentFilter !== "all" ? 1 : 0) +
    (channelFilter !== "all" ? 1 : 0);
  const feed = (
    <section
      aria-label="Tickets"
      className={cn(SUMMARY_SURFACE, "flex min-w-0 flex-col")}
    >
      <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1 border-b border-[var(--op-rule)] px-4 py-4 sm:px-5">
        <div>
          <h2 className="font-serif text-[1.7rem] font-semibold leading-none tracking-[-0.02em] text-[var(--op-ink)]">
            Tickets
          </h2>
          <p className="mt-2 text-[12px] tabular-nums text-[var(--op-muted)]">
            {ticketCountLabel}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--op-rule-soft)] px-4 py-3 sm:px-5">
        <div className="relative min-w-0 flex-1 basis-full sm:basis-56">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[var(--op-faint)]"
            aria-hidden
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Receipt, M-Pesa code or customer"
            aria-label="Search tickets"
            className="h-11 w-full rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-bg)] pl-9 pr-3 text-[13px] text-[var(--op-ink)] outline-none placeholder:text-[var(--op-faint)] focus-visible:border-[var(--op-accent)] focus-visible:ring-2 focus-visible:ring-[#0D3B2E]/20 sm:h-10"
          />
        </div>
        <button
          type="button"
          onClick={() => setFiltersOpen((open) => !open)}
          aria-expanded={filtersOpen}
          aria-controls="sales-ticket-filters"
          className="inline-flex h-11 items-center gap-1.5 rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-surface)] px-3 text-[12px] font-medium text-[var(--op-ink)] transition-colors hover:bg-[var(--op-bg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D3B2E]/30 sm:h-10"
        >
          <SlidersHorizontal className="size-3.5" aria-hidden />
          Filters
          {ticketFilterCount > 0 ? (
            <span className="inline-flex size-4 items-center justify-center rounded-[1px] bg-[var(--op-accent)] text-[10px] font-semibold text-[#F4F2EC]">
              {ticketFilterCount}
            </span>
          ) : null}
        </button>
        {ticketFilterCount > 0 ? (
          <button
            type="button"
            onClick={() => {
              setStatusFilter("all");
              setPaymentFilter("all");
              setChannelFilter("all");
            }}
            className="inline-flex h-11 items-center px-1.5 text-[12px] font-medium text-[var(--op-muted)] underline underline-offset-2 hover:text-[var(--op-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D3B2E]/30 sm:h-10"
          >
            Clear filters
          </button>
        ) : null}
      </div>
      <div
        id="sales-ticket-filters"
        hidden={!filtersOpen}
        className="border-b border-[var(--op-rule-soft)] bg-[var(--op-bg)] px-4 py-3.5 sm:px-5"
      >
        <SalesFeedFilters
          board
          hidePeriod
          datePreset={datePreset}
          onDatePresetChange={onDatePresetChange}
          customFrom={customFrom}
          customTo={customTo}
          onCustomFromChange={setCustomFrom}
          onCustomToChange={setCustomTo}
          statusFilter={statusFilter}
          onStatusFilterChange={setStatusFilter}
          paymentFilter={paymentFilter}
          onPaymentFilterChange={setPaymentFilter}
          channelFilter={channelFilter}
          onChannelFilterChange={setChannelFilter}
          showChannelFilter={canViewWebOrders}
        />
      </div>
      <div className="min-h-0 flex-1">
        {receiptLookup.receiptNo != null ? (
          <ReceiptLookupBanner
            receiptNo={receiptLookup.receiptNo}
            sale={receiptLookup.sale}
            loading={receiptLookup.loading}
            notFound={receiptLookup.notFound}
          />
        ) : null}
        {mpesaCodeLookup.code != null ? (
          <ReceiptLookupBanner
            code={mpesaCodeLookup.code}
            sale={mpesaCodeLookup.sale}
            loading={mpesaCodeLookup.loading}
            notFound={mpesaCodeLookup.notFound}
          />
        ) : null}
        {loading ? (
          <FeedSkeleton />
        ) : transactions.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-6 py-16 text-center">
            <span className="flex size-9 items-center justify-center rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-bg)] text-[var(--op-muted)]">
              <Receipt className="size-4" aria-hidden />
            </span>
            <p className="text-sm font-medium text-[var(--op-ink)]">
              {!dateRange
                ? "Pick a from and to date"
                : feedFiltered
                  ? "No sales match your filters"
                  : "No sales in this period"}
            </p>
            <p className="max-w-[18rem] text-[12.5px] leading-relaxed text-[var(--op-muted)]">
              {!dateRange
                ? "Choose a start and end date under Custom."
                : feedFiltered
                  ? "Clear the search or filters to see every ticket."
                  : "New tickets appear here as the till rings them up."}
            </p>
          </div>
        ) : (
          transactions.map((tx) => (
            <SaleGroup
              key={tx.saleId}
              tx={tx}
              nowMs={nowMs}
              showRelativeTime={isLivePeriod}
              isNew={newSaleIds.has(tx.saleId)}
              open={expandedSaleId === tx.saleId}
              canAdjust={canAdjustPayment && isMutableSale(tx)}
              canVoid={canVoid && canVoidSale(tx)}
              onToggle={() =>
                setOpenSaleId(expandedSaleId === tx.saleId ? "" : tx.saleId)
              }
              onAdjust={() => {
                setAdjustSaleId(tx.saleId);
                setAdjustReceiptLabel(txDisplayNo(tx));
              }}
              onVoid={() => {
                setVoidSaleId(tx.saleId);
                setVoidReceiptLabel(txDisplayNo(tx));
              }}
            />
          ))
        )}
      </div>
    </section>
  );

  const toolBtn =
    "inline-flex h-11 items-center justify-center gap-1.5 rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-surface)] px-3 text-[12.5px] font-medium text-[var(--op-ink)] transition-colors hover:bg-[var(--op-bg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D3B2E]/30 disabled:cursor-not-allowed disabled:opacity-40 sm:h-10";
  const viewLink =
    "inline-flex h-11 items-center whitespace-nowrap text-[12.5px] font-medium text-[var(--op-muted)] underline-offset-4 transition-colors hover:text-[var(--op-ink)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D3B2E]/30 sm:h-auto";
  const blockingError = error != null && !loading && lines.length === 0;

  return (
    <div
      className={cn(
        DASHBOARD_MAX_WIDE,
        "gap-4 pb-10 lg:gap-5",
      )}
    >
      <header className="flex flex-col gap-4 border-b border-[var(--op-rule)] pb-5 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="font-serif text-[2.25rem] font-semibold leading-[0.95] tracking-[-0.02em] text-[var(--op-ink)] sm:text-[2.5rem]">
            Sales
          </h1>
          <SalesScopeLine periodLabel={periodLabel} />
        </div>
        <div className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 sm:w-auto sm:justify-end">
          <nav aria-label="Other sales views" className="flex flex-wrap items-center gap-x-4 gap-y-1">
            {hasPermission(me?.permissions, Permission.SalesIntelligenceRead) ? (
              <Link href={APP_ROUTES.salesBestSellers} className={viewLink}>
                Best sellers
              </Link>
            ) : null}
            {hasPermission(me?.permissions, Permission.SalesIntelligenceRead) ? (
              <Link href={APP_ROUTES.salesByHour} className={viewLink}>
                By the hour
              </Link>
            ) : null}
            <Link href={APP_ROUTES.salesTransactions} className={viewLink}>
              Receipts
            </Link>
          </nav>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className={toolBtn}
              onClick={downloadPdf}
              disabled={loading || !dateRange || pdfLoading}
            >
              <Download className="size-3.5" aria-hidden />
              {pdfLoading ? "Preparing PDF…" : "Export PDF"}
            </button>
            <Link
              href={APP_ROUTES.salesQuick}
              className="inline-flex h-11 items-center justify-center gap-1.5 rounded-[2px] bg-[var(--op-accent)] px-3 text-[12.5px] font-semibold text-[#F4F2EC] transition-colors hover:bg-[var(--op-accent-deep)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D3B2E]/40 sm:h-10"
            >
              <Plus className="size-3.5" aria-hidden />
              Record sale
            </Link>
          </div>
        </div>
      </header>

      <section
        aria-label="Sales filters"
        className="flex flex-col gap-2.5 rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-surface)] px-2.5 py-2"
      >
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <div
            role="group"
            aria-label="Period"
            className="max-w-full"
          >
            <div className="relative w-full sm:hidden">
              <select
                aria-label="Period"
                value={datePreset}
                onChange={(e) =>
                  onDatePresetChange(e.target.value as SalesDatePreset)
                }
                className="h-11 w-full cursor-pointer appearance-none rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-bg)] px-2.5 pr-8 text-[13px] font-medium text-[var(--op-ink)] outline-none focus-visible:ring-2 focus-visible:ring-[#0D3B2E]/30"
              >
                {DATE_FILTER_OPTIONS.map(({ id, label }) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-2.5 top-1/2 size-4 -translate-y-1/2 text-[var(--op-muted)]"
                aria-hidden
              />
            </div>
            <div className="hidden max-w-full flex-wrap items-center gap-0.5 rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-bg)] p-0.5 sm:inline-flex">
              {DATE_FILTER_OPTIONS.map(({ id, label }) => {
                const active = datePreset === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onDatePresetChange(id)}
                    className={cn(
                      "inline-flex h-7 shrink-0 items-center whitespace-nowrap rounded-[1px] px-2.5 text-[12px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D3B2E]/30",
                      active
                        ? "bg-[var(--op-accent)] text-[#F4F2EC]"
                        : "text-[var(--op-muted)] hover:text-[var(--op-ink)]",
                    )}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <label className="flex items-center gap-1.5 text-[12px] font-medium text-[var(--op-muted)]">
              Branch
              <span className="relative">
                <select
                  value={branchId}
                  onChange={(e) => onChangeBranch(e.target.value)}
                  aria-label="Branch"
                  disabled={branchLocked}
                  className="h-11 cursor-pointer appearance-none rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-surface)] py-0 pl-2.5 pr-7 text-[12px] font-medium text-[var(--op-ink)] outline-none focus-visible:ring-2 focus-visible:ring-[#0D3B2E]/30 disabled:cursor-not-allowed disabled:opacity-60 sm:h-8"
                >
                  <option value="">All branches</option>
                  {branches
                    .filter((b) => !branchLocked || b.id === me?.branchId)
                    .map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                </select>
                <ChevronDown
                  className="pointer-events-none absolute right-2 top-1/2 size-3.5 -translate-y-1/2 text-[var(--op-muted)]"
                  aria-hidden
                />
              </span>
            </label>
            {isLivePeriod ? (
              <button
                type="button"
                onClick={() => void load({ silent: true })}
                disabled={loading}
                className="inline-flex h-11 items-center gap-1.5 rounded-[2px] px-1.5 text-[12px] font-medium text-[var(--op-ink)] transition-colors hover:bg-[var(--op-bg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D3B2E]/30 disabled:opacity-50 sm:h-8"
                title="Live sales refresh every 8 seconds. Click to refresh now."
              >
                <span
                  className="size-2 rounded-full bg-[var(--op-accent)] motion-safe:animate-pulse"
                  aria-hidden
                />
                Live · {clockLabel(nowMs)}
                <RefreshCw className="size-3.5 text-[var(--op-muted)]" aria-hidden />
              </button>
            ) : null}
          </div>
        </div>
        {datePreset === "custom" ? (
          <div className="flex flex-col gap-2 border-t border-[var(--op-rule-soft)] pt-2.5 sm:flex-row sm:flex-wrap sm:items-end">
            <label className="grid flex-1 gap-1 text-[11px] font-medium text-[var(--op-muted)] sm:flex-none">
              From
              <input
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className={cn(
                  dashboardInputClass(),
                  "w-full text-[12.5px] sm:w-[10.5rem]",
                )}
              />
            </label>
            <label className="grid flex-1 gap-1 text-[11px] font-medium text-[var(--op-muted)] sm:flex-none">
              To
              <input
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className={cn(
                  dashboardInputClass(),
                  "w-full text-[12.5px] sm:w-[10.5rem]",
                )}
              />
            </label>
          </div>
        ) : null}
      </section>

      {blockingError ? (
        <section
          aria-label="Sales unavailable"
          className="rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-surface)] px-4 py-5 sm:px-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <h2 className="font-serif text-[1.5rem] font-semibold leading-none tracking-[-0.02em] text-[var(--op-ink)]">
                Sales couldn’t be loaded.
              </h2>
              <p className="mt-2 max-w-[56ch] text-[13px] leading-relaxed text-[var(--op-muted)]">
                {error}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void load()}
              className={toolBtn}
            >
              <RefreshCw className="size-3.5" aria-hidden />
              Try again
            </button>
          </div>
        </section>
      ) : (
        <>
          {error ? <DashboardFeedback kind="error" text={error} /> : null}

          <div className="flex min-w-0 flex-col gap-4">
            <SalesLedger
              datePreset={datePreset}
              hourly={hourlyTrend}
              needsDates={!dateRange}
              error={error}
              loading={loading}
              summary={summary}
              trend={revenueTrend}
            />
            {feed}
          </div>
        </>
      )}

      <AdjustSalePaymentDialog
        open={adjustSaleId != null}
        saleId={adjustSaleId}
        receiptLabel={adjustReceiptLabel}
        onOpenChange={(open) => {
          if (!open) {
            setAdjustSaleId(null);
            setAdjustReceiptLabel(undefined);
          }
        }}
        onAdjusted={() => void load({ silent: true })}
      />

      <VoidSaleDialog
        open={voidSaleId != null}
        saleId={voidSaleId}
        receiptLabel={voidReceiptLabel}
        onOpenChange={(open) => {
          if (!open) {
            setVoidSaleId(null);
            setVoidReceiptLabel(undefined);
          }
        }}
        onVoided={() => void load({ silent: true })}
      />

      {/* Downloadable reports and their delivery (moved here from Today), for the range shown. */}
      {!blockingError &&
      hasPermission(me?.permissions, Permission.ReportsExport) ? (
        <ReportsExportPanel range={dateRange} branchId={branchId || undefined} className="mt-0" />
      ) : null}
    </div>
  );
}
