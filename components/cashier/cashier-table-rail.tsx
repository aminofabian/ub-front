"use client";

import Image from "next/image";
import { Pencil, Plus, X } from "lucide-react";

import { formatMoneyAmount } from "@/components/cashier/count-up-money";
import { KioskWaveLine } from "@/components/ui/kiosk-wave";
import {
  CART_STALE_MS,
  CART_VERY_STALE_MS,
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
  onRemoveCart: (id: string) => void;
  /**
   * The branch's real tables, from the restaurant floor. When this is a list —
   * even an empty one — the rail works in tables mode; when it is undefined the
   * house has no floor and the open sales are shown as numbered lanes.
   */
  tables?: RestaurantTableRecord[] | null;
  tablesLoading?: boolean;
  /** Restaurant menu manage: may add a table, rename it, or give it a picture. */
  canManageTables?: boolean;
  /** Open (or find) the bill for a table. */
  onOpenTable?: (table: { id: string; name: string }) => void;
  onNewTable?: () => void;
  onEditTable?: (table: RestaurantTableRecord) => void;
  className?: string;
};

/** Labels the till generates for a tab with no customer and no ticket yet. */
const GENERIC_TAB_LABEL = /^(sale|new sale)$/i;

/** Under three quarters of an hour a table is just busy, not sitting. */
const TABLE_AGE_QUIET_MS = 45 * 60 * 1000;

function tableAgeLabel(ageMs: number): string | null {
  if (!Number.isFinite(ageMs) || ageMs < TABLE_AGE_QUIET_MS) return null;
  const minutes = Math.round(ageMs / 60000);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}

