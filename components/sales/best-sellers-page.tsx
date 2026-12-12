"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  BarChart3,
  Crown,
  Flame,
  Moon,
  Package,
  Percent,
  RefreshCw,
  Search,
  Sun,
} from "lucide-react";

import { useDashboard } from "@/components/dashboard-provider";
import { useOptionalRealtime } from "@/components/realtime-provider";
import { getSessionTokens, hasAccessSession } from "@/lib/auth";
import { fetchItemVelocity, fetchSalesByHour, type ItemVelocityRow } from "@/lib/api";
import { presetRange } from "@/lib/analytics-date-range";
import { APP_ROUTES } from "@/lib/config";
import { hasPermission, Permission } from "@/lib/permissions";
import { getRealtimeClient } from "@/lib/realtime";
import { cn } from "@/lib/utils";

import styles from "./best-sellers-page.module.css";

const ACCENT = "var(--bs-accent)";
const LIMIT = 100;
const FETCH_CAP = 500;
const POLL_MS = 20_000;
const FLASH_MS = 2_200;
const THEME_KEY = "kiosk.best-sellers.theme.v3";

type Theme = "dark" | "light";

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
  good: "text-[var(--bs-good)]",
  warn: "text-[var(--bs-warn-text)]",
  bad: "text-[var(--bs-bad-text)]",
  muted: "text-[var(--bs-muted-2)]",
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
  const { me, business, branchId, itemTypeId, headerScopeReady } = useDashboard();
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
  const [stockFilter, setStockFilter] = useState<StockFilter>("all");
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
    if (stored === "light" || stored === "dark") setTheme(stored);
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
  const currency = business?.currency?.trim() || "KES";
  const scopeLabel = branchId.trim()
    ? "Selected branch"
    : "All branches";
  const dayTotal = dayRevenue ?? summary.revenue;
  const dayShare =
    dayRevenue != null && dayRevenue > 0
      ? Math.min(100, (summary.revenue / dayRevenue) * 100)
      : null;

  if (!allowed) {
    return (
      <div
        className={cn(
          "relative -mx-3 -mt-2 min-h-full bg-[var(--bs-bg)] px-3 pt-10 pb-10 text-[var(--bs-ink)] sm:-mx-4 sm:-mt-3 sm:px-4 xl:-m-6 xl:p-10",
          theme === "light" ? styles.themeLight : styles.themeDark,
        )}
      >
        <div className="mx-auto w-full max-w-xl rounded-2xl border border-[var(--bs-line-2)] bg-[var(--bs-panel)] p-6 text-center">
          <Flame className="mx-auto size-8 text-[var(--bs-accent)]" aria-hidden />
          <h1 className="mt-3 text-lg font-black uppercase tracking-[0.04em]">
            Best sellers is restricted
          </h1>
          <p className="mt-1 text-sm text-[var(--bs-muted)]">
            Your role needs{" "}
            <code className="rounded bg-[var(--bs-line)] px-1.5 py-0.5 text-[var(--bs-accent)]">
              {Permission.SalesIntelligenceRead}
            </code>{" "}
            to open the live sales book.
          </p>
          <Link
            href={APP_ROUTES.sales}
            className="mt-4 inline-flex h-10 items-center rounded-lg bg-[var(--bs-accent)] px-4 text-sm font-bold text-[var(--bs-accent-ink)]"
          >
            Back to sales
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "relative -mx-3 -mt-2 min-h-full bg-[var(--bs-bg)] px-3 pt-2 pb-10 text-[var(--bs-ink)] sm:-mx-4 sm:-mt-3 sm:px-4 sm:pt-3 xl:-m-6 xl:p-6",
        theme === "light" ? styles.themeLight : styles.themeDark,
        styles.gridGlow,
      )}
    >
      <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-3">
        {/* ── Book header ─────────────────────────────────────────────── */}
        <header className="flex flex-col gap-3 py-1 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <div
              className="grid size-11 shrink-0 place-items-center rounded-xl text-[var(--bs-accent-ink)] shadow-[0_0_34px_var(--bs-accent-glow)]"
              style={{ backgroundColor: ACCENT }}
            >
              <Flame className="size-6" strokeWidth={2.5} aria-hidden />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-[18px] font-black uppercase leading-none tracking-[-0.02em] text-[var(--bs-ink-strong)] sm:text-[22px]">
                  Best sellers
                </h1>
                <span className="rounded-full bg-[var(--bs-accent)] px-2 py-0.5 text-[9px] font-black uppercase tracking-[0.16em] text-[var(--bs-accent-ink)]">
                  Top 100
                </span>
              </div>
              <p className="mt-1 truncate text-[11px] text-[var(--bs-muted)]">
                Units sold today · {scopeLabel} · {currency} · updated{" "}
                {displayTime(lastUpdated)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={cn(
                "inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-[10px] font-black uppercase tracking-[0.14em]",
                liveConnected
                  ? "border-[var(--bs-accent-line)] bg-[var(--bs-accent-soft)] text-[var(--bs-good)]"
                  : "border-[var(--bs-line-3)] bg-[var(--bs-panel)] text-[var(--bs-muted)]",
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
                  liveConnected ? "bg-[var(--bs-accent)]" : "bg-[var(--bs-muted)]",
                  liveConnected && styles.liveDot,
                )}
              />
              {liveConnected ? "Live" : "Polling"}
            </span>
            <button
              type="button"
              onClick={() => void load({ silent: true })}
              disabled={refreshing}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--bs-line-3)] bg-[var(--bs-panel)] px-3 text-[11px] font-bold text-[var(--bs-ink-soft)] transition-colors hover:border-[var(--bs-accent)] hover:text-[var(--bs-accent)] disabled:opacity-60"
            >
              <RefreshCw
                className={cn("size-3.5", refreshing && "animate-spin")}
                aria-hidden
              />
              Refresh
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={
                theme === "dark"
                  ? "Switch to light theme"
                  : "Switch to dark theme"
              }
              title={
                theme === "dark"
                  ? "Switch to light theme"
                  : "Switch to dark theme"
              }
              className="inline-flex size-9 items-center justify-center rounded-full border border-[var(--bs-line-3)] bg-[var(--bs-panel)] text-[var(--bs-ink-soft)] transition-colors hover:border-[var(--bs-accent)] hover:text-[var(--bs-accent)]"
            >
              {theme === "dark" ? (
                <Sun className="size-4" aria-hidden />
              ) : (
                <Moon className="size-4" aria-hidden />
              )}
            </button>
          </div>
        </header>

        {/* ── Market strip ────────────────────────────────────────────── */}
        <section
          aria-label="Today's top-100 summary"
          className="grid grid-cols-2 gap-2 lg:grid-cols-4"
        >
          <StatTile
            icon={<Banknote className="size-4" aria-hidden />}
            label="Day revenue"
            value={loading && !lastUpdated ? "—" : fmtMoney(dayTotal)}
            hint={
              dayRevenue != null
                ? `${fmtQty(daySaleCount ?? 0)} sales · top 100 ${dayShare != null ? Math.round(dayShare) : 0}%`
                : "Top 100 only · day total unavailable"
            }
            accent="lime"
            progress={dayShare ?? undefined}
          />
          <StatTile
            icon={<BarChart3 className="size-4" aria-hidden />}
            label="Top-100 units"
            value={loading && !lastUpdated ? "—" : fmtQty(summary.units)}
            hint={`${ranked.length} sellers · ranked by units`}
            accent="neutral"
          />
          <StatTile
            icon={<Percent className="size-4" aria-hidden />}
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
            icon={<AlertTriangle className="size-4" aria-hidden />}
            label="Stock alerts"
            value={
              loading && !lastUpdated
                ? "—"
                : `${summary.low + summary.out}`
            }
            hint={`${summary.out} out · ${summary.low} low · ${summary.ok} covered`}
            accent={summary.out > 0 ? "bad" : summary.low > 0 ? "warn" : "good"}
          />
        </section>

        {/* ── Podium ──────────────────────────────────────────────────── */}
        {ranked.length > 0 ? <PodiumStrip rows={ranked.slice(0, 3)} /> : null}

        {/* ── Controls ────────────────────────────────────────────────── */}
        <div className="sticky top-0 z-20 -mx-3 border-y border-[var(--bs-line-strong)] bg-[var(--bs-bg)] px-3 py-2 backdrop-blur sm:-mx-4 sm:px-4 xl:-mx-6 xl:px-6">
          <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative min-w-0 flex-1 lg:max-w-sm">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[var(--bs-faint-2)]"
                aria-hidden
              />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Find a product or SKU"
                aria-label="Search products"
                className="h-10 w-full rounded-lg border border-[var(--bs-line-2)] bg-[var(--bs-panel)] pl-9 pr-3 text-[13px] text-[var(--bs-ink)] outline-none placeholder:text-[var(--bs-faint-2)] focus:border-[var(--bs-accent)]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[9px] font-bold uppercase tracking-[0.16em] text-[var(--bs-faint-2)]">
                Rank by
              </span>
              {SORTS.map((sort) => (
                <button
                  key={sort.key}
                  type="button"
                  onClick={() => setSortKey(sort.key)}
                  aria-pressed={sortKey === sort.key}
                  className={cn(
                    "h-8 rounded-md border px-2.5 text-[11px] font-bold transition-colors",
                    sortKey === sort.key
                      ? "border-[var(--bs-accent)] bg-[var(--bs-accent)] text-[var(--bs-accent-ink)]"
                      : "border-[var(--bs-line-2)] bg-[var(--bs-panel)] text-[var(--bs-muted-4)] hover:border-[var(--bs-faint)] hover:text-[var(--bs-ink)]",
                  )}
                >
                  {sort.label}
                </button>
              ))}

              <span className="mx-1 h-5 w-px bg-[var(--bs-line-2)]" aria-hidden />
              {STOCK_FILTERS.map((filter) => (
                <button
                  key={filter.key}
                  type="button"
                  onClick={() => setStockFilter(filter.key)}
                  aria-pressed={stockFilter === filter.key}
                  className={cn(
                    "h-8 rounded-md px-2 text-[10px] font-bold uppercase tracking-[0.08em] transition-colors",
                    stockFilter === filter.key
                      ? "bg-[var(--bs-chip-bg)] text-[var(--bs-good)]"
                      : "text-[var(--bs-muted-3)] hover:text-[var(--bs-ink)]",
                  )}
                >
                  {filter.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {error ? (
          <div className="flex items-center gap-3 rounded-xl border border-[var(--bs-bad-line)] bg-[var(--bs-bad-bg)] px-4 py-3 text-[12px] text-[var(--bs-bad-text)]">
            <AlertTriangle className="size-4 shrink-0" aria-hidden />
            <span className="min-w-0 flex-1">{error}</span>
            <button
              type="button"
              onClick={() => void load()}
              className="shrink-0 rounded-md bg-[var(--bs-bad)] px-3 py-1.5 text-[11px] font-bold text-[var(--bs-bad-ink)]"
            >
              Try again
            </button>
          </div>
        ) : null}

        {/* ── The book ────────────────────────────────────────────────── */}
        <div className="overflow-hidden rounded-xl border border-[var(--bs-line-strong)] bg-[var(--bs-panel-2)]">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <caption className="sr-only">
                The 100 best-selling products today, ranked by units sold, with
                selling price, buying price, estimated margin, stock and
                revenue.
              </caption>
              <thead>
                <tr className="border-b border-[var(--bs-line-strong)] text-[9px] uppercase tracking-[0.16em] text-[var(--bs-muted-2)]">
                  <th scope="col" className="w-12 px-2 py-2.5 text-center font-bold">
                    #
                  </th>
                  <th scope="col" className="min-w-[150px] px-2 py-2.5 font-bold">
                    Product
                  </th>
                  <th
                    scope="col"
                    className="hidden px-2 py-2.5 text-right font-bold lg:table-cell"
                  >
                    Sell
                  </th>
                  <th
                    scope="col"
                    className="hidden px-2 py-2.5 text-right font-bold lg:table-cell"
                  >
                    Buy
                  </th>
                  <th
                    scope="col"
                    className="hidden px-2 py-2.5 text-right font-bold lg:table-cell"
                  >
                    Margin
                  </th>
                  <th
                    scope="col"
                    className="hidden px-2 py-2.5 text-right font-bold lg:table-cell"
                  >
                    Stock
                  </th>
                  <th scope="col" className="px-2 py-2.5 text-right font-bold">
                    Units today
                  </th>
                  <th
                    scope="col"
                    className="hidden px-2 py-2.5 text-right font-bold lg:table-cell"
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
                        className="mx-auto size-7 text-[var(--bs-faint)]"
                        aria-hidden
                      />
                      <p className="mt-2 text-[13px] font-semibold text-[var(--bs-ink-soft)]">
                        {ranked.length === 0
                          ? "No sales yet today"
                          : "Nothing matches this view"}
                      </p>
                      <p className="mt-1 text-[11px] text-[var(--bs-muted-2)]">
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

        <p className="px-1 text-[10px] leading-relaxed text-[var(--bs-faint-2)]">
          Ranked by units sold today. Margin uses the open selling price (branch
          price first, then shelf price) minus the buying price, before
          discounts and fees. Stock is branch on-hand when a branch is selected.
        </p>
      </div>
    </div>
  );
}

function StatTile({
  icon,
  label,
  value,
  hint,
  accent,
  progress,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  hint: string;
  accent: "lime" | "neutral" | "good" | "warn" | "bad" | "muted";
  progress?: number;
}) {
  const valueTone =
    accent === "lime" || accent === "good"
      ? "text-[var(--bs-good)]"
      : accent === "warn"
        ? "text-[var(--bs-warn-text)]"
        : accent === "bad"
          ? "text-[var(--bs-bad-text)]"
          : "text-[var(--bs-ink)]";

  return (
    <div className="relative overflow-hidden rounded-xl border border-[var(--bs-line-strong)] bg-[var(--bs-panel)] px-3 py-2.5">
      <div
        className="absolute inset-x-0 top-0 h-px"
        style={{
          background:
            accent === "bad"
              ? "linear-gradient(90deg, transparent, var(--bs-bad), transparent)"
              : accent === "warn"
                ? "linear-gradient(90deg, transparent, var(--bs-warn), transparent)"
                : "linear-gradient(90deg, transparent, var(--bs-accent), transparent)",
        }}
        aria-hidden
      />
      <div className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-[0.16em] text-[var(--bs-muted-2)]">
        <span className="text-[var(--bs-muted)]">{icon}</span>
        {label}
      </div>
      <p
        className={cn(
          "mt-1 truncate text-[19px] font-black leading-none tabular-nums sm:text-[22px]",
          valueTone,
        )}
      >
        {value}
      </p>
      <p className="mt-1 truncate text-[10px] text-[var(--bs-faint-2)]">{hint}</p>
      {progress != null ? (
        <div
          className="mt-1.5 h-1 overflow-hidden rounded-full bg-[var(--bs-line)]"
          aria-hidden
        >
          <div
            className="h-full rounded-full"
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

function medalTone(rank: number): {
  label: string;
  card: string;
  medal: string;
  bar: string;
} {
  if (rank === 1) {
    return {
      label: "Champion",
      card: "border-[var(--bs-gold-line)] shadow-[0_14px_40px_-30px_var(--bs-gold)]",
      medal:
        "border-[var(--bs-gold-line)] bg-[var(--bs-gold-bg)] text-[var(--bs-gold-ink)]",
      bar: "var(--bs-gold)",
    };
  }
  if (rank === 2) {
    return {
      label: "Runner-up",
      card: "border-[var(--bs-silver-line)]",
      medal:
        "border-[var(--bs-silver-line)] bg-[var(--bs-silver-bg)] text-[var(--bs-silver-ink)]",
      bar: "var(--bs-silver)",
    };
  }
  return {
    label: "Third place",
    card: "border-[var(--bs-bronze-line)]",
    medal:
      "border-[var(--bs-bronze-line)] bg-[var(--bs-bronze-bg)] text-[var(--bs-bronze-ink)]",
    bar: "var(--bs-bronze)",
  };
}

/** The top three, on the podium: a champion card in gold and the two behind it in silver and bronze. */
function PodiumStrip({ rows }: { rows: BoardRow[] }) {
  if (rows.length === 0) return null;
  const leaderQty = rows[0]?.qty ?? 0;
  return (
    <section
      aria-label="Today's top three sellers"
      className="hidden grid-cols-1 gap-2 sm:grid sm:grid-cols-3"
    >
      {rows.map((row) => {
        const tone = medalTone(row.salesRank);
        const share = sharePct(row.qty, leaderQty);
        return (
          <article
            key={row.id}
            className={cn(
              "relative overflow-hidden rounded-xl border bg-[var(--bs-panel)] px-3 py-2.5",
              styles.podiumCard,
              tone.card,
            )}
          >
            <span
              className="absolute inset-x-0 top-0 h-px"
              style={{
                background: `linear-gradient(90deg, transparent, ${tone.bar}, transparent)`,
              }}
              aria-hidden
            />
            <div className="flex items-center gap-2.5">
              <span
                className={cn(
                  "grid size-9 shrink-0 place-items-center rounded-lg border text-[13px] font-black",
                  tone.medal,
                )}
              >
                {row.salesRank === 1 ? (
                  <Crown className="size-4" aria-hidden />
                ) : (
                  row.salesRank
                )}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[12.5px] font-bold text-[var(--bs-ink)]">
                  {row.name}
                </p>
                <p className="mt-0.5 text-[9px] font-black uppercase tracking-[0.14em] text-[var(--bs-muted-2)]">
                  {tone.label}
                </p>
              </div>
              <div className="text-right">
                <p className="text-[18px] font-black leading-none tabular-nums text-[var(--bs-ink-strong)]">
                  {fmtQty(row.qty)}
                </p>
                <p className="mt-0.5 text-[8.5px] font-bold uppercase tracking-[0.12em] text-[var(--bs-muted-2)]">
                  sold
                </p>
              </div>
            </div>
            <div className="mt-2 flex items-center justify-between gap-2 text-[10px] tabular-nums">
              <span className="font-bold text-[var(--bs-ink-soft)]">
                {fmtMoney(row.revenue)}
              </span>
              <span className={cn("font-bold", marginTextClass(row.marginPct))}>
                {row.marginPct == null
                  ? "no cost"
                  : `${fmtMarginPct(row.marginPct)} margin`}
              </span>
            </div>
            <div
              className="mt-1.5 h-1 overflow-hidden rounded-full bg-[var(--bs-line)]"
              aria-hidden
            >
              <div
                className={cn("h-full rounded-full", styles.barGrow)}
                style={{ width: `${share}%`, backgroundColor: tone.bar }}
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
        "group border-b border-[var(--bs-line)] align-middle transition-colors last:border-b-0 hover:bg-[var(--bs-hover)]",
        styles.rowIn,
        topThree &&
        styles.topThree,
        flash && styles.rowFlash,
      )}
      style={
        index < 12
          ? { animationDelay: `${Math.min(index, 11) * 24}ms` }
          : undefined
      }
    >
      <td className="px-2 py-2.5 text-center">
        <RankBadge rank={row.salesRank} />
      </td>

      <td className="px-2 py-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="relative size-9 shrink-0 overflow-hidden rounded-lg border border-[var(--bs-line-2)] bg-[var(--bs-cell-2)]">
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
                className="absolute inset-0 m-auto size-4 text-[var(--bs-faint)]"
                aria-hidden
              />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-1.5">
              <p className="truncate text-[12.5px] font-semibold text-[var(--bs-ink)] sm:text-[13px]">
                {row.name}
              </p>
              {row.salesRank === 1 ? (
                <Crown
                  className="size-3 shrink-0 text-[var(--bs-gold)]"
                  aria-hidden
                />
              ) : topThree ? (
                <Flame
                  className="size-3 shrink-0 text-[var(--bs-accent)]"
                  aria-hidden
                />
              ) : null}
            </div>
            <p className="mt-0.5 truncate text-[9.5px] uppercase tracking-[0.08em] text-[var(--bs-faint-2)]">
              {row.sku ?? "No SKU"}
            </p>
            <p className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5 text-[9.5px] font-semibold tabular-nums text-[var(--bs-muted)] lg:hidden">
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

      <td className="hidden px-1.5 py-2.5 text-right lg:table-cell">
        <PriceCell value={fmtPrice(row.sell)} />
      </td>

      <td className="hidden px-1.5 py-2.5 text-right lg:table-cell">
        <PriceCell value={fmtPrice(row.buy)} />
      </td>

      <td className="hidden px-1.5 py-2.5 text-right lg:table-cell">
        <span
          className={cn(
            "inline-flex min-w-[76px] flex-col items-end rounded-md border px-2 py-1 tabular-nums",
            cellToneClass(marginCellTone),
          )}
        >
          <span className="text-[12px] font-bold leading-tight">
            {fmtMarginPct(row.marginPct)}
          </span>
          <span className="text-[9px] font-semibold leading-tight opacity-70">
            {row.marginPct == null ? "no cost" : fmtMoney(row.marginKes)}
          </span>
        </span>
      </td>

      <td className="hidden px-1.5 py-2.5 text-right lg:table-cell">
        <span
          className={cn(
            "inline-flex min-w-[62px] flex-col items-end rounded-md border px-2 py-1 tabular-nums",
            cellToneClass(stockCellTone),
          )}
        >
          <span className="text-[12px] font-bold leading-tight">
            {fmtQty(row.stock)}
          </span>
          <span className="text-[8.5px] font-bold uppercase leading-tight tracking-[0.08em] opacity-70">
            {row.stockState === "out"
              ? "out"
              : row.stockState === "low"
                ? "low"
                : "in stock"}
          </span>
        </span>
      </td>

      <td className="px-1.5 py-2.5 text-right">
        <div className="ml-auto inline-flex w-[78px] flex-col gap-1">
          <span
            className="inline-flex w-full flex-col items-end rounded-md px-2 py-1 tabular-nums text-[var(--bs-accent-ink)]"
            style={{ backgroundColor: ACCENT }}
          >
            <span className="text-[13px] font-black leading-tight">
              {fmtQty(row.qty)}
            </span>
            <span className="inline-flex items-center gap-0.5 text-[8.5px] font-bold leading-tight">
              {row.delta > 0 ? (
                <>
                  <ArrowUpRight className="size-2.5" aria-hidden />
                  {fmtQty(row.delta)}
                </>
              ) : row.delta < 0 ? (
                <>
                  <ArrowDownRight className="size-2.5" aria-hidden />
                  {fmtQty(Math.abs(row.delta))}
                </>
              ) : (
                "—"
              )}
              <span className="font-semibold opacity-60">vs yest.</span>
            </span>
          </span>
          <span
            className="h-1 w-full overflow-hidden rounded-full bg-[var(--bs-line)]"
            aria-hidden
          >
            <span
              className={cn("block h-full rounded-full", styles.barGrow)}
              style={{ width: `${share}%`, backgroundColor: ACCENT }}
            />
          </span>
        </div>
      </td>

      <td className="hidden px-2 py-2.5 text-right tabular-nums lg:table-cell">
        <span className="text-[12px] font-bold text-[var(--bs-ink-soft)]">
          {fmtMoney(row.revenue)}
        </span>
      </td>
    </tr>
  );
}

function PriceCell({ value }: { value: string }) {
  return (
    <span className="inline-flex min-w-[72px] justify-end rounded-md border border-[var(--bs-line-2)] bg-[var(--bs-cell)] px-2 py-1.5 text-[12px] font-bold tabular-nums text-[var(--bs-ink-soft)] transition-colors group-hover:border-[var(--bs-faint)]">
      {value}
    </span>
  );
}

function RankBadge({ rank }: { rank: number }) {
  if (rank === 1) {
    return (
      <span className="inline-grid size-7 place-items-center rounded-md border border-[var(--bs-gold-line)] bg-[var(--bs-gold-bg)] text-[12px] font-black text-[var(--bs-gold-ink)]">
        1
      </span>
    );
  }
  if (rank <= 3) {
    return (
      <span
        className={cn(
          "inline-grid size-7 place-items-center rounded-md border text-[12px] font-black",
          rank === 2
            ? "border-[var(--bs-silver-line)] bg-[var(--bs-silver-bg)] text-[var(--bs-silver-ink)]"
            : "border-[var(--bs-bronze-line)] bg-[var(--bs-bronze-bg)] text-[var(--bs-bronze-ink)]",
        )}
      >
        {rank}
      </span>
    );
  }
  return (
    <span className="inline-block min-w-7 text-[11px] font-bold tabular-nums text-[var(--bs-muted-2)]">
      {rank}
    </span>
  );
}

function SkeletonRows() {
  return (
    <>
      {Array.from({ length: 10 }).map((_, index) => (
        <tr key={index} className="border-b border-[var(--bs-line)] last:border-b-0">
          <td className="px-2 py-3 text-center">
            <span className="inline-block size-6 animate-pulse rounded bg-[var(--bs-line)]" />
          </td>
          <td className="px-2 py-3">
            <div className="flex items-center gap-2.5">
              <span className="size-9 animate-pulse rounded-lg bg-[var(--bs-line)]" />
              <div className="min-w-0 flex-1">
                <span className="block h-3 w-40 max-w-full animate-pulse rounded bg-[var(--bs-line)]" />
                <span className="mt-1.5 block h-2 w-24 animate-pulse rounded bg-[var(--bs-cell-2)]" />
              </div>
            </div>
          </td>
          <td className="hidden px-2 py-3 lg:table-cell">
            <span className="ml-auto block h-6 w-16 animate-pulse rounded bg-[var(--bs-line)]" />
          </td>
          <td className="hidden px-2 py-3 lg:table-cell">
            <span className="ml-auto block h-6 w-16 animate-pulse rounded bg-[var(--bs-line)]" />
          </td>
          <td className="hidden px-2 py-3 lg:table-cell">
            <span className="ml-auto block h-6 w-16 animate-pulse rounded bg-[var(--bs-line)]" />
          </td>
          <td className="hidden px-2 py-3 lg:table-cell">
            <span className="ml-auto block h-6 w-14 animate-pulse rounded bg-[var(--bs-line)]" />
          </td>
          <td className="px-2 py-3">
            <span className="ml-auto block h-6 w-16 animate-pulse rounded bg-[var(--bs-line)]" />
          </td>
          <td className="hidden px-2 py-3 lg:table-cell">
            <span className="ml-auto block h-6 w-20 animate-pulse rounded bg-[var(--bs-line)]" />
          </td>
        </tr>
      ))}
    </>
  );
}

function cellToneClass(tone: "good" | "warn" | "bad" | "muted"): string {
  if (tone === "good") {
    return "border-[var(--bs-good-line)] bg-[var(--bs-good-bg)] text-[var(--bs-good)]";
  }
  if (tone === "warn") {
    return "border-[var(--bs-warn-line)] bg-[var(--bs-warn-bg)] text-[var(--bs-warn-text)]";
  }
  if (tone === "bad") {
    return "border-[var(--bs-bad-line)] bg-[var(--bs-bad-bg)] text-[var(--bs-bad-text)]";
  }
  return "border-[var(--bs-line-2)] bg-[var(--bs-cell)] text-[var(--bs-muted)]";
}
