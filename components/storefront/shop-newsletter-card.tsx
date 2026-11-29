"use client";

import Link from "next/link";

import { useStorefrontSignUpDoor } from "@/components/storefront/storefront-account-link";
import { readableInkOn } from "@/lib/color-contrast";

/**
 * Sidebar panel pointing at the shopper's real account.
 *
 * This was an email box whose submit handler only called `preventDefault()` — it
 * told the shopper nothing and stored nothing, so anyone who used it became no
 * record at all. It now opens the storefront sign-up sheet (F8).
 *
 * The one filled panel in the sidebar. Its text takes whichever ink reads on
 * the shop's brand colour, and the button is that ink reversed, so a pale or
 * a dark brand both stay legible.
 */
export function ShopNewsletterCard({ primary }: { primary: string | null }) {
  const { href, label, onActivate } = useStorefrontSignUpDoor();
  const ink = primary ? readableInkOn(primary) : null;

  return (
    <aside
      className="rounded-[3px] bg-primary p-4 text-primary-foreground"
      style={primary && ink ? { backgroundColor: primary, color: ink } : undefined}
    >
      <p className="text-[13px] font-semibold leading-tight">
        Offers &amp; restock alerts
      </p>
      <p className="mt-1 text-[12px] leading-relaxed opacity-90">
        Keep them with your orders — no inbox needed.
      </p>
      <Link
        href={href}
        onClick={onActivate}
        className="mt-3 flex h-10 items-center justify-center rounded-[3px] bg-primary-foreground px-3 text-[13px] font-semibold text-primary transition-opacity duration-200 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current focus-visible:ring-offset-2 focus-visible:ring-offset-transparent"
        style={
          primary && ink ? { backgroundColor: ink, color: primary } : undefined
        }
      >
        {label}
      </Link>
    </aside>
  );
}
