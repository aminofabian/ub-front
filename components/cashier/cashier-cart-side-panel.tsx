"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { ShoppingCart, Trash2 } from "lucide-react";

import { CountUpMoney } from "@/components/cashier/count-up-money";
import { KioskWaveLine } from "@/components/ui/kiosk-wave";
import { Button } from "@/components/ui/button";
import { itemListThumbnailUrl, type ItemSummaryRecord } from "@/lib/api";
import { isAirtimeCartLine } from "@/lib/airtime-cart-line";
import {
  cashierItemPrimaryLabel,
  cashierItemTitleParts,
  posPackQtyNoun,
  posPluralPackNoun,
} from "@/lib/cashier-item-display";
import { isSellBelowCost } from "@/lib/margin-guard";
import { isPackSellSku } from "@/lib/pack-sell-sku";
import { PharmacyTillCartStrip, TillMedicineLine } from "@/components/pharmacy/pharmacy-till";
import { cn } from "@/lib/utils";

import {
  CashierCurrencySuffix,
  CashierDottedLeader,
} from "./cashier-currency-inline";
import {
  CashierQtyControl,
  formatCartQtyLabel,
} from "./cashier-qty-control";
import { CashierWeighedToggle } from "./cashier-weighed-toggle";

type CartLineLike = {
  key: string;
  itemId: string;
  label: string;
  quantity: string;
  unitPrice: string;
  item: ItemSummaryRecord;
  kind?: "airtime";
};

type CashierCartSidePanelProps = {
  currency: string;
  lines: CartLineLike[];
  grandTotal: number;
  pulse?: boolean;
  loading: boolean;
  branchSelected: boolean;
  className?: string;
  allowPriceEdit?: boolean;
  allowWeighedToggle?: boolean;
  weighedToggleBusyItemId?: string | null;
  /** Buy Goods till-await is active for this cart. */
  tillListening?: boolean;
  removeLine: (key: string) => void;
  updateLine: (
    key: string,
    field: "quantity" | "unitPrice",
    value: string,
  ) => void;
  onCheckout: () => void;
  /** Show Clear sale beside Checkout / Pay (tenant setting). */
  allowClearSale?: boolean;
  /** Clear voids every open till tab (admin override). */
  allowClearAllSales?: boolean;
  clearableSaleCount?: number;
  onClearSale?: () => void;
  onEditPrice?: (key: string) => void;
  onToggleWeighed?: (lineKey: string) => void;
};

/** A small product stamp on a cart line; the receipt stays readable even when the image is missing. */
function CartLineThumb({ item, label }: { item: ItemSummaryRecord; label: string }) {
  const thumb = itemListThumbnailUrl(item);
  return (
    <span className="relative flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-l-[2px] rounded-r-full border border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_12%,transparent)] bg-[var(--pos-paper,#fffefa)]">
      {thumb ? (
        <Image
          src={thumb}
          alt=""
          fill
          sizes="32px"
          unoptimized
          className="object-contain p-0.5"
        />
      ) : (
        <span className="text-[13px] font-semibold text-[var(--pos-primary)]" aria-hidden>
          {label.slice(0, 1).toUpperCase()}
        </span>
      )}
    </span>
  );
}

function lineSubtotal(line: CartLineLike): number {
  const q = Number(line.quantity);
  const p = Number(line.unitPrice);
  if (!Number.isFinite(q) || !Number.isFinite(p) || q <= 0 || p < 0) return 0;
  return Math.round(q * p * 100) / 100;
}

/** " trays" after a pack line's qty so "× 2" can't be read as two eggs. */
function packQtySuffix(item: ItemSummaryRecord, qty: number): string {
  const noun = posPackQtyNoun(item);
  if (!noun || !Number.isFinite(qty)) return "";
  return ` ${posPluralPackNoun(noun, qty)}`;
}

