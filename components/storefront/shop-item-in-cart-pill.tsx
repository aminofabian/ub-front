"use client";

import {
  cartLineQuantity,
  findCartLine,
  useShopCartOptional,
} from "@/hooks/use-shop-cart";
import { formatCartQty } from "@/lib/public-storefront";
import { cn } from "@/lib/utils";

/**
 * How many of this product are already in the cart, as a pill on the product page. Nothing when there are none,
 * so the page only says it when it is true.
 */
export function ShopItemInCartPill({
  itemId,
  className,
}: {
  itemId: string;
  className?: string;
}) {
  const cartCtx = useShopCartOptional();
  const line = findCartLine(cartCtx?.cart ?? null, itemId);
  const qty = line ? cartLineQuantity(line.quantity) : 0;
  if (qty <= 0) return null;
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-3 py-1 text-sm font-semibold tabular-nums",
        className,
      )}
      aria-live="polite"
    >
      {formatCartQty(qty)} in cart
    </span>
  );
}
