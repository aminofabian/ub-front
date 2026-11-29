"use client";

import Image from "next/image";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";

import { useStorefrontLiveDesign } from "@/components/storefront/storefront-staff-edit";
import { StorefrontHeroSection } from "@/components/storefront/sections/hero-section";
import {
  resolveNativeHeroHeadline,
  StorefrontNativeHeroEditFrame,
} from "@/components/storefront/storefront-native-hero-copy";
import {
  GrainBowlAddButton,
  GrainBowlCard,
  GrainBowlPlus,
} from "@/components/storefront/templates/store/grain-bowl-card";
import { GrainBowlCatalog } from "@/components/storefront/templates/store/grain-bowl-catalog";
import { grainBowlFontVariables } from "@/components/storefront/templates/store/grain-bowl-fonts";
import { grainBowlPaletteVars } from "@/components/storefront/templates/store/grain-bowl-palette";
import styles from "@/components/storefront/templates/store/grain-bowl.module.css";
import type { StoreHomeTemplateProps } from "@/components/storefront/templates/types";
import { filterShopperTypes } from "@/components/storefront/shop-type-filters";
import { APP_ROUTES } from "@/lib/config";
import {
  formatDisplayPrice,
  type PublicCatalogItemCard,
} from "@/lib/public-storefront";
import {
  resolveStorefrontDesign,
  storefrontSectionConfig,
  type StorefrontHeroSectionSettings,
} from "@/lib/storefront-design";
import { themeOptionVars } from "@/lib/storefront-theme-options";
import { shopItemPathFromCard } from "@/lib/shop-item-url";
import { shopListPath } from "@/lib/shop-url";
import { cn } from "@/lib/utils";

/** Loose grains around the hero bowls — decoration only. */
const GRAINS: readonly CSSProperties[] = [
  { top: "1%", left: "40%", transform: "rotate(24deg)" },
  { top: "12%", left: "98%", transform: "rotate(-40deg)" },
  { top: "44%", left: "1%", transform: "rotate(70deg)" },
  { top: "52%", left: "99%", transform: "rotate(-18deg)" },
  { top: "93%", left: "58%", transform: "rotate(48deg)" },
  { top: "99%", left: "76%", transform: "rotate(-62deg)" },
  { top: "86%", left: "97%", transform: "rotate(12deg)" },
];

/** Bring a part of the page into view without a jump cut. */
function scrollToId(id: string) {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  document
    .getElementById(id)
    ?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
}

