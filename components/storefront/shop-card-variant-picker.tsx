"use client";

import { ChevronDown } from "lucide-react";
import { useId } from "react";

import {
  cartLineQuantity,
  findCartLine,
  useShopCartOptional,
} from "@/hooks/use-shop-cart";
import type {
  PublicCatalogItemCard,
  PublicCatalogVariant,
} from "@/lib/public-storefront";
import {
  formatCartQty,
  formatCatalogVariantSubtitle,
  formatDisplayPrice,
  hasCatalogPrice,
  isStorefrontInStoreOnly,
} from "@/lib/public-storefront";
import { cn } from "@/lib/utils";

/** Chips while every option fits on a phone card; past this, a native select (the phone's own picker). */
const MAX_CHIPS = 3;
const MAX_CHIP_LABEL = 9;

/** The parent row as an option, so a product sold both singly and in packs offers both. */
function parentAsOption(item: PublicCatalogItemCard): PublicCatalogVariant {
  return {
    id: item.id,
    sku: item.sku,
    name: item.name,
    variantName: item.variantName,
    imageUrl: item.imageUrl,
    price: item.price,
    regularPrice: item.regularPrice,
    savedAmount: item.savedAmount,
    discountName: item.discountName,
    qtyOnHand: item.qtyOnHand,
    onlinePurchaseMode: item.onlinePurchaseMode,
    weighed: item.weighed,
    unitType: item.unitType,
  };
}

/**
 * What a card can sell: the product itself when it has a price, then each variant that has one. A card with a
 * single option needs no picker.
 */
export function cardOptions(item: PublicCatalogItemCard): PublicCatalogVariant[] {
  const out: PublicCatalogVariant[] = [];
  const seen = new Set<string>();
  const push = (v: PublicCatalogVariant) => {
    if (seen.has(v.id) || !hasCatalogPrice(v.price)) return;
    seen.add(v.id);
    out.push(v);
  };
  push(parentAsOption(item));
  for (const v of item.variants ?? []) push(v);
  if (out.length === 0) return [parentAsOption(item)];
  return out;
}

/**
 * Variants are listed as cards of their own as well. Once a parent card offers a variant, its own card is
 * dropped so the shelf shows each product once.
 */
export function withoutVariantsShownOnParent(
  items: PublicCatalogItemCard[],
): PublicCatalogItemCard[] {
  const offered = new Set<string>();
  for (const item of items) {
    if (item.variants && item.variants.length > 0) {
      for (const v of item.variants) offered.add(v.id);
    }
  }
  if (offered.size === 0) return items;
  return items.filter((item) => !(item.variantOfItemId && offered.has(item.id)));
}

export function optionLabel(v: PublicCatalogVariant, parentName: string): string {
  const own = formatCatalogVariantSubtitle(v.variantName);
  if (own) return own;
  const name = v.name.trim();
  // The parent row has no label of its own: call it by its unit when the shop set one.
  if (name === parentName.trim() && v.unitType?.trim()) return `Per ${v.unitType.trim()}`;
  return name || "Option";
}

export function optionUnavailable(v: PublicCatalogVariant): "out" | "in_store" | null {
  if (isStorefrontInStoreOnly(v.onlinePurchaseMode)) return "in_store";
  if (v.qtyOnHand != null && Number.isFinite(v.qtyOnHand) && v.qtyOnHand <= 0) return "out";
  return null;
}

function useQtyInCart(id: string): number {
  const cartCtx = useShopCartOptional();
  const line = findCartLine(cartCtx?.cart ?? null, id);
  return line ? cartLineQuantity(line.quantity) : 0;
}

function ChipInCartDot({ id }: { id: string }) {
  const qty = useQtyInCart(id);
  if (qty <= 0) return null;
  return (
    <span
      className="ml-1 inline-flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[9.5px] font-bold leading-4 tabular-nums text-primary-foreground"
      aria-label={`${formatCartQty(qty)} in cart`}
    >
      {qty > 99 ? "99+" : formatCartQty(qty)}
    </span>
  );
}

