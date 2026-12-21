"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronDown, Clock, RefreshCw } from "lucide-react";

import {
  DASHBOARD_MAX_WIDE,
  DashboardAccessDenied,
  DashboardFeedback,
  dashboardInputClass,
} from "@/components/dashboard-page-ui";
import { useDashboard } from "@/components/dashboard-provider";
import { useSessionBranch, useSessionItemType } from "@/hooks/use-session-scope";
import { cn } from "@/lib/utils";
import {
  DATE_FILTER_OPTIONS,
  type SalesDatePreset,
} from "@/components/sales/sales-feed-filters";
import { formatDateRangeLabel, presetRange } from "@/lib/analytics-date-range";
import {
  fetchSalesByHour,
  type SalesByHourResponse,
  type SalesHourRow,
} from "@/lib/api";
import { APP_ROUTES } from "@/lib/config";
import { hasPermission, Permission } from "@/lib/permissions";
import { formatSalePaymentDisplay } from "@/lib/sale-payment-filter";

const SURFACE =
  "min-w-0 overflow-hidden rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-surface)]";
const VIEW_LINK =
  "inline-flex h-11 items-center whitespace-nowrap text-[12.5px] font-medium text-[var(--op-muted)] underline-offset-4 transition-colors hover:text-[var(--op-ink)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--op-accent)] sm:h-auto";
const TOOL_BTN =
  "inline-flex h-11 items-center justify-center gap-1.5 rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-surface)] px-3 text-[12.5px] font-medium text-[var(--op-ink)] transition-colors hover:bg-[var(--op-bg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--op-accent)] disabled:cursor-not-allowed disabled:opacity-50 sm:h-10";
const PERIOD_CHIP =
  "inline-flex h-11 shrink-0 items-center justify-center rounded-[2px] border px-3 text-[12px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--op-accent)] sm:h-8";

function toNum(n: number | string | null | undefined): number {
  if (n == null) return 0;
  return typeof n === "number" ? n : Number(n);
}

