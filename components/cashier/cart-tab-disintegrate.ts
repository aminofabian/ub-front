/**
 * A sold tab turns to dust.
 *
 * Called just before a completed sale's cart is removed, while its tab is still in the DOM.
 * The tab is redrawn on a canvas laid over the same spot, then blown away from left to
 * right: each speck drifts up and to the right, takes the till's colour and fades. React
 * removes the real tab underneath in the same frame, so nothing waits on the animation.
 *
 * Rare (once per sale), about 700ms, never blocks input (`pointer-events: none`). With
 * reduced motion the copy only fades. No library; canvas and requestAnimationFrame, which
 * iPadOS 15 has.
 */

const CELL = 3; // speck size, CSS px
const SWEEP_MS = 280; // time for the dissolve front to cross the tab
const LIFE_MS = 420; // how long one speck flies
const PAD = { left: 6, right: 96, top: 64, bottom: 14 }; // room for the drift

type Speck = {
  x: number;
  y: number;
  r: number;
  g: number;
  b: number;
  a: number;
  delay: number;
  dx: number;
  dy: number;
};

type Rgb = [number, number, number];

/** Any CSS colour → rgb, by letting a canvas normalise it. Null when it has no opaque form. */
function toRgb(ctx: CanvasRenderingContext2D, color: string): Rgb | null {
  if (!color) return null;
  ctx.fillStyle = "#000001";
  ctx.fillStyle = color.trim();
  const out = String(ctx.fillStyle);
  if (out === "#000001") return null;
  const hex = /^#([0-9a-f]{6})$/i.exec(out);
  if (!hex) return null; // rgba(...) with alpha: not a solid colour
  const n = parseInt(hex[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function isTransparent(color: string): boolean {
  return (
    !color ||
    color === "transparent" ||
    /rgba?\([^)]*,\s*0\s*\)$/.test(color) ||
    /\/\s*0\s*\)$/.test(color)
  );
}

/** The colour actually seen behind an element: its own, or the nearest painted ancestor's. */
function paintedBackground(el: HTMLElement): string {
  let node: HTMLElement | null = el;
  while (node) {
    const bg = getComputedStyle(node).backgroundColor;
    if (!isTransparent(bg)) return bg;
    node = node.parentElement;
  }
  return "#f4f1ea";
}

/** Draw a close-enough picture of the tab: paper, hairline, status dots, text. */
function paintTab(
  ctx: CanvasRenderingContext2D,
  el: HTMLElement,
  rect: DOMRect,
): void {
  const cs = getComputedStyle(el);
  ctx.fillStyle = "#f4f1ea";
  ctx.fillStyle = paintedBackground(el);
  ctx.fillRect(0, 0, rect.width, rect.height);
  if (!isTransparent(cs.backgroundColor)) {
    ctx.fillStyle = cs.backgroundColor;
    ctx.fillRect(0, 0, rect.width, rect.height);
  }
  ctx.strokeStyle = "rgba(18,26,22,0.2)";
  ctx.strokeStyle = cs.borderTopColor;
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, rect.width - 1, rect.height - 1);

  // Status dots: small childless spans with a background.
  el.querySelectorAll<HTMLElement>("span").forEach((dot) => {
    if (dot.childNodes.length > 0) return;
    const r = dot.getBoundingClientRect();
    if (r.width === 0 || r.width > 10) return;
    const bg = getComputedStyle(dot).backgroundColor;
    if (isTransparent(bg)) return;
    ctx.fillStyle = bg;
    ctx.fillRect(r.left - rect.left, r.top - rect.top, r.width, r.height);
  });

  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent ?? "";
    const parent = node.parentElement;
    if (!text.trim() || !parent) continue;
    range.selectNodeContents(node);
    const box = range.getClientRects()[0];
    if (!box || box.width === 0) continue;
    const ps = getComputedStyle(parent);
    if (ps.visibility === "hidden" || Number(ps.opacity) === 0) continue;
    ctx.font = `${ps.fontStyle} ${ps.fontWeight} ${ps.fontSize} ${ps.fontFamily}`;
    ctx.fillStyle = "#121a16";
    ctx.fillStyle = ps.color;
    ctx.textBaseline = "alphabetic";
    const shown =
      ps.textTransform === "uppercase" ? text.toUpperCase() : text;
    ctx.fillText(
      shown,
      box.left - rect.left,
      box.bottom - rect.top - box.height * 0.22,
    );
  }
}