export function CashierCartSidePanel({
  currency,
  lines,
  grandTotal,
  pulse = false,
  loading,
  branchSelected,
  className,
  allowPriceEdit = false,
  allowWeighedToggle = false,
  weighedToggleBusyItemId = null,
  tillListening = false,
  removeLine,
  updateLine,
  onCheckout,
  allowClearSale = true,
  allowClearAllSales = false,
  clearableSaleCount = 0,
  onClearSale,
  onEditPrice,
  onToggleWeighed,
}: CashierCartSidePanelProps) {
  const itemCount = lines.reduce((sum, line) => {
    const q = Number(line.quantity);
    return sum + (Number.isFinite(q) && q > 0 ? q : 0);
  }, 0);
  const belowCostCount = lines.filter(
    (line) =>
      !isAirtimeCartLine(line) &&
      isSellBelowCost(line.unitPrice, line.item.buyingPrice, {
        clearance: line.item.isClearance === true,
      }),
  ).length;

  const [removingKeys, setRemovingKeys] = useState<Set<string>>(() => new Set());
  const removeTimers = useRef(new Map<string, number>());
  useEffect(
    () => () => {
      for (const timer of removeTimers.current.values()) window.clearTimeout(timer);
      removeTimers.current.clear();
    },
    [],
  );
  /** Let the receipt line slide off before its row is actually pulled from the cart. */
  const requestRemove = (key: string) => {
    if (removeTimers.current.has(key)) return;
    setRemovingKeys((prev) => new Set(prev).add(key));
    const timer = window.setTimeout(() => {
      removeTimers.current.delete(key);
      removeLine(key);
      setRemovingKeys((prev) => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
    }, 190);
    removeTimers.current.set(key, timer);
  };

  return (
    <aside
      data-pos-cart-target
      className={cn(
        "hidden h-full max-h-full min-h-0 w-[min(100%,22rem)] shrink-0 flex-col self-stretch overflow-hidden lg:flex xl:w-[24rem]",
        className,
      )}
    >
      <div
        className={cn(
          "pos-market-receipt flex h-full min-h-0 flex-1 flex-col overflow-hidden border border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_8%,transparent)]",
          "dark:border-border/40",
          pulse && "outline outline-1 outline-[color-mix(in_srgb,var(--pos-primary)_45%,transparent)]",
        )}
      >
        <div className="relative flex shrink-0 items-start justify-between gap-2 px-3 py-2">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
              Till slip
            </p>
            <h2
              className="mt-0.5 text-[1.35rem] font-normal leading-none tracking-[-0.02em] text-[var(--op-ink)]"
              style={{
                fontFamily:
                  'var(--font-cormorant), Georgia, "Times New Roman", serif',
              }}
            >
              Current cart
            </h2>
            <p className="mt-0.5 text-[11px] tabular-nums text-muted-foreground">
              {lines.length === 0
                ? "No items yet"
                : `${lines.length} line${lines.length === 1 ? "" : "s"} · ${itemCount} qty`}
            </p>
          </div>
          <ShoppingCart className="mt-1 size-3.5 shrink-0 text-muted-foreground" aria-hidden />
          <KioskWaveLine className="absolute inset-x-3 -bottom-[3px] h-[5px] text-[var(--pos-primary)] opacity-35" />
        </div>

        <PharmacyTillCartStrip itemIds={lines.map((l) => l.itemId)} className="shrink-0 px-3" />
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-2 py-1">
          {lines.length === 0 ? (
            <div className="flex h-full min-h-0 flex-col items-center justify-center px-4 py-6 text-center">
              <p
                className="text-[1.8rem] font-normal leading-[1.05] tracking-[-0.02em] text-[var(--op-ink)]"
                style={{
                  fontFamily:
                    'var(--font-cormorant), Georgia, "Times New Roman", serif',
                }}
              >
                Nothing in this sale.
              </p>
              <p className="mt-2 max-w-[18rem] text-[12px] leading-[1.7] text-[var(--op-muted)]">
                Search, scan, or tap a shelf item to start a line.
              </p>
            </div>
          ) : (
            <ul>
              {lines.map((line, index) => {
                const qty = Number(line.quantity);
                const full = cashierItemPrimaryLabel(line.item);
                const { primary, option } = cashierItemTitleParts(line.item);
                const sub = lineSubtotal(line);
                const airtime = isAirtimeCartLine(line);
                const belowCost =
                  !airtime &&
                  isSellBelowCost(line.unitPrice, line.item.buyingPrice, {
                    clearance: line.item.isClearance === true,
                  });
                return (
                  <li
                    key={line.key}
                    className={cn(
                      "animate-pos-line-in group relative flex items-center gap-1.5 px-1.5 py-2 transition-colors",
                      "hover:bg-[color-mix(in_srgb,var(--pos-primary)_5%,transparent)]",
                      removingKeys.has(line.key) && "pos-line-out pointer-events-none",
                    )}
                  >
                    {index > 0 ? (
                      <KioskWaveLine className="absolute inset-x-2 top-0 h-[4px] text-[var(--pos-primary)] opacity-25" />
                    ) : null}
                    <CartLineThumb item={line.item} label={full} />
                    <div className="min-w-0 flex-1" title={full}>
                      <div className="flex min-w-0 items-start gap-1.5">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[12px] font-semibold leading-tight text-foreground">
                            {primary}
                          </p>
                          {option ? (
                            <p className="truncate text-[11px] font-bold leading-tight text-foreground">
                              {option}
                            </p>
                          ) : null}
                          {belowCost ? (
                            <p className="mt-0.5 text-[10px] font-semibold text-rose-700">
                              Below cost
                            </p>
                          ) : null}
                          {airtime ? null : <TillMedicineLine itemId={line.itemId} where="cart" />}
                        </div>
                        {!airtime &&
                        allowWeighedToggle &&
                        onToggleWeighed &&
                        // Pack SKUs sell whole packs — hide mark-as-weighted.
                        // Still show if already wrongly weighed so cashiers can clear it.
                        (!isPackSellSku(line.item) ||
                          line.item.isWeighed === true) ? (
                          <CashierWeighedToggle
                            weighed={line.item.isWeighed === true}
                            busy={weighedToggleBusyItemId === line.itemId}
                            itemLabel={full}
                            onToggle={() => onToggleWeighed(line.key)}
                          />
                        ) : null}
                      </div>
                      <div className="mt-0.5 flex items-end gap-1.5 text-[10px] tabular-nums text-muted-foreground">
                        {!airtime && allowPriceEdit && onEditPrice ? (
                          <button
                            type="button"
                            className={cn(
                              "shrink-0 font-medium underline-offset-2 hover:underline",
                              belowCost
                                ? "text-rose-700"
                                : "text-foreground",
                            )}
                            onClick={() => onEditPrice(line.key)}
                            title={
                              belowCost
                                ? "Edit unit price — currently below cost"
                                : "Edit unit price"
                            }
                          >
                            {Number(line.unitPrice).toFixed(2)}
                          </button>
                        ) : (
                          <span
                            className={cn(belowCost && "font-semibold text-rose-700")}
                          >
                            {Number(line.unitPrice).toFixed(2)}
                          </span>
                        )}
                        <span
                          key={`${line.key}-${line.quantity}`}
                          className="inline-block animate-pos-scale-tick"
                        >
                          ×{" "}
                          {airtime
                            ? "1"
                            : Number.isFinite(qty)
                              ? formatCartQtyLabel(qty)
                              : line.quantity}
                          {!airtime && line.item.isWeighed === true ? " kg" : ""}
                          {!airtime && line.item.isWeighed !== true
                            ? packQtySuffix(line.item, qty)
                            : ""}
                        </span>
                        <CashierDottedLeader />
                        <span className="shrink-0 font-semibold text-foreground">
                          <CountUpMoney value={sub} />
                        </span>
                      </div>
                    </div>
                    {airtime ? (
                      <button
                        type="button"
                        className="flex size-9 shrink-0 items-center justify-center text-muted-foreground hover:text-destructive"
                        aria-label={`Remove ${full}`}
                        onClick={() => requestRemove(line.key)}
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    ) : (
                      <CashierQtyControl
                        quantity={line.quantity}
                        itemLabel={full}
                        size="md"
                        allowFractions={line.item.isWeighed === true}
                        unitPrice={line.unitPrice}
                        currency={currency}
                        onChange={(next) =>
                          updateLine(line.key, "quantity", next)
                        }
                        onUnitPriceChange={(next) =>
                          updateLine(line.key, "unitPrice", next)
                        }
                        onRemove={() => requestRemove(line.key)}
                      />
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="relative shrink-0 px-3 pb-2.5 pt-3">
          <KioskWaveLine className="absolute inset-x-3 top-0 h-[5px] text-[var(--pos-primary)] opacity-35" />
          {tillListening ? (
            <p className="mb-2 rounded-none border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-[11px] font-medium leading-snug text-sky-900 dark:border-sky-900 dark:bg-sky-950/30 dark:text-sky-100">
              Listening for M-Pesa till payment…
            </p>
          ) : null}
          {belowCostCount > 0 ? (
            <p className="mb-2 rounded-none border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-medium leading-snug text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-100">
              {belowCostCount === 1
                ? "1 line is below cost"
                : `${belowCostCount} lines are below cost`}{" "}
              — sale still allowed
            </p>
          ) : null}
          <div className="mb-2 flex items-end gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              Total
            </span>
            <CashierDottedLeader />
            <span className="pos-tile-line-total inline-flex items-baseline gap-1 text-xl font-bold tabular-nums tracking-tight text-foreground">
              <CountUpMoney value={grandTotal} />
              <CashierCurrencySuffix code={currency} />
            </span>
          </div>
          <Button
            type="button"
            className={cn(
              "h-12 w-full rounded-[2px] text-[13px] font-semibold tracking-[0.01em]",
              "disabled:opacity-40",
            )}
            style={{
              backgroundColor: "var(--pos-primary)",
              color: "var(--pos-primary-ink)",
            }}
            disabled={
              loading || lines.length === 0 || !branchSelected || grandTotal <= 0
            }
            onClick={onCheckout}
          >
            {loading ? "Recording…" : "Checkout / Pay"}
          </Button>
          {allowClearSale &&
          onClearSale &&
          (lines.length > 0 ||
            (allowClearAllSales && clearableSaleCount > 0)) ? (
            <Button
              type="button"
              variant="outline"
              className="mt-2 h-10 w-full rounded-none border-destructive/35 text-[13px] font-semibold text-destructive hover:bg-destructive/5 hover:text-destructive"
              disabled={loading}
              onClick={onClearSale}
            >
              {allowClearAllSales && clearableSaleCount > 1
                ? `Clear all sales (${clearableSaleCount})`
                : "Clear sale"}
            </Button>
          ) : null}
          <p className="mt-1.5 text-center text-[10px] leading-snug text-muted-foreground">
            {!branchSelected
              ? "Pick a branch in the top nav to check out"
              : lines.length === 0 || grandTotal <= 0
                ? "Add items to enable checkout"
                : "Type qty or use −/+ · − at 1 removes · Opens cash / M-Pesa / tab"}
          </p>
        </div>
      </div>
    </aside>
  );
}
