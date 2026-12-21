"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { FileDown, RefreshCw } from "lucide-react";

import { ActiveScopeSubtitle } from "@/components/active-scope-subtitle";
import { AdjustSalePaymentDialog } from "@/components/sales/adjust-sale-payment-dialog";
import { VoidSaleDialog } from "@/components/sales/void-sale-dialog";
import {
  type SalesDatePreset,
  type StatusFilter,
} from "@/components/sales/sales-feed-filters";
import {
  DASHBOARD_MAX_WIDE,
  DashboardAccessDenied,
} from "@/components/dashboard-page-ui";
import { useDashboard } from "@/components/dashboard-provider";
import { useSyncBranchFilter } from "@/hooks/use-session-scope";
import { cn } from "@/lib/utils";
import { textMatchesQuery } from "@/lib/text-search";
import { formatDateRangeLabel, presetRange } from "@/lib/analytics-date-range";
import {
  fetchBranches,
  type BranchRecord,
  type RecentSaleRow,
} from "@/lib/api";
import { fetchMergedSalesActivity } from "@/lib/sales-activity";
import { useReceiptLookup } from "@/components/sales/use-receipt-lookup";
import { useMpesaCodeLookup } from "@/components/sales/use-mpesa-code-lookup";
import {
  matchesChannelFilter,
  matchesStatusWithChannel,
  type ChannelFilter,
} from "@/lib/sale-channel-filter";
import { APP_ROUTES } from "@/lib/config";
import { hasPermission, Permission } from "@/lib/permissions";
import {
  matchesPaymentFilter,
  type PaymentFilter,
} from "@/lib/sale-payment-filter";
import {
  groupLinesIntoTransactions,
  txDisplayNo,
  type SaleTransaction,
} from "@/lib/sale-transactions";
import {
  buildSalesActivityPdf,
  downloadBlob,
  salesActivityPdfFilename,
} from "@/lib/sales-activity-pdf";

import { TransactionsTheatre } from "@/app/(dashboard)/sales/transactions/_components/transactions-theatre";

export type { SaleTransaction };

const TX_SURFACE =
  "min-w-0 overflow-hidden rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-surface)]";
const TX_VIEW_LINK =
  "inline-flex h-11 items-center whitespace-nowrap text-[12.5px] font-medium text-[var(--op-muted)] underline-offset-4 transition-colors hover:text-[var(--op-ink)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--op-accent)] sm:h-auto";
const TX_TOOL_BTN =
  "inline-flex h-11 items-center justify-center gap-1.5 rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-surface)] px-3 text-[12.5px] font-medium text-[var(--op-ink)] transition-colors hover:bg-[var(--op-bg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--op-accent)] disabled:cursor-not-allowed disabled:opacity-50 sm:h-10";
const salesPaper = "gap-4 pb-10 lg:gap-5";

function SalesStage({
  title,
  hint,
  children,
  bodyClassName,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
  bodyClassName?: string;
}) {
  return (
    <section className={TX_SURFACE}>
      <div className="border-b border-[var(--op-rule)] px-4 py-4 sm:px-5">
        <h2 className="font-serif text-[1.7rem] font-semibold leading-none tracking-[-0.02em] text-[var(--op-ink)]">
          {title}
        </h2>
        {hint ? (
          <p className="mt-2 text-[12px] leading-snug text-[var(--op-muted)]">
            {hint}
          </p>
        ) : null}
      </div>
      <div className={cn("min-h-0", bodyClassName)}>{children}</div>
    </section>
  );
}

function toNum(n: number | string | null | undefined): number {
  if (n == null) return 0;
  return typeof n === "number" ? n : Number(n);
}

function isRefunded(status: string | undefined): boolean {
  return (status?.toLowerCase() ?? "").includes("refund");
}

