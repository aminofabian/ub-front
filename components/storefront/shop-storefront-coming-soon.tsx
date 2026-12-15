"use client";

import Image from "next/image";
import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Clock, MapPin, MessageCircle, Minus, Plus, Smartphone } from "lucide-react";

import { inter } from "@/app/fonts/inter";
import { ComingSoonOrderSlip } from "@/components/storefront/coming-soon-order-slip";
import { ComingSoonStaffDoor } from "@/components/storefront/coming-soon-staff-door";
import { LandingAccountAction } from "@/components/storefront/templates/landing/shared";
import styles from "@/components/storefront/shop-storefront-coming-soon.module.css";
import { useComingSoonCatalog } from "@/hooks/use-coming-soon-catalog";
import { ComingSoonOrderProvider, useComingSoonOrder } from "@/hooks/use-coming-soon-order";
import { useComingSoonStaff } from "@/hooks/use-coming-soon-staff";
import {
  openStorefrontFromLanding,
  saveComingSoonPhoto,
} from "@/lib/coming-soon-landing-edit";
import type { ComingSoonEditorialContent, ComingSoonShelfItem } from "@/lib/coming-soon-editorial";
import type { PublicCatalogItemCard } from "@/lib/public-storefront";
import { buildComingSoonTheme } from "@/lib/coming-soon-theme";
import {
  COMING_SOON_PHOTO_FIELDS,
  comingSoonPhotoKey,
  type ComingSoonPhotoSlot,
} from "@/lib/coming-soon-photos";
import {
  STOREFRONT_PREVIEW_DESIGN_PARAM,
  STOREFRONT_PREVIEW_LANDING_PARAM,
  STOREFRONT_PREVIEW_THEME_PARAM,
} from "@/lib/storefront-preview";
import type { LandingContent } from "@/lib/storefront-templates";
import { cn } from "@/lib/utils";

const SHELF_ID = "shop";
const HOW_ID = "how";
const SERVICES_ID = "services";
const STORY_ID = "story";
const VISIT_ID = "visit";

const TILE_TONES = [
  { bg: "#FBEFC8", fg: "#5E4300" },
  { bg: "#EADBCB", fg: "#4A2E17" },
  { bg: "#FFE0CC", fg: "#7A3208" },
  { bg: "#DDEBE3", fg: "#0B4F2B" },
  { bg: "#F9DDE6", fg: "#7A2147" },
  { bg: "#EFE9DC", fg: "#4F4631" },
] as const;

const SKELETON_KEYS = ["a", "b", "c", "d"] as const;

const PHOTO_NOUN: Record<ComingSoonPhotoSlot, string> = {
  cover: "cover photo",
  story: "story photo",
  shop: "shop photo",
};

export type ShopStorefrontComingSoonProps = {
  storeName: string;
  logoUrl?: string | null;
  primaryHex?: string | null;
  accentHex?: string | null;
  currency?: string | null;
  paysWithMpesa?: boolean;
  content: ComingSoonEditorialContent;
  landingContent?: LandingContent | null;
  slug?: string | null;
  catalogItems?: readonly PublicCatalogItemCard[];
  featured?: readonly PublicCatalogItemCard[];
  catalogCursor?: string | null;
  totalCount?: number | null;
};

