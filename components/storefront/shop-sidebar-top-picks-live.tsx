"use client";

import Image from "next/image";
import Link from "next/link";
import { useMemo, useState } from "react";

import { ShopQuickAddButton } from "@/components/storefront/shop-quick-add-button";
import {
  SHOP_SIDEBAR_CARD,
  SHOP_SIDEBAR_TITLE,
} from "@/components/storefront/shop-sidebar-styles";
import { useStorefrontCatalogSync } from "@/hooks/use-storefront-catalog-sync";
import { shopItemPathFromCard } from "@/lib/config";
import type { PublicCatalogItemCard } from "@/lib/public-storefront";
import {
  catalogStockStatus,
  formatDisplayPrice,
} from "@/lib/public-storefront";

export function ShopSidebarTopPicksLive({
  picks: initialPicks,
  currency,
  slug,
  accent,
}: {
  picks: PublicCatalogItemCard[];
  currency: string;
  slug: string;
  accent: string | null;
}) {
  const [picks, setPicks] = useState(initialPicks);

  useStorefrontCatalogSync({
    slug,
    items: picks,
    setItems: setPicks,
  });

  const visiblePicks = useMemo(
    () => picks.filter((item) => catalogStockStatus(item.qtyOnHand) !== "out_of_stock"),
    [picks],
  );

  if (visiblePicks.length === 0) {
    return null;
  }

  return (
    <aside className={SHOP_SIDEBAR_CARD}>
      <p className={SHOP_SIDEBAR_TITLE}>Top picks</p>
      <ul className="mt-2 divide-y divide-[var(--storefront-card-border,#e2e5e2)]">
        {visiblePicks.map((item) => {
          const title = item.variantName
            ? `${item.name} ${item.variantName}`
            : item.name;
          const price = formatDisplayPrice(currency, item.price);

          return (
            <li key={item.id} className="flex items-center gap-3 py-2.5 last:pb-0">
              <Link
                href={shopItemPathFromCard(item)}
                className="relative size-11 shrink-0 overflow-hidden rounded-[3px] border border-[var(--storefront-card-border,#e2e5e2)] bg-[var(--storefront-paper,#fafaf8)]"
              >
                {item.imageUrl ? (
                  <Image
                    src={item.imageUrl}
                    alt=""
                    fill
                    sizes="44px"
                    className="object-contain p-1"
                    unoptimized
                  />
                ) : (
                  <span className="absolute inset-0 flex items-center justify-center text-[12px] font-semibold text-[var(--storefront-ink-muted,#5c6560)]">
                    {item.name.slice(0, 1).toUpperCase()}
                  </span>
                )}
              </Link>
              <div className="min-w-0 flex-1">
                <Link
                  href={shopItemPathFromCard(item)}
                  className="line-clamp-2 text-[12.5px] font-medium leading-snug text-[var(--storefront-ink,#141816)] underline-offset-2 hover:underline"
                >
                  {title}
                </Link>
                <div className="mt-0.5 flex items-center gap-1.5">
                  <span className="text-[13px] font-bold tabular-nums text-[var(--storefront-ink,#141816)]">
                    {price}
                  </span>
                </div>
              </div>
              <ShopQuickAddButton
                slug={slug}
                itemId={item.id}
                ariaLabel={`Add ${title} to basket`}
                accentHex={accent}
                size="sm"
                variant="icon"
              />
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
