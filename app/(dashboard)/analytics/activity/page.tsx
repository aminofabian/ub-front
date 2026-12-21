"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ClipboardList,
  ChevronDown,
  Crown,
  Gauge,
  PackageSearch,
  RefreshCw,
  Search,
  ShoppingCart,
} from "lucide-react";

import { useDashboard } from "@/components/dashboard-provider";
import {
  useSessionItemType,
  useSyncBranchFilter,
} from "@/hooks/use-session-scope";
import {
  DashboardLoading,
  DashboardFeedback,
} from "@/components/dashboard-page-ui";
import { ActiveScopeSubtitle } from "@/components/active-scope-subtitle";
import { cn } from "@/lib/utils";
import { textMatchesQuery } from "@/lib/text-search";
import {
  ANALYTICS_PRESET_LABELS,
  type DatePreset,
  formatDateRangeLabel,
  presetRange,
} from "@/lib/analytics-date-range";
import {
  fetchBranches,
  fetchItemActivity,
  fetchItemVelocity,
  fetchRecentSales,
  postStockTakeStart,
  type BranchRecord,
  type ItemActivityResponse,
  type ItemVelocityRow,
  type RecentSaleRow,
} from "@/lib/api";
import { Button } from "@/components/ui/button";
import {
  ActivityVelocityBoard,
  type VelocitySortKey,
} from "@/components/analytics/activity-velocity-board";
import { ActivityItemStory } from "@/components/analytics/activity-item-story";
import boardStyles from "@/components/sales/best-sellers-page.module.css";

type ActivityView = "velocity" | "story" | "lines";

function formatMoney(
  n: number | string | null | undefined,
  currency = "",
): string {
  const val = n == null ? 0 : typeof n === "number" ? n : Number(n);
  const num = val.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return currency ? `${currency} ${num}` : num;
}

function toNum(n: number | string | null | undefined): number {
  if (n == null) return 0;
  return typeof n === "number" ? n : Number(n);
}

