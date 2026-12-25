"use client";

import { BookOpenText, Check, LayoutGrid } from "lucide-react";
import { useEffect, useState } from "react";

import type { GlobalProductRecord } from "@/lib/api";
import { hapticTap } from "@/lib/haptics";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";

import styles from "./onboarding-catalog-products.module.css";

export type CatalogProductsView = "shelf" | "ledger";

/** Draw a window at a time: a 5,400-line starter pack should not mount 5,400 buttons at once. */
const INITIAL_PRODUCT_WINDOW = 120;
const PRODUCT_WINDOW_STEP = 200;

function imageSrc(url?: string | null): string | null {
  const trimmed = url?.trim();
  if (!trimmed || trimmed.startsWith("/api/media/")) {
    return null;
  }
  return trimmed;
}

function priceLabel(product: GlobalProductRecord, currency: string): string {
  return product.recommendedSellingPrice != null
    ? formatMoney(product.recommendedSellingPrice, currency)
    : "—";
}

function productButtonLabel(
  product: GlobalProductRecord,
  price: string,
): string {
  return [
    product.name,
    product.categoryName,
    product.recommendedSellingPrice != null ? price : null,
    product.barcode ? `barcode ${product.barcode}` : null,
    product.alreadyImported ? "already in shop" : null,
  ]
    .filter(Boolean)
    .join(", ");
}

function chooseProduct(
  product: GlobalProductRecord,
  onToggle: (product: GlobalProductRecord) => void,
) {
  if (product.alreadyImported) return;
  hapticTap(8);
  onToggle(product);
}

/** A small, authored stock illustration for products the starter pack has no photo for. */
function ProductPlaceholder({ isPharmacy }: { isPharmacy: boolean }) {
  return (
    <span className={styles.placeholder} aria-hidden>
      <svg
        className={styles.placeholderArt}
        viewBox="0 0 88 88"
        fill="none"
        focusable="false"
      >
        {isPharmacy ? (
          <>
            <ellipse
              cx="44"
              cy="78"
              rx="23"
              ry="3.5"
              fill="#1D4B3B"
              opacity="0.1"
            />
            <rect x="34" y="9" width="20" height="10" rx="2" fill="#1D4B3B" />
            <path
              d="M31 25h26l8 11v29c0 5.5-4.5 10-10 10H33c-5.5 0-10-4.5-10-10V36l8-11Z"
              fill="#FCFAF5"
              stroke="#1D4B3B"
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
            <path
              d="M31 25c7 4.2 19 4.2 26 0"
              stroke="#1D4B3B"
              strokeWidth="2"
              strokeLinecap="round"
            />
            <rect
              x="30"
              y="46"
              width="28"
              height="21"
              rx="1.5"
              fill="#E3EBE5"
              stroke="#1D4B3B"
              strokeWidth="1.4"
            />
            <path
              d="M44 51.5v10M39 56.5h10"
              stroke="#1D4B3B"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <path
              d="M32 73h24"
              stroke="#1D4B3B"
              strokeWidth="1.3"
              strokeLinecap="round"
              opacity="0.4"
            />
          </>
        ) : (
          <>
            <ellipse
              cx="44"
              cy="78"
              rx="25"
              ry="3.5"
              fill="#1D4B3B"
              opacity="0.1"
            />
            <path
              d="M20 37h48v29c0 4.5-3.5 8-8 8H28c-4.5 0-8-3.5-8-8V37Z"
              fill="#FCFAF5"
              stroke="#1D4B3B"
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
            <path
              d="m20 37 15-13h38l-5 13H20ZM35 24v13"
              fill="#E3EBE5"
              stroke="#1D4B3B"
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
            <path
              d="M45 50h13v16H45z"
              fill="#E3EBE5"
              stroke="#1D4B3B"
              strokeWidth="1.3"
            />
            <path
              d="M48.5 56h6M48.5 60h4"
              stroke="#1D4B3B"
              strokeWidth="1.4"
              strokeLinecap="round"
            />
          </>
        )}
      </svg>
    </span>
  );
}

/** The two ways to read the same starter shelf: product cards, or a stock ledger. */
export function CatalogViewSwitch({
  value,
  onChange,
}: {
  value: CatalogProductsView;
  onChange: (value: CatalogProductsView) => void;
}) {
  const buttonClass = (active: boolean) =>
    cn(
      "flex flex-1 items-center justify-center gap-1.5 rounded-[11px] px-3.5 text-[12px] font-semibold leading-none touch-manipulation",
      "transition-[background-color,color] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)]",
      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4B3B] focus-visible:ring-inset",
      active
        ? "bg-[#1D4B3B] text-[#F4F1EA] hover:bg-[#163B2E]"
        : "text-[#556159] hover:bg-[#EFEBE2] hover:text-[#121A16]",
    );

  return (
    <div
      role="group"
      aria-label="Product view"
      className="inline-flex h-12 w-full shrink-0 items-stretch gap-0.5 rounded-[14px] border border-[rgba(18,26,22,0.14)] bg-[#FCFAF5] p-0.5 sm:h-11 sm:w-auto"
    >
      <button
        type="button"
        aria-pressed={value === "shelf"}
        onClick={() => onChange("shelf")}
        className={buttonClass(value === "shelf")}
      >
        <LayoutGrid className="size-4" strokeWidth={1.8} aria-hidden />
        Shelf
      </button>
      <button
        type="button"
        aria-pressed={value === "ledger"}
        onClick={() => onChange("ledger")}
        className={buttonClass(value === "ledger")}
      >
        <BookOpenText className="size-4" strokeWidth={1.8} aria-hidden />
        Ledger
      </button>
    </div>
  );
}