function Leaf({ className }: { className: string }) {
  return (
    <svg
      className={cn(styles.leaf, className)}
      viewBox="0 0 48 30"
      fill="none"
      aria-hidden
    >
      <path
        d="M2 15C10 3 26 0 46 6 40 22 22 30 2 15Z"
        fill="currentColor"
      />
      <path
        d="M4 15c12-2 24-4 38-8"
        stroke="rgba(255,255,255,0.55)"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

function Bowl({
  item,
  imageUrl,
  className,
  sizes,
  priority,
}: {
  item: PublicCatalogItemCard | null;
  imageUrl: string | null;
  className: string;
  sizes: string;
  priority?: boolean;
}) {
  const well: ReactNode = (
    <span className={styles.bowlRim}>
    <span className={styles.bowlWell}>
      {imageUrl ? (
        <Image
          src={imageUrl}
          alt=""
          fill
          sizes={sizes}
          priority={priority}
          unoptimized
        />
      ) : (
        <span className={styles.placeholder} aria-hidden />
      )}
    </span>
    </span>
  );
  if (!item) {
    return <span className={cn(styles.bowl, className)}>{well}</span>;
  }
  return (
    <Link
      href={shopItemPathFromCard(item) || APP_ROUTES.shop}
      className={cn(styles.bowl, className)}
      aria-label={item.name}
    >
      {well}
    </Link>
  );
}

/**
 * THESIS: A cereal shop's weighing sheet — what is in the bins today and what
 * a kilo costs — not a supermarket aisle painted yellow.
 * OWN-WORLD: Butter rail on a porcelain sheet, maize-gold rims, one leaf-green
 * tile; Fraunces for every number, Plus Jakarta for the rest.
 * STORY: Read the sheet, pick a bin, lift a bowl into the basket.
 * FIRST VIEWPORT: Rail of shop facts and bins, shop name, one big bowl with
 * the seller's price card standing in it, loose grain.
 * FORM: Dashboard sheet with a left rail; products are round, never boxed.
 */
export function GrainBowlStoreHome(props: StoreHomeTemplateProps) {
  const {
    slug,
    themeId,
    currency,
    catalogItems,
    nextCursor,
    totalCount,
    q,
    categoryId,
    typeId,
    categoryHeading,
    featured,
    heroTitle,
    types,
    announcement,
    areaLabel,
    branchHint,
    logoUrl,
    logoDarkUrl,
    heroBannerUrls,
    showcaseImage,
    landingContent,
    primaryHex,
    accentHex,
    design: designProp,
  } = props;
  const design = useStorefrontLiveDesign(designProp ?? null);
  const optionVars = themeOptionVars(themeId, design?.theme ?? null);

  const heroSection = storefrontSectionConfig(design, "hero");
  const heroOn = heroSection?.enabled === true;
  const heroSettings = heroSection?.settings as
    | StorefrontHeroSectionSettings
    | undefined;
  const headline = resolveNativeHeroHeadline(
    heroSettings,
    announcement,
    heroTitle,
  );
  const productsConfig = storefrontSectionConfig(design, "products");
  const productsOn = productsConfig ? productsConfig.enabled : true;
  const buttons = resolveStorefrontDesign(design).buttons;

  const bins = filterShopperTypes(types);
  const listing = Boolean(q?.trim() || categoryId?.trim() || typeId?.trim());

  const seen = new Set<string>();
  const lead: PublicCatalogItemCard[] = [];
  for (const item of [...featured, ...catalogItems]) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    lead.push(item);
    if (lead.length >= 8) break;
  }
  const board = catalogItems.filter((item) => !seen.has(item.id)).slice(0, 8);
  const boardMax = board.reduce((max, item) => Math.max(max, item.price ?? 0), 0);
  // Everything after the bowls and the board keeps loading as the shopper
  // scrolls. Later pages can repeat a featured item, so those are skipped.
  const shownIds = new Set([...seen, ...board.map((item) => item.id)]);
  const rest = catalogItems.filter((item) => !shownIds.has(item.id));

  const shown = [...lead, ...board];
  const priced = shown.filter((item) => item.price != null);
  const cheapest = priced.reduce<PublicCatalogItemCard | null>(
    (min, item) =>
      min == null || (item.price ?? 0) < (min.price ?? 0) ? item : min,
    null,
  );
  const units = Array.from(
    new Set(
      shown
        .map((item) => item.unitType?.trim())
        .filter((u): u is string => Boolean(u)),
    ),
  ).slice(0, 3);

  const wa =
    landingContent?.whatsapp?.replace(/\D/g, "") ||
    landingContent?.phone?.replace(/\D/g, "") ||
    "";
  const locality =
    Array.from(
      new Set([areaLabel?.trim(), branchHint?.trim()].filter(Boolean)),
    ).join(" · ") || null;
  const hours = landingContent?.hours?.trim() || null;
  const phone = landingContent?.phone?.trim() || null;
  const address = landingContent?.address?.trim() || null;
  const shelfCount = totalCount ?? null;

  // The big bowl and its price card are one thing: prefer an item that has a
  // photo, so the card never describes a bowl of something else.
  const pick = lead.find((item) => item.imageUrl) ?? lead[0] ?? null;
  const banner =
    (heroBannerUrls ?? []).map((u) => u.trim()).find(Boolean) ||
    showcaseImage?.trim() ||
    null;
  const pickUnit = pick?.unitType?.trim();
  // The small bowl holds the shop's own photo when there is one.
  const sideItem = banner
    ? null
    : (lead.find((item) => item.imageUrl && item.id !== pick?.id) ?? null);
  const sideImage = banner ?? sideItem?.imageUrl ?? null;

  const rail = (
    <aside className={styles.rail} aria-label="About this shop">
      <div className={styles.railInner}>
      <p className={styles.railTitle}>Shop sheet</p>
      {shelfCount != null ? (
        <div className={styles.stat}>
          <span className={styles.statLabel}>On the shelf</span>
          <span className={styles.statValue}>{shelfCount}</span>
          <span className={styles.statSub}>
            {shelfCount === 1 ? "item" : "items"} to order
          </span>
        </div>
      ) : null}
      {cheapest?.price != null ? (
        <div className={styles.stat}>
          <span className={styles.statLabel}>Prices from</span>
          <span className={styles.statValue}>
            {formatDisplayPrice(currency, cheapest.price)}
          </span>
          <span className={styles.statSub}>
            {cheapest.unitType?.trim()
              ? `per ${cheapest.unitType.trim()} · `
              : ""}
            {cheapest.name}
          </span>
        </div>
      ) : null}
      {units.length > 0 ? (
        <div className={styles.stat}>
          <span className={styles.statLabel}>Sold by</span>
          <span className={cn(styles.statValue, styles.statValueText)}>
            {units.join(" · ")}
          </span>
        </div>
      ) : null}
      {hours ? (
        <div className={styles.stat}>
          <span className={styles.statLabel}>Open</span>
          <span className={cn(styles.statValue, styles.statValueText)}>
            {hours}
          </span>
        </div>
      ) : null}
      {locality || address ? (
        <div className={styles.stat}>
          <span className={styles.statLabel}>Find us</span>
          <span className={cn(styles.statValue, styles.statValueText)}>
            {address || locality}
          </span>
        </div>
      ) : null}
      {bins.length > 1 ? (
        <nav className={styles.railBins} aria-label="Bins">
          <p className={styles.railBinsTitle}>Bins</p>
          {bins.map((bin) => (
            <Link
              key={bin.id}
              href={shopListPath({ typeId: bin.id })}
              className={styles.railBin}
            >
              <span>{bin.label}</span>
              <span className={styles.railBinDots} aria-hidden />
              {bin.itemCount != null ? (
                <span className={styles.railBinCount}>{bin.itemCount}</span>
              ) : null}
            </Link>
          ))}
        </nav>
      ) : null}
      {wa ? (
        <a className={styles.railCta} href={`https://wa.me/${wa}`}>
          Ask on WhatsApp
        </a>
      ) : null}
      </div>
    </aside>
  );

  return (
    <div
      className={cn(styles.root, styles.body, grainBowlFontVariables)}
      data-store-theme-id="grain-bowl"
      style={{ ...grainBowlPaletteVars(primaryHex), ...optionVars }}
    >
      <div id="gb-top" className={styles.page}>
        <div className={styles.sheet}>
          {rail}
          <div className={styles.main}>
            {listing ? (
              <GrainBowlCatalog
                slug={slug}
                currency={currency}
                heading={
                  categoryHeading?.trim() ||
                  (q?.trim() ? `Results for “${q.trim()}”` : "All bins")
                }
                initialItems={catalogItems}
                initialNextCursor={nextCursor}
                totalCount={totalCount}
                q={q}
                typeId={typeId}
                categoryId={categoryId}
              />
            ) : heroOn ? (
              <StorefrontHeroSection
                title={heroTitle}
                tagline={
                  heroSettings?.headline.trim()
                    ? heroSettings.headline
                    : announcement
                }
                subheadline={heroSettings?.subheadline ?? null}
                height={heroSettings?.height ?? "large"}
                overlay={heroSettings?.overlay ?? "dark"}
                showCta={heroSettings?.showCta ?? true}
                showWhatsapp={heroSettings?.showWhatsapp ?? true}
                buttons={buttons}
                branchHint={branchHint}
                areaLabel={areaLabel}
                primaryHex={primaryHex}
                accentHex={accentHex}
                showcaseImage={showcaseImage}
                logoUrl={logoUrl}
                logoDarkUrl={logoDarkUrl}
                heroBannerUrls={heroBannerUrls}
                design={design}
                whatsappNumber={
                  landingContent?.whatsapp ?? landingContent?.phone ?? null
                }
                ctaAnchor="#bowls"
              />
            ) : (
              <StorefrontNativeHeroEditFrame>
                <section className={styles.hero} aria-label={headline}>
                  <div>
                    <h1 className={styles.heroTitle}>{headline}</h1>
                    <p className={styles.heroLead}>
                      {landingContent?.subheadline?.trim() ||
                        `Pick a bin, choose how much, and ${heroTitle} packs it for you.`}
                    </p>
                    <div className={styles.heroActions}>
                      <button
                        type="button"
                        className={styles.heroCta}
                        onClick={() => scrollToId("bowls")}
                      >
                        See today’s bowls
                      </button>
                      {wa ? (
                        <a
                          href={`https://wa.me/${wa}`}
                          className={styles.heroLink}
                        >
                          Ask on WhatsApp
                        </a>
                      ) : null}
                    </div>
                  </div>

                  <div className={styles.heroArt}>
                    <Leaf className={styles.leafA} />
                    <Leaf className={styles.leafB} />
                    {GRAINS.map((style, i) => (
                      <span
                        key={i}
                        className={styles.grain}
                        style={style}
                        aria-hidden
                      />
                    ))}
                    {sideImage ? (
                      <Bowl
                        item={sideItem}
                        imageUrl={sideImage}
                        className={styles.bowlSide}
                        sizes="124px"
                      />
                    ) : null}
                    <Bowl
                      item={pick}
                      imageUrl={pick?.imageUrl ?? null}
                      className={styles.bowlMain}
                      sizes="(min-width: 760px) 304px, 66vw"
                      priority
                    />
                    {pick ? (
                      <div className={styles.tag}>
                        <Link
                          href={shopItemPathFromCard(pick) || APP_ROUTES.shop}
                          className={styles.tagName}
                        >
                          {pick.name}
                        </Link>
                        {pick.price != null ? (
                          <p className={styles.tagPrice}>
                            {formatDisplayPrice(currency, pick.price)}
                            <small>{pickUnit ? `per ${pickUnit}` : "each"}</small>
                          </p>
                        ) : null}
                        {pick.savedAmount != null && pick.savedAmount > 0 ? (
                          <p className={styles.tagSave}>
                            Save{" "}
                            {formatDisplayPrice(currency, pick.savedAmount)}
                            {pick.discountName?.trim()
                              ? ` · ${pick.discountName.trim()}`
                              : ""}
                          </p>
                        ) : null}
                        <GrainBowlAddButton
                          item={pick}
                          className={styles.tagAdd}
                        >
                          Add to basket
                        </GrainBowlAddButton>
                      </div>
                    ) : null}
                  </div>
                </section>
              </StorefrontNativeHeroEditFrame>
            )}

            {listing || !productsOn ? null : (
              <section id="bowls" className={styles.section}>
                <div className={styles.sectionHead}>
                  <h2 className={styles.sectionTitle}>In the bowls today</h2>
                  {nextCursor ? (
                    <span className={styles.sectionMeta}>
                      <Link href={shopListPath({})}>See everything</Link>
                    </span>
                  ) : null}
                </div>
                {bins.length > 1 ? (
                  <nav className={styles.bins} aria-label="Bins">
                    {bins.map((bin) => (
                      <Link
                        key={bin.id}
                        href={shopListPath({ typeId: bin.id })}
                        className={styles.bin}
                      >
                        {bin.label}
                        {bin.itemCount != null ? (
                          <span className={styles.binCount}>
                            {bin.itemCount}
                          </span>
                        ) : null}
                      </Link>
                    ))}
                  </nav>
                ) : null}
                {lead.length > 0 ? (
                  <div className={styles.grid}>
                    {lead.map((item) => (
                      <GrainBowlCard
                        key={item.id}
                        item={item}
                        currency={currency}
                      />
                    ))}
                  </div>
                ) : (
                  <div className={styles.empty}>
                    The bins are being filled. Check back shortly.
                  </div>
                )}
              </section>
            )}

            {listing || !productsOn || board.length === 0 ? null : (
              <section className={styles.section}>
                <div className={styles.sectionHead}>
                  <h2 className={styles.sectionTitle}>Price board</h2>
                </div>
                <ul className={styles.board}>
                  {board.map((item) => {
                    const unit = item.unitType?.trim();
                    return (
                      <li key={item.id} className={styles.boardRow}>
                        <Link
                          href={shopItemPathFromCard(item) || APP_ROUTES.shop}
                          className={styles.boardName}
                        >
                          {item.name}
                        </Link>
                        <span className={styles.boardBar} aria-hidden>
                          {item.price != null && boardMax > 0 ? (
                            <span
                              style={{
                                width: `${Math.max(4, (item.price / boardMax) * 100)}%`,
                              }}
                            />
                          ) : null}
                        </span>
                        <span className={styles.boardPrice}>
                          {item.price != null
                            ? formatDisplayPrice(currency, item.price)
                            : "—"}
                          {unit ? <small> / {unit}</small> : null}
                        </span>
                        <GrainBowlAddButton
                          item={item}
                          className={styles.boardAdd}
                        >
                          <GrainBowlPlus />
                        </GrainBowlAddButton>
                      </li>
                    );
                  })}
                </ul>
                <p className={styles.boardNote}>
                  Bars compare each price with the highest one on this board.
                </p>
              </section>
            )}

            {listing || !productsOn || (rest.length === 0 && !nextCursor) ? null : (
              <div className={styles.section}>
                <GrainBowlCatalog
                  slug={slug}
                  currency={currency}
                  heading="Every bin"
                  headingLevel={2}
                  initialItems={rest}
                  initialNextCursor={nextCursor}
                  excludeIds={shownIds}
                />
              </div>
            )}
          </div>
        </div>
      </div>

      <footer className={styles.footer}>
        <div className={styles.footerSheet}>
          <div className={styles.footerLead}>
            <p className={styles.footerName}>{heroTitle}</p>
            <p className={styles.footerLine}>
              {landingContent?.subheadline?.trim() ||
                "Pick a bin, choose how much, and we pack it for you."}
            </p>
            {wa ? (
              <a href={`https://wa.me/${wa}`} className={styles.footerCta}>
                Ask on WhatsApp
              </a>
            ) : null}
          </div>

          {address || locality || hours || phone ? (
            <div className={styles.footerCol}>
              <h2 className={styles.footerHead}>Visit</h2>
              {address || locality ? <p>{address || locality}</p> : null}
              {hours ? <p>{hours}</p> : null}
              {phone ? (
                <p>
                  <a href={`tel:${phone.replace(/[^+\d]/g, "")}`}>{phone}</a>
                </p>
              ) : null}
            </div>
          ) : null}

          <nav className={styles.footerCol} aria-label="Shop">
            <h2 className={styles.footerHead}>Shop</h2>
            <Link href={shopListPath({})}>Everything</Link>
            {bins.slice(0, 5).map((bin) => (
              <Link key={bin.id} href={shopListPath({ typeId: bin.id })}>
                {bin.label}
              </Link>
            ))}
          </nav>

          <div className={styles.footerBase}>
            <span>
              {[heroTitle, locality].filter(Boolean).join(" · ")}
            </span>
            <button
              type="button"
              className={styles.footerTop}
              onClick={() => scrollToId("gb-top")}
            >
              Back to top
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden>
                <path
                  d="M7 11.5v-9M3 6.25 7 2.25l4 4"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
