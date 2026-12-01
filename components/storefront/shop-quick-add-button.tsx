"use client";

import { Check, Minus, Plus, ShoppingBag, Sparkles } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";

import { useOptimisticCartQty } from "@/hooks/use-optimistic-cart-qty";
import {
  cartLineQuantity,
  findCartLine,
  useShopCartOptional,
} from "@/hooks/use-shop-cart";
import { formatDisplayPrice } from "@/lib/public-storefront";
import { cartHaptic, flyToCart, prefersReducedMotion, shakeElement } from "@/lib/shop-cart-fx";
import { cn } from "@/lib/utils";

type Props = {
  slug: string;
  itemId: string;
  ariaLabel: string;
  accentHex?: string | null;
  size?: "sm" | "md";
  /** `card` = outlined +ADD / qty stepper for product grids; `stepper` = split qty + Add; `icon` = round + */
  variant?: "stepper" | "icon" | "card";
  maxQty?: number | null;
  /** `card` only: the card has turned to its coloured back, so the control is the writing colour and its marks the shop's. */
  inverted?: boolean;
  /** The first one of this product has been asked for, before the shop has answered. */
  onAddStart?: () => void;
  /** The shop would not take it. */
  onAddFail?: () => void;
  /** `card` only: sold in the shop, not online — the control says so instead of offering Add. */
  inStoreOnly?: boolean;
  /** `card` only: unit shown after the quantity for weighed items (e.g. kg). */
  unitLabel?: string | null;
  /** `card` only: the photo that flies to the basket. */
  imageUrl?: string | null;
  /** `card` only: price of one, for the "+ KES 120" that rises on each tap. */
  unitPrice?: number | null;
  currency?: string;
  className?: string;
};

/** Hold + this long and it starts adding by itself, quicker the longer it is held. */
const HOLD_DELAY_MS = 380;
const HOLD_FIRST_GAP_MS = 170;
const HOLD_FASTEST_GAP_MS = 70;

type Pop = { key: number; text: string; tone: "add" | "limit" };

/** "+ KES 120" rising off the stepper and fading. Placed by the parent; animates itself once. */
function RisingPop({ pop, onDone }: { pop: Pop; onDone: (key: number) => void }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    const still = prefersReducedMotion();
    if (!el || typeof el.animate !== "function") {
      const t = window.setTimeout(() => onDone(pop.key), 900);
      return () => window.clearTimeout(t);
    }
    const a = el.animate(
      still
        ? [{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }]
        : [
            { opacity: 0, transform: "translate(-50%, 4px) scale(0.9)" },
            { opacity: 1, transform: "translate(-50%, -6px) scale(1)", offset: 0.25 },
            { opacity: 1, transform: "translate(-50%, -16px) scale(1)", offset: 0.7 },
            { opacity: 0, transform: "translate(-50%, -24px) scale(0.98)" },
          ],
      { duration: pop.tone === "limit" ? 1400 : 760, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards" },
    );
    a.onfinish = () => onDone(pop.key);
    return () => a.cancel();
  }, [pop, onDone]);
  return (
    <span
      ref={ref}
      aria-hidden
      className={cn(
        "pointer-events-none absolute bottom-full left-1/2 z-30 mb-1 whitespace-nowrap rounded-full px-1.5 py-0.5 text-[10.5px] font-bold tabular-nums shadow-sm",
        pop.tone === "limit"
          ? "bg-[var(--storefront-ink,#141816)] text-[var(--storefront-paper-elevated,#fff)]"
          : "bg-primary text-primary-foreground",
      )}
      style={{ transform: "translate(-50%, 0)", opacity: 0 }}
    >
      {pop.text}
    </span>
  );
}

function capQty(qty: number, max: number | null | undefined): number {
  if (max == null || !Number.isFinite(max) || max <= 0) {
    return Math.max(1, qty);
  }
  return Math.min(Math.max(1, qty), Math.floor(max));
}

function accentStyle(hex: string | null | undefined): CSSProperties | undefined {
  if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex.trim())) return undefined;
  const c = hex.trim();
  return {
    background: `linear-gradient(135deg, ${c} 0%, color-mix(in srgb, ${c} 72%, #000) 100%)`,
  };
}

/**
 * Listing add-to-cart — creative pill stepper or compact icon for sidebars.
 */
