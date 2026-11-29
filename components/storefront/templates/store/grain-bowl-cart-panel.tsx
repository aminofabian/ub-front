"use client";

import { X } from "lucide-react";

import { ShopCartPanelBody } from "@/components/storefront/shop-cart-panel-body";
import { grainBowlFontVariables } from "@/components/storefront/templates/store/grain-bowl-fonts";
import styles from "@/components/storefront/templates/store/grain-bowl.module.css";
import { useShopCart } from "@/hooks/use-shop-cart";
import { cn } from "@/lib/utils";

type Props = {
  onClose: () => void;
  compactHeader?: boolean;
  onExpand?: () => void;
  className?: string;
};

/** Grain bowl basket — butter rail, porcelain sheet, the same words as the shop. */
export function GrainBowlCartPanel({
  onClose,
  compactHeader,
  onExpand,
  className,
}: Props) {
  const { itemCount, cartViewMode } = useShopCart();
  const focusMode = compactHeader && cartViewMode === "focus";

  return (
    <div className={cn(styles.cartShell, grainBowlFontVariables, className)}>
      <header className={styles.cartHead}>
        <div className={styles.cartHeadCopy}>
          <p className={styles.cartHeadTitle}>
            {focusMode ? "Just added" : "Your basket"}
          </p>
          <p className={styles.cartHeadMeta}>
            {itemCount > 0
              ? `${itemCount} ${itemCount === 1 ? "item" : "items"} to pack`
              : "The basket is empty"}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className={styles.cartCloseBtn}
          aria-label="Close basket"
        >
          <X className="size-4" aria-hidden />
        </button>
      </header>
      <ShopCartPanelBody
        onClose={onClose}
        compactHeader={compactHeader}
        onExpand={onExpand}
        hideHeader
      />
    </div>
  );
}
