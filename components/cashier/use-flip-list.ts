"use client";

import { useLayoutEffect, useRef, type RefObject } from "react";

const FLIP_ID = "pos-flip";
const FLIP_MS = 220;
const FLIP_EASE = "cubic-bezier(0.23, 1, 0.32, 1)";

/**
 * Lets the rows of a list glide to their new place when a sibling arrives, leaves or reorders,
 * instead of jumping. Rows opt in with `data-flip-key`. Uses the Web Animations API on transform
 * only; a change mid-glide starts from where the row is drawn now, so rapid edits never snap.
 * Reduced motion, or a browser without `Element.animate`, gets the plain jump.
 */
export function useFlipList(
  listRef: RefObject<HTMLElement | null>,
  signature: string,
): void {
  const lastTops = useRef(new Map<string, number>());

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) {
      lastTops.current = new Map();
      return;
    }
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;
    const canAnimate =
      typeof Element !== "undefined" && typeof Element.prototype.animate === "function";

    const next = new Map<string, number>();
    const rows = Array.from(list.children).filter(
      (el): el is HTMLElement => el instanceof HTMLElement && Boolean(el.dataset.flipKey),
    );
    for (const row of rows) {
      const key = row.dataset.flipKey as string;
      const top = row.offsetTop;
      next.set(key, top);
      const before = lastTops.current.get(key);
      if (before == null || reduced || !canAnimate) continue;

      // Carry over any glide still running so an interruption starts from the drawn position.
      let residual = 0;
      const running =
        typeof row.getAnimations === "function"
          ? row.getAnimations().filter((a) => a.id === FLIP_ID)
          : [];
      if (running.length > 0) {
        const matrix = window.getComputedStyle(row).transform;
        if (matrix && matrix !== "none" && typeof DOMMatrixReadOnly !== "undefined") {
          residual = new DOMMatrixReadOnly(matrix).m42;
        }
        for (const a of running) a.cancel();
      }

      const delta = before + residual - top;
      if (Math.abs(delta) < 0.5) continue;
      const anim = row.animate(
        [{ transform: `translateY(${delta}px)` }, { transform: "translateY(0)" }],
        { duration: FLIP_MS, easing: FLIP_EASE },
      );
      anim.id = FLIP_ID;
    }
    lastTops.current = next;
  }, [listRef, signature]);
}
