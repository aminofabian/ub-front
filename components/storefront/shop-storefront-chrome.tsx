"use client";

import { ChevronDown, ShoppingBag } from "lucide-react";
import { usePathname } from "next/navigation";
import { Suspense, type CSSProperties, type ReactNode, useEffect, useRef, useState } from "react";

import { APP_ROUTES } from "@/lib/config";
import { hasAccessSession, hasSessionPresenceCookie } from "@/lib/auth";
import { restoreClientSessionFromCookie } from "@/lib/restore-client-session";

import { ShopAirtimeLauncher } from "@/components/storefront/shop-airtime-launcher";
import { storefrontFontPairing } from "@/lib/storefront-fonts";
import {
  themeOptionString,
  themeOptionVars,
} from "@/lib/storefront-theme-options";
import { ShopCartDrawer } from "@/components/storefront/shop-cart-drawer";
import { ShopCheckoutDrawer } from "@/components/storefront/shop-checkout-drawer";
import { ShopLeadCaptureCard } from "@/components/storefront/shop-lead-capture-card";
import { ShopTillSlip } from "@/components/storefront/shop-till-slip";
import tillStyles from "@/components/storefront/shop-till-slip.module.css";
import { MilkRunHeader } from "@/components/storefront/templates/store/milk-run-header";
import { MilkRunCheckoutChoice } from "@/components/storefront/templates/store/milk-run-checkout-choice";
import { milkRunFontVariables } from "@/components/storefront/templates/store/milk-run-fonts";
import milkRunStyles from "@/components/storefront/templates/store/milk-run.module.css";
import { StorefrontBrandMarksProvider } from "@/components/storefront/storefront-brand-marks";
import { resolveThemedLogoUrl, resolveStorefrontLogoSurface } from "@/lib/branding-themed-logo";
import { readableInkOn } from "@/lib/color-contrast";
import { OxideHeader } from "@/components/storefront/templates/store/oxide-header";
import { oxideFontVariables } from "@/components/storefront/templates/store/oxide-fonts";
import oxideStyles from "@/components/storefront/templates/store/oxide.module.css";
import { TintLabHeader } from "@/components/storefront/templates/store/tint-lab-header";
import { tintFontVariables } from "@/components/storefront/templates/store/tint-lab-fonts";
import tintStyles from "@/components/storefront/templates/store/tint-lab.module.css";
import { ButcherBoardHeader } from "@/components/storefront/templates/store/butcher-board-header";
import { butcherBoardFontVariables } from "@/components/storefront/templates/store/butcher-board-fonts";
import butcherBoardStyles from "@/components/storefront/templates/store/butcher-board.module.css";
import { CarbonDeskHeader } from "@/components/storefront/templates/store/carbon-desk-header";
import { carbonDeskFontVariables } from "@/components/storefront/templates/store/carbon-desk-fonts";
import carbonDeskStyles from "@/components/storefront/templates/store/carbon-desk.module.css";
import { BeautyEditHeader } from "@/components/storefront/templates/store/beauty-edit-header";
import { beautyEditFontVariables } from "@/components/storefront/templates/store/beauty-edit-fonts";
import beautyEditStyles from "@/components/storefront/templates/store/beauty-edit.module.css";
import { BoutiqueShelfHeader } from "@/components/storefront/templates/store/boutique-shelf-header";
import { boutiqueShelfFontVariables } from "@/components/storefront/templates/store/boutique-shelf-fonts";
import boutiqueShelfStyles from "@/components/storefront/templates/store/boutique-shelf.module.css";
import { ChemLabHeader } from "@/components/storefront/templates/store/chem-lab-header";
import { ComilmartHeader } from "@/components/storefront/templates/store/comilmart-header";
import { comilmartPaletteVars } from "@/components/storefront/templates/store/comilmart-palette";
import { comilmartFontVariables } from "@/components/storefront/templates/store/comilmart-fonts";
import comilmartStyles from "@/components/storefront/templates/store/comilmart.module.css";
import { chemLabFontVariables } from "@/components/storefront/templates/store/chem-lab-fonts";
import {
  ChemLabCopyProvider,
  chemLabPaletteVars,
  useChemLabMode,
} from "@/components/storefront/templates/store/chem-lab-mode";
import chemLabStyles from "@/components/storefront/templates/store/chem-lab.module.css";
import { ScentStoryHeader } from "@/components/storefront/templates/store/scent-story-header";
import { scentStoryFontVariables } from "@/components/storefront/templates/store/scent-story-fonts";
import scentStoryStyles from "@/components/storefront/templates/store/scent-story.module.css";
import { PrintAtelierHeader } from "@/components/storefront/templates/store/print-atelier-header";
import { printAtelierFontVariables } from "@/components/storefront/templates/store/print-atelier-fonts";
import printAtelierStyles from "@/components/storefront/templates/store/print-atelier.module.css";
import { PrintAtelierFlyLayer } from "@/components/storefront/templates/store/print-atelier-fly";
import { BlankDropHeader } from "@/components/storefront/templates/store/blank-drop-header";
import { blankDropFontVariables } from "@/components/storefront/templates/store/blank-drop-fonts";
import blankDropStyles from "@/components/storefront/templates/store/blank-drop.module.css";
import { GrainBowlPortalTheme } from "@/components/storefront/templates/store/grain-bowl-checkout-chrome";
import { GrainBowlHeader } from "@/components/storefront/templates/store/grain-bowl-header";
import { grainBowlFontVariables } from "@/components/storefront/templates/store/grain-bowl-fonts";
import { grainBowlPaletteVars } from "@/components/storefront/templates/store/grain-bowl-palette";
import grainBowlStyles from "@/components/storefront/templates/store/grain-bowl.module.css";
import { PastryCaseHeader } from "@/components/storefront/templates/store/pastry-case-header";
import { pastryCaseFontVariables } from "@/components/storefront/templates/store/pastry-case-fonts";
import pastryCaseStyles from "@/components/storefront/templates/store/pastry-case.module.css";
import { ClimaxFloorHeader } from "@/components/storefront/templates/store/climax-floor-header";
import { climaxFloorFontVariables } from "@/components/storefront/templates/store/climax-floor-fonts";
import climaxFloorStyles from "@/components/storefront/templates/store/climax-floor.module.css";
import { DailyGazetteHeader } from "@/components/storefront/templates/store/daily-gazette-header";
import { dailyGazetteFontVariables } from "@/components/storefront/templates/store/daily-gazette-fonts";
import dailyGazetteStyles from "@/components/storefront/templates/store/daily-gazette.module.css";
import { MizuSpringsHeader } from "@/components/storefront/templates/store/mizu-springs-header";
import { mizuSpringsFontVariables } from "@/components/storefront/templates/store/mizu-springs-fonts";
import { mizuThemeStyle } from "@/components/storefront/templates/store/mizu-springs-palette";
import { usePublishMizuTheme } from "@/components/storefront/templates/store/use-mizu-palette";
import mizuSpringsStyles from "@/components/storefront/templates/store/mizu-springs.module.css";
import { SoftVitrineHeader } from "@/components/storefront/templates/store/soft-vitrine-header";
import { softVitrineFontVariables } from "@/components/storefront/templates/store/soft-vitrine-fonts";
import softVitrineStyles from "@/components/storefront/templates/store/soft-vitrine.module.css";
import { ZetuHeader } from "@/components/storefront/templates/store/zetu-header";
import { zetuFontVariables } from "@/app/fonts/zetu";
import zetuStyles from "@/components/storefront/templates/store/zetu.module.css";
import { SpiritsCellarHeader } from "@/components/storefront/templates/store/spirits-cellar-header";
import { spiritsCellarFontVariables } from "@/components/storefront/templates/store/spirits-cellar-fonts";
import spiritsCellarStyles from "@/components/storefront/templates/store/spirits-cellar.module.css";
import { useMediaMd } from "@/hooks/use-media-md";
import { ShopCategoryRail } from "@/components/storefront/shop-category-rail";
import { ShopHeaderBar } from "@/components/storefront/shop-header-bar";
import { ShopUtilityBar } from "@/components/storefront/shop-utility-bar";
import { useCountUp } from "@/hooks/use-count-up";
import { ShopCartProvider, useShopCart, type WhatsAppCheckoutConfig } from "@/hooks/use-shop-cart";
import { StorefrontSignInProvider } from "@/components/storefront/storefront-sign-in-sheet";
import { StorefrontStaffEditProvider } from "@/components/storefront/storefront-staff-edit";
import { WhatsAppCheckoutSheet } from "@/components/storefront/whatsapp-checkout-sheet";
import { DashboardToaster } from "@/components/dashboard-sonner";
import type {
  PublicCategory,
  PublicCheckoutPaymentOptions,
  PublicDeliveryArea,
} from "@/lib/public-storefront";
import { fetchPublicCheckoutPaymentOptionsBrowser } from "@/lib/public-storefront-client";
import { formatDisplayPrice } from "@/lib/public-storefront";
import type { StorefrontDesign } from "@/lib/storefront-design";
import {
  resolveStorefrontDesign,
  storefrontSectionConfig,
} from "@/lib/storefront-design";
import { cn } from "@/lib/utils";

