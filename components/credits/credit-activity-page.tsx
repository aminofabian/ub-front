"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Ban,
  CreditCard,
  IdCard,
  Pencil,
  RefreshCw,
  Search,
  Users,
} from "lucide-react";

import { showConfirmModal } from "@/components/confirm-modal";
import {
  DASHBOARD_MAX_WIDE,
  DashboardAccessDenied,
  DashboardFeedback,
} from "@/components/dashboard-page-ui";
import { CustomerDetailDrawer } from "@/components/credits/customer-detail-drawer";
import {
  CustomerPhoneFlag,
  customerPrimaryPhone,
} from "@/components/credits/customer-phone-flag";
import { ChargePaidDialog } from "@/components/credits/charge-paid-dialog";
import { MarkPaidDialog } from "@/components/credits/mark-paid-dialog";
import { RemindPaymentButtons } from "@/components/credits/remind-payment-buttons";
import { TabPaymentActions } from "@/components/credits/tab-payment-actions";
import { LoyaltyCardPreview } from "@/components/credits/loyalty-card-preview";
import { isUsableStoredCustomerPhone } from "@/lib/customer-phone";
import { Button } from "@/components/ui/button";
import { useDashboard } from "@/components/dashboard-provider";
import { useFormatMoney } from "@/hooks/use-format-money";
import { useSessionBranch } from "@/hooks/use-session-scope";
import {
  CreditTicketDrawer,
  slipFromPurchase,
  type CreditSlip,
} from "@/components/credits/credit-ticket-drawer";
import { ReceiptLookupBanner } from "@/components/sales/receipt-lookup-banner";
import { SaleReceiptActions } from "@/components/sales/sale-receipt-actions";
import { useReceiptLookup } from "@/components/sales/use-receipt-lookup";
import {
  fetchCreditsActivitySummary,
  fetchCustomerCreditStatement,
  fetchCustomerTabPurchases,
  fetchOutstandingTabs,
  fetchPaymentLedger,
  fetchSale,
  markCreditChargePending,
  patchCustomer,
  type CreditsActivitySummaryRecord,
  type CreditStatementLineRecord,
  type CreditStatementRecord,
  type CustomerRecord,
  type OutstandingTabRowRecord,
  type PaymentLedgerRow,
  type SaleRecord,
  type TabPurchaseRowRecord,
} from "@/lib/api";
import type { LoyaltyCardCustomerInput } from "@/lib/loyalty-card";
import {
  formatDateRangeLabel,
  presetRange,
  type DatePreset,
} from "@/lib/analytics-date-range";
import { APP_ROUTES } from "@/lib/config";
import { IS_DESKTOP } from "@/lib/runtime";
import { latestReversibleTabPayment } from "@/lib/tab-payment-reverse";
import { cn } from "@/lib/utils";
import styles from "@/components/credits/tab-book.module.css";

type CreditPeriod = Extract<
  DatePreset,
  "today" | "yesterday" | "last3" | "last7" | "last30" | "thisMonth"
>;

const PERIOD_OPTIONS: { id: CreditPeriod; label: string; hint: string }[] = [
  { id: "today", label: "Today", hint: "Live" },
  { id: "yesterday", label: "Yesterday", hint: "Full day" },
  { id: "last3", label: "3 days", hint: "Including today" },
  { id: "last7", label: "1 week", hint: "7 days" },
  { id: "last30", label: "30 days", hint: "Rolling month" },
  { id: "thisMonth", label: "Month", hint: "Calendar month" },
];

const DAY_RULE =
  "border-[color-mix(in_srgb,var(--op-ink,#121A16)_12%,transparent)]";
const DAY_INK = "text-[var(--op-ink,#121A16)]";
const DAY_MUTED = "text-[var(--op-muted,#556159)]";
const DAY_FOCUS =
  "outline-none focus-visible:ring-2 focus-visible:ring-[var(--op-accent,#1D4B3B)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--op-bg,#F4F1EA)]";
const DAY_FIELD_LABEL =
  "text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--op-muted,#556159)]";

function periodChipClass(active: boolean): string {
  return cn(
    "inline-flex h-11 shrink-0 items-center rounded-[2px] border px-3 text-[12px] font-semibold transition-colors sm:h-10",
    DAY_FOCUS,
    active
      ? "border-[var(--op-accent,#1D4B3B)] bg-[var(--op-accent,#1D4B3B)] text-white"
      : cn(
          DAY_RULE,
          "bg-[var(--op-surface,#FCFAF5)] text-[var(--op-muted,#556159)]",
          "hover:border-[color-mix(in_srgb,var(--op-accent,#1D4B3B)_45%,transparent)] hover:text-[var(--op-ink,#121A16)]",
        ),
  );
}

function toNum(n: number | string | null | undefined): number {
  if (n == null) return 0;
  const v = typeof n === "number" ? n : Number(n);
  return Number.isFinite(v) ? v : 0;
}

function fmtTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("en-KE", {
    hour: "numeric",
    minute: "2-digit",
  });
}

function fmtDayTime(iso: string, singleDay: boolean): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  if (singleDay) return fmtTime(iso);
  return d.toLocaleString("en-KE", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

function isCreditMethod(method: string): boolean {
  return method.trim().toLowerCase() === "customer_credit";
}

function saleToSlip(
  sale: SaleRecord,
  when: string,
  extras?: {
    customerName?: string;
    cashierName?: string;
    tabAmount?: number;
  },
): CreditSlip {
  return {
    kind: "items",
    heading: sale.receiptNo != null ? `#${sale.receiptNo}` : "Sale",
    when,
    customerName: extras?.customerName,
    cashierName: extras?.cashierName ?? sale.soldByName ?? undefined,
    lines: sale.items.map((item) => ({
      name: item.lineLabel?.trim() || "Item",
      quantity: toNum(item.quantity),
      unitPrice: toNum(item.unitPrice),
      lineTotal: toNum(item.lineTotal),
    })),
    grandTotal: toNum(sale.grandTotal),
    tabAmount: extras?.tabAmount,
    saleId: sale.id,
  };
}

function assignPurchasesToLines(
  lines: CreditStatementLineRecord[],
  purchases: TabPurchaseRowRecord[],
): Map<number, TabPurchaseRowRecord> {
  const used = new Set<string>();
  const map = new Map<number, TabPurchaseRowRecord>();
  lines.forEach((line, i) => {
    if (line.kind !== "credit_debt") return;
    const t = new Date(line.at).getTime();
    const amount = toNum(line.debit);
    let best: TabPurchaseRowRecord | null = null;
    let bestScore = Infinity;
    for (const p of purchases) {
      if (used.has(p.saleId)) continue;
      const dt = Math.abs(new Date(p.soldAt).getTime() - t);
      if (dt > 15 * 60 * 1000) continue;
      const dCredit = Math.abs(toNum(p.creditAmount) - amount);
      const dGrand = Math.abs(toNum(p.grandTotal) - amount);
      const dAmt = Math.min(dCredit, dGrand);
      if (dAmt > 0.05) continue;
      const score = dt + dAmt * 4000;
      if (score < bestScore) {
        bestScore = score;
        best = p;
      }
    }
    if (best) {
      used.add(best.saleId);
      map.set(i, best);
    }
  });
  return map;
}

function nameKey(name: string | null | undefined): string {
  return (name ?? "").trim().toLowerCase() || "walk-in / unnamed";
}

type CustomerRank = {
  name: string;
  total: number;
  tabs: number;
  lastAt: string;
};

function rankCustomers(rows: PaymentLedgerRow[]): CustomerRank[] {
  const map = new Map<string, CustomerRank>();
  for (const row of rows) {
    const name = row.customerName?.trim() || "Walk-in / unnamed";
    const key = nameKey(name);
    const amount = toNum(row.amount);
    const existing = map.get(key);
    if (!existing) {
      map.set(key, {
        name,
        total: amount,
        tabs: 1,
        lastAt: row.soldAt,
      });
      continue;
    }
    existing.total += amount;
    existing.tabs += 1;
    if (new Date(row.soldAt).getTime() > new Date(existing.lastAt).getTime()) {
      existing.lastAt = row.soldAt;
    }
  }
  return [...map.values()].sort((a, b) => b.total - a.total);
}

function hourBuckets(rows: PaymentLedgerRow[]): number[] {
  const buckets = Array.from({ length: 24 }, () => 0);
  for (const row of rows) {
    const d = new Date(row.soldAt);
    if (Number.isNaN(d.getTime())) continue;
    buckets[d.getHours()] += toNum(row.amount);
  }
  return buckets;
}

function LedgerSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="divide-y divide-border/40" aria-hidden>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-3 px-4 py-3">
          <div className="size-8 shrink-0 animate-pulse bg-muted" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <div
              className="h-3 max-w-[11rem] animate-pulse bg-muted"
              style={{ width: `${56 + (i % 4) * 10}%` }}
            />
            <div className="h-2.5 w-24 animate-pulse bg-muted/70" />
          </div>
          <div className="h-3 w-14 shrink-0 animate-pulse bg-muted" />
        </div>
      ))}
    </div>
  );
}

