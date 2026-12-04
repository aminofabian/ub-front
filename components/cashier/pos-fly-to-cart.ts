/**
 * A small receipt flies from the product tile to the cart. It uses the Web Animations API (Chrome 36+, Safari 13.1+)
 * and a plain DOM node, so the cashier keeps one compositor animation and the grid never re-renders for it.
 *
 * When the item's id is given, the ticket lands on that item's own cart line (`data-pos-cart-line`), which the cart
 * scrolls into view as it changes. The landing spot is read two frames later, after React has drawn the new line;
 * the 30 ms wait is below what the eye notices. Without a visible line it falls back to `[data-pos-cart-target]`.
 */
export function flyToCart(
  source: HTMLElement | null | undefined,
  label: string,
  itemId?: string,
): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  if (!source || !source.isConnected) return;

  // Read the tile now: the shelf may re-render before the next frame.
  const from = source.getBoundingClientRect();
  if (from.width <= 0 || from.height <= 0) return;

  const afterCommit = (run: () => void) =>
    window.requestAnimationFrame(() => window.requestAnimationFrame(run));

  afterCommit(() => {
    const line = itemId ? findCartLine(itemId) : null;
    const target = line ?? findCartTarget();
    if (!target) return;

    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    const canAnimate = typeof Element !== "undefined" && "animate" in Element.prototype;
    if (reduced || !canAnimate) {
      // A line flashes on its own when it changes; only the generic target needs the pulse.
      if (!line) pulseCart(target);
      return;
    }
    launch(from, target, label, Boolean(line));
  });
}

function isVisible(el: HTMLElement): boolean {
  const rect = el.getBoundingClientRect();
  return (
    rect.width > 0 &&
    rect.height > 0 &&
    rect.bottom > 0 &&
    rect.top < window.innerHeight
  );
}

function findCartLine(itemId: string): HTMLElement | null {
  const rows = Array.from(
    document.querySelectorAll<HTMLElement>("[data-pos-cart-line]"),
  ).filter((el) => el.dataset.posCartLine === itemId && isVisible(el));
  // The newest matching line is the one that just changed.
  return rows.length > 0 ? rows[rows.length - 1] : null;
}

function findCartTarget(): HTMLElement | null {
  const targets = Array.from(
    document.querySelectorAll<HTMLElement>("[data-pos-cart-target]"),
  );
  return targets.find((el) => {
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }) ?? null;
}

function launch(from: DOMRect, target: HTMLElement, label: string, onLine: boolean): void {
  const to = target.getBoundingClientRect();
  const width = 82;
  const height = 38;
  const startX = from.left + from.width / 2 - width / 2;
  const startY = from.top + from.height / 2 - height / 2;
  // A line is a wide row: land on its thumbnail, at the left, where the product's stamp sits.
  const landX = onLine ? to.left + 22 : to.left + to.width / 2;
  const landY = to.top + to.height / 2;
  const dx = landX - (startX + width / 2);
  const dy = landY - (startY + height / 2);
  const lift = Math.min(120, 36 + Math.abs(dx) * 0.14);

  const ticket = document.createElement("div");
  ticket.className = "pos-fly-ticket";
  ticket.setAttribute("aria-hidden", "true");
  ticket.style.left = `${startX}px`;
  ticket.style.top = `${startY}px`;

  const text = document.createElement("span");
  text.className = "pos-fly-ticket__label";
  text.textContent = label;
  ticket.appendChild(text);

  const barcode = document.createElement("span");
  barcode.className = "pos-fly-ticket__bars";
  barcode.setAttribute("aria-hidden", "true");
  ticket.appendChild(barcode);

  document.body.appendChild(ticket);

  const animation = ticket.animate(
    [
      {
        transform: "translate3d(0, 0, 0) scale(0.6) rotate(-6deg)",
        opacity: 0.9,
        offset: 0,
      },
      {
        transform: `translate3d(${dx * 0.34}px, ${dy * 0.28 - lift}px, 0) scale(0.84) rotate(3deg)`,
        opacity: 1,
        offset: 0.4,
      },
      {
        transform: `translate3d(${dx * 0.72}px, ${dy * 0.66 - lift * 0.4}px, 0) scale(0.6) rotate(-1deg)`,
        opacity: 0.95,
        offset: 0.74,
      },
      {
        transform: `translate3d(${dx}px, ${dy}px, 0) scale(${onLine ? 0.4 : 0.14}) rotate(0deg)`,
        opacity: 0,
        offset: 1,
      },
    ],
    {
      duration: 480,
      easing: "cubic-bezier(0.22, 1, 0.36, 1)",
      fill: "both",
    },
  );

  const cleanup = () => {
    ticket.remove();
    if (!onLine) pulseCart(target);
  };
  animation.addEventListener("finish", cleanup, { once: true });
  animation.addEventListener("cancel", cleanup, { once: true });
}

function pulseCart(target: HTMLElement): void {
  target.classList.remove("pos-cart-target-pulse");
  // Reading offsetWidth restarts the CSS animation when two items land quickly.
  void target.offsetWidth;
  target.classList.add("pos-cart-target-pulse");
  window.setTimeout(() => {
    target.classList.remove("pos-cart-target-pulse");
  }, 700);
}
