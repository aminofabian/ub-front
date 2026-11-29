"use client";

import { StorefrontCatalogSentinel } from "@/components/storefront/storefront-catalog-sentinel";
import { GrainBowlCard } from "@/components/storefront/templates/store/grain-bowl-card";
import styles from "@/components/storefront/templates/store/grain-bowl.module.css";
import { useStorefrontCatalogPages } from "@/hooks/use-storefront-catalog-pages";
import type { PublicCatalogItemCard } from "@/lib/public-storefront";

export function GrainBowlCatalog({
  slug,
  currency,
  heading,
  initialItems,
  initialNextCursor,
  totalCount,
  q,
  typeId,
  categoryId,
}: {
  slug: string;
  currency: string;
  heading: string;
  initialItems: PublicCatalogItemCard[];
  initialNextCursor: string | null;
  totalCount?: number;
  q?: string;
  typeId?: string;
  categoryId?: string;
}) {
  const pages = useStorefrontCatalogPages({
    slug,
    initialItems,
    initialNextCursor,
    query: { q, typeId, categoryId },
  });
  const items = pages.items;
  const count = totalCount ?? items.length;

  return (
    <section id="catalog">
      <div className={styles.sectionHead}>
        <h1 className={styles.sectionTitle}>{heading}</h1>
        <span className={styles.sectionMeta}>
          {count} {count === 1 ? "item" : "items"}
        </span>
      </div>

      {items.length === 0 ? (
        <div className={styles.empty}>
          Nothing in this bin right now. Try another one, or search by name.
        </div>
      ) : (
        <div className={styles.grid}>
          {items.map((item) => (
            <GrainBowlCard key={item.id} item={item} currency={currency} />
          ))}
        </div>
      )}

      <StorefrontCatalogSentinel
        sentinelRef={pages.sentinelRef}
        hasMore={pages.hasMore}
        loading={pages.loading}
        error={pages.error}
        willAutoRetry={pages.willAutoRetry}
        exhausted={!pages.hasMore && items.length > 0}
        onRetry={pages.retry}
        onRequestMore={() => void pages.loadMore()}
      />
    </section>
  );
}