function ProductCard({
  product,
  selected,
  currency,
  isPharmacy,
  onToggle,
}: {
  product: GlobalProductRecord;
  selected: boolean;
  currency: string;
  isPharmacy: boolean;
  onToggle: (product: GlobalProductRecord) => void;
}) {
  const src = imageSrc(product.imageUrl);
  const price = priceLabel(product, currency);
  const buttonLabel = productButtonLabel(product, price);

  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={buttonLabel}
      data-product-id={product.id}
      disabled={product.alreadyImported}
      title={product.name}
      onClick={() => chooseProduct(product, onToggle)}
      className={cn(styles.card, selected && styles.cardSelected)}
    >
      <span className={styles.thumb}>
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt="" className={styles.image} loading="lazy" />
        ) : (
          <ProductPlaceholder isPharmacy={isPharmacy} />
        )}
        <span className={styles.tick} aria-hidden>
          {selected ? (
            <Check className="size-3" strokeWidth={3} />
          ) : null}
        </span>
      </span>

      <span className={styles.cardBody}>
        <span className={styles.category}>
          {product.categoryName ?? ""}
        </span>
        <span className={styles.name}>{product.name}</span>
        <span className={styles.cardFooter}>
          <span className={styles.price}>{price}</span>
          {product.alreadyImported ? (
            <span className={styles.inShop}>In shop</span>
          ) : null}
        </span>
        {product.barcode ? (
          <span className={styles.barcode}>{product.barcode}</span>
        ) : null}
      </span>
    </button>
  );
}

function ProductLedgerRow({
  product,
  selected,
  currency,
  onToggle,
}: {
  product: GlobalProductRecord;
  selected: boolean;
  currency: string;
  onToggle: (product: GlobalProductRecord) => void;
}) {
  const price = priceLabel(product, currency);
  const buttonLabel = productButtonLabel(product, price);

  return (
    <li className={styles.ledgerItem}>
      <button
        type="button"
        aria-pressed={selected}
        aria-label={buttonLabel}
        data-product-id={product.id}
        disabled={product.alreadyImported}
        title={product.name}
        onClick={() => chooseProduct(product, onToggle)}
        className={cn(
          styles.ledgerColumns,
          styles.ledgerRow,
          selected && styles.ledgerRowSelected,
        )}
      >
        <span
          className={cn(styles.check, selected && styles.checkOn)}
          aria-hidden
        >
          {selected ? <Check className="size-3" strokeWidth={3} /> : null}
        </span>

        <span className={styles.ledgerProduct}>
          <span className={styles.ledgerName}>{product.name}</span>
          <span className={styles.ledgerMeta}>
            {product.categoryName ?? ""}
            {product.barcode ? (
              <span className={styles.mobileBarcode}>
                {product.categoryName ? " · " : ""}
                {product.barcode}
              </span>
            ) : null}
            {product.alreadyImported ? (
              <span className={styles.inShop}>
                {product.categoryName || product.barcode ? " · " : ""}
                In shop
              </span>
            ) : null}
          </span>
        </span>

        <span className={styles.priceCell}>{price}</span>
        <span className={styles.codeCell}>{product.barcode ?? "—"}</span>
      </button>
    </li>
  );
}

/**
 * The loaded starter shelf. Both views read the same selected map, so switching between
 * the product cards and the ledger never loses a tick. Every row/card is one toggle button.
 */
export function OnboardingCatalogProducts({
  view,
  products,
  selected,
  currency,
  isPharmacy,
  onToggle,
}: {
  view: CatalogProductsView;
  products: GlobalProductRecord[];
  selected: ReadonlyMap<string, GlobalProductRecord>;
  currency: string;
  isPharmacy: boolean;
  onToggle: (product: GlobalProductRecord) => void;
}) {
  const [windowSize, setWindowSize] = useState(INITIAL_PRODUCT_WINDOW);

  useEffect(() => {
    setWindowSize(INITIAL_PRODUCT_WINDOW);
  }, [products]);

  const visibleProducts = products.slice(0, windowSize);
  const remaining = products.length - visibleProducts.length;
  const showMore =
    remaining > 0 ? (
      <div className={styles.more}>
        <span className={styles.moreMeta} role="status">
          {visibleProducts.length.toLocaleString("en-KE")} of{" "}
          {products.length.toLocaleString("en-KE")} shown
        </span>
        <button
          type="button"
          className={styles.moreButton}
          onClick={() =>
            setWindowSize((size) =>
              Math.min(products.length, size + PRODUCT_WINDOW_STEP),
            )
          }
        >
          Show {Math.min(PRODUCT_WINDOW_STEP, remaining).toLocaleString("en-KE")}{" "}
          more
        </button>
      </div>
    ) : null;

  if (view === "ledger") {
    return (
      <>
        <div className={styles.ledger}>
          <div
            className={cn(styles.ledgerColumns, styles.ledgerHead)}
            aria-hidden
            data-ledger-head
          >
            <span>Tick</span>
            <span>Product</span>
            <span className={styles.priceCell}>Price</span>
            <span className={styles.codeCell}>Barcode</span>
          </div>
          <ul className={styles.ledgerList} aria-label="Starter catalogue ledger">
            {visibleProducts.map((product) => (
              <ProductLedgerRow
                key={product.id}
                product={product}
                selected={selected.has(product.id)}
                currency={currency}
                onToggle={onToggle}
              />
            ))}
          </ul>
        </div>
        {showMore}
      </>
    );
  }

  return (
    <>
      <div
        className={styles.grid}
        role="group"
        aria-label="Starter catalogue products"
      >
        {visibleProducts.map((product) => (
          <ProductCard
            key={product.id}
            product={product}
            selected={selected.has(product.id)}
            currency={currency}
            isPharmacy={isPharmacy}
            onToggle={onToggle}
          />
        ))}
      </div>
      {showMore}
    </>
  );
}
