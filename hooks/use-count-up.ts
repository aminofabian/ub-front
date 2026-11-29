"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Rolls a number from where it was to where it is now, like a till display
 * adding up. Returns the value to draw this frame. Jumps straight to the
 * target on first render, when the shopper prefers reduced motion, and when
 * there is no previous value to roll from.
 */
export function useCountUp(target: number | null, durationMs = 520): number | null {
  const [shown, setShown] = useState<number | null>(target);
  const from = useRef<number | null>(target);

  useEffect(() => {
    const start = from.current;
    from.current = target;
    if (target == null || start == null || start === target) {
      setShown(target);
      return undefined;
    }
    const still =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (still) {
      setShown(target);
      return undefined;
    }
    let frame = 0;
    const began = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - began) / durationMs);
      // Ease-out: fast at first, settling onto the figure.
      const eased = 1 - Math.pow(1 - t, 3);
      setShown(start + (target - start) * eased);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, durationMs]);

  return shown;
}
