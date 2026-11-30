import {
  APP_BASE_URL,
  hostDerivedShopUrl,
  PLATFORM_DOMAIN,
  slugDerivedShopUrl,
} from "@/lib/config";
import {
  isLandingTemplateId,
  isStoreThemeId,
  type LandingTemplateId,
  type StoreThemeId,
} from "@/lib/storefront-templates";

/** Query param: merchant “Open live” preview of a store theme. */
export const STOREFRONT_PREVIEW_THEME_PARAM = "previewTheme";
/** Query param: merchant “Open live” preview of a coming-soon landing. */
export const STOREFRONT_PREVIEW_LANDING_PARAM = "previewLanding";
/**
 * Query param: unsaved design draft (serialized `StorefrontDesign` JSON).
 * Forwarded to headers by middleware; rendered instead of the saved design.
 */
export const STOREFRONT_PREVIEW_DESIGN_PARAM = "previewDesign";

/** Request headers set by middleware from the query params above. */
export const STOREFRONT_PREVIEW_THEME_HEADER = "x-ub-preview-theme";
export const STOREFRONT_PREVIEW_LANDING_HEADER = "x-ub-preview-landing";
export const STOREFRONT_PREVIEW_DESIGN_HEADER = "x-ub-preview-design";

export type StorefrontPreview = {
  themeId: StoreThemeId | null;
  landingId: LandingTemplateId | null;
  /** Raw design JSON; `null` when not previewing a draft. */
  designJson: string | null;
};

export function parseStorefrontPreview(
  themeRaw: string | null | undefined,
  landingRaw: string | null | undefined,
  designRaw?: string | null | undefined,
): StorefrontPreview {
  const theme = themeRaw?.trim() ?? "";
  const landing = landingRaw?.trim() ?? "";
  const design = designRaw?.trim() ?? "";
  return {
    themeId: isStoreThemeId(theme) ? theme : null,
    landingId: isLandingTemplateId(landing) ? landing : null,
    designJson: design.length > 0 ? design : null,
  };
}

/** Public shop URL that renders the staged look (and optional draft design) without saving it. */
export function storefrontPreviewUrl(
  shopBase: string,
  kind: "store" | "landing",
  id: string,
  opts?: { designJson?: string | null },
): string {
  const base = shopBase.replace(/\/+$/, "");
  const param =
    kind === "store"
      ? STOREFRONT_PREVIEW_THEME_PARAM
      : STOREFRONT_PREVIEW_LANDING_PARAM;
  let url = `${base}/?${param}=${encodeURIComponent(id)}`;
  const draft = opts?.designJson?.trim();
  if (draft) {
    url += `&${STOREFRONT_PREVIEW_DESIGN_PARAM}=${encodeURIComponent(draft)}`;
  }
  return url;
}

/**
 * Which origin to load a storefront preview from.
 *
 * A shop is not always at `{slug}.kiosk.ke`: one with its own domain answers there, and
 * the slug host can show the platform's home page instead. So, in order:
 *
 *  1. the origin the merchant is on right now, when it is a shop host (they are looking at
 *     `palmart.co.ke/business/themes`, so `palmart.co.ke` is certainly their shop, and a
 *     same-origin frame cannot be refused);
 *  2. the shop's primary domain;
 *  3. the slug host.
 *
 * `platformHosts` are the hostnames that are the platform itself, never a shop.
 */
export function pickShopPreviewBase(input: {
  currentOrigin?: string | null;
  platformHosts: readonly string[];
  primaryDomainUrl?: string | null;
  slugUrl?: string | null;
}): string {
  const platform = new Set(input.platformHosts.map((h) => h.trim().toLowerCase()));
  const current = (input.currentOrigin ?? "").trim();
  if (current) {
    try {
      const host = new URL(current).hostname.toLowerCase();
      if (host && !platform.has(host)) {
        return current.replace(/\/+$/, "");
      }
    } catch {
      // not an origin: fall through
    }
  }
  const primary = (input.primaryDomainUrl ?? "").trim();
  if (primary) return primary.replace(/\/+$/, "");
  return (input.slugUrl ?? "").trim().replace(/\/+$/, "");
}

/**
 * {@link pickShopPreviewBase} for a business, read in the browser. `""` when the business
 * has no slug yet.
 */
export function shopPreviewBaseFor(
  business: { slug?: string | null; primaryDomain?: string | null } | null | undefined,
): string {
  const slug = business?.slug?.trim() ?? "";
  if (!slug) return "";
  let appHost = "";
  try {
    appHost = new URL(APP_BASE_URL).hostname;
  } catch {
    // no configured base URL: the fixed list below still applies
  }
  return pickShopPreviewBase({
    currentOrigin: typeof window !== "undefined" ? window.location.origin : null,
    platformHosts: [
      PLATFORM_DOMAIN,
      `www.${PLATFORM_DOMAIN}`,
      "localhost",
      "127.0.0.1",
      ...(appHost ? [appHost] : []),
    ],
    primaryDomainUrl: hostDerivedShopUrl(business?.primaryDomain),
    slugUrl: slugDerivedShopUrl(slug) || `https://${slug}.${PLATFORM_DOMAIN}`,
  });
}

