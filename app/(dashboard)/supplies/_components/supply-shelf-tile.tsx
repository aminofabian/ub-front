"use client";

import Image from "next/image";
import { Package, Trash2 } from "lucide-react";

import type { ItemSummaryRecord } from "@/lib/api";
import type { ItemLinkPackOfferRecord } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { SupplyPackMode } from "@/lib/supply-pack-math";

import { ProductPickCell } from "./product-pick-cell";
import {
  SupplyCostCell,
  SupplyLineTotalCell,
  SupplyQtyCell,
} from "./supply-line-metric-cells";
import type { SupplyPackQtyDefaults } from "./supply-pack-qty-modal";
import {
  SupplyShelfPriceCell,
  type ShelfPriceHint,
} from "./supply-shelf-price-cell";

type DraftLineRow = {
  key: string;
  source: "linked" | "adhoc";
  item: ItemSummaryRecord | null;
  qtyStr: string;
  unitStr: string;
  sellPriceStr: string;
  sellPriceTouched: boolean;
  packMode?: SupplyPackMode | null;
};

type SupplyShelfTileProps = {
  row: DraftLineRow;
  label: string;
  barcode: string;
  thumbUrl?: string | null;
  busy: boolean;
  canSetSellPrice: boolean;
  isReady: boolean;
  stock: number | null;
  stockAfter: number | null;
  lineTotal: number | null;
  qty: number | null;
  unitCost: number | null;
  marginCost?: number | null;
  sellUnitLabel?: string | null;
  referenceCost?: number | null;
  pricingHint?: ShelfPriceHint;
  hasItemId: boolean;
  branchId?: string;
  packDefaults?: SupplyPackQtyDefaults | null;
  packSkuHint?: string | null;
  packMode?: SupplyPackMode | null;
  onQtyChange: (value: string) => void;
  onUnitChange: (value: string) => void;
  onSellPriceChange: (value: string) => void;
  onItemChange: (item: ItemSummaryRecord | null) => void;
  onRemove: () => void;
  onPackModeChange?: (next: SupplyPackMode | null) => void;
  savedOptions?: ItemLinkPackOfferRecord[] | null;
  onPackOptionIdChange?: (packOptionId: string | null) => void;
  onPackModalOpenChange?: (open: boolean) => void;
  canSavePackOption?: boolean;
  onQtyEnterNext?: () => void;
  onFocusCost?: () => void;
  onFocusRetail?: () => void;
};

