"use client";

import Image from "next/image";
import type { ReactNode } from "react";
import { Package, Trash2 } from "lucide-react";

import type { ItemLinkPackOfferRecord } from "@/lib/api";
import type { ItemSummaryRecord } from "@/lib/api";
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

function initialOf(label: string): string {
  return (label.trim().slice(0, 1) || "?").toUpperCase();
}

function ShelfField({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="px-0.5 text-[9px] font-bold uppercase tracking-[0.06em] text-muted-foreground">
        {label}
      </span>
      {children}
    </div>
  );
}

/**
 * Dense shelf tile for receiving on a wide screen: a full-width photo, a fixed
 * name/stock block, then a 2×2 field grid. The same structure on every tile
 * keeps rows and the field edges aligned.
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
  const hasQty = qty != null && qty > 0;

  return (
    <article
      className={cn(
        "group relative flex min-w-0 flex-col overflow-hidden border border-border bg-card",
        "transition-[border-color,box-shadow] duration-150",
        isReady
          ? "border-primary/45 shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--primary)_22%,transparent)]"
          : "hover:border-foreground/20",
      )}
    >
      <div
        className={cn(
          "relative aspect-[16/10] w-full overflow-hidden border-b border-border/60",
          thumbUrl
            ? "bg-muted/20"
            : "bg-[color-mix(in_srgb,var(--pos-primary,#0f766e)_7%,white)]",
        )}
      >
        {thumbUrl ? (
          <span className="absolute inset-0 m-1.5">
            <Image
              src={thumbUrl}
              alt=""
              fill
              sizes="(max-width: 1280px) 16vw, 200px"
              className="object-contain"
              unoptimized
            />
          </span>
        ) : (
          <span
            className="absolute inset-0 flex items-center justify-center text-[2.4rem] font-normal leading-none text-[color-mix(in_srgb,var(--pos-primary,#0f766e)_50%,transparent)]"
            style={{
              fontFamily:
                'var(--font-cormorant), Georgia, "Times New Roman", serif',
            }}
            aria-hidden
          >
            {initialOf(label)}
          </span>
        )}

        {isReady ? (
          <span className="absolute left-1.5 top-1.5 bg-primary px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-[0.06em] text-primary-foreground">
            Ready
          </span>
        ) : null}

        {hasQty && packMode == null ? (
          <span className="absolute bottom-1.5 left-1.5 bg-foreground/85 px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-background">
            ×{formatQtyValue(qty)}
          </span>
        ) : null}

        <button
          type="button"
          className="absolute right-1.5 top-1.5 flex size-6 items-center justify-center border border-border/60 bg-background/90 text-muted-foreground opacity-0 shadow-sm transition-[opacity,color,background-color] hover:border-destructive/40 hover:bg-destructive hover:text-destructive-foreground focus-visible:opacity-100 group-focus-within:opacity-100 group-hover:opacity-100"
          disabled={busy}
          aria-label={`Remove ${label}`}
          title="Remove line"
          onClick={onRemove}
        >
          <Trash2 className="size-3.5" />
        </button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-1.5 p-2">
        <div className="min-w-0">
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
              className="line-clamp-2 min-h-[2.2em] break-words text-[12px] font-semibold leading-tight tracking-tight text-foreground"
              title={label}
            >
              {label}
            </p>
          )}
          <p
            className="mt-0.5 flex min-w-0 items-center gap-1 truncate text-[10px] tabular-nums text-muted-foreground"
            title={barcode !== "—" ? barcode : undefined}
          >
            {stock != null ? (
              <>
                <Package className="size-2.5 shrink-0 opacity-60" aria-hidden />
                <span
                  className={cn(
                    stock <= 0 &&
                      "font-semibold text-red-700 dark:text-red-300",
                  )}
                >
                  {formatQtyValue(stock)}
                </span>
                {stockAfter != null && qty != null ? (
                  <span className="font-semibold text-primary">
                    → {formatQtyValue(stockAfter)}
                  </span>
                ) : null}
                {barcode !== "—" ? (
                  <span className="truncate opacity-70">· {barcode}</span>
                ) : null}
              </>
            ) : barcode !== "—" ? (
              barcode
            ) : null}
          </p>
        </div>

        <div className="mt-auto grid grid-cols-2 gap-1 border-t border-border/50 pt-1.5">
          <ShelfField label="Qty">
            <SupplyQtyCell
              compact
              quiet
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
          </ShelfField>
          <ShelfField label="Cost">
            <SupplyCostCell
              compact
              quiet
              value={row.unitStr}
              onChange={onUnitChange}
              disabled={busy}
              referenceCost={referenceCost}
              packMode={packMode}
              unitEach={unitCost}
              onEnterNext={onFocusRetail}
            />
          </ShelfField>
          <ShelfField label="Total">
            <SupplyLineTotalCell
              compact
              quiet
              total={lineTotal}
              qty={qty}
              unitCost={unitCost}
              isReady={isReady}
              disabled={busy}
              onUnitCostChange={onUnitChange}
              onEnterNext={onFocusRetail}
            />
          </ShelfField>
          <ShelfField label="Sell">
            <SupplyShelfPriceCell
              compact
              quiet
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
          </ShelfField>
        </div>
      </div>
    </article>
  );
}
