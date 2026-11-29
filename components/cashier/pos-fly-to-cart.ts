/**
 * A small receipt flies from the product tile to the cart. It uses the Web Animations API (Chrome 36+, Safari 13.1+)
 * and a plain DOM node, so the cashier keeps one compositor animation and the grid never re-renders for it.
 */
export function flyToCart(
  source: HTMLElement | null | undefined,
  label: string,
): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  if (!source || !source.isConnected) return;

  const targets = Array.from(
    document.querySelectorAll<HTMLElement>("[data-pos-cart-target]"),
  );
  const target = targets.find((el) => {
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  });
  if (!target) return;

  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  if (reduced) {
    pulseCart(target);
    return;
  }

  const animate = typeof Element !== "undefined" && "animate" in Element.prototype;
  if (!animate) {
    pulseCart(target);
    return;
  }

  const from = source.getBoundingClientRect();
  const to = target.getBoundingClientRect();
  if (from.width <= 0 || from.height <= 0) return;

  const width = 82;
  const height = 38;
  const startX = from.left + from.width / 2 - width / 2;
  const startY = from.top + from.height / 2 - height / 2;
  const dx = to.left + to.width / 2 - (startX + width / 2);
  const dy = to.top + to.height / 2 - (startY + height / 2);
  const lift = Math.min(130, 42 + Math.abs(dx) * 0.16);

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
        transform: "translate3d(0, 0, 0) scale(0.58) rotate(-7deg)",
        opacity: 0.95,
        offset: 0,
      },
      {
        transform: `translate3d(${dx * 0.34}px, ${dy * 0.28 - lift}px, 0) scale(0.82) rotate(3deg)`,
        opacity: 1,
        offset: 0.42,
      },
      {
        transform: `translate3d(${dx * 0.7}px, ${dy * 0.64 - lift * 0.45}px, 0) scale(0.62) rotate(-2deg)`,
        opacity: 0.92,
        offset: 0.74,
      },
      {
        transform: `translate3d(${dx}px, ${dy}px, 0) scale(0.12) rotate(0deg)`,
        opacity: 0,
        offset: 1,
      },
    ],
    {
      duration: 580,
      easing: "cubic-bezier(0.22, 0.8, 0.22, 1)",
      fill: "both",
    },
  );

  const cleanup = () => {
    ticket.remove();
    pulseCart(target);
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
