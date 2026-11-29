"use client";

import Image from "next/image";
import Link from "next/link";
import { useMemo, useState } from "react";

import ShopAddToCart from "@/components/storefront/shop-add-to-cart";
import { ShopItemLivePrice } from "@/components/storefront/shop-item-live-price";
import {
  mergeVariantOptions,
  ShopItemVariantPicker,
} from "@/components/storefront/shop-item-variant-picker";
import { grainBowlFontVariables } from "@/components/storefront/templates/store/grain-bowl-fonts";
import styles from "@/components/storefront/templates/store/grain-bowl.module.css";
import { StorefrontProductImageShell } from "@/components/storefront/storefront-product-image-shell";
import { useStorefrontDisplayImage } from "@/components/storefront/storefront-staff-edit";
import { APP_ROUTES } from "@/lib/config";
import {
  formatDisplayPrice,
  hasCatalogPrice,
  isStorefrontWeighedItem,
  type PublicCatalogItemDetail,
} from "@/lib/public-storefront";
import { cn } from "@/lib/utils";

/** Palette vars come from the chrome wrapper, which already resolved them. */
export function GrainBowlProduct({
  slug,
  item,
}: {
  slug: string;
  item: PublicCatalogItemDetail;
}) {
  const [activeIdx, setActiveIdx] = useState(0);
  const images = item.images;
  const active = images[activeIdx] ?? images[0] ?? null;
  const displayUrl = useStorefrontDisplayImage(item.id, active?.url ?? null);
  const hasMultipleOptions = mergeVariantOptions(item).length > 1;
  const weighed = isStorefrontWeighedItem(item);
  const showPrice = hasCatalogPrice(item.price);
  const unit = item.unitType?.trim();
  const hasDiscount =
    item.regularPrice != null &&
    item.price != null &&
    item.regularPrice > item.price;
  const featureLines = useMemo(
    () =>
      item.description
        ? item.description
            .split(/\r?\n|[•·]/)
            .map((line) => line.trim())
            .filter(Boolean)
            .slice(0, 8)
        : [],
    [item.description],
  );

  return (
    <div
      className={cn(styles.body, grainBowlFontVariables)}
      data-store-theme-id="grain-bowl"
    >
      <div className={styles.page}>
        <div className={styles.sheet}>
          <aside className={styles.rail} aria-label="How this is sold">
            <div className={styles.railInner}>
            <p className={styles.railTitle}>Bin card</p>
            {unit ? (
              <div className={styles.stat}>
                <span className={styles.statLabel}>Sold by</span>
                <span className={styles.statValue}>{unit}</span>
                {weighed ? (
                  <span className={styles.statSub}>
                    Weighed out — order any amount
                  </span>
                ) : null}
              </div>
            ) : null}
            {hasDiscount ? (
              <div className={styles.stat}>
                <span className={styles.statLabel}>You save</span>
                <span className={styles.statValue}>
                  {formatDisplayPrice(
                    item.currency,
                    (item.regularPrice ?? 0) - (item.price ?? 0),
                  )}
                </span>
                <span className={styles.statSub}>
                  {unit ? `per ${unit}` : "on this item"}
                </span>
              </div>
            ) : null}
            {images.length > 1 ? (
              <div className={styles.stat}>
                <span className={styles.statLabel}>Photos</span>
                <span className={styles.statValue}>{images.length}</span>
              </div>
            ) : null}
            <Link href={APP_ROUTES.shop} className={styles.railCta}>
              Back to the bins
            </Link>
            </div>
          </aside>

          <div className={styles.main}>
            <Link href={APP_ROUTES.shop} className={styles.pdpBack}>
              ← All bins
            </Link>

            <div className={styles.pdpGrid}>
              <section className={styles.pdpGallery}>
                <div className={cn(styles.bowl, styles.pdpBowl)}>
                  <div className={styles.bowlRim}>
                  <StorefrontProductImageShell
                    className={styles.bowlWell}
                    itemId={item.id}
                    itemName={item.name}
                    ariaLabel={item.name}
                  >
                    {displayUrl ? (
                      <Image
                        src={displayUrl}
                        alt={active?.altText?.trim() || item.name}
                        fill
                        priority
                        unoptimized
                        sizes="(min-width: 760px) 380px, 90vw"
                        data-product-image=""
                      />
                    ) : (
                      <span className={styles.placeholder} aria-hidden />
                    )}
                  </StorefrontProductImageShell>
                  </div>
                </div>

                {images.length > 1 ? (
                  <div className={styles.pdpThumbs}>
                    {images.slice(0, 6).map((img, idx) => (
                      <button
                        key={`${img.url}-${idx}`}
                        type="button"
                        className={cn(
                          styles.pdpThumb,
                          idx === activeIdx && styles.pdpThumbActive,
                        )}
                        onClick={() => setActiveIdx(idx)}
                        aria-label={`View image ${idx + 1}`}
                        aria-pressed={idx === activeIdx}
                      >
                        <Image
                          src={img.url}
                          alt=""
                          fill
                          unoptimized
                          sizes="56px"
                          style={{ objectFit: "cover" }}
                        />
                      </button>
                    ))}
                  </div>
                ) : null}
              </section>

              <section>
                <h1 className={styles.pdpTitle}>{item.name}</h1>
                {item.variantName && !hasMultipleOptions ? (
                  <p className={styles.pdpVariant}>{item.variantName}</p>
                ) : null}

                {showPrice ? (
                  <div className={styles.pdpPriceRow}>
                    <ShopItemLivePrice
                      slug={slug}
                      itemId={item.id}
                      currency={item.currency}
                      initialPrice={item.price}
                      className={styles.pdpPrice}
                    />
                    {unit ? (
                      <span className={styles.pdpUnit}>per {unit}</span>
                    ) : null}
                    {hasDiscount ? (
                      <span className={styles.pdpCompare}>
                        {formatDisplayPrice(
                          item.currency,
                          item.regularPrice ?? null,
                        )}
                      </span>
                    ) : null}
                  </div>
                ) : null}

                {hasMultipleOptions ? (
                  <ShopItemVariantPicker
                    item={item}
                    className={styles.pdpVariants}
                  />
                ) : null}

                {showPrice ? (
                  <ShopAddToCart
                    slug={slug}
                    itemId={item.id}
                    weighed={weighed}
                    unitType={item.unitType}
                    maxQty={item.qtyOnHand}
                    className={styles.pdpCart}
                  />
                ) : (
                  <div className={styles.pdpUnavailable}>
                    {hasMultipleOptions
                      ? "Pick a priced size above to add this to your basket."
                      : "No price on this bin yet. Ask the shop before you order."}
                  </div>
                )}

                {featureLines.length > 0 ? (
                  <div className={styles.pdpFeatures}>
                    {featureLines.map((line) => (
                      <p key={line}>{line}</p>
                    ))}
                  </div>
                ) : null}
              </section>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
