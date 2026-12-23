"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Check,
  Clock3,
  Loader2,
  RefreshCw,
  Smartphone,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { ActiveScopeSubtitle } from "@/components/active-scope-subtitle";
import { DASHBOARD_MAX_WIDE, DashboardAccessDenied } from "@/components/dashboard-page-ui";
import { useDashboard } from "@/components/dashboard-provider";
import { Button } from "@/components/ui/button";
import {
  fetchAirtimeOrders,
  fetchAirtimeStorefrontSummary,
  type AirtimeOrderRecord,
  type AirtimeStorefrontSummaryRecord,
} from "@/lib/api";
import { APP_ROUTES } from "@/lib/config";
import { formatKenyanPhoneDisplay } from "@/lib/kenyan-phone";
import { hasPermission, Permission } from "@/lib/permissions";
import { getRealtimeClient } from "@/lib/realtime";
import { cn } from "@/lib/utils";

type Filter = "all" | "sent" | "waiting" | "failed";

const NAIROBI = "Africa/Nairobi";

const HAIRLINE = "border-[var(--op-rule)]";
const ROSTER = "bg-[var(--op-surface)]";

const SEGMENT =
  "inline-flex h-11 shrink-0 items-center gap-1.5 rounded-[2px] px-2.5 text-[11px] font-semibold tracking-[-0.02em] tabular-nums transition-colors duration-150 sm:h-8";
const SEGMENT_IDLE =
  "text-[var(--op-muted)] hover:bg-[color-mix(in_srgb,var(--op-ink)_4%,var(--op-surface))] hover:text-[var(--op-ink)]";
const SEGMENT_ACTIVE = "bg-[var(--op-accent)] text-[#F4F2EC]";
const AIRTIME_VIEW_LINK =
  "inline-flex h-11 items-center whitespace-nowrap text-[12.5px] font-medium text-[var(--op-muted)] underline-offset-4 transition-colors hover:text-[var(--op-ink)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--op-accent)] sm:h-auto";
const AIRTIME_TOOL_BTN =
  "inline-flex h-11 items-center justify-center gap-1.5 rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-surface)] px-3 text-[12.5px] font-medium text-[var(--op-ink)] transition-colors hover:bg-[var(--op-bg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--op-accent)] disabled:cursor-not-allowed disabled:opacity-50 sm:h-10";

