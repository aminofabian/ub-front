"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import {
  SHOP_SIDEBAR_CARD,
  SHOP_SIDEBAR_TEXT,
  SHOP_SIDEBAR_TITLE,
} from "@/components/storefront/shop-sidebar-styles";
import { getSessionTokens, hasAccessSession } from "@/lib/auth";
import { APP_ROUTES } from "@/lib/config";

export function ShopOrderHistoryCard() {
  const [signedIn, setSignedIn] = useState(false);
  const [mounted, setMounted] = useState(false);

  const sync = useCallback(() => {
    // Browser sessions are cookie-only: there is no JS-readable token, so go
    // by the session claims as well.
    setSignedIn(hasAccessSession() || getSessionTokens() != null);
  }, []);

  useEffect(() => {
    setMounted(true);
    sync();
    window.addEventListener("storage", sync);
    window.addEventListener("focus", sync);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener("focus", sync);
    };
  }, [sync]);

  const loginHref = `${APP_ROUTES.login}?next=${encodeURIComponent(APP_ROUTES.shopAccount)}`;
  const href = mounted && signedIn ? APP_ROUTES.shopAccount : loginHref;
  const cta = !mounted ? "…" : signedIn ? "View orders" : "Sign in";
  const description =
    mounted && signedIn
      ? "View past orders and reorder from your account."
      : "Sign in to view past orders and reorder.";

  return (
    <aside className={SHOP_SIDEBAR_CARD}>
      <p className={SHOP_SIDEBAR_TITLE}>Order history</p>
      <p className={`mt-1 ${SHOP_SIDEBAR_TEXT}`}>{description}</p>
      {/* Quiet on purpose: the sign-up panel below carries the one filled action. */}
      <Link
        href={href}
        className="mt-3 inline-flex h-10 w-full items-center justify-center rounded-[3px] border border-[var(--storefront-card-border-hover,#c8cdc8)] text-[13px] font-semibold text-[var(--storefront-ink,#141816)] transition-colors duration-200 hover:border-[var(--storefront-ink,#141816)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
      >
        {cta}
      </Link>
    </aside>
  );
}