export function ShopQuickAddButton({
  slug,
  itemId,
  ariaLabel,
  accentHex,
  size = "md",
  variant = "stepper",
  maxQty,
  inverted = false,
  onAddStart,
  onAddFail,
  inStoreOnly = false,
  unitLabel,
  imageUrl,
  unitPrice,
  currency = "KES",
  className,
}: Props) {
  const cartCtx = useShopCartOptional();
  // The card stepper counts every tap at once and sends the newest total; see useOptimisticCartQty.
  const optimistic = useOptimisticCartQty(itemId, { onFirstAdd: onAddStart, onFail: onAddFail });
  const stepperRef = useRef<HTMLDivElement>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  const [pops, setPops] = useState<Pop[]>([]);
  const popKey = useRef(0);
  const dropPop = useCallback((key: number) => {
    setPops((prev) => prev.filter((p) => p.key !== key));
  }, []);
  const pushPop = useCallback((text: string, tone: Pop["tone"]) => {
    popKey.current += 1;
    const key = popKey.current;
    // Only the newest few: a held button makes many.
    setPops((prev) => [...prev.slice(-2), { key, text, tone }]);
  }, []);
  const cardCap =
    maxQty != null && Number.isFinite(maxQty) && maxQty > 0 ? Math.floor(maxQty) : null;
  const addedText =
    unitPrice != null && Number.isFinite(unitPrice) && unitPrice > 0
      ? `+ ${formatDisplayPrice(currency, unitPrice)}`
      : "+1";

  /** One more, with the moments that go with it. False when stock stops it. */
  const plusOne = useCallback((): boolean => {
    const result = optimistic.step(1, cardCap);
    if (result === "limit") {
      shakeElement(stepperRef.current);
      cartHaptic("limit");
      pushPop(cardCap != null ? `All ${cardCap} in stock` : "No more in stock", "limit");
      return false;
    }
    cartHaptic("add");
    pushPop(addedText, "add");
    flyToCart(stepperRef.current, imageUrl);
    return true;
  }, [optimistic, cardCap, pushPop, addedText, imageUrl]);

  // Press and hold +: after a beat it keeps adding, a little faster each time, until let go or out of stock.
  const holdTimer = useRef<number | null>(null);
  const holdFired = useRef(false);
  const stopHold = useCallback(() => {
    if (holdTimer.current != null) window.clearTimeout(holdTimer.current);
    holdTimer.current = null;
  }, []);
  const startHold = useCallback(() => {
    stopHold();
    holdFired.current = false;
    let gap = HOLD_FIRST_GAP_MS;
    const tick = () => {
      holdFired.current = true;
      if (!plusOne()) {
        holdTimer.current = null;
        return;
      }
      gap = Math.max(HOLD_FASTEST_GAP_MS, Math.round(gap * 0.82));
      holdTimer.current = window.setTimeout(tick, gap);
    };
    holdTimer.current = window.setTimeout(tick, HOLD_DELAY_MS);
  }, [plusOne, stopHold]);
  useEffect(() => stopHold, [stopHold]);
  const [pickQty, setPickQty] = useState(1);
  const [busy, setBusy] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const [justAdded, setJustAdded] = useState(false);
  const [qtyBump, setQtyBump] = useState(0);

  const accent = accentHex?.trim() && /^#[0-9a-fA-F]{6}$/.test(accentHex.trim())
    ? accentHex.trim()
    : null;

  const cartLine = findCartLine(cartCtx?.cart ?? null, itemId);
  const inCartQty = cartLine ? cartLineQuantity(cartLine.quantity) : 0;
  const inCart = inCartQty > 0;

  useEffect(() => {
    if (!inCart) {
      setPickQty((q) => capQty(q, maxQty));
    }
  }, [inCart, maxQty]);

  useEffect(() => {
    if (!justAdded) return;
    const t = window.setTimeout(() => setJustAdded(false), 700);
    return () => window.clearTimeout(t);
  }, [justAdded]);

  const bumpQty = useCallback(() => {
    setQtyBump((k) => k + 1);
  }, []);

  const setCartQty = useCallback(
    async (nextQty: number) => {
      if (!cartCtx) return;
      setBusy(true);
      setHint(null);
      try {
        await cartCtx.setLineQty(itemId, nextQty);
        bumpQty();
      } catch {
        setHint(cartCtx.error ?? "Could not update cart.");
      } finally {
        setBusy(false);
      }
    },
    [cartCtx, itemId, bumpQty],
  );

  async function addPickQty() {
    const id = itemId.trim();
    const qty = capQty(pickQty, maxQty);
    if (!id || busy) return;

    if (!cartCtx) {
      setHint("Cart unavailable.");
      return;
    }

    setBusy(true);
    setHint(null);
    onAddStart?.();
    try {
      await cartCtx.setLineQty(id, qty);
      cartCtx.notifyAdded(id);
      setPickQty(1);
      setJustAdded(true);
      bumpQty();
    } catch {
      onAddFail?.();
      setHint(cartCtx.error ?? "Could not add to cart.");
    } finally {
      setBusy(false);
    }
  }

  async function addOne() {
    if (inCart && cartCtx) {
      await setCartQty(inCartQty + 1);
      return;
    }
    setPickQty(1);
    await addPickQty();
  }

  const compact = size === "sm";

  function stopLink(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
  }

  if (variant === "icon") {
    return (
      <div className={cn("relative flex flex-col items-end gap-1", className)}>
        <button
          type="button"
          aria-label={ariaLabel}
          disabled={busy}
          onClick={(e) => {
            stopLink(e);
            void addOne();
          }}
          className={cn(
            "group relative inline-flex items-center justify-center overflow-hidden rounded-full text-white shadow-md transition-all duration-300 hover:scale-105 hover:shadow-lg active:scale-95 disabled:opacity-60",
            compact ? "size-8" : "size-9",
            !accent && "bg-primary",
            justAdded && "animate-shop-cart-added",
          )}
          style={accentStyle(accent)}
        >
          <span
            className="absolute inset-0 bg-white/20 opacity-0 transition-opacity group-hover:opacity-100"
            aria-hidden
          />
          <Plus className="relative size-4" aria-hidden />
        </button>
        {hint ? (
          <span className="max-w-[10rem] text-right text-[10px] font-medium text-destructive">
            {hint}
          </span>
        ) : null}
      </div>
    );
  }

  const displayQty = inCart ? inCartQty : pickQty;
  const atMax =
    maxQty != null && Number.isFinite(maxQty) && displayQty >= Math.floor(maxQty);
  const atMin = !inCart && pickQty <= 1;

  async function onMinus() {
    if (inCart) {
      await setCartQty(inCartQty - 1);
      return;
    }
    setPickQty((q) => capQty(q - 1, maxQty));
    bumpQty();
  }

  async function onPlusPick() {
    if (inCart) {
      if (!atMax) await setCartQty(inCartQty + 1);
      return;
    }
    setPickQty((q) => capQty(q + 1, maxQty));
    bumpQty();
  }

  if (variant === "card") {
    const qty = optimistic.qty;
    const cardInCart = qty > 0;
    const cardAtMax = cardCap != null && qty >= cardCap;
    const cardStep = cn(
      "inline-flex size-8 shrink-0 items-center justify-center transition-colors duration-100 active:scale-90 disabled:pointer-events-none disabled:opacity-30 sm:size-7",
      inverted
        ? "text-primary hover:bg-primary/10"
        : "text-[var(--storefront-ink-muted,#5c6560)] hover:bg-black/[0.04] hover:text-[var(--storefront-ink,#141816)]",
    );

    if (inStoreOnly && !cardInCart) {
      return (
        <span
          className={cn(
            "inline-flex h-8 shrink-0 items-center border border-dashed border-[var(--storefront-card-border,#e2e5e2)] px-2 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--storefront-ink-quiet,#8a928c)] sm:h-7",
            className,
          )}
        >
          In shop only
        </span>
      );
    }

    return (
      <div
        className={cn("relative shrink-0", className)}
        role="group"
        aria-label={ariaLabel}
        onClick={stopLink}
      >
        {pops.map((pop) => (
          <RisingPop key={pop.key} pop={pop} onDone={dropPop} />
        ))}
        {cardInCart ? (
          <div
            ref={stepperRef}
            className={cn(
              "flex h-8 items-center border sm:h-7",
              inverted
                ? "border-primary-foreground bg-primary-foreground"
                : "border-primary/35 bg-primary/[0.06]",
            )}
          >
            <button
              type="button"
              className={cardStep}
              aria-label={qty <= 1 ? "Remove from cart" : "Decrease quantity"}
              onClick={(e) => {
                stopLink(e);
                optimistic.setQty(qty - 1);
              }}
            >
              <Minus className="size-3.5" strokeWidth={2.25} aria-hidden />
            </button>
            <span
              key={`card-cart-${qty}`}
              className={cn(
                "min-w-6 px-0.5 text-center text-[13px] font-bold tabular-nums leading-none animate-shop-qty-pop",
                inverted ? "text-primary" : "text-[var(--storefront-ink,#141816)]",
              )}
              aria-live="polite"
            >
              {qty}
              {unitLabel ? (
                <span className="ml-0.5 text-[10px] font-semibold text-[var(--storefront-ink-muted,#5c6560)]">
                  {unitLabel}
                </span>
              ) : null}
            </span>
            <button
              type="button"
              className={cn(cardStep, "touch-manipulation select-none", cardAtMax && "opacity-40")}
              aria-disabled={cardAtMax || undefined}
              aria-label={cardAtMax ? "No more in stock" : "Increase quantity, hold to add more"}
              title={cardAtMax && cardCap != null ? `All ${cardCap} in stock` : undefined}
              style={{ WebkitTouchCallout: "none" }}
              onContextMenu={(e) => e.preventDefault()}
              onPointerDown={(e) => {
                if (e.button !== 0 || cardAtMax) return;
                startHold();
              }}
              onPointerUp={stopHold}
              onPointerLeave={stopHold}
              onPointerCancel={stopHold}
              onClick={(e) => {
                stopLink(e);
                stopHold();
                // A hold already counted its own taps; the click that ends it is not one more.
                // Keyboard presses (detail 0) never come from a hold.
                if (holdFired.current && e.detail !== 0) {
                  holdFired.current = false;
                  return;
                }
                plusOne();
              }}
            >
              <Plus className="size-3.5" strokeWidth={2.25} aria-hidden />
            </button>
          </div>
        ) : (
          <button
            ref={addRef}
            type="button"
            aria-label={ariaLabel}
            onClick={(e) => {
              stopLink(e);
              optimistic.setQty(1);
              cartHaptic("add");
              pushPop(addedText, "add");
              flyToCart(addRef.current, imageUrl);
            }}
            className={cn(
              "inline-flex h-8 items-center gap-1 border border-primary/40 bg-[var(--storefront-paper-elevated,#fff)] px-2.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-primary transition-[color,background-color,transform] duration-100 sm:h-7",
              "hover:bg-primary hover:text-primary-foreground active:scale-[0.96]",
            )}
          >
            <Plus className="size-3" strokeWidth={2.5} aria-hidden />
            <span>Add</span>
          </button>
        )}

        {optimistic.error ? (
          <p
            role="alert"
            className="absolute right-0 top-full z-10 mt-1 max-w-[9rem] text-right text-[10px] font-medium leading-tight text-destructive"
          >
            {optimistic.error}
          </p>
        ) : null}
      </div>
    );
  }

  const stepBtn = cn(
    "inline-flex items-center justify-center transition-colors duration-150",
    "text-foreground/70 hover:bg-muted hover:text-foreground",
    "active:scale-[0.97] disabled:pointer-events-none disabled:opacity-35",
    compact ? "size-7 rounded-md" : "size-8 rounded-full hover:shadow-sm",
  );

  return (
    <div
      className={cn("relative w-full min-w-0", className)}
      role="group"
      aria-label={ariaLabel}
      onClick={stopLink}
    >
      {inCart ? (
        <div
          className={cn(
            "flex w-full items-center justify-between gap-1.5 border border-primary/20 bg-primary/[0.06] transition-all duration-300",
            compact ? "rounded-lg p-1 pl-2" : "gap-2 rounded-2xl p-1.5 pl-2.5 shadow-sm",
            !compact &&
              "border-emerald-500/25 bg-linear-to-r from-emerald-500/12 via-emerald-400/8 to-transparent",
            justAdded &&
              (compact
                ? "animate-shop-cart-added ring-1 ring-primary/30"
                : "animate-shop-cart-added ring-2 ring-emerald-400/35"),
          )}
        >
          <span
            className={cn(
              "flex min-w-0 items-center gap-1.5 font-semibold",
              compact
                ? "text-[11px] text-primary"
                : "gap-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-emerald-800 dark:text-emerald-300",
            )}
          >
            <span
              className={cn(
                "flex shrink-0 items-center justify-center text-white",
                compact
                  ? "size-4 rounded-md bg-primary"
                  : "size-5 rounded-full bg-emerald-600 shadow-sm",
              )}
            >
              <Check className={compact ? "size-2.5 stroke-[3]" : "size-3 stroke-[3]"} aria-hidden />
            </span>
            <span className="truncate">{compact ? "In cart" : "In bag"}</span>
          </span>

          <div
            className={cn(
              "flex shrink-0 items-center border border-border/45 bg-background",
              compact ? "gap-0 rounded-md p-0.5" : "gap-0.5 rounded-full p-0.5 shadow-sm backdrop-blur-sm",
            )}
          >
            <button
              type="button"
              className={stepBtn}
              disabled={busy}
              aria-label="Decrease quantity"
              onClick={(e) => {
                stopLink(e);
                void onMinus();
              }}
            >
              <Minus className={compact ? "size-3" : "size-3.5"} aria-hidden />
            </button>
            <span
              key={`cart-${qtyBump}`}
              className={cn(
                "text-center font-bold tabular-nums text-foreground animate-shop-qty-pop",
                compact ? "min-w-7 px-0.5 text-[13px]" : "min-w-7 px-1 text-sm",
              )}
              aria-live="polite"
            >
              {inCartQty}
            </span>
            <button
              type="button"
              className={stepBtn}
              disabled={busy || atMax}
              aria-label={atMax ? "Maximum quantity" : "Increase quantity"}
              onClick={(e) => {
                stopLink(e);
                void onPlusPick();
              }}
            >
              <Plus className={compact ? "size-3" : "size-3.5"} aria-hidden />
            </button>
          </div>
        </div>
      ) : (
        <div
          className={cn(
            "flex w-full items-stretch transition-all duration-200",
            compact
              ? "gap-1.5"
              : "gap-1 rounded-2xl border border-border/55 bg-muted/20 p-1 shadow-sm backdrop-blur-sm hover:border-border hover:bg-muted/45 hover:shadow-md",
            justAdded && !compact && "animate-shop-cart-added border-primary/35",
            justAdded && compact && "animate-shop-cart-added",
          )}
        >
          <div
            className={cn(
              "flex flex-1 items-center justify-between bg-background",
              compact
                ? "min-h-8 rounded-lg border border-border/55 px-0.5 hover:border-border/80"
                : "rounded-xl px-0.5 py-0.5 shadow-inner ring-1 ring-black/[0.03]",
            )}
          >
            <button
              type="button"
              className={stepBtn}
              disabled={busy || atMin}
              aria-label="Decrease quantity to add"
              onClick={(e) => {
                stopLink(e);
                void onMinus();
              }}
            >
              <Minus className={compact ? "size-3" : "size-3.5"} aria-hidden />
            </button>

            <div
              className={cn(
                "relative flex items-center justify-center",
                compact ? "min-w-7 px-0.5" : "min-w-8 flex-col px-0.5",
              )}
            >
              <span
                key={`pick-${qtyBump}`}
                className={cn(
                  "font-bold tabular-nums leading-none text-foreground animate-shop-qty-pop",
                  compact ? "text-[13px]" : "text-sm",
                )}
                aria-live="polite"
              >
                {pickQty}
              </span>
              {!compact ? (
                pickQty > 1 ? (
                  <span className="mt-0.5 flex items-center gap-0.5 text-[9px] font-semibold text-primary/80">
                    <Sparkles className="size-2.5" aria-hidden />
                    pack
                  </span>
                ) : (
                  <span className="mt-0.5 text-[9px] font-medium text-muted-foreground/70">
                    qty
                  </span>
                )
              ) : null}
            </div>

            <button
              type="button"
              className={stepBtn}
              disabled={busy || atMax}
              aria-label="Increase quantity to add"
              onClick={(e) => {
                stopLink(e);
                void onPlusPick();
              }}
            >
              <Plus className={compact ? "size-3" : "size-3.5"} aria-hidden />
            </button>
          </div>

          <button
            type="button"
            disabled={busy}
            aria-label={`Add ${pickQty} to cart`}
            onClick={(e) => {
              stopLink(e);
              void addPickQty();
            }}
            className={cn(
              "group relative flex shrink-0 items-center justify-center overflow-hidden bg-primary font-semibold text-primary-foreground transition-all duration-200",
              "hover:bg-primary/90 active:scale-[0.98] disabled:opacity-60",
              compact
                ? "min-h-8 gap-1 rounded-lg px-3 text-[11px] shadow-sm"
                : "min-h-9 gap-1.5 rounded-xl px-3 text-xs font-bold shadow-md hover:shadow-lg",
            )}
          >
            <span
              className="absolute inset-0 -translate-x-full bg-linear-to-r from-transparent via-white/25 to-transparent transition-transform duration-700 group-hover:translate-x-full"
              aria-hidden
            />
            {busy ? (
              <span
                className={cn(
                  "animate-spin rounded-full border-2 border-white/40 border-t-white",
                  compact ? "size-3" : "size-3.5",
                )}
              />
            ) : (
              <ShoppingBag className={cn("relative", compact ? "size-3" : "size-3.5")} aria-hidden />
            )}
            <span className="relative">Add</span>
          </button>
        </div>
      )}

      {hint ? (
        <p className="mt-1.5 text-center text-[10px] font-medium leading-tight text-destructive">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
