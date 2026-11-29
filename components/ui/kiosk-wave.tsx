import type { CSSProperties } from "react";

import { cn } from "@/lib/utils";

/**
 * A smooth cubic wave used as a surface edge. It is an inline SVG path, not a row of circles: no serration, no
 * mask/clip-path, and it paints in Chrome 109 / old Safari. The path fills from the curve down, so the surface
 * below it is solid and the join is one continuous curve.
 */
export function KioskWave({
  className,
  style,
}: {
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 800 28"
      preserveAspectRatio="none"
      className={cn("pointer-events-none", className)}
      style={style}
    >
      <path
        d="M0 15 C 110 2, 250 26, 400 14 C 550 2, 690 26, 800 15 L800 28 L0 28 Z"
        fill="currentColor"
      />
    </svg>
  );
}


/** A thin curved rule, for a ticket divider or an underlined amount. */
export function KioskWaveLine({
  className,
  style,
}: {
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 400 8"
      preserveAspectRatio="none"
      className={cn("pointer-events-none", className)}
      style={style}
    >
      <path
        d="M0 5 C 60 1, 140 7, 200 4 C 260 1, 340 7, 400 4"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.5}
        strokeLinecap="round"
      />
    </svg>
  );
}
