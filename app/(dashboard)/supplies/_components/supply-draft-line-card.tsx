"use client";

import { useState } from "react";
import Image from "next/image";
import { ChevronDown, Package, Trash2 } from "lucide-react";

import { WholesalePackStamp } from "@/components/pack/wholesale-pack-stamp";
import { Button } from "@/components/ui/button";
import type { ItemSummaryRecord } from "@/lib/api";
import type { ItemLinkPackOfferRecord } from "@/lib/api";
import { cn } from "@/lib/utils";

import { nsdLineCardReady, nsdLineCardShell } from "./new-supply-drawer-ui";
import { ProductPickCell } from "./product-pick-cell";
import {
  SupplyCostCell,
  SupplyExpiryCell,
  SupplyLineTotalCell,
  SupplyQtyCell,
  SupplyStockCell,
} from "./supply-line-metric-cells";
import type { SupplyPackQtyDefaults } from "./supply-pack-qty-modal";
import type { SupplyPackMode } from "@/lib/supply-pack-math";
import {
  formatSupplyMargin,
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
  expiry: string;
  /** Manufacturer's lot number (medicines). */
  lot?: string;
  packMode?: SupplyPackMode | null;
};

type SupplyDraftLineCardProps = {
  row: DraftLineRow;
  label: string;
  barcode: string;
  busy: boolean;
  canSetSellPrice: boolean;
  isReady: boolean;
  stock: number | null;
  stockAfter: number | null;
  reorderLevel?: number | null;
  lineTotal: number | null;
  qty: number | null;
  unitCost: number | null;
  /** Cost compared to sell for margin (pack price in pack mode). */
  marginCost?: number | null;
  /** Pack-denominated sell used for margin (lifts each→pack when needed). */
  packSell?: number | null;
  /** Pack noun for the sell field, e.g. "tray". */
  sellUnitLabel?: string | null;
  referenceCost?: number | null;
  pricingHint?: ShelfPriceHint;
  onQtyChange: (value: string) => void;
  onUnitChange: (value: string) => void;
  onSellPriceChange: (value: string) => void;
  onExpiryChange: (value: string) => void;
  /** When given, the card shows a lot-number field beside the expiry date. */
  onLotChange?: (value: string) => void;
  onItemChange: (item: ItemSummaryRecord | null) => void;
  onRemove: () => void;
  hasItemId: boolean;
  branchId?: string;
  canEditStock?: boolean;
  itemId?: string | null;
  onStockChange?: (nextStock: number) => void;
  onQtyEnterNext?: () => void;
  onFocusCost?: () => void;
  onFocusRetail?: () => void;
  onFocusExpiry?: () => void;
  /** Receive date YYYY-MM-DD for shelf-life chips. */
  receivedYmd: string;
  packDefaults?: SupplyPackQtyDefaults | null;
  /** "1 tray = 30 pcs" when the product is itself a pack; hides the pack toggle. */
  packSkuHint?: string | null;
  packMode?: SupplyPackMode | null;
  onPackModeChange?: (next: SupplyPackMode | null) => void;
  /** Saved pack shapes offered by the supplier link — quick picks in the pack sheet. */
  savedOptions?: ItemLinkPackOfferRecord[] | null;
  /** Called with the saved option id (or null) whenever the pack sheet applies. */
  onPackOptionIdChange?: (packOptionId: string | null) => void;
  onPackModalOpenChange?: (open: boolean) => void;
  /** Catalog write permission: allows saving a custom pack shape to the product. */
  canSavePackOption?: boolean;
  /** Always show sell in the main grid; expiry can stay optional. */
  showSellExpiry?: boolean;
  showExpiryColumn?: boolean;
  /** Shelf layout: show a product photo (or placeholder) beside the name. */
  shelfMode?: boolean;
  thumbUrl?: string | null;
};

/**
 * Compact mobile receiving ticket — qty / cost first; sell & expiry optional.
 */
