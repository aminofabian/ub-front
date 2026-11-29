"use client";

import Image from "next/image";
import Link from "next/link";
import { useState, type ReactNode } from "react";

import styles from "@/components/storefront/templates/store/grain-bowl.module.css";
import { StorefrontProductImageShell } from "@/components/storefront/storefront-product-image-shell";
import { useStorefrontDisplayImage } from "@/components/storefront/storefront-staff-edit";
import { useShopCart } from "@/hooks/use-shop-cart";
import { APP_ROUTES } from "@/lib/config";
import {
  formatDisplayPrice,
  type PublicCatalogItemCard,
} from "@/lib/public-storefront";
import { shopItemPathFromCard } from "@/lib/shop-item-url";
import { cn } from "@/lib/utils";

/** The scoop mark on the round add buttons. */
export function GrainBowlPlus() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden>
      <path
        d="M9 3.25v11.5M3.25 9h11.5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** One more of this item into the basket, then show the basket. */
export function GrainBowlAddButton({
  item,
  className,
  children,
}: {
  item: PublicCatalogItemCard;
  className?: string;
  /** Custom face (the hero's leaf tile); defaults to "Add". */
  children?: ReactNode;
}) {
  const cart = useShopCart();
  const [busy, setBusy] = useState(false);

  const onAdd = async () => {
    if (busy || item.price == null) return;
    setBusy(true);
    try {
      const existing =
        cart.cart?.lines.find((l) => l.itemId === item.id)?.quantity ?? 0;
      await cart.setLineQty(item.id, existing + 1);
      cart.notifyAdded(item.id);
    } catch {
      /* cart UI surfaces failures */
    } finally {
      setBusy(false);
    }
  };

  if (item.price == null) return null;

  return (
    <button
      type="button"
      className={cn(children ? undefined : styles.addBtn, className)}
      disabled={busy}
      aria-label={`Add ${item.name} to basket`}
      onClick={() => void onAdd()}
    >
      {children ?? (busy ? "Adding…" : "Add")}
    </button>
  );
}

export function GrainBowlCard({
  item,
  currency,
}: {
  item: PublicCatalogItemCard;
  currency: string;
}) {
  const href = shopItemPathFromCard(item) || APP_ROUTES.shop;
  const imageUrl = useStorefrontDisplayImage(item.id, item.imageUrl);
  const unit = item.unitType?.trim();
  const wasPrice =
    item.regularPrice != null &&
    item.price != null &&
    item.regularPrice > item.price
      ? item.regularPrice
      : null;

  return (
    <article className={styles.card}>
      <div className={styles.cardStage}>
      <div className={styles.cardBowl}>
        <div className={styles.cardRim}>
        <StorefrontProductImageShell
          href={href}
          className={styles.bowlWell}
          itemId={item.id}
          itemName={item.name}
          ariaLabel={item.name}
        >
          {imageUrl ? (
            <Image
              src={imageUrl}
              alt={item.name}
              fill
              sizes="(min-width: 960px) 180px, (min-width: 620px) 28vw, 42vw"
              unoptimized
            />
          ) : (
            <span className={styles.placeholder} aria-hidden />
          )}
        </StorefrontProductImageShell>
        </div>
      </div>
      <GrainBowlAddButton item={item} className={styles.cardAdd}>
        <GrainBowlPlus />
      </GrainBowlAddButton>
      </div>
      <Link href={href} className={styles.cardName}>
        {item.name}
      </Link>
      <p className={styles.cardPrice}>
        {item.price != null ? formatDisplayPrice(currency, item.price) : "—"}
        {unit ? <span className={styles.cardUnit}> / {unit}</span> : null}
        {wasPrice != null ? (
          <span className={styles.cardWas}>
            {formatDisplayPrice(currency, wasPrice)}
          </span>
        ) : null}
      </p>
    </article>
  );
}