export function ShopStorefrontComingSoon(props: ShopStorefrontComingSoonProps) {
  const staff = useComingSoonStaff();
  const theme = buildComingSoonTheme(props.primaryHex, props.accentHex);
  const [photos, setPhotos] = useState(props.content.photos);
  const [landing, setLanding] = useState<LandingContent | null>(
    props.landingContent ?? null,
  );

  const onPhoto = (slot: ComingSoonPhotoSlot, next: LandingContent) => {
    const url = next[COMING_SOON_PHOTO_FIELDS[slot]]?.trim() || null;
    setLanding(next);
    setPhotos((current) => ({ ...current, [comingSoonPhotoKey(slot)]: url }));
  };

  const manager = staff === "manager";
  const showStory = Boolean(
    photos.story || props.content.storyTitle || props.content.storyBody || props.content.storyQuote,
  );
  const showHow = Boolean(props.content.contactHref?.startsWith("http"));
  const showVisit = Boolean(
    photos.visit ||
      props.content.address ||
      props.content.hours ||
      props.content.visitTitle ||
      props.content.footerPlace ||
      showHow,
  );

  const paysWithMpesa =
    props.paysWithMpesa ?? props.content.chips.some((chip) => chip.kind === "pay");

  return (
    <ComingSoonOrderProvider
      shopName={props.content.displayName}
      contactHref={props.content.contactHref}
      currency={props.currency}
      paysWithMpesa={paysWithMpesa}
    >
    <OrderFrame className={cn(styles.page, inter.variable)} style={theme.cssVars}>
      <header className={styles.header}>
        <div className={styles.nav}>
          <Wordmark name={props.content.displayName} logoUrl={props.logoUrl} />
          <div className={styles.navCluster}>
            <SectionLinks
              shelf={props.content.shelf.length > 0}
              how={showHow}
              services={props.content.services.length > 0}
              story={showStory}
              visit={showVisit}
            />
            <ComingSoonStaffDoor />
            <LandingAccountAction className={styles.account} />
            <ListNavButton />
            {showHow && props.content.contactHref ? (
              <ShopContact href={props.content.contactHref} label="WhatsApp us" kind="navCta" />
            ) : null}
          </div>
        </div>
        {manager ? (
          <ManagerBar
            photos={photos}
            landing={landing}
            onPhoto={onPhoto}
          />
        ) : null}
      </header>
      <Hero
        content={props.content}
        glance={showHow}
        paysWithMpesa={paysWithMpesa}
      />
      {photos.hero ? (
        <PhotoFrame
          src={photos.hero}
          alt={props.content.displayName}
          className={styles.heroPhoto}
          sizes="(min-width: 800px) 72rem, 100vw"
        >
          {manager ? (
            <PhotoActions
              slot="cover"
              url={photos.hero}
              landing={landing}
              compact
              onPhoto={onPhoto}
            />
          ) : null}
        </PhotoFrame>
      ) : null}
      {props.content.shelf.length > 0 ? (
        <Shelf
          content={props.content}
          slug={props.slug ?? null}
          catalogItems={props.catalogItems}
          featured={props.featured}
          currency={props.currency ?? null}
          nextCursor={props.catalogCursor ?? null}
          totalCount={props.totalCount ?? null}
        />
      ) : null}
      {props.content.services.length > 0 ? (
        <ServiceList services={props.content.services} />
      ) : null}
      {showStory ? (
        <Story
          content={props.content}
          photo={photos.story}
          manager={manager}
          landing={landing}
          onPhoto={onPhoto}
        />
      ) : null}
      {showVisit ? (
        <Visit
          content={props.content}
          photo={photos.visit}
          manager={manager}
          landing={landing}
          onPhoto={onPhoto}
        />
      ) : null}
      <footer className={styles.foot}>
        <span className={styles.footName}>
          {props.content.displayName}
          {props.content.footerPlace ? ` · ${props.content.footerPlace}` : ""}
        </span>
        <nav className={styles.footLinks} aria-label="Shop">
          <LandingAccountAction className={styles.footLink} />
        </nav>
      </footer>
    </OrderFrame>
    </ComingSoonOrderProvider>
  );
}

