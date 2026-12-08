"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { History, Loader2, RefreshCw, Search } from "lucide-react";

import {
  DashboardAccessDenied,
  DashboardLoading,
} from "@/components/dashboard-page-ui";
import { useDashboard } from "@/components/dashboard-provider";
import { useSessionBranch } from "@/hooks/use-session-scope";
import {
  fetchPathAPurchaseOrders,
  fetchPathBSupplies,
  fetchSupplierById,
  fetchSuppliers,
  type PathAPurchaseOrderListRowRecord,
  type PathBSupplyListRowRecord,
  type SupplierRecord,
} from "@/lib/api";
import { APP_ROUTES } from "@/lib/config";
import { displaySupplierName } from "@/lib/supplier-display";
import { cn, formatMoney } from "@/lib/utils";
import { toOrderStatNum } from "@/app/(dashboard)/order/_hooks/use-order-pipeline-stats";
import { poReceivePhase } from "@/app/(dashboard)/order/_lib/order-lifetime-stats";
import {
  PO_PHASE_COPY,
  formatPoQty,
} from "@/app/(dashboard)/order/_lib/purchase-order-status";
import { ReorderPastSupplyDialog } from "@/app/(dashboard)/suppliers/_components/ReorderPastSupplyDialog";
import {
  supplyN,
  supplyPaymentStatusBadge,
} from "@/app/(dashboard)/supplies/_components/supplies-shared";
import {
  BUYING_HISTORY_PERIODS,
  formatHistoryRange,
  historyDayMark,
  historyWindow,
  isBuyingHistoryPeriod,
  isIsoInWindow,
  orderHistoryDate,
  supplyHistoryDate,
  type BuyingHistoryPeriod,
} from "@/app/(dashboard)/order/_lib/buying-history";

const ORDER_STATUSES = ["draft", "sent", "received", "cancelled"];

function matchesQuery(parts: string[], query: string): boolean {
  if (!query) return true;
  const needle = query.trim().toLowerCase();
  return parts.some((part) => part.toLowerCase().includes(needle));
}

function inBranch(
  rowBranch: string | null | undefined,
  branchId: string,
): boolean {
  if (!branchId) return true;
  if (!rowBranch) return true;
  return rowBranch === branchId;
}