function money(n: number | null | undefined, currency = "KES") {
  const v = typeof n === "number" && Number.isFinite(n) ? n : 0;
  return `${currency} ${v.toLocaleString("en-KE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function AirtimeStat({
  label,
  value,
  hint,
  highlight,
}: {
  label: string;
  value: string;
  hint: string;
  highlight?: boolean;
}) {
  return (
    <div className="min-w-0 bg-[var(--op-surface)] px-4 py-4 sm:px-5">
      <p className="text-[10px] font-semibold uppercase leading-snug tracking-[0.12em] text-[var(--op-muted)]">
        {label}
      </p>
      <p
        className={cn(
          "mt-2 break-words text-[clamp(1.25rem,5.6vw,1.9rem)] font-semibold leading-none tracking-[-0.03em] tabular-nums",
          highlight ? "text-[var(--op-highlight)]" : "text-[var(--op-ink)]",
        )}
      >
        {value}
      </p>
      <p className="mt-1.5 text-[12px] leading-snug text-[var(--op-muted)]">
        {hint}
      </p>
    </div>
  );
}

function nairobiDayKey(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-CA", { timeZone: NAIROBI });
}

function nairobiDayLabel(key: string): string {
  if (!key) return "—";
  const today = nairobiDayKey(new Date().toISOString());
  if (key === today) return "Today";
  const d = new Date(`${key}T12:00:00+03:00`);
  return d.toLocaleDateString("en-KE", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: NAIROBI,
  });
}

function fmtTime(iso: string | null | undefined) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString("en-KE", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: NAIROBI,
  });
}

function isWaiting(status: string) {
  return (
    status === "AWAITING_PAYMENT" ||
    status === "REQUESTED" ||
    status === "SUBMITTED" ||
    status === "PENDING"
  );
}

function matchesFilter(status: string, filter: Filter) {
  if (filter === "all") return true;
  if (filter === "sent") return status === "SUCCESS";
  if (filter === "failed") return status === "FAILED";
  return isWaiting(status);
}

const NETWORK_MARK: Record<string, { label: string; className: string }> = {
  SAFARICOM: { label: "Safaricom", className: "bg-[#00A651]" },
  AIRTEL: { label: "Airtel", className: "bg-[#ED1C24]" },
  TELKOM: { label: "Telkom", className: "bg-[#0054A6]" },
  EQUITEL: { label: "Equitel", className: "bg-[#FDB913]" },
  JTL: { label: "Faiba", className: "bg-[#FF6600]" },
};

function NetworkMark({ network }: { network: string | null }) {
  const key = (network ?? "").trim().toUpperCase();
  const mark = NETWORK_MARK[key];
  if (!mark) {
    return (
      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--op-muted)]">
        <span className="size-1.5 rounded-[2px] bg-[var(--op-muted)]/40" aria-hidden />
        Line
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--op-ink)]">
      <span className={cn("size-1.5 rounded-[2px]", mark.className)} aria-hidden />
      {mark.label}
    </span>
  );
}

function StatusStamp({ status }: { status: string }) {
  if (status === "SUCCESS") {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--op-accent)]">
        <Check className="size-3 stroke-[2.5]" aria-hidden />
        Sent
      </span>
    );
  }
  if (status === "FAILED") {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--op-highlight)]">
        <X className="size-3 stroke-[2.5]" aria-hidden />
        Failed
      </span>
    );
  }
  const awaitingPayment = status === "AWAITING_PAYMENT";
  return (
    <span className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-bg)] px-1.5 py-0.5 text-[10px] font-semibold tracking-[-0.02em] text-[var(--op-muted)]">
      {awaitingPayment ? (
        <Clock3 className="size-3" aria-hidden />
      ) : (
        <Loader2 className="size-3 animate-spin" aria-hidden />
      )}
      {awaitingPayment ? "Unpaid" : "Sending"}
    </span>
  );
}

type DayGroup = {
  key: string;
  sold: number;
  earned: number;
  count: number;
  rows: AirtimeOrderRecord[];
};

/**
 * Storefront airtime statement: every shop top-up, the face value, and the
 * commission kept. Reads like the M-Pesa history a Kenyan shop already lives in.
 */
export function OnlineAirtimePage() {
  const { me, business } = useDashboard();
  const canRead =
    hasPermission(me?.permissions, Permission.AirtimeRead) ||
    hasPermission(me?.permissions, Permission.AirtimeSell);
  const currencyFallback = business?.currency?.trim() || "KES";

  const [summary, setSummary] = useState<AirtimeStorefrontSummaryRecord | null>(null);
  const [orders, setOrders] = useState<AirtimeOrderRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");

  const reload = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    try {
      const [nextSummary, rows] = await Promise.all([
        fetchAirtimeStorefrontSummary().catch(() => null),
        fetchAirtimeOrders(200, "STOREFRONT").catch(() => []),
      ]);
      if (nextSummary) setSummary(nextSummary);
      setOrders(rows);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not load online airtime.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!canRead) return;
    void reload();
  }, [canRead, reload]);

  useEffect(() => {
    if (!canRead) return;
    let stopped = false;
    const client = getRealtimeClient();
    const unregister = client.registerListener("online-airtime", {
      channels: ["pos", "notifications"],
      onAirtimeOrderUpdated: () => {
        if (!stopped) void reload(true);
      },
      onKioskPayBalanceUpdated: () => {
        if (!stopped) void reload(true);
      },
    });
    return () => {
      stopped = true;
      unregister();
    };
  }, [canRead, reload]);

  const currency = summary?.currency || currencyFallback;
  const waitingCount =
    (summary?.awaitingPaymentCount ?? 0) + (summary?.inFlightCount ?? 0);

  const visible = useMemo(
    () => orders.filter((o) => matchesFilter(o.status, filter)),
    [orders, filter],
  );

  const days = useMemo<DayGroup[]>(() => {
    const map = new Map<string, DayGroup>();
    for (const o of visible) {
      const key = nairobiDayKey(o.completedAt || o.requestedAt);
      let group = map.get(key);
      if (!group) {
        group = { key, sold: 0, earned: 0, count: 0, rows: [] };
        map.set(key, group);
      }
      group.rows.push(o);
      group.count += 1;
      if (o.status === "SUCCESS") {
        group.sold += o.amount;
        group.earned += o.commission;
      }
    }
    return [...map.values()];
  }, [visible]);

  if (!canRead) {
    return (
      <DashboardAccessDenied
        title="Online airtime"
        description="You need airtime access to see shop top-ups and commission."
      />
    );
  }

  return (
    <div
      className={cn(
        DASHBOARD_MAX_WIDE,
        "gap-4 pb-[calc(var(--shell-bottom-inset)+5rem)] text-[var(--op-ink)] md:pb-10 lg:gap-5",
      )}
    >
      <header className="flex flex-col gap-4 border-b border-[var(--op-rule)] pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <h1 className="font-serif text-[2.25rem] font-semibold leading-[0.95] tracking-[-0.02em] text-[var(--op-ink)] sm:text-[2.5rem]">
            Online airtime
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] leading-relaxed text-[var(--op-muted)]">
            <ActiveScopeSubtitle className="text-[13px]" />
            <span>
              Shop top-ups · commission kept
              {summary?.commissionPercent
                ? ` · you keep ${summary.commissionPercent}%`
                : ""}
            </span>
          </div>
        </div>

        <div className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 sm:w-auto sm:justify-end">
          <nav
            aria-label="Airtime settings"
            className="flex flex-wrap items-center gap-x-4 gap-y-1"
          >
            <Link href={APP_ROUTES.airtime} className={AIRTIME_VIEW_LINK}>
              Airtime till
            </Link>
            <Link
              href={`${APP_ROUTES.paymentsSettings}#airtime`}
              className={AIRTIME_VIEW_LINK}
            >
              Payment settings
            </Link>
          </nav>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className={AIRTIME_TOOL_BTN}
              onClick={() => void reload(true)}
              disabled={loading || refreshing}
              aria-label="Refresh online airtime"
            >
              {refreshing ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden />
              ) : (
                <RefreshCw className="size-3.5" aria-hidden />
              )}
              Refresh
            </button>
          </div>
        </div>
      </header>

      <section
        aria-label="Online airtime summary"
        className="grid grid-cols-2 gap-px overflow-hidden rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-rule)] lg:grid-cols-4"
      >
        <AirtimeStat
          label="Earned today"
          value={
            loading && !summary ? "—" : money(summary?.todayCommission, currency)
          }
          hint={`${summary?.todaySuccessCount ?? 0} successful top-up${(summary?.todaySuccessCount ?? 0) === 1 ? "" : "s"} today`}
        />
        <AirtimeStat
          label="Sold today"
          value={
            loading && !summary
              ? "—"
              : money(summary?.todaySuccessAmount, currency)
          }
          hint="Face value through the shop"
        />
        <AirtimeStat
          label="Commission to date"
          value={
            loading && !summary
              ? "—"
              : money(summary?.commissionEarned, currency)
          }
          hint={`${summary?.successCount ?? 0} successful top-up${(summary?.successCount ?? 0) === 1 ? "" : "s"}`}
        />
        <AirtimeStat
          label="Waiting"
          value={waitingCount.toLocaleString("en-KE")}
          hint={
            waitingCount > 0
              ? `${summary?.awaitingPaymentCount ?? 0} awaiting payment · ${summary?.inFlightCount ?? 0} sending`
              : "No top-ups waiting"
          }
          highlight={waitingCount > 0}
        />
      </section>

      <div
        className={cn(
          "flex min-h-0 flex-1 flex-col overflow-hidden rounded-[2px] border bg-[var(--op-surface)]",
          HAIRLINE,
          "lg:h-[min(76dvh,48rem)]",
        )}
      >
        <div
          className={cn(
            "flex shrink-0 flex-wrap items-end justify-between gap-x-3 gap-y-3 border-b px-4 py-4 sm:px-5",
            HAIRLINE,
          )}
        >
          <div className="min-w-0">
            <h2 className="font-serif text-[1.35rem] font-semibold leading-none tracking-[-0.02em] text-[var(--op-ink)]">
              Top-up ledger
            </h2>
            <p className="mt-1.5 text-[11px] leading-snug text-[var(--op-muted)]">
              {filter === "all"
                ? `${orders.length.toLocaleString("en-KE")} top-up${orders.length === 1 ? "" : "s"}`
                : `${visible.length.toLocaleString("en-KE")} of ${orders.length.toLocaleString("en-KE")} top-ups`}
              {" · "}grouped by day in Nairobi
            </p>
          </div>

          <div
            role="group"
            aria-label="Filter online airtime"
            className={cn(
              "inline-flex flex-wrap gap-0.5 rounded-[2px] border bg-[var(--op-bg)] p-0.5",
              HAIRLINE,
            )}
          >
            {(
              [
                [
                  "all",
                  "All",
                  (summary?.successCount ?? 0) +
                    waitingCount +
                    (summary?.failedCount ?? 0),
                ],
                ["sent", "Sent", summary?.successCount ?? 0],
                ["waiting", "Waiting", waitingCount],
                ["failed", "Failed", summary?.failedCount ?? 0],
              ] as const
            ).map(([id, label, count]) => {
              const active = filter === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilter(id)}
                  className={cn(
                    SEGMENT,
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--op-accent)]",
                    active
                      ? id === "failed"
                        ? "bg-[var(--op-highlight)] text-[#F4F2EC]"
                        : SEGMENT_ACTIVE
                      : SEGMENT_IDLE,
                  )}
                >
                  {label}
                  <span
                    className={cn(
                      "font-mono text-[10px]",
                      active ? "text-[#F4F2EC]/85" : "opacity-70",
                    )}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className={cn("min-h-0 flex-1 overflow-y-auto", ROSTER)}>
          {loading && orders.length === 0 ? (
            <div className="divide-y divide-[color-mix(in_srgb,var(--op-ink)_8%,transparent)] bg-[var(--op-surface)]">
              {Array.from({ length: 6 }, (_, i) => (
                <div
                  key={i}
                  className="flex items-center justify-between gap-3 px-3 py-3 sm:px-3.5"
                >
                  <div className="space-y-1.5">
                    <div className="h-3 w-40 animate-pulse bg-[color-mix(in_srgb,var(--op-ink)_8%,transparent)]" />
                    <div className="h-2.5 w-24 animate-pulse bg-[color-mix(in_srgb,var(--op-ink)_6%,transparent)]" />
                  </div>
                  <div className="h-4 w-20 animate-pulse bg-[color-mix(in_srgb,var(--op-ink)_8%,transparent)]" />
                </div>
              ))}
            </div>
          ) : orders.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <span className="mx-auto inline-flex size-10 items-center justify-center border bg-[var(--op-accent)] text-[#F4F2EC]">
                <Smartphone className="size-4" aria-hidden />
              </span>
              <p className="mt-3 text-sm font-medium text-[var(--op-ink)]">
                No shop airtime yet
              </p>
              <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-[var(--op-muted)]">
                When a shopper buys airtime on your shop or in the app, the top-up
                and the commission you kept land here.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-4 h-8 rounded-[2px] shadow-none"
                asChild
              >
                <Link href={`${APP_ROUTES.paymentsSettings}#airtime`}>
                  Turn on shop airtime
                </Link>
              </Button>
            </div>
          ) : visible.length === 0 ? (
            <div className="px-4 py-8 text-center">
              <p className="text-sm font-medium text-[var(--op-ink)]">
                Nothing in this filter
              </p>
              <p className="mt-1 text-xs text-[var(--op-muted)]">
                The latest {orders.length} shop top-ups don&apos;t match.
              </p>
            </div>
          ) : (
            <section className="bg-[var(--op-surface)]">
              <div
                className={cn(
                  "sticky top-0 z-10 hidden grid-cols-[4.5rem_6.25rem_minmax(0,1fr)_7.5rem_8.5rem] gap-3 border-b bg-[var(--op-surface)] px-4 py-2.5 text-[10px] font-semibold tracking-[-0.02em] text-[var(--op-muted)] sm:grid sm:px-5",
                  HAIRLINE,
                )}
              >
                <span>Time</span>
                <span>Status</span>
                <span>Recipient</span>
                <span className="text-right">Amount</span>
                <span className="text-right">Commission</span>
              </div>
              {days.map((day) => (
                <div key={day.key || "unknown"}>
                  <div
                    className={cn(
                      "flex items-baseline justify-between gap-3 border-b bg-[var(--op-bg)] px-4 py-2 sm:px-5",
                      HAIRLINE,
                      ROSTER,
                    )}
                  >
                    <p className="text-[11px] font-semibold text-[var(--op-ink)]">
                      {nairobiDayLabel(day.key)}
                      <span className="ml-1.5 font-normal text-[var(--op-muted)]">
                        {day.count} {day.count === 1 ? "top-up" : "top-ups"}
                      </span>
                    </p>
                    {day.earned > 0 ? (
                      <p className="text-[11px] tabular-nums text-[var(--op-muted)]">
                        {money(day.sold, currency)}
                        <span className="ml-2 font-semibold text-[var(--op-accent)]">
                          +{money(day.earned, currency)}
                        </span>
                      </p>
                    ) : null}
                  </div>
                  <ul className="divide-y divide-[color-mix(in_srgb,var(--op-ink)_8%,transparent)]">
                    {day.rows.map((o) => {
                      const phone =
                        formatKenyanPhoneDisplay(o.phoneNumber) || o.phoneNumber;
                      const payer =
                        o.payerPhone &&
                        o.payerPhone.replace(/\D/g, "") !==
                          o.phoneNumber.replace(/\D/g, "")
                          ? formatKenyanPhoneDisplay(o.payerPhone) || o.payerPhone
                          : null;
                      const earned =
                        o.status === "SUCCESS" && o.commission > 0
                          ? `+${money(o.commission, o.currency || currency)}`
                          : o.status === "FAILED"
                            ? "—"
                            : "…";
                      return (
                        <li
                          key={o.id}
                          className={cn(
                            "grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1 px-4 py-3 sm:grid-cols-[4.5rem_6.25rem_minmax(0,1fr)_7.5rem_8.5rem] sm:items-center sm:gap-3 sm:px-5 sm:py-2.5",
                            o.status === "FAILED" &&
                              "bg-[color-mix(in_srgb,var(--op-highlight)_4%,var(--op-surface))]",
                          )}
                        >
                          <span className="hidden font-mono text-[11px] tabular-nums text-[var(--op-muted)] sm:block">
                            {fmtTime(o.completedAt || o.requestedAt)}
                          </span>

                          <div className="col-start-1 row-start-1 flex items-center gap-2 sm:col-start-2">
                            <StatusStamp status={o.status} />
                            <span className="font-mono text-[10px] tabular-nums text-[var(--op-muted)] sm:hidden">
                              {fmtTime(o.completedAt || o.requestedAt)}
                            </span>
                          </div>

                          <div className="col-start-1 row-start-2 min-w-0 sm:col-start-3 sm:row-start-1">
                            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                              <span className="truncate font-medium tabular-nums text-[var(--op-ink)]">
                                {phone}
                              </span>
                              <NetworkMark network={o.network} />
                            </div>
                            {payer || o.receipt ? (
                              <p className="mt-1 truncate text-[10px] tabular-nums text-[var(--op-muted)]">
                                {payer ? `Paid by ${payer}` : null}
                                {payer && o.receipt ? " · " : null}
                                {o.receipt}
                              </p>
                            ) : null}
                            {o.failureReason && o.status === "FAILED" ? (
                              <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-[var(--op-highlight)]">
                                {o.failureReason}
                              </p>
                            ) : null}
                          </div>

                          <div className="col-start-2 row-span-2 row-start-1 flex flex-col items-end sm:contents">
                            <span
                              className="text-[13px] font-semibold tabular-nums tracking-[-0.03em] text-[var(--op-ink)] sm:col-start-4 sm:row-start-1 sm:text-right"
                              style={{ fontFamily: "var(--font-heading)" }}
                            >
                              {money(o.amount, o.currency || currency)}
                            </span>
                            <span
                              className={cn(
                                "inline-flex items-center justify-end gap-1 text-[11px] font-semibold tabular-nums sm:col-start-5 sm:row-start-1 sm:min-w-0 sm:text-xs sm:text-right",
                                o.status === "SUCCESS" && o.commission > 0
                                  ? "text-[var(--op-accent)]"
                                  : "text-[var(--op-muted)]",
                              )}
                            >
                              {earned}
                            </span>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </section>
          )}
        </div>

        {orders.length > 0 &&
        summary &&
        orders.length <
          summary.successCount + waitingCount + summary.failedCount ? (
          <p
            className={cn(
              "shrink-0 border-t bg-[var(--op-surface)] px-3 py-1.5 text-[11px] text-[var(--op-muted)]",
              HAIRLINE,
            )}
          >
            Showing the latest {orders.length} shop top-ups.
          </p>
        ) : null}
      </div>
    </div>
  );
}
