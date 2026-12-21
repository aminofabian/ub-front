"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Crown,
  Package,
  RefreshCw,
  Search,
} from "lucide-react";

import {
  DASHBOARD_MAX_WIDE,
  DashboardAccessDenied,
} from "@/components/dashboard-page-ui";
import { useDashboard } from "@/components/dashboard-provider";
import { useOptionalRealtime } from "@/components/realtime-provider";
import { useSessionBranch, useSessionItemType } from "@/hooks/use-session-scope";
import { getSessionTokens, hasAccessSession } from "@/lib/auth";
import { fetchItemVelocity, fetchSalesByHour, type ItemVelocityRow } from "@/lib/api";
import { presetRange } from "@/lib/analytics-date-range";
import { APP_ROUTES } from "@/lib/config";
import { hasPermission, Permission } from "@/lib/permissions";
import { getRealtimeClient } from "@/lib/realtime";
import { cn } from "@/lib/utils";

import styles from "./best-sellers-page.module.css";

const ACCENT = "var(--op-accent)";
const LIMIT = 100;
const FETCH_CAP = 500;
const POLL_MS = 20_000;
const FLASH_MS = 2_200;
const SURFACE =
  "min-w-0 overflow-hidden rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-surface)]";
const VIEW_LINK =
  "inline-flex h-11 items-center whitespace-nowrap text-[12.5px] font-medium text-[var(--op-muted)] underline-offset-4 transition-colors hover:text-[var(--op-ink)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--op-accent)] sm:h-auto";
const TOOL_BTN =
  "inline-flex h-11 items-center justify-center gap-1.5 rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-surface)] px-3 text-[12.5px] font-medium text-[var(--op-ink)] transition-colors hover:bg-[var(--op-bg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--op-accent)] disabled:cursor-not-allowed disabled:opacity-50 sm:h-10";

type SortKey = "qty" | "revenue" | "marginPct" | "stock";
type StockFilter = "all" | "ok" | "low" | "out";
type StockState = "ok" | "low" | "out";

type BoardRow = {
  id: string;
  name: string;
  sku: string | null;
  image: string | null;
  qty: number;
  revenue: number;
  stock: number;
  buy: number;
  sell: number;
  marginKes: number;
  marginPct: number | null;
  yesterdayQty: number;
  delta: number;
  stockState: StockState;
  salesRank: number;
};

const SORTS: { key: SortKey; label: string }[] = [
  { key: "qty", label: "Units" },
  { key: "revenue", label: "Revenue" },
  { key: "marginPct", label: "Margin" },
  { key: "stock", label: "Stock" },
];

const STOCK_FILTERS: { key: StockFilter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "ok", label: "In stock" },
  { key: "low", label: "Low" },
  { key: "out", label: "Out" },
];

function toNum(n: number | string | null | undefined): number {
  if (n == null) return 0;
  const value = typeof n === "number" ? n : Number(n);
  return Number.isFinite(value) ? value : 0;
}

function fmtQty(n: number): string {
  return n.toLocaleString("en-KE", {
    maximumFractionDigits: Number.isInteger(n) ? 0 : 2,
  });
}

function fmtMoney(n: number, opts?: { decimals?: number }): string {
  const decimals = opts?.decimals;
  return new Intl.NumberFormat("en-KE", {
    style: "currency",
    currency: "KES",
    minimumFractionDigits: decimals ?? 0,
    maximumFractionDigits: decimals ?? 0,
  }).format(n);
}

function fmtMarginPct(n: number | null): string {
  if (n == null) return "—";
  return `${n >= 0 ? "" : "−"}${Math.abs(n).toFixed(1)}%`;
}

/** A shelf price at the precision the shop actually uses: whole shillings unless it has cents. */
function fmtPrice(n: number): string {
  if (n <= 0) return "—";
  return fmtMoney(n, { decimals: n % 1 === 0 ? 0 : 2 });
}

/** A row's units as a whole percentage of the leader's, with a floor so the smallest seller still shows a bar. */
function sharePct(qty: number, leaderQty: number, floor = 4): number {
  if (leaderQty <= 0) return 0;
  return Math.min(100, Math.max(floor, Math.round((qty / leaderQty) * 100)));
}

function imageSrc(imageKey: string | null | undefined): string | null {
  const key = imageKey?.trim();
  if (!key) return null;
  if (key.startsWith("http://") || key.startsWith("https://")) return key;
  return `https://res.cloudinary.com/dzqnyh7km/image/upload/w_96,h_96,c_fill/${key}`;
}

function marginTone(pct: number | null): "good" | "warn" | "bad" | "muted" {
  if (pct == null) return "muted";
  if (pct < 0) return "bad";
  if (pct < 15) return "warn";
  return "good";
}

