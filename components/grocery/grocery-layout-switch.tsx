"use client";

import { LayoutGrid, Table2 } from "lucide-react";

import type { ItemSummaryRecord } from "@/lib/api";
import { cashierItemPrimaryLabel } from "@/lib/cashier-item-display";
import {
  splitShelfPriceDisplay,
} from "@/lib/cashier-shelf-price";
import { CASHIER_POS_UI_COPY } from "@/lib/cashier-pos-copy";
import {
  type ClerkLayoutId,
} from "@/lib/clerk-layout";
import { itemStockQty } from "@/lib/apply-item-on-hand";
import { cn } from "@/lib/utils";

const LAYOUTS: { id: ClerkLayoutId; label: string; hint: string; icon: typeof LayoutGrid }[] = [
  { id: "shelf", label: "Shelf", hint: "Picture tiles on a product grid", icon: LayoutGrid },
  { id: "ledger", label: "Ledger", hint: "Spreadsheet list for a dense catalog", icon: Table2 },
];

/** Shelf / Ledger control, same pair as the order workspace. */
export function GroceryLayoutSwitch({
  value,
  onChange,
  className,
}: {
  value: ClerkLayoutId;
  onChange: (id: ClerkLayoutId) => void;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label="Product layout"
      className={cn(
        "inline-flex shrink-0 items-stretch divide-x divide-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] rounded-none border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white",
        className,
      )}
    >
      {LAYOUTS.map((layout) => {
        const Icon = layout.icon;
        const active = value === layout.id;
        return (
          <button
            key={layout.id}
            type="button"
            title={`${layout.label} — ${layout.hint}`}
            aria-pressed={active}
            onClick={() => onChange(layout.id)}
            className={cn(
              "inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-none px-2.5 text-[12px] font-semibold tracking-[-0.02em] transition-colors",
              active
                ? "bg-white text-[var(--pos-primary,#0f766e)] shadow-[inset_0_-2px_0_0_var(--pos-primary,#0f766e)]"
                : "text-[color-mix(in_srgb,var(--order-ink,#15231f)_58%,transparent)] hover:text-[var(--order-ink,#15231f)]",
            )}
          >
            <Icon className="size-3.5 shrink-0" strokeWidth={2.25} aria-hidden />
            <span>{layout.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function GroceryProductLedger({
  items,
  lineData,
  shelfLineFor,
  showOnHand,
  onPick,
  justAddedItemId = null,
  justAddedTick = 0,
  stockStampItemId = null,
  stockStampTick = 0,
}: {
  items: ItemSummaryRecord[];
  lineData: Map<string, { qty: number; total: number }>;
  shelfLineFor: (itemId: string) => string;
  showOnHand: boolean;
  onPick: (item: ItemSummaryRecord) => void;
  justAddedItemId?: string | null;
  justAddedTick?: number;
  stockStampItemId?: string | null;
  stockStampTick?: number;
}) {
  return (
    <div className="overflow-hidden border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white">
      <div className="flex border-b border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] text-[11px] font-semibold text-[color-mix(in_srgb,var(--order-ink,#15231f)_58%,transparent)]">
        <div className="min-w-0 flex-1 px-2 py-1.5">Item</div>
        <div className="w-16 shrink-0 px-2 py-1.5 text-right">Stock</div>
        <div className="w-[5.5rem] shrink-0 px-2 py-1.5 text-right">Price</div>
        <div className="hidden w-14 shrink-0 px-2 py-1.5 text-right sm:block">Qty</div>
      </div>
      <ul className="list-none p-0">
        {items.map((item) => {
          const title = cashierItemPrimaryLabel(item);
          const line = lineData.get(item.id);
          const qty = line?.qty ?? 0;
          const inCart = qty > 0;
          const onHand = itemStockQty(item.stockQty);
          const shelfLine = shelfLineFor(item.id);
          const { amount } = splitShelfPriceDisplay(shelfLine);
          const hasPrice =
            Boolean(amount) &&
            amount !== CASHIER_POS_UI_COPY.tileShelfEmpty &&
            amount !== CASHIER_POS_UI_COPY.tileShelfLoading;
          return (
            <li key={item.id} className="border-b border-[color-mix(in_srgb,var(--order-ink,#15231f)_8%,transparent)] last:border-b-0">
              <button
                type="button"
                onClick={() => onPick(item)}
                className={cn(
                  "action-tap flex w-full items-center text-left text-[12px] touch-manipulation",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--pos-primary,#0f766e)]",
                  inCart
                    ? "text-[var(--pos-primary,#0f766e)]"
                    : "text-[var(--order-ink,#15231f)] hover:bg-[color-mix(in_srgb,var(--order-ink,#15231f)_3%,#fff)]",
                )}
                aria-label={
                  showOnHand
                    ? `${title} — ${onHand} on hand. Tap to set quantity.`
                    : inCart
                      ? `${title} — ${qty} in this sale. Tap to add another.`
                      : `Add ${title}`
                }
              >
                <span className="min-w-0 flex-1 truncate px-2 py-2 font-medium">{title}</span>
                <span
                  key={
                    stockStampItemId === item.id
                      ? `stock-${stockStampTick}`
                      : "stock"
                  }
                  className={cn(
                    "w-16 shrink-0 px-2 py-2 text-right font-semibold tabular-nums",
                    stockStampItemId === item.id &&
                      "clerk-stamp text-[var(--pos-primary,#0f766e)]",
                  )}
                >
                  {onHand}
                </span>
                <span className="w-[5.5rem] shrink-0 truncate px-2 py-2 text-right font-semibold tabular-nums">
                  {hasPrice ? amount : "—"}
                </span>
                <span
                  key={
                    justAddedItemId === item.id
                      ? `qty-${justAddedTick}`
                      : "qty"
                  }
                  className={cn(
                    "hidden w-14 shrink-0 px-2 py-2 text-right font-semibold tabular-nums sm:block",
                    justAddedItemId === item.id && inCart && "clerk-stamp",
                  )}
                >
                  {inCart ? qty : ""}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
