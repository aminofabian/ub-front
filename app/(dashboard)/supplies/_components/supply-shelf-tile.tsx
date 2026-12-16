"use client";

import Image from "next/image";
import { useMemo, useState, type ReactNode } from "react";
import { Info, Package, Plus, Trash2, X } from "lucide-react";

import type { ItemLinkPackOfferRecord } from "@/lib/api";
import type { ItemSummaryRecord } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { SupplyPackMode } from "@/lib/supply-pack-math";

import { ProductPickCell } from "./product-pick-cell";
import {
  SupplyCostCell,
  SupplyExpiryCell,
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
  sku?: string | null;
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
  expiry?: string;
  lot?: string;
  receivedYmd?: string;
  onExpiryChange?: (value: string) => void;
  onLotChange?: (value: string) => void;
  /** "300 singles · 10 trays" while a pack is counted in singles. */
  countNote?: string | null;
};

function formatQtyValue(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

function initialOf(label: string): string {
  return (label.trim().slice(0, 1) || "?").toUpperCase();
}

function stepQty(raw: string, delta: number): string {
  const n = Number(raw.trim().replace(/,/g, ""));
  const base = Number.isFinite(n) && n > 0 ? n : 0;
  const next = Math.round((base + delta) * 10000) / 10000;
  if (next <= 0) return "";
  return Number.isInteger(next) ? String(next) : String(next);
}

function moneyLabel(n: number | null): string {
  if (n == null || !Number.isFinite(n)) return "—";
  return n.toLocaleString("en-KE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function ShelfBarcode({ value }: { value: string }) {
  const bars = useMemo(() => {
    const seed = value.replace(/\s+/g, "") || "000000000000";
    return Array.from(seed)
      .slice(0, 28)
      .map((ch) => {
        const n = ch.charCodeAt(0);
        return { width: (n % 3) + 1, height: 62 + (n % 38) };
      });
  }, [value]);
  return (
    <div className="border border-border bg-background px-2 py-1.5">
      <div className="flex h-7 items-end justify-center gap-px overflow-hidden" aria-hidden>
        {bars.map((bar, index) => (
          <span
            key={index}
            className="block shrink-0 bg-foreground"
            style={{ width: `${bar.width}px`, height: `${bar.height}%` }}
          />
        ))}
      </div>
      <p className="mt-1 truncate text-center font-mono text-[10px] font-semibold tracking-[0.14em] text-foreground">
        {value}
      </p>
    </div>
  );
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
      <span className="px-0.5 text-[9px] font-semibold uppercase tracking-[0.04em] text-muted-foreground">
        {label}
      </span>
      {children}
    </div>
  );
}

/**
 * Product tile in the receive grid. The front is the photo, the name, and the
 * receive fields. The back, opened like a cashier tile, shows the barcode,
 * stock, and a quantity you can type — including a large count.
 */
export function SupplyShelfTile({
  row,
  label,
  barcode,
  sku = null,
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
  expiry = "",
  lot = "",
  receivedYmd = "",
  onExpiryChange,
  onLotChange,
  countNote = null,
}: SupplyShelfTileProps) {
  const [flipped, setFlipped] = useState(false);
  const hasBarcode = barcode !== "—";
  const code = hasBarcode ? barcode : sku && sku !== "—" ? sku : null;
  const receiving = qty != null && qty > 0 ? formatQtyValue(qty) : "0";

  return (
    <article
      className={cn(
        "pos-flip-wrap group relative flex min-w-0 flex-col overflow-hidden border border-border bg-card",
        "transition-[border-color] duration-150",
        isReady ? "border-primary/45" : "hover:border-foreground/20",
      )}
    >
      <div
        className={cn("flex min-w-0 flex-col", flipped && "invisible")}
        aria-hidden={flipped}
      >
      <div
        className={cn(
          "relative aspect-[5/4] w-full overflow-hidden",
          thumbUrl
            ? "bg-muted/30"
            : "bg-[color-mix(in_srgb,var(--pos-primary,#0f766e)_7%,white)]",
        )}
      >
        {thumbUrl ? (
          <Image
            src={thumbUrl}
            alt=""
            fill
            sizes="220px"
            className="object-contain p-2"
            unoptimized
          />
        ) : (
          <span
            className="absolute inset-0 flex items-center justify-center text-[2rem] font-semibold text-[color-mix(in_srgb,var(--pos-primary,#0f766e)_45%,transparent)]"
            aria-hidden
          >
            {initialOf(label)}
          </span>
        )}
        {isReady ? (
          <span className="absolute bottom-1.5 right-1.5 bg-primary px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-[0.04em] text-primary-foreground">
            Ready
          </span>
        ) : null}
      </div>
      <div className="flex min-w-0 flex-col gap-1.5 p-2">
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
              className="line-clamp-2 min-h-[2.2em] text-[13px] font-semibold leading-tight text-foreground"
              title={label}
            >
              {label}
            </p>
          )}
          <p className="mt-0.5 truncate text-[10px] tabular-nums text-muted-foreground">
            {stock != null ? (
              <>
                <span
                  className={cn(
                    stock <= 0 && "font-semibold text-red-700 dark:text-red-300",
                  )}
                >
                  {formatQtyValue(stock)} on hand
                </span>
                {stockAfter != null && qty != null ? (
                  <span className="font-semibold text-primary">
                    {" "}
                    → {formatQtyValue(stockAfter)}
                  </span>
                ) : null}
              </>
            ) : (
              "Stock unknown"
            )}
          </p>
          {countNote ? (
            <p className="mt-0.5 text-[10px] font-medium tabular-nums text-primary">
              {countNote}
            </p>
          ) : null}
        </div>
        <div className="flex items-end gap-1">
          <div className="min-w-0 flex-1">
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
          </div>
          <button
            type="button"
            className="mb-0.5 flex size-7 shrink-0 items-center justify-center bg-foreground text-background disabled:opacity-40"
            disabled={busy}
            aria-label={`Add one ${label}`}
            title="Add one. Type the field for a large quantity."
            onClick={() => onQtyChange(stepQty(row.qtyStr, 1))}
          >
            <Plus className="size-3.5" aria-hidden />
          </button>
        </div>
        <div className="grid grid-cols-2 gap-1">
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
          <div className="col-span-2">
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
          </div>
        </div>
      </div>
      <button
        type="button"
        className="absolute left-1.5 top-1.5 z-20 inline-flex size-6 items-center justify-center bg-background/90 text-foreground shadow-sm"
        aria-label={`Details and barcode for ${label}`}
        aria-expanded={flipped}
        title="Details and barcode"
        onClick={() => setFlipped(true)}
      >
        <Info className="size-3.5" aria-hidden />
      </button>
      <button
        type="button"
        className="absolute right-1.5 top-1.5 z-20 flex size-6 items-center justify-center bg-background/90 text-muted-foreground opacity-0 transition-opacity hover:bg-destructive hover:text-destructive-foreground focus-visible:opacity-100 group-focus-within:opacity-100 group-hover:opacity-100"
        disabled={busy}
        aria-label={`Remove ${label}`}
        title="Remove line"
        onClick={onRemove}
      >
        <Trash2 className="size-3.5" />
      </button>
      </div>

      <div
        className="pos-flip-back overflow-auto"
        data-open={flipped ? "true" : "false"}
        aria-hidden={!flipped}
      >
        <div className="flex h-full min-h-0 flex-col bg-card">
          <div className="flex items-start justify-between gap-2 border-b border-border bg-primary px-2 py-1.5 text-primary-foreground">
            <p className="line-clamp-2 min-w-0 text-[12px] font-semibold leading-tight">
              {label}
            </p>
            <button
              type="button"
              className="inline-flex size-6 shrink-0 items-center justify-center border border-primary-foreground/40"
              aria-label="Close product details"
              onClick={() => setFlipped(false)}
            >
              <X className="size-3.5" aria-hidden />
            </button>
          </div>
          <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-auto p-2">
            {code ? (
              <ShelfBarcode value={code} />
            ) : (
              <p className="border border-dashed border-border px-2 py-2 text-center text-[11px] text-muted-foreground">
                No barcode
              </p>
            )}
            {hasBarcode && sku && sku !== "—" && sku !== barcode ? (
              <p className="truncate text-[10px] text-muted-foreground">
                SKU <span className="font-mono text-foreground">{sku}</span>
              </p>
            ) : null}
            <dl className="grid grid-cols-2 gap-x-2 gap-y-1 text-[11px]">
              <div>
                <dt className="text-[9px] font-semibold uppercase tracking-[0.04em] text-muted-foreground">
                  On hand
                </dt>
                <dd className="font-semibold tabular-nums">
                  {stock != null ? formatQtyValue(stock) : "—"}
                </dd>
              </div>
              <div>
                <dt className="text-[9px] font-semibold uppercase tracking-[0.04em] text-muted-foreground">
                  After
                </dt>
                <dd className="font-semibold tabular-nums text-primary">
                  {stockAfter != null && qty != null ? formatQtyValue(stockAfter) : "—"}
                </dd>
              </div>
              <div>
                <dt className="text-[9px] font-semibold uppercase tracking-[0.04em] text-muted-foreground">
                  Cost
                </dt>
                <dd className="font-mono tabular-nums">{moneyLabel(unitCost)}</dd>
              </div>
              <div>
                <dt className="text-[9px] font-semibold uppercase tracking-[0.04em] text-muted-foreground">
                  Sell
                </dt>
                <dd className="font-mono tabular-nums">
                  {row.sellPriceStr.trim() || "—"}
                  {sellUnitLabel ? ` / ${sellUnitLabel}` : ""}
                </dd>
              </div>
            </dl>
            {packSkuHint ? (
              <p className="flex items-center gap-1 text-[10px] text-muted-foreground">
                <Package className="size-3 shrink-0" aria-hidden />
                {packSkuHint}
              </p>
            ) : null}
            {onExpiryChange ? (
              <div className="border-t border-border pt-2">
                <SupplyExpiryCell
                  value={expiry}
                  onChange={onExpiryChange}
                  disabled={busy}
                  baseYmd={receivedYmd}
                  label="Expires"
                />
                <label className="mt-1.5 block">
                  <span className="text-[9px] font-semibold uppercase tracking-[0.04em] text-muted-foreground">
                    Lot
                  </span>
                  <input
                    value={lot}
                    disabled={busy}
                    maxLength={64}
                    autoComplete="off"
                    placeholder="Lot no."
                    aria-label={`Lot number for ${label}`}
                    onChange={(event) => onLotChange?.(event.target.value)}
                    className="mt-0.5 h-8 w-full border border-border bg-background px-2 font-mono text-[12px] text-foreground outline-none placeholder:font-sans focus-visible:ring-2 focus-visible:ring-primary/40"
                  />
                </label>
              </div>
            ) : null}
            <div className="mt-auto border-t border-border pt-2">
              <label className="block">
                <span className="text-[9px] font-semibold uppercase tracking-[0.04em] text-muted-foreground">
                  Receiving
                </span>
                <input
                  value={row.qtyStr}
                  disabled={busy}
                  inputMode="decimal"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="0"
                  aria-label={`Quantity received for ${label}`}
                  onChange={(event) =>
                    onQtyChange(event.target.value.replace(/[^0-9.]/g, ""))
                  }
                  onFocus={(event) => event.currentTarget.select()}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      onFocusCost?.();
                      setFlipped(false);
                    }
                  }}
                  className="mt-1 h-10 w-full border border-border bg-background px-2 text-lg font-semibold tabular-nums text-foreground outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                />
              </label>
              <p className="mt-1 text-[10px] tabular-nums text-muted-foreground">
                {receiving} on this delivery
                {lineTotal != null ? ` · ${moneyLabel(lineTotal)} KES` : ""}
              </p>
              <div className="mt-1.5 flex gap-1">
                {[1, 10, 100].map((step) => (
                  <button
                    key={step}
                    type="button"
                    disabled={busy}
                    className="h-7 flex-1 border border-border text-[11px] font-semibold tabular-nums hover:bg-muted"
                    onClick={() => onQtyChange(stepQty(row.qtyStr, step))}
                  >
                    +{step}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}
