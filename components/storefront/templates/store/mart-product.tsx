import Image from "next/image";
import Link from "next/link";

import ShopAddToCart from "@/components/storefront/shop-add-to-cart";
import { ShopItemInCartPill } from "@/components/storefront/shop-item-in-cart-pill";
import { ShopItemHeroMedia } from "@/components/storefront/shop-item-hero-media";
import { ShopItemLivePrice } from "@/components/storefront/shop-item-live-price";
import { ShopItemNotifyButton } from "@/components/storefront/shop-item-notify-button";
import {
  mergeVariantOptions,
  ShopItemVariantPicker,
} from "@/components/storefront/shop-item-variant-picker";
import { ShopProductShareButton } from "@/components/storefront/shop-product-share-button";
import { APP_ROUTES } from "@/lib/config";
import {
  formatStoreQty,
  hasCatalogPrice,
  isStorefrontWeighedItem,
  type PublicCatalogItemDetail,
} from "@/lib/public-storefront";
import { shopItemPathFromCard } from "@/lib/shop-item-url";

/**
 * The Mart product page: the same stage the shopper app opens a product on.
 *
 * The product stands on the shop's own colour, on a round plate with one pale disc behind it, its name and price
 * reversed out of the colour. The plate and the price pill take the shop's own corner setting, so a shop with sharp
 * corners gets a square plate. The stage ends in a curved shore on a phone and is a rounded panel on a wide screen.
 * On a phone the one action sits in a dark tab at the foot of the screen.
 */