function RailFallback() {
  return <div className="h-9 animate-pulse bg-primary/40" aria-hidden />;
}

function FloatingCartButton({ accentHex }: { accentHex?: string | null }) {
  const pathname = usePathname();
  const { itemCount, cart, drawerOpen, checkoutOpen, checkoutChoiceOpen, whatsAppSheetOpen, toggleDrawer, loading } =
    useShopCart();
  const rolledSubtotal = useCountUp(cart?.subtotal ?? null);

  if (pathname === APP_ROUTES.shopCheckout || checkoutOpen || checkoutChoiceOpen || whatsAppSheetOpen) {
    return null;
  }
  const accent =
    accentHex && /^#[0-9a-fA-F]{6}$/.test(accentHex.trim()) ? accentHex.trim() : null;

  if (itemCount === 0 && !loading) {
    return null;
  }

  // The pill is the phone's till display: the total rolls up as products go in.
  const subtotal =
    cart?.subtotal != null && rolledSubtotal != null
      ? formatDisplayPrice(cart.currency, rolledSubtotal)
      : null;

  return (
    <button
      type="button"
      onClick={toggleDrawer}
      className={cn(
        "fixed bottom-[calc(1.25rem+env(safe-area-inset-bottom))] right-4 z-[60] flex items-center gap-2.5 rounded-full border py-2.5 pl-3 pr-4 shadow-lg backdrop-blur-md transition-all duration-300 active:scale-[0.98] md:hidden",
        // On a phone a product page has its add-to-cart bar along the foot of the screen; the pill rides above it
        // rather than on top of the one button the page is for.
        (pathname ?? "").startsWith("/products/") &&
          "max-sm:bottom-[calc(5.75rem+env(safe-area-inset-bottom))]",
        drawerOpen
          ? "border-primary/30 bg-background shadow-xl ring-2 ring-primary/20"
          : "border-border/80 bg-background/95 shadow-black/10 ring-1 ring-black/[0.04] hover:scale-[1.02]",
      )}
      aria-label={drawerOpen ? "Close cart" : `Open cart, ${itemCount} items`}
      aria-expanded={drawerOpen}
    >
      <span
        data-shop-cart-target=""
        className={cn(
          "relative flex size-10 items-center justify-center rounded-full text-white shadow-md",
          !accent && "bg-primary",
        )}
        style={accent ? { backgroundColor: accent } : undefined}
      >
        <ShoppingBag className="size-5" aria-hidden />
        <span
          key={itemCount}
          className={cn(
            tillStyles.bump,
            "absolute -right-0.5 -top-0.5 size-5 min-w-5 items-center justify-center rounded-full bg-foreground px-1 text-[10px] font-bold text-background",
          )}
        >
          {itemCount > 99 ? "99+" : itemCount}
        </span>
      </span>
      {subtotal ? (
        <span className="flex flex-col items-start leading-tight">
          <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            {drawerOpen ? "Close" : "Cart"}
          </span>
          <span className="text-sm font-bold tabular-nums">{subtotal}</span>
        </span>
      ) : null}
      {drawerOpen ? (
        <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      ) : null}
    </button>
  );
}

