"use client";

import { ShoppingBag } from "lucide-react";

import tillStyles from "@/components/storefront/shop-till-slip.module.css";
import { useCountUp } from "@/hooks/use-count-up";
import { useShopCart } from "@/hooks/use-shop-cart";
import { formatDisplayPrice } from "@/lib/public-storefront";
import { cn } from "@/lib/utils";

/**
 * Header cart control: live count, subtotal, opens slide-out drawer.
 */
export function ShopCartTrigger({
  accentHex,
  className,
  compact = false,
}: {
  accentHex?: string | null;
  className?: string;
  /** Icon-only control for tight mobile headers */
  compact?: boolean;
}) {
  const { itemCount, cart, loading, openDrawer } = useShopCart();
  const accent =
    accentHex && /^#[0-9a-fA-F]{6}$/.test(accentHex.trim()) ? accentHex.trim() : null;

  // The header total is the till display: it rolls up as products go in.
  const rolled = useCountUp(
    cart?.subtotal != null && Number.isFinite(cart.subtotal) ? cart.subtotal : null,
  );
  const priceLabel =
    cart?.subtotal != null && Number.isFinite(cart.subtotal)
      ? formatDisplayPrice(cart.currency, rolled ?? cart.subtotal)
      : null;
  // Screen readers get the settled figure, not the frames in between.
  const finalPriceLabel =
    cart?.subtotal != null && Number.isFinite(cart.subtotal)
      ? formatDisplayPrice(cart.currency, cart.subtotal)
      : null;

  return (
    <button
      type="button"
      onClick={openDrawer}
      className={cn(
        "group relative inline-flex items-center gap-2.5 rounded-xl text-sm transition-all duration-200 hover:bg-muted/50",
        compact ? "px-1 py-1" : "px-2 py-1.5",
        className,
      )}
      aria-label={
        itemCount > 0 ? `Cart, ${itemCount} items, ${finalPriceLabel ?? ""}` : "Cart, empty"
      }
    >
      <span
        data-shop-cart-target=""
        className={cn(
          "relative flex items-center justify-center rounded-xl bg-muted/40 text-muted-foreground transition-colors group-hover:bg-muted/70 group-hover:text-foreground",
          compact ? "size-9" : "h-9 w-9",
        )}
      >
        <ShoppingBag className="h-4.5 w-4.5" aria-hidden />
        {itemCount > 0 ? (
          <span
            key={loading ? "loading" : itemCount}
            className={cn(
              tillStyles.bump,
              "absolute -right-1.5 -top-1.5 h-5 min-w-5 items-center justify-center rounded-full px-1 text-[11px] font-bold text-white shadow-md",
              !accent && "bg-primary",
            )}
            style={accent ? { backgroundColor: accent } : undefined}
          >
            {loading ? "…" : itemCount > 99 ? "99+" : itemCount}
          </span>
        ) : null}
      </span>
      <span className="hidden flex-col leading-tight sm:flex">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          Cart
        </span>
        <span className="text-sm font-semibold tabular-nums text-foreground">
          {priceLabel ?? (itemCount > 0 ? "Updating…" : "Empty")}
        </span>
      </span>
    </button>
  );
}