function laneTitle(tab: CashierTableRailTab): string {
  if (tab.tableName?.trim()) return tab.tableName.trim();
  if (tab.kind === "empty") return "Free table";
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
    return tab.ageMs >= CART_VERY_STALE_MS
      ? "Stale"
      : tab.ageMs >= CART_STALE_MS
        ? "Sitting a while"
        : "Parked";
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
 * The bar till: one row per table, in a column down the shelf.
 *
 * With a floor (`tables` passed) the rows are the shop's own tables — the same
 * ones the restaurant floor names, seats, pictures and takes out of use — and
 * each row carries the till's bill for that table. A house with no floor keeps
 * the same rail as numbered sale lanes, so the template still works anywhere.
 */
export function CashierTableRail({
  tabs,
  activeCartId,
  currency,
  canCreateCart,
  onCreateCart,
  onSwitchCart,
  onRemoveCart,
  tables,
  tablesLoading = false,
  canManageTables = false,
  onOpenTable,
  onNewTable,
  onEditTable,
  className,
}: CashierTableRailProps) {
  const floorMode = Array.isArray(tables);
  const activeTables = (tables ?? []).filter((t) => t.active);
  const laneRows = tableRailRows(tabs);
  // One bill per table. If a restored draft brought a second, it is shown rather
  // than swallowed: money never disappears from the rail.
  const firstTabByTable = new Map<string, string>();
  for (const t of tabs) {
    if (t.tableId && !firstTabByTable.has(t.tableId)) {
      firstTabByTable.set(t.tableId, t.id);
    }
  }
  const orphanTabs = floorMode
    ? tabs.filter(
        (t) =>
          t.tableId &&
          (firstTabByTable.get(t.tableId) !== t.id ||
            !activeTables.some((x) => x.id === t.tableId)),
      )
    : [];

  const tabAt = (tableId: string) =>
    tabs.find((t) => t.id === firstTabByTable.get(tableId)) ?? null;
  const openTabs = floorMode
    ? activeTables
        .map((t) => tabAt(t.id))
        .filter(
          (t): t is CashierTableRailTab => t != null && t.kind !== "empty",
        )
    : laneRows.filter((r) => r.tab.kind !== "empty").map((r) => r.tab);
  const total = floorMode ? activeTables.length + orphanTabs.length : laneRows.length;
  const onTables = openTabs.reduce(
    (sum, t) => sum + (Number.isFinite(t.grandTotal) ? t.grandTotal : 0),
    0,
  );

  // Areas are the floor's own grouping ("Terrace", "Bar counter"); unset last.
  const groups: { area: string; entries: RestaurantTableRecord[] }[] = [];
  for (const table of activeTables) {
    const area = (table.area ?? "").trim();
    const group = groups.find((g) => g.area === area);
    if (group) group.entries.push(table);
    else groups.push({ area, entries: [table] });
  }

  const billLine = (tab: CashierTableRailTab) => {
    const age = tableAgeLabel(tab.ageMs);
    if (tab.mpesa === "paid") return "Paid";
    if (tab.mpesa === "listening") return "M-Pesa…";
    if (tab.kind === "empty") return "Tap to open";
    return `${tab.itemCount} ${tab.itemCount === 1 ? "item" : "items"}${
      age ? ` · ${age}` : ""
    }`;
  };

  const amountFor = (tab: CashierTableRailTab | null) =>
    tab && Number.isFinite(tab.grandTotal) ? tab.grandTotal : 0;

  /** One row of the floor: the table's own name, picture and seats. */
  const renderTableRow = (
    table: RestaurantTableRecord,
    tab: CashierTableRailTab | null,
  ) => {
    const isActive = Boolean(tab) && tab!.id === activeCartId;
    const hasBill = tab != null && tab.kind !== "empty";
    const role = tabRole(tab, isActive);
    const amount = amountFor(tab);
    const customer =
      tab && !GENERIC_TAB_LABEL.test(tab.label ?? "") && tab.label !== table.name
        ? tab.label
        : null;
    const seats = table.capacity
      ? `${table.capacity} seat${table.capacity === 1 ? "" : "s"}`
      : null;
    const facts = [customer, seats].filter(Boolean).join(" · ");
    const aside = hasBill ? billLine(tab!) : tab ? "Tap to open" : "Free";
    return (
      <div
        data-active={isActive ? "true" : "false"}
        data-cart-tab={tab?.id}
        data-table-id={table.id}
        className={cn(
          "pos-market-ticket group relative flex items-center gap-1.5 border py-1.5 pl-1.5 pr-1 transition-colors",
          isActive
            ? "border-[var(--pos-primary)] bg-[var(--pos-primary)] text-[var(--pos-primary-ink)] shadow-[0_10px_22px_-16px_color-mix(in_srgb,var(--pos-primary)_85%,transparent)]"
            : "border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_10%,transparent)] bg-[color-mix(in_srgb,var(--card)_68%,transparent)] hover:border-[color-mix(in_srgb,var(--pos-primary)_38%,transparent)]",
          tab?.mpesa === "paid" && !isActive && cartTabMotion.paid,
        )}
      >
        <button
          type="button"
          aria-current={isActive ? "true" : undefined}
          aria-label={
            hasBill
              ? `${table.name} · ${role} · ${tab!.itemCount} ${
                  tab!.itemCount === 1 ? "item" : "items"
                } · ${formatMoneyAmount(amount)} ${currency}`
              : `${table.name} · Free`
          }
          title={
            hasBill
              ? `${table.name} · ${formatMoneyAmount(amount)} ${currency}`
              : `${table.name} · Tap to open a bill`
          }
          onClick={() =>
            tab
              ? onSwitchCart(tab.id)
              : onOpenTable?.({ id: table.id, name: table.name })
          }
          className="pos-press flex min-w-0 flex-1 items-center gap-2 text-left focus-visible:outline-none"
        >
          <span
            aria-hidden
            className={cn(
              "relative flex size-9 shrink-0 items-center justify-center overflow-hidden border",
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
                sizes="36px"
                unoptimized
                className="object-cover"
              />
            ) : (
              <span
                className={cn(
                  "text-[14px] leading-none",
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
                  "size-1.5 shrink-0 rounded-full",
                  statusDotClass(tab, isActive),
                )}
              />
              <span className="truncate text-[12px] font-semibold leading-tight">
                {table.name}
              </span>
              {hasBill &&
              (tab!.syncStatus === "error" || tab!.syncStatus === "conflict") ? (
                <span
                  aria-label="Not synced"
                  title="This bill is not synced to the server"
                  className="size-1.5 shrink-0 bg-red-500"
                />
              ) : null}
            </span>
            <span className="mt-0.5 flex items-baseline justify-between gap-1">
              <span
                className={cn(
                  "min-w-0 flex-1 truncate text-[10px] leading-tight",
                  isActive ? "opacity-75" : "text-muted-foreground",
                )}
              >
                {hasBill && facts ? facts : aside}
              </span>
              {hasBill ? (
                <span className="shrink-0 font-heading text-[14px] font-semibold leading-none tabular-nums">
                  {formatMoneyAmount(amount)}
                </span>
              ) : null}
            </span>
          </span>
        </button>
        <span className="flex shrink-0 flex-col items-center">
          {canManageTables ? (
            <button
              type="button"
              onClick={() => onEditTable?.(table)}
              aria-label={`Change ${table.name}`}
              title={`Name, seats, picture or use for ${table.name}`}
              className={cn(
                "flex size-5 items-center justify-center transition-opacity focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--pos-primary)]",
                isActive
                  ? "text-[var(--pos-primary-ink)] opacity-55 hover:opacity-100"
                  : "text-muted-foreground opacity-0 group-hover:opacity-80 group-focus-within:opacity-80 hover:opacity-100",
              )}
            >
              <Pencil className="size-3" />
            </button>
          ) : null}
          {tab && tabs.length > 1 ? (
            <button
              type="button"
              onClick={() => onRemoveCart(tab.id)}
              aria-label={`Clear ${table.name}`}
              title={`Clear ${table.name} and its bill`}
              className={cn(
                "flex size-5 items-center justify-center transition-opacity focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--pos-primary)]",
                isActive
                  ? "text-[var(--pos-primary-ink)] opacity-55 hover:opacity-100"
                  : "text-muted-foreground opacity-0 group-hover:opacity-80 group-focus-within:opacity-80 hover:opacity-100",
              )}
            >
              <X className="size-3" />
            </button>
          ) : null}
        </span>
        {isActive ? (
          <KioskWaveLine className="pointer-events-none absolute inset-x-2 bottom-[2px] h-[4px] text-[var(--pos-primary-ink)] opacity-30" />
        ) : null}
      </div>
    );
  };

  /** One row of a till with no floor: a numbered sale lane. */
  const renderLaneRow = (tab: CashierTableRailTab, no: number) => {
    const isActive = tab.id === activeCartId;
    const hasBill = tab.kind !== "empty";
    const role = tabRole(tab, isActive);
    const amount = amountFor(tab);
    const name = laneTitle(tab);
    const aside = billLine(tab);
    return (
      <div
        data-active={isActive ? "true" : "false"}
        data-cart-tab={tab.id}
        data-table-no={no}
        className={cn(
          "pos-market-ticket group relative border transition-colors",
          isActive
            ? "border-[var(--pos-primary)] bg-[var(--pos-primary)] text-[var(--pos-primary-ink)] shadow-[0_10px_22px_-16px_color-mix(in_srgb,var(--pos-primary)_85%,transparent)]"
            : tab.kind === "empty"
              ? "border-dashed border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_14%,transparent)] bg-transparent hover:border-[color-mix(in_srgb,var(--pos-primary)_40%,transparent)]"
              : "border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_10%,transparent)] bg-[color-mix(in_srgb,var(--card)_68%,transparent)] hover:border-[color-mix(in_srgb,var(--pos-primary)_38%,transparent)]",
          tab.mpesa === "paid" && !isActive && cartTabMotion.paid,
        )}
      >
        <button
          type="button"
          aria-current={isActive ? "true" : undefined}
          aria-label={
            hasBill
              ? `${name} · ${role} · ${tab.itemCount} items · ${formatMoneyAmount(amount)} ${currency}`
              : `${name} · ${role}`
          }
          title={
            hasBill
              ? `${name} · ${formatMoneyAmount(amount)} ${currency}`
              : `${name} · ${role}`
          }
          onClick={() => onSwitchCart(tab.id)}
          className="pos-press flex w-full items-start gap-2 py-2 pl-1.5 pr-6 text-left focus-visible:outline-none"
        >
          <span
            aria-hidden
            className={cn(
              "flex h-7 w-7 shrink-0 items-center justify-center border text-[11px] font-semibold leading-none tabular-nums",
              isActive
                ? "border-[color-mix(in_srgb,var(--pos-primary-ink)_32%,transparent)] bg-[color-mix(in_srgb,var(--pos-primary-ink)_15%,transparent)]"
                : "border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_12%,transparent)] bg-[color-mix(in_srgb,var(--pos-ink,#1c1915)_4%,transparent)] text-muted-foreground",
            )}
            style={{
              fontFamily: "var(--font-geist-mono), ui-monospace, monospace",
            }}
          >
            {String(no).padStart(2, "0")}
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1">
              <span
                aria-hidden
                className={cn(
                  "size-1.5 shrink-0 rounded-full",
                  statusDotClass(tab, isActive),
                )}
              />
              <span
                className={cn(
                  "truncate text-[12px] font-semibold leading-tight",
                  tab.kind === "empty" && !isActive && "text-muted-foreground",
                )}
              >
                {name}
              </span>
              {hasBill &&
              (tab.syncStatus === "error" || tab.syncStatus === "conflict") ? (
                <span
                  aria-label="Not synced"
                  title="This sale is not synced to the server"
                  className="size-1.5 shrink-0 bg-red-500"
                />
              ) : null}
            </span>
            {hasBill ? (
              <span className="mt-1 flex items-baseline justify-between gap-1">
                <span className="font-heading text-[15px] font-semibold leading-none tabular-nums">
                  {formatMoneyAmount(amount)}
                </span>
                <span
                  className={cn(
                    "shrink-0 text-[9px] font-semibold uppercase tracking-[0.06em] tabular-nums",
                    isActive
                      ? "opacity-70"
                      : tab.kind === "held" && tab.ageMs >= CART_STALE_MS
                        ? "text-rose-600"
                        : "text-muted-foreground",
                  )}
                >
                  {aside}
                </span>
              </span>
            ) : (
              <span
                className={cn(
                  "mt-1 block truncate text-[10px] leading-tight",
                  isActive ? "opacity-70" : "text-muted-foreground",
                )}
              >
                {aside}
              </span>
            )}
          </span>
        </button>
        {tabs.length > 1 ? (
          <button
            type="button"
            onClick={() => onRemoveCart(tab.id)}
            aria-label={`Clear ${name}`}
            title={`Clear ${name} and its bill`}
            className={cn(
              "absolute right-0.5 top-0.5 flex size-5 items-center justify-center transition-opacity focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--pos-primary)]",
              isActive
                ? "text-[var(--pos-primary-ink)] opacity-60 hover:opacity-100"
                : "text-muted-foreground opacity-0 group-hover:opacity-80 group-focus-within:opacity-80 hover:opacity-100",
            )}
          >
            <X className="size-3" />
          </button>
        ) : null}
        {isActive ? (
          <KioskWaveLine className="pointer-events-none absolute inset-x-2 bottom-[2px] h-[4px] text-[var(--pos-primary-ink)] opacity-30" />
        ) : null}
      </div>
    );
  };

  const footerButton = (
    onClick: (() => void) | undefined,
    disabled: boolean,
    label: string,
    title: string,
  ) => (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={cn(
        "pos-press flex h-9 w-full items-center justify-center gap-1.5 border border-dashed px-2 text-[11px] font-semibold transition-colors",
        "focus-visible:outline-none focus-visible:border-[var(--pos-primary)]",
        disabled
          ? "cursor-not-allowed border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_10%,transparent)] text-muted-foreground/60"
          : "border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_16%,transparent)] text-[var(--pos-ink,#1c1915)] hover:border-[var(--pos-primary)] hover:text-[var(--pos-primary)] dark:text-foreground",
      )}
    >
      <Plus className="size-3.5 shrink-0" aria-hidden />
      <span className="truncate">{label}</span>
    </button>
  );

  return (
    <aside
      aria-label={floorMode ? "Bar tables" : "Open sales"}
      className={cn(
        "hidden min-h-0 shrink-0 self-stretch xl:flex xl:w-[15.5rem] 2xl:w-[16.5rem]",
        className,
      )}
    >
      <div className="pos-market-receipt flex h-full max-h-full min-h-0 flex-col overflow-hidden border border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_8%,transparent)] dark:border-border/40">
        <div className="shrink-0 px-3 pb-2 pt-2.5">
          <div className="flex items-baseline justify-between gap-1">
            <h2 className="pos-market-section-label text-[1.05rem] leading-none">
              {floorMode ? "Tables" : "Sales"}
            </h2>
            <span className="shrink-0 text-[9px] font-semibold uppercase tracking-[0.12em] tabular-nums text-muted-foreground">
              {floorMode && tablesLoading ? "Loading…" : `${openTabs.length}/${total} in use`}
            </span>
          </div>
          {openTabs.length > 0 ? (
            <p className="mt-1.5 flex flex-wrap items-baseline gap-x-1">
              <span className="font-heading text-[1.15rem] font-semibold leading-none tabular-nums text-[var(--pos-ink,#1c1915)] dark:text-foreground">
                {formatMoneyAmount(onTables)}
              </span>
              <span className="text-[9px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
                {currency} {floorMode ? "on tables" : "on sales"}
              </span>
            </p>
          ) : (
            <p className="mt-1.5 text-[11px] leading-snug text-muted-foreground">
              {floorMode
                ? activeTables.length === 0 && !tablesLoading
                  ? "No tables yet. Add the first one below."
                  : "Every table is free. Tap one to open a bill."
                : "Nothing is open. Tap a product to start a sale."}
            </p>
          )}
          <KioskWaveLine className="mt-2 h-[5px] w-full text-[var(--pos-primary)] opacity-30" />
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-1.5 pb-1">
          <ul className="space-y-1">
            {floorMode ? (
              groups.map((group, gi) => (
                <li
                  key={`area-${group.area || "floor"}`}
                  className={cn(gi > 0 && "pt-1.5")}
                >
                  {group.area ? (
                    <p className="mb-1 px-0.5 text-[9px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                      {group.area}
                    </p>
                  ) : null}
                  <ul className="space-y-1">
                    {group.entries.map((table) => (
                      <li key={table.id} className="animate-pos-line-in">
                        {renderTableRow(table, tabAt(table.id))}
                      </li>
                    ))}
                  </ul>
                </li>
              ))
            ) : (
              laneRows.map(({ tab, no }) => (
                <li key={tab.id} className="animate-pos-line-in">
                  {renderLaneRow(tab, no)}
                </li>
              ))
            )}

            {floorMode && tablesLoading && activeTables.length === 0
              ? [0, 1, 2].map((i) => (
                  <li
                    key={`table-skeleton-${i}`}
                    className="h-[3.4rem] animate-pulse border border-dashed border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_10%,transparent)]"
                  />
                ))
              : null}

            {floorMode && orphanTabs.length > 0 ? (
              <li className="pt-2">
                <p className="mb-1 px-0.5 text-[9px] font-semibold uppercase tracking-[0.16em] text-rose-600">
                  Table no longer on the floor
                </p>
                <ul className="space-y-1">
                  {orphanTabs.map((tab) => (
                    <li key={tab.id} className="animate-pos-line-in">
                      {renderLaneRow(tab, laneRows.find((r) => r.tab.id === tab.id)?.no ?? 1)}
                    </li>
                  ))}
                </ul>
              </li>
            ) : null}
          </ul>
        </div>

        <div className="shrink-0 border-t border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_8%,transparent)] p-1.5 dark:border-border/40">
          {floorMode
            ? canManageTables || activeTables.length === 0
              ? footerButton(
                  onNewTable,
                  !canManageTables,
                  "New table",
                  canManageTables
                    ? "Create a table on the floor and open its bill"
                    : "Only an owner or manager can add tables",
                )
              : null
            : footerButton(
                onCreateCart,
                !canCreateCart,
                canCreateCart ? "New sale" : `All ${MAX_CARTS} sales in use`,
                "Open another sale beside this one",
              )}
        </div>
      </div>
    </aside>
  );
}
