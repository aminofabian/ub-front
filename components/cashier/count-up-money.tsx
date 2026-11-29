"use client";

import { useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";

/**
 * A two-decimal money value that counts to its new figure instead of snapping. The count is short (260 ms by
 * default) and uses one requestAnimationFrame loop; no layout work per frame beyond the text itself. Reduced motion
 * jumps straight to the value.
 */
export function formatMoneyAmount(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  const [whole, decimals] = safe.toFixed(2).split(".");
  return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${decimals}`;
}

export function CountUpMoney({
  value,
  duration = 260,
  className,
}: {
  value: number;
  duration?: number;
  className?: string;
}) {
  const safe = Number.isFinite(value) ? value : 0;
  const [shown, setShown] = useState(safe);
  const shownRef = useRef(safe);

  useEffect(() => {
    const from = shownRef.current;
    if (Math.abs(from - safe) < 0.005) {
      shownRef.current = safe;
      setShown(safe);
      return;
    }
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (reduced) {
      shownRef.current = safe;
      setShown(safe);
      return;
    }

    let frame = 0;
    const start = typeof performance !== "undefined" ? performance.now() : Date.now();
    const tick = (now: number) => {
      const elapsed = now - start;
      const t = Math.min(1, elapsed / duration);
      // Fast out, soft landing: most of the count is done in the first half.
      const eased = 1 - (1 - t) ** 3;
      const next = from + (safe - from) * eased;
      shownRef.current = next;
      setShown(next);
      if (t < 1) {
        frame = window.requestAnimationFrame(tick);
      } else {
        shownRef.current = safe;
        setShown(safe);
      }
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [safe, duration]);

  return (
    <span className={cn("tabular-nums", className)}>
      {formatMoneyAmount(shown)}
    </span>
  );
}