export function MartProduct({
  slug,
  item,
}: {
  slug: string;
  item: PublicCatalogItemDetail;
}) {
  const variantOptions = mergeVariantOptions(item);
  const hasMultipleOptions = variantOptions.length > 1;
  const weighed = isStorefrontWeighedItem(item);
  const showPrice = hasCatalogPrice(item.price);
  const stockLabel = formatStoreQty(item.qtyOnHand);
  const hero = item.images[0];
  const featureLines = item.description
    ? item.description
        .split(/\r?\n|[•·]/)
        .map((line) => line.trim())
        .filter(Boolean)
    : [];

  return (
    <div className="min-h-screen bg-background pb-28 sm:pb-10">
      <div className="mx-auto max-w-6xl lg:grid lg:grid-cols-2 lg:gap-10 lg:px-6 lg:py-8">
        <section className="lg:sticky lg:top-6 lg:self-start">
          <div className="relative overflow-hidden bg-primary px-5 pb-6 pt-4 text-primary-foreground sm:px-8 lg:rounded-[2rem] lg:pb-8 lg:pt-6">
            {/* One soft shape on the colour, the same one the app's product card carries on its back. It is drawn,
                not rounded, so a shop that has chosen sharp corners still gets a disc and not a slab. */}
            <svg
              aria-hidden
              viewBox="0 0 2 2"
              className="pointer-events-none absolute -right-[38%] top-3 w-[92%] text-primary-foreground/15"
            >
              <circle cx="1" cy="1" r="1" fill="currentColor" />
            </svg>
            <div className="relative flex flex-wrap items-center justify-between gap-3">
              <Link
                href={APP_ROUTES.shop}
                className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-primary-foreground/90 transition-colors hover:text-primary-foreground"
                aria-label="Back to shop"
              >
                <span aria-hidden>←</span>
                <span>Back to shop</span>
              </Link>
              <ShopProductShareButton
                item={item}
                productPath={shopItemPathFromCard(item)}
                slug={slug}
              />
            </div>

            <div className="relative mx-auto mt-2 w-[62%] max-w-[300px] animate-in fade-in-0 zoom-in-95 duration-500 motion-reduce:animate-none">
              <ShopItemHeroMedia
                itemId={item.id}
                itemName={item.name}
                imageUrl={hero?.url ?? null}
                imageAlt={hero?.altText}
                plate
              />
            </div>

            {item.images.length > 1 ? (
              <div className="relative mt-4 flex justify-center gap-2">
                {item.images.slice(0, 5).map((img, idx) => (
                  <div
                    key={`${img.url}-${idx}`}
                    className="relative size-12 overflow-hidden rounded-full bg-primary-foreground/15 ring-1 ring-primary-foreground/30"
                  >
                    <Image
                      src={img.url}
                      alt={img.altText?.trim() || `${item.name} ${idx + 1}`}
                      fill
                      className="object-cover"
                      sizes="48px"
                    />
                  </div>
                ))}
              </div>
            ) : null}

            <h1 className="relative mt-6 text-2xl font-extrabold leading-tight tracking-tight sm:text-3xl">
              {item.name}
            </h1>
            {item.variantName && !hasMultipleOptions ? (
              <p className="relative mt-1 text-base font-medium text-primary-foreground/90">
                {item.variantName}
              </p>
            ) : null}

            <div className="relative mt-3 flex flex-wrap items-center gap-2">
            {showPrice || stockLabel ? (
              <div className="inline-flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-full bg-primary-foreground/15 px-4 py-1.5">
                {showPrice ? (
                  <ShopItemLivePrice
                    slug={slug}
                    itemId={item.id}
                    currency={item.currency}
                    initialPrice={item.price}
                    className="text-2xl font-black tabular-nums sm:text-3xl"
                  />
                ) : null}
                {stockLabel ? (
                  <span className="text-sm font-semibold text-primary-foreground/90">
                    {stockLabel}
                  </span>
                ) : null}
              </div>
            ) : null}
            {/* The same turn of colours as the card's back: this product is already in the cart. */}
            {showPrice ? (
              <ShopItemInCartPill itemId={item.id} className="bg-primary-foreground text-primary" />
            ) : null}
            </div>
          </div>
          {/* The stage ends in a shore, not a straight edge. A wide screen has a rounded panel instead. */}
          <svg
            aria-hidden
            viewBox="0 0 100 36"
            preserveAspectRatio="none"
            className="-mt-px block h-7 w-full text-primary lg:hidden"
          >
            <path
              fill="currentColor"
              d="M0 0H100V21.6C84 36 66 1.8 44 16.2S14 27 0 9Z"
            />
          </svg>
        </section>

        <section className="flex flex-col px-4 pt-3 sm:px-6 lg:px-0 lg:pt-0">
          {hasMultipleOptions ? <ShopItemVariantPicker item={item} /> : null}

          {!showPrice && hasMultipleOptions ? (
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              Select an option above to view the price and add it to your cart.
            </p>
          ) : null}

          {showPrice ? (
            <ShopAddToCart
              slug={slug}
              itemId={item.id}
              weighed={weighed}
              unitType={item.unitType}
              maxQty={item.qtyOnHand}
              className={hasMultipleOptions ? "mt-5" : "!mt-0"}
            />
          ) : (
            <div className="mt-2 rounded-xl border border-dashed border-border/60 bg-muted/30 px-4 py-4 text-sm text-muted-foreground">
              {hasMultipleOptions
                ? "Pick a priced option above to add this product to your cart."
                : "This item is not available for online checkout yet. Visit the store or contact us for availability."}
            </div>
          )}

          <ShopItemNotifyButton
            itemId={item.id}
            outOfStock={item.qtyOnHand != null && item.qtyOnHand <= 0}
          />

          {featureLines.length > 0 ? (
            <div className="mt-5 divide-y divide-border/70 rounded-2xl border border-border/60">
              {featureLines.slice(0, 6).map((line, idx) => (
                <div key={`${line}-${idx}`} className="flex items-start gap-3 px-4 py-3">
                  <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-[var(--primary)]/10 text-[11px] font-bold text-[var(--primary)]">
                    {idx + 1}
                  </span>
                  <span className="text-[15px] leading-relaxed">{line}</span>
                </div>
              ))}
            </div>
          ) : null}
        </section>
      </div>

      {showPrice ? (
        // The right-hand inset keeps the stepper and the button clear of the round chat launcher, which floats over
        // the foot of every storefront page at the right edge.
        <div className="fixed inset-x-0 bottom-0 z-30 rounded-t-3xl bg-neutral-950 pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-4 pr-[5.25rem] pt-4 sm:hidden">
          <ShopAddToCart
            slug={slug}
            itemId={item.id}
            weighed={weighed}
            unitType={item.unitType}
            maxQty={item.qtyOnHand}
            compact
            className="!mt-0 !border-0 !bg-transparent !p-0"
          />
        </div>
      ) : null}
    </div>
  );
}
