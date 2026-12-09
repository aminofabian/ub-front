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
  ArrowDownRight,
  ArrowLeft,
  ArrowUpRight,
  Flame,
  Lock,
  Moon,
  Package,
  RefreshCw,
  Search,
  Sun,
  Warehouse,
} from "lucide-react";

import {
  DASHBOARD_MAX,
  DashboardAccessDenied,
  DashboardPageHero,
} from "@/components/dashboard-page-ui";
import { useDashboard } from "@/components/dashboard-provider";
import {
  STOCK_LEVEL_FILTERS,
  STOCK_PRICING_FILTERS,
  type StockCountKey,
  type StockStatusFilter,
  type StockStatusOption,
  type StockStatusTone,
} from "@/components/inventory/stock-status-filters";
import { useOptionalRealtime } from "@/components/realtime-provider";
import { getSessionTokens, hasAccessSession } from "@/lib/auth";
import { fetchItemVelocity, fetchSalesByHour, type ItemVelocityRow } from "@/lib/api";
import { presetRange } from "@/lib/analytics-date-range";
import { APP_ROUTES } from "@/lib/config";
import { hasPermission, Permission } from "@/lib/permissions";
import { getRealtimeClient } from "@/lib/realtime";
import { cn } from "@/lib/utils";

import styles from "./best-sellers-page.module.css";

const LIMIT = 100;
const FETCH_CAP = 500;
const POLL_MS = 20_000;
const FLASH_MS = 2_200;
const THEME_KEY = "kiosk.best-sellers.theme.v2";

type Theme = "light" | "dark";
type SortKey = "qty" | "revenue" | "marginPct" | "stock";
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
  { key: "qty", label: "Units today" },
  { key: "revenue", label: "Revenue" },
  { key: "marginPct", label: "Best margin" },
  { key: "stock", label: "Lowest stock" },
];

const PANEL =
  "rounded-2xl border border-[var(--op-rule)] bg-[var(--op-surface)]";
const TOOL_BASE = cn(
  "rounded-xl border border-[var(--op-rule)] bg-[var(--op-surface)] px-2 text-[11px] tracking-[-0.01em] text-[var(--op-ink)]",
  "placeholder:text-[var(--op-muted)] caret-[var(--pos-primary,#1D4B3B)]",
  "transition-[border-color] duration-150 focus-visible:border-[var(--pos-primary,#1D4B3B)] focus-visible:outline-none",
  "disabled:cursor-not-allowed disabled:opacity-50",
);
const HEAD_CELL =
  "sticky top-0 z-[1] whitespace-nowrap border-b border-[var(--op-rule)] bg-[var(--op-surface)] px-2.5 py-1.5 text-left text-[10px] font-semibold tracking-[-0.02em] text-[var(--op-muted)]";
const CELL =
  "border-b border-[var(--op-rule)] px-2.5 py-[0.45rem] align-middle";
const HERO_TOOL =
  "inline-flex h-8 items-center gap-1.5 rounded-xl border border-[var(--op-rule)] bg-[var(--op-surface)] px-2.5 text-[12px] font-semibold text-[var(--op-muted)] transition-colors hover:border-[var(--pos-primary,#1D4B3B)] hover:text-[var(--pos-primary,#1D4B3B)]";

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

function fmtMoney(n: number | null, currency: string): string {
  if (n == null) return "—";
  try {
    return n.toLocaleString(undefined, {
      style: "currency",
      currency,
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    });
  } catch {
    return n.toFixed(2);
  }
}

function fmtMarginPct(n: number | null): string {
  if (n == null) return "—";
  return `${n >= 0 ? "" : "−"}${Math.abs(n).toFixed(1)}%`;
}

