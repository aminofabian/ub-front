"use client";

import { useEffect, useRef, useState } from "react";

import styles from "@/components/storefront/shop-till-slip.module.css";
import { KioskWave } from "@/components/ui/kiosk-wave";
import { useCountUp } from "@/hooks/use-count-up";
import { cartLineQuantity, useShopCart } from "@/hooks/use-shop-cart";
import { formatCartQty, formatDisplayPrice } from "@/lib/public-storefront";
import { cn } from "@/lib/utils";
import {
  SHOP_ITEM_ADDED_EVENT,
  SHOP_ITEM_BUMPED_EVENT,
  type ShopItemAddedDetail,
} from "@/lib/web-cart";

/** How long the slip stays out after the last product is rung up. */
const STAY_MS = 3800;
/** Most recent products listed; older lines scroll off the slip. */
const MAX_LINES = 3;

type SlipLine = { itemId: string; bumps: number };

/**
 * What a shopper sees when they add a product, instead of the basket opening
 * over the page: a till slip prints up from the foot of the screen with the
 * product and the running total, then slides away. Adding more while it is
 * out prints more lines and the total counts up. The basket opens only when
 * the shopper asks for it.
 */
export function ShopTillSlip({
  /** On phones the floating cart pill already shows the total; stay out of its way. */
  hideOnPhones = false,
}: {
  hideOnPhones?: boolean;
}) {
  const { cart, itemCount, openDrawer, drawerOpen, checkoutOpen } = useShopCart();
  const [open, setOpen] = useState(false);
  const [held, setHeld] = useState(false);
  const [lines, setLines] = useState<SlipLine[]>([]);
  // Bumped on every add: restarts the countdown hairline.
  const [ring, setRing] = useState(0);
  const [delta, setDelta] = useState<{ amount: number; key: number } | null>(
    null,
  );
  const subtotal = cart?.subtotal ?? null;
  const lastSubtotal = useRef(subtotal);
  const shownTotal = useCountUp(subtotal);

  // "+ how much" comes from the total itself, so it is right whether the cart
  // lands before or after the add is announced.
  useEffect(() => {
    const before = lastSubtotal.current;
    lastSubtotal.current = subtotal;
    if (before != null && subtotal != null && subtotal > before) {
      setDelta((prev) => ({
        amount: subtotal - before,
        key: (prev?.key ?? 0) + 1,
      }));
    }
  }, [subtotal]);

  useEffect(() => {
    const onAdded = (event: Event) => {
      const id = (event as CustomEvent<ShopItemAddedDetail>).detail?.itemId;
      if (!id) return;
      setLines((prev) => {
        const known = prev.find((line) => line.itemId === id);
        const rest = prev.filter((line) => line.itemId !== id);
        return [...rest, { itemId: id, bumps: known ? known.bumps + 1 : 0 }].slice(
          -MAX_LINES,
        );
      });
      setRing((n) => n + 1);
      setOpen(true);
    };
    window.addEventListener(SHOP_ITEM_ADDED_EVENT, onAdded);
    // One more of the same: the slip rings it up as a fresh line, like the till does.
    window.addEventListener(SHOP_ITEM_BUMPED_EVENT, onAdded);
    return () => {
      window.removeEventListener(SHOP_ITEM_ADDED_EVENT, onAdded);
      window.removeEventListener(SHOP_ITEM_BUMPED_EVENT, onAdded);
    };
  }, []);

  // Put the slip away after a pause, unless the shopper is on it.
  useEffect(() => {
    if (!open || held) return undefined;
    const t = window.setTimeout(() => setOpen(false), STAY_MS);
    return () => window.clearTimeout(t);
  }, [open, held, ring]);

  // The basket or checkout says everything the slip does.
  useEffect(() => {
    if (drawerOpen || checkoutOpen) setOpen(false);
  }, [drawerOpen, checkoutOpen]);

  // Forget the lines once the slip is away, so the next add starts a fresh one.
  useEffect(() => {
    if (open) return undefined;
    const t = window.setTimeout(() => {
      setLines([]);
      setDelta(null);
    }, 320);
    return () => window.clearTimeout(t);
  }, [open]);

  const currency = cart?.currency ?? "KES";
  const printed = lines
    .map((line) => ({
      line,
      cartLine: cart?.lines.find((l) => l.itemId === line.itemId) ?? null,
    }))
    .filter((entry) => entry.cartLine != null);

  return (
    <div
      className={cn(styles.slip, hideOnPhones && "max-md:hidden")}
      data-open={open ? "true" : "false"}
      data-held={held ? "true" : "false"}
      role="status"
      aria-live="polite"
      aria-hidden={!open}
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <KioskWave className={styles.edge} />
      <div className={styles.paper}>
        <ul className={styles.lines}>
          {printed.map(({ line, cartLine }) => {
            if (!cartLine) return null;
            const qty = cartLineQuantity(cartLine.quantity);
            const name = cartLine.variantName
              ? `${cartLine.name} ${cartLine.variantName}`
              : cartLine.name;
            return (
              <li
                key={`${line.itemId}:${line.bumps}`}
                className={styles.line}
                data-bump={line.bumps > 0 ? "true" : undefined}
              >
                <span className={styles.lineQty}>{formatCartQty(qty)} ×</span>
                <span className={styles.lineName}>{name}</span>
                {cartLine.lineTotal != null ? (
                  <span className={styles.lineTotal}>
                    {formatDisplayPrice(currency, cartLine.lineTotal)}
                  </span>
                ) : null}
              </li>
            );
          })}
        </ul>
        <hr className={styles.rule} />
        <div className={styles.totalRow}>
          <span className={styles.count}>
            {itemCount} {itemCount === 1 ? "item" : "items"} in basket
          </span>
          <span className={styles.total}>
            {delta != null && open ? (
              <span key={delta.key} className={styles.delta} aria-hidden>
                + {formatDisplayPrice(currency, delta.amount)}
              </span>
            ) : null}
            {shownTotal != null
              ? formatDisplayPrice(currency, shownTotal)
              : subtotal != null
                ? formatDisplayPrice(currency, subtotal)
                : "—"}
          </span>
        </div>
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.keep}
            tabIndex={open ? 0 : -1}
            onClick={() => setOpen(false)}
          >
            Keep shopping
          </button>
          <button
            type="button"
            className={styles.view}
            tabIndex={open ? 0 : -1}
            onClick={() => {
              setOpen(false);
              openDrawer();
            }}
          >
            View basket
          </button>
        </div>
      </div>
      <div className={styles.timer} aria-hidden>
        {open ? (
          <span key={ring} style={{ animationDuration: `${STAY_MS}ms` }} />
        ) : null}
      </div>
    </div>
  );
}
