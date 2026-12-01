"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  cartLineQuantity,
  findCartLine,
  useShopCartOptional,
} from "@/hooks/use-shop-cart";
import { notifyShopItemBumped } from "@/lib/web-cart";

/**
 * A product's quantity in the web cart, changed optimistically.
 *
 * Every tap counts: the shown quantity moves at once and the latest total is sent to the shop, one request at a
 * time. Taps made while a request is out are folded into the next one, so five quick taps cost at most two
 * requests and none is dropped. Each request sets an absolute quantity, so a retry or a late answer cannot double
 * an add. If the shop refuses, the quantity falls back to what the cart really holds.
 */
export function useOptimisticCartQty(
  itemId: string,
  opts?: { onFirstAdd?: () => void; onFail?: () => void },
) {
  const cartCtx = useShopCartOptional();
  const line = findCartLine(cartCtx?.cart ?? null, itemId);
  const cartQty = line ? cartLineQuantity(line.quantity) : 0;

  const [target, setTarget] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const targetRef = useRef<number | null>(null);
  const sending = useRef(false);
  const ctxRef = useRef(cartCtx);
  const optsRef = useRef(opts);
  const cartQtyRef = useRef(cartQty);
  useEffect(() => {
    ctxRef.current = cartCtx;
    optsRef.current = opts;
    cartQtyRef.current = cartQty;
  });

  const send = useCallback(async () => {
    if (sending.current) return;
    sending.current = true;
    // Taps made while a request is out change targetRef; loop until the cart holds the newest total.
    for (;;) {
      const ctx = ctxRef.current;
      const want = targetRef.current;
      if (!ctx || want == null) break;
      try {
        await ctx.setLineQty(itemId, want);
      } catch {
        targetRef.current = null;
        setTarget(null);
        setError(ctxRef.current?.error ?? "Could not update cart.");
        optsRef.current?.onFail?.();
        break;
      }
      if (targetRef.current === want) {
        // The cart holds `want` now, even if that render has not happened yet: a tap in between counts from it.
        cartQtyRef.current = want;
        targetRef.current = null;
        setTarget(null);
        break;
      }
    }
    sending.current = false;
  }, [itemId]);

  const qty = target ?? cartQty;

  const setQty = useCallback(
    (next: number) => {
      if (!ctxRef.current) {
        setError("Cart unavailable.");
        return;
      }
      const clean = Math.max(0, Math.round(next));
      const before = targetRef.current ?? cartQtyRef.current;
      if (clean === before) return;
      setError(null);
      if (before <= 0 && clean > 0) {
        ctxRef.current.notifyAdded(itemId);
        optsRef.current?.onFirstAdd?.();
      } else if (clean > before) {
        notifyShopItemBumped(itemId);
      }
      targetRef.current = clean;
      setTarget(clean);
      void send();
    },
    [itemId, send],
  );

  /**
   * Change by `delta` from the newest count, not the last render's, so a held button that fires faster than
   * React renders still counts every step. Says "limit" when `cap` stops it.
   */
  const step = useCallback(
    (delta: number, cap?: number | null): "ok" | "limit" => {
      const before = targetRef.current ?? cartQtyRef.current;
      let next = before + delta;
      if (delta > 0 && cap != null && Number.isFinite(cap) && cap > 0 && next > cap) {
        next = Math.floor(cap);
        if (next <= before) return "limit";
      }
      setQty(next);
      return "ok";
    },
    [setQty],
  );

  // A stale error should not outlive the next change in the cart.
  useEffect(() => {
    if (!error) return undefined;
    const t = window.setTimeout(() => setError(null), 4000);
    return () => window.clearTimeout(t);
  }, [error]);

  return {
    qty,
    pending: target != null,
    error,
    setQty,
    step,
    available: Boolean(cartCtx),
  };
}
