"use client";

import { ArrowRight, Info, PackageSearch, Store, X } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";

import { StorefrontEmptyCatalogDrawer } from "@/components/storefront/storefront-empty-catalog-drawer";
import {
  ShopCardVariantPicker,
  cardOptions,
  optionUnavailable,
  withoutVariantsShownOnParent,
} from "@/components/storefront/shop-card-variant-picker";
import { ShopQuickAddButton } from "@/components/storefront/shop-quick-add-button";
import { StorefrontProductImageShell } from "@/components/storefront/storefront-product-image-shell";
import {
  useStorefrontDisplayImage,
} from "@/components/storefront/storefront-staff-edit";
import { Button } from "@/components/ui/button";
import {
  cartLineQuantity,
  findCartLine,
  useShopCartOptional,
} from "@/hooks/use-shop-cart";
import { joinProductNameParts } from "@/lib/catalog-display";
import { shopItemPathFromCard } from "@/lib/config";
import type { PublicCatalogItemCard, PublicCatalogVariant } from "@/lib/public-storefront";
import {
  catalogStockStatus,
  formatCartQty,
  formatCatalogVariantSubtitle,
  formatDisplayPrice,
  hasCatalogPrice,
} from "@/lib/public-storefront";
import { cn } from "@/lib/utils";

const CARD_SHELL =
  "group relative flex h-full flex-col overflow-visible rounded-[3px] border border-[var(--storefront-card-border,#e2e5e2)] bg-[var(--storefront-paper-elevated,#fff)] shadow-[0_1px_2px_rgba(20,24,22,0.04)] transition-[border-color,box-shadow] duration-200 hover:border-[var(--storefront-card-border-hover,#c8cdc8)] hover:shadow-[0_2px_10px_-4px_rgba(20,24,22,0.1)]";

const IMAGE_WELL =
  "relative block aspect-square w-full overflow-hidden bg-[linear-gradient(180deg,#fafbfa_0%,#f3f5f3_100%)]";

/**
 * The well on the back of a card: the shop's colour, so the disc and the plate can sit on it. Its top corners follow
 * the card's, so the colour does not poke past the border.
 */
const IMAGE_WELL_BACK = "relative block aspect-square w-full overflow-hidden rounded-t-[2px] bg-primary";

/** The back of a card: the shop's colour over the top half only, ending in a wave; the words stay on paper below. */
const CARD_BACK =
  "border-primary/40 shadow-[0_6px_18px_-10px_rgba(20,24,22,0.28)] hover:border-primary/60";

/**
 * Where the shop's colour meets the paper on the back of a card. Two curves, out of phase: a pale echo of the
 * colour rides just above the paper's edge, so the join reads as a swell of water rather than a cut line.
 */
function CardBackWave() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 200 40"
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-x-0 bottom-[-1px] z-[5] h-[22%] w-full"
    >
      <path
        d="M0 18 C 28 4, 58 2, 88 14 S 152 34, 200 10 L200 40 L0 40 Z"
        className="fill-primary-foreground/25"
      />
      <path
        d="M0 26 C 34 12, 66 14, 100 26 S 166 40, 200 22 L200 40 L0 40 Z"
        style={{ fill: "var(--storefront-paper-elevated, #fff)" }}
      />
    </svg>
  );
}

function isOutOfStockItem(item: PublicCatalogItemCard): boolean {
  return catalogStockStatus(item.qtyOnHand) === "out_of_stock";
}

/**
 * A product with no photo yet. On the front it is a blank shelf-edge label in
 * a wash of the shop's colour, carrying the product's initial large — a place
 * held for the photo, not a broken one.
 */
function ProductImagePlaceholder({ name, back }: { name: string; back: boolean }) {
  const initial = name.trim().slice(0, 1).toUpperCase() || "?";
  if (back) {
    return (
      <div className="relative flex h-full items-center justify-center pb-[18%]">
        <span
          className="text-3xl font-extrabold tracking-tight text-primary-foreground"
          aria-hidden
        >
          {initial}
        </span>
      </div>
    );
  }
  return (
    <div
      className="relative flex h-full items-center justify-center bg-primary/[0.06]"
      aria-hidden
    >
      <span className="text-[2.75rem] font-extrabold leading-none tracking-tight text-primary/30 sm:text-[3.25rem]">
        {initial}
      </span>
    </div>
  );
}

/** At or below this many left, the card says so. */
const LOW_STOCK_AT = 5;

/** Half a turn, in milliseconds: edge-on, then flat again. The whole flip is twice this. */
const FLIP_HALF = 130;