function formatQtyValue(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

/**
 * Dense shelf tile for receiving on a wide screen: photo, name, stock, and the
 * four cells a line needs, so 6–10 products can sit in a row.
 */
export function SupplyShelfTile({
  row,
  label,
  barcode,
  thumbUrl = null,
  busy,
  canSetSellPrice,
  isReady,
  stock,
  stockAfter,
  lineTotal,
  qty,
  unitCost,
  marginCost = null,
  sellUnitLabel = null,
  referenceCost = null,
  pricingHint,
  hasItemId,
  branchId,
  packDefaults = null,
  packSkuHint = null,
  packMode = null,
  onQtyChange,
  onUnitChange,
  onSellPriceChange,
  onItemChange,
  onRemove,
  onPackModeChange,
  savedOptions = null,
  onPackOptionIdChange,
  onPackModalOpenChange,
  canSavePackOption = false,
  onQtyEnterNext,
  onFocusCost,
  onFocusRetail,
}: SupplyShelfTileProps) {
  return (
    <article
      className={cn(
        "group relative flex min-w-0 flex-col overflow-hidden border border-border bg-card",
        isReady && "border-l-[3px] border-l-primary",
      )}
    >
      <div className="flex min-w-0 items-start gap-1.5 p-1.5">
        <span className="relative mt-0.5 flex size-8 shrink-0 items-center justify-center overflow-hidden border border-border/60 bg-muted/25">
          {thumbUrl ? (
            <Image
              src={thumbUrl}
              alt=""
              fill
              sizes="32px"
              className="object-contain p-0.5"
              unoptimized
            />
          ) : (
            <Package
              className="size-4 text-muted-foreground/40"
              strokeWidth={1.25}
              aria-hidden
            />
          )}
        </span>
        <div className="min-w-0 flex-1 pr-4">
          {row.source === "adhoc" ? (
            <ProductPickCell
              sharp
              branchId={branchId}
              item={row.item}
              disabled={busy}
              onItemChange={onItemChange}
            />
          ) : (
            <p
              className="line-clamp-2 break-words text-[11px] font-semibold leading-tight tracking-tight text-foreground"
              title={label}
            >
              {label}
            </p>
          )}
          <p
            className="mt-0.5 truncate text-[9px] tabular-nums text-muted-foreground"
            title={barcode !== "—" ? barcode : undefined}
          >
            {stock != null ? (
              <>
                Stock{" "}
                <span
                  className={cn(
                    stock <= 0 && "font-semibold text-red-700 dark:text-red-300",
                  )}
                >
                  {formatQtyValue(stock)}
                </span>
                {stockAfter != null && qty != null ? (
                  <span className="font-semibold text-primary">
                    {" "}
                    → {formatQtyValue(stockAfter)}
                  </span>
                ) : null}
              </>
            ) : barcode !== "—" ? (
              barcode
            ) : null}
          </p>
        </div>
      </div>

      <button
        type="button"
        className="absolute right-0.5 top-0.5 flex size-5 items-center justify-center rounded-sm text-muted-foreground opacity-0 transition-opacity hover:bg-destructive/10 hover:text-destructive focus-visible:opacity-100 group-focus-within:opacity-100 group-hover:opacity-100"
        disabled={busy}
        aria-label={`Remove ${label}`}
        title="Remove line"
        onClick={onRemove}
      >
        <Trash2 className="size-3" />
      </button>

      <div className="grid grid-cols-2 gap-0.5 border-t border-border/60 p-1">
        <SupplyQtyCell
          compact
          quiet
          label="Qty"
          value={row.qtyStr}
          onChange={onQtyChange}
          onUnitCostChange={onUnitChange}
          disabled={busy}
          isReady={isReady}
          packDefaults={packDefaults}
          packSkuHint={packSkuHint}
          initialPackPrice={packMode ? row.unitStr : null}
          knownEachPrice={packMode ? null : row.unitStr}
          packMode={packMode}
          onPackModeChange={onPackModeChange}
          savedOptions={savedOptions}
          onPackOptionIdChange={onPackOptionIdChange}
          onPackModalOpenChange={onPackModalOpenChange}
          canSavePackOption={canSavePackOption}
          onEnterCost={onFocusCost}
          onEnterNext={onQtyEnterNext}
        />
        <SupplyCostCell
          compact
          quiet
          label="Cost"
          value={row.unitStr}
          onChange={onUnitChange}
          disabled={busy}
          referenceCost={referenceCost}
          packMode={packMode}
          unitEach={unitCost}
          onEnterNext={onFocusRetail}
        />
        <SupplyLineTotalCell
          compact
          quiet
          label="Total"
          total={lineTotal}
          qty={qty}
          unitCost={unitCost}
          isReady={isReady}
          disabled={busy}
          onUnitCostChange={onUnitChange}
          onEnterNext={onFocusRetail}
        />
        <SupplyShelfPriceCell
          compact
          quiet
          label="Sell"
          value={row.sellPriceStr}
          onChange={onSellPriceChange}
          disabled={busy || !hasItemId}
          canSetSellPrice={canSetSellPrice}
          hint={pricingHint}
          unitStr={marginCost != null ? String(marginCost) : row.unitStr}
          sellUnitLabel={sellUnitLabel}
          sellPriceTouched={row.sellPriceTouched}
          onEnterNext={onQtyEnterNext}
        />
      </div>
    </article>
  );
}