export function TransactionsPage() {
  const {
    me,
    business,
    setBranchId: setHeaderBranchId,
    itemTypeId,
    headerScopeReady,
  } = useDashboard();
  const allowed = hasPermission(
    me?.permissions,
    Permission.SalesIntelligenceRead,
  );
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
  /** The header branch is applied after mount — don't fetch an unscoped twin. */
  const [branchesReady, setBranchesReady] = useState(false);
  const [branchId, setBranchId] = useState("");
  const [adjustSaleId, setAdjustSaleId] = useState<string | null>(null);
  const [adjustReceiptLabel, setAdjustReceiptLabel] = useState<
    string | undefined
  >();
  const [voidSaleId, setVoidSaleId] = useState<string | null>(null);
  const [voidReceiptLabel, setVoidReceiptLabel] = useState<
    string | undefined
  >();
  const [pdfLoading, setPdfLoading] = useState(false);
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
  const [search, setSearch] = useState("");
  const [lines, setLines] = useState<RecentSaleRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobileShowDetail, setMobileShowDetail] = useState(false);

  const dateRange = useMemo(() => {
    if (datePreset === "custom") {
      if (!customFrom || !customTo) return null;
      return { from: customFrom, to: customTo };
    }
    return presetRange(datePreset);
  }, [datePreset, customFrom, customTo]);

  const isToday = datePreset === "today" && dateRange != null;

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
      else setRefreshing(true);
      setError(null);

      if (!dateRange) {
        setLines([]);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      try {
        const data = await fetchMergedSalesActivity(
          dateRange.from,
          dateRange.to,
          branchId.trim() || undefined,
          {
            includeOnlineStore: canViewWebOrders,
            itemTypeId: itemTypeId.trim() || undefined,
          },
        );
        setLines(data);
        setLastUpdated(new Date());
        setSelectedId(null);
        setMobileShowDetail(false);
      } catch (e) {
        setError(
          e instanceof Error ? e.message : "Failed to load transactions.",
        );
        if (!silent) setLines([]);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [
      allowed,
      branchId,
      branchesReady,
      canViewWebOrders,
      dateRange,
      headerScopeReady,
      itemTypeId,
    ],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const transactions = useMemo(
    () => groupLinesIntoTransactions(lines),
    [lines],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (!matchesChannelFilter(channelFilter, tx.channel)) return false;
      if (!matchesStatusWithChannel(statusFilter, tx.status, tx.channel)) {
        return false;
      }
      if (
        !matchesPaymentFilter(
          paymentFilter,
          tx.paymentMethod,
          tx.paymentMethods,
        )
      ) {
        return false;
      }
      if (!q) return true;
      return textMatchesQuery(
        q,
        tx.receiptNo,
        tx.saleId,
        tx.cashierName,
        tx.customerName,
        tx.paymentMethod,
        tx.paymentMethods,
        tx.paymentReferences,
        ...tx.lines.flatMap((l) => [l.itemName, l.itemSku, l.itemBarcode]),
      );
    });
  }, [transactions, search, statusFilter, paymentFilter, channelFilter]);

  const receiptAlreadyVisible = useMemo(() => {
    const q = search.trim().toLowerCase().replace(/^#+/, "");
    if (!q) return false;
    return filtered.some(
      (tx) =>
        (tx.receiptNo != null && String(tx.receiptNo) === q) ||
        tx.saleId.toLowerCase().includes(q) ||
        (tx.paymentReferences ?? "").toLowerCase().includes(q),
    );
  }, [filtered, search]);

  const receiptLookup = useReceiptLookup(search, receiptAlreadyVisible);
  const mpesaCodeLookup = useMpesaCodeLookup(search, receiptAlreadyVisible);

  useEffect(() => {
    if (!receiptAlreadyVisible) return;
    const q = search.trim().toLowerCase().replace(/^#+/, "");
    const match = filtered.find(
      (tx) =>
        (tx.receiptNo != null && String(tx.receiptNo) === q) ||
        tx.saleId.toLowerCase() === q,
    );
    if (match && selectedId !== match.saleId) {
      setSelectedId(match.saleId);
      setMobileShowDetail(true);
    }
  }, [receiptAlreadyVisible, filtered, search, selectedId]);

  const selectedTx = useMemo(
    () => filtered.find((tx) => tx.saleId === selectedId) ?? null,
    [filtered, selectedId],
  );

  const clearSelection = useCallback(() => {
    setSelectedId(null);
    setMobileShowDetail(false);
  }, []);

  const selectTx = useCallback(
    (tx: SaleTransaction) => {
      if (selectedId === tx.saleId) {
        clearSelection();
        return;
      }
      setSelectedId(tx.saleId);
      setMobileShowDetail(true);
    },
    [selectedId, clearSelection],
  );

  const summary = useMemo(() => {
    let revenue = 0;
    let refundTotal = 0;
    let refundCount = 0;
    let units = 0;

    for (const tx of transactions) {
      if (isRefunded(tx.status)) {
        refundTotal += Math.abs(tx.total);
        refundCount += 1;
      } else {
        revenue += tx.total;
      }
      for (const line of tx.lines) {
        if (!isRefunded(line.status)) units += toNum(line.quantity);
      }
    }

    const completed = transactions.length - refundCount;
    return {
      revenue,
      count: transactions.length,
      completed,
      units,
      refundCount,
      refundTotal,
      avgTicket: completed > 0 ? revenue / completed : 0,
    };
  }, [transactions]);

  const filteredSummary = useMemo(() => {
    let revenue = 0;
    let units = 0;
    for (const tx of filtered) {
      if (!isRefunded(tx.status)) revenue += tx.total;
      for (const line of tx.lines) {
        if (!isRefunded(line.status)) units += toNum(line.quantity);
      }
    }
    return { revenue, units, count: filtered.length };
  }, [filtered]);

  const downloadPdf = useCallback(() => {
    if (!dateRange || pdfLoading) return;
    setPdfLoading(true);
    try {
      const branchLabel = branchId.trim()
        ? (branches.find((b) => b.id === branchId)?.name ?? "Branch")
        : "All branches";
      const blob = buildSalesActivityPdf({
        title: "Sales transactions",
        businessLabel: business?.name ?? null,
        branchLabel,
        periodLabel: periodLabel || "Selected period",
        revenue: filteredSummary.revenue,
        transactionCount: filteredSummary.count,
        unitsSold: filteredSummary.units,
        transactions: filtered,
      });
      downloadBlob(
        blob,
        salesActivityPdfFilename({
          title: "sales-transactions",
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
    filtered,
  ]);

  const feedFiltered =
    search.trim() !== "" ||
    statusFilter !== "all" ||
    paymentFilter !== "all" ||
    channelFilter !== "all";

  if (!allowed) {
    return (
      <DashboardAccessDenied
        title="Transactions"
        description="You need permission to view sales transactions."
        backHref={APP_ROUTES.business}
        backLabel="Business"
      />
    );
  }

  return (
    <div className={cn(DASHBOARD_MAX_WIDE, salesPaper)}>
      <header className="flex flex-col gap-4 border-b border-[var(--op-rule)] pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <h1 className="font-serif text-[2.25rem] font-semibold leading-[0.95] tracking-[-0.02em] text-[var(--op-ink)] sm:text-[2.5rem]">
            Transactions
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] leading-relaxed text-[var(--op-muted)]">
            <ActiveScopeSubtitle className="text-[13px]" />
            {periodLabel || datePreset === "custom" ? (
              <span className="tabular-nums">
                {periodLabel || "Choose a start and end date."}
              </span>
            ) : null}
            {lastUpdated ? (
              <span className="tabular-nums">
                Updated{" "}
                {lastUpdated.toLocaleTimeString("en-KE", {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 sm:w-auto sm:justify-end">
          <nav
            aria-label="Other sales views"
            className="flex flex-wrap items-center gap-x-4 gap-y-1"
          >
            <Link href={APP_ROUTES.sales} className={TX_VIEW_LINK}>
              Sales
            </Link>
            <Link href={APP_ROUTES.salesBestSellers} className={TX_VIEW_LINK}>
              Best sellers
            </Link>
            <Link href={APP_ROUTES.salesByHour} className={TX_VIEW_LINK}>
              By the hour
            </Link>
          </nav>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className={TX_TOOL_BTN}
              onClick={() => void load({ silent: true })}
              disabled={loading}
              aria-label="Refresh"
            >
              <RefreshCw
                className={cn("size-3.5", refreshing && "animate-spin")}
                aria-hidden
              />
              Refresh
            </button>
            <button
              type="button"
              className={TX_TOOL_BTN}
              onClick={downloadPdf}
              disabled={loading || !dateRange || pdfLoading}
            >
              <FileDown className="size-3.5" aria-hidden />
              {pdfLoading ? "PDF…" : "PDF"}
            </button>
          </div>
        </div>
      </header>

      <SalesStage
        title="Receipt register"
        hint="Search and open a receipt for line items and actions."
        bodyClassName="flex min-h-0 flex-col gap-2 p-0 sm:p-0"
      >
        <TransactionsTheatre
        periodLabel={periodLabel}
        lastUpdated={lastUpdated}
        dateRange={dateRange}
        summary={summary}
        filteredCount={filtered.length}
        totalCount={transactions.length}
        feedFiltered={feedFiltered}
        loading={loading}
        error={error}
        search={search}
        onSearchChange={setSearch}
        branchId={branchId}
        onBranchChange={onChangeBranch}
        branchLocked={branchLocked}
        branches={branches}
        meBranchId={me?.branchId}
        datePreset={datePreset}
        onDatePresetChange={setDatePreset}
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
        filtered={filtered}
        nowMs={nowMs}
        showRelativeTime={isToday}
        selectedId={selectedId}
        selectedTx={selectedTx}
        onSelect={selectTx}
        onClearSelection={clearSelection}
        mobileShowDetail={mobileShowDetail}
        canAdjustPayment={canAdjustPayment}
        canVoid={canVoid}
        onAdjustPayment={(tx) => {
          setAdjustSaleId(tx.saleId);
          setAdjustReceiptLabel(txDisplayNo(tx));
        }}
        onVoid={(tx) => {
          setVoidSaleId(tx.saleId);
          setVoidReceiptLabel(txDisplayNo(tx));
        }}
        pdfLoading={pdfLoading}
        onDownloadPdf={downloadPdf}
        receiptLookup={receiptLookup}
        mpesaCodeLookup={mpesaCodeLookup}
        />
      </SalesStage>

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
    </div>
  );
}