/** How many of these items (a product and its options) the cart holds, together. */
function useQtyInCart(itemIds: string[]): number {
  const cartCtx = useShopCartOptional();
  let total = 0;
  for (const id of itemIds) {
    const cartLine = findCartLine(cartCtx?.cart ?? null, id);
    total += cartLine ? cartLineQuantity(cartLine.quantity) : 0;
  }
  return total;
}

/**
 * Which side of a product card is drawn, and the turn between the two.
 *
 * The card turns over when the product goes into the basket and face up again when the last one comes out. The
 * side trails the basket by half a turn: the card swings edge-on, changes sides while it is too thin to see, and
 * swings flat again, so it comes to rest untransformed and one tree of elements serves both sides.
 */
function useCardFlip(inCart: boolean) {
  const ref = useRef<HTMLElement>(null);
  const [back, setBack] = useState(inCart);
  const away = useRef<Animation | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (back === inCart) {
      // The second half of a turn: the new side swings in from edge-on.
      if (away.current && el && typeof el.animate === "function") {
        away.current.cancel();
        away.current = null;
        el.animate(
          [
            { transform: "perspective(900px) rotateY(-90deg) scale(1.05)" },
            { transform: "perspective(900px) rotateY(0deg) scale(1)" },
          ],
          { duration: FLIP_HALF, easing: "cubic-bezier(0.215, 0.61, 0.355, 1)" },
        );
      }
      return undefined;
    }
    const still =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!el || typeof el.animate !== "function" || still) {
      setBack(inCart);
      return undefined;
    }
    const turn = el.animate(
      [
        // The card lifts a little as it turns and sets down as it lands.
        { transform: "perspective(900px) rotateY(0deg) scale(1)" },
        { transform: "perspective(900px) rotateY(90deg) scale(1.05)" },
      ],
      { duration: FLIP_HALF, easing: "cubic-bezier(0.55, 0.055, 0.675, 0.19)", fill: "forwards" },
    );
    away.current = turn;
    turn.onfinish = () => setBack(inCart);
    return () => {
      // Called off part-way (taken out again before the card was edge-on): let it fall flat on the side it had.
      if (turn.playState !== "finished") {
        turn.cancel();
        if (away.current === turn) away.current = null;
      }
    };
  }, [back, inCart]);

  return { ref, back };
}

function InCartQtyBadge({ itemIds, back }: { itemIds: string[]; back: boolean }) {
  const qty = useQtyInCart(itemIds);
  if (qty <= 0) return null;
  const label = formatCartQty(qty);
  return (
    <span
      key={qty}
      className={cn(
        "absolute left-0 top-0 z-20 flex min-w-6 items-center justify-center px-1 text-[11px] font-bold tabular-nums leading-none shadow-sm animate-shop-qty-pop",
        back ? "bg-primary-foreground text-primary" : "bg-primary text-primary-foreground",
      )}
      aria-label={`${label} in cart`}
    >
      {qty > 99 ? "99+" : label}
    </span>
  );
}

function productTitle(
  name: string,
  variantSubtitle: string | null,
): string {
  return joinProductNameParts(name, variantSubtitle);
}

function ProductCardImage({
  item,
  ariaTitle,
  showCartBadge,
  back,
  optionIds,
  optionImageUrl,
}: {
  item: PublicCatalogItemCard;
  ariaTitle: string;
  showCartBadge: boolean;
  back: boolean;
  /** The product and its options: the badge counts them together. */
  optionIds: string[];
  /** The chosen option's own photo, when it has one. */
  optionImageUrl?: string | null;
}) {
  const productImageUrl = useStorefrontDisplayImage(item.id, item.imageUrl);
  const imageUrl = optionImageUrl || productImageUrl;
  return (
    <StorefrontProductImageShell
      href={shopItemPathFromCard(item)}
      className={back ? IMAGE_WELL_BACK : IMAGE_WELL}
      ariaLabel={ariaTitle}
      itemId={item.id}
      itemName={item.name}
    >
      {back ? (
        <>
          {/* One soft shape on the colour, and a plate under the product. The disc is drawn, not rounded, so a
              shop with sharp corners still gets a disc; the plate takes the shop's own corner setting. */}
          <svg
            aria-hidden
            viewBox="0 0 2 2"
            className="pointer-events-none absolute -right-[45%] -top-[30%] w-[120%] text-primary-foreground/15"
          >
            <circle cx="1" cy="1" r="1" fill="currentColor" />
          </svg>
          <span
            aria-hidden
            className="pointer-events-none absolute inset-x-[16%] top-[8%] aspect-square rounded-full bg-primary-foreground/15 ring-1 ring-primary-foreground/30"
          />
        </>
      ) : null}
      {imageUrl ? (
        <Image
          src={imageUrl}
          alt=""
          fill
          className={cn(
            "object-contain transition-transform duration-300 ease-out group-hover:scale-[1.04]",
            back ? "px-[24%] pb-[32%] pt-[16%]" : "p-3 sm:p-3.5",
          )}
          sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 20vw"
          unoptimized
        />
      ) : (
        <ProductImagePlaceholder name={item.name} back={back} />
      )}

      {/* The shelf the product stands on: a soft shadow where it meets the edge. */}
      {!back ? (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-x-0 bottom-0 h-3 bg-gradient-to-t from-[rgba(20,24,22,0.07)] to-transparent"
        />
      ) : null}

      {back ? <CardBackWave /> : null}
      {showCartBadge ? <InCartQtyBadge itemIds={optionIds} back={back} /> : null}
    </StorefrontProductImageShell>
  );
}

