"use client";

import { useMemo, useRef } from "react";

import { StorefrontCatalogSentinel } from "@/components/storefront/storefront-catalog-sentinel";
import { GrainBowlCard } from "@/components/storefront/templates/store/grain-bowl-card";
import styles from "@/components/storefront/templates/store/grain-bowl.module.css";
import { useStorefrontCatalogPages } from "@/hooks/use-storefront-catalog-pages";
import type { PublicCatalogItemCard } from "@/lib/public-storefront";

/** Empty bowls shown in the grid while the next page is on its way. */
const GHOST_BOWLS = [0, 1, 2, 3];
/** Mirrors the paging hook's default page size. */
const PAGE_SIZE = 24;
/**
 * Pages fetched on scroll before the shopper is asked. A big catalogue that
 * loads forever keeps the footer (hours, address, WhatsApp) out of reach.
 */
const AUTO_PAGES = 2;

/**
 * A grid of bowls that fills itself as the shopper scrolls: the next pages are
 * fetched before they reach the end, empty bowls hold their place while they
 * load, and a failed page offers a retry. After a couple of pages it stops and
 * offers a button instead, so the end of the page stays reachable. Used for
 * search / bin listings and for "Every bin" on the home page.
 */
export function GrainBowlCatalog({
  slug,
  currency,
  heading,
  headingLevel = 1,
  initialItems,
  initialNextCursor,
  totalCount,
  excludeIds,
  q,
  typeId,
  categoryId,
}: {
  slug: string;
  currency: string;
  heading: string;
  /** `2` when the page already has its own `h1` (the home page). */
  headingLevel?: 1 | 2;
  initialItems: PublicCatalogItemCard[];
  initialNextCursor: string | null;
  /** Omit to leave the count out of the heading row. */
  totalCount?: number;
  /** Items already shown higher on the page; later pages skip them. */
  excludeIds?: ReadonlySet<string>;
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
  const items = useMemo(
    () =>
      excludeIds
        ? pages.items.filter((item) => !excludeIds.has(item.id))
        : pages.items,
    [pages.items, excludeIds],
  );
  const Heading = headingLevel === 1 ? "h1" : "h2";

  // The hook loads a page whenever its sentinel nears the viewport, and looks
  // the sentinel up again after each page. Handing the sentinel a spare ref
  // once the automatic pages are used up is what stops it.
  const idleRef = useRef<HTMLDivElement>(null);
  const loadedPages = Math.ceil(
    Math.max(0, pages.items.length - initialItems.length) / PAGE_SIZE,
  );
  const autoOn = loadedPages < AUTO_PAGES;
  const askForMore = !autoOn && pages.hasMore && !pages.loading && !pages.error;

  return (
    <section id="catalog">
      <div className={styles.sectionHead}>
        <Heading className={styles.sectionTitle}>{heading}</Heading>
        {totalCount != null ? (
          <span className={styles.sectionMeta}>
            {totalCount} {totalCount === 1 ? "item" : "items"}
          </span>
        ) : null}
      </div>

      {items.length === 0 && !pages.hasMore ? (
        <div className={styles.empty}>
          Nothing in this bin right now. Try another one, or search by name.
        </div>
      ) : (
        <div className={styles.grid}>
          {items.map((item) => (
            <GrainBowlCard key={item.id} item={item} currency={currency} />
          ))}
          {pages.loading
            ? GHOST_BOWLS.map((i) => (
                <div key={`ghost-${i}`} className={styles.ghost} aria-hidden>
                  <span className={styles.ghostBowl} />
                  <span className={styles.ghostLine} />
                  <span className={styles.ghostLineShort} />
                </div>
              ))
            : null}
        </div>
      )}

      <div className={styles.pager}>
        <StorefrontCatalogSentinel
          sentinelRef={autoOn ? pages.sentinelRef : idleRef}
          hasMore={autoOn && pages.hasMore}
          loading={pages.loading}
          error={pages.error}
          willAutoRetry={pages.willAutoRetry}
          exhausted={!pages.hasMore && items.length > 0}
          onRetry={pages.retry}
          onRequestMore={() => void pages.loadMore()}
          variant="quiet"
        />
        {pages.loading ? (
          <p className={styles.pagerNote}>Filling the next bowls…</p>
        ) : null}
        {askForMore ? (
          <button
            type="button"
            className={styles.pagerMore}
            onClick={() => void pages.loadMore()}
          >
            Show more bowls
          </button>
        ) : null}
      </div>
    </section>
  );
}