/**
 * The options of a product, on its card: chips for a few short ones, otherwise a select. Choosing one changes
 * what the card's price and Add act on; it never leaves the shelf.
 */
export function ShopCardVariantPicker({
  item,
  options,
  selectedId,
  onSelect,
  currency,
}: {
  item: PublicCatalogItemCard;
  options: PublicCatalogVariant[];
  selectedId: string;
  onSelect: (id: string) => void;
  currency: string;
}) {
  const selectId = useId();
  if (options.length < 2) return null;
  const labels = options.map((v) => optionLabel(v, item.name));
  const asChips =
    options.length <= MAX_CHIPS && labels.every((l) => l.length <= MAX_CHIP_LABEL);

  if (asChips) {
    return (
      <div
        role="radiogroup"
        aria-label={`Options for ${item.name}`}
        className="-mt-0.5 flex flex-wrap gap-1"
      >
        {options.map((v, i) => {
          const selected = v.id === selectedId;
          const blocked = optionUnavailable(v);
          return (
            <button
              key={v.id}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={blocked != null}
              title={
                blocked === "in_store"
                  ? "Sold in the shop only"
                  : blocked === "out"
                    ? "Out of stock"
                    : formatDisplayPrice(currency, v.price ?? null)
              }
              onClick={() => onSelect(v.id)}
              className={cn(
                "inline-flex h-7 items-center rounded-[3px] border px-2 text-[11.5px] font-semibold leading-none transition-[color,background-color,border-color,transform] duration-100 active:scale-[0.97]",
                selected
                  ? "border-primary bg-primary/[0.08] text-primary"
                  : "border-[var(--storefront-card-border,#e2e5e2)] bg-[var(--storefront-paper-elevated,#fff)] text-[var(--storefront-ink-muted,#5c6560)] hover:border-[var(--storefront-card-border-hover,#c8cdc8)] hover:text-[var(--storefront-ink,#141816)]",
                blocked && "cursor-not-allowed line-through opacity-45",
              )}
            >
              {labels[i]}
              <ChipInCartDot id={v.id} />
            </button>
          );
        })}
      </div>
    );
  }

  const selectedIndex = Math.max(
    0,
    options.findIndex((v) => v.id === selectedId),
  );
  return (
    // The card shows the chosen option's name only (its price is right below); the native select lies over it,
    // invisible, so a tap opens the phone's own picker listing every option with its price.
    <div className="relative -mt-0.5 rounded-[3px] focus-within:ring-2 focus-within:ring-primary/25">
      <label htmlFor={selectId} className="sr-only">
        Choose an option for {item.name}
      </label>
      <div
        aria-hidden
        className="flex h-8 w-full min-w-0 items-center gap-1.5 rounded-[3px] border border-[var(--storefront-card-border,#e2e5e2)] bg-[var(--storefront-paper-elevated,#fff)] pl-2 pr-7 text-[12px] font-semibold text-[var(--storefront-ink,#141816)] transition-colors"
      >
        <span className="min-w-0 truncate">{labels[selectedIndex]}</span>
      </div>
      <select
        id={selectId}
        value={selectedId}
        onChange={(e) => onSelect(e.target.value)}
        // 16px so iOS Safari does not zoom the page when the select gets focus; it is invisible anyway.
        className="absolute inset-0 h-full w-full cursor-pointer appearance-none text-[16px] opacity-0"
      >
        {options.map((v, i) => {
          const blocked = optionUnavailable(v);
          const price = formatDisplayPrice(currency, v.price ?? null);
          const note =
            blocked === "in_store" ? " · in shop only" : blocked === "out" ? " · out of stock" : "";
          return (
            <option key={v.id} value={v.id} disabled={blocked != null}>
              {labels[i]}
              {price ? ` — ${price}` : ""}
              {note}
            </option>
          );
        })}
      </select>
      <ChevronDown
        aria-hidden
        className="pointer-events-none absolute right-2 top-1/2 size-3.5 -translate-y-1/2 text-[var(--storefront-ink-muted,#5c6560)]"
      />
    </div>
  );
}
