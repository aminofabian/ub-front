"use client";

import { useEffect, type CSSProperties, type ReactNode } from "react";
import { ArrowLeft, X } from "lucide-react";

import { grainBowlFontVariables } from "@/components/storefront/templates/store/grain-bowl-fonts";
import styles from "@/components/storefront/templates/store/grain-bowl.module.css";
import { cn } from "@/lib/utils";

const PORTAL_KEYS = [
  "--font-gb-body",
  "--font-gb-display",
  "--gb-gold",
  "--gb-butter",
  "--gb-butter-deep",
  "--gb-tile",
  "--gb-sheet",
  "--gb-ink",
  "--gb-muted",
  "--gb-line",
  "--gb-paper",
] as const;

/**
 * Account and delivery dialogs portal to `document.body`, outside the theme
 * root. While Grain bowl is on screen, the resolved tokens live on `<html>`
 * so those sheets can read them.
 */
export function GrainBowlPortalTheme({ style }: { style: CSSProperties }) {
  const serialized = JSON.stringify(style);
  useEffect(() => {
    const html = document.documentElement;
    const root = document.querySelector('[data-store-theme-id="grain-bowl"]');
    const computed = root instanceof HTMLElement ? getComputedStyle(root) : null;
    const restore = new Map<string, string>();
    const set = (key: string, value: string) => {
      const next = value.trim();
      if (!next) return;
      if (!restore.has(key)) restore.set(key, html.style.getPropertyValue(key));
      html.style.setProperty(key, next);
    };
    const parsed = JSON.parse(serialized) as Record<string, unknown>;
    for (const [key, value] of Object.entries(parsed)) {
      if (key.startsWith("--") && typeof value === "string") set(key, value);
    }
    if (computed) {
      for (const key of PORTAL_KEYS) set(key, computed.getPropertyValue(key));
    }
    html.classList.add("gb-portals");
    return () => {
      html.classList.remove("gb-portals");
      for (const [key, prev] of restore) {
        if (prev) html.style.setProperty(key, prev);
        else html.style.removeProperty(key);
      }
    };
  }, [serialized]);
  return null;
}

type Props = {
  onClose: () => void;
  children: ReactNode;
  className?: string;
  orderPlaced?: boolean;
  thankYou?: boolean;
};

/** Grain bowl checkout — the weighing sheet, continued into the order. */
export function GrainBowlCheckoutChrome({
  onClose,
  children,
  className,
  orderPlaced = false,
  thankYou = false,
}: Props) {
  const exitHint = thankYou
    ? "Back to the bins"
    : orderPlaced
      ? "Leave checkout — your order is saved"
      : "Close checkout";

  const title = thankYou
    ? "Packed"
    : orderPlaced
      ? "Your order"
      : "Pack this order";

  const meta = thankYou
    ? "We'll have it ready"
    : orderPlaced
      ? "Saved at the counter"
      : "Tell us how much, and where it goes";

  return (
    <div className={cn(styles.checkoutShell, grainBowlFontVariables, className)}>
      <header className={styles.checkoutHead}>
        <button
          type="button"
          onClick={onClose}
          className={styles.cartCloseBtn}
          aria-label={exitHint}
          title={exitHint}
        >
          <ArrowLeft className="size-4" aria-hidden />
        </button>
        <div className={styles.cartHeadCopy}>
          <h2 className={styles.checkoutTitle}>{title}</h2>
          <p className={styles.cartHeadMeta}>{meta}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className={styles.cartCloseBtn}
          aria-label={exitHint}
          title={exitHint}
        >
          <X className="size-4" aria-hidden />
        </button>
      </header>
      <div className={styles.checkoutBody}>{children}</div>
    </div>
  );
}
