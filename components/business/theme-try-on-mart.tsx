import type { ThemePhoneSkin } from "@/lib/storefront-templates";
import { tryOnMoneyLabel, type ThemeTryOnProduct } from "@/lib/theme-try-on";
import { cn } from "@/lib/utils";

/**
 * Mart aisles in miniature. Drawn to follow the real Mart page section by
 * section — search, the brand bar, the hero, the aisle tiles, shelf cards,
 * the cart pill, the till slip — so the picker shows what the shop will
 * actually look like, not a generic "hero and three tiles".
 *
 * Decorative (`aria-hidden` by the phone frame). Sizes are `em`, like the
 * rest of the try-on miniature.
 */

const HAIR = "color-mix(in srgb, #101418 13%, transparent)";

function wash(brand: string, pct: number): string {
  return `color-mix(in srgb, ${brand} ${pct}%, white)`;
}

/** A shelf card's picture: the photo, or the product's initial on a wash of the shop colour. */
function Shelf({
  product,
  brand,
  className,
}: {
  product?: ThemeTryOnProduct;
  brand: string;
  className?: string;
}) {
  return (
    <div
      className={cn("relative overflow-hidden", className)}
      style={{ backgroundColor: wash(brand, 7) }}
    >
      {product?.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- merchant catalogue thumb in a decorative miniature
        <img
          src={product.imageUrl}
          alt=""
          className="absolute inset-0 h-full w-full bg-white object-contain p-[0.25em]"
        />
      ) : (
        <span
          className="absolute inset-0 flex items-center justify-center text-[1.5em] font-extrabold leading-none"
          style={{ color: `color-mix(in srgb, ${brand} 32%, transparent)` }}
        >
          {(product?.name || "A").trim().charAt(0).toUpperCase()}
        </span>
      )}
      {/* The shelf edge the product stands on. */}
      <span
        className="absolute inset-x-0 bottom-0 h-[0.3em]"
        style={{
          background:
            "linear-gradient(to top, rgba(20,24,22,0.09), transparent)",
        }}
      />
    </div>
  );
}

function BasketGlyph({ color }: { color: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className="size-[0.95em]" style={{ color }}>
      <path
        d="M4 10h16l-1.6 8.2a1 1 0 0 1-1 .8H6.6a1 1 0 0 1-1-.8L4 10Zm4 0 3-5m5 5-3-5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ShelfCard({
  product,
  brand,
  fallbackName,
}: {
  product?: ThemeTryOnProduct;
  brand: string;
  fallbackName: string;
}) {
  return (
    <div
      className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-[0.2em] bg-white"
      style={{ border: `0.07em solid ${HAIR}` }}
    >
      <Shelf
        product={product}
        brand={brand}
        className="min-h-[2.6em] w-full flex-1"
      />
      <div className="flex flex-col gap-[0.22em] px-[0.4em] pb-[0.4em] pt-[0.32em]">
        <span className="truncate text-[0.5em] font-medium leading-tight">
          {product?.name || fallbackName}
        </span>
        <div className="flex items-end justify-between gap-[0.2em]">
          <span className="truncate text-[0.56em] font-bold leading-none">
            {product?.price || "KSh —"}
          </span>
          <span
            className="shrink-0 rounded-[0.15em] px-[0.4em] py-[0.24em] text-[0.4em] font-bold leading-none tracking-wide"
            style={{ border: `0.1em solid ${HAIR}` }}
          >
            + ADD
          </span>
        </div>
      </div>
    </div>
  );
}

