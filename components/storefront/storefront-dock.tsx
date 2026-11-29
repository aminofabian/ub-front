"use client";

import { MessageCircle, Plus, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { readableInkOn } from "@/lib/color-contrast";
import { useStorefrontDock } from "@/lib/storefront-dock";
import { cn } from "@/lib/utils";

const HINT_SEEN_KEY = "ub.dockHintSeen.v1";
/** How long the one-time label stays out beside the dock. */
const HINT_MS = 6000;
/** After this long without scrolling, a tucked dock comes back. */
const SETTLE_MS = 900;

/**
 * One corner button for a shop page, in place of separate floating bubbles.
 *
 * - With nothing else registered it is simply the chat button.
 * - When a feature has registered an offer (see `lib/storefront-dock.ts`), a
 *   press opens a short menu: the chat, then each offer.
 * - It tucks toward the screen edge while the shopper scrolls down, and comes
 *   back when they scroll up or pause — out of the way while reading shelves.
 * - A new offer is announced once per visit by a label that slides out and
 *   retracts on its own. Nothing pulses.
 */
export function StorefrontDock({
  chatOpen,
  onToggleChat,
  unread,
  live,
  busy,
  teamName,
  accentHex,
}: {
  chatOpen: boolean;
  onToggleChat: () => void;
  unread: number;
  live: boolean;
  busy: boolean;
  teamName: string;
  accentHex?: string | null;
}) {
  const pathname = usePathname();
  const { offers, phoneCornerTaken } = useStorefrontDock();
  const [menuOpen, setMenuOpen] = useState(false);
  const [tucked, setTucked] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const hasMenu = offers.length > 0 && !chatOpen;
  const firstOffer = offers[0];

  // Tuck while scrolling down. The shop scrolls inside a panel, not the
  // window, and scroll events do not bubble, so listen in the capture phase.
  useEffect(() => {
    const last = new WeakMap<EventTarget, number>();
    let settle: number | null = null;
    const onScroll = (event: Event) => {
      const target = event.target;
      if (!target) return;
      const top =
        target instanceof Element
          ? target.scrollTop
          : (document.scrollingElement?.scrollTop ?? 0);
      const before = last.get(target);
      last.set(target, top);
      if (before == null || Math.abs(top - before) < 4) return;
      setTucked(top > before);
      if (settle) window.clearTimeout(settle);
      settle = window.setTimeout(() => setTucked(false), SETTLE_MS);
    };
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => {
      document.removeEventListener("scroll", onScroll, { capture: true });
      if (settle) window.clearTimeout(settle);
    };
  }, []);

  // Announce a new offer once per visit.
  useEffect(() => {
    if (!firstOffer?.hint) return undefined;
    try {
      if (sessionStorage.getItem(HINT_SEEN_KEY) === firstOffer.id) return undefined;
      sessionStorage.setItem(HINT_SEEN_KEY, firstOffer.id);
    } catch {
      /* private mode: show it, it only costs a label */
    }
    setHint(firstOffer.hint);
    const t = window.setTimeout(() => setHint(null), HINT_MS);
    return () => window.clearTimeout(t);
  }, [firstOffer?.id, firstOffer?.hint]);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPointer);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onPointer);
    };
  }, [menuOpen]);

  useEffect(() => {
    if (!hasMenu) setMenuOpen(false);
  }, [hasMenu]);

  const ink = accentHex ? readableInkOn(accentHex) : null;
  const leftOnPhones = phoneCornerTaken;
  const away = tucked && !menuOpen && !chatOpen && unread === 0 && !hint;

  const press = () => {
    setHint(null);
    if (hasMenu) setMenuOpen((value) => !value);
    else onToggleChat();
  };

  const rowClass =
    "flex h-11 items-center gap-2.5 whitespace-nowrap rounded-full border border-[var(--storefront-card-border,#e2e5e2)] bg-[var(--storefront-paper-elevated,#fff)] px-4 text-[13px] font-semibold text-[var(--storefront-ink,#141816)] shadow-[0_10px_24px_-12px_rgba(20,24,22,0.45)] transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[var(--storefront-card-border-hover,#c8cdc8)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 motion-reduce:transition-none";

  return (
    <div
      ref={rootRef}
      className={cn(
        "fixed z-40 flex flex-col gap-2 transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
        "bottom-[calc(env(safe-area-inset-bottom,0px)+1.15rem)]",
        // A phone product page has its add-to-cart bar along the foot of the screen.
        (pathname ?? "").startsWith("/products/") &&
          "max-sm:bottom-[calc(env(safe-area-inset-bottom,0px)+5.75rem)]",
        leftOnPhones
          ? "left-4 items-start md:left-auto md:right-4 md:items-end"
          : "right-4 items-end",
        // Tucked: most of the button slides past the screen edge; a sliver stays to grab.
        away &&
          (leftOnPhones
            ? "max-md:-translate-x-9 md:translate-x-9 opacity-60 motion-reduce:translate-x-0"
            : "translate-x-9 opacity-60 motion-reduce:translate-x-0"),
      )}
    >
      {hasMenu ? (
        <div
          id="storefront-dock-menu"
          className={cn(
            "flex flex-col gap-2",
            leftOnPhones ? "items-start md:items-end" : "items-end",
            !menuOpen && "pointer-events-none",
          )}
          aria-hidden={!menuOpen}
        >
          {offers.map((offer, i) => (
            <button
              key={offer.id}
              type="button"
              tabIndex={menuOpen ? 0 : -1}
              onClick={() => {
                setMenuOpen(false);
                offer.open();
              }}
              className={cn(
                rowClass,
                menuOpen ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0",
              )}
              style={{
                transitionDelay: menuOpen
                  ? `${(offers.length - i) * 40}ms`
                  : "0ms",
              }}
            >
              {offer.label}
            </button>
          ))}
          <button
            type="button"
            tabIndex={menuOpen ? 0 : -1}
            onClick={() => {
              setMenuOpen(false);
              onToggleChat();
            }}
            className={cn(
              rowClass,
              menuOpen ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0",
            )}
          >
            <MessageCircle className="size-4" aria-hidden />
            Chat with {teamName}
            {unread > 0 ? (
              <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold leading-none text-primary-foreground">
                {unread > 9 ? "9+" : unread}
              </span>
            ) : null}
          </button>
        </div>
      ) : null}

      <div className="relative flex">
        <button
          type="button"
          onClick={press}
          aria-label={
            chatOpen
              ? "Close chat"
              : hasMenu
                ? menuOpen
                  ? "Close shop help menu"
                  : "Open shop help menu"
                : `Chat with ${teamName}`
          }
          aria-expanded={hasMenu ? menuOpen : undefined}
          aria-controls={hasMenu ? "storefront-dock-menu" : undefined}
          className={cn(
            "support-chat-theme group relative flex size-12 shrink-0 items-center justify-center rounded-full outline-none transition-[transform,box-shadow,background-color] duration-200 active:scale-[0.96] motion-reduce:transition-none",
            "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
            chatOpen
              ? "bg-foreground text-background shadow-[var(--conversation-shadow-lift)]"
              : "bg-primary text-primary-foreground shadow-[var(--conversation-shadow-lift)]",
          )}
          style={
            !chatOpen && accentHex && ink
              ? { backgroundColor: accentHex, color: ink }
              : undefined
          }
        >
          {chatOpen ? (
            <X className="size-5" strokeWidth={2.25} aria-hidden />
          ) : hasMenu ? (
            <Plus
              className={cn(
                "size-5 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
                menuOpen && "rotate-45",
              )}
              strokeWidth={2.25}
              aria-hidden
            />
          ) : (
            <MessageCircle className="size-5" strokeWidth={2} aria-hidden />
          )}
          <span
            className={cn(
              "absolute bottom-0 right-0 size-3 rounded-full border-2 border-background",
              live
                ? "bg-[var(--conversation-online)]"
                : busy
                  ? "bg-[var(--conversation-away)]"
                  : "bg-white/55",
            )}
            title={live ? "Connected" : busy ? "Connecting…" : "Offline"}
            aria-hidden
          />
          {unread > 0 && !chatOpen ? (
            <span className="absolute -right-1 -top-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-background bg-[var(--conversation-accent-ink)] px-1 text-[10px] font-bold leading-none text-[var(--conversation-accent)] shadow-sm">
              {unread > 9 ? "9+" : unread}
            </span>
          ) : null}
        </button>

        {firstOffer?.hint ? (
          <button
            type="button"
            tabIndex={hint ? 0 : -1}
            aria-hidden={!hint}
            onClick={() => {
              setHint(null);
              firstOffer.open();
            }}
            className={cn(
              rowClass,
              "absolute top-1/2 h-10 -translate-y-1/2 px-3.5 text-[12.5px]",
              leftOnPhones
                ? "max-md:left-full max-md:ml-2 md:right-full md:mr-2"
                : "right-full mr-2",
              hint && !menuOpen
                ? "translate-x-0 opacity-100"
                : cn(
                    "pointer-events-none opacity-0",
                    leftOnPhones
                      ? "max-md:-translate-x-2 md:translate-x-2"
                      : "translate-x-2",
                  ),
            )}
          >
            {firstOffer.hint}
          </button>
        ) : null}
      </div>
    </div>
  );
}
