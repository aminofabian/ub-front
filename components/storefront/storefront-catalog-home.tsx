import { headers } from "next/headers";

import { StorefrontAnalyticsBeacon } from "@/components/storefront/storefront-analytics-beacon";
import { WhatsAppLandingCta } from "@/components/storefront/whatsapp-landing-cta";
import { StorefrontSectionsStack } from "@/components/storefront/sections/storefront-sections-stack";
import {
  resolveLandingPage,
  resolveStoreHome,
} from "@/components/storefront/templates/registry";
import { ShopRestaurantLanding } from "@/components/storefront/shop-restaurant-landing";
import { ShopServiceLanding } from "@/components/storefront/shop-service-landing";
import { ShopRoomLanding } from "@/components/storefront/shop-room-landing";
import { ShopUnavailable } from "@/components/storefront/shop-unavailable";
import {
  resolveStorefrontSlug,
  resolveTenantContext,
} from "@/lib/storefront-slug";
import {
  fetchPublicCatalogItems,
  fetchPublicCategories,
  fetchPublicTypes,
  fetchPublicStorefront,
  type PublicCatalogItemCard,
} from "@/lib/public-storefront";
import {
  primaryStorefrontArea,
  resolveStorefrontDeliveryHint,
} from "@/lib/storefront-seo-defaults";
import { fetchPublicShopInfo } from "@/lib/public-booking";
import { fetchPublicRooms } from "@/lib/public-rooms";
import { fetchPublicMenu } from "@/lib/public-menu";
import { parseStorefrontPreview } from "@/lib/storefront-preview";
import { readStorefrontPreviewFromHeaders } from "@/lib/storefront-preview-headers";
import {
  normalizeLandingTemplateId,
  normalizeStoreThemeId,
} from "@/lib/storefront-templates";
import {
  parseStorefrontDesignJson,
  storefrontSectionsInRegion,
} from "@/lib/storefront-design";
import { resolveLogoForTemplate } from "@/lib/branding-themed-logo";

function isHexColor(value: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(value.trim());
}

function catalogLeadScore(item: PublicCatalogItemCard): number {
  let score = 0;
  if (item.name?.trim()) score += 4;
  if (item.imageUrl?.trim()) score += 2;
  if (item.price != null && item.price > 0) score += 2;
  return score;
}

/** Prefer featured + complete cards so "All Products" leads with a strong first item. */
function orderCatalogLead(
  items: PublicCatalogItemCard[],
  featured: PublicCatalogItemCard[],
): PublicCatalogItemCard[] {
  if (items.length <= 1) return items;
  const featuredIds = new Set(featured.map((f) => f.id));
  return [...items].sort((a, b) => {
    const aFeat = featuredIds.has(a.id) ? 1 : 0;
    const bFeat = featuredIds.has(b.id) ? 1 : 0;
    if (aFeat !== bFeat) return bFeat - aFeat;
    return catalogLeadScore(b) - catalogLeadScore(a);
  });
}