const MARGIN_TEXT_CLASS: Record<ReturnType<typeof marginTone>, string> = {
  good: "text-[var(--op-accent)]",
  warn: "text-[var(--op-highlight)]",
  bad: "text-[var(--op-highlight)]",
  muted: "text-[var(--op-muted)]",
};

/** The text tone for a margin, shared by the podium and the table's margin cells. */
function marginTextClass(pct: number | null): string {
  return MARGIN_TEXT_CLASS[marginTone(pct)];
}

function stockTone(state: StockState): "good" | "warn" | "bad" {
  if (state === "out") return "bad";
  if (state === "low") return "warn";
  return "good";
}

function displayTime(date: Date | null): string {
  if (!date) return "—";
  return date.toLocaleTimeString("en-KE", {
    timeZone: "Africa/Nairobi",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

function buildRow(row: ItemVelocityRow): Omit<BoardRow, "salesRank"> {
  const qty = toNum(row.todayQty);
  const revenue = toNum(row.todayRevenue);
  const avgPrice = qty > 0 ? revenue / qty : 0;
  const shelfSell = toNum(row.sellingPrice);
  const sell = shelfSell > 0 ? shelfSell : avgPrice;
  const buy = toNum(row.buyingPrice);
  const marginKes = sell > 0 && buy > 0 ? sell - buy : 0;
  const marginPct =
    sell > 0 && buy > 0 ? (marginKes / sell) * 100 : null;
  const stock = toNum(row.currentStock);
  const yesterdayQty = toNum(row.yesterdayQty);
  const stockState: StockState =
    stock <= 0 ? "out" : stock < Math.max(1, qty) ? "low" : "ok";

  return {
    id: row.itemId,
    name: row.itemName?.trim() || "Unnamed item",
    sku: row.sku?.trim() || null,
    image: imageSrc(row.imageKey),
    qty,
    revenue,
    stock,
    buy,
    sell,
    marginKes,
    marginPct,
    yesterdayQty,
    delta: qty - yesterdayQty,
    stockState,
  };
}

export function BestSellersPage() {
  const { me, branchId, itemTypeId, headerScopeReady } = useDashboard();
  const realtime = useOptionalRealtime();
  const { branchName } = useSessionBranch();
  const { itemTypeLabel } = useSessionItemType();
  const allowed = hasPermission(
    me?.permissions,
    Permission.SalesIntelligenceRead,
  );

  const [raw, setRaw] = useState<ItemVelocityRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [sortKey, setSortKey] = useState<SortKey>("qty");
  const [stockFilter, setStockFilter] = useState<StockFilter>("all");
  const [search, setSearch] = useState("");
  const [flashIds, setFlashIds] = useState<Set<string>>(new Set());
  const [dayRevenue, setDayRevenue] = useState<number | null>(null);
  const [daySaleCount, setDaySaleCount] = useState<number | null>(null);

  const prevQtyRef = useRef<Map<string, number>>(new Map());
  const flashTimerRef = useRef<number | null>(null);
  const requestSeqRef = useRef(0);

  const load = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!allowed || !headerScopeReady) return;
      const seq = ++requestSeqRef.current;
      const silent = opts?.silent ?? false;
      if (silent) setRefreshing(true);
      else setLoading(true);
      setError(null);

      try {
        const today = presetRange("today");
        const [velocityResult, salesResult] = await Promise.allSettled([
          fetchItemVelocity(
            branchId.trim() || undefined,
            itemTypeId.trim() || undefined,
            FETCH_CAP,
          ),
          today
            ? fetchSalesByHour(
                today.from,
                today.to,
                branchId.trim() || undefined,
                itemTypeId.trim() || undefined,
              )
            : Promise.resolve(null),
        ]);
        if (seq !== requestSeqRef.current) return;
        if (velocityResult.status === "rejected") {
          throw velocityResult.reason;
        }
        const next = velocityResult.value;
        if (salesResult.status === "fulfilled" && salesResult.value) {
          setDayRevenue(toNum(salesResult.value.revenue));
          setDaySaleCount(salesResult.value.saleCount);
        } else {
          setDayRevenue(null);
          setDaySaleCount(null);
        }

        const previous = prevQtyRef.current;
        if (previous.size > 0) {
          const changed = new Set<string>();
          for (const row of next) {
            const before = previous.get(row.itemId);
            if (before == null || toNum(row.todayQty) > before) {
              changed.add(row.itemId);
            }
          }
          if (changed.size > 0) {
            setFlashIds(changed);
            if (flashTimerRef.current != null) {
              window.clearTimeout(flashTimerRef.current);
            }
            flashTimerRef.current = window.setTimeout(() => {
              flashTimerRef.current = null;
              setFlashIds(new Set());
            }, FLASH_MS);
          }
        }

        const quantities = new Map<string, number>();
        for (const row of next) {
          quantities.set(row.itemId, toNum(row.todayQty));
        }
        prevQtyRef.current = quantities;
        setRaw(next);
        setLastUpdated(new Date());
      } catch (e) {
        if (seq !== requestSeqRef.current) return;
        setError(
          e instanceof Error
            ? e.message
            : "Failed to load the best-sellers board.",
        );
        if (!silent) setRaw([]);
      } finally {
        if (seq === requestSeqRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [allowed, branchId, headerScopeReady, itemTypeId],
  );

  // A different branch or department is a different book: drop the old rows so
  // the board never flashes one scope against another.
  useEffect(() => {
    requestSeqRef.current += 1;
    prevQtyRef.current = new Map();
    setRaw([]);
    setFlashIds(new Set());
    setDayRevenue(null);
    setDaySaleCount(null);
  }, [branchId, itemTypeId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!allowed || !headerScopeReady) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void load({ silent: true });
      }
    }, POLL_MS);
    return () => window.clearInterval(id);
  }, [allowed, headerScopeReady, load]);

  // Sales land on the till and the socket announces them. Refetch once the
  // write has had a moment to commit; the interval above is the fallback.
  useEffect(() => {
    if (!allowed || !headerScopeReady) return;
    if (!hasAccessSession() && !getSessionTokens()) return;

    const client = getRealtimeClient();
    let timer: number | null = null;
    const wantedBranch = branchId.trim();
    const unregister = client.registerListener("best-sellers-board", {
      channels: ["pos"],
      onSaleCompleted: (frame) => {
        const eventBranch =
          typeof frame.data.branchId === "string" ? frame.data.branchId : "";
        if (wantedBranch && eventBranch && eventBranch !== wantedBranch) {
          return;
        }
        if (timer != null) window.clearTimeout(timer);
        timer = window.setTimeout(() => {
          timer = null;
          void load({ silent: true });
        }, 1_200);
      },
    });
    client.connect().catch(() => {
      // The polling interval above keeps the board fresh.
    });

    return () => {
      if (timer != null) window.clearTimeout(timer);
      unregister();
    };
  }, [allowed, branchId, headerScopeReady, load]);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current != null) {
        window.clearTimeout(flashTimerRef.current);
      }
    };
  }, []);

  const ranked = useMemo(() => {
    const rows = raw
      .map(buildRow)
      .filter((row) => row.qty > 0 || row.revenue > 0);
    rows.sort(
      (a, b) =>
        b.qty - a.qty ||
        b.revenue - a.revenue ||
        a.name.localeCompare(b.name, "en", { sensitivity: "base" }),
    );
    return rows.slice(0, LIMIT).map((row, index) => ({
      ...row,
      salesRank: index + 1,
    }));
  }, [raw]);

  const summary = useMemo(() => {
    let units = 0;
    let revenue = 0;
    let marginValue = 0;
    let marginBase = 0;
    let ok = 0;
    let low = 0;
    let out = 0;

    for (const row of ranked) {
      units += row.qty;
      revenue += row.revenue;
      if (row.marginPct != null) {
        marginValue += row.marginKes * row.qty;
        marginBase += row.sell * row.qty;
      }
      if (row.stockState === "out") out += 1;
      else if (row.stockState === "low") low += 1;
      else ok += 1;
    }

    return {
      units,
      revenue,
      marginPct: marginBase > 0 ? (marginValue / marginBase) * 100 : null,
      ok,
      low,
      out,
      leader: ranked[0] ?? null,
    };
  }, [ranked]);

  const displayed = useMemo(() => {
    const term = search.trim().toLowerCase();
    const filtered = ranked.filter((row) => {
      if (stockFilter !== "all" && row.stockState !== stockFilter) return false;
      if (!term) return true;
      return (
        row.name.toLowerCase().includes(term) ||
        (row.sku ?? "").toLowerCase().includes(term)
      );
    });

    return [...filtered].sort((a, b) => {
      if (sortKey === "stock") {
        return a.stock - b.stock || b.qty - a.qty;
      }
      if (sortKey === "marginPct") {
        const av = a.marginPct ?? -Infinity;
        const bv = b.marginPct ?? -Infinity;
        return bv - av || b.qty - a.qty;
      }
      if (sortKey === "revenue") {
        return b.revenue - a.revenue || b.qty - a.qty;
      }
      return b.qty - a.qty || b.revenue - a.revenue;
    });
  }, [ranked, search, sortKey, stockFilter]);

  const liveConnected = realtime?.connectionState === "connected";
  const blockingError = error != null && !loading && raw.length === 0;
  const dayTotal = dayRevenue ?? summary.revenue;
  const dayShare =
    dayRevenue != null && dayRevenue > 0
      ? Math.min(100, (summary.revenue / dayRevenue) * 100)
      : null;

  if (!allowed) {
    return (
      <DashboardAccessDenied
        title="Best sellers"
        description={`You need permission ${Permission.SalesIntelligenceRead} to view best sellers.`}
        backHref={APP_ROUTES.sales}
        backLabel="Sales"
      />
    );
  }

  return (
    <div className={cn(DASHBOARD_MAX_WIDE, "gap-4 pb-10 lg:gap-5")}>
      <div className="flex min-w-0 flex-col gap-4">
        {/* ── Book header ─────────────────────────────────────────────── */}
        <header className="flex flex-col gap-4 border-b border-[var(--op-rule)] pb-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <h1 className="font-serif text-[2.25rem] font-semibold leading-[0.95] tracking-[-0.02em] text-[var(--op-ink)] sm:text-[2.5rem]">
              Best sellers
            </h1>
            <p className="mt-2 text-[13px] leading-relaxed text-[var(--op-muted)]">
              Top 100 by units today ·{" "}
              {branchName ||
                (branchId.trim() ? "Selected branch" : "All branches")}
              {itemTypeLabel ? ` · ${itemTypeLabel}` : ""} · updated{" "}
              {displayTime(lastUpdated)}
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
              <Link href={APP_ROUTES.salesByHour} className={VIEW_LINK}>
                By the hour
              </Link>
              <Link href={APP_ROUTES.salesTransactions} className={VIEW_LINK}>
                Receipts
              </Link>
            </nav>
            <div className="flex items-center gap-3">
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 text-[11.5px] font-medium",
                  liveConnected
                    ? "text-[var(--op-accent)]"
                    : "text-[var(--op-muted)]",
                )}
                title={
                  liveConnected
                    ? "Realtime connection is live"
                    : "Realtime is reconnecting; the board still refreshes on a timer"
                }
              >
                <span
                  className={cn(
                    "size-1.5 rounded-full",
                    liveConnected
                      ? "bg-[var(--op-accent)]"
                      : "bg-[var(--op-muted)]",
                    liveConnected && styles.liveDot,
                  )}
                  aria-hidden
                />
                {liveConnected ? "Live" : "Polling"}
              </span>
              <button
                type="button"
                onClick={() => void load({ silent: true })}
                disabled={refreshing}
                className={TOOL_BTN}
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

        {blockingError ? (
          <section
            aria-label="Best sellers unavailable"
            className="rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-surface)] px-4 py-5 sm:px-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0">
                <h2 className="font-serif text-[1.5rem] font-semibold leading-none tracking-[-0.02em] text-[var(--op-ink)]">
                  Best sellers couldn’t be loaded.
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
        {/* ── Market strip ────────────────────────────────────────────── */}
        <section aria-label="Today's top-100 summary" className={SURFACE}>
          <div className="grid grid-cols-2 gap-px bg-[var(--op-rule)] lg:grid-cols-4">
            <StatTile
              label="Day revenue"
              value={loading && !lastUpdated ? "—" : fmtMoney(dayTotal)}
              hint={
                dayRevenue != null
                  ? `${fmtQty(daySaleCount ?? 0)} sales · top 100 = ${dayShare != null ? Math.round(dayShare) : 0}%`
                  : "Top 100 only · day total unavailable"
              }
              accent="neutral"
              progress={dayShare ?? undefined}
            />
            <StatTile
              label="Top-100 units"
              value={loading && !lastUpdated ? "—" : fmtQty(summary.units)}
              hint={`${ranked.length} sellers · ranked by units`}
              accent="neutral"
            />
            <StatTile
              label="Est. margin"
              value={
                loading && !lastUpdated
                  ? "—"
                  : fmtMarginPct(summary.marginPct)
              }
              hint="Shelf sell vs buying price, weighted"
              accent={marginTone(summary.marginPct)}
            />
            <StatTile
              label="Stock alerts"
              value={
                loading && !lastUpdated
                  ? "—"
                  : `${summary.low + summary.out}`
              }
              hint={`${summary.out} out · ${summary.low} low · ${summary.ok} covered`}
              accent={summary.out > 0 ? "bad" : summary.low > 0 ? "warn" : "good"}
            />
          </div>
        </section>

        {/* ── Podium ──────────────────────────────────────────────────── */}
        {ranked.length > 0 ? <PodiumStrip rows={ranked.slice(0, 3)} /> : null}

        {/* ── Controls ────────────────────────────────────────────────── */}
        <div className="sticky top-0 z-20 border-y border-[var(--op-rule)] bg-[var(--op-bg)] py-2.5">
          <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative min-w-0 flex-1 lg:max-w-sm">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[var(--op-muted)]"
                aria-hidden
              />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Find a product or SKU"
                aria-label="Search products"
                className="h-11 w-full rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-surface)] pl-9 pr-3 text-[13px] text-[var(--op-ink)] outline-none placeholder:text-[var(--op-muted)] focus-visible:border-[var(--op-accent)] focus-visible:ring-2 focus-visible:ring-[var(--op-accent)]/20 sm:h-10"
              />
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <div
                role="group"
                aria-label="Rank by"
                className="flex flex-wrap items-center gap-1.5"
              >
                <span className="mr-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--op-muted)]">
                  Rank by
                </span>
                {SORTS.map((sort) => (
                  <button
                    key={sort.key}
                    type="button"
                    onClick={() => setSortKey(sort.key)}
                    aria-pressed={sortKey === sort.key}
                    className={cn(
                      "h-11 rounded-[2px] border px-2.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--op-accent)] sm:h-8",
                      sortKey === sort.key
                        ? "border-[var(--op-accent)] bg-[var(--op-accent)] text-[#F4F2EC]"
                        : "border-[var(--op-rule)] bg-[var(--op-surface)] text-[var(--op-muted)] hover:text-[var(--op-ink)]",
                    )}
                  >
                    {sort.label}
                  </button>
                ))}
              </div>

              <div
                role="group"
                aria-label="Stock"
                className="flex flex-wrap items-center gap-1.5"
              >
                {STOCK_FILTERS.map((filter) => (
                  <button
                    key={filter.key}
                    type="button"
                    onClick={() => setStockFilter(filter.key)}
                    aria-pressed={stockFilter === filter.key}
                    className={cn(
                      "h-11 rounded-[2px] border px-2.5 text-[10px] font-semibold uppercase tracking-[0.08em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--op-accent)] sm:h-8",
                      stockFilter === filter.key
                        ? "border-[var(--op-accent)] text-[var(--op-accent)]"
                        : "border-transparent text-[var(--op-muted)] hover:text-[var(--op-ink)]",
                    )}
                  >
                    {filter.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {error ? (
          <div className="flex flex-wrap items-center gap-3 rounded-[2px] border border-[color-mix(in_srgb,var(--op-highlight)_35%,transparent)] bg-[var(--op-surface)] px-4 py-3 text-[12.5px] text-[var(--op-highlight)]">
            <AlertTriangle className="size-4 shrink-0" aria-hidden />
            <span className="min-w-0 flex-1">{error}</span>
            <button
              type="button"
              onClick={() => void load()}
              className="h-10 shrink-0 rounded-[2px] border border-[color-mix(in_srgb,var(--op-highlight)_35%,transparent)] px-3 text-[12px] font-medium text-[var(--op-highlight)] transition-colors hover:bg-[color-mix(in_srgb,var(--op-highlight)_6%,transparent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--op-highlight)] sm:h-8"
            >
              Try again
            </button>
          </div>
        ) : null}

        {/* ── The book ────────────────────────────────────────────────── */}
        <div className={SURFACE}>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left max-sm:table-fixed">
              <caption className="sr-only">
                The 100 best-selling products today, ranked by units sold, with
                selling price, buying price, estimated margin, stock and
                revenue.
              </caption>
              <thead>
                <tr className="border-b border-[var(--op-rule)] text-[10px] uppercase tracking-[0.12em] text-[var(--op-muted)]">
                  <th scope="col" className="w-12 px-2 py-3 text-center font-semibold">
                    #
                  </th>
                  <th scope="col" className="min-w-[120px] px-2 py-3 font-semibold sm:min-w-[150px]">
                    Product
                  </th>
                  <th
                    scope="col"
                    className="hidden px-2 py-3 text-right font-semibold lg:table-cell"
                  >
                    Sell
                  </th>
                  <th
                    scope="col"
                    className="hidden px-2 py-3 text-right font-semibold lg:table-cell"
                  >
                    Buy
                  </th>
                  <th
                    scope="col"
                    className="hidden px-2 py-3 text-right font-semibold lg:table-cell"
                  >
                    Margin
                  </th>
                  <th
                    scope="col"
                    className="hidden px-2 py-3 text-right font-semibold lg:table-cell"
                  >
                    Stock
                  </th>
                  <th scope="col" className="w-[96px] px-2 py-3 text-right font-semibold">
                    <span className="sm:hidden">Units</span>
                    <span className="hidden sm:inline">Units today</span>
                  </th>
                  <th
                    scope="col"
                    className="hidden px-2 py-3 text-right font-semibold lg:table-cell"
                  >
                    Revenue
                  </th>
                </tr>
              </thead>
              <tbody>
                {loading && raw.length === 0 ? (
                  <SkeletonRows />
                ) : displayed.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-14 text-center">
                      <Package
                        className="mx-auto size-7 text-[var(--op-muted)]"
                        aria-hidden
                      />
                      <p className="mt-2 text-[13px] font-semibold text-[var(--op-ink)]">
                        {ranked.length === 0
                          ? "No sales yet today"
                          : "Nothing matches this view"}
                      </p>
                      <p className="mt-1 text-[11px] text-[var(--op-muted)]">
                        {ranked.length === 0
                          ? "Ring up a sale on the till and it lands here."
                          : "Clear the search or pick a different stock filter."}
                      </p>
                    </td>
                  </tr>
                ) : (
                  displayed.map((row, index) => (
                    <ProductRow
                      key={row.id}
                      row={row}
                      index={index}
                      flash={flashIds.has(row.id)}
                      leaderQty={summary.leader?.qty ?? 0}
                    />
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <p className="px-1 text-[11.5px] leading-relaxed text-[var(--op-muted)]">
          Ranked by units sold today. Margin uses the open selling price (branch
          price first, then shelf price) minus the buying price, before
          discounts and fees. Stock is branch on-hand when a branch is selected.
        </p>
          </>
        )}
      </div>
    </div>
  );
}

function StatTile({
  label,
  value,
  hint,
  accent,
  progress,
}: {
  label: string;
  value: string;
  hint: string;
  accent: "neutral" | "good" | "warn" | "bad" | "muted";
  progress?: number;
}) {
  const valueTone =
    accent === "good"
      ? "text-[var(--op-accent)]"
      : accent === "warn" || accent === "bad"
        ? "text-[var(--op-highlight)]"
        : "text-[var(--op-ink)]";

  return (
    <div className="min-w-0 bg-[var(--op-surface)] px-4 py-4 sm:px-5">
      <p className="text-[10px] font-semibold uppercase leading-snug tracking-[0.12em] text-[var(--op-muted)]">
        {label}
      </p>
      <p
        className={cn(
          "mt-2 break-words text-[clamp(1.25rem,5.6vw,1.9rem)] font-semibold leading-none tracking-[-0.03em] tabular-nums",
          valueTone,
        )}
      >
        {value}
      </p>
      <p className="mt-1.5 text-[12px] leading-snug text-[var(--op-muted)]">
        {hint}
      </p>
      {progress != null ? (
        <div
          className="mt-3 h-1 overflow-hidden rounded-[1px] bg-[var(--op-rule-soft)]"
          aria-hidden
        >
          <div
            className="h-full rounded-[1px]"
            style={{
              width: `${Math.min(100, Math.max(0, progress))}%`,
              backgroundColor: ACCENT,
            }}
          />
        </div>
      ) : null}
    </div>
  );
}

/** The three leaders, laid side by side as the first page of the book. */
function PodiumStrip({ rows }: { rows: BoardRow[] }) {
  if (rows.length === 0) return null;
  const leaderQty = rows[0]?.qty ?? 0;
  return (
    <section
      aria-label="Today's top three sellers"
      className="hidden gap-px overflow-hidden rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-rule)] sm:grid sm:grid-cols-3"
    >
      {rows.map((row) => {
        const share = sharePct(row.qty, leaderQty);
        return (
          <article
            key={row.id}
            className={cn(
              "min-w-0 bg-[var(--op-surface)] p-4 sm:p-5",
              styles.podiumCard,
            )}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--op-muted)]">
                  {row.salesRank === 1 ? "Most sold" : `No. ${row.salesRank}`}
                </p>
                <p className="mt-2 truncate font-serif text-[1.35rem] font-semibold leading-tight tracking-[-0.02em] text-[var(--op-ink)]">
                  {row.name}
                </p>
              </div>
              <span
                className={cn(
                  "font-serif text-[2rem] font-semibold leading-none tabular-nums",
                  row.salesRank === 1
                    ? "text-[var(--op-highlight)]"
                    : "text-[var(--op-muted)]",
                )}
              >
                {row.salesRank}
              </span>
            </div>

            <p className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 tabular-nums">
              <span className="text-[1.05rem] font-semibold leading-none text-[var(--op-ink)]">
                {fmtQty(row.qty)} sold
              </span>
              <span className="text-[12px] text-[var(--op-muted)]">
                {fmtMoney(row.revenue)}
              </span>
            </p>
            <p
              className={cn(
                "mt-1 text-[11.5px] font-medium tabular-nums",
                marginTextClass(row.marginPct),
              )}
            >
              {row.marginPct == null
                ? "No cost price"
                : `${fmtMarginPct(row.marginPct)} margin · ${fmtMoney(row.marginKes)} per unit`}
            </p>
            <div
              className="mt-4 h-1 overflow-hidden rounded-[1px] bg-[var(--op-rule-soft)]"
              aria-hidden
            >
              <div
                className={cn("h-full rounded-[1px]", styles.barGrow)}
                style={{ width: `${share}%`, backgroundColor: ACCENT }}
              />
            </div>
          </article>
        );
      })}
    </section>
  );
}

function ProductRow({
  row,
  index,
  flash,
  leaderQty,
}: {
  row: BoardRow;
  index: number;
  flash: boolean;
  leaderQty: number;
}) {
  const topThree = row.salesRank <= 3;
  const marginCellTone = marginTone(row.marginPct);
  const stockCellTone = stockTone(row.stockState);
  const share = sharePct(row.qty, leaderQty);

  return (
    <tr
      className={cn(
        "group border-b border-[var(--op-rule-soft)] align-middle transition-colors last:border-b-0 hover:bg-[rgba(29,75,59,0.035)]",
        styles.rowIn,
        topThree && "bg-[rgba(29,75,59,0.025)]",
        flash && styles.rowFlash,
      )}
      style={
        index < 12
          ? { animationDelay: `${Math.min(index, 11) * 24}ms` }
          : undefined
      }
    >
      <td className="px-2 py-3 text-center">
        <RankBadge rank={row.salesRank} />
      </td>

      <td className="px-2 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="relative size-10 shrink-0 overflow-hidden rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-bg)]">
            {row.image ? (
              // Cloudinary URLs are already sized; plain <img> keeps the page
              // free of next/image loader config for tenant uploads.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={row.image}
                alt=""
                loading="lazy"
                decoding="async"
                className="size-full object-cover"
              />
            ) : (
              <Package
                className="absolute inset-0 m-auto size-4 text-[var(--op-muted)]"
                aria-hidden
              />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-1.5">
              <p className="truncate text-[13px] font-semibold text-[var(--op-ink)]">
                {row.name}
              </p>
              {row.salesRank === 1 ? (
                <Crown
                  className="size-3 shrink-0 text-[var(--op-highlight)]"
                  aria-hidden
                />
              ) : null}
            </div>
            <p className="mt-0.5 truncate text-[10px] uppercase tracking-[0.08em] text-[var(--op-muted)]">
              {row.sku ?? "No SKU"}
            </p>
            <p className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5 text-[10.5px] font-medium tabular-nums text-[var(--op-muted)] lg:hidden">
              <span>Sell {fmtPrice(row.sell)}</span>
              <span>Buy {fmtPrice(row.buy)}</span>
              <span className={marginTextClass(row.marginPct)}>
                Margin {fmtMarginPct(row.marginPct)}
              </span>
              <span>Stock {fmtQty(row.stock)}</span>
              <span>Rev {fmtMoney(row.revenue)}</span>
            </p>
          </div>
        </div>
      </td>

      <td className="hidden px-1.5 py-3 text-right lg:table-cell">
        <PriceCell value={fmtPrice(row.sell)} />
      </td>

      <td className="hidden px-1.5 py-3 text-right lg:table-cell">
        <PriceCell value={fmtPrice(row.buy)} />
      </td>

      <td className="hidden px-1.5 py-3 text-right lg:table-cell">
        <span
          className={cn(
            "inline-flex min-w-[76px] flex-col items-end rounded-[2px] border px-2 py-1.5 tabular-nums",
            cellToneClass(marginCellTone),
          )}
        >
          <span className="text-[12px] font-semibold leading-tight">
            {fmtMarginPct(row.marginPct)}
          </span>
          <span className="text-[10px] leading-tight opacity-75">
            {row.marginPct == null ? "no cost" : fmtMoney(row.marginKes)}
          </span>
        </span>
      </td>

      <td className="hidden px-1.5 py-3 text-right lg:table-cell">
        <span
          className={cn(
            "inline-flex min-w-[62px] flex-col items-end rounded-[2px] border px-2 py-1.5 tabular-nums",
            cellToneClass(stockCellTone),
          )}
        >
          <span className="text-[12px] font-semibold leading-tight">
            {fmtQty(row.stock)}
          </span>
          <span className="text-[9.5px] font-medium uppercase leading-tight tracking-[0.08em] opacity-75">
            {row.stockState === "out"
              ? "out"
              : row.stockState === "low"
                ? "low"
                : "in stock"}
          </span>
        </span>
      </td>

      <td className="px-1.5 py-3 text-right">
        <div className="ml-auto inline-flex w-[76px] flex-col items-end gap-1 sm:w-[84px]">
          <span className="text-[15px] font-semibold leading-none tabular-nums text-[var(--op-ink)]">
            {fmtQty(row.qty)}
          </span>
          <span
            className={cn(
              "inline-flex items-center gap-0.5 text-[10px] font-medium leading-tight",
              row.delta > 0
                ? "text-[var(--op-accent)]"
                : row.delta < 0
                  ? "text-[var(--op-highlight)]"
                  : "text-[var(--op-muted)]",
            )}
          >
            {row.delta > 0 ? (
              <ArrowUpRight className="size-2.5" aria-hidden />
            ) : row.delta < 0 ? (
              <ArrowDownRight className="size-2.5" aria-hidden />
            ) : null}
            {row.delta === 0 ? "—" : fmtQty(Math.abs(row.delta))}
            <span className="font-normal text-[var(--op-muted)]">vs yest.</span>
          </span>
          <span
            className="h-1 w-full overflow-hidden rounded-[1px] bg-[var(--op-rule-soft)]"
            aria-hidden
          >
            <span
              className={cn("block h-full rounded-[1px]", styles.barGrow)}
              style={{ width: `${share}%`, backgroundColor: ACCENT }}
            />
          </span>
        </div>
      </td>

      <td className="hidden px-2 py-3 text-right tabular-nums lg:table-cell">
        <span className="text-[12px] font-semibold text-[var(--op-ink)]">
          {fmtMoney(row.revenue)}
        </span>
      </td>
    </tr>
  );
}

function PriceCell({ value }: { value: string }) {
  return (
    <span className="inline-flex min-w-[64px] justify-end text-[12px] font-medium tabular-nums text-[var(--op-ink)]">
      {value}
    </span>
  );
}

function RankBadge({ rank }: { rank: number }) {
  if (rank === 1) {
    return (
      <span className="inline-grid size-7 place-items-center rounded-[2px] bg-[var(--op-accent)] text-[12px] font-semibold text-[#F4F2EC]">
        1
      </span>
    );
  }
  if (rank <= 3) {
    return (
      <span className="inline-grid size-7 place-items-center rounded-[2px] border border-[var(--op-rule)] text-[12px] font-semibold text-[var(--op-ink)]">
        {rank}
      </span>
    );
  }
  return (
    <span className="inline-block min-w-7 text-[11.5px] font-medium tabular-nums text-[var(--op-muted)]">
      {rank}
    </span>
  );
}

function SkeletonRows() {
  return (
    <>
      {Array.from({ length: 10 }).map((_, index) => (
        <tr key={index} className="border-b border-[var(--op-rule-soft)] last:border-b-0">
          <td className="px-2 py-3 text-center">
            <span className="inline-block size-6 animate-pulse rounded-[1px] bg-[var(--op-rule-soft)]" />
          </td>
          <td className="px-2 py-3">
            <div className="flex items-center gap-2.5">
              <span className="size-10 animate-pulse rounded-[2px] bg-[var(--op-rule-soft)]" />
              <div className="min-w-0 flex-1">
                <span className="block h-3 w-40 max-w-full animate-pulse rounded-[1px] bg-[var(--op-rule-soft)]" />
                <span className="mt-1.5 block h-2 w-24 animate-pulse rounded-[1px] bg-[var(--op-rule-soft)]" />
              </div>
            </div>
          </td>
          <td className="hidden px-2 py-3 lg:table-cell">
            <span className="ml-auto block h-6 w-16 animate-pulse rounded-[1px] bg-[var(--op-rule-soft)]" />
          </td>
          <td className="hidden px-2 py-3 lg:table-cell">
            <span className="ml-auto block h-6 w-16 animate-pulse rounded-[1px] bg-[var(--op-rule-soft)]" />
          </td>
          <td className="hidden px-2 py-3 lg:table-cell">
            <span className="ml-auto block h-6 w-16 animate-pulse rounded-[1px] bg-[var(--op-rule-soft)]" />
          </td>
          <td className="hidden px-2 py-3 lg:table-cell">
            <span className="ml-auto block h-6 w-14 animate-pulse rounded-[1px] bg-[var(--op-rule-soft)]" />
          </td>
          <td className="px-2 py-3">
            <span className="ml-auto block h-6 w-16 animate-pulse rounded-[1px] bg-[var(--op-rule-soft)]" />
          </td>
          <td className="hidden px-2 py-3 lg:table-cell">
            <span className="ml-auto block h-6 w-20 animate-pulse rounded-[1px] bg-[var(--op-rule-soft)]" />
          </td>
        </tr>
      ))}
    </>
  );
}

function cellToneClass(tone: "good" | "warn" | "bad" | "muted"): string {
  if (tone === "good") {
    return "border-[color-mix(in_srgb,var(--op-accent)_30%,transparent)] bg-[rgba(29,75,59,0.03)] text-[var(--op-accent)]";
  }
  if (tone === "warn" || tone === "bad") {
    return "border-[color-mix(in_srgb,var(--op-highlight)_35%,transparent)] bg-[rgba(165,82,55,0.045)] text-[var(--op-highlight)]";
  }
  return "border-[var(--op-rule)] bg-[var(--op-bg)] text-[var(--op-muted)]";
}