function OrderFrame({
  className,
  style,
  children,
}: {
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  const order = useComingSoonOrder();
  return (
    <div
      id="top"
      className={cn(className, order.open && styles.pageListOpen)}
      style={style}
    >
      {children}
      <p className={styles.live} aria-live="polite">
        {order.notice}
      </p>
      <ComingSoonOrderSlip />
    </div>
  );
}

function ListNavButton() {
  const order = useComingSoonOrder();
  if (order.lines.length === 0) return null;
  return (
    <button
      type="button"
      id="your-list-toggle"
      className={styles.listChip}
      aria-expanded={order.open}
      aria-controls="your-list"
      onClick={() => order.setOpen(!order.open)}
    >
      Your list
      <span className={styles.listCount}>{order.itemCount}</span>
    </button>
  );
}

function Wordmark({ name, logoUrl }: { name: string; logoUrl?: string | null }) {
  const mark = name.trim().charAt(0).toLocaleUpperCase() || "S";
  if (logoUrl?.trim()) {
    return (
      <a className={styles.brand} href="#top" aria-label={name}>
        <Image
          src={logoUrl}
          alt=""
          width={140}
          height={40}
          className={styles.logo}
          unoptimized
        />
      </a>
    );
  }
  return (
    <a className={styles.brand} href="#top">
      <span className={styles.brandMark} aria-hidden>
        {mark}
      </span>
      {name}
    </a>
  );
}

function SectionLinks(props: {
  shelf: boolean;
  how: boolean;
  services: boolean;
  story: boolean;
  visit: boolean;
}) {
  const links = [
    props.shelf ? { href: `#${SHELF_ID}`, label: "Shop" } : null,
    props.how ? { href: `#${HOW_ID}`, label: "How it works" } : null,
    props.services ? { href: `#${SERVICES_ID}`, label: "Services" } : null,
    props.story ? { href: `#${STORY_ID}`, label: "Story" } : null,
    props.visit ? { href: `#${VISIT_ID}`, label: "Visit" } : null,
  ].filter((link) => link !== null);
  if (links.length === 0) return null;
  return (
    <nav className={styles.navLinks} aria-label="On this page">
      {links.map((link) => (
        <a key={link.href} href={link.href}>
          {link.label}
        </a>
      ))}
    </nav>
  );
}

function ManagerBar({
  photos,
  landing,
  onPhoto,
}: {
  photos: ComingSoonEditorialContent["photos"];
  landing: LandingContent | null;
  onPhoto: (slot: ComingSoonPhotoSlot, next: LandingContent) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const open = () => {
    setBusy(true);
    setMessage(null);
    void openStorefrontFromLanding()
      .then(showLiveShop)
      .catch((reason: unknown) => {
        setMessage(reason instanceof Error ? reason.message : "Could not open the storefront.");
        setBusy(false);
      });
  };

  return (
    <div className={styles.manager} role="region" aria-label="Shop controls">
      <p className={styles.managerNote}>
        Customers see this page.
        {message ? <span className={styles.managerError}>{message}</span> : null}
      </p>
      <div className={styles.managerActions}>
        <MissingPhoto slot="cover" url={photos.hero} landing={landing} onPhoto={onPhoto} />
        <MissingPhoto slot="story" url={photos.story} landing={landing} onPhoto={onPhoto} />
        <MissingPhoto slot="shop" url={photos.visit} landing={landing} onPhoto={onPhoto} />
        <button type="button" className={styles.managerOpen} disabled={busy} onClick={open}>
          {busy ? "Opening" : "Open the storefront"}
        </button>
      </div>
    </div>
  );
}

function MissingPhoto(props: {
  slot: ComingSoonPhotoSlot;
  url: string | null;
  landing: LandingContent | null;
  onPhoto: (slot: ComingSoonPhotoSlot, next: LandingContent) => void;
}) {
  if (props.url) return null;
  return <PhotoActions {...props} compact={false} />;
}

function showLiveShop() {
  const url = new URL(window.location.href);
  url.searchParams.delete(STOREFRONT_PREVIEW_THEME_PARAM);
  url.searchParams.delete(STOREFRONT_PREVIEW_LANDING_PARAM);
  url.searchParams.delete(STOREFRONT_PREVIEW_DESIGN_PARAM);
  url.searchParams.delete("setup");
  window.location.assign(`${url.pathname}${url.search}`);
}

function PhotoActions({
  slot,
  url,
  landing,
  compact,
  onPhoto,
}: {
  slot: ComingSoonPhotoSlot;
  url: string | null;
  landing: LandingContent | null;
  compact: boolean;
  onPhoto: (slot: ComingSoonPhotoSlot, next: LandingContent) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const noun = PHOTO_NOUN[slot];
  const replaceLabel = url ? (compact ? "Replace" : `Replace ${noun}`) : `Add ${noun}`;

  const save = (file: File | null) => {
    setBusy(true);
    setError(null);
    void saveComingSoonPhoto(slot, file, landing)
      .then((next) => onPhoto(slot, next))
      .catch((reason: unknown) => {
        const fallback = "Could not update the photo.";
        setError(reason instanceof Error && reason.message ? reason.message : fallback);
      })
      .finally(() => setBusy(false));
  };

  return (
    <span className={compact ? styles.photoTools : styles.photoActions}>
      <input
        ref={inputRef}
        className={styles.fileInput}
        type="file"
        accept="image/*"
        aria-label={replaceLabel}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) save(file);
          event.target.value = "";
        }}
      />
      <button
        type="button"
        className={styles.photoBtn}
        disabled={busy}
        onClick={() => inputRef.current?.click()}
      >
        {busy ? "Uploading" : replaceLabel}
      </button>
      {url ? (
        <button
          type="button"
          className={styles.photoBtn}
          disabled={busy}
          aria-label={`Remove ${noun}`}
          onClick={() => save(null)}
        >
          Remove
        </button>
      ) : null}
      {error ? <span className={styles.photoError}>{error}</span> : null}
    </span>
  );
}