export function SupplyDraftLineCard({
  row,
  label,
  barcode,
  busy,
  canSetSellPrice,
  isReady,
  stock,
  stockAfter,
  reorderLevel = null,
  lineTotal,
  qty,
  unitCost,
  marginCost = null,
  packSell = null,
  sellUnitLabel = null,
  referenceCost = null,
  pricingHint,
  onQtyChange,
  onUnitChange,
  onSellPriceChange,
  onExpiryChange,
  onLotChange,
  onItemChange,
  onRemove,
  hasItemId,
  branchId,
  canEditStock = false,
  itemId = null,
  onStockChange,
  onQtyEnterNext,
  onFocusCost,
  onFocusRetail,
  onFocusExpiry,
  receivedYmd,
  packDefaults = null,
  packSkuHint = null,
  packMode = null,
  onPackModeChange,
  savedOptions = null,
  onPackOptionIdChange,
  onPackModalOpenChange,
  canSavePackOption = false,
  showSellExpiry = true,
  showExpiryColumn = false,
  shelfMode = false,
  thumbUrl = null,
}: SupplyDraftLineCardProps) {
  const [moreOpen, setMoreOpen] = useState(
    Boolean(row.expiry.trim()) || showExpiryColumn,
  );
  const costForMargin = marginCost ?? unitCost;
  const sellForMargin =
    packSell ??
    (row.sellPriceStr.trim() !== "" && Number.isFinite(Number(row.sellPriceStr))
      ? Number(row.sellPriceStr)
      : null);
  const marginLabel =
    costForMargin != null &&
    costForMargin > 0 &&
    sellForMargin != null &&
    sellForMargin >= 0
      ? formatSupplyMargin(sellForMargin, costForMargin)
      : null;
  const belowCost =
    costForMargin != null &&
    costForMargin > 0 &&
    sellForMargin != null &&
    sellForMargin < costForMargin;

  return (
    <article
      className={cn(
        nsdLineCardShell,
        "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-150",
        isReady && nsdLineCardReady,
      )}
    >
      <div className="flex items-start gap-2 px-2.5 py-2">
        {shelfMode ? (
          <span className="relative mt-0.5 flex size-11 shrink-0 items-center justify-center overflow-hidden border border-border/60 bg-muted/25">
            {thumbUrl ? (
              <Image
                src={thumbUrl}
                alt=""
                fill
                sizes="44px"
                className="object-contain p-0.5"
                unoptimized
              />
            ) : (
              <Package
                className="size-5 text-muted-foreground/40"
                strokeWidth={1.25}
                aria-hidden
              />
            )}
          </span>
        ) : null}
        {packMode ? (
          <WholesalePackStamp
            units={packMode.unitsPerPack}
            packCount={Number(row.qtyStr) > 0 ? Number(row.qtyStr) : 1}
            packUnit={packMode.packUnit}
            className="mt-0.5 shrink-0"
          />
        ) : packDefaults?.packSize != null &&
          Number(packDefaults.packSize) > 1 ? (
          <WholesalePackStamp
            units={Number(packDefaults.packSize)}
            packUnit={packDefaults.packUnit}
            className="mt-0.5 shrink-0 opacity-80"
          />
        ) : null}
        <div className="min-w-0 flex-1">
          {row.source === "adhoc" ? (
            <ProductPickCell
              sharp
              branchId={branchId}
              item={row.item}
              disabled={busy}
              onItemChange={onItemChange}
            />
          ) : (
            <h4 className="break-words text-[13px] font-semibold leading-snug tracking-tight text-foreground">
              {label}
            </h4>
          )}
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-muted-foreground">
            {barcode !== "—" ? (
              <span className="font-mono">{barcode}</span>
            ) : null}
            {stock != null && !canEditStock ? (
              <span>
                Stock{" "}
                <span
                  className={cn(
                    "font-mono tabular-nums",
                    stock <= 0
                      ? "font-semibold text-red-700 dark:text-red-300"
                      : "text-foreground",
                  )}
                >
                  {Number.isInteger(stock) ? stock : stock.toFixed(2)}
                </span>
                {stockAfter != null && qty != null ? (
                  <>
                    {" "}
                    →{" "}
                    <span className="font-mono font-semibold tabular-nums text-primary">
                      {Number.isInteger(stockAfter)
                        ? stockAfter
                        : stockAfter.toFixed(2)}
                    </span>
                  </>
                ) : null}
              </span>
            ) : null}
            {marginLabel ? (
              <span
                className={cn(
                  "font-mono tabular-nums",
                  belowCost
                    ? "font-semibold text-red-700 dark:text-red-300"
                    : "text-primary",
                )}
              >
                {marginLabel} margin
              </span>
            ) : null}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {isReady ? (
            <span className="rounded-sm bg-primary/12 px-1.5 py-0.5 text-[9px] font-bold tracking-[-0.02em] text-primary">
              Ready
            </span>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-8 text-destructive hover:bg-destructive/10"
            disabled={busy}
            aria-label="Remove line"
            onClick={onRemove}
          >
            <Trash2 className="size-3.5" />
          </Button>
        </div>
      </div>

      {canEditStock ? (
        <div className="border-t border-border/70 px-2 pb-1.5 pt-1.5">
          <SupplyStockCell
            touch
            label="On hand"
            stock={stock}
            reorderLevel={reorderLevel}
            canEdit={canEditStock}
            itemId={itemId}
            branchId={branchId}
            unitCostHint={unitCost ?? referenceCost}
            disabled={busy}
            onStockChange={onStockChange}
          />
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-1.5 border-t border-border/70 px-2 pb-2 pt-1.5">
        <SupplyQtyCell
          touch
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
          touch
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
          touch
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
          touch
          quiet
          label="Sell"
          value={row.sellPriceStr}
          onChange={onSellPriceChange}
          disabled={busy || !hasItemId}
          canSetSellPrice={canSetSellPrice}
          hint={pricingHint}
          unitStr={
            costForMargin != null ? String(costForMargin) : row.unitStr
          }
          sellUnitLabel={sellUnitLabel}
          sellPriceTouched={row.sellPriceTouched}
          onEnterNext={() => {
            if (showExpiryColumn || row.expiry.trim()) {
              setMoreOpen(true);
              onFocusExpiry?.();
              return;
            }
            onQtyEnterNext?.();
          }}
        />
      </div>

      <div className="border-t border-border/50">
        <button
          type="button"
          className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left touch-manipulation"
          aria-expanded={moreOpen}
          onClick={() => setMoreOpen((o) => !o)}
        >
          <span className="text-[10px] font-semibold tracking-[-0.02em] text-muted-foreground">
            {row.expiry.trim()
              ? `Expires ${row.expiry}${row.lot?.trim() ? ` · lot ${row.lot.trim()}` : ""}`
              : onLotChange
                ? "Lot and expiry (needed for medicines)"
                : "Expiry (optional)"}
          </span>
          <ChevronDown
            className={cn(
              "size-3.5 shrink-0 text-muted-foreground transition-transform duration-200",
              moreOpen && "rotate-180",
            )}
            aria-hidden
          />
        </button>
        {moreOpen ? (
          <div className="border-t border-border/50 px-2.5 pb-2.5 pt-2">
            {onLotChange ? (
              <label className="mb-2 block text-[11px] font-medium text-muted-foreground">
                Lot number
                <input
                  type="text"
                  value={row.lot ?? ""}
                  onChange={(e) => onLotChange(e.target.value)}
                  disabled={busy}
                  maxLength={64}
                  autoComplete="off"
                  className="mt-1 h-11 w-full rounded-md border border-border/60 bg-background px-2.5 font-mono text-sm outline-none focus-visible:border-foreground/40"
                />
              </label>
            ) : null}
            <SupplyExpiryCell
              touch
              quiet
              value={row.expiry}
              onChange={onExpiryChange}
              disabled={busy}
              baseYmd={receivedYmd}
              onEnterNext={onQtyEnterNext}
            />
          </div>
        ) : null}
      </div>
    </article>
  );
}