function formatQty(n: number | string | null | undefined): string {
  const v = toNum(n);
  if (Number.isInteger(v)) return v.toLocaleString("en-KE");
  return v.toLocaleString("en-KE", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

function formatMoneyCompact(n: number | string | null | undefined): string {
  const v = toNum(n);
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(1)}K`;
  return v.toLocaleString("en-KE", { maximumFractionDigits: 0 });
}

const VOIDED_SALE_STATUS = "voided";
const ACTIVITY_LINK =
  "inline-flex h-11 items-center whitespace-nowrap text-[12.5px] font-medium text-[var(--op-muted)] underline-offset-4 transition-colors hover:text-[var(--op-ink)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--op-accent)] sm:h-auto";
const ACTIVITY_TOOL_BTN =
  "inline-flex h-11 items-center justify-center gap-1.5 rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-surface)] px-3 text-[12.5px] font-medium text-[var(--op-ink)] transition-colors hover:bg-[var(--op-bg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--op-accent)] disabled:cursor-not-allowed disabled:opacity-50 sm:h-10";

function saleWasVoided(status: string): boolean {
  return status === VOIDED_SALE_STATUS;
}

function ActivityStat({
  label,
  value,
  hint,
  warn,
}: {
  label: string;
  value: string;
  hint: string;
  warn?: boolean;
}) {
  return (
    <article className="min-w-0 bg-[var(--op-surface)] px-4 py-4 sm:px-5">
      <p className="text-[10px] font-semibold uppercase leading-snug tracking-[0.12em] text-[var(--op-muted)]">
        {label}
      </p>
      <p
        className={cn(
          "mt-2 break-words text-[clamp(1.25rem,5.6vw,1.9rem)] font-semibold leading-none tracking-[-0.03em] tabular-nums",
          warn ? "text-[var(--op-highlight)]" : "text-[var(--op-ink)]",
        )}
      >
        {value}
      </p>
      <p className="mt-1.5 text-[12px] leading-snug text-[var(--op-muted)]">
        {hint}
      </p>
    </article>
  );
}

function SectionCard({
  title,
  children,
  action,
  bodyClassName,
}: {
  title: string;
  icon?: ComponentType<{ className?: string }>;
  children: ReactNode;
  className?: string;
  action?: ReactNode;
  bodyClassName?: string;
}) {
  return (
    <section className="overflow-hidden rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-surface)]">
      <div className="flex flex-wrap items-end justify-between gap-2 border-b border-[var(--op-rule)] px-4 py-4 sm:px-5">
        <h2 className="font-serif text-[1.4rem] font-semibold leading-none tracking-[-0.02em] text-[var(--op-ink)]">
          {title}
        </h2>
        {action}
      </div>
      <div className={cn("p-4 sm:p-5", bodyClassName)}>{children}</div>
    </section>
  );
}

const VIEW_TABS: {
  id: ActivityView;
  label: string;
  short: string;
  icon: ComponentType<{ className?: string }>;
}[] = [
  { id: "velocity", label: "Sold by period", short: "Sold", icon: Gauge },
  { id: "story", label: "Item story", short: "Story", icon: PackageSearch },
  { id: "lines", label: "Sale lines", short: "Lines", icon: ShoppingCart },
];

export default function AnalyticsActivityPage() {
  const { setBranchId: setHeaderBranchId } = useDashboard();
  const { itemTypeId: headerItemTypeId } = useSessionItemType();
  const router = useRouter();
  const searchParams = useSearchParams();
  const itemFromUrl = searchParams.get("item")?.trim() || "";

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<ActivityView>(
    itemFromUrl ? "story" : "velocity",
  );
  const [preset, setPreset] = useState<DatePreset>("today");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [branchId, setBranchId] = useState("");
  const [branches, setBranches] = useState<BranchRecord[]>([]);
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
  const [refreshing, setRefreshing] = useState(false);
  const [recentSales, setRecentSales] = useState<RecentSaleRow[]>([]);
  const [velocityRows, setVelocityRows] = useState<ItemVelocityRow[]>([]);
  const [saleSearch, setSaleSearch] = useState("");
  const [velocitySearch, setVelocitySearch] = useState("");
  const [sortKey, setSortKey] = useState<VelocitySortKey>("todayQty");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [selectedItemId, setSelectedItemId] = useState<string | null>(
    itemFromUrl || null,
  );
  const [itemActivity, setItemActivity] = useState<ItemActivityResponse | null>(
    null,
  );
  const [itemLoading, setItemLoading] = useState(false);
  const [itemError, setItemError] = useState<string | null>(null);

  const [selectedItemIds, setSelectedItemIds] = useState<Set<string>>(
    new Set(),
  );
  const [showStockTakeDialog, setShowStockTakeDialog] = useState(false);
  const [stockTakeBranchId, setStockTakeBranchId] = useState("");
  const [stockTakeNotes, setStockTakeNotes] = useState("");
  const [stockTakeLoading, setStockTakeLoading] = useState(false);
  const [stockTakeMessage, setStockTakeMessage] = useState("");

  const dateRange = useMemo(() => {
    if (preset === "custom") {
      if (!customFrom || !customTo) return null;
      return { from: customFrom, to: customTo };
    }
    return presetRange(preset);
  }, [preset, customFrom, customTo]);

  const activeRangeSummary = useMemo(() => {
    if (!dateRange) {
      return preset === "custom"
        ? "Choose a start and end date, then data will load."
        : "";
    }
    return formatDateRangeLabel(dateRange.from, dateRange.to);
  }, [dateRange, preset]);

  const syncItemInUrl = useCallback(
    (itemId: string | null) => {
      const params = new URLSearchParams(searchParams.toString());
      if (itemId) params.set("item", itemId);
      else params.delete("item");
      const qs = params.toString();
      router.replace(qs ? `/analytics/activity?${qs}` : "/analytics/activity", {
        scroll: false,
      });
    },
    [router, searchParams],
  );

  const openItemStory = useCallback(
    (itemId: string) => {
      setSelectedItemId(itemId);
      setView("story");
      syncItemInUrl(itemId);
    },
    [syncItemInUrl],
  );

  const onSort = useCallback((key: VelocitySortKey) => {
    setSortKey((prev) => {
      if (prev === key) {
        setSortDir((d) => (d === "asc" ? "desc" : "asc"));
        return prev;
      }
      setSortDir(key === "itemName" ? "asc" : "desc");
      return key;
    });
  }, []);

  const patchVelocityRow = useCallback(
    (itemId: string, patch: Partial<ItemVelocityRow>) => {
      setVelocityRows((rows) =>
        rows.map((row) => (row.itemId === itemId ? { ...row, ...patch } : row)),
      );
      setItemActivity((prev) => {
        if (!prev || prev.summary.itemId !== itemId) return prev;
        return {
          ...prev,
          summary: {
            ...prev.summary,
            ...(patch.currentStock !== undefined
              ? { currentStock: patch.currentStock }
              : {}),
            ...(patch.buyingPrice !== undefined
              ? { buyingPrice: patch.buyingPrice }
              : {}),
            ...(patch.sellingPrice !== undefined
              ? { sellingPrice: patch.sellingPrice }
              : {}),
            ...(patch.imageKey !== undefined
              ? { imageKey: patch.imageKey }
              : {}),
          },
        };
      });
    },
    [],
  );

  const patchItemSummary = useCallback(
    (itemId: string, patch: Partial<ItemActivityResponse["summary"]>) => {
      setItemActivity((prev) => {
        if (!prev || prev.summary.itemId !== itemId) return prev;
        return { ...prev, summary: { ...prev.summary, ...patch } };
      });
      setVelocityRows((rows) =>
        rows.map((row) => {
          if (row.itemId !== itemId) return row;
          return {
            ...row,
            ...(patch.currentStock !== undefined
              ? { currentStock: patch.currentStock }
              : {}),
            ...(patch.buyingPrice !== undefined
              ? { buyingPrice: patch.buyingPrice }
              : {}),
            ...(patch.sellingPrice !== undefined
              ? { sellingPrice: patch.sellingPrice }
              : {}),
            ...(patch.imageKey !== undefined
              ? { imageKey: patch.imageKey }
              : {}),
          };
        }),
      );
    },
    [],
  );

  const load = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const [branchList] = await Promise.all([fetchBranches()]);
      setBranches(branchList);

      const branchFilter = branchId || undefined;
      const typeFilter = headerItemTypeId?.trim() || undefined;

      const velocityPromise = fetchItemVelocity(
        branchFilter,
        typeFilter,
        200,
      ).catch(() => [] as ItemVelocityRow[]);

      const salesPromise =
        dateRange != null
          ? fetchRecentSales(
              dateRange.from,
              dateRange.to,
              branchFilter,
              typeFilter,
              view === "lines" && selectedItemId ? selectedItemId : undefined,
              undefined,
              true,
            ).catch(() => [] as RecentSaleRow[])
          : Promise.resolve([] as RecentSaleRow[]);

      const [velocityRes, salesRes] = await Promise.all([
        velocityPromise,
        salesPromise,
      ]);
      setVelocityRows(Array.isArray(velocityRes) ? velocityRes : []);
      setRecentSales(Array.isArray(salesRes) ? salesRes : []);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load activity data.",
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [dateRange, branchId, headerItemTypeId, view, selectedItemId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!selectedItemId) {
      setItemActivity(null);
      setItemError(null);
      return;
    }
    let cancelled = false;
    setItemLoading(true);
    setItemError(null);
    const branchFilter = branchId || undefined;
    fetchItemActivity(selectedItemId, { branchId: branchFilter })
      .then((res) => {
        if (!cancelled) setItemActivity(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setItemActivity(null);
          setItemError(
            err instanceof Error
              ? err.message
              : "Failed to load item activity.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setItemLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedItemId, branchId]);

  useEffect(() => {
    if (itemFromUrl && itemFromUrl !== selectedItemId) {
      setSelectedItemId(itemFromUrl);
      setView("story");
    }
  }, [itemFromUrl, selectedItemId]);

  const filteredSales = useMemo(() => {
    let rows = recentSales;
    if (view === "lines" && selectedItemId) {
      rows = rows.filter((s) => s.itemId === selectedItemId);
    }
    const q = saleSearch.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((s) =>
      textMatchesQuery(
        q,
        s.itemName,
        s.itemSku,
        s.itemBarcode,
        s.cashierName,
        s.paymentMethod,
        s.status,
        s.saleId,
        s.receiptNo,
      ),
    );
  }, [recentSales, saleSearch, view, selectedItemId]);

  const uniqueSaleItems = useMemo(() => {
    const seen = new Map<string, { itemId: string; itemName: string }>();
    for (const s of recentSales) {
      if (!seen.has(s.itemId)) {
        seen.set(s.itemId, { itemId: s.itemId, itemName: s.itemName });
      }
    }
    return [...seen.values()];
  }, [recentSales]);

  const toggleSelectItem = useCallback((itemId: string) => {
    setSelectedItemIds((prev) => {
      const next = new Set(prev);
      if (next.has(itemId)) next.delete(itemId);
      else next.add(itemId);
      return next;
    });
  }, []);

  const selectAll = useCallback(() => {
    setSelectedItemIds(new Set(uniqueSaleItems.map((s) => s.itemId)));
  }, [uniqueSaleItems]);

  const clearSelection = useCallback(() => {
    setSelectedItemIds(new Set());
  }, []);

  const onStartStockTake = useCallback(async () => {
    if (selectedItemIds.size === 0 || !stockTakeBranchId) return;
    setStockTakeLoading(true);
    setStockTakeMessage("");
    try {
      const today = new Date().toISOString().split("T")[0];
      const session = await postStockTakeStart({
        branchId: stockTakeBranchId,
        sessionType: "morning",
        sessionDate: today,
        notes:
          stockTakeNotes.trim() ||
          `Stock take from ${selectedItemIds.size} sale items`,
        itemIds: [...selectedItemIds],
      });
      router.push(`/inventory/stock-take/review/${session.id}`);
    } catch (e) {
      setStockTakeMessage(
        e instanceof Error ? e.message : "Failed to start session.",
      );
    } finally {
      setStockTakeLoading(false);
    }
  }, [selectedItemIds, stockTakeBranchId, stockTakeNotes, router]);

  const showDatePresets = view === "lines" || view === "story";

  const velocityLeaders = useMemo(() => {
    return [...velocityRows]
      .filter((row) => toNum(row.todayQty) > 0)
      .sort((a, b) => toNum(b.todayQty) - toNum(a.todayQty))
      .slice(0, 3);
  }, [velocityRows]);

  const velocityTotals = useMemo(() => {
    let units = 0;
    let revenue = 0;
    let empty = 0;
    for (const row of velocityRows) {
      units += toNum(row.todayQty);
      revenue += toNum(row.todayRevenue);
      if (toNum(row.currentStock) <= 0) empty += 1;
    }
    return { units, revenue, empty, count: velocityRows.length };
  }, [velocityRows]);

  const shell = cn(
    "relative mx-auto flex min-h-full w-full max-w-[1400px] flex-col gap-4 bg-[var(--op-bg)] px-0 pb-[calc(var(--shell-bottom-inset)+5rem)] text-[var(--op-ink)] md:pb-10 lg:gap-5",
  );

  if (loading && !refreshing) {
    return (
      <div className={cn(shell, "pb-10")}>
        <div className="mx-auto w-full max-w-[1400px]">
          <DashboardLoading label="Loading activity…" />
        </div>
      </div>
    );
  }

  const leaderQty = toNum(velocityLeaders[0]?.todayQty);

  return (
    <div className={shell}>
      <div className="flex min-w-0 flex-col gap-4">
        <header className="flex flex-col gap-4 border-b border-[var(--op-rule)] pb-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h1 className="font-serif text-[2.25rem] font-semibold leading-[0.95] tracking-[-0.02em] text-[var(--op-ink)] sm:text-[2.5rem]">
                Item activity
              </h1>
              <span className="text-[11.5px] font-medium text-[var(--op-muted)]">
                {velocityTotals.count} products
              </span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] leading-relaxed text-[var(--op-muted)]">
              <ActiveScopeSubtitle className="text-[13px]" />
              {showDatePresets && activeRangeSummary ? (
                <span className="tabular-nums">{activeRangeSummary}</span>
              ) : (
                <span>Units by period, and days left on the shelf</span>
              )}
            </div>
          </div>

          <div className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 sm:w-auto sm:justify-end">
            <nav
              aria-label="Analytics views"
              className="flex flex-wrap items-center gap-x-4 gap-y-1"
            >
              <Link href="/analytics" className={ACTIVITY_LINK}>
                Trends
              </Link>
              <Link href="/analytics/customers" className={ACTIVITY_LINK}>
                Shoppers
              </Link>
            </nav>
            <div className="flex flex-wrap items-center gap-2">
              <label className="relative min-w-0">
                <span className="sr-only">Branch</span>
                <select
                  value={branchId}
                  onChange={(e) => onChangeBranch(e.target.value)}
                  disabled={branchLocked}
                  aria-label="Branch"
                  className="h-11 max-w-[9rem] cursor-pointer appearance-none rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-surface)] py-0 pl-2.5 pr-7 text-[12px] font-medium text-[var(--op-ink)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--op-accent)] disabled:opacity-60 sm:h-10 sm:max-w-none"
                >
                  <option value="">All branches</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  className="pointer-events-none absolute right-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[var(--op-muted)]"
                  aria-hidden
                />
              </label>
              <button
                type="button"
                onClick={() => {
                  setRefreshing(true);
                  load();
                  if (selectedItemId) {
                    setItemLoading(true);
                    fetchItemActivity(selectedItemId, {
                      branchId: branchId || undefined,
                    })
                      .then(setItemActivity)
                      .catch(() => null)
                      .finally(() => setItemLoading(false));
                  }
                }}
                disabled={refreshing}
                aria-label="Refresh"
                className={ACTIVITY_TOOL_BTN}
              >
                <RefreshCw
                  className={cn("size-3.5", refreshing && "animate-spin")}
                  aria-hidden
                />
                Refresh
              </button>
            </div>
          </div>
        </header>


        {view === "velocity" ? (
          <section
            aria-label="Today's activity"
            className="grid grid-cols-2 gap-px overflow-hidden rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-rule)] lg:grid-cols-4"
          >
            <ActivityStat
              label="Units today"
              value={formatQty(velocityTotals.units)}
              hint={`${velocityTotals.count} products in the last 30 days`}
            />
            <ActivityStat
              label="Revenue today"
              value={formatMoneyCompact(velocityTotals.revenue)}
              hint="From products that sold in the window"
            />
            <ActivityStat
              label="Empty shelf"
              value={String(velocityTotals.empty)}
              hint="On hand is zero, and they still appear here"
              warn={velocityTotals.empty > 0}
            />
            <ActivityStat
              label="Lead today"
              value={velocityLeaders[0] ? formatQty(toNum(velocityLeaders[0].todayQty)) : "—"}
              hint={velocityLeaders[0]?.itemName ?? "Nothing sold today yet"}
            />
          </section>
        ) : null}

        {view === "velocity" && velocityLeaders.length > 0 ? (
          <section
            aria-label="Today's top three"
            className="hidden grid-cols-1 gap-2 sm:grid sm:grid-cols-3"
          >
            {velocityLeaders.map((row, index) => {
              const rank = index + 1;
              const qty = toNum(row.todayQty);
              const share = leaderQty > 0 ? Math.round((qty / leaderQty) * 100) : 0;
              const medal =
                rank === 1
                  ? "border-[var(--op-highlight)] bg-[var(--op-accent-soft,#EEF2EC)] text-[var(--op-highlight)]"
                  : rank === 2
                    ? "border-[var(--op-rule)] bg-[var(--op-bg)] text-[var(--op-ink)]"
                    : "border-[var(--op-rule)] bg-[var(--op-bg)] text-[var(--op-ink)]";
              return (
                <button
                  key={row.itemId}
                  type="button"
                  onClick={() => openItemStory(row.itemId)}
                  className={cn(
                    "relative overflow-hidden rounded-[2px] border bg-[var(--op-surface)] px-3 py-2.5 text-left",
                    boardStyles.podiumCard,
                    rank === 1
                      ? "border-[var(--op-highlight)]"
                      : rank === 2
                        ? "border-[var(--op-rule)]"
                        : "border-[var(--op-rule)]",
                  )}
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className={cn(
                        "grid size-9 shrink-0 place-items-center rounded-[2px] border text-[13px] font-black",
                        medal,
                      )}
                    >
                      {rank === 1 ? <Crown className="size-4" aria-hidden /> : rank}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12.5px] font-bold text-[var(--op-ink)]">
                        {row.itemName}
                      </p>
                      <p className="mt-0.5 text-[11px] font-bold tabular-nums text-[var(--op-ink)]">
                        {formatQty(qty)} today
                      </p>
                    </div>
                  </div>
                  <span
                    className="mt-2 block h-1 overflow-hidden rounded-full bg-[var(--op-rule)]"
                    aria-hidden
                  >
                    <span
                      className={cn("block h-full rounded-full", boardStyles.barGrow)}
                      style={{ width: `${share}%`, backgroundColor: "var(--op-accent)" }}
                    />
                  </span>
                </button>
              );
            })}
          </section>
        ) : null}

        <div className="sticky top-0 z-20 -mx-3 border-y border-[var(--op-rule)] bg-[var(--op-bg)] px-3 py-2 sm:-mx-4 sm:px-4 xl:-mx-6 xl:px-6">
          <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
            {view === "velocity" ? (
              <div className="relative min-w-0 flex-1 lg:max-w-sm">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[var(--op-muted)]"
                  aria-hidden
                />
                <input
                  value={velocitySearch}
                  onChange={(e) => setVelocitySearch(e.target.value)}
                  placeholder="Find a product or SKU"
                  aria-label="Search products"
                  className="h-10 w-full rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-surface)] pl-9 pr-3 text-[13px] text-[var(--op-ink)] outline-none placeholder:text-[var(--op-muted)] focus:border-[var(--op-accent)]"
                />
              </div>
            ) : (
              <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[var(--op-muted)]">
                {view === "story" ? "Item story" : "Sale lines"}
                {activeRangeSummary ? ` · ${activeRangeSummary}` : ""}
              </p>
            )}

            <div className="hidden flex-wrap items-center gap-1.5 md:flex">
              <span className="mr-1 text-[9px] font-bold uppercase tracking-[0.16em] text-[var(--op-muted)]">
                View
              </span>
              {VIEW_TABS.map((tab) => {
                const active = view === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setView(tab.id)}
                    aria-pressed={active}
                    className={cn(
                      "h-8 rounded-[2px] border px-2.5 text-[11px] font-bold transition-colors",
                      active
                        ? "border-[var(--op-accent)] bg-[var(--op-accent)] text-[#F4F2EC]"
                        : "border-[var(--op-rule)] bg-[var(--op-surface)] text-[var(--op-muted)] hover:border-[var(--op-muted)] hover:text-[var(--op-ink)]",
                    )}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          {showDatePresets ? (
            <div className="mx-auto mt-2 flex w-full max-w-[1400px] gap-1.5 overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {ANALYTICS_PRESET_LABELS.map(({ key, label, hint }) => (
                <button
                  key={key}
                  type="button"
                  title={hint}
                  onClick={() => setPreset(key)}
                  aria-pressed={preset === key}
                  className={cn(
                    "h-8 shrink-0 rounded-[2px] px-2 text-[10px] font-bold uppercase tracking-[0.08em] transition-colors",
                    preset === key
                      ? "bg-[var(--op-bg)] text-[var(--op-accent)]"
                      : "text-[var(--op-muted)] hover:text-[var(--op-ink)]",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          ) : null}

          {showDatePresets && preset === "custom" ? (
            <div className="mx-auto mt-2 flex w-full max-w-[1400px] flex-wrap items-center gap-2">
              <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--op-muted)]">
                From
              </span>
              <input
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="h-9 min-w-0 flex-1 rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-surface)] px-2.5 text-[13px] text-[var(--op-ink)] outline-none sm:flex-none"
              />
              <span className="text-[11px] text-[var(--op-muted)]">to</span>
              <input
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="h-9 min-w-0 flex-1 rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-surface)] px-2.5 text-[13px] text-[var(--op-ink)] outline-none sm:flex-none"
              />
            </div>
          ) : null}
        </div>

        {error ? <DashboardFeedback kind="error" text={error} /> : null}

        {view === "velocity" ? (
          <div className="overflow-hidden rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-surface)] p-2 sm:p-3">
            <ActivityVelocityBoard
              rows={velocityRows}
              sortKey={sortKey}
              sortDir={sortDir}
              onSort={onSort}
              onSelectItem={openItemStory}
              search={velocitySearch}
              branchId={branchId}
              onRowPatched={patchVelocityRow}
            />
          </div>
        ) : null}

        {view === "story" ? (
          <SectionCard title="Item story" icon={PackageSearch}>
            <ActivityItemStory
              itemId={selectedItemId}
              activity={itemActivity}
              loading={itemLoading}
              error={itemError}
              itemTypeId={headerItemTypeId || undefined}
              branchId={branchId || undefined}
              onPickItem={openItemStory}
              onSummaryPatched={patchItemSummary}
            />
          </SectionCard>
        ) : null}

        {view === "lines" ? (
          <SectionCard
            title={`Sale lines (${filteredSales.length})`}
            icon={ShoppingCart}
            action={
              <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:justify-end">
                {selectedItemId ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedItemId(null);
                      syncItemInUrl(null);
                    }}
                    className="h-9 rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-surface)] px-2.5 text-[11px] font-bold text-[var(--op-muted)] sm:h-7 sm:px-2 sm:text-[10px]"
                  >
                    Clear item filter
                  </button>
                ) : null}
                {selectedItemIds.size > 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      setStockTakeBranchId(branchId || (branches[0]?.id ?? ""));
                      setShowStockTakeDialog(true);
                    }}
                    className="flex h-9 items-center gap-1.5 rounded-[2px] border border-[var(--op-accent)] bg-[var(--op-accent)] px-2.5 text-[12px] font-bold text-[#F4F2EC] sm:h-7 sm:text-[11px]"
                  >
                    <ClipboardList className="size-3.5" />
                    Stock Take ({selectedItemIds.size})
                  </button>
                ) : null}
                <div className="relative min-w-0 flex-1 sm:flex-none">
                  <Search
                    className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[var(--op-muted)]"
                    aria-hidden
                  />
                  <input
                    placeholder="Search…"
                    value={saleSearch}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                      setSaleSearch(e.target.value)
                    }
                    className="h-10 w-full rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-surface)] pl-8 pr-3 text-[13px] text-[var(--op-ink)] outline-none placeholder:text-[var(--op-muted)] focus:border-[var(--op-accent)] sm:h-8 sm:w-auto sm:text-[12px]"
                  />
                </div>
              </div>
            }
          >
            {filteredSales.length > 0 ? (
              <>
                {/* Mobile sale tickets */}
                <ul className="space-y-2 md:hidden">
                  {filteredSales.slice(0, 100).map((s, idx) => {
                    const profitVal = toNum(s.profit);
                    const date = new Date(s.soldAt);
                    return (
                      <li
                        key={`${s.saleId}-${s.itemId}-${idx}`}
                        className="rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-surface)] p-3"
                      >
                        <div className="flex items-start gap-2.5">
                          <label className="flex size-10 shrink-0 items-center justify-center">
                            <input
                              type="checkbox"
                              checked={selectedItemIds.has(s.itemId)}
                              onChange={() => toggleSelectItem(s.itemId)}
                              className="size-4 accent-[var(--op-accent)]"
                              aria-label={`Select ${s.itemName}`}
                            />
                          </label>
                          <div className="min-w-0 flex-1">
                            <button
                              type="button"
                              className="block w-full truncate text-left text-[14px] font-semibold text-[var(--op-ink)] active:opacity-70"
                              onClick={() => openItemStory(s.itemId)}
                            >
                              {s.itemName}
                            </button>
                              <p className="mt-0.5 text-[11px] text-[var(--op-muted)]">
                              {date.toLocaleDateString(undefined, {
                                month: "short",
                                day: "numeric",
                              })}
                              {" · "}
                              {date.toLocaleTimeString(undefined, {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                              {" · "}
                              {s.cashierName}
                              {saleWasVoided(s.status) ? " · Voided" : ""}
                            </p>
                            <div className="mt-2 flex flex-wrap items-end justify-between gap-2">
                              <div className="flex items-baseline gap-2 font-mono tabular-nums">
                                <span className="text-[12px] text-[var(--op-muted)]">
                                  ×
                                  {Number(s.quantity).toFixed(
                                    Number.isInteger(Number(s.quantity))
                                      ? 0
                                      : 2,
                                  )}
                                </span>
                                <span
                                  className={cn(
                                    "text-[16px] font-bold text-[var(--op-ink)]",
                                    saleWasVoided(s.status) &&
                                      "text-[#9a2e16] line-through",
                                  )}
                                >
                                  {formatMoney(s.lineTotal)}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={cn(
                                    "rounded-full border px-1.5 py-0.5 text-[10px] font-semibold tracking-[-0.02em]",
                                    s.paymentMethod.toLowerCase() === "cash"
                                      ? "border-[color-mix(in_srgb,var(--op-accent)_40%,transparent)] bg-[color-mix(in_srgb,var(--op-accent)_6%,white)] text-[var(--op-accent)]"
                                      : s.paymentMethod.toLowerCase() ===
                                          "mpesa"
                                        ? "border-[color-mix(in_srgb,var(--op-ink)_14%,transparent)] bg-transparent text-[var(--op-muted)]"
                                        : "border-[color-mix(in_srgb,var(--op-ink)_12%,transparent)] bg-[var(--op-bg)] text-[var(--op-muted)]",
                                  )}
                                >
                                  {s.paymentMethod}
                                </span>
                                <span
                                  className={cn(
                                    "font-mono text-[11px] font-medium tabular-nums",
                                    profitVal >= 0
                                      ? "text-[var(--op-accent)]"
                                      : "text-[#9a2e16]",
                                  )}
                                >
                                  {profitVal >= 0 ? "+" : ""}
                                  {formatMoney(s.profit)}
                                </span>
                              </div>
                            </div>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>

                {/* Desktop table */}
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-[var(--op-rule)] text-left">
                        <th className="sticky top-0 z-10 w-8 bg-[var(--op-surface)] pb-2.5 pt-1 text-center text-[9px] font-bold uppercase tracking-[0.14em] text-[var(--op-muted)]">
                          <input
                            type="checkbox"
                            checked={
                              uniqueSaleItems.length > 0 &&
                              selectedItemIds.size === uniqueSaleItems.length
                            }
                            onChange={() => {
                              if (
                                selectedItemIds.size === uniqueSaleItems.length
                              )
                                clearSelection();
                              else selectAll();
                            }}
                            className="size-3.5 accent-[var(--op-accent)]"
                          />
                        </th>
                        <th className="sticky top-0 z-10 bg-[var(--op-bg)] pb-2.5 pt-1 text-[10px] font-bold tracking-[-0.02em] text-[var(--op-muted)] backdrop-blur-sm">
                          Date
                        </th>
                        <th className="sticky top-0 z-10 bg-[var(--op-bg)] pb-2.5 pt-1 text-[10px] font-bold tracking-[-0.02em] text-[var(--op-muted)] backdrop-blur-sm">
                          Product
                        </th>
                        <th className="sticky top-0 z-10 bg-[var(--op-bg)] pb-2.5 pt-1 text-right text-[10px] font-bold tracking-[-0.02em] text-[var(--op-muted)] backdrop-blur-sm">
                          Qty
                        </th>
                        <th className="sticky top-0 z-10 bg-[var(--op-bg)] pb-2.5 pt-1 text-right text-[10px] font-bold tracking-[-0.02em] text-[var(--op-muted)] backdrop-blur-sm">
                          Price
                        </th>
                        <th className="sticky top-0 z-10 bg-[var(--op-bg)] pb-2.5 pt-1 text-right text-[10px] font-bold tracking-[-0.02em] text-[var(--op-muted)] backdrop-blur-sm">
                          Total
                        </th>
                        <th className="sticky top-0 z-10 bg-[var(--op-bg)] pb-2.5 pt-1 text-right text-[10px] font-bold tracking-[-0.02em] text-[var(--op-muted)] backdrop-blur-sm">
                          Profit
                        </th>
                        <th className="sticky top-0 z-10 bg-[var(--op-bg)] pb-2.5 pt-1 text-[10px] font-bold tracking-[-0.02em] text-[var(--op-muted)] backdrop-blur-sm">
                          Cashier
                        </th>
                        <th className="sticky top-0 z-10 bg-[var(--op-bg)] pb-2.5 pt-1 text-[10px] font-bold tracking-[-0.02em] text-[var(--op-muted)] backdrop-blur-sm">
                          Payment
                        </th>
                        <th className="sticky top-0 z-10 bg-[var(--op-bg)] pb-2.5 pt-1 text-[10px] font-bold tracking-[-0.02em] text-[var(--op-muted)] backdrop-blur-sm">
                          Status
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredSales.slice(0, 100).map((s, idx) => {
                        const isEven = idx % 2 === 0;
                        const profitVal = toNum(s.profit);
                        const profitPct =
                          toNum(s.lineTotal) > 0
                            ? (profitVal / toNum(s.lineTotal)) * 100
                            : 0;
                        const date = new Date(s.soldAt);
                        const timeStr = date.toLocaleTimeString(undefined, {
                          hour: "2-digit",
                          minute: "2-digit",
                        });

                        return (
                          <tr
                            key={`${s.saleId}-${s.itemId}-${idx}`}
                            className={cn(
                              "group relative transition-all duration-150",
                              "hover:bg-[color-mix(in_srgb,var(--op-accent)_3%,white)] ",
                              isEven ? "bg-transparent" : "bg-[var(--op-bg)]",
                            )}
                          >
                            <td className="w-8 py-2.5 pl-2.5 text-center">
                              <input
                                type="checkbox"
                                checked={selectedItemIds.has(s.itemId)}
                                onChange={() => toggleSelectItem(s.itemId)}
                                className="size-3.5 accent-[var(--op-accent)]"
                              />
                            </td>
                            <td className="whitespace-nowrap py-2.5 pl-2.5 text-xs">
                              <span className="block text-[11px] font-medium leading-tight text-[var(--op-ink)]">
                                {date.toLocaleDateString(undefined, {
                                  month: "short",
                                  day: "numeric",
                                })}
                              </span>
                              <span className="block font-mono text-[10px] leading-tight text-[var(--op-muted)]">
                                {timeStr}
                              </span>
                            </td>
                            <td className="py-2.5 pl-3">
                              <button
                                type="button"
                                className="max-w-[180px] truncate text-left text-[11px] font-medium text-[var(--op-ink)] hover:text-[var(--op-accent)] hover:underline"
                                onClick={() => openItemStory(s.itemId)}
                              >
                                {s.itemName}
                              </button>
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono text-[11px] tabular-nums text-[var(--op-ink)]">
                              {Number(s.quantity).toFixed(2)}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono text-[11px] tabular-nums text-[var(--op-ink)]">
                              {formatMoney(s.unitPrice)}
                            </td>
                            <td
                              className={cn(
                                "px-3 py-2.5 text-right font-mono text-[11px] font-semibold tabular-nums text-[var(--op-ink)]",
                                saleWasVoided(s.status) &&
                                  "text-[#9a2e16] line-through",
                              )}
                            >
                              {formatMoney(s.lineTotal)}
                            </td>
                            <td className="px-3 py-2.5 text-right">
                              <div className="flex items-center justify-end gap-1.5">
                                <span
                                  className={cn(
                                    "size-1.5 shrink-0 rounded-full",
                                    profitVal >= 0
                                      ? "bg-[var(--op-accent)]"
                                      : "bg-[#9a2e16]",
                                  )}
                                  aria-hidden
                                />
                                <span
                                  className={cn(
                                    "font-mono text-[11px] font-medium tabular-nums",
                                    profitVal >= 0
                                      ? "text-[var(--op-accent)]"
                                      : "text-[#9a2e16]",
                                  )}
                                >
                                  {formatMoney(s.profit)}
                                </span>
                                <span className="w-9 text-right font-mono text-[10px] tabular-nums text-[var(--op-muted)]">
                                  {profitPct.toFixed(0)}%
                                </span>
                              </div>
                            </td>
                            <td className="px-3 py-2.5">
                              <span className="text-[11px] font-medium text-[var(--op-ink)]">
                                {s.cashierName}
                              </span>
                            </td>
                            <td className="px-3 py-2.5">
                              <span
                                className={cn(
                                  "inline-flex items-center rounded-full border px-1.5 py-0.5 text-[10px] font-semibold tracking-[-0.02em]",
                                  s.paymentMethod.toLowerCase() === "cash"
                                    ? "border-[color-mix(in_srgb,var(--op-accent)_40%,transparent)] bg-[color-mix(in_srgb,var(--op-accent)_6%,white)] text-[var(--op-accent)]"
                                    : s.paymentMethod.toLowerCase() === "mpesa"
                                      ? "border-[color-mix(in_srgb,var(--op-ink)_14%,transparent)] bg-transparent text-[var(--op-muted)]"
                                      : "border-[color-mix(in_srgb,var(--op-ink)_12%,transparent)] bg-[var(--op-bg)] text-[var(--op-muted)]",
                                )}
                              >
                                {s.paymentMethod}
                              </span>
                            </td>
                            <td className="py-2.5 pr-3">
                              <span
                                className={cn(
                                  "inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-semibold tracking-[-0.02em]",
                                  saleWasVoided(s.status)
                                    ? "border-[color-mix(in_srgb,#9a2e16_40%,transparent)] bg-[color-mix(in_srgb,#9a2e16_8%,white)] text-[#9a2e16]"
                                    : s.status === "completed"
                                      ? "border-[color-mix(in_srgb,var(--op-accent)_40%,transparent)] bg-[color-mix(in_srgb,var(--op-accent)_8%,white)] text-[var(--op-accent)]"
                                      : "border-[color-mix(in_srgb,var(--op-ink)_12%,transparent)] bg-[var(--op-bg)] text-[var(--op-muted)]",
                                )}
                              >
                                <span
                                  className={cn(
                                    "size-1.5 rounded-full",
                                    saleWasVoided(s.status)
                                      ? "bg-[#9a2e16]"
                                      : s.status === "completed"
                                        ? "bg-[var(--op-accent)]"
                                        : "bg-[var(--op-rule)]",
                                  )}
                                  aria-hidden
                                />
                                {s.status}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {filteredSales.length > 100 && (
                  <div className="mt-3 border-t border-[color-mix(in_srgb,var(--op-ink)_12%,transparent)] pt-2 text-center text-[11px] font-medium text-[var(--op-muted)]">
                    Showing 100 of {filteredSales.length.toLocaleString()}{" "}
                    transactions
                  </div>
                )}
              </>
            ) : (
              <div className="py-5 text-center text-sm text-[var(--op-muted)]">
                {saleSearch
                  ? "No lines match your search."
                  : "No sale lines for this period."}
              </div>
            )}
          </SectionCard>
        ) : null}

        {showStockTakeDialog ? (
          <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4">
            <div className="w-full max-w-sm rounded-t-[2px] bg-background shadow-2xl sm:rounded-none">
              <div className="flex justify-center pt-2.5 sm:hidden" aria-hidden>
                <span className="h-1 w-10 rounded-none bg-[var(--op-rule)]" />
              </div>
              <div className="flex items-start justify-between border-b px-5 py-4">
                <div className="min-w-0">
                  <h3 className="truncate text-base font-semibold">
                    Start Stock Take
                  </h3>
                  <p className="text-xs text-[var(--op-muted)]">
                    {selectedItemIds.size} item
                    {selectedItemIds.size > 1 ? "s" : ""} from sales
                  </p>
                </div>
                <button
                  onClick={() => {
                    setShowStockTakeDialog(false);
                    setStockTakeMessage("");
                  }}
                  className="ml-4 flex size-10 shrink-0 items-center justify-center rounded-none hover:bg-[var(--op-bg)] sm:size-8"
                  aria-label="Close"
                >
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                  >
                    <path d="M18 6 6 18M6 6l12 12" />
                  </svg>
                </button>
              </div>
              <div className="space-y-4 px-5 py-4">
                <label className="flex flex-col gap-1.5">
                  <span className="text-sm font-medium">Branch *</span>
                  <select
                    className="h-8 rounded-none border bg-background px-3 text-[16px] sm:h-10 sm:text-sm"
                    value={stockTakeBranchId}
                    onChange={(e) => setStockTakeBranchId(e.target.value)}
                  >
                    <option value="">Select branch…</option>
                    {branches
                      .filter((b) => b.active)
                      .map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="text-sm font-medium">Notes</span>
                  <input
                    className="h-8 rounded-none border bg-background px-3 text-[16px] sm:h-10 sm:text-sm"
                    placeholder={`Stock take from ${selectedItemIds.size} sale items`}
                    value={stockTakeNotes}
                    onChange={(e) => setStockTakeNotes(e.target.value)}
                  />
                </label>
                {stockTakeMessage ? (
                  <p className="text-sm text-[#9a2e16]">{stockTakeMessage}</p>
                ) : null}
              </div>
              <div className="border-t px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
                <Button
                  className="h-12 w-full rounded-none text-[15px] sm:h-10 sm:text-sm"
                  disabled={stockTakeLoading || !stockTakeBranchId}
                  onClick={onStartStockTake}
                >
                  {stockTakeLoading ? "Creating…" : "Start Stock Take"}
                </Button>
              </div>
            </div>
          </div>
        ) : null}
      </div>

      {/* Thumb-zone view dock — phone only */}
      <nav
        className="fixed inset-x-0 bottom-[var(--shell-bottom-inset)] z-40 border-t border-[var(--op-rule)] bg-[var(--op-bg)] px-2 pb-1.5 pt-1.5 md:hidden"
        aria-label="Activity views"
      >
        <div className="mx-auto grid max-w-lg grid-cols-3 gap-1">
          {VIEW_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = view === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setView(tab.id)}
                className={cn(
                  "relative flex flex-col items-center gap-0.5 rounded-[2px] px-1 py-2 transition-colors active:scale-[0.97]",
                  active ? "text-[var(--op-accent)]" : "text-[var(--op-muted)]",
                )}
              >
                {active ? (
                  <span
                    className="absolute inset-x-3 top-0 h-0.5 rounded-full bg-[var(--op-accent)]"
                    aria-hidden
                  />
                ) : null}
                <span
                  className={cn(
                    "flex size-9 items-center justify-center rounded-[2px] transition-colors",
                    active ? "bg-[var(--op-accent-soft,#EEF2EC)]" : "bg-transparent",
                  )}
                >
                  <Icon className="size-[18px]" aria-hidden />
                </span>
                <span className="text-[10px] font-semibold tracking-tight">
                  {tab.short}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
