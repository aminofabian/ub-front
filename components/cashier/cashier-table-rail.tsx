"use client";

import Image from "next/image";
import { Pencil, Plus, Table2 } from "lucide-react";

import { formatMoneyAmount } from "@/components/cashier/count-up-money";
import {
  CART_STALE_MS,
  MAX_CARTS,
} from "@/lib/cart-session";
import type { RestaurantTableRecord } from "@/lib/restaurant-api";
import { cn } from "@/lib/utils";

import cartTabMotion from "./cart-tab-motion.module.css";

/**
 * One row in the table rail. Same shape as the cart tab strip, plus the floor
 * table this bill sits at (a bar's tables are the restaurant floor's tables).
 */
export type CashierTableRailTab = {
  id: string;
  label: string;
  itemCount: number;
  grandTotal: number;
  /** held = parked ticket, empty = free table, open = local cart with lines */
  kind: "held" | "empty" | "open";
  /** Age in ms — time since this table last changed. */
  ageMs: number;
  /** Server-sync status for the tab (idle = synced). */
  syncStatus?: string;
  /** M-Pesa on this table: waiting for a till payment, or paid and ready to close. */
  mpesa?: "listening" | "paid";
  /** The lane number a bill opened with, for a till with no floor tables. */
  tableNo?: number | null;
  /** The floor table this bill sits at, when the shop seats people. */
  tableId?: string | null;
  tableName?: string | null;
};

type CashierTableRailProps = {
  tabs: CashierTableRailTab[];
  activeCartId: string;
  currency: string;
  canCreateCart: boolean;
  onCreateCart: () => void;
  onSwitchCart: (id: string) => void;
  /**
   * The branch's real tables, from the restaurant floor. A non-empty list puts
   * the rail in tables mode; an empty one (or none at all) keeps sale tabs,
   * each drawn as a table until the floor's tables exist.
   */
  tables?: RestaurantTableRecord[] | null;
  tablesLoading?: boolean;
  /** Restaurant menu manage: may add a table, rename it, or give it a picture. */
  canManageTables?: boolean;
  /** Open (or find) the bill for a table. */
  onOpenTable?: (table: { id: string; name: string }) => void;
  onNewTable?: () => void;
  onEditTable?: (table: RestaurantTableRecord) => void;
  /** `column` is the wide till's rail; `sheet` fills a phone's picker. */
  variant?: "column" | "sheet";
  className?: string;
};

/** Labels the till generates for a tab with no customer and no ticket yet. */
const GENERIC_TAB_LABEL = /^(sale|new sale)$/i;

/** The active tab wears the counter's colour and a pointed right edge. */
const ACTIVE_TAB_CLIP =
  "[clip-path:polygon(0_0,calc(100%_-_8px)_0,100%_50%,calc(100%_-_8px)_100%,0_100%)]";

function laneTitle(tab: CashierTableRailTab): string {
  if (tab.tableName?.trim()) return tab.tableName.trim();
  if (tab.kind === "empty") return "New tab";
  const label = tab.label?.trim() ?? "";
  if (!label || GENERIC_TAB_LABEL.test(label)) return "Walk-in";
  return label;
}

function tabRole(tab: CashierTableRailTab | null, isActive: boolean): string {
  if (tab?.mpesa === "paid") return "M-Pesa received";
  if (tab?.mpesa === "listening") return "Waiting for M-Pesa";
  if (isActive) return "On screen";
  if (!tab || tab.kind === "empty") return "Free";
  if (tab.kind === "held") {
    return tab.ageMs >= CART_STALE_MS ? "Sitting a while" : "Parked";
  }
  return "Open";
}

function statusDotClass(
  tab: CashierTableRailTab | null,
  isActive: boolean,
): string {
  if (isActive) return "bg-[var(--pos-primary-ink)]";
  if (tab?.mpesa === "paid") {
    return cn("bg-[var(--pos-primary)]", cartTabMotion.paidDot);
  }
  if (tab?.mpesa === "listening") {
    return cn("bg-[var(--pos-primary)]", cartTabMotion.listenDot);
  }
  if (tab?.kind === "held") {
    return tab.ageMs >= CART_STALE_MS ? "bg-rose-500" : "bg-amber-500";
  }
  if (tab && tab.kind !== "empty") return "bg-[var(--pos-primary)]";
  return "bg-muted-foreground/30";
}