function imageSrc(imageKey: string | null | undefined): string | null {
  const key = imageKey?.trim();
  if (!key) return null;
  if (key.startsWith("http://") || key.startsWith("https://")) return key;
  return `https://res.cloudinary.com/dzqnyh7km/image/upload/w_96,h_96,c_fill/${key}`;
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
  const marginPct = sell > 0 && buy > 0 ? (marginKes / sell) * 100 : null;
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

function countStock(rows: BoardRow[]): Record<StockCountKey, number> {
  const counts: Record<StockCountKey, number> = {
    total: rows.length,
    inStock: 0,
    low: 0,
    out: 0,
    loss: 0,
    poorMargin: 0,
    noBuy: 0,
    noSell: 0,
  };
  for (const row of rows) {
    if (row.stockState === "out") counts.out += 1;
    else if (row.stockState === "low") counts.low += 1;
    else counts.inStock += 1;
    if (row.buy > 0 && row.sell > 0 && row.sell < row.buy) counts.loss += 1;
    if (row.marginPct != null && row.marginPct < 15) counts.poorMargin += 1;
    if (row.buy <= 0) counts.noBuy += 1;
    if (row.sell <= 0) counts.noSell += 1;
  }
  return counts;
}

function matchesStatus(row: BoardRow, filter: StockStatusFilter): boolean {
  switch (filter) {
    case "in_stock":
      return row.stockState === "ok";
    case "low":
      return row.stockState === "low";
    case "out":
      return row.stockState === "out";
    case "loss":
      return row.buy > 0 && row.sell > 0 && row.sell < row.buy;
    case "poor_margin":
      return row.marginPct != null && row.marginPct < 15;
    case "no_buy":
      return row.buy <= 0;
    case "no_sell":
      return row.sell <= 0;
    case "all":
    default:
      return true;
  }
}

function marginTone(pct: number | null): "good" | "warn" | "bad" | "muted" {
  if (pct == null) return "muted";
  if (pct < 0) return "bad";
  if (pct < 15) return "warn";
  return "good";
}

function marginToneClass(pct: number | null): string {
  const tone = marginTone(pct);
  if (tone === "good") return "text-[var(--bs-good,#15803d)]";
  if (tone === "warn") return "text-[var(--bs-warn,#a16207)]";
  if (tone === "bad") return "text-[var(--bs-bad,#b91c1c)]";
  return "text-[var(--op-muted)]";
}

function stockBadgeClass(state: StockState): string {
  if (state === "out") {
    return "border-[var(--bs-bad-line,#fecaca)] bg-[var(--bs-bad-bg,#fef2f2)] text-[var(--bs-bad,#b91c1c)]";
  }
  if (state === "low") {
    return "border-[var(--bs-warn-line,#fde68a)] bg-[var(--bs-warn-bg,#fffbeb)] text-[var(--bs-warn,#a16207)]";
  }
  return "border-[var(--bs-good-line,#a7f3d0)] bg-[var(--bs-good-bg,#ecfdf5)] text-[var(--bs-good,#15803d)]";
}

function statToneClass(
  tone: "default" | "accent" | "good" | "warn" | "bad",
): string {
  if (tone === "accent") return "text-[var(--pos-primary,#1D4B3B)]";
  if (tone === "good") return "text-[var(--bs-good,#15803d)]";
  if (tone === "warn") return "text-[var(--bs-warn,#a16207)]";
  if (tone === "bad") return "text-[var(--bs-bad,#b91c1c)]";
  return "text-[var(--op-ink)]";
}

export function BestSellersPage() {
  const {
    me,
    business,
    branchId,
    itemTypeId,
    setItemTypeId,
    itemTypes,
    branches,
    headerScopeReady,
  } = useDashboard();
  const realtime = useOptionalRealtime();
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
  const [statusFilter, setStatusFilter] = useState<StockStatusFilter>("all");
  const [search, setSearch] = useState("");
  const [flashIds, setFlashIds] = useState<Set<string>>(new Set());
  const [theme, setTheme] = useState<Theme>("light");
  const [dayRevenue, setDayRevenue] = useState<number | null>(null);
  const [daySaleCount, setDaySaleCount] = useState<number | null>(null);

  const prevQtyRef = useRef<Map<string, number>>(new Map());
  const flashTimerRef = useRef<number | null>(null);
  const requestSeqRef = useRef(0);

  useEffect(() => {
    const stored = window.localStorage.getItem(THEME_KEY);
    if (stored === "dark") setTheme("dark");
    else if (stored === "light") setTheme("light");
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: Theme = prev === "dark" ? "light" : "dark";
      window.localStorage.setItem(THEME_KEY, next);
      return next;
    });
  }, []);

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

  const stockCounts = useMemo(() => countStock(ranked), [ranked]);

  const displayed = useMemo(() => {
    const term = search.trim().toLowerCase();
    const filtered = ranked.filter((row) => {
      if (!matchesStatus(row, statusFilter)) return false;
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
  }, [ranked, search, sortKey, statusFilter]);

  const liveConnected = realtime?.connectionState === "connected";
  const currency = business?.currency?.trim() || "KES";
  const activeBranchName =
    branches.find((branch) => branch.id === branchId)?.name?.trim() ?? "";
  const itemTypeLabel = itemTypeId
    ? (itemTypes.find((type) => type.id === itemTypeId)?.label?.trim() ?? "")
    : "All departments";
  const departmentLocked =
    me?.role?.key === "grocery_clerk" && itemTypes.length === 1;
  const dayTotal = dayRevenue ?? summary.revenue;
  const dayShare =
    dayRevenue != null && dayRevenue > 0
      ? Math.min(100, (summary.revenue / dayRevenue) * 100)
      : null;

  if (!allowed) {
    return (
      <DashboardAccessDenied
        title="Best sellers"
        description="You need sales intelligence access to view the live best-sellers board."
        backHref={APP_ROUTES.sales}
        backLabel="Sales"
      />
    );
  }

  return (
    <div
      className={cn(
        "relative min-h-full bg-[var(--op-bg)]",
        theme === "dark" && styles.themeDark,
      )}
    >
      <div
        className={cn(
          DASHBOARD_MAX,
          "gap-2 pb-[calc(var(--shell-bottom-inset)+1.5rem)] sm:pb-8",
        )}
      >
        <div className="flex min-h-0 flex-1 flex-col gap-2">
          <header className="sticky top-0 z-20 shrink-0 -mx-3 bg-[var(--op-bg)] backdrop-blur-md sm:mx-0">
            <DashboardPageHero
              icon={Flame}
              title="Best sellers"
              description={
                [
                  activeBranchName || "All branches",
                  itemTypeLabel,
                  liveConnected ? "Live" : "Polling",
                  `${ranked.length} sellers`,
                ]
                  .filter(Boolean)
                  .join(" · ") || "Today's top products by units"
              }
            >
              <Link href={APP_ROUTES.sales} className={HERO_TOOL}>
                <ArrowLeft className="size-3.5" aria-hidden />
                Sales
              </Link>
              <Link
                href={`${APP_ROUTES.inventoryStock}?view=levels`}
                className={HERO_TOOL}
              >
                <Warehouse className="size-3.5" aria-hidden />
                Stock levels
              </Link>
              <button
                type="button"
                onClick={toggleTheme}
                className={HERO_TOOL}
                aria-label={
                  theme === "light"
                    ? "Switch to dark theme"
                    : "Switch to light theme"
                }
                title={
                  theme === "light"
                    ? "Switch to dark theme"
                    : "Switch to light theme"
                }
              >
                {theme === "light" ? (
                  <Moon className="size-3.5" aria-hidden />
                ) : (
                  <Sun className="size-3.5" aria-hidden />
                )}
                {theme === "light" ? "Dark" : "Light"}
              </button>
            </DashboardPageHero>
          </header>

          <div
            className={cn(
              PANEL,
              "flex min-h-0 flex-1 flex-col overflow-hidden",
            )}
          >
            <div className="flex items-center gap-1 border-b border-[var(--op-rule)] bg-[var(--op-surface)] px-2 py-1">
              <span className="shrink-0 px-1 text-[9px] font-bold uppercase tracking-[0.16em] text-[var(--pos-primary,#1D4B3B)]">
                Dept
              </span>
              <div
                className="flex min-w-0 flex-1 gap-1 overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                role="group"
                aria-label="Department"
              >
                {departmentLocked ? (
                  <span className="inline-flex min-w-0 flex-1 items-center gap-1.5 px-1.5 py-1 text-[12px] font-semibold text-[var(--op-ink)]">
                    <Lock className="size-3 shrink-0 text-[var(--op-muted)]" aria-hidden />
                    {itemTypeLabel || itemTypes[0]?.label || "Department"}
                  </span>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => setItemTypeId("")}
                      aria-pressed={!itemTypeId.trim()}
                      className={cn(
                        "h-7 shrink-0 rounded-lg px-2.5 text-[11px] font-semibold transition-colors",
                        !itemTypeId.trim()
                          ? "bg-[var(--pos-primary,#1D4B3B)] text-[var(--bs-on-accent,#fff)]"
                          : "text-[var(--op-muted)] hover:bg-[var(--op-bg)] hover:text-[var(--op-ink)]",
                      )}
                    >
                      All
                    </button>
                    {itemTypes.map((type) => {
                      const active = itemTypeId === type.id;
                      return (
                        <button
                          key={type.id}
                          type="button"
                          onClick={() => setItemTypeId(type.id)}
                          aria-pressed={active}
                          className={cn(
                            "h-7 max-w-[9rem] shrink-0 truncate rounded-lg px-2.5 text-[11px] font-semibold transition-colors",
                            active
                              ? "bg-[var(--pos-primary,#1D4B3B)] text-[var(--bs-on-accent,#fff)]"
                              : "text-[var(--op-muted)] hover:bg-[var(--op-bg)] hover:text-[var(--op-ink)]",
                          )}
                        >
                          {type.label}
                          {type.isDefault ? " ★" : ""}
                        </button>
                      );
                    })}
                  </>
                )}
              </div>
              <span className="hidden shrink-0 pl-1 text-[10px] text-[var(--op-muted)] sm:block">
                <span className="font-semibold tabular-nums text-[var(--op-ink)]">
                  {displayed.length.toLocaleString("en-KE")}
                </span>{" "}
                shown
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 border-b border-[var(--op-rule)] bg-[var(--op-surface)] px-2 py-2 lg:grid-cols-4">
              <StatTile
                label="Day revenue"
                value={loading && !lastUpdated ? "—" : fmtMoney(dayTotal, currency)}
                hint={
                  dayRevenue != null
                    ? `${fmtQty(daySaleCount ?? 0)} sales · top 100 ${dayShare != null ? Math.round(dayShare) : 0}%`
                    : "Top 100 only · day total unavailable"
                }
                tone="accent"
                progress={dayShare ?? undefined}
              />
              <StatTile
                label="Top-100 units"
                value={loading && !lastUpdated ? "—" : fmtQty(summary.units)}
                hint={`${ranked.length} sellers · ranked by units`}
              />
              <StatTile
                label="Est. margin"
                value={
                  loading && !lastUpdated
                    ? "—"
                    : fmtMarginPct(summary.marginPct)
                }
                hint="Open sell vs buy, weighted"
                tone={
                  summary.marginPct == null
                    ? "default"
                    : summary.marginPct < 0
                      ? "bad"
                      : summary.marginPct < 15
                        ? "warn"
                        : "good"
                }
              />
              <StatTile
                label="Stock alerts"
                value={
                  loading && !lastUpdated
                    ? "—"
                    : `${summary.low + summary.out}`
                }
                hint={`${summary.out} out · ${summary.low} low · ${summary.ok} covered`}
                tone={
                  summary.out > 0 ? "bad" : summary.low > 0 ? "warn" : "good"
                }
              />
            </div>

            <div className="flex min-h-6 items-center gap-2 border-b border-[var(--op-rule)] bg-[var(--op-surface)] px-2.5 py-1 text-[11px] text-[var(--op-muted)]">
              <span className="shrink-0 font-bold uppercase tracking-[0.12em] text-[var(--pos-primary,#1D4B3B)]">
                Leader
              </span>
              {summary.leader ? (
                <>
                  <span className="min-w-0 truncate font-semibold text-[var(--op-ink)]">
                    {summary.leader.name}
                  </span>
                  <span className="shrink-0">
                    {fmtQty(summary.leader.qty)} sold
                  </span>
                  <span className="shrink-0">
                    {fmtMoney(summary.leader.revenue, currency)} takings
                  </span>
                </>
              ) : (
                <span>No sales yet today.</span>
              )}
              <span className="ml-auto shrink-0 text-[var(--op-muted)]">
                Updated {displayTime(lastUpdated)}
              </span>
            </div>

            <div className="shrink-0 border-b border-[var(--op-rule)] bg-[var(--op-surface)]">
              <div className="flex items-center gap-2 px-2 py-2 md:hidden">
                <span className="relative min-w-0 flex-1">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[var(--op-muted)]"
                    aria-hidden
                  />
                  <input
                    type="search"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Search name or SKU…"
                    aria-label="Search products"
                    className={cn(
                      TOOL_BASE,
                      "h-11 w-full pl-9 text-[15px]",
                    )}
                  />
                </span>
                <select
                  value={sortKey}
                  onChange={(event) => setSortKey(event.target.value as SortKey)}
                  aria-label="Sort products"
                  className={cn(
                    TOOL_BASE,
                    "h-11 w-[9.5rem] cursor-pointer py-0 text-[13px]",
                  )}
                >
                  {SORTS.map((sort) => (
                    <option key={sort.key} value={sort.key}>
                      {sort.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => void load({ silent: true })}
                  disabled={refreshing}
                  className={cn(
                    TOOL_BASE,
                    "inline-flex h-11 w-11 shrink-0 items-center justify-center px-0",
                  )}
                  aria-label="Refresh best sellers"
                >
                  <RefreshCw
                    className={cn("size-4", refreshing && "animate-spin")}
                    aria-hidden
                  />
                </button>
              </div>

              <div className="px-2 pb-2 md:hidden">
                <StatusChips
                  value={statusFilter}
                  counts={stockCounts}
                  onChange={setStatusFilter}
                  touch
                />
              </div>

              <div className="hidden flex-wrap items-center gap-x-1.5 gap-y-1 px-2 py-2 md:flex">
                <StatusChips
                  value={statusFilter}
                  counts={stockCounts}
                  onChange={setStatusFilter}
                />
                <span className="relative min-w-0 flex-1 basis-[8rem]">
                  <Search
                    className="pointer-events-none absolute left-2 top-1/2 size-3 -translate-y-1/2 text-[var(--op-muted)]"
                    aria-hidden
                  />
                  <input
                    type="search"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Search…"
                    aria-label="Search products"
                    className={cn(TOOL_BASE, "h-7 w-full pl-7")}
                  />
                </span>
                <select
                  value={sortKey}
                  onChange={(event) => setSortKey(event.target.value as SortKey)}
                  aria-label="Sort products"
                  className={cn(TOOL_BASE, "h-7 w-[9.25rem] cursor-pointer py-0")}
                >
                  {SORTS.map((sort) => (
                    <option key={sort.key} value={sort.key}>
                      {sort.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => void load({ silent: true })}
                  disabled={refreshing}
                  className={cn(
                    TOOL_BASE,
                    "inline-flex h-7 w-7 shrink-0 items-center justify-center px-0",
                  )}
                  aria-label="Refresh best sellers"
                >
                  <RefreshCw
                    className={cn("size-3.5", refreshing && "animate-spin")}
                    aria-hidden
                  />
                </button>
              </div>
            </div>

            {error ? (
              <p className="border-b border-[var(--bs-bad-line,#fecaca)] bg-[var(--bs-bad-bg,#fef2f2)] px-3 py-1.5 text-xs text-[var(--bs-bad,#b91c1c)]">
                {error}
              </p>
            ) : null}

            {loading && raw.length === 0 ? (
              <LoadingState />
            ) : displayed.length === 0 ? (
              <EmptyState
                hasSales={ranked.length > 0}
                filtered={statusFilter !== "all" || search.trim() !== ""}
                onShowAll={() => {
                  setStatusFilter("all");
                  setSearch("");
                }}
              />
            ) : (
              <div className="min-h-0 flex-1 overflow-auto overscroll-contain pb-4 [scrollbar-width:thin]">
                <div className="divide-y divide-[var(--op-rule)] md:hidden">
                  {displayed.map((row) => (
                    <MobileCard
                      key={row.id}
                      row={row}
                      currency={currency}
                      flash={flashIds.has(row.id)}
                    />
                  ))}
                </div>

                <div className="hidden md:block">
                  <table className="w-full min-w-[760px] table-fixed border-collapse text-left">
                    <caption className="sr-only">
                      The 100 best-selling products today, ranked by units sold,
                      with stock, buying price, selling price, estimated margin
                      and revenue.
                    </caption>
                    <colgroup>
                      <col style={{ width: 42 }} />
                      <col />
                      <col style={{ width: 92 }} />
                      <col style={{ width: 92 }} />
                      <col style={{ width: 92 }} />
                      <col style={{ width: 108 }} />
                      <col style={{ width: 108 }} />
                      <col style={{ width: 116 }} />
                    </colgroup>
                    <thead>
                      <tr>
                        <th scope="col" className={cn(HEAD_CELL, "text-center")}>
                          #
                        </th>
                        <th scope="col" className={HEAD_CELL}>
                          Product
                        </th>
                        <th
                          scope="col"
                          className={cn(HEAD_CELL, "text-right")}
                        >
                          Stock
                        </th>
                        <th
                          scope="col"
                          className={cn(HEAD_CELL, "text-right")}
                        >
                          Buy
                        </th>
                        <th
                          scope="col"
                          className={cn(HEAD_CELL, "text-right")}
                        >
                          Sell
                        </th>
                        <th
                          scope="col"
                          className={cn(HEAD_CELL, "text-right")}
                        >
                          Margin
                        </th>
                        <th
                          scope="col"
                          className={cn(HEAD_CELL, "text-right")}
                        >
                          Units today
                        </th>
                        <th
                          scope="col"
                          className={cn(HEAD_CELL, "text-right")}
                        >
                          Revenue
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {displayed.map((row) => (
                        <ProductRow
                          key={row.id}
                          row={row}
                          currency={currency}
                          flash={flashIds.has(row.id)}
                        />
                      ))}
                    </tbody>
                  </table>
                </div>

                <p className="border-t border-[var(--op-rule)] px-3 py-1.5 text-center text-[11px] text-[var(--op-muted)]">
                  End of list · {displayed.length.toLocaleString("en-KE")}{" "}
                  {displayed.length === 1 ? "product" : "products"}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function StatusChips({
  value,
  counts,
  onChange,
  touch = false,
}: {
  value: StockStatusFilter;
  counts: Record<StockCountKey, number>;
  onChange: (next: StockStatusFilter) => void;
  touch?: boolean;
}) {
  return (
    <div
      className="flex max-w-full items-center gap-2 overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:basis-full"
      role="group"
      aria-label="Filter products"
    >
      <FilterGroup
        label="Stock level"
        options={STOCK_LEVEL_FILTERS}
        value={value}
        counts={counts}
        onChange={onChange}
        touch={touch}
      />
      <span
        className="h-3.5 w-px shrink-0 bg-[var(--op-rule)]"
        aria-hidden
      />
      <FilterGroup
        label="Pricing"
        options={STOCK_PRICING_FILTERS}
        value={value}
        counts={counts}
        onChange={onChange}
        touch={touch}
      />
    </div>
  );
}

function FilterGroup({
  label,
  options,
  value,
  counts,
  onChange,
  touch,
}: {
  label: string;
  options: readonly StockStatusOption[];
  value: StockStatusFilter;
  counts: Record<StockCountKey, number>;
  onChange: (next: StockStatusFilter) => void;
  touch: boolean;
}) {
  return (
    <div className="flex shrink-0 items-center gap-1">
      <span className="px-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--op-muted)]">
        {label}
      </span>
      <div className="flex shrink-0 items-center gap-1">
        {options.map((option) => (
          <FilterChip
            key={option.key}
            option={option}
            count={counts[option.countKey]}
            active={option.key === value}
            touch={touch}
            onSelect={() => onChange(option.key)}
          />
        ))}
      </div>
    </div>
  );
}

function FilterChip({
  option,
  count,
  active,
  touch,
  onSelect,
}: {
  option: StockStatusOption;
  count: number;
  active: boolean;
  touch: boolean;
  onSelect: () => void;
}) {
  const quiet = !active && count === 0;
  const tone = option.tone;
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={active}
      title={option.hint}
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-lg border transition-colors",
        touch ? "h-9 px-3 text-[12px]" : "h-7 px-2.5 text-[11px]",
        "tracking-[-0.01em] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--pos-primary,#1D4B3B)]",
        active
          ? activeChipClass(tone)
          : cn(
              "border-[var(--op-rule)] bg-[var(--op-surface)] font-medium text-[var(--op-muted)]",
              "hover:border-[var(--pos-primary,#1D4B3B)] hover:text-[var(--op-ink)]",
              quiet && "opacity-45",
            ),
      )}
    >
      <span className="whitespace-nowrap">{option.label}</span>
      <span className="tabular-nums font-semibold">{count.toLocaleString("en-KE")}</span>
    </button>
  );
}

function activeChipClass(tone: StockStatusTone): string {
  if (tone === "success") {
    return "border-[var(--bs-good-line,#a7f3d0)] bg-[var(--bs-good-bg,#ecfdf5)] font-semibold text-[var(--bs-good,#15803d)]";
  }
  if (tone === "warning") {
    return "border-[var(--bs-warn-line,#fde68a)] bg-[var(--bs-warn-bg,#fffbeb)] font-semibold text-[var(--bs-warn,#a16207)]";
  }
  if (tone === "danger" || tone === "loss") {
    return "border-[var(--bs-bad-line,#fecaca)] bg-[var(--bs-bad-bg,#fef2f2)] font-semibold text-[var(--bs-bad,#b91c1c)]";
  }
  return "border-transparent bg-[var(--pos-primary,#1D4B3B)] font-semibold text-[var(--bs-on-accent,#fff)]";
}

function StatTile({
  label,
  value,
  hint,
  tone = "default",
  progress,
}: {
  label: string;
  value: string;
  hint: string;
  tone?: "default" | "accent" | "good" | "warn" | "bad";
  progress?: number;
}) {
  return (
    <div className="rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-bg)] px-2.5 py-2">
      <p className="text-[9px] font-bold uppercase tracking-[0.16em] text-[var(--op-muted)]">
        {label}
      </p>
      <p
        className={cn(
          "mt-0.5 truncate text-[16px] font-bold leading-none tabular-nums sm:text-[18px]",
          statToneClass(tone),
        )}
      >
        {value}
      </p>
      <p className="mt-1 truncate text-[10px] text-[var(--op-muted)]">{hint}</p>
      {progress != null ? (
        <div
          className="mt-1.5 h-1 overflow-hidden rounded-full bg-[var(--op-surface)]"
          aria-hidden
        >
          <div
            className="h-full rounded-full bg-[var(--pos-primary,#1D4B3B)]"
            style={{ width: `${Math.min(100, Math.max(0, progress))}%` }}
          />
        </div>
      ) : null}
    </div>
  );
}

function ProductRow({
  row,
  currency,
  flash,
}: {
  row: BoardRow;
  currency: string;
  flash: boolean;
}) {
  const topThree = row.salesRank <= 3;
  return (
    <tr
      className={cn(
        "group transition-colors hover:bg-[var(--op-bg)]",
        topThree && "bg-[var(--op-bg)] hover:bg-[var(--op-surface)]",
        flash && styles.rowFlash,
      )}
    >
      <td className={cn(CELL, "text-center")}>
        <RankBadge rank={row.salesRank} />
      </td>
      <td className={CELL}>
        <div className="flex min-w-0 items-center gap-2">
          <div className="relative size-8 shrink-0 overflow-hidden rounded border border-[var(--op-rule)] bg-[var(--op-bg)]">
            {row.image ? (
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
              <p className="truncate text-[12px] font-semibold text-[var(--op-ink)]">
                {row.name}
              </p>
              {topThree ? (
                <Flame
                  className="size-3 shrink-0 text-[var(--pos-primary,#1D4B3B)]"
                  aria-hidden
                />
              ) : null}
            </div>
            <p className="mt-0.5 truncate text-[10px] text-[var(--op-muted)]">
              {row.sku ?? "No SKU"}
            </p>
          </div>
        </div>
      </td>
      <td className={cn(CELL, "text-right")}>
        <span
          className={cn(
            "inline-flex rounded border px-1.5 py-0.5 text-[10px] font-semibold tabular-nums",
            stockBadgeClass(row.stockState),
          )}
        >
          {fmtQty(row.stock)}
        </span>
      </td>
      <td
        className={cn(
          CELL,
          "text-right text-[12px] tabular-nums text-[var(--op-ink)]",
        )}
      >
        {row.buy > 0 ? fmtMoney(row.buy, currency) : "—"}
      </td>
      <td
        className={cn(
          CELL,
          "text-right text-[12px] font-semibold tabular-nums text-[var(--op-ink)]",
        )}
      >
        {row.sell > 0 ? fmtMoney(row.sell, currency) : "—"}
      </td>
      <td
        className={cn(
          CELL,
          "text-right text-[12px] font-semibold tabular-nums",
          marginToneClass(row.marginPct),
        )}
      >
        {fmtMarginPct(row.marginPct)}
        {row.marginPct != null ? (
          <span className="ml-1 text-[9px] font-normal text-[var(--op-muted)]">
            {fmtMoney(row.marginKes, currency)}
          </span>
        ) : null}
      </td>
      <td className={cn(CELL, "text-right")}>
        <SoldBadge row={row} />
      </td>
      <td
        className={cn(
          CELL,
          "text-right text-[12px] font-semibold tabular-nums text-[var(--op-ink)]",
        )}
      >
        {fmtMoney(row.revenue, currency)}
      </td>
    </tr>
  );
}

function MobileCard({
  row,
  currency,
  flash,
}: {
  row: BoardRow;
  currency: string;
  flash: boolean;
}) {
  return (
    <article
      className={cn(
        "px-3 py-2.5 transition-colors",
        row.salesRank <= 3 && "bg-[var(--op-bg)]",
        flash && styles.rowFlash,
      )}
    >
      <div className="flex items-start gap-2.5">
        <RankBadge rank={row.salesRank} />
        <div className="relative size-9 shrink-0 overflow-hidden rounded border border-[var(--op-rule)] bg-[var(--op-bg)]">
          {row.image ? (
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
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-semibold text-[var(--op-ink)]">
            {row.name}
          </p>
          <p className="mt-0.5 truncate text-[10px] text-[var(--op-muted)]">
            {row.sku ?? "No SKU"}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-[16px] font-bold leading-none tabular-nums text-[var(--pos-primary,#1D4B3B)]">
            {fmtQty(row.qty)}
          </p>
          <p className="mt-0.5 text-[10px] text-[var(--op-muted)]">
            {fmtMoney(row.revenue, currency)}
          </p>
          <p className="mt-0.5 inline-flex items-center gap-0.5 text-[9px] font-semibold text-[var(--op-muted)]">
            {row.delta > 0 ? (
              <ArrowUpRight className="size-2.5" aria-hidden />
            ) : row.delta < 0 ? (
              <ArrowDownRight className="size-2.5" aria-hidden />
            ) : null}
            {row.delta === 0
              ? "flat"
              : `${row.delta > 0 ? "+" : "−"}${fmtQty(Math.abs(row.delta))} vs yest.`}
          </p>
        </div>
      </div>
      <div className="mt-2 grid grid-cols-4 gap-1.5">
        <MobileStat label="Sell" value={row.sell > 0 ? fmtMoney(row.sell, currency) : "—"} />
        <MobileStat label="Buy" value={row.buy > 0 ? fmtMoney(row.buy, currency) : "—"} />
        <MobileStat
          label="Margin"
          value={fmtMarginPct(row.marginPct)}
          className={marginToneClass(row.marginPct)}
        />
        <MobileStat
          label="Stock"
          value={fmtQty(row.stock)}
          className={stockBadgeClass(row.stockState)}
        />
      </div>
    </article>
  );
}

function MobileStat({
  label,
  value,
  className,
}: {
  label: string;
  value: string;
  className?: string;
}) {
  return (
    <div>
      <p className="text-[9px] font-semibold uppercase tracking-[0.08em] text-[var(--op-muted)]">
        {label}
      </p>
      <p
        className={cn(
          "mt-0.5 truncate text-[11px] font-semibold tabular-nums text-[var(--op-ink)]",
          className,
        )}
      >
        {value}
      </p>
    </div>
  );
}

function SoldBadge({ row }: { row: BoardRow }) {
  return (
    <span className="inline-flex min-w-[68px] flex-col items-end rounded bg-[var(--pos-primary,#1D4B3B)] px-1.5 py-0.5 tabular-nums text-[var(--bs-on-accent,#fff)]">
      <span className="text-[12px] font-bold leading-tight">
        {fmtQty(row.qty)}
      </span>
      <span className="inline-flex items-center gap-0.5 text-[9px] leading-tight opacity-80">
        {row.delta > 0 ? (
          <ArrowUpRight className="size-2.5" aria-hidden />
        ) : row.delta < 0 ? (
          <ArrowDownRight className="size-2.5" aria-hidden />
        ) : null}
        {row.delta === 0
          ? "flat"
          : `${row.delta > 0 ? "+" : "−"}${fmtQty(Math.abs(row.delta))}`}
      </span>
    </span>
  );
}

function RankBadge({ rank }: { rank: number }) {
  if (rank === 1) {
    return (
      <span className="inline-grid size-6 shrink-0 place-items-center rounded bg-[var(--pos-primary,#1D4B3B)] text-[11px] font-bold tabular-nums text-[var(--bs-on-accent,#fff)]">
        1
      </span>
    );
  }
  if (rank <= 3) {
    return (
      <span className="inline-grid size-6 shrink-0 place-items-center rounded border border-[var(--op-rule)] bg-[var(--op-surface)] text-[11px] font-bold tabular-nums text-[var(--op-ink)]">
        {rank}
      </span>
    );
  }
  return (
    <span className="inline-block min-w-6 shrink-0 text-center text-[11px] font-semibold tabular-nums text-[var(--op-muted)]">
      {rank}
    </span>
  );
}

function LoadingState() {
  return (
    <div className="min-h-0 flex-1 overflow-hidden">
      {Array.from({ length: 10 }).map((_, index) => (
        <div
          key={index}
          className="flex items-center gap-3 border-b border-[var(--op-rule)] px-3 py-3 last:border-b-0"
        >
          <span className="size-6 animate-pulse rounded bg-[var(--op-bg)]" />
          <span className="size-8 animate-pulse rounded bg-[var(--op-bg)]" />
          <div className="min-w-0 flex-1">
            <span className="block h-3 w-48 max-w-full animate-pulse rounded bg-[var(--op-bg)]" />
            <span className="mt-1.5 block h-2 w-24 animate-pulse rounded bg-[var(--op-bg)]" />
          </div>
          <span className="hidden h-6 w-16 animate-pulse rounded bg-[var(--op-bg)] sm:block" />
          <span className="h-6 w-14 animate-pulse rounded bg-[var(--op-bg)]" />
        </div>
      ))}
    </div>
  );
}

function EmptyState({
  hasSales,
  filtered,
  onShowAll,
}: {
  hasSales: boolean;
  filtered: boolean;
  onShowAll: () => void;
}) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-2 px-4 py-12 text-center text-[13px]">
      <Package className="size-6 text-[var(--op-muted)]" aria-hidden />
      <p className="font-medium text-[var(--op-ink)]">
        {hasSales ? "Nothing matches this view" : "No sales yet today"}
      </p>
      <p className="max-w-sm text-[11px] text-[var(--op-muted)]">
        {hasSales
          ? "Try another department, search, or stock filter."
          : "Ring up a sale on the till and it lands here."}
      </p>
      {filtered ? (
        <button
          type="button"
          onClick={onShowAll}
          className="mt-1 rounded-lg border border-[var(--op-rule)] bg-[var(--op-surface)] px-2.5 py-1 text-[12px] font-semibold text-[var(--op-muted)] transition-colors hover:text-[var(--pos-primary,#1D4B3B)]"
        >
          Show all items
        </button>
      ) : null}
    </div>
  );
}