export function MartMiniHome({
  skin,
  storeName,
  brand,
  products,
  heroUrl,
}: {
  skin: ThemePhoneSkin;
  storeName: string;
  brand: string;
  products: readonly ThemeTryOnProduct[];
  heroUrl?: string | null;
}) {
  const aisles = ["Fresh", "Pantry", "Drinks", "Home"];
  const priced = products
    .slice(0, 2)
    .filter((p) => p.priceValue != null);
  const total =
    priced.length > 0
      ? priced.reduce((sum, p) => sum + (p.priceValue ?? 0), 0)
      : null;

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      {/* Search */}
      <div
        className="mx-[0.7em] mt-[0.35em] flex h-[1.5em] items-stretch overflow-hidden rounded-[0.2em] bg-white"
        style={{ border: `0.07em solid ${HAIR}` }}
      >
        <span
          className="flex flex-1 items-center px-[0.55em] text-[0.48em]"
          style={{ color: skin.muted }}
        >
          Search products…
        </span>
        <span className="w-[1.6em]" style={{ backgroundColor: brand }} />
      </div>

      {/* Brand bar: aisles on the left, deals on the right */}
      <div
        className="mt-[0.4em] flex items-center justify-between px-[1.45em] py-[0.55em] text-[0.48em] font-semibold"
        style={{ backgroundColor: brand, color: skin.onAccent }}
      >
        <span>Aisles ▾</span>
        <span
          className="rounded-[0.3em] px-[0.6em] py-[0.25em]"
          style={{ backgroundColor: "rgba(255,255,255,0.18)" }}
        >
          Deals
        </span>
      </div>

      {/* Hero */}
      <div
        className="relative mx-[0.7em] mt-[0.5em] flex h-[6.6em] shrink-0 overflow-hidden rounded-[0.2em]"
        style={{ backgroundColor: brand, color: skin.onAccent }}
      >
        <div className="relative z-[1] flex min-w-0 flex-1 flex-col justify-center px-[0.7em] py-[0.5em]">
          <p className="line-clamp-2 text-[0.92em] font-bold leading-[1.1]">
            {storeName || "Your shop"}
          </p>
          <p className="mt-[0.2em] truncate text-[0.44em] opacity-80">
            Order online · Pay by M-Pesa
          </p>
          <span
            className="mt-[0.45em] inline-flex h-[1.9em] w-fit items-center rounded-[0.2em] px-[0.8em] text-[0.48em] font-bold leading-none"
            style={{ backgroundColor: wash(brand, 22), color: skin.ink }}
          >
            Shop now →
          </span>
        </div>
        {heroUrl ? (
          <div
            className="w-[42%] shrink-0"
            style={{
              backgroundImage: `linear-gradient(to right, ${brand}, transparent 45%), url(${heroUrl})`,
              backgroundSize: "cover",
              backgroundPosition: "center",
            }}
          />
        ) : null}
      </div>

      {/* Aisle tiles: a wash of the shop colour, the icon in that colour */}
      <div className="mt-[0.5em] flex gap-[0.3em] overflow-hidden pl-[0.7em]">
        {aisles.map((label, i) => (
          <div
            key={label}
            className="flex h-[3em] w-[3.4em] shrink-0 flex-col justify-between rounded-[0.2em] p-[0.35em]"
            style={{
              backgroundColor: wash(brand, i % 2 === 0 ? 12 : 7),
              border: `0.07em solid ${HAIR}`,
            }}
          >
            <BasketGlyph color={brand} />
            <span className="truncate text-[0.42em] font-semibold leading-none">
              {label}
            </span>
          </div>
        ))}
      </div>

      {/* Shelf cards: two rows, like the first screen of the real grid */}
      <div className="grid min-h-0 flex-1 grid-cols-2 grid-rows-2 gap-[0.35em] px-[0.7em] pb-[0.7em] pt-[0.5em]">
        {[0, 1, 2, 3].map((i) => (
          <ShelfCard
            key={i}
            product={products[i]}
            brand={brand}
            fallbackName={i % 2 === 0 ? "Your product" : "Another product"}
          />
        ))}
      </div>

      {/* The cart pill that carries the running total on phones */}
      <span
        className="absolute bottom-[0.55em] right-[0.6em] flex items-center gap-[0.35em] rounded-full bg-white py-[0.25em] pl-[0.25em] pr-[0.6em]"
        style={{
          border: `0.07em solid ${HAIR}`,
          boxShadow: "0 0.5em 1em -0.5em rgba(20,24,22,0.45)",
        }}
      >
        <span
          className="flex size-[1.25em] items-center justify-center rounded-full"
          style={{ backgroundColor: brand }}
        >
          <BasketGlyph color={skin.onAccent} />
        </span>
        <span className="text-[0.5em] font-bold leading-none">
          {total != null ? tryOnMoneyLabel(total) : "Cart"}
        </span>
      </span>
    </div>
  );
}