function ProductGridCard({
  item,
  currency,
  slug,
}: {
  item: PublicCatalogItemCard;
  currency: string;
  slug?: string;
}) {
  const options = useMemo(() => cardOptions(item), [item]);
  const optionIds = useMemo(() => options.map((o) => o.id), [options]);
  const picking = options.length > 1;
  const cartCtx = useShopCartOptional();
  // Open on what the shopper already chose (an option in the cart), else the first one that can be bought.
  const [chosenId, setChosenId] = useState<string | null>(null);
  const firstInCart = options.find((o) => {
    const line = findCartLine(cartCtx?.cart ?? null, o.id);
    return line ? cartLineQuantity(line.quantity) > 0 : false;
  });
  const sel: PublicCatalogVariant =
    options.find((o) => o.id === chosenId) ??
    firstInCart ??
    options.find((o) => optionUnavailable(o) == null) ??
    options[0];
  const blocked = optionUnavailable(sel);

  // With a picker the chosen option shows in the picker, so the title stays the product's own name.
  const variantSubtitle = picking ? null : formatCatalogVariantSubtitle(item.variantName);
  const title = productTitle(item.name, variantSubtitle);
  const selLabel = picking ? formatCatalogVariantSubtitle(sel.variantName) : null;
  const ariaTitle = selLabel ? productTitle(item.name, selLabel) : title;
  const hasPrice = hasCatalogPrice(sel.price);
  const hasRegularPrice = hasCatalogPrice(sel.regularPrice);
  const hasDiscount =
    Boolean(sel.discountName) &&
    hasPrice &&
    hasRegularPrice &&
    sel.regularPrice != null &&
    sel.price != null &&
    sel.regularPrice !== sel.price;

  const priceLabel = hasPrice ? formatDisplayPrice(currency, sel.price) : null;
  const regularPriceLabel = hasRegularPrice
    ? formatDisplayPrice(currency, sel.regularPrice ?? null)
    : null;
  const savedLabel =
    hasCatalogPrice(sel.savedAmount) && sel.savedAmount != null && sel.savedAmount > 0
      ? formatDisplayPrice(currency, sel.savedAmount)
      : null;

  const inCart = useQtyInCart(optionIds) > 0;
  // The card answers the tap, not the shop: it starts to turn the moment Add is pressed and turns back only if the
  // shop will not take the product. Waiting for the answer first made every add feel a beat late.
  const [asking, setAsking] = useState(false);
  const [details, setDetails] = useState(false);
  useEffect(() => {
    if (inCart) setAsking(false);
  }, [inCart]);
  useEffect(() => {
    if (!asking) return undefined;
    // If no answer ever comes, the card does not stay turned on a promise.
    const t = window.setTimeout(() => setAsking(false), 6000);
    return () => window.clearTimeout(t);
  }, [asking]);
  const availability =
    sel.qtyOnHand == null
      ? "Ask in shop"
      : sel.qtyOnHand <= 0
        ? "Out of stock"
        : `${formatCartQty(sel.qtyOnHand)} in stock`;
  const detailLines = [
    sel.sku ? `Code ${sel.sku}` : null,
    sel.unitType ? `${availability} · ${sel.unitType}` : availability,
  ].filter((line): line is string => Boolean(line));
  const unit = sel.unitType?.trim() || null;
  const lowStock =
    sel.qtyOnHand != null && sel.qtyOnHand > 0 && sel.qtyOnHand <= LOW_STOCK_AT
      ? `Only ${formatCartQty(sel.qtyOnHand)} left`
      : null;
  const { ref, back } = useCardFlip(Boolean(slug && hasPrice) && (inCart || asking || details));

  // "/ kg" after the price on the front. The back already lists the unit.
  const unitSuffix =
    unit && !back ? (
      <span className="ml-1 text-[11px] font-medium tracking-normal text-[var(--storefront-ink-muted,#5c6560)]">
        / {unit}
      </span>
    ) : null;

  return (
    <article ref={ref} className={cn(CARD_SHELL, back && CARD_BACK)}>
      {!back || !inCart ? (
        <button
          type="button"
          onClick={() => setDetails((shown) => !shown)}
          aria-label={back ? `Hide details for ${title}` : `More details for ${title}`}
          aria-expanded={back}
          className={cn(
            "absolute right-1.5 top-1.5 z-20 inline-flex size-6 items-center justify-center rounded-full border transition-colors",
            back
              ? "border-primary-foreground/30 bg-primary-foreground/15 text-primary-foreground hover:bg-primary-foreground/25"
              : "border-[var(--storefront-card-border,#e2e5e2)] bg-[var(--storefront-paper-elevated,#fff)] text-[var(--storefront-ink-muted,#5c6560)] hover:text-[var(--storefront-ink,#141816)]",
          )}
        >
          {back ? <X className="size-3.5" aria-hidden /> : <Info className="size-3.5" aria-hidden />}
        </button>
      ) : null}
      <ProductCardImage
        item={item}
        ariaTitle={ariaTitle}
        showCartBadge={Boolean(slug && hasPrice)}
        back={back}
        optionIds={optionIds}
        optionImageUrl={sel.id !== item.id ? sel.imageUrl : null}
      />

      <div className="flex min-h-0 flex-1 flex-col gap-2 px-2.5 pb-2.5 pt-2 sm:px-3 sm:pb-3">
        <Link
          href={shopItemPathFromCard(item)}
          className={cn(
            "line-clamp-2 min-h-[2.75em] text-[13px] font-medium leading-snug tracking-tight transition-colors",
            "text-[var(--storefront-ink,#141816)] hover:text-primary",
          )}
          title={title}
        >
          {title}
        </Link>
        {back && detailLines.length > 0 ? (
          <div className="-mt-1 flex flex-col gap-0.5">
            {detailLines.map((line) => (
              <p
                key={line}
                className="truncate text-[10.5px] font-medium leading-snug text-[var(--storefront-ink-muted,#5c6560)]"
              >
                {line}
              </p>
            ))}
          </div>
        ) : null}

        <div className="mt-auto flex min-w-0 flex-col gap-2">
          {picking ? (
            <ShopCardVariantPicker
              item={item}
              options={options}
              selectedId={sel.id}
              onSelect={setChosenId}
              currency={currency}
            />
          ) : null}
          {priceLabel ? (
            <>
              {hasDiscount && regularPriceLabel ? (
                <p className={cn(
                    "min-w-0 break-words text-[13px] font-bold leading-snug tabular-nums tracking-tight sm:text-[14px]",
                    back
                      ? "w-fit max-w-full rounded-full bg-primary/10 px-2 py-0.5 text-primary"
                      : "w-full text-[15px] text-[var(--storefront-ink,#141816)] sm:text-[16px]",
                  )}>
                  <span
                    className={cn(
                      "mr-2 text-[12px] font-medium line-through",
                      "text-[var(--storefront-ink-muted,#5c6560)]",
                    )}
                  >
                    {regularPriceLabel}
                  </span>
                  {priceLabel}
                  {unitSuffix}
                </p>
              ) : (
                <p className={cn(
                    "min-w-0 break-words text-[13px] font-bold leading-snug tabular-nums tracking-tight sm:text-[14px]",
                    back
                      ? "w-fit max-w-full rounded-full bg-primary/10 px-2 py-0.5 text-primary"
                      : "w-full text-[15px] text-[var(--storefront-ink,#141816)] sm:text-[16px]",
                  )}>
                  {priceLabel}
                  {unitSuffix}
                </p>
              )}
              {lowStock && !back ? (
                <p className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--storefront-ink,#141816)]">
                  <span aria-hidden className="size-1.5 rounded-full bg-amber-500" />
                  {lowStock}
                </p>
              ) : null}
              {hasDiscount && savedLabel ? (
                <p
                  className={cn(
                    "w-fit text-[11px] font-semibold",
                    back
                      ? "text-primary"
                      : "rounded-[3px] bg-primary/10 px-1.5 py-0.5 text-[var(--storefront-ink,#141816)]",
                  )}
                >
                  Save {savedLabel}
                </p>
              ) : null}
            </>
          ) : (
            <p className="invisible w-full text-[14px] font-bold" aria-hidden>
              —
            </p>
          )}

          {slug && hasPrice ? (
            <div className="flex justify-end">
              <ShopQuickAddButton
                // One stepper per option, so switching options never carries a half-sent tap across.
                key={sel.id}
                slug={slug}
                itemId={sel.id}
                ariaLabel={`Add ${ariaTitle} to basket`}
                variant="card"
                onAddStart={() => setAsking(true)}
                onAddFail={() => setAsking(false)}
                maxQty={sel.qtyOnHand}
                inStoreOnly={blocked === "in_store"}
                unitLabel={sel.weighed ? unit : null}
                imageUrl={sel.imageUrl || item.imageUrl}
                unitPrice={sel.price}
                currency={currency}
              />
            </div>
          ) : !hasPrice ? (
            <div className="flex justify-end">
              <Link
                href={shopItemPathFromCard(item)}
                className="inline-flex h-7 shrink-0 items-center justify-center border border-[var(--storefront-card-border,#e2e5e2)] px-2.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--storefront-ink-muted,#5c6560)] transition-colors hover:border-[var(--storefront-card-border-hover,#c8cdc8)] hover:text-[var(--storefront-ink,#141816)]"
              >
                Options
              </Link>
            </div>
          ) : (
            <div className="h-7" aria-hidden />
          )}
        </div>
      </div>
    </article>
  );
}

