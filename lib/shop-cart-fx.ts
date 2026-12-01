/**
 * Small moments when a shopper puts something in the basket: the product flies to the basket, the basket
 * catches it, and phones that can buzz give a light tick. Everything here is decoration on top of the cart
 * update, never part of it: each helper is safe to call anywhere and does nothing it cannot do (no window, no
 * Web Animations, reduced motion, no vibration motor).
 *
 * Plain DOM and Web Animations only, so it runs on iPadOS 15 / Safari 15 and adds nothing to React renders.
 */

import { hapticTap } from "@/lib/haptics";

/** Put this attribute on the element a flying product should land in (the basket icon). */
export const SHOP_CART_TARGET_ATTR = "data-shop-cart-target";

const FLIGHT_MS = 560;
/** Holding + can add many in a second; past this many in the air, extra flights are skipped. */
const MAX_FLIGHTS = 4;
let flightsInAir = 0;

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function canAnimate(el: Element | null | undefined): el is HTMLElement {
  return Boolean(el) && typeof (el as HTMLElement).animate === "function";
}

/** A light tick on phones with a vibration motor (Android). iOS Safari has none and ignores it. */
export function cartHaptic(kind: "add" | "limit" = "add") {
  if (typeof navigator === "undefined") return;
  // Chrome blocks (and logs) vibration before the shopper has tapped the page; skip it rather than be refused.
  const activation = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
  if (activation && !activation.hasBeenActive) return;
  hapticTap(kind === "limit" ? [14, 50, 14] : 8);
}

/** The basket icon on screen now, if any: the first visible one. */
function findCartTarget(): HTMLElement | null {
  if (typeof document === "undefined") return null;
  const all = document.querySelectorAll<HTMLElement>(`[${SHOP_CART_TARGET_ATTR}]`);
  for (const el of Array.from(all)) {
    const r = el.getBoundingClientRect();
    if (
      r.width > 0 &&
      r.height > 0 &&
      r.bottom > 0 &&
      r.right > 0 &&
      r.top < window.innerHeight &&
      r.left < window.innerWidth
    ) {
      return el;
    }
  }
  return null;
}

/** The basket catches the product: a short squash and settle. */
export function bumpCartTarget(target?: HTMLElement | null) {
  const el = target ?? findCartTarget();
  if (!canAnimate(el) || prefersReducedMotion()) return;
  el.animate(
    [
      { transform: "scale(1)" },
      { transform: "scale(1.22, 0.86)", offset: 0.35 },
      { transform: "scale(0.94, 1.06)", offset: 0.7 },
      { transform: "scale(1)" },
    ],
    { duration: 380, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
  );
}

function point(t: number, a: number, c: number, b: number): number {
  // Quadratic Bézier: start a, control c, end b.
  const u = 1 - t;
  return u * u * a + 2 * u * t * c + t * t * b;
}

/**
 * Fly a small copy of the product from `from` into the basket, then bump the basket. With no basket icon on
 * screen it lands where the phone's basket pill appears (bottom right) or the header basket sits (top right).
 */
export function flyToCart(from: Element | null | undefined, imageUrl?: string | null) {
  if (typeof window === "undefined" || typeof document === "undefined" || !from) return;
  const target = findCartTarget();
  if (prefersReducedMotion()) {
    bumpCartTarget(target);
    return;
  }
  if (flightsInAir >= MAX_FLIGHTS) return;

  const start = from.getBoundingClientRect();
  const sx = start.left + start.width / 2;
  const sy = start.top + start.height / 2;
  let tx: number;
  let ty: number;
  if (target) {
    const r = target.getBoundingClientRect();
    tx = r.left + r.width / 2;
    ty = r.top + r.height / 2;
  } else {
    const phone = window.innerWidth < 768;
    tx = window.innerWidth - (phone ? 44 : 56);
    ty = phone ? window.innerHeight - 56 : 40;
  }

  const size = 44;
  const orb = document.createElement("div");
  orb.setAttribute("aria-hidden", "true");
  orb.style.cssText = [
    "position:fixed",
    `left:${sx - size / 2}px`,
    `top:${sy - size / 2}px`,
    `width:${size}px`,
    `height:${size}px`,
    "border-radius:9999px",
    "pointer-events:none",
    "z-index:2147483000",
    "overflow:hidden",
    "background:var(--primary, #1d4b3b)",
    "box-shadow:0 10px 24px -8px rgba(20,24,22,0.45), 0 0 0 2px var(--storefront-paper-elevated, #fff)",
    "will-change:transform,opacity",
  ].join(";");
  if (imageUrl) {
    const img = document.createElement("img");
    img.src = imageUrl;
    img.alt = "";
    img.decoding = "async";
    img.style.cssText =
      "width:100%;height:100%;object-fit:contain;background:var(--storefront-paper-elevated,#fff);padding:4px;box-sizing:border-box";
    orb.appendChild(img);
  }
  if (!canAnimate(orb)) return;
  document.body.appendChild(orb);
  flightsInAir += 1;

  // An arc that rises above the higher of the two ends, then drops into the basket.
  const dx = tx - sx;
  const cx = sx + dx * 0.35;
  const cy = Math.min(sy, ty) - Math.max(60, Math.abs(dx) * 0.25);
  const steps = 12;
  const frames: Keyframe[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const lin = i / steps;
    // Ease along the path: a quick lift, a gathering fall.
    const t = lin < 0.5 ? 2 * lin * lin : 1 - Math.pow(-2 * lin + 2, 2) / 2;
    const x = point(t, sx, cx, tx) - sx;
    const y = point(t, sy, cy, ty) - sy;
    const scale = 1 - 0.62 * t;
    frames.push({
      transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${scale.toFixed(3)})`,
      opacity: lin > 0.9 ? 0.6 : 1,
      offset: lin,
    });
  }
  const flight = orb.animate(frames, { duration: FLIGHT_MS, easing: "linear", fill: "forwards" });
  let landed = false;
  const land = () => {
    if (landed) return;
    landed = true;
    window.clearTimeout(fallback);
    flightsInAir = Math.max(0, flightsInAir - 1);
    orb.remove();
    bumpCartTarget(target ?? findCartTarget());
  };
  // A hidden page (the shopper switched apps mid-flight) pauses animations; the orb must still go away.
  const fallback = window.setTimeout(land, FLIGHT_MS + 500);
  flight.onfinish = land;
  flight.oncancel = land;
}

/** A small sideways shake: "no more of this one". */
export function shakeElement(el: Element | null | undefined) {
  if (!canAnimate(el) || prefersReducedMotion()) return;
  el.animate(
    [
      { transform: "translateX(0)" },
      { transform: "translateX(-4px)" },
      { transform: "translateX(4px)" },
      { transform: "translateX(-2px)" },
      { transform: "translateX(0)" },
    ],
    { duration: 280, easing: "ease-out" },
  );
}