function fmtKes(n: number | string | null | undefined): string {
  return new Intl.NumberFormat("en-KE", {
    style: "currency",
    currency: "KES",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(toNum(n));
}

function hourLabel(hour: number): string {
  const start = String(hour).padStart(2, "0");
  const end = String((hour + 1) % 24).padStart(2, "0");
  return `${start}:00 – ${end}:00`;
}

function hourRange(hour: number): string {
  const start = String(hour).padStart(2, "0");
  const end = String((hour + 1) % 24).padStart(2, "0");
  return `${start}:00–${end}:00`;
}

function formatStamp(
  iso: string,
  timeZone: string,
  withDate: boolean,
): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  if (withDate) {
    return d.toLocaleString("en-KE", {
      timeZone,
      weekday: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
  }
  return d.toLocaleTimeString("en-KE", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export function SalesByHourPage() {
  const { me, branchId, itemTypeId, headerScopeReady } = useDashboard();
  const { branchName } = useSessionBranch();
  const { itemTypeLabel } = useSessionItemType();
  const allowed = hasPermission(me?.permissions, Permission.SalesIntelligenceRead);

  const [datePreset, setDatePreset] = useState<SalesDatePreset>("today");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [data, setData] = useState<SalesByHourResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [openHour, setOpenHour] = useState<number | null>(null);

  const dateRange = useMemo(() => {
    if (datePreset === "custom") {
      if (!customFrom || !customTo) return null;
      return { from: customFrom, to: customTo };
    }
    return presetRange(datePreset);
  }, [datePreset, customFrom, customTo]);

  const periodLabel = useMemo(() => {
    if (!dateRange) return datePreset === "custom" ? "Choose a start and end date." : "";
    return formatDateRangeLabel(dateRange.from, dateRange.to);
  }, [dateRange, datePreset]);

  const spansDays = dateRange != null && dateRange.from !== dateRange.to;

  const load = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!allowed || !headerScopeReady) return;
      const silent = opts?.silent ?? false;
      if (!silent) setLoading(true);
      else setRefreshing(true);
      setError(null);
      if (!dateRange) {
        setData(null);
        setLoading(false);
        setRefreshing(false);
        return;
      }
      try {
        const next = await fetchSalesByHour(
          dateRange.from,
          dateRange.to,
          branchId.trim() || undefined,
          itemTypeId.trim() || undefined,
        );
        setData(next);
        const busiest = next.hours.reduce<SalesHourRow | null>((best, row) => {
          if (row.saleCount <= 0) return best;
          if (!best || row.saleCount > best.saleCount) return row;
          return best;
        }, null);
        setOpenHour(busiest?.hour ?? next.hours[0]?.hour ?? null);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to load hourly sales.");
        if (!silent) setData(null);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [allowed, branchId, dateRange, headerScopeReady, itemTypeId],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const maxCount = useMemo(
    () => Math.max(1, ...(data?.hours.map((row) => row.saleCount) ?? [1])),
    [data],
  );
  const busiestHour = useMemo(() => {
    let best: SalesHourRow | null = null;
    for (const row of data?.hours ?? []) {
      if (row.saleCount <= 0) continue;
      if (!best || row.saleCount > best.saleCount) best = row;
    }
    return best;
  }, [data]);
  const activeHourCount = useMemo(
    () => data?.hours.filter((row) => row.saleCount > 0).length ?? 0,
    [data],
  );
  const averageTicket =
    data != null && data.saleCount > 0
      ? toNum(data.revenue) / data.saleCount
      : null;
  const blockingError = error != null && !loading && data == null;
  const scopeLabel = [
    branchName || (branchId.trim() ? "Selected branch" : "All branches"),
    itemTypeLabel,
    periodLabel,
  ]
    .filter(Boolean)
    .join(" · ");

  if (!allowed) {
    return (
      <DashboardAccessDenied
        title="Sales by the hour"
        description="You do not have permission to view this report."
        backHref={APP_ROUTES.sales}
        backLabel="Sales"
      />
    );
  }

  const timeZone = data?.timezone || "Africa/Nairobi";
  const saleCountLabel =
    data == null ? "—" : data.saleCount.toLocaleString("en-KE");
  const takenLabel = data == null ? "—" : fmtKes(data.revenue);

  return (
    <div className={cn(DASHBOARD_MAX_WIDE, "gap-4 pb-10 lg:gap-5")}>
      <header className="flex flex-col gap-4 border-b border-[var(--op-rule)] pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <h1 className="font-serif text-[2.25rem] font-semibold leading-[0.95] tracking-[-0.02em] text-[var(--op-ink)] sm:text-[2.5rem]">
            By the hour
          </h1>
          <p className="mt-2 text-[13px] leading-relaxed text-[var(--op-muted)]">
            {scopeLabel}
          </p>
        </div>

        <div className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 sm:w-auto sm:justify-end">
          <nav
            aria-label="Other sales views"
            className="flex flex-wrap items-center gap-x-4 gap-y-1"
          >
            <Link href={APP_ROUTES.sales} className={VIEW_LINK}>
              Sales
            </Link>
            <Link href={APP_ROUTES.salesBestSellers} className={VIEW_LINK}>
              Best sellers
            </Link>
            <Link href={APP_ROUTES.salesTransactions} className={VIEW_LINK}>
              Receipts
            </Link>
          </nav>
          <button
            type="button"
            className={TOOL_BTN}
            onClick={() => void load({ silent: true })}
            disabled={loading || refreshing}
          >
            <RefreshCw
              className={cn("size-3.5", refreshing && "animate-spin")}
              aria-hidden
            />
            Refresh
          </button>
        </div>
      </header>

      <section
        aria-label="Period"
        className={cn(SURFACE, "px-3 py-3 sm:px-4")}
      >
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2">
          <span className="shrink-0 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--op-muted)]">
            When
          </span>
          <div
            role="group"
            aria-label="Period"
            className="flex flex-wrap items-center gap-1.5"
          >
            {DATE_FILTER_OPTIONS.map(({ id, label }) => {
              const active = datePreset === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setDatePreset(id)}
                  className={cn(
                    PERIOD_CHIP,
                    active
                      ? "border-[var(--op-accent)] bg-[var(--op-accent)] text-[#F4F2EC]"
                      : "border-[var(--op-rule)] bg-[var(--op-surface)] text-[var(--op-muted)] hover:text-[var(--op-ink)]",
                  )}
                >
                  {label}
                </button>
              );
            })}
          </div>
          {datePreset === "custom" ? (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
              <label className="flex items-center gap-1.5 text-[11px] text-[var(--op-muted)]">
                From
                <input
                  type="date"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  className={cn(
                    dashboardInputClass(),
                    "h-11 py-1 text-[12px] sm:h-9",
                  )}
                  aria-label="From"
                />
              </label>
              <label className="flex items-center gap-1.5 text-[11px] text-[var(--op-muted)]">
                To
                <input
                  type="date"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  className={cn(
                    dashboardInputClass(),
                    "h-11 py-1 text-[12px] sm:h-9",
                  )}
                  aria-label="To"
                />
              </label>
            </div>
          ) : null}
        </div>
      </section>

      {blockingError ? (
        <section
          aria-label="Sales by hour unavailable"
          className="rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-surface)] px-4 py-5 sm:px-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <h2 className="font-serif text-[1.5rem] font-semibold leading-none tracking-[-0.02em] text-[var(--op-ink)]">
                Sales by the hour couldn’t be loaded.
              </h2>
              <p className="mt-2 max-w-[56ch] text-[13px] leading-relaxed text-[var(--op-muted)]">
                {error}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void load()}
              className={TOOL_BTN}
            >
              <RefreshCw className="size-3.5" aria-hidden />
              Try again
            </button>
          </div>
        </section>
      ) : (
        <>
          {error ? <DashboardFeedback kind="error" text={error} /> : null}

          <section aria-label="Period summary" className={SURFACE}>
            <div className="grid grid-cols-2 gap-px bg-[var(--op-rule)] lg:grid-cols-4">
              <HourStat
                label="Completed sales"
                value={saleCountLabel}
                hint={
                  data != null
                    ? `${activeHourCount} active hour${activeHourCount === 1 ? "" : "s"}`
                    : loading
                      ? "Loading the day…"
                      : undefined
                }
              />
              <HourStat
                label="Taken"
                value={takenLabel}
                hint={
                  data != null
                    ? "All completed sales"
                    : loading
                      ? "Loading the day…"
                      : undefined
                }
              />
              <HourStat
                label="Busiest hour"
                value={busiestHour ? hourRange(busiestHour.hour) : "—"}
                hint={
                  busiestHour
                    ? `${busiestHour.saleCount.toLocaleString("en-KE")} sale${busiestHour.saleCount === 1 ? "" : "s"} · ${fmtKes(busiestHour.revenue)}`
                    : data != null
                      ? "No completed sales"
                      : loading
                        ? "Loading the day…"
                        : undefined
                }
              />
              <HourStat
                label="Average ticket"
                value={averageTicket != null ? fmtKes(averageTicket) : "—"}
                hint={
                  averageTicket != null
                    ? "Taken ÷ completed sales"
                    : data != null
                      ? "No completed sales"
                      : undefined
                }
              />
            </div>
          </section>

          <section aria-label="Sales by hour" className={SURFACE}>
            <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2 border-b border-[var(--op-rule)] px-4 py-4 sm:px-5">
              <div>
                <h2 className="font-serif text-[1.7rem] font-semibold leading-none tracking-[-0.02em] text-[var(--op-ink)]">
                  Hour by hour
                </h2>
                <p className="mt-2 text-[12px] text-[var(--op-muted)]">
                  Tap an hour to see its receipts.
                </p>
              </div>
            </div>

            {loading && !data ? (
              <HourSkeleton />
            ) : !dateRange ? (
              <div className="flex flex-col items-center gap-2 px-4 py-16 text-center sm:px-5">
                <span className="flex size-9 items-center justify-center rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-bg)] text-[var(--op-muted)]">
                  <Clock className="size-4" aria-hidden />
                </span>
                <p className="text-sm font-medium text-[var(--op-ink)]">
                  Pick a start and end date
                </p>
                <p className="max-w-[22rem] text-[12.5px] leading-relaxed text-[var(--op-muted)]">
                  Choose a from and to date under Custom.
                </p>
              </div>
            ) : !data || data.hours.length === 0 ? (
              <div className="flex flex-col items-center gap-2 px-4 py-16 text-center sm:px-5">
                <span className="flex size-9 items-center justify-center rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-bg)] text-[var(--op-muted)]">
                  <Clock className="size-4" aria-hidden />
                </span>
                <p className="text-sm font-medium text-[var(--op-ink)]">
                  No completed sales in this period
                </p>
                <p className="max-w-[22rem] text-[12.5px] leading-relaxed text-[var(--op-muted)]">
                  Hours with sales will appear here.
                </p>
              </div>
            ) : (
              <ol>
                {data.hours.map((row) => {
                  const open = openHour === row.hour;
                  const isBusiest = busiestHour?.hour === row.hour;
                  const width = Math.max(
                    row.saleCount > 0 ? 4 : 0,
                    (row.saleCount / maxCount) * 100,
                  );
                  return (
                    <li
                      key={row.hour}
                      className="border-b border-[var(--op-rule-soft)] last:border-b-0"
                    >
                      <button
                        type="button"
                        aria-expanded={open}
                        aria-controls={`hour-${row.hour}-sales`}
                        onClick={() => setOpenHour(open ? null : row.hour)}
                        className={cn(
                          "grid w-full grid-cols-[7.5rem_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-[rgba(29,75,59,0.035)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--op-accent)] sm:px-5",
                          open && "bg-[rgba(29,75,59,0.025)]",
                        )}
                      >
                        <span className="min-w-0">
                          <span className="flex items-center gap-1.5 whitespace-nowrap font-mono text-[12px] font-medium tabular-nums text-[var(--op-ink)]">
                            {hourLabel(row.hour)}
                            <ChevronDown
                              className={cn(
                                "size-3.5 shrink-0 text-[var(--op-muted)] transition-transform",
                                open && "rotate-180",
                              )}
                              aria-hidden
                            />
                          </span>
                          {isBusiest ? (
                            <span className="mt-0.5 block text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--op-highlight)]">
                              Busiest
                            </span>
                          ) : null}
                        </span>
                        <span className="flex min-w-0 items-center">
                          <span
                            className="h-2 rounded-[1px]"
                            style={{
                              width: `${width}%`,
                              backgroundColor: isBusiest
                                ? "var(--op-highlight)"
                                : "var(--op-accent)",
                              opacity: row.saleCount > 0 ? 1 : 0.15,
                            }}
                            aria-hidden
                          />
                        </span>
                        <span className="text-right">
                          <span className="block text-[13px] font-semibold tabular-nums text-[var(--op-ink)]">
                            {row.saleCount.toLocaleString("en-KE")}
                            <span className="ml-1 text-[10px] font-normal text-[var(--op-muted)]">
                              {row.saleCount === 1 ? "sale" : "sales"}
                            </span>
                          </span>
                          <span className="block text-[11px] tabular-nums text-[var(--op-muted)]">
                            {fmtKes(row.revenue)}
                          </span>
                        </span>
                      </button>

                      {open ? (
                        <div
                          id={`hour-${row.hour}-sales`}
                          className="border-t border-[var(--op-rule-soft)] bg-[var(--op-bg)] px-4 py-2 sm:px-5"
                        >
                          {row.sales.length === 0 ? (
                            <p className="py-2 text-[12px] text-[var(--op-muted)]">
                              Nothing sold in this hour.
                            </p>
                          ) : (
                            <ul>
                              {row.sales.map((sale) => (
                                <li
                                  key={sale.saleId}
                                  className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 border-b border-[var(--op-rule-soft)] py-2 last:border-b-0"
                                >
                                  <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 text-[12px]">
                                    <time
                                      dateTime={sale.soldAt}
                                      className="shrink-0 font-mono text-[11.5px] tabular-nums text-[var(--op-ink)]"
                                    >
                                      {formatStamp(
                                        sale.soldAt,
                                        timeZone,
                                        spansDays,
                                      )}
                                    </time>
                                    <span className="min-w-0 text-[var(--op-muted)]">
                                      <span className="font-medium text-[var(--op-ink)]">
                                        {sale.receiptNo != null
                                          ? `#${sale.receiptNo}`
                                          : "Receipt"}
                                      </span>
                                      {sale.cashierName?.trim() ? (
                                        <span>
                                          {" "}
                                          · {sale.cashierName.trim()}
                                        </span>
                                      ) : null}
                                      <span>
                                        {" "}
                                        ·{" "}
                                        {formatSalePaymentDisplay(
                                          sale.paymentMethod,
                                        )}
                                      </span>
                                    </span>
                                  </div>
                                  <span className="font-mono text-[12px] font-medium tabular-nums text-[var(--op-ink)]">
                                    {fmtKes(sale.total)}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          )}
                          {row.omitted > 0 ? (
                            <p className="py-1.5 text-[11px] text-[var(--op-muted)]">
                              {row.omitted.toLocaleString("en-KE")} more{" "}
                              {row.omitted === 1 ? "sale" : "sales"} in this
                              hour.
                            </p>
                          ) : null}
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        </>
      )}

      {data && data.hours.length > 0 ? (
        <p className="px-1 text-[11.5px] leading-relaxed text-[var(--op-muted)]">
          Times use {timeZone.replace(/_/g, " ")}. Only completed sales are
          counted.
        </p>
      ) : null}
    </div>
  );
}

function HourStat({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="min-w-0 bg-[var(--op-surface)] px-4 py-4 sm:px-5">
      <p className="text-[10px] font-semibold uppercase leading-snug tracking-[0.12em] text-[var(--op-muted)]">
        {label}
      </p>
      <p className="mt-2 break-words text-[clamp(1.25rem,5.6vw,1.9rem)] font-semibold leading-none tracking-[-0.03em] tabular-nums text-[var(--op-ink)]">
        {value}
      </p>
      {hint ? (
        <p className="mt-1.5 text-[12px] leading-snug text-[var(--op-muted)]">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

function HourSkeleton() {
  return (
    <div aria-hidden>
      {Array.from({ length: 6 }).map((_, index) => (
        <div
          key={index}
          className="grid grid-cols-[7.5rem_minmax(0,1fr)_auto] items-center gap-3 border-b border-[var(--op-rule-soft)] px-4 py-4 last:border-b-0 sm:px-5"
        >
          <span className="h-3 w-24 max-w-full animate-pulse rounded-[1px] bg-[var(--op-rule-soft)]" />
          <span className="h-2 w-full animate-pulse rounded-[1px] bg-[var(--op-rule-soft)]" />
          <span className="h-7 w-16 animate-pulse rounded-[1px] bg-[var(--op-rule-soft)]" />
        </div>
      ))}
    </div>
  );
}