export function MartMiniProduct({
  skin,
  brand,
  product,
}: {
  skin: ThemePhoneSkin;
  brand: string;
  product?: ThemeTryOnProduct;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col px-[0.8em] pb-[0.75em] pt-[0.4em]">
      <Shelf
        product={product}
        brand={brand}
        className="min-h-[7.5em] w-full flex-1 rounded-[0.2em]"
      />
      <p className="mt-[0.5em] line-clamp-2 text-[0.74em] font-semibold leading-tight">
        {product?.name || "A product of yours"}
      </p>
      <p className="mt-[0.3em] text-[0.9em] font-bold leading-none">
        {product?.price || "KSh —"}
      </p>
      <div className="mt-[0.55em] flex items-stretch gap-[0.35em]">
        <span
          className="flex h-[2.6em] items-center gap-[0.7em] rounded-[0.2em] px-[0.7em] text-[0.58em] font-bold"
          style={{ border: `0.09em solid ${HAIR}` }}
        >
          <span style={{ color: skin.muted }}>−</span>1
          <span style={{ color: skin.muted }}>+</span>
        </span>
        <span
          className="flex h-[2.6em] flex-1 items-center justify-center rounded-[0.2em] text-[0.58em] font-bold"
          style={{ backgroundColor: brand, color: skin.onAccent }}
        >
          Add to basket
        </span>
      </div>
    </div>
  );
}

/** The basket, shown the way Mart rings it up: as a till slip. */
export function MartMiniCart({
  skin,
  brand,
  products,
  currency,
}: {
  skin: ThemePhoneSkin;
  brand: string;
  products: readonly ThemeTryOnProduct[];
  currency?: string | null;
}) {
  const lines = products.slice(0, 3);
  const priced = lines.filter((p) => p.priceValue != null);
  const total =
    lines.length > 0 && priced.length === lines.length
      ? priced.reduce((sum, p) => sum + (p.priceValue ?? 0), 0)
      : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col px-[0.8em] pb-[0.75em] pt-[0.5em]">
      <div
        className="flex flex-col rounded-[0.2em] bg-white px-[0.6em] pb-[0.55em] pt-[0.5em]"
        style={{
          border: `0.07em solid ${HAIR}`,
          boxShadow: "0 0.6em 1.2em -0.8em rgba(20,24,22,0.5)",
        }}
      >
        {(lines.length > 0 ? lines : [undefined]).map((product, i) => (
          <div
            key={i}
            className="flex items-baseline gap-[0.4em] py-[0.28em] text-[0.5em]"
          >
            <span style={{ color: skin.muted }}>1 ×</span>
            <span className="min-w-0 flex-1 truncate font-semibold">
              {product?.name || "Your items land here"}
            </span>
            {product?.price ? <span>{product.price}</span> : null}
          </div>
        ))}
        <span
          className="my-[0.35em] block"
          style={{ borderTop: `0.07em dashed ${skin.muted}` }}
        />
        <div className="flex items-baseline justify-between">
          <span className="text-[0.46em]" style={{ color: skin.muted }}>
            {Math.max(1, lines.length)} {lines.length === 1 ? "item" : "items"} in basket
          </span>
          <span className="text-[0.82em] font-bold leading-none">
            {total != null ? tryOnMoneyLabel(total, currency ?? "KES") : "KSh —"}
          </span>
        </div>
      </div>
      <div
        className="mt-[0.5em] flex items-center justify-center rounded-[0.2em] py-[0.45em] text-[0.5em] font-semibold"
        style={{ backgroundColor: wash(brand, 12) }}
      >
        Pay by M-Pesa
      </div>
      <span
        className="mt-auto flex h-[2.7em] items-center justify-center rounded-[0.2em] text-[0.6em] font-bold"
        style={{ backgroundColor: brand, color: skin.onAccent }}
      >
        Checkout
      </span>
    </div>
  );
}