export default function ShopProductGrid({
  items,
  currency,
  filtered,
  clearHref,
  slug,
  newFromIndex,
}: {
  items: PublicCatalogItemCard[];
  currency: string;
  filtered?: boolean;
  clearHref?: string;
  slug?: string;
  /** @deprecated Grid add buttons use theme primary for consistency. */
  accentHex?: string | null;
  newFromIndex?: number;
}) {
  const visibleItems = useMemo(
    () => withoutVariantsShownOnParent(items.filter((item) => !isOutOfStockItem(item))),
    [items],
  );

  if (visibleItems.length === 0) {
    return (
      <div className="flex flex-col items-center gap-4 py-20 text-center">
        <div className="flex size-14 items-center justify-center border border-[var(--storefront-card-border,#e2e5e2)] bg-[var(--storefront-paper-elevated,#fff)] text-[var(--storefront-ink-quiet,#8a928c)]">
          <PackageSearch className="size-6" aria-hidden />
        </div>
        <div>
          <p className="text-base font-semibold text-[var(--storefront-ink,#141816)]">
            No products found
          </p>
          <p className="mt-1 text-sm text-[var(--storefront-ink-muted,#5c6560)]">
            {filtered
              ? "Try adjusting your search or browse all products."
              : "Check back soon for new arrivals."}
          </p>
        </div>
        {filtered && clearHref ? (
          <Button asChild variant="outline" size="sm" className="mt-2 rounded-[3px]">
            <Link href={clearHref}>View all products</Link>
          </Button>
        ) : null}
        {!filtered ? (
          <StorefrontEmptyCatalogDrawer
            trigger={
              <button
                type="button"
                className="group inline-flex items-center gap-1.5 rounded-[3px] border border-[var(--storefront-card-border,#e2e5e2)] bg-[var(--storefront-paper-elevated,#fff)] px-3 py-2 text-xs font-semibold text-[var(--storefront-ink-muted,#5c6560)] transition hover:border-[var(--storefront-card-border-hover,#c8cdc8)] hover:text-[var(--storefront-ink,#141816)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                title="Run this shop? Learn how to stock it — summary + full guide"
              >
                <Store className="size-3.5" aria-hidden />
                Run this shop? Learn how to stock it
                <ArrowRight className="size-3.5 transition group-hover:translate-x-0.5" aria-hidden />
              </button>
            }
          />
        ) : null}
      </div>
    );
  }

  const animateFrom = newFromIndex ?? 0;

  return (
    <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-2.5 lg:grid-cols-4 lg:gap-3 xl:grid-cols-5">
      {visibleItems.map((item, index) => {
        const isNew = index >= animateFrom;
        return (
          <li
            key={item.id}
            className={cn(isNew && "animate-fade-in-up")}
            style={
              isNew
                ? {
                    animationDelay: `${Math.min((index - animateFrom) * 35, 520)}ms`,
                  }
                : undefined
            }
          >
            <ProductGridCard item={item} currency={currency} slug={slug} />
          </li>
        );
      })}
    </ul>
  );
}