/**
 * Storefront chrome rendered inside ShopCartProvider so header cart and drawers
 * share context (server-passed `children` alone does not receive client context).
 */
function useCompactStorefrontChrome(): boolean {
  const pathname = usePathname();
  const isMd = useMediaMd();
  if (isMd) {
    return false;
  }
  return (
    pathname === APP_ROUTES.shopCart || pathname === APP_ROUTES.shopCheckout
  );
}

export function ShopStorefrontChrome({
  slug,
  headerTitle,
  logoUrl,
  logoDarkUrl = null,
  primaryHex,
  accentHex,
  locationHint,
  categories,
  deliveryAreas = [],
  chromeVariant = "default",
  storeThemeId,
  hasPresence,
  whatsappNumber,
  initialDesign = null,
  announcement = null,
  preview = false,
  children,
}: {
  slug: string;
  headerTitle: string;
  logoUrl: string | null;
  logoDarkUrl?: string | null;
  primaryHex: string | null;
  accentHex: string | null;
  locationHint?: string | null;
  categories: PublicCategory[];
  deliveryAreas?: PublicDeliveryArea[];
  chromeVariant?: "default" | "dark" | "soft" | "oxide" | "tint-lab" | "milk-run" | "butcher-board" | "carbon-desk" | "boutique-shelf" | "beauty-edit" | "scent-story" | "chem-lab" | "spirits-cellar" | "print-atelier" | "blank-drop" | "pastry-case" | "grain-bowl" | "comilmart" | "climax-floor" | "daily-gazette" | "mizu-springs" | "soft-vitrine" | "zetu";
  storeThemeId?: string | null;
  /** D8: `ub.session` presence hint from `StorefrontShell` (label-only). */
  hasPresence: boolean;
  /** Tenant WhatsApp for Milk Run dual-path checkout. */
  whatsappNumber?: string | null;
  /** Saved merchant design — seeds on-page edit mode. */
  initialDesign?: StorefrontDesign | null;
  /** Storefront announcement for theme chrome that owns the top bar. */
  announcement?: string | null;
  /** Header + page only. No cart session, drawers, or live fetches. */
  preview?: boolean;
  children: ReactNode;
}) {
  const compactChrome = useCompactStorefrontChrome();
  const clMode = useChemLabMode();
  const themedLogoUrl = resolveThemedLogoUrl(
    { logoUrl, logoDarkUrl },
    resolveStorefrontLogoSurface(storeThemeId, clMode),
  );
  const resolvedDesign = resolveStorefrontDesign(initialDesign);
  const pairing = storefrontFontPairing(resolvedDesign.fontPairingId);
  const pairingStyle: CSSProperties | undefined =
    pairing.id !== "default" && pairing.display && pairing.body
      ? ({
          ["--sf-font-display" as string]: pairing.display.style.fontFamily,
          ["--sf-font-body" as string]: pairing.body.style.fontFamily,
        } as CSSProperties)
      : undefined;
  const optionStyle = themeOptionVars(storeThemeId, initialDesign?.theme ?? null);
  const isOxide = chromeVariant === "oxide";
  const isTintLab = chromeVariant === "tint-lab";
  const isMilkRun = chromeVariant === "milk-run";
  const isButcherBoard = chromeVariant === "butcher-board";
  const isCarbonDesk = chromeVariant === "carbon-desk";
  const isBoutiqueShelf = chromeVariant === "boutique-shelf";
  const isBeautyEdit = chromeVariant === "beauty-edit";
  const isScentStory = chromeVariant === "scent-story";
  const isChemLab = chromeVariant === "chem-lab";
  const isSpiritsCellar = chromeVariant === "spirits-cellar";
  const isPrintAtelier = chromeVariant === "print-atelier";
  const isBlankDrop = chromeVariant === "blank-drop";
  const isPastryCase = chromeVariant === "pastry-case";
  const isGrainBowl = chromeVariant === "grain-bowl";
  const isComilmart = chromeVariant === "comilmart";
  const isClimaxFloor = chromeVariant === "climax-floor";
  const isDailyGazette = chromeVariant === "daily-gazette";
  const isMizuSprings = chromeVariant === "mizu-springs";
  const isSoftVitrine = chromeVariant === "soft-vitrine";
  const isZetu = chromeVariant === "zetu";
  const isCustomChrome = isZetu || isSoftVitrine || isOxide || isTintLab || isMilkRun || isButcherBoard || isCarbonDesk || isBoutiqueShelf || isBeautyEdit || isScentStory || isChemLab || isSpiritsCellar || isPrintAtelier || isBlankDrop || isPastryCase || isGrainBowl || isComilmart || isClimaxFloor || isDailyGazette || isMizuSprings;
  const showDefaultChrome = !compactChrome && !isCustomChrome;

  /**
   * The Beyond header owns the top bar, so the merchant's `announcement`
   * section copy belongs there instead of in the pre-section stack.
   */
  const announcementSection = storefrontSectionConfig(initialDesign, "announcement");
  const designAnnouncement = announcementSection?.enabled
    ? (announcementSection.settings as { text?: string }).text?.trim() || null
    : null;
  const chromeAnnouncement = announcement?.trim() || designAnnouncement;

  const restoreAttemptedRef = useRef(false);
  useEffect(() => {
    if (preview) return;
    if (restoreAttemptedRef.current) return;
    restoreAttemptedRef.current = true;

    // Gap G3: after native login we often land on the shop page with tokens
    // only in httpOnly cookies; restore must run client-side to populate
    // session claims used by the storefront header / UI.
    if (!hasSessionPresenceCookie()) return;
    if (hasAccessSession()) return;

    void restoreClientSessionFromCookie().catch(() => {});
  }, [preview]);

  // WhatsApp checkout capability comes from checkout-options (scope D7), not the
  // theme — so every theme can offer it. Fetched once on mount; the sheet
  // re-checks eligibility before submitting.
  const [checkoutOptions, setCheckoutOptions] =
    useState<PublicCheckoutPaymentOptions | null>(null);
  useEffect(() => {
    if (preview) return;
    let cancelled = false;
    const s = slug.trim();
    if (!s) return;
    void fetchPublicCheckoutPaymentOptionsBrowser(s)
      .then((opts) => {
        if (!cancelled) setCheckoutOptions(opts);
      })
      .catch(() => {
        /* capability stays hidden on failure */
      });
    return () => {
      cancelled = true;
    };
  }, [preview, slug]);
  const wa = checkoutOptions?.whatsappCheckout;
  const whatsappCheckout: WhatsAppCheckoutConfig | null =
    wa?.enabled && wa.digits
      ? {
          storeName: headerTitle,
          whatsappDigits: wa.digits,
          greeting: wa.greeting ?? null,
          mode: wa.mode ?? null,
          usesChoiceSheet: isMilkRun,
        }
      : null;

  const mizuStyle = isMizuSprings
    ? mizuThemeStyle(primaryHex, accentHex, initialDesign?.theme)
    : null;
  const grainStyle = isGrainBowl
    ? {
        ...grainBowlPaletteVars(primaryHex),
        ...(themeOptionVars("grain-bowl", initialDesign?.theme) ?? {}),
      }
    : null;
  usePublishMizuTheme(mizuStyle);

  const shellStyle: CSSProperties | undefined = isOxide && accentHex
    ? ({ ["--oxide-accent" as string]: accentHex } as CSSProperties)
    : isTintLab && accentHex
      ? ({ ["--tint-accent" as string]: accentHex } as CSSProperties)
      : isMilkRun && accentHex
        ? ({ ["--milk-accent" as string]: accentHex } as CSSProperties)
        : isButcherBoard
          ? ({
              ["--bb-accent" as string]: accentHex || "#F5C518",
              ["--bb-gold" as string]: accentHex || "#F5C518",
              ["--bb-crimson" as string]: primaryHex || "#E31C23",
            } as CSSProperties)
          : isCarbonDesk
            ? ({
                ["--cd-stamp" as string]: primaryHex || "#B91C1C",
                ["--cd-carbon" as string]: accentHex || "#3D6B9E",
              } as CSSProperties)
            : isBoutiqueShelf
              ? ({
                  ["--bs-rose" as string]: primaryHex || "#DB2777",
                  ["--bs-brass" as string]: accentHex || "#C9A227",
                } as CSSProperties)
              : isBeautyEdit
                ? ({
                    ["--be-ink" as string]: "#0E0E0E",
                    ["--be-brand" as string]: primaryHex || "#0E0E0E",
                    ["--be-gold" as string]: accentHex || "#B5853A",
                    ["--be-announce-ink" as string]: readableInkOn(
                      primaryHex || "#0E0E0E",
                    ),
                  } as CSSProperties)
              : isScentStory
                ? ({
                    ["--ss-ink" as string]: primaryHex || "#1A1714",
                    ["--ss-gold" as string]: accentHex || "#C5A04E",
                  } as CSSProperties)
              : isChemLab
                ? ({
                    ...chemLabPaletteVars(
                      primaryHex || "#84CC16",
                      accentHex || "#F59E0B",
                      clMode,
                    ),
                  } as CSSProperties)
                : isSpiritsCellar
                  ? ({
                      ["--sc-wax" as string]: primaryHex || "#8B2635",
                      ["--sc-spirit" as string]: accentHex || "#C4B5FD",
                    } as CSSProperties)
                : isPrintAtelier
                  ? ({
                      ["--pa-ink" as string]: primaryHex || "#1C1A16",
                    } as CSSProperties)
                  : isBlankDrop
                    ? ({
                        ["--bd-ink" as string]: primaryHex || "#000000",
                      } as CSSProperties)
                    : isPastryCase
                      ? ({
                          ["--pc-frost" as string]: primaryHex || "#E56BA4",
                          ["--pc-ink" as string]: "#2B1520",
                        } as CSSProperties)
                      : isGrainBowl
                        ? grainStyle ?? undefined
                      : isComilmart
                        ? comilmartPaletteVars(primaryHex, accentHex)
                        : isClimaxFloor
                          ? ({
                              ["--cf-green" as string]: primaryHex || "#006651",
                            } as CSSProperties)
                          : isDailyGazette
                            ? ({
                                ["--dg-orange" as string]: primaryHex || "#E24E04",
                              } as CSSProperties)
                            : isMizuSprings
                              ? ({
                                  ["--ms-navy" as string]: primaryHex || "#172554",
                                } as CSSProperties)
                              : isSoftVitrine
                                ? ({
                                    ["--sv-ink" as string]: "#1A1714",
                                    ["--sv-brand" as string]: primaryHex || "#7B5E4F",
                                    ["--sv-gold" as string]: accentHex || "#7B5E4F",
                                    ["--sv-announce-bg" as string]:
                                      primaryHex || "#7B5E4F",
                                    ["--sv-announce-ink" as string]: readableInkOn(
                                      primaryHex || "#7B5E4F",
                                    ),
                                  } as CSSProperties)
                                : isZetu
                                  ? ({
                                      // Zetu keeps its acid-lime identity; the
                                      // design studio can still recolour it.
                                      ["--zt-accent" as string]: "#d4ef1c",
                                      ["--primary" as string]: "#0e0b0c",
                                      ["--primary-foreground" as string]: "#ffffff",
                                      ["--primary-hover" as string]: "#2a2422",
                                      ["--ring" as string]: "#d4ef1c",
                                      ["--storefront-brand" as string]: "#0e0b0c",
                                      ["--storefront-accent" as string]: "#d4ef1c",
                                      ["--storefront-paper" as string]: "#f7f5f2",
                                    } as CSSProperties)
        : undefined;

  const shell = (
      <StorefrontBrandMarksProvider logoUrl={logoUrl} logoDarkUrl={logoDarkUrl}>
      <ChemLabCopyProvider enabled={isChemLab}>
      <div
        data-store-theme-id={storeThemeId ?? undefined}
        data-cl-mode={isChemLab ? clMode : undefined}
        data-sf-font={pairing.id !== "default" ? pairing.id : undefined}
        className={cn(
          "storefront-browse flex min-h-0 flex-1 flex-col",
          chromeVariant === "dark" &&
            "bg-stone-950 text-stone-50 [--storefront-paper:theme(colors.stone.950)]",
          chromeVariant === "soft" &&
            "bg-rose-50/40 [--storefront-paper:theme(colors.rose.50)]",
          chromeVariant === "default" && "bg-[var(--storefront-paper)]",
          isOxide &&
            cn(
              oxideStyles.root,
              oxideStyles.body,
              oxideFontVariables,
              "[--storefront-paper:#EDEAE2]",
            ),
          isTintLab &&
            cn(
              tintStyles.root,
              tintStyles.body,
              tintFontVariables,
              "[--storefront-paper:#F6F1EA]",
            ),
          isMilkRun &&
            cn(
              milkRunStyles.root,
              milkRunStyles.body,
              milkRunFontVariables,
              "[--storefront-paper:#FFFCF5]",
            ),
          isButcherBoard &&
            cn(
              butcherBoardStyles.root,
              butcherBoardStyles.body,
              butcherBoardFontVariables,
              "[--storefront-paper:#0C0708]",
            ),
          isCarbonDesk &&
            cn(
              carbonDeskStyles.root,
              carbonDeskStyles.body,
              carbonDeskFontVariables,
              "[--storefront-paper:#F5F0E4]",
            ),
          isBoutiqueShelf &&
            cn(
              boutiqueShelfStyles.root,
              boutiqueShelfStyles.body,
              boutiqueShelfFontVariables,
              "[--storefront-paper:#1F1020]",
            ),
          isBeautyEdit &&
            cn(
              beautyEditStyles.root,
              beautyEditStyles.body,
              beautyEditFontVariables,
              "[--storefront-paper:#FFFFFF]",
            ),
          isScentStory &&
            cn(
              scentStoryStyles.root,
              scentStoryStyles.body,
              scentStoryFontVariables,
              "[--storefront-paper:#FCF8F0]",
            ),
          isPrintAtelier &&
            cn(
              printAtelierStyles.root,
              printAtelierStyles.body,
              printAtelierFontVariables,
              "[--storefront-paper:#FFFFFF]",
            ),
          isBlankDrop &&
            cn(
              blankDropStyles.root,
              blankDropStyles.body,
              blankDropFontVariables,
              "[--storefront-paper:#FFFFFF]",
            ),
          isPastryCase &&
            cn(
              pastryCaseStyles.root,
              pastryCaseStyles.body,
              pastryCaseFontVariables,
              "[--storefront-paper:#FFFBFC]",
            ),
          isGrainBowl &&
            cn(
              grainBowlStyles.root,
              grainBowlStyles.body,
              grainBowlFontVariables,
              "[--storefront-paper:#F1EFE9]",
            ),
          isComilmart &&
            cn(
              comilmartStyles.root,
              comilmartStyles.body,
              comilmartFontVariables,
              "[--storefront-paper:#F6F4EF]",
            ),
          isClimaxFloor &&
            cn(
              climaxFloorStyles.root,
              climaxFloorStyles.body,
              climaxFloorFontVariables,
              "[--storefront-paper:#FBFCFB]",
            ),
          isDailyGazette &&
            cn(
              dailyGazetteStyles.root,
              dailyGazetteStyles.body,
              dailyGazetteFontVariables,
              "[--storefront-paper:#D2C19A]",
            ),
          isMizuSprings &&
            cn(
              mizuSpringsStyles.root,
              mizuSpringsStyles.body,
              mizuSpringsFontVariables,
              "[--storefront-paper:#F4F9FF]",
            ),
          isSoftVitrine &&
            cn(
              softVitrineStyles.root,
              softVitrineStyles.body,
              softVitrineFontVariables,
              "[--storefront-paper:#FFFFFF]",
            ),
          isZetu &&
            cn(
              zetuStyles.root,
              zetuStyles.body,
              zetuFontVariables,
              "[--storefront-paper:#F7F5F2]",
            ),
          isChemLab &&
            cn(
              chemLabStyles.root,
              chemLabStyles.body,
              chemLabFontVariables,
              "[--storefront-paper:var(--cl-bench)]",
            ),
          isSpiritsCellar &&
            cn(
              spiritsCellarStyles.root,
              spiritsCellarStyles.body,
              spiritsCellarFontVariables,
              "[--storefront-paper:#14100E]",
            ),
          pairing.variables,
        )}
        style={{
          ...shellStyle,
          ...optionStyle,
          ...pairingStyle,
          ...mizuStyle,
        }}
      >
      {isOxide && !compactChrome ? (
        <OxideHeader storeName={headerTitle} />
      ) : null}
      {isTintLab && !compactChrome ? (
        <TintLabHeader storeName={headerTitle} />
      ) : null}
      {isMilkRun && !compactChrome ? (
        <MilkRunHeader
          storeName={headerTitle}
          locationNote={locationHint}
        />
      ) : null}
      {isButcherBoard && !compactChrome ? (
        <Suspense fallback={null}>
          <ButcherBoardHeader storeName={headerTitle} logoUrl={themedLogoUrl} />
        </Suspense>
      ) : null}
      {isCarbonDesk && !compactChrome ? (
        <Suspense fallback={null}>
          <CarbonDeskHeader storeName={headerTitle} logoUrl={themedLogoUrl} />
        </Suspense>
      ) : null}
      {isBoutiqueShelf && !compactChrome ? (
        <Suspense fallback={null}>
          <BoutiqueShelfHeader storeName={headerTitle} logoUrl={themedLogoUrl} />
        </Suspense>
      ) : null}
      {isBeautyEdit && !compactChrome ? (
        <Suspense fallback={null}>
          <BeautyEditHeader
            slug={slug}
            storeName={headerTitle}
            logoUrl={themedLogoUrl}
            announcement={chromeAnnouncement}
            whatsapp={whatsappNumber}
          />
        </Suspense>
      ) : null}
      {isSoftVitrine && !compactChrome ? (
        <Suspense fallback={null}>
          <SoftVitrineHeader
            slug={slug}
            storeName={headerTitle}
            logoUrl={themedLogoUrl}
            announcement={chromeAnnouncement}
            whatsapp={whatsappNumber}
          />
        </Suspense>
      ) : null}
      {isZetu && !compactChrome ? (
        <Suspense fallback={null}>
          <ZetuHeader
            slug={slug}
            storeName={headerTitle}
            logoUrl={themedLogoUrl}
            announcement={chromeAnnouncement}
            whatsapp={whatsappNumber}
            saleLabel={themeOptionString(
              "zetu",
              initialDesign?.theme ?? null,
              "saleLabel",
            )}
            saleEnds={themeOptionString(
              "zetu",
              initialDesign?.theme ?? null,
              "saleEnds",
            )}
            categories={categories}
          />
        </Suspense>
      ) : null}
      {isScentStory && !compactChrome ? (
        <Suspense fallback={null}>
          <ScentStoryHeader
            slug={slug}
            storeName={headerTitle}
            logoUrl={themedLogoUrl}
          />
        </Suspense>
      ) : null}
      {isPrintAtelier && !compactChrome ? (
        <Suspense fallback={null}>
          <PrintAtelierHeader
            slug={slug}
            storeName={headerTitle}
            logoUrl={themedLogoUrl}
            announcement={announcement}
          />
        </Suspense>
      ) : null}
      {isBlankDrop && !compactChrome ? (
        <Suspense fallback={null}>
          <BlankDropHeader slug={slug} storeName={headerTitle} logoUrl={themedLogoUrl} />
        </Suspense>
      ) : null}
      {isPastryCase && !compactChrome ? (
        <Suspense fallback={null}>
          <PastryCaseHeader
            slug={slug}
            storeName={headerTitle}
            logoUrl={themedLogoUrl}
            announcement={announcement}
            whatsapp={whatsappNumber}
          />
        </Suspense>
      ) : null}
      {isGrainBowl && grainStyle ? <GrainBowlPortalTheme style={grainStyle} /> : null}
      {isGrainBowl && !compactChrome ? (
        <Suspense fallback={null}>
          <GrainBowlHeader
            slug={slug}
            storeName={headerTitle}
            logoUrl={themedLogoUrl}
            announcement={announcement}
            whatsapp={whatsappNumber}
          />
        </Suspense>
      ) : null}
      {isComilmart && !compactChrome ? (
        <Suspense fallback={null}>
          <ComilmartHeader
            slug={slug}
            storeName={headerTitle}
            logoUrl={themedLogoUrl}
            announcement={announcement}
            areaLabel={locationHint}
            whatsapp={whatsappNumber}
            categories={categories}
          />
        </Suspense>
      ) : null}
      {isClimaxFloor && !compactChrome ? (
        <Suspense fallback={null}>
          <ClimaxFloorHeader
            storeName={headerTitle}
            logoUrl={themedLogoUrl}
            tagline={locationHint}
            categories={categories}
          />
        </Suspense>
      ) : null}
      {isDailyGazette && !compactChrome ? (
        <Suspense fallback={null}>
          <DailyGazetteHeader
            slug={slug}
            storeName={headerTitle}
            logoUrl={themedLogoUrl}
            announcement={announcement}
            design={initialDesign}
          />
        </Suspense>
      ) : null}
      {isMizuSprings && !compactChrome ? (
        <Suspense fallback={null}>
          <MizuSpringsHeader
            slug={slug}
            storeName={headerTitle}
            logoUrl={themedLogoUrl}
            whatsapp={whatsappNumber}
            categories={categories}
            design={initialDesign}
          />
        </Suspense>
      ) : null}
      {isChemLab && !compactChrome ? (
        <Suspense fallback={null}>
          <ChemLabHeader storeName={headerTitle} logoUrl={themedLogoUrl} />
        </Suspense>
      ) : null}
      {isSpiritsCellar && !compactChrome ? (
        <Suspense fallback={null}>
          <SpiritsCellarHeader storeName={headerTitle} logoUrl={themedLogoUrl} />
        </Suspense>
      ) : null}
      {showDefaultChrome ? (
        <>
          <ShopUtilityBar
            slug={slug}
            storeName={headerTitle}
            primaryHex={primaryHex}
            locationHint={locationHint}
            className={cn(
              "hidden sm:block",
              chromeVariant === "dark" && "border-stone-800 bg-stone-950/95",
            )}
          />
          <ShopHeaderBar
            slug={slug}
            headerTitle={headerTitle}
            logoUrl={themedLogoUrl}
            primaryHex={primaryHex}
          />
        </>
      ) : null}
      {showDefaultChrome ? (
        <Suspense fallback={<RailFallback />}>
          <ShopCategoryRail
            categories={categories}
            primaryHex={primaryHex}
            accentHex={accentHex}
          />
        </Suspense>
      ) : null}
      {!preview && !compactChrome ? (
        <ShopAirtimeLauncher slug={slug} accentHex={accentHex} />
      ) : null}
      <div
        className={cn(
          "flex min-h-0 flex-1 flex-col",
          compactChrome || preview
            ? "overflow-hidden"
            : "overflow-y-auto overscroll-y-contain",
        )}
      >
        {children}
      </div>
      {!preview && isPrintAtelier ? <PrintAtelierFlyLayer /> : null}
      {!preview ? (
        <>
          <ShopCartDrawer />
          {/* Adding a product prints a till slip instead of opening the basket. On phones the
              default chrome's cart pill already carries the total, so the slip stays out of its way. */}
          <ShopTillSlip hideOnPhones={!isCustomChrome} />
          <ShopCheckoutDrawer />
          <WhatsAppCheckoutSheet />
          {isMilkRun ? <MilkRunCheckoutChoice /> : null}
          {!isCustomChrome ? (
            <ShopLeadCaptureCard
              slug={slug}
              storeName={headerTitle}
              deliveryAreas={deliveryAreas}
              primaryHex={primaryHex}
              accentHex={accentHex}
            />
          ) : null}
          {!isCustomChrome ? <FloatingCartButton accentHex={accentHex} /> : null}
          <DashboardToaster />
        </>
      ) : null}
      </div>
      </ChemLabCopyProvider>
      </StorefrontBrandMarksProvider>
  );

  if (preview) return shell;

  return (
    <ShopCartProvider slug={slug} whatsappCheckout={whatsappCheckout}>
      <StorefrontSignInProvider
        surface="storefront"
        storeName={headerTitle}
        hasPresence={hasPresence}
      >
      <StorefrontStaffEditProvider
        initialDesign={initialDesign}
        categories={categories}
      >
        {shell}
      </StorefrontStaffEditProvider>
      </StorefrontSignInProvider>
    </ShopCartProvider>
  );
}
