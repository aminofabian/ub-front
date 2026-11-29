import type { CSSProperties } from "react";

/** Leaf green: the action colour when the shop has no brand colour. */
export const GRAIN_BOWL_LEAF = "#7FA650";

const INK = "#2C2920";
const HEX_RE = /^#[0-9a-f]{6}$/i;

/**
 * Ink for text sitting on a merchant colour. The shared `readableInkOn`
 * threshold (tuned for mail chips) puts white on mid-tones at about 2:1, so
 * this picks whichever of ink / white has the higher WCAG contrast ratio.
 */
function inkOn(hex: string): string {
  if (!HEX_RE.test(hex)) return INK;
  const n = parseInt(hex.slice(1), 16);
  const channel = (shift: number) => {
    const v = ((n >> shift) & 255) / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  const lum = 0.2126 * channel(16) + 0.7152 * channel(8) + 0.0722 * channel(0);
  const onWhite = 1.05 / (lum + 0.05);
  const onInk = (lum + 0.05) / 0.072;
  return onInk >= onWhite ? INK : "#ffffff";
}

/** A step darker, for pressed and hovered actions. No color-mix — Safari 15. */
function deepen(hex: string): string {
  if (!HEX_RE.test(hex)) return hex;
  const n = parseInt(hex.slice(1), 16);
  const channel = (shift: number) =>
    Math.max(0, Math.round(((n >> shift) & 255) * 0.86))
      .toString(16)
      .padStart(2, "0");
  return `#${channel(16)}${channel(8)}${channel(0)}`;
}

/**
 * The grain tone (rail, bowl rims, tiles) belongs to the theme and its
 * "Grain tone" option. The merchant's brand colour drives the actions only —
 * basket and Add — so a blue or red brand never repaints the grain.
 * Shared buttons (product page, basket, checkout) read `--primary`, so the
 * brand is published there too.
 */
export function grainBowlPaletteVars(
  primaryHex: string | null | undefined,
): CSSProperties {
  const brand = primaryHex?.trim() || GRAIN_BOWL_LEAF;
  const onBrand = inkOn(brand);
  return {
    ["--gb-brand" as string]: brand,
    ["--gb-on-brand" as string]: onBrand,
    ["--primary" as string]: brand,
    ["--primary-foreground" as string]: onBrand,
    ["--primary-hover" as string]: deepen(brand),
    ["--ring" as string]: brand,
  } as CSSProperties;
}