function Hero({
  content,
  glance,
  paysWithMpesa,
}: {
  content: ComingSoonEditorialContent;
  glance: boolean;
  paysWithMpesa: boolean;
}) {
  const shopNamed = content.headline.mode === "shop";
  const title = shopNamed
    ? "Everyday essentials, ready when you are."
    : content.headline.lines.join(" ");
  const place = content.footerPlace;
  const facts = content.chips.filter((chip) => chip.kind !== "products");
  const whatsApp = content.contactHref?.startsWith("http") ? content.contactHref : null;
  const lede = openingLede(content, paysWithMpesa);
  return (
    <section className={cn(styles.hero, !glance && styles.heroSolo)} aria-label={content.displayName}>
      <div className={styles.heroCopy}>
        {place ? (
          <p className={styles.badge}>
            <span className={styles.badgeDot} aria-hidden />
            Opening in {place}
          </p>
        ) : null}
        <h1 className={cn(styles.title, styles.serif)}>
          <HeroTitle shopNamed={shopNamed} title={title} lines={content.headline.lines} />
        </h1>
        {lede && lede !== title ? <p className={styles.lede}>{lede}</p> : null}
        <div className={styles.actions}>
          <HeroOrderAction href={whatsApp} />
          {content.shelf.length > 0 ? (
            <a className={glance ? styles.stageGhost : styles.secondary} href={`#${SHELF_ID}`}>
              See the shop
            </a>
          ) : glance ? (
            <a className={styles.stageGhost} href={`#${HOW_ID}`}>
              See how it works
            </a>
          ) : null}
        </div>
        {facts.length > 0 ? (
          <ul className={styles.facts}>
            {facts.map((chip) => (
              <li key={chip.kind}>
                <FactIcon kind={chip.kind} />
                {chip.label}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      {glance ? (
        <TillSlip
          shopName={content.displayName}
          items={content.shelf}
          place={place}
          paysWithMpesa={paysWithMpesa}
        />
      ) : null}
    </section>
  );
}

function HeroTitle({
  shopNamed,
  title,
  lines,
}: {
  shopNamed: boolean;
  title: string;
  lines: readonly string[];
}) {
  if (shopNamed) {
    return (
      <>
        Everyday essentials, <em>ready when you are.</em>
      </>
    );
  }
  const words = title.split(/\s+/).filter(Boolean);
  if (lines.length < 2 && words.length < 4) return title;
  const accentCount = lines.length > 1 ? lines[lines.length - 1].split(/\s+/).length : Math.ceil(words.length / 2);
  const lead = words.slice(0, Math.max(1, words.length - accentCount)).join(" ");
  const accent = words.slice(Math.max(1, words.length - accentCount)).join(" ");
  return (
    <>
      {lead} <em>{accent}</em>
    </>
  );
}

function openingLede(content: ComingSoonEditorialContent, paysWithMpesa: boolean): string {
  const generic = `${content.displayName} is opening online.`;
  if (content.description.trim() !== generic) return content.description;
  const whatsApp = Boolean(content.contactHref?.startsWith("http"));
  const place = content.footerPlace;
  if (!whatsApp) return generic;
  if (paysWithMpesa && place) {
    return `${generic} Send your list on WhatsApp, pay with M-Pesa, and collect it in ${place}.`;
  }
  if (paysWithMpesa) return `${generic} Send your list on WhatsApp and pay with M-Pesa.`;
  if (place) return `${generic} Send your list on WhatsApp and collect it in ${place}.`;
  return `${generic} Send your list on WhatsApp.`;
}

function orderSteps(place: string | null, paysWithMpesa: boolean, hasShelf: boolean) {
  const collect = place
    ? `Pay by M-Pesa and collect your order in ${place}.`
    : "Pay by M-Pesa and collect your order.";
  const first = hasShelf
    ? {
        title: "Pick your items",
        body: "Add what you need. Your list stays on this page until you send it.",
      }
    : {
        title: "Tell us what you need",
        body: "Message the shop with your list. Nothing else to install.",
      };
  return [
    first,
    {
      title: "Message us on WhatsApp",
      body: "Send the whole list in one message. We confirm stock and your total.",
    },
    paysWithMpesa
      ? { title: "Pay with M-Pesa", body: collect }
      : {
          title: "We confirm the total",
          body: place ? `We confirm stock, then you collect in ${place}.` : "We confirm stock and how you pay.",
        },
  ];
}

function TillSlip({
  shopName,
  items,
  place,
  paysWithMpesa,
}: {
  shopName: string;
  items: readonly ComingSoonShelfItem[];
  place: string | null;
  paysWithMpesa: boolean;
}) {
  const order = useComingSoonOrder();
  const preview = items.slice(0, 4);
  const steps = orderSteps(place, paysWithMpesa, preview.length > 0);
  const rest = items.length - preview.length;
  return (
    <aside id={HOW_ID} className={styles.till} aria-label="Order slip">
      <p className={styles.tillShop}>{shopName}</p>
      <p className={styles.tillKicker}>Order slip</p>
      {preview.length > 0 ? (
        <ul className={styles.tillLines}>
          {preview.map((item) => (
            <li key={item.id}>
              <span className={styles.tillName}>{item.name}</span>
              {item.price ? <span className={styles.tillPrice}>{item.price}</span> : null}
              <ShelfOrderControl
                item={item}
                quantity={order.quantityOf(item.id)}
                enabled
                onAdd={() => order.add(item)}
                onSet={(next) => order.setQuantity(item.id, next)}
              />
            </li>
          ))}
        </ul>
      ) : (
        <ol className={styles.tillSteps}>
          {steps.map((step, index) => (
            <li key={step.title}>
              <span>{index + 1}</span>
              <div>
                <strong>{step.title}</strong>
                <span>{step.body}</span>
              </div>
            </li>
          ))}
        </ol>
      )}
      <p className={styles.tillFoot}>
        {preview.length > 0
          ? "Add what you need. The list stays on this page until you send it."
          : "Send the whole list in one WhatsApp message."}
        {paysWithMpesa ? " Pay with M-Pesa." : ""}
        {place ? ` Collect in ${place}.` : ""}
      </p>
      {rest > 0 ? (
        <a className={styles.tillMore} href={`#${SHELF_ID}`}>
          {rest === 1 ? "1 more in the shop" : `${rest} more in the shop`}
        </a>
      ) : null}
    </aside>
  );
}

function HeroOrderAction({ href }: { href: string | null }) {
  const order = useComingSoonOrder();
  if (order.lines.length > 0) {
    return (
      <button type="button" className={styles.gold} onClick={() => order.setOpen(true)}>
        Send the list
      </button>
    );
  }
  if (!href) return null;
  return <ShopContact href={href} label="Order on WhatsApp" kind="gold" />;
}

function Shelf({
  content,
  slug,
  catalogItems,
  featured,
  currency,
  nextCursor,
  totalCount,
}: {
  content: ComingSoonEditorialContent;
  slug: string | null;
  catalogItems?: readonly PublicCatalogItemCard[];
  featured?: readonly PublicCatalogItemCard[];
  currency: string | null;
  nextCursor: string | null;
  totalCount: number | null;
}) {
  const order = useComingSoonOrder();
  const catalog = useComingSoonCatalog({
    slug,
    currency,
    catalogItems,
    featured,
    fallback: content.shelf,
    nextCursor,
    totalCount,
  });
  const chip = content.chips.find((item) => item.kind === "products")?.label;
  const count = catalog.countLabel ?? chip;
  const canOrder = Boolean(content.contactHref?.startsWith("http"));
  return (
    <section
      id={SHELF_ID}
      className={styles.block}
      aria-labelledby="shelf-heading"
      aria-busy={catalog.loading}
    >
      <div className={styles.blockHead}>
        <h2 id="shelf-heading">In the shop</h2>
        {count ? <p className={styles.count}>{count}</p> : null}
      </div>
      {content.collectionNames.length > 0 ? (
        <ul className={styles.chips}>
          {content.collectionNames.map((name) => (
            <li key={name}>{name}</li>
          ))}
        </ul>
      ) : null}
      <ul className={styles.grid}>
        {catalog.items.map((item, index) => (
          <ShelfCard
            key={item.id}
            item={item}
            tone={TILE_TONES[index % TILE_TONES.length]}
            quantity={order.quantityOf(item.id)}
            canOrder={canOrder}
            onAdd={() => order.add(item)}
            onSet={(next) => order.setQuantity(item.id, next)}
          />
        ))}
        {catalog.loading ? <ShelfSkeletons /> : null}
        {catalog.hasMore ? <li ref={catalog.sentinelRef} className={styles.sentinel} /> : null}
      </ul>
      <ShelfStatus
        failed={catalog.failed}
        hasMore={catalog.hasMore}
        watchesScroll={catalog.watchesScroll}
        onRetry={() => void catalog.loadMore()}
      />
    </section>
  );
}

function ShelfCard({
  item,
  tone,
  quantity,
  canOrder,
  onAdd,
  onSet,
}: {
  item: ComingSoonShelfItem;
  tone: (typeof TILE_TONES)[number];
  quantity: number;
  canOrder: boolean;
  onAdd: () => void;
  onSet: (quantity: number) => void;
}) {
  return (
    <li>
      <article className={cn(styles.card, quantity > 0 && styles.cardOnList)}>
        {item.imageUrl ? (
          <div className={styles.cardPhoto}>
            <Image
              src={item.imageUrl}
              alt={item.imageAlt}
              fill
              sizes="280px"
              className={styles.cover}
              unoptimized
            />
            {quantity > 0 ? <span className={styles.qtyStamp}>{quantity}</span> : null}
          </div>
        ) : (
          <div className={styles.cardFace} style={{ background: tone.bg, color: tone.fg }}>
            <h3 className={styles.faceName}>{item.name}</h3>
            {quantity > 0 ? <span className={styles.qtyStamp}>{quantity}</span> : null}
          </div>
        )}
        <div className={styles.cardBody}>
          {item.imageUrl ? <h3 className={styles.cardName}>{item.name}</h3> : null}
          <div className={styles.cardRow}>
            {item.price ? <span className={styles.cardPrice}>{item.price}</span> : <span />}
            <ShelfOrderControl
              item={item}
              quantity={quantity}
              enabled={canOrder}
              onAdd={onAdd}
              onSet={onSet}
            />
          </div>
        </div>
      </article>
    </li>
  );
}

function ShelfSkeletons() {
  return (
    <>
      {SKELETON_KEYS.map((key) => (
        <li key={key} aria-hidden="true">
          <div className={styles.skeleton}>
            <div className={styles.skeletonBand} />
            <div className={styles.skeletonBody}>
              <div className={styles.skeletonLine} />
              <div className={cn(styles.skeletonLine, styles.skeletonLineShort)} />
            </div>
          </div>
        </li>
      ))}
    </>
  );
}

function ShelfStatus({
  failed,
  hasMore,
  watchesScroll,
  onRetry,
}: {
  failed: boolean;
  hasMore: boolean;
  watchesScroll: boolean;
  onRetry: () => void;
}) {
  if (failed) {
    return (
      <p className={styles.shelfNote}>
        The rest of the shelf did not load.{" "}
        <button type="button" onClick={onRetry}>
          Try again
        </button>
      </p>
    );
  }
  if (hasMore && !watchesScroll) {
    return (
      <p className={styles.shelfNote}>
        <button type="button" onClick={onRetry}>
          Load the rest
        </button>
      </p>
    );
  }
  return null;
}

function ServiceList({ services }: { services: ComingSoonEditorialContent["services"] }) {
  return (
    <section id={SERVICES_ID} className={styles.block} aria-labelledby="services-heading">
      <div className={styles.blockHead}>
        <h2 id="services-heading">Services</h2>
      </div>
      <ul className={styles.services}>
        {services.map((service) => (
          <li key={service.id} className={styles.service}>
            {service.imageUrl ? (
              <div className={styles.serviceThumb}>
                <Image
                  src={service.imageUrl}
                  alt=""
                  fill
                  sizes="56px"
                  className={styles.cover}
                  unoptimized
                />
              </div>
            ) : null}
            <div className={styles.serviceBody}>
              <div className={styles.serviceLine}>
                <span className={styles.serviceName}>{service.name}</span>
                {service.duration ? (
                  <span className={styles.serviceMeta}>{service.duration}</span>
                ) : null}
                {service.price ? (
                  <span className={styles.servicePrice}>{service.price}</span>
                ) : null}
              </div>
              {service.description ? (
                <p className={styles.serviceDesc}>{service.description}</p>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Story({
  content,
  photo,
  manager,
  landing,
  onPhoto,
}: {
  content: ComingSoonEditorialContent;
  photo: string | null;
  manager: boolean;
  landing: LandingContent | null;
  onPhoto: (slot: ComingSoonPhotoSlot, next: LandingContent) => void;
}) {
  const hasCopy = Boolean(content.storyTitle || content.storyBody || content.storyQuote);
  return (
    <section
      id={STORY_ID}
      className={cn(styles.story, photo && hasCopy && styles.storySplit)}
      aria-labelledby={content.storyTitle ? "story-heading" : undefined}
    >
      {photo ? (
        <PhotoFrame
          src={photo}
          alt={content.storyTitle || content.displayName}
          className={styles.storyMedia}
          sizes="(min-width: 960px) 50vw, 100vw"
        >
          {manager ? (
            <PhotoActions slot="story" url={photo} landing={landing} compact onPhoto={onPhoto} />
          ) : null}
        </PhotoFrame>
      ) : null}
      {hasCopy ? (
        <div className={styles.storyCopy}>
          {content.storyTitle ? <h2 id="story-heading">{content.storyTitle}</h2> : null}
          {content.storyQuote ? <blockquote className={styles.quote}>{content.storyQuote}</blockquote> : null}
          {content.storyBody ? <p>{content.storyBody}</p> : null}
        </div>
      ) : null}
    </section>
  );
}

function Visit({
  content,
  photo,
  manager,
  landing,
  onPhoto,
}: {
  content: ComingSoonEditorialContent;
  photo: string | null;
  manager: boolean;
  landing: LandingContent | null;
  onPhoto: (slot: ComingSoonPhotoSlot, next: LandingContent) => void;
}) {
  const place = content.footerPlace;
  const heading = content.visitTitle || (place ? `Find us in ${place}` : content.address || content.displayName);
  const whatsApp = content.contactHref?.startsWith("http");
  const action = whatsApp ? "Chat on WhatsApp" : content.ctaLabel || content.contactLabel;
  const prompt = whatsApp ? "Have a question about stock or collection? Chat with us on WhatsApp." : null;
  const detail = [prompt, content.address, content.hours].filter((line) => line && line !== heading);
  return (
    <section id={VISIT_ID} className={styles.visit} aria-labelledby="visit-heading">
      <div className={styles.visitBand}>
        <div className={styles.visitCopy}>
          <h2 id="visit-heading">{heading}</h2>
          {detail.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
        {content.contactHref && action ? (
          <ShopContact href={content.contactHref} label={action} kind="gold" />
        ) : null}
        {photo ? (
          <PhotoFrame
            src={photo}
            alt={content.address || content.displayName}
            className={styles.visitMedia}
            sizes="(min-width: 960px) 40vw, 100vw"
          >
            {manager ? (
              <PhotoActions slot="shop" url={photo} landing={landing} compact onPhoto={onPhoto} />
            ) : null}
          </PhotoFrame>
        ) : null}
      </div>
    </section>
  );
}

function PhotoFrame({
  src,
  alt,
  className,
  sizes,
  children,
}: {
  src: string;
  alt: string;
  className: string;
  sizes: string;
  children?: ReactNode;
}) {
  return (
    <div className={className}>
      <Image src={src} alt={alt} fill sizes={sizes} className={styles.cover} unoptimized />
      {children}
    </div>
  );
}

function ShelfOrderControl({
  item,
  quantity,
  enabled,
  onAdd,
  onSet,
}: {
  item: ComingSoonEditorialContent["shelf"][number];
  quantity: number;
  enabled: boolean;
  onAdd: () => void;
  onSet: (quantity: number) => void;
}) {
  if (!enabled) return null;
  if (quantity === 0) {
    return (
      <button type="button" className={styles.order} onClick={onAdd}>
        Add
      </button>
    );
  }
  return (
    <span className={styles.stepper}>
      <button type="button" aria-label={`Remove one ${item.name}`} onClick={() => onSet(quantity - 1)}>
        <Minus size={16} strokeWidth={2} aria-hidden />
      </button>
      <span>{quantity}</span>
      <button type="button" aria-label={`Add another ${item.name}`} onClick={onAdd}>
        <Plus size={16} strokeWidth={2} aria-hidden />
      </button>
    </span>
  );
}

function FactIcon({ kind }: { kind: ComingSoonEditorialContent["chips"][number]["kind"] }) {
  const props = { size: 18, strokeWidth: 2, "aria-hidden": true as const };
  if (kind === "pay") return <Smartphone {...props} />;
  if (kind === "hours") return <Clock {...props} />;
  if (kind === "place" || kind === "delivery") return <MapPin {...props} />;
  return <MessageCircle {...props} />;
}

const CONTACT_CLASS = {
  navCta: styles.navCta,
  primary: styles.primary,
  secondary: styles.secondary,
  gold: styles.gold,
  order: styles.order,
} as const;

function ShopContact({
  href,
  label,
  kind,
}: {
  href: string;
  label: string;
  kind: keyof typeof CONTACT_CLASS;
}) {
  const external = href.startsWith("http");
  return (
    <a
      className={CONTACT_CLASS[kind]}
      href={href}
      {...(external ? { target: "_blank", rel: "noreferrer" } : {})}
    >
      {label}
    </a>
  );
}