export async function StorefrontCatalogHome({
  q,
  categoryId,
  typeId,
  departmentId,
  categoryHeading,
  categoryPathSlug,
  previewThemeId,
  previewLandingId,
}: {
  q?: string;
  categoryId?: string;
  typeId?: string;
  /** @deprecated Use {@link typeId}. */
  departmentId?: string;
  /** Human-readable heading when filtering by category (not the raw id). */
  categoryHeading?: string;
  /** Canonical `/shop/c/:slug` segment for links and search form action. */
  categoryPathSlug?: string;
  previewThemeId?: string;
  previewLandingId?: string;
}) {
  const resolvedTypeId = typeId?.trim() || departmentId?.trim() || undefined;
  const tenant = await resolveTenantContext();
  const slug = await resolveStorefrontSlug();

  if (!slug) {
    const h = await headers();
    const host = h.get("x-forwarded-host") ?? h.get("host") ?? "this domain";
    return (
      <ShopUnavailable
        title="Storefront not configured"
        host={host}
        reason={
          tenant
            ? `Domain "${host}" is mapped to tenant "${tenant.tenantName}", but no storefront slug is set.`
            : `Domain "${host}" is not mapped to any tenant yet.`
        }
      />
    );
  }

  // A mapped shop with no catalog branch 404s every public catalog call.
  // Host resolve already reports that; skip the calls and keep the landing page.
  const catalogReady = tenant?.publicCatalogReady !== false;
  const storefrontLive = catalogReady && tenant?.storefrontEnabled !== false;
  const [list, categoriesPayload, typesPayload, storefront, fromHeaders] =
    await Promise.all([
      catalogReady
        ? fetchPublicCatalogItems(slug, {
            limit: 48,
            q,
            categoryId,
            departmentId: resolvedTypeId,
          })
        : Promise.resolve(null),
      catalogReady ? fetchPublicCategories(slug) : Promise.resolve(null),
      catalogReady ? fetchPublicTypes(slug) : Promise.resolve(null),
      storefrontLive ? fetchPublicStorefront(slug) : Promise.resolve(null),
      readStorefrontPreviewFromHeaders(),
    ]);

  const preview = parseStorefrontPreview(
    previewThemeId?.trim() || fromHeaders.themeId,
    previewLandingId?.trim() || fromHeaders.landingId,
    fromHeaders.designJson,
  );

  const landingTemplateId = normalizeLandingTemplateId(
    preview.landingId ?? tenant?.landingTemplateId,
  );
  const themeId = normalizeStoreThemeId(
    preview.themeId ?? tenant?.storeThemeId,
  );

  const storeName =
    tenant?.branding?.displayName ?? tenant?.tenantName ?? slug;
  const primaryRaw = tenant?.branding?.primaryColor?.trim() ?? "";
  const primary = isHexColor(primaryRaw) ? primaryRaw : null;
  const accentRaw = tenant?.branding?.accentColor?.trim() ?? "";
  const accentHex = isHexColor(accentRaw) ? accentRaw : null;
  const logoUrl = tenant?.branding?.logoUrl ?? null;
  const logoDarkUrl = tenant?.branding?.logoDarkUrl ?? null;
  const heroBannerUrls = tenant?.branding?.heroBannerUrls ?? null;
  const categories = categoriesPayload?.categories ?? [];
  const types =
    storefront?.types?.length
      ? storefront.types
      : (typesPayload?.types ?? []);
  const deliveryAreaNames = (storefront?.deliveryAreas ?? [])
    .filter((area) => area.active && area.name.trim())
    .map((area) => area.name);
  const areaLabel = primaryStorefrontArea(tenant?.branchLocalities)
    ?? resolveStorefrontDeliveryHint({
      envHint: process.env.NEXT_PUBLIC_STOREFRONT_LOCATION_HINT,
      branchLocalities: tenant?.branchLocalities,
      deliveryAreaNames,
      catalogBranchName: storefront?.catalogBranchName,
    });
  const announcement = storefront?.announcement?.trim() || null;
  const featured: PublicCatalogItemCard[] =
    storefront?.featured?.length && storefront.featured.length > 0
      ? storefront.featured
      : (list?.items.slice(0, 4) ?? []);
  const designOverride = preview.designJson
    ? parseStorefrontDesignJson(preview.designJson)
    : null;
  const design = designOverride ?? tenant?.design ?? null;
  // A shop that takes bookings and has no products on show: its home is the service landing
  // page (photograph, price list, team, booking calendar), not an empty shelf. Asked only when
  // the shelf is empty, so shops with products pay nothing for it.
  const shelfEmpty =
    !q && !categoryId && !resolvedTypeId && (list?.items.length ?? 0) === 0;
  // A restaurant that has put its menu on its web page: its home is the menu, the way it would
  // be printed. Asked only when the shelf is empty, as with bookings below.
  const menu =
    shelfEmpty && !preview.landingId && !preview.themeId
      ? await fetchPublicMenu(slug).catch(() => null)
      : null;
  if (menu && menu.dishes.length > 0) {
    return (
      <>
        <StorefrontAnalyticsBeacon
          surface="store"
          slug={slug}
          storeThemeId={themeId}
          landingTemplateId={landingTemplateId}
        />
        <ShopRestaurantLanding
          menu={menu}
          storeName={storeName}
          design={design}
          ownHeroUrl={
            tenant?.landingContent?.vitrineImageUrl?.trim() ||
            design?.photos?.hero?.url?.trim() ||
            heroBannerUrls?.[0]?.trim() ||
            null
          }
          tagline={
            design?.business?.tagline?.trim() ||
            tenant?.landingContent?.subheadline?.trim() ||
            null
          }
          phone={tenant?.landingContent?.phone ?? null}
          whatsapp={tenant?.landingContent?.whatsapp ?? null}
          address={tenant?.landingContent?.address ?? null}
          hours={tenant?.landingContent?.hours ?? null}
          mapUrl={design?.business?.location?.mapUrl ?? null}
          primaryHex={primary}
        />
      </>
    );
  }

  const booking =
    shelfEmpty && !preview.landingId && !preview.themeId
      ? await fetchPublicShopInfo(slug).catch(() => null)
      : null;
  if (booking && booking.services.length > 0) {
    return (
      <>
        <StorefrontAnalyticsBeacon
          surface="store"
          slug={slug}
          storeThemeId={themeId}
          landingTemplateId={landingTemplateId}
        />
        <ShopServiceLanding
          slug={slug}
          info={booking}
          storeName={storeName}
          design={design}
          ownHeroUrl={
            tenant?.landingContent?.vitrineImageUrl?.trim() ||
            design?.photos?.hero?.url?.trim() ||
            heroBannerUrls?.[0]?.trim() ||
            null
          }
          tagline={
            design?.business?.tagline?.trim() ||
            tenant?.landingContent?.subheadline?.trim() ||
            null
          }
          phone={tenant?.landingContent?.phone ?? null}
          whatsapp={tenant?.landingContent?.whatsapp ?? null}
          address={tenant?.landingContent?.address ?? null}
          mapUrl={design?.business?.location?.mapUrl ?? null}
          primaryHex={primary}
        />
      </>
    );
  }

  // A house that lets rooms online and has no shelf and no menu leads with its rooms (ADR 0031).
  const lodging =
    shelfEmpty && !preview.landingId && !preview.themeId
      ? await fetchPublicRooms(slug).catch(() => null)
      : null;
  if (lodging && lodging.branches.length > 0) {
    return (
      <>
        <StorefrontAnalyticsBeacon
          surface="store"
          slug={slug}
          storeThemeId={themeId}
          landingTemplateId={landingTemplateId}
        />
        <ShopRoomLanding
          slug={slug}
          info={lodging}
          storeName={storeName}
          tagline={
            design?.business?.tagline?.trim() ||
            tenant?.landingContent?.subheadline?.trim() ||
            null
          }
          phone={tenant?.landingContent?.phone ?? null}
          address={tenant?.landingContent?.address ?? null}
          primaryHex={primary}
        />
      </>
    );
  }

  const showLanding =
    Boolean(preview.landingId) ||
    (!preview.themeId && (tenant?.storefrontEnabled === false || !list));

  if (showLanding) {
    const shopInfo =
      booking ?? (await fetchPublicShopInfo(slug).catch(() => null));
    const Landing = resolveLandingPage(landingTemplateId);
    return (
      <>
        <StorefrontAnalyticsBeacon
          surface="landing"
          slug={slug}
          landingTemplateId={landingTemplateId}
          storeThemeId={themeId}
        />
        <Landing
          templateId={landingTemplateId}
          slug={slug}
          storeName={storeName}
          logoUrl={resolveLogoForTemplate(
            { logoUrl, logoDarkUrl },
            { id: landingTemplateId, kind: "landing" },
          )}
          logoDarkUrl={logoDarkUrl}
          primaryHex={primary}
          accentHex={accentHex}
          landingContent={tenant?.landingContent ?? null}
          catalogItems={list?.items ?? []}
          catalogCursor={list?.nextCursor ?? null}
          featured={featured}
          categories={categories}
          types={types}
          currency={list?.currency ?? storefront?.currency ?? null}
          totalCount={list?.totalCount ?? list?.items.length ?? null}
          areaLabel={areaLabel}
          announcement={announcement}
          deliveryAreaNames={deliveryAreaNames}
          countryCode={tenant?.countryCode ?? null}
          heroFallbackUrl={
            tenant?.landingContent?.vitrineImageUrl?.trim() ||
            design?.photos?.hero?.url?.trim() ||
            heroBannerUrls?.[0]?.trim() ||
            featured[0]?.imageUrl?.trim() ||
            null
          }
          services={shopInfo?.services ?? []}
        />
        <WhatsAppLandingCta slug={slug} storeName={storeName} />
      </>
    );
  }

  if (!list && !preview.themeId) {
    return null;
  }

  const catalogList = list ?? {
    currency: storefront?.currency ?? "KES",
    items: [] as PublicCatalogItemCard[],
    nextCursor: null,
    totalCount: 0,
  };

  const typeHeading =
    resolvedTypeId && !categoryHeading
      ? types.find((t) => t.id === resolvedTypeId)?.label?.trim()
      : undefined;
  const branchHint = storefront?.catalogBranchName;
  const heroTitle =
    tenant?.branding?.displayName ?? tenant?.tenantName ?? "Browse products";

  const catalogItems = orderCatalogLead(catalogList.items, featured);

  const showcaseImage =
    featured[0]?.imageUrl || storefront?.featured?.[0]?.imageUrl || null;

  const StoreHome = resolveStoreHome(themeId);

  const preSections =
    design && tenant?.storefrontEnabled
      ? storefrontSectionsInRegion(design, "pre").filter((s) => {
          // Themes that own announcement / first-viewport chrome.
          if (
            themeId === "print-atelier" ||
            themeId === "blank-drop" ||
            themeId === "pastry-case" ||
            themeId === "grain-bowl" ||
            themeId === "climax-floor" ||
            themeId === "daily-gazette" ||
            themeId === "mizu-springs" ||
            themeId === "beauty-edit" ||
            themeId === "soft-vitrine" ||
            themeId === "zetu"
          ) {
            return s.id !== "announcement" && s.id !== "promo" && s.id !== "hero";
          }
          return true;
        })
      : [];
  const postSections =
    design && tenant?.storefrontEnabled
      ? storefrontSectionsInRegion(design, "post")
      : [];
  const showSectionStacks = Boolean(design && tenant?.storefrontEnabled);
  /**
   * Beyond owns its footer, so its merchant sections render inside the theme,
   * above that footer — otherwise the page ends with a footer mid-document.
   */
  const themeOwnsFooter =
    themeId === "beauty-edit" ||
    themeId === "soft-vitrine" ||
    themeId === "zetu";
  const postSectionsNode =
    showSectionStacks && postSections.length > 0 ? (
      <StorefrontSectionsStack
        design={design!}
        sections={postSections}
        region="post"
        storeName={storeName}
        primaryHex={primary}
        accentHex={accentHex}
      />
    ) : null;

  return (
    <>
      <StorefrontAnalyticsBeacon
        surface="store"
        slug={slug}
        storeThemeId={themeId}
        landingTemplateId={landingTemplateId}
      />
      {showSectionStacks && preSections.length > 0 ? (
        <div className="w-full shrink-0">
          <StorefrontSectionsStack
            design={design!}
            sections={preSections}
            region="pre"
            storeName={storeName}
            primaryHex={primary}
            accentHex={accentHex}
          />
        </div>
      ) : null}
      <div className="w-full shrink-0">
        <StoreHome
          themeId={themeId}
          slug={slug}
          currency={catalogList.currency}
          catalogItems={catalogItems}
          nextCursor={catalogList.nextCursor}
          totalCount={catalogList.totalCount ?? undefined}
          q={q}
          categoryId={categoryId}
          typeId={resolvedTypeId}
          categoryHeading={categoryHeading ?? typeHeading}
          categoryPathSlug={categoryPathSlug}
          categories={categories}
          types={types}
          featured={featured}
          heroTitle={heroTitle}
          announcement={announcement}
          branchHint={branchHint}
          areaLabel={areaLabel}
          primaryHex={primary}
          accentHex={accentHex}
          logoUrl={logoUrl}
          logoDarkUrl={logoDarkUrl}
          heroBannerUrls={heroBannerUrls}
          showcaseImage={showcaseImage}
          storefront={storefront}
          landingContent={tenant?.landingContent ?? null}
          design={design}
          postSections={themeOwnsFooter ? postSectionsNode : undefined}
        />
      </div>
      {postSectionsNode && !themeOwnsFooter ? (
        <div className="w-full shrink-0">{postSectionsNode}</div>
      ) : null}
    </>
  );
}