export function CreditActivityPage({
  embedded = false,
}: {
  /** Hide page hero — for shell / hub drawers. */
  embedded?: boolean;
} = {}) {
  const {
    loading: sessionLoading,
    canViewSalesIntelligence,
    canViewCustomers,
    canManageCustomers,
    canReviewPaymentClaims,
    canManageCreditSettings,
    me,
  } = useDashboard();
  // Owner, online only: compare balances with the shop PC (ADR 0078).
  const canSyncBalancesWithPc =
    !IS_DESKTOP && me?.role?.key?.trim().toLowerCase() === "owner";
  const { formatMoneyCompact: fmtKes } = useFormatMoney();
  const { branchId, branchName } = useSessionBranch();
  const [period, setPeriod] = useState<CreditPeriod>("today");
  const [rows, setRows] = useState<PaymentLedgerRow[]>([]);
  const [openTabs, setOpenTabs] = useState<OutstandingTabRowRecord[]>([]);
  const [summary, setSummary] = useState<CreditsActivitySummaryRecord | null>(
    null,
  );
  const [listLoading, setListLoading] = useState(true);
  const [tabsLoading, setTabsLoading] = useState(true);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    text: string;
    kind: "success" | "error";
  } | null>(null);
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editCustomerId, setEditCustomerId] = useState<string | null>(null);
  const [payTarget, setPayTarget] = useState<OutstandingTabRowRecord | null>(
    null,
  );
  const [cardCustomer, setCardCustomer] =
    useState<LoyaltyCardCustomerInput | null>(null);
  const [slip, setSlip] = useState<CreditSlip | null>(null);
  const [slipLoading, setSlipLoading] = useState(false);
  const [slipError, setSlipError] = useState<string | null>(null);
  const [historyNonce, setHistoryNonce] = useState(0);

  const canRemind = canManageCreditSettings || canReviewPaymentClaims;
  const busy = listLoading || refreshing || tabsLoading || summaryLoading;

  const dateRange = useMemo(() => presetRange(period)!, [period]);
  const singleDay = dateRange.from === dateRange.to;
  const periodLabel = useMemo(
    () => formatDateRangeLabel(dateRange.from, dateRange.to),
    [dateRange],
  );

  const load = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!canViewSalesIntelligence) return;
      const silent = opts?.silent ?? false;
      if (!silent) setListLoading(true);
      else setRefreshing(true);
      setError(null);
      try {
        const ledger = await fetchPaymentLedger(
          dateRange.from,
          dateRange.to,
          branchId.trim() || undefined,
        );
        setRows(
          (Array.isArray(ledger) ? ledger : []).filter((r) =>
            isCreditMethod(r.method),
          ),
        );
      } catch (e) {
        setError(
          e instanceof Error ? e.message : "Failed to load credit sales.",
        );
        if (!silent) setRows([]);
      } finally {
        setListLoading(false);
        setRefreshing(false);
      }
    },
    [branchId, canViewSalesIntelligence, dateRange.from, dateRange.to],
  );

  const loadOpenTabs = useCallback(async () => {
    if (!canViewCustomers) {
      setOpenTabs([]);
      setTabsLoading(false);
      return;
    }
    setTabsLoading(true);
    try {
      setOpenTabs(await fetchOutstandingTabs());
    } catch {
      setOpenTabs([]);
    } finally {
      setTabsLoading(false);
    }
  }, [canViewCustomers]);

  const loadSummary = useCallback(async () => {
    if (!canViewSalesIntelligence && !canViewCustomers) {
      setSummary(null);
      return;
    }
    setSummaryLoading(true);
    try {
      setSummary(
        await fetchCreditsActivitySummary(dateRange.from, dateRange.to),
      );
    } catch {
      setSummary(null);
    } finally {
      setSummaryLoading(false);
    }
  }, [
    canViewCustomers,
    canViewSalesIntelligence,
    dateRange.from,
    dateRange.to,
  ]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void loadOpenTabs();
  }, [loadOpenTabs]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  const refreshAll = useCallback(async () => {
    await Promise.all([load({ silent: true }), loadOpenTabs(), loadSummary()]);
  }, [load, loadOpenTabs, loadSummary]);

  const handlePaymentChanged = useCallback(
    async (customerId: string) => {
      setSlip(null);
      setSlipError(null);
      setSlipLoading(false);
      setHistoryNonce((n) => n + 1);
      await refreshAll();
      setSelectedId(customerId);
    },
    [refreshAll],
  );

  const choosePeriod = (next: CreditPeriod) => {
    if (next === period) return;
    setPeriod(next);
    setListLoading(true);
    setSummaryLoading(true);
    setRows([]);
    setSummary(null);
    setError(null);
  };

  const totalPaid = toNum(summary?.totalPaid);
  const paymentCount = summary?.paymentCount ?? 0;
  const totalOwed = useMemo(() => {
    if (summary != null) return toNum(summary.totalOwed);
    return openTabs.reduce((sum, row) => sum + toNum(row.balanceOwed), 0);
  }, [summary, openTabs]);
  const openTabCount = summary?.openTabCount ?? openTabs.length;

  const query = search.trim().toLowerCase();

  const collections = useMemo(() => {
    const list = summary?.collections ?? [];
    if (!query) return list;
    return list.filter((row) => row.name.toLowerCase().includes(query));
  }, [summary, query]);

  const filteredCharges = useMemo(() => {
    if (!query) return rows;
    return rows.filter((r) => {
      const name = (r.customerName ?? "").toLowerCase();
      const cashier = (r.cashierName ?? "").toLowerCase();
      const receipt = r.receiptNo != null ? String(r.receiptNo) : "";
      const saleId = (r.saleId ?? "").toLowerCase();
      return (
        name.includes(query) ||
        cashier.includes(query) ||
        receipt.includes(query.replace(/^#+/, "")) ||
        saleId.includes(query)
      );
    });
  }, [rows, query]);

  const sortedCharges = useMemo(
    () =>
      [...filteredCharges].sort(
        (a, b) => new Date(b.soldAt).getTime() - new Date(a.soldAt).getTime(),
      ),
    [filteredCharges],
  );

  const receiptAlreadyVisible = useMemo(() => {
    const q = query.replace(/^#+/, "");
    if (!q) return false;
    return sortedCharges.some(
      (r) =>
        (r.receiptNo != null && String(r.receiptNo) === q) ||
        (r.saleId ?? "").toLowerCase() === q,
    );
  }, [sortedCharges, query]);

  const receiptLookup = useReceiptLookup(search, receiptAlreadyVisible);

  const sortedTabs = useMemo(
    () =>
      [...openTabs].sort((a, b) => toNum(b.balanceOwed) - toNum(a.balanceOwed)),
    [openTabs],
  );

  const filteredTabs = useMemo(() => {
    if (!query) return sortedTabs;
    return sortedTabs.filter((tab) => {
      const name = tab.name.toLowerCase();
      const phone = (tab.primaryPhone ?? "").toLowerCase();
      return name.includes(query) || phone.includes(query);
    });
  }, [sortedTabs, query]);

  useEffect(() => {
    if (!canViewCustomers) {
      setSelectedId(null);
      return;
    }
    setSelectedId((prev) => {
      if (prev && openTabs.some((tab) => tab.customerId === prev)) return prev;
      return openTabs[0]?.customerId ?? null;
    });
  }, [openTabs, canViewCustomers]);

  const selectedTab = useMemo(
    () => openTabs.find((tab) => tab.customerId === selectedId) ?? null,
    [openTabs, selectedId],
  );

  const periodChargedTotal = useMemo(
    () => rows.reduce((sum, r) => sum + toNum(r.amount), 0),
    [rows],
  );
  const periodSaleCount = rows.length;
  const periodPeopleCount = useMemo(() => rankCustomers(rows).length, [rows]);
  const avgTab =
    periodSaleCount > 0 ? periodChargedTotal / periodSaleCount : 0;
  const periodPeak = useMemo(() => {
    const buckets = hourBuckets(rows);
    let best = 0;
    for (let i = 1; i < buckets.length; i++) {
      if (buckets[i]! > buckets[best]!) best = i;
    }
    if (buckets[best]! <= 0) return null;
    const label = new Date(2000, 0, 1, best)
      .toLocaleTimeString("en-KE", { hour: "numeric", hour12: true })
      .replace(/\s+/g, " ")
      .toUpperCase();
    return { hour: best, label, amount: buckets[best]! };
  }, [rows]);

  const phoneIssues = useMemo(
    () =>
      openTabs.filter((tab) => !isUsableStoredCustomerPhone(tab.primaryPhone))
        .length,
    [openTabs],
  );

  const stillOwedLoading =
    summary == null &&
    summaryLoading &&
    (tabsLoading || !canViewCustomers);
  const collectedLoading = summaryLoading && summary == null;
  const workspaceLoading =
    canViewCustomers &&
    (tabsLoading || (openTabs.length > 0 && !selectedTab));

  const selectedCharges = useMemo(() => {
    if (!selectedTab) return [];
    const key = nameKey(selectedTab.name);
    return sortedCharges.filter((row) => nameKey(row.customerName) === key);
  }, [selectedTab, sortedCharges]);

  const selectTabByName = useCallback(
    (name: string) => {
      const key = nameKey(name);
      const match = openTabs.find((tab) => nameKey(tab.name) === key);
      if (match) setSelectedId(match.customerId);
    },
    [openTabs],
  );

  const closeSlip = useCallback((open: boolean) => {
    if (!open) {
      setSlip(null);
      setSlipError(null);
      setSlipLoading(false);
    }
  }, []);

  const showSlip = useCallback((next: CreditSlip) => {
    setSlipError(null);
    setSlipLoading(false);
    setSlip(next);
  }, []);

  const openSaleSlip = useCallback(
    async (
      saleId: string,
      when: string,
      extras?: {
        customerName?: string;
        cashierName?: string;
        tabAmount?: number;
      },
    ) => {
      setSlip(null);
      setSlipError(null);
      setSlipLoading(true);
      try {
        const sale = await fetchSale(saleId);
        setSlip(saleToSlip(sale, when, extras));
      } catch (e) {
        setSlipError(
          e instanceof Error ? e.message : "Could not open this till slip.",
        );
        setSlip({
          kind: "items",
          heading: "Sale",
          when,
          customerName: extras?.customerName,
          cashierName: extras?.cashierName,
          lines: [],
          grandTotal: extras?.tabAmount ?? 0,
          tabAmount: extras?.tabAmount,
          saleId,
        });
      } finally {
        setSlipLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (!receiptAlreadyVisible) return;
    const q = query.replace(/^#+/, "");
    const match = sortedCharges.find(
      (r) =>
        (r.receiptNo != null && String(r.receiptNo) === q) ||
        (r.saleId ?? "").toLowerCase() === q,
    );
    if (!match) return;
    const name = match.customerName?.trim() || "Walk-in / unnamed";
    selectTabByName(name);
    void openSaleSlip(match.saleId, fmtDayTime(match.soldAt, false), {
      customerName: name,
      cashierName: match.cashierName?.trim() || undefined,
      tabAmount: toNum(match.amount),
    });
    // Open once when a typed receipt appears in the filtered charges.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [receiptAlreadyVisible, search]);

  if (sessionLoading) {
    return (
      <div className={cn(DASHBOARD_MAX_WIDE, styles.shell, "gap-1.5 pb-16")}>
        <div className="h-10 w-48 animate-pulse bg-muted" />
        <div className="h-36 animate-pulse bg-muted/60" />
        <div className="h-80 animate-pulse bg-muted/40" />
      </div>
    );
  }

  if (!canViewSalesIntelligence) {
    return (
      <DashboardAccessDenied
        title="On tab"
        description="Credit sales need sales intelligence access. Ask an admin if you should see this board."
        backHref={canViewCustomers ? APP_ROUTES.customers : APP_ROUTES.overview}
        backLabel={canViewCustomers ? "Credit customers" : "Overview"}
      />
    );
  }

  return (
    <div
      className={cn(
        !embedded && DASHBOARD_MAX_WIDE,
        styles.shell,
        embedded ? "gap-4 pb-8" : "gap-4 pb-10 lg:gap-5",
      )}
    >
      {embedded ? (
        <p className="text-[13px] font-semibold tracking-[-0.015em]">
          Collect or freeze from the list below
        </p>
      ) : (
        <header
          className={cn(
            "flex flex-col gap-4 border-b pb-5 lg:flex-row lg:items-end lg:justify-between",
            DAY_RULE,
          )}
        >
          <div className="min-w-0">
            <h1 className="font-serif text-[2.25rem] font-semibold leading-[0.95] tracking-[-0.02em] text-[var(--op-ink,#121A16)] sm:text-[2.5rem]">
              On tab
            </h1>
            <p className={cn("mt-2 text-[13px] leading-relaxed", DAY_MUTED)}>
              <span className={cn("font-medium", DAY_INK)}>
                {branchName || "All branches"}
              </span>
              <span aria-hidden> · </span>
              <span>
                Pick a name, or tap a payment. Collect, reverse a mistake,
                remind, or freeze credit.
              </span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canReviewPaymentClaims ? (
              <Button
                asChild
                size="sm"
                variant="outline"
                className="h-11 gap-1.5 rounded-[2px] px-3 shadow-none sm:h-10"
              >
                <Link href={APP_ROUTES.creditsPaymentClaims}>
                  They say they paid
                </Link>
              </Button>
            ) : null}
            {canSyncBalancesWithPc ? (
              <Button
                asChild
                size="sm"
                variant="outline"
                className="h-11 gap-1.5 rounded-[2px] px-3 shadow-none sm:h-10"
              >
                <Link href={APP_ROUTES.creditsBalanceSync}>
                  PC and online balances
                </Link>
              </Button>
            ) : null}
            {canViewCustomers ? (
              <Button
                asChild
                size="sm"
                variant="outline"
                className="h-11 gap-1.5 rounded-[2px] px-3 shadow-none sm:h-10"
              >
                <Link href={APP_ROUTES.customers}>
                  <Users className="size-3.5" aria-hidden />
                  Directory
                </Link>
              </Button>
            ) : null}
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-11 gap-1.5 rounded-[2px] px-3 shadow-none sm:h-10"
              disabled={busy}
              onClick={() => void refreshAll()}
            >
              <RefreshCw
                className={cn("size-3.5", refreshing && "animate-spin")}
                aria-hidden
              />
              Refresh
            </Button>
          </div>
        </header>
      )}

      {error ? <DashboardFeedback kind="error" text={error} /> : null}
      {feedback ? (
        <DashboardFeedback kind={feedback.kind} text={feedback.text} />
      ) : null}

      <section className={styles.book}>
        <section
          aria-label="Credit overview"
          className={cn(
            "overflow-hidden rounded-[2px] border bg-[var(--op-surface,#FCFAF5)]",
            DAY_RULE,
          )}
        >
          <div className="grid grid-cols-2 gap-px bg-[color-mix(in_srgb,var(--op-ink,#121A16)_12%,transparent)] lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1.15fr)_minmax(0,0.85fr)]">
            <div className="col-span-2 min-w-0 bg-[var(--op-surface,#FCFAF5)] p-4 sm:p-5 lg:col-span-1">
              <div className="flex items-start justify-between gap-3">
                <h2 className={DAY_FIELD_LABEL}>Still owed</h2>
                {!stillOwedLoading && openTabCount > 0 ? (
                  <span className={cn("text-[11px]", DAY_MUTED)}>
                    {openTabCount} open tab
                    {openTabCount === 1 ? "" : "s"}
                  </span>
                ) : null}
              </div>
              {stillOwedLoading ? (
                <span
                  className="mt-2 block h-8 w-40 max-w-full animate-pulse rounded-[2px] bg-[color-mix(in_srgb,var(--op-highlight,#A55237)_18%,transparent)] sm:h-9"
                  aria-hidden
                />
              ) : (
                <p className="mt-2 whitespace-nowrap text-[1.5rem] font-semibold leading-none tracking-[-0.04em] tabular-nums text-[var(--op-highlight,#A55237)] min-[360px]:text-[1.85rem] sm:text-[2.15rem]">
                  {fmtKes(totalOwed)}
                </p>
              )}
              <p className={cn("mt-2 text-[12px] leading-snug", DAY_MUTED)}>
                {stillOwedLoading
                  ? "Loading balances"
                  : openTabCount === 0
                    ? "All tabs settled."
                    : `${openTabCount} open tab${openTabCount === 1 ? "" : "s"}${
                        canViewCustomers && phoneIssues > 0
                          ? ` · ${phoneIssues} need${phoneIssues === 1 ? "s" : ""} a usable phone`
                          : ""
                      }`}
              </p>
            </div>
            <div className="min-w-0 bg-[var(--op-surface,#FCFAF5)] p-4 sm:p-5">
              <h2 className={DAY_FIELD_LABEL}>Charged this period</h2>
              {listLoading ? (
                <span
                  className="mt-2 block h-8 w-40 max-w-full animate-pulse rounded-[2px] bg-[color-mix(in_srgb,var(--op-ink,#121A16)_9%,transparent)] sm:h-9"
                  aria-hidden
                />
              ) : (
                <p className="mt-2 whitespace-nowrap text-[1.5rem] font-semibold leading-none tracking-[-0.04em] tabular-nums text-[var(--op-ink,#121A16)] min-[360px]:text-[1.85rem] sm:text-[2.15rem]">
                  {fmtKes(periodChargedTotal)}
                </p>
              )}
              <p className={cn("mt-2 text-[12px] leading-snug", DAY_MUTED)}>
                {listLoading
                  ? "Loading sales"
                  : periodSaleCount === 0
                    ? "Nothing this period"
                    : `${periodSaleCount} sale${periodSaleCount === 1 ? "" : "s"} · ${periodPeopleCount} ${
                        periodPeopleCount === 1 ? "person" : "people"
                      }`}
              </p>
            </div>
            <div className="min-w-0 bg-[var(--op-surface,#FCFAF5)] p-4 sm:p-5">
              <h2 className={DAY_FIELD_LABEL}>Collected</h2>
              {collectedLoading ? (
                <span
                  className="mt-2 block h-8 w-40 max-w-full animate-pulse rounded-[2px] bg-[color-mix(in_srgb,var(--op-accent,#1D4B3B)_12%,transparent)] sm:h-9"
                  aria-hidden
                />
              ) : (
                <p className="mt-2 whitespace-nowrap text-[1.5rem] font-semibold leading-none tracking-[-0.04em] tabular-nums text-[var(--op-accent,#1D4B3B)] min-[360px]:text-[1.85rem] sm:text-[2.15rem]">
                  {fmtKes(totalPaid)}
                </p>
              )}
              <p className={cn("mt-2 text-[12px] leading-snug", DAY_MUTED)}>
                {collectedLoading
                  ? "Loading payments"
                  : paymentCount === 0
                    ? "No collections this period"
                    : `${paymentCount} payment${paymentCount === 1 ? "" : "s"}`}
              </p>
            </div>
          </div>
          <div
            className={cn(
              "flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 sm:px-5",
              DAY_RULE,
            )}
          >
            <div
              className="flex flex-wrap gap-1.5"
              role="group"
              aria-label="Credit period"
            >
              {PERIOD_OPTIONS.map(({ id, label, hint }) => (
                <button
                  key={id}
                  type="button"
                  title={hint}
                  aria-pressed={period === id}
                  onClick={() => choosePeriod(id)}
                  className={periodChipClass(period === id)}
                >
                  {label}
                </button>
              ))}
            </div>
            <p className={cn("text-[12px]", DAY_MUTED)}>
              {periodLabel}
              {listLoading || periodSaleCount === 0
                ? null
                : ` · avg ${fmtKes(avgTab)}${
                    periodPeak && singleDay ? ` · peak ${periodPeak.label}` : ""
                  }`}
            </p>
          </div>
        </section>

        <div className={styles.theatre}>
            <div className={styles.spread}>
              <div className={styles.index}>
                <div className={styles.indexHead}>
                  <div>
                    <h2 className={styles.indexTitle}>Open tabs</h2>
                    <p className={styles.indexHint}>
                      {!canViewCustomers
                        ? "Needs customer access"
                        : tabsLoading
                          ? "Loading open tabs"
                          : filteredTabs.length === 0
                            ? query
                              ? "No open tabs match that search"
                              : "No outstanding balances"
                            : `Biggest first · ${fmtKes(totalOwed)}`}
                    </p>
                  </div>
                  {canViewCustomers ? (
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
                      aria-hidden
                    />
                    <input
                      className={styles.search}
                      placeholder="Receipt #, name, or phone"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      aria-label="Search open tabs, credit sales, and receipts"
                    />
                  </div>
                  ) : null}
                </div>
                {tabsLoading && canViewCustomers ? (
                  <LedgerSkeleton rows={8} />
                ) : (
                <ul aria-label="Open tabs">
                  {!canViewCustomers ? (
                    <li className={cn(styles.empty, styles.muted)}>
                      Open tabs need customer access.
                    </li>
                  ) : filteredTabs.length === 0 ? (
                    <li className={cn(styles.empty, styles.muted)}>
                      {query
                        ? "No names match that search."
                        : "No open tabs."}
                    </li>
                  ) : (
                    filteredTabs.map((tab) => {
                      const owed = toNum(tab.balanceOwed);
                      const active = tab.customerId === selectedId;
                      const phoneOk = isUsableStoredCustomerPhone(
                        tab.primaryPhone,
                      );
                      const suspended = Boolean(tab.creditSuspended);
                      return (
                        <li key={tab.customerId}>
                          <button
                            type="button"
                            aria-current={active ? "true" : undefined}
                            onClick={() => setSelectedId(tab.customerId)}
                            className={cn(
                              styles.nameRow,
                              active && styles.nameRowActive,
                            )}
                          >
                            <span className={styles.nameText}>
                              <span className={styles.nameLine}>
                                {tab.name}
                                {suspended ? (
                                  <span className={styles.badge}>Held</span>
                                ) : null}
                              </span>
                              <span
                                className={cn(
                                  styles.nameMeta,
                                  !phoneOk && styles.phoneBad,
                                )}
                              >
                                {tab.primaryPhone?.trim() || "No phone"}
                              </span>
                            </span>
                            <span className={styles.nameOwed}>
                              {fmtKes(owed)}
                            </span>
                          </button>
                        </li>
                      );
                    })
                  )}
                </ul>
                )}
              </div>

              <div className={styles.page}>
                {selectedTab ? (
                  <SelectedTabWorkspace
                    key={selectedTab.customerId}
                    tab={selectedTab}
                    fmtKes={fmtKes}
                    canRemind={canRemind}
                    canManageCustomers={canManageCustomers}
                    canReviewPaymentClaims={canReviewPaymentClaims}
                    selectedCharges={selectedCharges}
                    historyNonce={historyNonce}
                    onOpenSlip={showSlip}
                    onPaymentChanged={(customerId) =>
                      void handlePaymentChanged(customerId)
                    }
                    onPaymentFeedback={(kind, text) =>
                      setFeedback({ kind, text })
                    }
                    onOpenSaleSlip={(saleId, when, extras) =>
                      void openSaleSlip(saleId, when, extras)
                    }
                    onRemindResult={({ ok, text }) =>
                      setFeedback({ kind: ok ? "success" : "error", text })
                    }
                    onMarkPaid={() => {
                      setFeedback(null);
                      setPayTarget(selectedTab);
                    }}
                    onPrintCard={() =>
                      setCardCustomer({
                        id: selectedTab.customerId,
                        name: selectedTab.name,
                        phone: selectedTab.primaryPhone,
                      })
                    }
                    onEditCustomer={() =>
                      setEditCustomerId(selectedTab.customerId)
                    }
                    onCreditSuspended={(customerId, creditSuspended) => {
                      setOpenTabs((prev) =>
                        prev.map((row) =>
                          row.customerId === customerId
                            ? { ...row, creditSuspended }
                            : row,
                        ),
                      );
                      setFeedback({
                        kind: "success",
                        text: creditSuspended
                          ? "Tab suspended. They cannot take more credit."
                          : "Tab restored. They can take credit again.",
                      });
                    }}
                    onSuspendError={(text) =>
                      setFeedback({ kind: "error", text })
                    }
                  />
                ) : workspaceLoading ? (
                  <div className="p-4 sm:p-5 lg:p-6">
                    <p className="sr-only">Loading the selected tab…</p>
                    <div aria-hidden>
                      <div className="h-8 w-56 max-w-full animate-pulse rounded-[2px] bg-[color-mix(in_srgb,var(--op-ink,#121A16)_9%,transparent)]" />
                      <div className="mt-3 h-4 w-36 max-w-full animate-pulse rounded-[2px] bg-[color-mix(in_srgb,var(--op-ink,#121A16)_6%,transparent)]" />
                      <div
                        className={cn(
                          "mt-5 grid grid-cols-3 gap-4 border-y py-3",
                          DAY_RULE,
                        )}
                      >
                        {[0, 1, 2].map((i) => (
                          <div key={i}>
                            <div className="h-2.5 w-16 animate-pulse rounded-[2px] bg-[color-mix(in_srgb,var(--op-ink,#121A16)_7%,transparent)]" />
                            <div className="mt-2 h-5 w-24 max-w-full animate-pulse rounded-[2px] bg-[color-mix(in_srgb,var(--op-ink,#121A16)_8%,transparent)]" />
                          </div>
                        ))}
                      </div>
                      <div className="mt-4 flex flex-wrap gap-2">
                        {[0, 1, 2, 3].map((i) => (
                          <div
                            key={i}
                            className="h-9 w-24 animate-pulse rounded-[2px] bg-[color-mix(in_srgb,var(--op-ink,#121A16)_7%,transparent)]"
                          />
                        ))}
                      </div>
                      <div className="mt-6">
                        <LedgerSkeleton rows={4} />
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="flex min-h-[22rem] flex-col items-center justify-center px-6 py-14 text-center">
                    <div
                      className={cn(
                        "flex size-12 items-center justify-center rounded-[2px] border bg-[var(--op-bg,#F4F1EA)]",
                        DAY_RULE,
                        DAY_MUTED,
                      )}
                    >
                      <CreditCard className="size-5" aria-hidden />
                    </div>
                    <h2 className="mt-4 font-serif text-[2rem] font-semibold leading-none text-[var(--op-ink,#121A16)]">
                      {!canViewCustomers
                        ? "Open tabs need customer access."
                        : openTabCount === 0
                          ? "Everyone is settled."
                          : "Pick a name to open their tab."}
                    </h2>
                    <p
                      className={cn(
                        "mx-auto mt-2 max-w-md text-[13px] leading-relaxed",
                        DAY_MUTED,
                      )}
                    >
                      {!canViewCustomers
                        ? "Ask an admin if you should see customer tabs and balances."
                        : openTabCount === 0
                          ? "There are no outstanding balances right now."
                          : "Choose a customer from the list to see their history, balance, and reminders."}
                    </p>
                  </div>
                )}
              </div>
            </div>

        <div className={styles.daySheet}>
          <div className={styles.dayCol}>
            <div className={styles.dayHead}>
              <h2 className={styles.dayTitle}>Charged this period</h2>
              <p className={styles.dayHint}>
                {listLoading
                  ? "Loading sales"
                  : `${sortedCharges.length} sale${sortedCharges.length === 1 ? "" : "s"}`}
              </p>
              {canViewCustomers ? null : (
                <div className="relative mt-2 max-w-xs">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-neutral-400"
                    aria-hidden
                  />
                  <input
                    className={styles.search}
                    placeholder="Receipt #, name, or till"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    aria-label="Search credit sales by receipt, name, or till"
                  />
                </div>
              )}
            </div>
            {receiptLookup.receiptNo != null ? (
              <ReceiptLookupBanner
                receiptNo={receiptLookup.receiptNo}
                sale={receiptLookup.sale}
                loading={receiptLookup.loading}
                notFound={receiptLookup.notFound}
                onOpen={(sale) => {
                  void openSaleSlip(sale.id, "Receipt", {
                    cashierName: sale.soldByName?.trim() || undefined,
                    tabAmount: toNum(sale.grandTotal),
                  });
                }}
              />
            ) : null}
            {listLoading ? (
              <LedgerSkeleton rows={6} />
            ) : sortedCharges.length === 0 ? (
              <p className={cn(styles.empty, styles.muted)}>
                {query
                  ? "No credit sales match that search."
                  : `No credit sales for ${periodLabel}.`}
              </p>
            ) : (
              <ul className={styles.dayList}>
                {sortedCharges.map((row) => {
                  const amount = toNum(row.amount);
                  const name = row.customerName?.trim() || "Walk-in / unnamed";
                  const linked = Boolean(
                    selectedTab && nameKey(name) === nameKey(selectedTab.name),
                  );
                  return (
                    <li key={row.paymentId || `${row.saleId}-${row.sortOrder}`}>
                      <div
                        className={cn(
                          styles.dayRow,
                          linked && styles.dayRowLinked,
                          "items-center",
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            selectTabByName(name);
                            void openSaleSlip(
                              row.saleId,
                              fmtDayTime(row.soldAt, false),
                              {
                                customerName: name,
                                cashierName:
                                  row.cashierName?.trim() || undefined,
                                tabAmount: amount,
                              },
                            );
                          }}
                          className="flex min-w-0 flex-1 items-start gap-2 text-left sm:gap-3"
                        >
                          <p className={styles.dayWhen}>
                            {fmtDayTime(row.soldAt, singleDay)}
                          </p>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm">{name}</p>
                            <p className={cn(styles.muted, "truncate text-xs")}>
                              {[
                                row.cashierName?.trim() || "Till",
                                row.receiptNo != null
                                  ? `#${row.receiptNo}`
                                  : null,
                                toNum(row.saleGrandTotal) > amount
                                  ? `sale ${fmtKes(toNum(row.saleGrandTotal))}`
                                  : null,
                              ]
                                .filter(Boolean)
                                .join(", ")}
                            </p>
                          </div>
                          <p className={styles.nameOwed}>{fmtKes(amount)}</p>
                        </button>
                        <SaleReceiptActions
                          saleId={row.saleId}
                          receiptLabel={
                            row.receiptNo != null
                              ? String(row.receiptNo)
                              : undefined
                          }
                          showPdf={false}
                          buttonClassName="h-11 px-2 sm:h-8 max-[379px]:w-10 max-[379px]:px-0 max-[379px]:text-[0px]"
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className={styles.dayCol}>
            <div className={styles.dayHead}>
              <h2 className={styles.dayTitle}>Who paid</h2>
              <p className={styles.dayHint}>
                {summaryLoading && summary == null
                  ? "Loading collections"
                  : collections.length === 0
                    ? "Money that came back this period"
                    : `${collections.length} collection${collections.length === 1 ? "" : "s"} · tap to reverse`}
              </p>
            </div>
            {summaryLoading && summary == null ? (
              <LedgerSkeleton rows={4} />
            ) : collections.length === 0 ? (
              <p className={cn(styles.empty, styles.muted)}>
                {query
                  ? "No collections match that search."
                  : "Nobody has paid this period."}
              </p>
            ) : (
              <ul className={styles.dayList}>
                {collections.map((row) => {
                  const amount = toNum(row.amount);
                  const linked = selectedTab?.customerId === row.customerId;
                  const when = fmtDayTime(row.paidAt, false);
                  return (
                    <li key={row.id}>
                      <button
                        type="button"
                        onClick={() => {
                          if (
                            openTabs.some(
                              (tab) => tab.customerId === row.customerId,
                            )
                          ) {
                            setSelectedId(row.customerId);
                          }
                          showSlip({
                            kind: "payment",
                            heading: "Collected",
                            when,
                            customerName: row.name,
                            customerId: row.customerId,
                            paidAt: row.paidAt,
                            amount,
                          });
                        }}
                        className={cn(
                          styles.dayRow,
                          linked && styles.dayRowLinked,
                        )}
                      >
                        <time className={styles.paidWhen} dateTime={row.paidAt}>
                          {when}
                        </time>
                        <span className="min-w-0 flex-1">
                          <span className={styles.paidName}>{row.name}</span>
                        </span>
                        <span className={styles.paidAmt}>{fmtKes(amount)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            <p className={styles.foot}>
              Remind sends WhatsApp or SMS with a pay link. Mark paid when cash
              or M-Pesa lands. Tap a collection to reverse or correct it.
              {canReviewPaymentClaims ? (
                <>
                  {" "}
                  <Link href={APP_ROUTES.creditsPaymentClaims}>
                    Review pending claims
                  </Link>
                  .
                </>
              ) : null}{" "}
              <Link
                href={APP_ROUTES.paymentsDayLedger}
                className="inline-flex items-center gap-0.5"
              >
                Day ledger
                <ArrowRight className="size-3" aria-hidden />
              </Link>
            </p>
          </div>
        </div>
        </div>
      </section>

      <MarkPaidDialog
        open={payTarget != null}
        onOpenChange={(open) => {
          if (!open) setPayTarget(null);
        }}
        customer={payTarget}
        onPaid={(customerId, balanceOwed) => {
          setOpenTabs((prev) => {
            if (balanceOwed <= 0.001) {
              return prev.filter((row) => row.customerId !== customerId);
            }
            return prev.map((row) =>
              row.customerId === customerId ? { ...row, balanceOwed } : row,
            );
          });
          void loadSummary();
          setFeedback({
            kind: "success",
            text:
              balanceOwed <= 0.001
                ? "Tab cleared. Marked as paid in full."
                : `Partial payment recorded. ${fmtKes(balanceOwed)} still owed.`,
          });
        }}
      />

      <CreditTicketDrawer
        slip={slip}
        loading={slipLoading}
        error={slipError}
        fmtKes={fmtKes}
        canReviewPaymentClaims={canReviewPaymentClaims}
        onOpenChange={closeSlip}
        onPaymentChanged={(customerId) => void handlePaymentChanged(customerId)}
        onFeedback={(kind, text) => setFeedback({ kind, text })}
      />

      <LoyaltyCardPreview
        customer={cardCustomer}
        open={cardCustomer != null}
        onOpenChange={(next) => {
          if (!next) setCardCustomer(null);
        }}
      />

      <CustomerDetailDrawer
        open={editCustomerId != null}
        onOpenChange={(open) => {
          if (!open) setEditCustomerId(null);
        }}
        customerId={editCustomerId}
        canEdit={canManageCustomers}
        canRemind={canRemind}
        startInEditMode
        onCustomerUpdated={(next: CustomerRecord) => {
          const primary = customerPrimaryPhone(next.phones);
          setOpenTabs((prev) =>
            prev.map((row) =>
              row.customerId === next.id
                ? {
                    ...row,
                    name: next.name,
                    primaryPhone: primary ?? row.primaryPhone,
                    creditSuspended: Boolean(next.credit.creditSuspended),
                  }
                : row,
            ),
          );
          setFeedback({
            kind: "success",
            text: `${next.name} updated.`,
          });
        }}
      />
    </div>
  );
}

function isTabCreditKind(kind: string): boolean {
  return kind.startsWith("credit_");
}

function creditLineLabel(kind: string, memo: string): string {
  switch (kind) {
    case "credit_debt":
      return "Charged";
    case "credit_payment":
      return "Paid";
    case "credit_payment_reversal":
      return "Payment reversed";
    case "credit_adjustment":
      return "Adjusted";
    default:
      return memo.trim() || kind.replaceAll("_", " ");
  }
}

function isPaymentLine(kind: string): boolean {
  return kind === "credit_payment";
}

function SelectedTabWorkspace({
  tab,
  fmtKes,
  canRemind,
  canManageCustomers,
  canReviewPaymentClaims,
  selectedCharges,
  historyNonce,
  onOpenSlip,
  onOpenSaleSlip,
  onRemindResult,
  onMarkPaid,
  onPrintCard,
  onEditCustomer,
  onCreditSuspended,
  onSuspendError,
  onPaymentChanged,
  onPaymentFeedback,
}: {
  tab: OutstandingTabRowRecord;
  fmtKes: (n: number) => string;
  canRemind: boolean;
  canManageCustomers: boolean;
  canReviewPaymentClaims: boolean;
  selectedCharges: PaymentLedgerRow[];
  historyNonce: number;
  onOpenSlip: (slip: CreditSlip) => void;
  onOpenSaleSlip: (
    saleId: string,
    when: string,
    extras?: {
      customerName?: string;
      cashierName?: string;
      tabAmount?: number;
    },
  ) => void;
  onRemindResult: (result: { ok: boolean; text: string }) => void;
  onMarkPaid: () => void;
  onPrintCard: () => void;
  onEditCustomer: () => void;
  onCreditSuspended: (customerId: string, creditSuspended: boolean) => void;
  onSuspendError: (text: string) => void;
  onPaymentChanged: (customerId: string) => void;
  onPaymentFeedback: (kind: "success" | "error", text: string) => void;
}) {
  const owed = toNum(tab.balanceOwed);
  const phoneOk = isUsableStoredCustomerPhone(tab.primaryPhone);
  const chargeTotal = selectedCharges.reduce(
    (sum, row) => sum + toNum(row.amount),
    0,
  );
  const [statement, setStatement] = useState<CreditStatementRecord | null>(
    null,
  );
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [purchases, setPurchases] = useState<TabPurchaseRowRecord[]>([]);
  const [suspendBusy, setSuspendBusy] = useState(false);
  const [payCharge, setPayCharge] = useState<CreditStatementLineRecord | null>(
    null,
  );
  const [pendingChargeId, setPendingChargeId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setHistoryLoading(true);
    setHistoryError(null);
    setStatement(null);
    setPurchases([]);
    void Promise.all([
      fetchCustomerCreditStatement(tab.customerId),
      fetchCustomerTabPurchases(tab.customerId, { offset: 0, limit: 80 }).catch(
        () => ({ rows: [] as TabPurchaseRowRecord[] }),
      ),
    ])
      .then(([next, page]) => {
        if (cancelled) return;
        setStatement(next);
        setPurchases(page.rows);
      })
      .catch((e) => {
        if (!cancelled) {
          setHistoryError(
            e instanceof Error ? e.message : "Could not load credit history.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setHistoryLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [tab.customerId, historyNonce]);

  const suspended = Boolean(statement?.creditSuspended ?? tab.creditSuspended);
  const tabLines = useMemo(() => {
    const lines = (statement?.lines ?? []).filter((line) =>
      isTabCreditKind(line.kind),
    );
    return [...lines].reverse();
  }, [statement]);
  const purchaseByLine = useMemo(
    () => assignPurchasesToLines(tabLines, purchases),
    [tabLines, purchases],
  );
  const totalCharged = toNum(statement?.totalCharged);
  const totalPaid = toNum(statement?.totalPaid);
  const latestPayment = latestReversibleTabPayment(statement?.lines ?? []);

  const toggleSuspend = async (next: boolean) => {
    setSuspendBusy(true);
    try {
      const updated = await patchCustomer(tab.customerId, {
        creditSuspended: next,
      });
      setStatement((prev) =>
        prev
          ? {
              ...prev,
              creditSuspended: Boolean(updated.credit.creditSuspended),
            }
          : prev,
      );
      onCreditSuspended(
        tab.customerId,
        Boolean(updated.credit.creditSuspended),
      );
    } catch (e) {
      onSuspendError(
        e instanceof Error ? e.message : "Could not update this tab.",
      );
    } finally {
      setSuspendBusy(false);
    }
  };

  const markChargePending = (line: CreditStatementLineRecord) => {
    if (!line.id || pendingChargeId) return;
    showConfirmModal({
      id: `charge-pending-${line.id}`,
      title: "Mark this charge pending?",
      description: `This reverses the ${fmtKes(
        toNum(line.debit),
      )} payment recorded when you marked it paid. ${tab.name}'s tab goes back up by that amount.`,
      confirmLabel: "Mark pending",
      confirmVariant: "destructive",
      onConfirm: () => {
        setPendingChargeId(line.id!);
        void markCreditChargePending(line.id!)
          .then((result) => {
            onPaymentFeedback(
              "success",
              `Charge marked pending. ${fmtKes(toNum(result.balanceOwed))} owed.`,
            );
            onPaymentChanged(tab.customerId);
          })
          .catch((e) => {
            onPaymentFeedback(
              "error",
              e instanceof Error
                ? e.message
                : "Could not mark this charge pending.",
            );
          })
          .finally(() => setPendingChargeId(null));
      },
    });
  };

  return (
    <div className={cn("flex h-full flex-col", styles.pageTurn)}>
      <div className={styles.personHead}>
        <div className="min-w-0">
          {canManageCustomers ? (
            <button
              type="button"
              onClick={onEditCustomer}
              className={cn(styles.personName, "text-left hover:underline")}
              title="Edit name, phone, and notes"
            >
              {tab.name}
            </button>
          ) : (
            <Link
              href={`${APP_ROUTES.customers}/${encodeURIComponent(tab.customerId)}`}
              className={styles.personName}
            >
              {tab.name}
            </Link>
          )}
          <button
            type="button"
            disabled={!canManageCustomers}
            onClick={canManageCustomers ? onEditCustomer : undefined}
            className={cn(
              styles.personPhone,
              "mt-1 text-left text-sm",
              phoneOk ? styles.muted : styles.phoneBad,
              canManageCustomers && "hover:underline",
            )}
            title={
              canManageCustomers ? "Edit phone number" : undefined
            }
          >
            {tab.primaryPhone?.trim() || "No phone on file"}
          </button>
          <CustomerPhoneFlag phone={tab.primaryPhone} />
          {suspended ? (
            <p className={styles.suspendedNote}>
              Tab held — they cannot take more credit.
            </p>
          ) : null}
        </div>
        <p className={styles.personOwed}>{fmtKes(owed)}</p>
      </div>

      <dl className={styles.tally}>
        <div>
          <dt>Charged</dt>
          <dd>{historyLoading ? " " : fmtKes(totalCharged)}</dd>
        </div>
        <div>
          <dt>Paid</dt>
          <dd className={styles.paid}>
            {historyLoading ? " " : fmtKes(totalPaid)}
          </dd>
        </div>
        <div>
          <dt>Still owed</dt>
          <dd className={styles.nameOwed}>{fmtKes(owed)}</dd>
        </div>
      </dl>

      <div className={styles.actions}>
        {canManageCustomers ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="rounded-none shadow-none"
            onClick={onEditCustomer}
          >
            <Pencil className="size-3.5" aria-hidden />
            Edit
          </Button>
        ) : null}
        {canReviewPaymentClaims ? (
        <Button type="button" size="sm" className="rounded-none shadow-none" onClick={onMarkPaid}>
            Mark paid
          </Button>
        ) : null}
        {canReviewPaymentClaims && latestPayment ? (
          <TabPaymentActions
            customerId={tab.customerId}
            paymentAmount={latestPayment.amount}
            paymentAt={latestPayment.at}
            onChanged={() => onPaymentChanged(tab.customerId)}
            onFeedback={onPaymentFeedback}
          />
        ) : null}
        {canRemind ? (
          <RemindPaymentButtons
            customerId={tab.customerId}
            disabled={!phoneOk}
            onResult={onRemindResult}
          />
        ) : null}
        <Button type="button" size="sm" variant="ghost" onClick={onPrintCard}>
          <IdCard className="size-3.5" aria-hidden />
          Print card
        </Button>
        {canManageCustomers ? (
          suspended ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={suspendBusy}
              onClick={() => void toggleSuspend(false)}
            >
              Restore credit
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={suspendBusy}
              onClick={() =>
                showConfirmModal({
                  id: `suspend-credit-${tab.customerId}`,
                  title: "Suspend credit?",
                  description: `Stop ${tab.name} from taking more on tab? The balance stays until they pay.`,
                  confirmLabel: "Suspend tab",
                  onConfirm: () => toggleSuspend(true),
                })
              }
            >
              <Ban className="size-3.5" aria-hidden />
              Suspend credit
            </Button>
          )
        ) : null}
        {!canReviewPaymentClaims && !canRemind && !canManageCustomers ? (
          <p className={cn(styles.muted, "text-xs")}>
            Need claims review or messaging permission to clear or remind.
          </p>
        ) : null}
      </div>


      <div className={styles.ledger}>
        <div className={styles.ledgerTop}>
          <h3 className={styles.ledgerTitle}>History</h3>
          <p className={styles.ledgerHint}>
            {selectedCharges.length > 0
              ? `This period: ${selectedCharges.length} sale${
                  selectedCharges.length === 1 ? "" : "s"
                }, ${fmtKes(chargeTotal)}. Tap a row for the slip.`
              : "Tap a row for the slip. Mark a charge paid when its money lands."}
          </p>
        </div>
        <div className={styles.ledgerHead}>
          <span>Entry</span>
          <span>Kind</span>
          <span>Amount</span>
        </div>
        {historyLoading ? (
          <LedgerSkeleton rows={4} />
        ) : historyError ? (
          <p className="mt-2 text-sm text-destructive">{historyError}</p>
        ) : tabLines.length === 0 ? (
          <p className={cn(styles.muted, "mt-2 text-sm")}>
            No charges or payments on file yet.
          </p>
        ) : (
          <ul className={styles.ledgerBody}>
            {tabLines.map((line, index) => (
              <CreditHistoryRow
                key={`${line.at}-${line.kind}-${index}`}
                line={line}
                purchase={purchaseByLine.get(index) ?? null}
                fmtKes={fmtKes}
                canSettle={canReviewPaymentClaims}
                settling={pendingChargeId === line.id}
                onMarkPaid={() => {
                  if (line.id) setPayCharge(line);
                }}
                onMarkPending={() => markChargePending(line)}
                onOpen={() => {
                  const purchase = purchaseByLine.get(index);
                  if (purchase) {
                    onOpenSlip(
                      slipFromPurchase(
                        purchase,
                        (iso) => fmtDayTime(iso, false),
                        tab.name,
                      ),
                    );
                    return;
                  }
                  if (isPaymentLine(line.kind)) {
                    onOpenSlip({
                      kind: "payment",
                      heading: "Collected",
                      when: fmtDayTime(line.at, false),
                      customerName: tab.name,
                      customerId: tab.customerId,
                      paidAt: line.at,
                      amount: toNum(line.credit) || toNum(line.debit),
                      note: creditLineLabel(line.kind, line.memo),
                    });
                    return;
                  }
                  const match = selectedCharges.find((row) => {
                    const dt = Math.abs(
                      new Date(row.soldAt).getTime() -
                        new Date(line.at).getTime(),
                    );
                    return (
                      dt < 15 * 60 * 1000 &&
                      Math.abs(toNum(row.amount) - toNum(line.debit)) < 0.05
                    );
                  });
                  if (match) {
                    onOpenSaleSlip(
                      match.saleId,
                      fmtDayTime(match.soldAt, false),
                      {
                        customerName: tab.name,
                        cashierName: match.cashierName?.trim() || undefined,
                        tabAmount: toNum(match.amount),
                      },
                    );
                    return;
                  }
                  onOpenSlip({
                    kind: "items",
                    heading: creditLineLabel(line.kind, line.memo),
                    when: fmtDayTime(line.at, false),
                    customerName: tab.name,
                    lines: [],
                    grandTotal: toNum(line.debit) || toNum(line.credit),
                    tabAmount: toNum(line.debit) || undefined,
                  });
                }}
              />
            ))}
          </ul>
        )}
      </div>
      <ChargePaidDialog
        open={payCharge != null}
        onOpenChange={(open) => {
          if (!open) setPayCharge(null);
        }}
        charge={payCharge}
        customerName={tab.name}
        onPaid={(result) => {
          setPayCharge(null);
          onPaymentChanged(tab.customerId);
          onPaymentFeedback(
            "success",
            `Charge marked paid. ${fmtKes(toNum(result.balanceOwed))} still owed.`,
          );
        }}
      />
    </div>
  );
}

function CreditHistoryRow({
  line,
  purchase,
  fmtKes,
  onOpen,
  canSettle,
  settling,
  onMarkPaid,
  onMarkPending,
}: {
  line: CreditStatementLineRecord;
  purchase: TabPurchaseRowRecord | null;
  fmtKes: (n: number) => string;
  onOpen: () => void;
  canSettle: boolean;
  settling: boolean;
  onMarkPaid: () => void;
  onMarkPending: () => void;
}) {
  const debit = toNum(line.debit);
  const credit = toNum(line.credit);
  const paid = isPaymentLine(line.kind);
  const amount = paid || credit > 0 ? credit : debit;
  const isCharge = line.kind === "credit_debt";
  const settled = isCharge && line.settled === true;
  const canToggle = isCharge && Boolean(line.id) && canSettle;
  const itemHint =
    purchase && purchase.lines.length > 0
      ? purchase.lines
          .slice(0, 2)
          .map((l) => l.itemName)
          .join(", ") + (purchase.lines.length > 2 ? "…" : "")
      : null;
  return (
    <li className={styles.ledgerItem}>
      <button type="button" className={styles.ledgerRow} onClick={onOpen}>
        <span className={styles.ledgerWhen}>
          {fmtDayTime(line.at, false)}
          {itemHint ? (
            <span
              className={cn(styles.muted, "mt-0.5 block truncate text-[11px]")}
            >
              {itemHint}
            </span>
          ) : null}
        </span>
        <span className={styles.ledgerKind}>
          {creditLineLabel(line.kind, line.memo)}
        </span>
        <span className={cn(styles.ledgerAmt, paid && styles.paid)}>
          {paid ? "−" : "+"}
          {fmtKes(amount)}
        </span>
      </button>
      {isCharge ? (
        <div className={styles.chargeSide}>
          <span
            className={cn(
              styles.chargePill,
              settled ? styles.chargePillPaid : styles.chargePillPending,
            )}
          >
            {settled ? "Paid" : "Pending"}
          </span>
          {canToggle ? (
            <button
              type="button"
              className={styles.chargeAction}
              disabled={settling}
              title={
                settled
                  ? "Reverses the payment recorded for this charge and adds it back to the tab."
                  : "Records a cash or M-Pesa payment for this charge."
              }
              aria-label={
                settled
                  ? `Mark the ${fmtKes(amount)} charge pending`
                  : `Mark the ${fmtKes(amount)} charge paid`
              }
              onClick={settled ? onMarkPending : onMarkPaid}
            >
              {settling ? "…" : settled ? "Mark pending" : "Mark paid"}
            </button>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}
