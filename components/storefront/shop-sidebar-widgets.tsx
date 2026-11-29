import { Truck } from "lucide-react";

import { ShopNewsletterCard } from "@/components/storefront/shop-newsletter-card";
import { ShopOrderHistoryCard } from "@/components/storefront/shop-order-history-card";
import {
  SHOP_SIDEBAR_CARD,
  SHOP_SIDEBAR_TEXT,
  SHOP_SIDEBAR_TITLE,
} from "@/components/storefront/shop-sidebar-styles";
import { ShopSidebarTopPicksLive } from "@/components/storefront/shop-sidebar-top-picks-live";
import type { PublicCatalogItemCard } from "@/lib/public-storefront";
import { formatDisplayPrice } from "@/lib/public-storefront";

function isHex(v: string | null | undefined): v is string {
  return !!v && /^#[0-9a-fA-F]{6}$/.test(v.trim());
}

/**
 * The Mart sidebar, top to bottom: what to buy (top picks), what the shop
 * offers (free delivery, only when the shop has set a threshold), then the
 * shopper's own corner (orders, account).
 */
export function ShopSidebarWidgets({
  currency,
  featured,
  primaryHex,
  accentHex,
  slug,
  freeDeliveryThreshold,
}: {
  currency: string;
  featured: PublicCatalogItemCard[];
  primaryHex: string | null;
  accentHex: string | null;
  slug: string;
  /**
   * Order value above which delivery is free. Nothing is shown without it:
   * a shop that never promised free delivery must not have it advertised.
   */
  freeDeliveryThreshold?: number | null;
}) {
  const primary = isHex(primaryHex) ? primaryHex.trim() : null;
  const accent = isHex(accentHex) ? accentHex.trim() : null;
  const picks = featured.slice(0, 4);

  return (
    <div className="flex flex-col gap-3">
      {picks.length > 0 ? (
        <ShopSidebarTopPicksLive
          picks={picks}
          currency={currency}
          slug={slug}
          accent={accent}
        />
      ) : null}
      {freeDeliveryThreshold != null && freeDeliveryThreshold > 0 ? (
        <FreeDeliveryCard threshold={freeDeliveryThreshold} currency={currency} />
      ) : null}
      <ShopOrderHistoryCard />
      <ShopNewsletterCard primary={primary} />
    </div>
  );
}

function FreeDeliveryCard({
  threshold,
  currency,
}: {
  threshold: number;
  currency: string;
}) {
  return (
    <aside className={`${SHOP_SIDEBAR_CARD} flex items-start gap-3`}>
      <Truck
        className="mt-0.5 size-5 shrink-0 text-primary"
        strokeWidth={1.75}
        aria-hidden
      />
      <div className="min-w-0">
        <p className={SHOP_SIDEBAR_TITLE}>Free delivery</p>
        <p className={`mt-1 ${SHOP_SIDEBAR_TEXT}`}>
          On orders above{" "}
          <span className="font-semibold tabular-nums text-[var(--storefront-ink,#141816)]">
            {formatDisplayPrice(currency, threshold)}
          </span>
        </p>
      </div>
    </aside>
  );
}