export function BuyingHistoryClient() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const {
    me,
    business,
    loading,
    canPathARead,
    canPathAWrite,
    canPathBRead,
    canViewApAging,
    canRecordSupplierPayment,
  } = useDashboard();
  const { branchId } = useSessionBranch();
  const currency = business?.currency?.trim().toUpperCase() || "KES";
  const canSeeSupplies = canPathBRead || canViewApAging;

  const periodParam = searchParams.get("period");
  const period: BuyingHistoryPeriod = isBuyingHistoryPeriod(periodParam)
    ? periodParam
    : "today";

  const [query, setQuery] = useState("");
  const [orders, setOrders] = useState<PathAPurchaseOrderListRowRecord[]>([]);
  const [supplies, setSupplies] = useState<PathBSupplyListRowRecord[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierRecord[]>([]);
  const [extraSuppliers, setExtraSuppliers] = useState<
    Record<string, SupplierRecord>
  >({});
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [suppliesLoading, setSuppliesLoading] = useState(true);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [suppliesError, setSuppliesError] = useState<string | null>(null);

  const setPeriod = useCallback(
    (next: BuyingHistoryPeriod) => {
      const params = new URLSearchParams(searchParams.toString());
      if (next === "today") params.delete("period");
      else params.set("period", next);
      const qs = params.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  const loadOrders = useCallback(async () => {
    if (!canPathARead) {
      setOrders([]);
      setOrdersLoading(false);
      return;
    }
    setOrdersLoading(true);
    setOrdersError(null);
    try {
      const [orderRows, supplierRows] = await Promise.all([
        fetchPathAPurchaseOrders({ statuses: ORDER_STATUSES, toast: false }),
        fetchSuppliers().catch(() => [] as SupplierRecord[]),
      ]);
      setOrders(orderRows);
      setSuppliers(supplierRows);
    } catch (error) {
      setOrdersError(
        error instanceof Error ? error.message : "Could not load orders.",
      );
      setOrders([]);
    } finally {
      setOrdersLoading(false);
    }
  }, [canPathARead]);

  const loadSupplies = useCallback(async () => {
    if (!canSeeSupplies) {
      setSupplies([]);
      setSuppliesLoading(false);
      return;
    }
    setSuppliesLoading(true);
    setSuppliesError(null);
    try {
      setSupplies(
        await fetchPathBSupplies({
          branchId: branchId.trim() || undefined,
          toast: false,
        }),
      );
    } catch (error) {
      setSuppliesError(
        error instanceof Error ? error.message : "Could not load supplies.",
      );
      setSupplies([]);
    } finally {
      setSuppliesLoading(false);
    }
  }, [branchId, canSeeSupplies]);

  useEffect(() => {
    if (loading || !me) return;
    void loadOrders();
  }, [loading, me, loadOrders]);

  useEffect(() => {
    if (loading || !me) return;
    void loadSupplies();
  }, [loading, me, loadSupplies]);

  const triedSupplierIds = useRef<Set<string>>(new Set());
  useEffect(() => {
    const known = new Set(suppliers.map((supplier) => supplier.id));
    const missing = Array.from(
      new Set(
        orders
          .map((row) => row.supplierId)
          .filter(
            (id) => id && !known.has(id) && !triedSupplierIds.current.has(id),
          ),
      ),
    );
    if (missing.length === 0) return;
    for (const id of missing) triedSupplierIds.current.add(id);
    void Promise.all(
      missing.map((id) =>
        fetchSupplierById(id, { includeDeleted: true }).catch(() => null),
      ),
    ).then((found) => {
      const hits = found.filter(
        (supplier): supplier is SupplierRecord => supplier != null,
      );
      if (hits.length === 0) return;
      setExtraSuppliers((prev) => {
        const next = { ...prev };
        for (const supplier of hits) next[supplier.id] = supplier;
        return next;
      });
    });
  }, [orders, suppliers]);

  const supplierById = useMemo(() => {
    const map: Record<string, SupplierRecord> = { ...extraSuppliers };
    for (const supplier of suppliers) map[supplier.id] = supplier;
    return map;
  }, [suppliers, extraSuppliers]);

  const supplierLabel = useCallback(
    (id: string) => {
      const supplier = supplierById[id];
      return supplier
        ? displaySupplierName({ name: supplier.name, code: supplier.code })
        : "Supplier";
    },
    [supplierById],
  );

  const window = useMemo(() => historyWindow(period), [period]);
  const rangeLabel = formatHistoryRange(window);

  const visibleOrders = useMemo(() => {
    return orders
      .filter((row) => {
        if (!inBranch(row.branchId, branchId)) return false;
        const day = orderHistoryDate(row.createdAt);
        if (!isIsoInWindow(day, window)) return false;
        return matchesQuery(
          [row.poNumber, supplierLabel(row.supplierId)],
          query,
        );
      })
      .sort((a, b) => {
        const ad = orderHistoryDate(a.createdAt) ?? "";
        const bd = orderHistoryDate(b.createdAt) ?? "";
        if (ad !== bd) return bd.localeCompare(ad);
        return b.poNumber.localeCompare(a.poNumber);
      });
  }, [orders, branchId, window, query, supplierLabel]);

  const visibleSupplies = useMemo(() => {
    return supplies
      .filter((row) => {
        const day = supplyHistoryDate(row);
        if (!isIsoInWindow(day, window)) return false;
        return matchesQuery(
          [row.invoiceNumber, row.supplierName ?? ""],
          query,
        );
      })
      .sort((a, b) => {
        const ad = supplyHistoryDate(a) ?? "";
        const bd = supplyHistoryDate(b) ?? "";
        if (ad !== bd) return bd.localeCompare(ad);
        return b.createdAt.localeCompare(a.createdAt);
      });
  }, [supplies, window, query]);

  const supplyTotal = useMemo(
    () => visibleSupplies.reduce((sum, row) => sum + supplyN(row.grandTotal), 0),
    [visibleSupplies],
  );

  if (loading) {
    return <DashboardLoading label="Loading session…" />;
  }

  if (!me) {
    return (
      <DashboardAccessDenied
        title="Session required"
        description="Sign in to see order and supply history."
        backHref={APP_ROUTES.staffLogin}
        backLabel="Login"
      />
    );
  }

  if (!canPathARead && !canSeeSupplies) {
    return (
      <DashboardAccessDenied
        title="History"
        description="You need permission to view purchase orders or supplies."
        backHref={APP_ROUTES.business}
        backLabel="Back"
      />
    );
  }

  const firstUrgentOrderId =
    visibleOrders.find((row) =>
      orderRowActions(row, canPathAWrite).some((action) => action.urgent),
    )?.id ?? null;
  const firstPayableId = canRecordSupplierPayment
    ? (visibleSupplies.find((row) => supplyN(row.balanceOpen) > 0.009)
        ?.supplierInvoiceId ?? null)
    : null;

  const bothEmpty =
    !ordersLoading &&
    !suppliesLoading &&
    !ordersError &&
    !suppliesError &&
    visibleOrders.length === 0 &&
    visibleSupplies.length === 0 &&
    !query.trim();

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 px-3 pb-8 pt-2 selection:bg-[color-mix(in_srgb,var(--op-accent,#1D4B3B)_22%,white)] selection:text-[var(--op-ink,#121A16)] sm:px-1 lg:overflow-hidden lg:pb-2">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1
            className="text-[1.7rem] font-normal tracking-[-0.03em] text-[var(--op-ink,#121A16)] sm:text-[2rem]"
            style={{
              fontFamily:
                'var(--font-cormorant), Georgia, "Times New Roman", serif',
            }}
          >
            History
          </h1>
          <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-[color-mix(in_srgb,var(--order-ink,#121A16)_62%,transparent)]">
            Purchase orders you placed, and supplies that arrived, for{" "}
            <span className="text-[var(--op-ink,#121A16)]">{rangeLabel}</span>.
          </p>
        </div>
        <Link
          href={APP_ROUTES.order}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-[2px] border border-[var(--op-rule,rgba(18,26,22,0.14))] bg-[var(--op-surface,#FCFAF5)] px-3.5 text-[13px] font-semibold text-[var(--order-ink,#15231f)]"
        >
          Purchase orders
        </Link>
      </header>

      <div className="border border-[var(--op-rule,rgba(18,26,22,0.10))] bg-[var(--op-surface,#FCFAF5)]">
        <div
          role="tablist"
          aria-label="Period"
          className="flex gap-0 overflow-x-auto border-b border-[var(--op-rule,rgba(18,26,22,0.10))] [scrollbar-width:thin]"
        >
          {BUYING_HISTORY_PERIODS.map((option) => {
            const active = period === option.id;
            return (
              <button
                key={option.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setPeriod(option.id)}
                className={cn(
                  "relative min-h-11 shrink-0 px-3.5 text-[13px] font-semibold transition-colors duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]",
                  "focus-visible:z-10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--op-accent,#1D4B3B)]",
                  active
                    ? "text-[var(--op-accent,#1D4B3B)]"
                    : "text-[color-mix(in_srgb,var(--order-ink,#121A16)_62%,transparent)] hover:text-[var(--op-ink,#121A16)]",
                )}
              >
                {option.label}
                <span
                  aria-hidden
                  className={cn(
                    "absolute inset-x-3 bottom-0 h-0.5 bg-[var(--op-accent,#1D4B3B)] transition-opacity duration-200",
                    active ? "opacity-100" : "opacity-0",
                  )}
                />
              </button>
            );
          })}
        </div>
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-[color-mix(in_srgb,var(--order-ink,#15231f)_40%,transparent)]"
            aria-hidden
          />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Order, invoice, or supplier"
            aria-label="Search this period"
            className="h-11 w-full bg-transparent pl-9 pr-3 text-[13px] text-[var(--op-ink,#121A16)] caret-[var(--op-accent,#1D4B3B)] outline-none placeholder:text-[color-mix(in_srgb,var(--order-ink,#15231f)_42%,transparent)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--op-accent,#1D4B3B)]"
          />
        </div>
      </div>

      {bothEmpty ? (
        <EmptyPeriod
          period={period}
          onWiden={() => setPeriod(period === "month" ? "month" : nextWider(period))}
        />
      ) : null}

      <div
        className={cn(
          "grid min-h-0 flex-1 gap-3",
          canPathARead && canSeeSupplies ? "lg:grid-cols-2" : "grid-cols-1",
        )}
      >
        {canPathARead ? (
          <HistoryColumn
            title="Orders"
            countLabel={
              ordersLoading
                ? "Loading…"
                : `${visibleOrders.length} ${visibleOrders.length === 1 ? "order" : "orders"}`
            }
            empty={
              query.trim()
                ? `No orders match “${query.trim()}”.`
                : "No purchase orders in this period."
            }
            loading={ordersLoading}
            error={ordersError}
            onRetry={() => void loadOrders()}
            isEmpty={!ordersLoading && !ordersError && visibleOrders.length === 0}
          >
            <DayBook
              rows={visibleOrders}
              dayOf={(row) => orderHistoryDate(row.createdAt)}
              render={(row) => (
                <OrderHistoryRow
                  key={row.id}
                  row={row}
                  supplier={supplierLabel(row.supplierId)}
                  canWrite={canPathAWrite}
                  emphasize={row.id === firstUrgentOrderId}
                />
              )}
            />
          </HistoryColumn>
        ) : null}

        {canSeeSupplies ? (
          <HistoryColumn
            title="Supplies"
            countLabel={
              suppliesLoading
                ? "Loading…"
                : visibleSupplies.length === 0
                  ? "0 supplies"
                  : `${formatMoney(supplyTotal, currency)} · ${visibleSupplies.length} ${
                      visibleSupplies.length === 1 ? "supply" : "supplies"
                    }`
            }
            empty={
              query.trim()
                ? `No supplies match “${query.trim()}”.`
                : "No supplies in this period."
            }
            loading={suppliesLoading}
            error={suppliesError}
            onRetry={() => void loadSupplies()}
            isEmpty={
              !suppliesLoading && !suppliesError && visibleSupplies.length === 0
            }
          >
            <DayBook
              rows={visibleSupplies}
              dayOf={(row) => supplyHistoryDate(row)}
              render={(row) => (
                <SupplyHistoryRow
                  key={row.supplierInvoiceId}
                  row={row}
                  currency={currency}
                  canPay={canRecordSupplierPayment}
                  canReorder={canPathAWrite}
                  emphasize={row.supplierInvoiceId === firstPayableId}
                />
              )}
            />
          </HistoryColumn>
        ) : null}
      </div>
    </div>
  );
}

function nextWider(period: BuyingHistoryPeriod): BuyingHistoryPeriod {
  if (period === "today" || period === "yesterday" || period === "last3") {
    return "week";
  }
  if (period === "week" || period === "last7") return "month";
  return "month";
}

function EmptyPeriod({
  period,
  onWiden,
}: {
  period: BuyingHistoryPeriod;
  onWiden: () => void;
}) {
  if (period === "month") return null;
  const label =
    period === "week" || period === "last7" ? "Show this month" : "Show this week";
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border border-[var(--op-rule,rgba(18,26,22,0.10))] bg-[var(--op-surface,#FCFAF5)] px-3 py-2.5">
      <p className="text-[13px] text-[color-mix(in_srgb,var(--order-ink,#121A16)_70%,transparent)]">
        Nothing in this period.
      </p>
      <button
        type="button"
        onClick={onWiden}
        className="inline-flex min-h-9 items-center text-[13px] font-semibold text-[var(--op-accent,#1D4B3B)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--op-accent,#1D4B3B)]"
      >
        {label}
      </button>
    </div>
  );
}

function HistoryColumn({
  title,
  countLabel,
  empty,
  loading,
  error,
  onRetry,
  isEmpty,
  children,
}: {
  title: string;
  countLabel: string;
  empty: string;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  isEmpty: boolean;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className="flex min-h-0 flex-col border border-[var(--op-rule,rgba(18,26,22,0.10))] bg-[var(--op-surface,#FCFAF5)]"
    >
      <div className="flex items-baseline justify-between gap-3 border-b border-[var(--op-rule,rgba(18,26,22,0.10))] px-3 py-2.5">
        <h2 className="text-[15px] font-semibold tracking-[-0.02em] text-[var(--op-ink,#121A16)]">
          {title}
        </h2>
        <p className="truncate text-right text-[12px] tabular-nums text-[color-mix(in_srgb,var(--order-ink,#121A16)_58%,transparent)]">
          {countLabel}
        </p>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-color:color-mix(in_srgb,var(--op-ink,#121A16)_28%,transparent)_transparent] [scrollbar-width:thin]">
        {loading ? (
          <p className="flex items-center justify-center gap-2 py-14 text-[13px] text-[color-mix(in_srgb,var(--order-ink,#15231f)_55%,transparent)]">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            Loading {title.toLowerCase()}…
          </p>
        ) : error ? (
          <div className="px-4 py-14 text-center">
            <p className="text-[13px] font-semibold text-[var(--op-ink,#121A16)]">
              Could not load {title.toLowerCase()}.
            </p>
            <p className="mx-auto mt-1 max-w-sm text-[12px] leading-relaxed text-[color-mix(in_srgb,var(--order-ink,#15231f)_58%,transparent)]">
              {error}
            </p>
            <button
              type="button"
              onClick={onRetry}
              className="mt-3 inline-flex min-h-9 items-center gap-1.5 text-[13px] font-semibold text-[var(--op-accent,#1D4B3B)]"
            >
              <RefreshCw className="size-3.5" aria-hidden />
              Try again
            </button>
          </div>
        ) : isEmpty ? (
          <div className="px-6 py-14 text-center">
            <History
              className="mx-auto size-5 text-[color-mix(in_srgb,var(--order-ink,#15231f)_35%,transparent)]"
              aria-hidden
            />
            <p className="mt-2 text-[13px] text-[color-mix(in_srgb,var(--order-ink,#121A16)_70%,transparent)]">
              {empty}
            </p>
          </div>
        ) : (
          children
        )}
      </div>
    </section>
  );
}

type RowAction = {
  label: string;
  href: string;
  urgent: boolean;
  title?: string;
};

function orderHref(id: string): string {
  return `${APP_ROUTES.order}?po=${encodeURIComponent(id)}`;
}

function billSearchHref(invoiceNumber: string, payId?: string): string {
  const params = new URLSearchParams({ filter: "all", q: invoiceNumber });
  if (payId) params.set("pay", payId);
  return `${APP_ROUTES.purchasingAddSupplies}?${params.toString()}`;
}

/** Copy the lines into a new order. The original is left as it is. */
function repeatOrderAction(row: PathAPurchaseOrderListRowRecord): RowAction {
  return {
    label: "Repeat this order",
    href: `${APP_ROUTES.orderNew}?reorder=${encodeURIComponent(row.id)}`,
    urgent: false,
    title: "Copy these lines into a new order. This one stays as it is.",
  };
}

function orderRowActions(
  row: PathAPurchaseOrderListRowRecord,
  canWrite: boolean,
): RowAction[] {
  const phase = poReceivePhase(row);
  const open: RowAction = {
    label: "Open",
    href: orderHref(row.id),
    urgent: false,
  };
  const repeat = canWrite ? [repeatOrderAction(row)] : [];
  if (phase === "draft") {
    return canWrite
      ? [
          {
            label: "Continue",
            href: `${APP_ROUTES.orderNew}?edit=${encodeURIComponent(row.id)}`,
            urgent: true,
          },
          ...repeat,
        ]
      : [open];
  }
  if (phase === "in_flight" || phase === "partial") {
    return [
      {
        label: "Receive",
        href: `${APP_ROUTES.orderReceive}?po=${encodeURIComponent(row.id)}`,
        urgent: true,
      },
      ...repeat,
    ];
  }
  if (phase === "received") {
    return [
      {
        label: "Bill",
        href: billSearchHref(row.poNumber),
        urgent: false,
      },
      ...repeat,
    ];
  }
  if (repeat.length > 0) return repeat;
  return [open];
}

function groupByDay<T>(
  rows: T[],
  dayOf: (row: T) => string | null,
): { day: string; rows: T[] }[] {
  const groups: { day: string; rows: T[] }[] = [];
  for (const row of rows) {
    const day = dayOf(row) ?? "";
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.rows.push(row);
    else groups.push({ day, rows: [row] });
  }
  return groups;
}

function DayBook<T>({
  rows,
  dayOf,
  render,
}: {
  rows: T[];
  dayOf: (row: T) => string | null;
  render: (row: T) => ReactNode;
}) {
  const groups = groupByDay(rows, dayOf);
  const showRail = groups.length > 1;
  return (
    <div>
      {groups.map((group) => (
        <div
          key={group.day || "undated"}
          className={cn(
            "border-b border-[var(--op-rule,rgba(18,26,22,0.10))] last:border-b-0",
            showRail &&
              "grid grid-cols-[3.25rem_minmax(0,1fr)] sm:grid-cols-[3.75rem_minmax(0,1fr)]",
          )}
        >
          {showRail ? (
            <div className="border-r border-[var(--op-rule,rgba(18,26,22,0.10))]">
              <div className="sticky top-0">
                <DayRail day={group.day} />
              </div>
            </div>
          ) : null}
          <ul className="min-w-0 divide-y divide-[color-mix(in_srgb,var(--order-ink,#15231f)_8%,transparent)]">
            {group.rows.map((row) => render(row))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function DayRail({ day }: { day: string }) {
  const mark = day ? historyDayMark(day) : null;
  return (
    <div className="bg-[color-mix(in_srgb,var(--op-ink,#121A16)_3.5%,var(--op-surface,#FCFAF5))] px-1 py-3 text-center">
      {mark ? (
        <>
          <p
            className="text-[1.7rem] leading-none tracking-[-0.03em] text-[var(--op-ink,#121A16)]"
            style={{
              fontFamily:
                'var(--font-cormorant), Georgia, "Times New Roman", serif',
            }}
          >
            {mark.day}
          </p>
          <p className="mt-1 text-[11px] text-[color-mix(in_srgb,var(--order-ink,#121A16)_62%,transparent)]">
            {mark.weekday}
          </p>
        </>
      ) : (
        <p className="text-[11px] leading-tight text-[color-mix(in_srgb,var(--order-ink,#121A16)_62%,transparent)]">
          No date
        </p>
      )}
    </div>
  );
}

function LedgerLine({
  href,
  title,
  detail,
  meta,
  mark,
  actions,
  emphasize,
  extra,
}: {
  href: string;
  title: string;
  detail: string;
  meta: ReactNode;
  mark: ReactNode;
  actions: RowAction[];
  emphasize: boolean;
  extra?: ReactNode;
}) {
  return (
    <li>
      <div className="flex flex-col gap-2.5 px-3 py-3 transition-colors duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[color-mix(in_srgb,var(--op-accent,#1D4B3B)_4%,transparent)] sm:flex-row sm:items-center sm:justify-between sm:gap-3">
        <Link
          href={href}
          className="min-w-0 flex-1 rounded-[2px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--op-accent,#1D4B3B)]"
        >
          <span className="flex items-start justify-between gap-3">
            <span className="min-w-0">
              <span className="block truncate text-[14px] font-semibold tracking-[-0.02em] text-[var(--op-ink,#121A16)]">
                {title}
              </span>
              <span className="mt-0.5 block truncate font-mono text-[12px] text-[color-mix(in_srgb,var(--order-ink,#121A16)_70%,transparent)]">
                {detail}
              </span>
            </span>
            {mark}
          </span>
          <span className="mt-1 block text-[12px] tabular-nums leading-relaxed text-[color-mix(in_srgb,var(--order-ink,#121A16)_62%,transparent)]">
            {meta}
          </span>
        </Link>
        <div className="flex flex-wrap items-center gap-1.5 sm:shrink-0 sm:justify-end">
          {actions.map((action, index) => (
            <ActionLink
              key={action.label}
              action={action}
              solid={emphasize && action.urgent && index === 0}
            />
          ))}
          {extra}
        </div>
      </div>
    </li>
  );
}

function ActionLink({ action, solid }: { action: RowAction; solid: boolean }) {
  return (
    <Link
      href={action.href}
      title={action.title}
      className={cn(
        "inline-flex min-h-11 items-center justify-center whitespace-nowrap rounded-[2px] px-3 text-[12.5px] font-semibold transition-colors duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] sm:min-h-9",
        "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--op-accent,#1D4B3B)]",
        solid
          ? "bg-[var(--op-accent,#1D4B3B)] text-white hover:bg-[#163B2E]"
          : "border border-[var(--op-rule,rgba(18,26,22,0.16))] bg-[var(--op-surface,#FCFAF5)] text-[var(--op-ink,#121A16)] hover:border-[var(--op-accent,#1D4B3B)] hover:text-[var(--op-accent,#1D4B3B)]",
      )}
    >
      {action.label}
    </Link>
  );
}

function OrderHistoryRow({
  row,
  supplier,
  canWrite,
  emphasize,
}: {
  row: PathAPurchaseOrderListRowRecord;
  supplier: string;
  canWrite: boolean;
  emphasize: boolean;
}) {
  const phase = poReceivePhase(row);
  const copy = PO_PHASE_COPY[phase];
  const ordered = toOrderStatNum(row.totalOrdered);
  const received = Math.min(ordered, toOrderStatNum(row.totalReceived));
  const actions = orderRowActions(row, canWrite);

  return (
    <LedgerLine
      href={orderHref(row.id)}
      title={supplier}
      detail={row.poNumber}
      emphasize={emphasize}
      actions={actions}
      mark={
        <span
          title={copy.explain}
          className={cn(
            "inline-flex h-6 shrink-0 items-center whitespace-nowrap rounded-full border px-2 text-[11px] font-semibold",
            copy.tone,
          )}
        >
          {copy.label}
        </span>
      }
      meta={
        <>
          {row.lineCount} {row.lineCount === 1 ? "item" : "items"}
          {ordered > 0
            ? ` · ${formatPoQty(received)} of ${formatPoQty(ordered)} received`
            : ""}
        </>
      }
    />
  );
}

function SupplyHistoryRow({
  row,
  currency,
  canPay,
  canReorder,
  emphasize,
}: {
  row: PathBSupplyListRowRecord;
  currency: string;
  canPay: boolean;
  canReorder: boolean;
  emphasize: boolean;
}) {
  const [repeatOpen, setRepeatOpen] = useState(false);
  const badge = supplyPaymentStatusBadge(row.paymentStatus);
  const open = supplyN(row.balanceOpen);
  const fromOrder = row.source === "path_a";
  const href = billSearchHref(row.invoiceNumber);
  const actions: RowAction[] =
    open > 0.009 && canPay
      ? [
          {
            label: "Pay",
            href: billSearchHref(row.invoiceNumber, row.supplierInvoiceId),
            urgent: true,
          },
        ]
      : [{ label: "Open", href, urgent: false }];

  return (
    <LedgerLine
      href={href}
      title={displaySupplierName({
        name: row.supplierName,
        fallback: "Supplier",
      })}
      detail={row.invoiceNumber}
      emphasize={emphasize}
      actions={actions}
      extra={
        canReorder ? (
          <>
            <button
              type="button"
              title="Copy this bill's lines into a new order. The bill stays as it is."
              onClick={() => setRepeatOpen(true)}
              className="inline-flex min-h-11 items-center justify-center whitespace-nowrap rounded-[2px] border border-[var(--op-rule,rgba(18,26,22,0.16))] bg-[var(--op-surface,#FCFAF5)] px-3 text-[12.5px] font-semibold text-[var(--op-ink,#121A16)] transition-colors duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[var(--op-accent,#1D4B3B)] hover:text-[var(--op-accent,#1D4B3B)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--op-accent,#1D4B3B)] sm:min-h-9"
            >
              Repeat this supply
            </button>
            <ReorderPastSupplyDialog
              open={repeatOpen}
              onOpenChange={setRepeatOpen}
              invoiceId={row.supplierInvoiceId}
            />
          </>
        ) : null
      }
      mark={
        <span className="flex shrink-0 flex-col items-end gap-1">
          <span className="text-[13px] font-semibold tabular-nums tracking-[-0.02em] text-[var(--op-ink,#121A16)]">
            {formatMoney(supplyN(row.grandTotal), currency)}
          </span>
          <span
            className={cn(
              "inline-flex h-6 items-center whitespace-nowrap rounded-full border px-2 text-[11px] font-semibold",
              badge.className,
            )}
          >
            {badge.label}
          </span>
        </span>
      }
      meta={
        <>
          {row.lineCount} {row.lineCount === 1 ? "item" : "items"}
          {fromOrder ? " · From an order" : ""}
          {open > 0.009 ? (
            <>
              {" · "}
              <span className="text-[var(--op-highlight,#A55237)]">
                {formatMoney(open, currency)} open
              </span>
            </>
          ) : null}
        </>
      }
    />
  );
}