/**
 * The rail's lane rows: number plus tab, sorted so money never jumps rows. Used
 * by a till with no floor tables — the number is the bill's own, stable for its
 * life. Tabs without one fall back to their place, and a restored draft that
 * reused a number is nudged to the next free lane.
 */
export function tableRailRows(
  tabs: CashierTableRailTab[],
): { tab: CashierTableRailTab; no: number }[] {
  const usedNumbers = new Set<number>();
  return tabs
    .map((tab, index) => ({ tab, no: tab.tableNo ?? index + 1 }))
    .sort((a, b) => a.no - b.no)
    .map(({ tab, no }) => {
      let tableNo = no;
      while (usedNumbers.has(tableNo)) tableNo += 1;
      usedNumbers.add(tableNo);
      return { tab, no: tableNo };
    });
}

/**
 * The bar till's first column: a thin list of tables, or of sale tabs while the
 * floor has no tables yet.
 *
 * A tenant with tables on its floor lists those — the same rows the restaurant
 * floor names, seats and pictures — and any bill that is not at a table (a
 * customer standing at the bar) sits under them as a tab. Until a table exists,
 * every open bill is drawn as one, so the column still reads as the room.
 */
export function CashierTableRail({
  tabs,
  activeCartId,
  currency,
  canCreateCart,
  onCreateCart,
  onSwitchCart,
  tables,
  tablesLoading = false,
  canManageTables = false,
  onOpenTable,
  onNewTable,
  onEditTable,
  variant = "column",
  className,
}: CashierTableRailProps) {
  const activeTables = (tables ?? []).filter((t) => t.active);
  // Tables mode only once the floor actually has tables; until then a sale tab
  // is what a table looks like.
  const floorMode = activeTables.length > 0;
  const laneRows = tableRailRows(tabs);

  // One bill per table. A second bill that also names it (a restored draft) is
  // listed rather than swallowed: money never disappears from the rail.
  const firstTabByTable = new Map<string, string>();
  for (const t of tabs) {
    if (t.tableId && !firstTabByTable.has(t.tableId)) {
      firstTabByTable.set(t.tableId, t.id);
    }
  }
  const tabAt = (tableId: string) =>
    tabs.find((t) => t.id === firstTabByTable.get(tableId)) ?? null;

  /** Bills not at a table: a tab at the bar, or a table that left the floor. */
  const tabBills = floorMode
    ? tabs.filter(
        (t) =>
          !t.tableId && (t.kind !== "empty" || t.id === activeCartId),
      )
    : [];
  const orphans = floorMode
    ? tabs.filter(
        (t) =>
          t.tableId &&
          (firstTabByTable.get(t.tableId) !== t.id ||
            !activeTables.some((x) => x.id === t.tableId)),
      )
    : [];

  const openCount = floorMode
    ? activeTables.filter((t) => {
        const tab = tabAt(t.id);
        return tab != null && tab.kind !== "empty";
      }).length +
      tabBills.filter((t) => t.kind !== "empty").length +
      orphans.filter((t) => t.kind !== "empty").length
    : laneRows.filter((r) => r.tab.kind !== "empty").length;
  const total = floorMode
    ? activeTables.length + tabBills.length + orphans.length
    : laneRows.length;

  const onTables = floorMode
    ? [
        ...activeTables.map((t) => tabAt(t.id)),
        ...tabBills,
        ...orphans,
      ].reduce(
        (sum, t) =>
          sum +
          (t && t.kind !== "empty" && Number.isFinite(t.grandTotal)
            ? t.grandTotal
            : 0),
        0,
      )
    : laneRows.reduce(
        (sum, r) =>
          sum +
          (r.tab.kind !== "empty" && Number.isFinite(r.tab.grandTotal)
            ? r.tab.grandTotal
            : 0),
        0,
      );

  const amountFor = (tab: CashierTableRailTab | null) =>
    tab && Number.isFinite(tab.grandTotal) ? tab.grandTotal : 0;

  /** A floor exists even when it has no tables: the column says Tables either way. */
  const hasFloor = Array.isArray(tables);

  const rowChrome = (isActive: boolean, empty: boolean) =>
    cn(
      "pos-market-ticket group relative flex items-center gap-1 border transition-colors",
      isActive
        ? cn(
            "border-transparent bg-[var(--pos-primary)] pr-3 text-[var(--pos-primary-ink)]",
            ACTIVE_TAB_CLIP,
          )
        : cn(
            "pr-1.5",
            empty
              ? "border-dashed border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_14%,transparent)] bg-transparent hover:border-[color-mix(in_srgb,var(--pos-primary)_40%,transparent)]"
              : "border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_9%,transparent)] bg-[color-mix(in_srgb,var(--card)_66%,transparent)] hover:border-[color-mix(in_srgb,var(--pos-primary)_38%,transparent)]",
          ),
    );

  const secondLine = (
    tab: CashierTableRailTab | null,
    label: string,
    isActive: boolean,
  ) => {
    const hasBill = tab != null && tab.kind !== "empty";
    const paid = tab?.mpesa === "paid";
    const listening = tab?.mpesa === "listening";
    return (
      <span className="mt-0.5 flex items-baseline justify-between gap-1">
        <span className="shrink-0 font-heading text-[13px] font-semibold leading-none tabular-nums">
          {hasBill ? formatMoneyAmount(amountFor(tab)) : "—"}
        </span>
        <span
          className={cn(
            "truncate text-[9px] font-semibold uppercase tracking-[0.05em] tabular-nums",
            isActive
              ? "opacity-75"
              : paid || listening
                ? "text-[var(--pos-primary)]"
                : "text-muted-foreground",
          )}
        >
          {hasBill ? `\u00d7${tab!.itemCount}` : label}
        </span>
      </span>
    );
  };

  const tableRow = (table: RestaurantTableRecord) => {
    const tab = tabAt(table.id);
    const isActive = Boolean(tab) && tab!.id === activeCartId;
    const hasBill = tab != null && tab.kind !== "empty";
    return (
      <div
        key={table.id}
        data-active={isActive ? "true" : "false"}
        data-cart-tab={tab?.id}
        data-table-id={table.id}
        className={cn(rowChrome(isActive, false), "py-1 pl-1")}
      >
        <button
          type="button"
          aria-current={isActive ? "true" : undefined}
          aria-label={
            hasBill
              ? `${table.name} · ${tabRole(tab, isActive)} · ${formatMoneyAmount(amountFor(tab))} ${currency}`
              : `${table.name} · Free`
          }
          title={
            hasBill
              ? `${table.name} · ${formatMoneyAmount(amountFor(tab))} ${currency}`
              : `${table.name} · Tap to open a bill`
          }
          onClick={() =>
            tab
              ? onSwitchCart(tab.id)
              : onOpenTable?.({ id: table.id, name: table.name })
          }
          className="pos-press flex min-w-0 flex-1 items-center gap-1.5 text-left focus-visible:outline-none"
        >
          <span
            aria-hidden
            className={cn(
              "relative flex size-7 shrink-0 items-center justify-center overflow-hidden border",
              isActive
                ? "border-[color-mix(in_srgb,var(--pos-primary-ink)_30%,transparent)] bg-[color-mix(in_srgb,var(--pos-primary-ink)_14%,transparent)]"
                : "border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_12%,transparent)] bg-[color-mix(in_srgb,var(--pos-ink,#1c1915)_4%,transparent)]",
            )}
          >
            {table.imageUrl ? (
              <Image
                src={table.imageUrl}
                alt=""
                fill
                sizes="28px"
                unoptimized
                className="object-cover"
              />
            ) : (
              <span
                className={cn(
                  "text-[13px] leading-none",
                  isActive
                    ? "text-[var(--pos-primary-ink)]"
                    : "text-[var(--pos-primary)]",
                )}
                style={{
                  fontFamily:
                    'var(--font-cormorant), Georgia, "Times New Roman", serif',
                }}
              >
                {table.name.slice(0, 2)}
              </span>
            )}
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1">
              <span
                aria-hidden
                className={cn(
                  "size-1 shrink-0 rounded-full",
                  statusDotClass(tab, isActive),
                )}
              />
              <span className="truncate text-[11.5px] font-semibold leading-tight">
                {table.name}
              </span>
            </span>
            {secondLine(
              tab,
              table.capacity
                ? `${table.capacity} seat${table.capacity === 1 ? "" : "s"}`
                : "Free",
              isActive,
            )}
          </span>
        </button>
        {canManageTables ? (
          <button
            type="button"
            onClick={() => onEditTable?.(table)}
            aria-label={`Change ${table.name}`}
            title={`Name, seats, picture or use for ${table.name}`}
            className={cn(
              "flex size-4 shrink-0 items-center justify-center opacity-0 transition-opacity group-hover:opacity-80 group-focus-within:opacity-80 focus-visible:opacity-100 focus-visible:outline-none",
              isActive ? "text-[var(--pos-primary-ink)]" : "text-muted-foreground",
            )}
          >
            <Pencil className="size-3" />
          </button>
        ) : null}
      </div>
    );
  };

  const tabRow = (tab: CashierTableRailTab, label: string, no?: number) => {
    const isActive = tab.id === activeCartId;
    const hasBill = tab.kind !== "empty";
    const name = label;
    return (
      <div
        key={tab.id}
        data-active={isActive ? "true" : "false"}
        data-cart-tab={tab.id}
        data-table-no={no}
        className={cn(rowChrome(isActive, tab.kind === "empty"), "py-1 pl-1")}
      >
        <button
          type="button"
          aria-current={isActive ? "true" : undefined}
          aria-label={
            hasBill
              ? `${name} · ${tabRole(tab, isActive)} · ${formatMoneyAmount(amountFor(tab))} ${currency}`
              : `${name} · ${tabRole(tab, isActive)}`
          }
          title={
            hasBill
              ? `${name} · ${formatMoneyAmount(amountFor(tab))} ${currency}`
              : `${name} · ${tabRole(tab, isActive)}`
          }
          onClick={() => onSwitchCart(tab.id)}
          className="pos-press flex min-w-0 flex-1 items-center gap-1.5 text-left focus-visible:outline-none"
        >
          <span
            aria-hidden
            className={cn(
              "flex size-7 shrink-0 items-center justify-center border text-[10px] font-semibold leading-none tabular-nums",
              isActive
                ? "border-[color-mix(in_srgb,var(--pos-primary-ink)_32%,transparent)] bg-[color-mix(in_srgb,var(--pos-primary-ink)_15%,transparent)]"
                : "border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_12%,transparent)] bg-[color-mix(in_srgb,var(--pos-ink,#1c1915)_4%,transparent)] text-muted-foreground",
            )}
            style={{
              fontFamily: "var(--font-geist-mono), ui-monospace, monospace",
            }}
          >
            {String(no ?? 1).padStart(2, "0")}
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1">
              <span
                aria-hidden
                className={cn(
                  "size-1 shrink-0 rounded-full",
                  statusDotClass(tab, isActive),
                )}
              />
              <span
                className={cn(
                  "truncate text-[11.5px] font-semibold leading-tight",
                  tab.kind === "empty" && !isActive && "text-muted-foreground",
                )}
              >
                {name}
              </span>
            </span>
            {secondLine(tab, "Free", isActive)}
          </span>
        </button>
      </div>
    );
  };

  const freshBillLabel = floorMode ? "New tab" : "New table";

  return (
    <aside
      aria-label={floorMode ? "Bar tables" : "Sale tabs"}
      className={cn(
        variant === "sheet"
          ? "flex w-full"
          : "hidden min-h-0 shrink-0 self-stretch xl:flex xl:w-[11.75rem] 2xl:w-[12.75rem]",
        className,
      )}
    >
      <div
        className={cn(
          "pos-market-receipt flex min-h-0 flex-col overflow-hidden border border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_8%,transparent)] dark:border-border/40",
          variant === "sheet" ? "max-h-[72dvh] w-full" : "h-full max-h-full",
        )}
      >
        <div className="shrink-0 px-2 pb-1.5 pt-2">
          <div className="flex items-baseline justify-between gap-1">
            <h2 className="pos-market-section-label text-[0.95rem] leading-none">
              {hasFloor ? "Tables" : "Sales"}
            </h2>
            <span className="shrink-0 text-[9px] font-semibold uppercase tracking-[0.08em] tabular-nums text-muted-foreground">
              {tablesLoading && floorMode
                ? "…"
                : `${openCount}/${total}`}
            </span>
          </div>
          {onTables > 0 ? (
            <p className="mt-1 flex flex-wrap items-baseline gap-x-1">
              <span className="font-heading text-[1rem] font-semibold leading-none tabular-nums text-[var(--pos-ink,#1c1915)] dark:text-foreground">
                {formatMoneyAmount(onTables)}
              </span>
              <span className="text-[8.5px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                {currency}
              </span>
            </p>
          ) : (
            <p className="mt-1 text-[10px] leading-snug text-muted-foreground">
              {hasFloor
                ? "No tables yet — open one."
                : "Nothing is open."}
            </p>
          )}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-1 pb-1">
          {floorMode ? (
            <>
              <ul className="space-y-1">
                {activeTables.map((table) => (
                  <li key={table.id} className="animate-pos-line-in">
                    {tableRow(table)}
                  </li>
                ))}
              </ul>
              {tabBills.length > 0 || orphans.length > 0 ? (
                <div className="mt-2">
                  <p className="mb-1 px-0.5 text-[8.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                    Tabs
                  </p>
                  <ul className="space-y-1">
                    {tabBills.map((tab) => {
                      const no = laneRows.find((r) => r.tab.id === tab.id)?.no;
                      return (
                        <li key={tab.id} className="animate-pos-line-in">
                          {tabRow(tab, laneTitle(tab), no)}
                        </li>
                      );
                    })}
                    {orphans.map((tab) => {
                      const no = laneRows.find((r) => r.tab.id === tab.id)?.no;
                      return (
                        <li key={tab.id} className="animate-pos-line-in">
                          {tabRow(tab, tab.tableName || laneTitle(tab), no)}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : null}
            </>
          ) : (
            <ul className="space-y-1">
              {laneRows.map(({ tab, no }) => (
                <li key={tab.id} className="animate-pos-line-in">
                  {tabRow(tab, laneTitle(tab), no)}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex shrink-0 items-stretch gap-1 border-t border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_8%,transparent)] p-1.5 dark:border-border/40">
          <button
            type="button"
            onClick={onCreateCart}
            disabled={!canCreateCart}
            title={
              floorMode
                ? "Open a tab that is not at a table"
                : "Open a sale; it shows here as a table"
            }
            className={cn(
              "pos-press flex h-8 min-w-0 flex-1 items-center justify-center gap-1 border border-dashed px-1.5 text-[10.5px] font-semibold transition-colors",
              "focus-visible:outline-none focus-visible:border-[var(--pos-primary)]",
              canCreateCart
                ? "border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_16%,transparent)] text-[var(--pos-ink,#1c1915)] hover:border-[var(--pos-primary)] hover:text-[var(--pos-primary)] dark:text-foreground"
                : "cursor-not-allowed border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_10%,transparent)] text-muted-foreground/60",
            )}
          >
            <Plus className="size-3 shrink-0" aria-hidden />
            <span className="truncate">
              {canCreateCart ? freshBillLabel : `All ${MAX_CARTS}`}
            </span>
          </button>
          {canManageTables ? (
            <button
              type="button"
              onClick={onNewTable}
              title="Create a table on the floor, with its picture"
              aria-label="New floor table"
              className="pos-press flex size-8 shrink-0 items-center justify-center border border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_16%,transparent)] text-[var(--pos-ink,#1c1915)] transition-colors hover:border-[var(--pos-primary)] hover:text-[var(--pos-primary)] focus-visible:outline-none focus-visible:border-[var(--pos-primary)] dark:text-foreground"
            >
              <Table2 className="size-3.5" aria-hidden />
            </button>
          ) : null}
        </div>
      </div>
    </aside>
  );
}
