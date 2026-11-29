"use client";

import { useState } from "react";
import { RotateCw, X } from "lucide-react";

import type { PublicCatalogItemDetail } from "@/lib/public-storefront";
import { cn } from "@/lib/utils";

function stockWords(item: PublicCatalogItemDetail): string {
  if (item.qtyOnHand == null) return "Ask in shop";
  if (item.qtyOnHand <= 0) return "Out of stock";
  return `${item.qtyOnHand.toLocaleString("en-KE", { maximumFractionDigits: 2 })} in stock`;
}

function onlineWords(mode: string | null | undefined): string | null {
  const value = mode?.trim().toLowerCase();
  if (!value) return null;
  if (value.includes("web") || value.includes("online")) return "Order online";
  if (value.includes("store") || value.includes("pickup")) return "Collect in shop";
  return mode!.replace(/_/g, " ");
}

/**
 * A small product passport that turns over on the product page. The front is what the shopper already knows; the
 * back is the shelf's own language — code, stock, unit and how the product is sold. It uses the same CSS turn as the
 * cashier tile, not a JS animation, so it still turns on the last Chrome that runs on Windows 7.
 */
export function ShopProductPassport({ item }: { item: PublicCatalogItemDetail }) {
  const [flipped, setFlipped] = useState(false);

  return (
    <div className="storefront-passport mt-4" data-flipped={flipped ? "true" : "false"}>
      <div className="storefront-passport__inner">
        <div
          aria-hidden={flipped}
          className="storefront-passport__face storefront-passport__front overflow-hidden rounded-xl border border-border/60 bg-background"
        >
          <div className="flex items-center justify-between gap-2 bg-primary px-3 py-2 text-primary-foreground">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] opacity-80">Product passport</p>
            <button
              type="button"
              onClick={() => setFlipped(true)}
              aria-label="Turn the product passport over"
              aria-expanded={flipped}
              className="inline-flex size-6 items-center justify-center rounded-full bg-primary-foreground/15"
            >
              <RotateCw className="size-3.5" aria-hidden />
            </button>
          </div>
          <div className="flex h-[calc(100%-2.5rem)] flex-col justify-between gap-2 px-3 py-2.5">
            <div>
              <p className="line-clamp-2 text-[14px] font-semibold leading-snug text-foreground">{item.name}</p>
              {item.variantName ? (
                <p className="mt-0.5 text-[11px] text-muted-foreground">{item.variantName}</p>
              ) : null}
            </div>
            <div className="flex items-end justify-between gap-2">
              <div>
                <p className="text-[10px] uppercase tracking-[0.12em] text-muted-foreground">Code</p>
                <p className="font-mono text-[12px] font-semibold text-foreground">{item.sku}</p>
              </div>
              <button
                type="button"
                onClick={() => setFlipped(true)}
                className="inline-flex h-8 items-center gap-1.5 rounded-[3px] border border-border px-2.5 text-[11px] font-semibold text-foreground transition-colors hover:bg-muted"
              >
                <RotateCw className="size-3" aria-hidden />
                Turn over
              </button>
            </div>
          </div>
        </div>

        <div
          aria-hidden={!flipped}
          className="storefront-passport__face storefront-passport__back overflow-hidden rounded-xl bg-primary text-primary-foreground"
        >
          <div className="flex items-start justify-between gap-2 px-3 py-2">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] opacity-80">The shelf card</p>
              <p className="mt-0.5 line-clamp-1 text-[13px] font-semibold">{item.name}</p>
            </div>
            <button
              type="button"
              onClick={() => setFlipped(false)}
              aria-label="Turn the product passport back"
              className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-primary-foreground/15"
            >
              <X className="size-3.5" aria-hidden />
            </button>
          </div>
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 gap-y-1 px-3 text-[11px] leading-snug">
            <dt className="opacity-70">Code</dt>
            <dd className="truncate text-right font-mono">{item.sku}</dd>
            <dt className="opacity-70">Stock</dt>
            <dd className="truncate text-right">{stockWords(item)}</dd>
            <dt className="opacity-70">Sold</dt>
            <dd className="truncate text-right">{item.weighed ? `By weight${item.unitType ? ` · ${item.unitType}` : ""}` : "Each"}</dd>
            {onlineWords(item.onlinePurchaseMode) ? (
              <>
                <dt className="opacity-70">Online</dt>
                <dd className="truncate text-right">{onlineWords(item.onlinePurchaseMode)}</dd>
              </>
            ) : null}
          </dl>
          {item.description ? (
            <p className={cn("mx-3 mt-2 line-clamp-3 text-[10.5px] leading-snug opacity-80")}>{item.description}</p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