/** Blow the tab for `cartId` away. Safe to call when it is not on screen: it does nothing. */
export function disintegrateCartTab(cartId: string): void {
  if (typeof document === "undefined" || typeof window === "undefined") return;
  let el: HTMLElement | null = null;
  try {
    const escaped =
      typeof CSS !== "undefined" && typeof CSS.escape === "function"
        ? CSS.escape(cartId)
        : cartId.replace(/"/g, "");
    // The tables till can show the same sale twice (rail on wide screens, strip
    // below xl); blow away the copy that is actually on screen.
    el =
      Array.from(
        document.querySelectorAll<HTMLElement>(`[data-cart-tab="${escaped}"]`),
      ).find((node) => node.getBoundingClientRect().width > 0) ?? null;
  } catch {
    return;
  }
  if (!el) return;
  const rect = el.getBoundingClientRect();
  if (
    rect.width < 12 ||
    rect.height < 12 ||
    rect.bottom < 0 ||
    rect.top > window.innerHeight ||
    rect.right < 0 ||
    rect.left > window.innerWidth
  ) {
    return;
  }

  try {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    // 1. A picture of the tab.
    const source = document.createElement("canvas");
    source.width = Math.ceil(rect.width * dpr);
    source.height = Math.ceil(rect.height * dpr);
    const sctx = source.getContext("2d");
    if (!sctx) return;
    sctx.scale(dpr, dpr);
    paintTab(sctx, el, rect);

    // 2. The stage, over the same spot, with room for the dust to travel.
    const stageW = rect.width + PAD.left + PAD.right;
    const stageH = rect.height + PAD.top + PAD.bottom;
    const stage = document.createElement("canvas");
    stage.width = Math.ceil(stageW * dpr);
    stage.height = Math.ceil(stageH * dpr);
    stage.setAttribute("aria-hidden", "true");
    Object.assign(stage.style, {
      position: "fixed",
      left: `${rect.left - PAD.left}px`,
      top: `${rect.top - PAD.top}px`,
      width: `${stageW}px`,
      height: `${stageH}px`,
      pointerEvents: "none",
      zIndex: "2147483000",
    });
    const ctx = stage.getContext("2d");
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    document.body.appendChild(stage);

    const reduce = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    if (reduce) {
      ctx.drawImage(source, PAD.left, PAD.top, rect.width, rect.height);
      const fade = stage.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 200,
        easing: "ease",
        fill: "forwards",
      });
      const done = () => stage.remove();
      fade.onfinish = done;
      fade.oncancel = done;
      return;
    }

    // 3. Cut the picture into specks.
    const accent =
      toRgb(sctx, getComputedStyle(el).getPropertyValue("--pos-primary")) ??
      ([29, 75, 59] as Rgb);
    const pixels = sctx.getImageData(0, 0, source.width, source.height);
    const specks: Speck[] = [];
    for (let y = 0; y < rect.height; y += CELL) {
      for (let x = 0; x < rect.width; x += CELL) {
        const px = Math.min(source.width - 1, Math.floor((x + CELL / 2) * dpr));
        const py = Math.min(source.height - 1, Math.floor((y + CELL / 2) * dpr));
        const i = (py * source.width + px) * 4;
        const a = pixels.data[i + 3] / 255;
        if (a < 0.05) continue;
        specks.push({
          x,
          y,
          r: pixels.data[i],
          g: pixels.data[i + 1],
          b: pixels.data[i + 2],
          a,
          delay: (x / rect.width) * SWEEP_MS + Math.random() * 40,
          dx: 26 + Math.random() * 60,
          dy: -(12 + Math.random() * 44),
        });
      }
    }

    // 4. Blow.
    const total = SWEEP_MS + 40 + LIFE_MS;
    const start = performance.now();
    const frame = (now: number) => {
      const t = now - start;
      ctx.clearRect(0, 0, stageW, stageH);

      // Right of the front the tab is still whole and sharp.
      const front = Math.min(rect.width, (t / SWEEP_MS) * rect.width);
      if (front < rect.width) {
        ctx.drawImage(
          source,
          front * dpr,
          0,
          (rect.width - front) * dpr,
          rect.height * dpr,
          PAD.left + front,
          PAD.top,
          rect.width - front,
          rect.height,
        );
      }

      for (const s of specks) {
        const local = t - s.delay;
        if (local <= 0) {
          if (s.x < front) {
            ctx.fillStyle = `rgba(${s.r},${s.g},${s.b},${s.a})`;
            ctx.fillRect(PAD.left + s.x, PAD.top + s.y, CELL, CELL);
          }
          continue;
        }
        const p = local / LIFE_MS;
        if (p >= 1) continue;
        const e = 1 - Math.pow(1 - p, 3); // ease-out: leaves fast, settles
        const tint = Math.min(1, p * 2.2);
        const r = Math.round(s.r + (accent[0] - s.r) * tint);
        const g = Math.round(s.g + (accent[1] - s.g) * tint);
        const b = Math.round(s.b + (accent[2] - s.b) * tint);
        const size = CELL * (1 - 0.55 * p);
        ctx.fillStyle = `rgba(${r},${g},${b},${s.a * (1 - p)})`;
        ctx.fillRect(
          PAD.left + s.x + s.dx * e,
          PAD.top + s.y + s.dy * e,
          size,
          size,
        );
      }

      if (t < total && stage.isConnected) {
        requestAnimationFrame(frame);
      } else {
        stage.remove();
      }
    };
    requestAnimationFrame(frame);
    // Belt and braces: a throttled background page must not leave the canvas behind.
    window.setTimeout(() => stage.remove(), total + 1500);
  } catch {
    /* decoration only: never let it break completing a sale */
  }
}
