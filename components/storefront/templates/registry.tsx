import type { ComponentType } from "react";

import { BrandPosterLanding } from "@/components/storefront/templates/landing/brand-poster";
import { ButcheryCutLanding } from "@/components/storefront/templates/landing/butchery-cut";
import { ComingSoonEditorialLanding } from "@/components/storefront/templates/landing/coming-soon-editorial";
import { ComingSoonShopLanding } from "@/components/storefront/templates/landing/coming-soon-shop";
import { FreshMarketLanding } from "@/components/storefront/templates/landing/fresh-market";
import { FrontWindowLanding } from "@/components/storefront/templates/landing/front-window";
import { MinimartHoursLanding } from "@/components/storefront/templates/landing/minimart-hours";
import { NeighborhoodBoardLanding } from "@/components/storefront/templates/landing/neighborhood-board";
import { BeautyEditStoreHome } from "@/components/storefront/templates/store/beauty-edit-home";
import { BlankDropStoreHome } from "@/components/storefront/templates/store/blank-drop-home";
import { BoutiqueShelfStoreHome } from "@/components/storefront/templates/store/boutique-shelf-home";
import { ButcherBoardStoreHome } from "@/components/storefront/templates/store/butcher-board-home";
import { CarbonDeskStoreHome } from "@/components/storefront/templates/store/carbon-desk-home";
import { ChemLabStoreHome } from "@/components/storefront/templates/store/chem-lab-home";
import { ClimaxFloorStoreHome } from "@/components/storefront/templates/store/climax-floor-home";
import { ComilmartStoreHome } from "@/components/storefront/templates/store/comilmart-home";
import { DailyGazetteStoreHome } from "@/components/storefront/templates/store/daily-gazette-home";
import { GrainBowlStoreHome } from "@/components/storefront/templates/store/grain-bowl-home";
import { MartStoreHome } from "@/components/storefront/templates/store/mart-home";
import { MilkRunStoreHome } from "@/components/storefront/templates/store/milk-run-home";
import { MizuSpringsStoreHome } from "@/components/storefront/templates/store/mizu-springs-home";
import { OxideStoreHome } from "@/components/storefront/templates/store/oxide-home";
import { PrintAtelierStoreHome } from "@/components/storefront/templates/store/print-atelier-home";
import { PastryCaseStoreHome } from "@/components/storefront/templates/store/pastry-case-home";
import { ScentStoryStoreHome } from "@/components/storefront/templates/store/scent-story-home";
import { SoftVitrineStoreHome } from "@/components/storefront/templates/store/soft-vitrine-home";
import { SpiritsCellarStoreHome } from "@/components/storefront/templates/store/spirits-cellar-home";
import { TintLabStoreHome } from "@/components/storefront/templates/store/tint-lab-home";
import { ZetuStoreHome } from "@/components/storefront/templates/store/zetu-home";
import type {
  LandingTemplateProps,
  StoreHomeTemplateProps,
} from "@/components/storefront/templates/types";
import {
  normalizeLandingTemplateId,
  normalizeStoreThemeId,
  type LandingTemplateId,
  type StoreThemeId,
} from "@/lib/storefront-templates";

const STORE_HOMES: Record<
  StoreThemeId,
  ComponentType<StoreHomeTemplateProps>
> = {
  mart: MartStoreHome,
  "butcher-board": ButcherBoardStoreHome,
  "boutique-shelf": BoutiqueShelfStoreHome,
  "beauty-edit": BeautyEditStoreHome,
  "scent-story": ScentStoryStoreHome,
  "spirits-cellar": SpiritsCellarStoreHome,
  oxide: OxideStoreHome,
  "tint-lab": TintLabStoreHome,
  "milk-run": MilkRunStoreHome,
  "carbon-desk": CarbonDeskStoreHome,
  "chem-lab": ChemLabStoreHome,
  "print-atelier": PrintAtelierStoreHome,
  "blank-drop": BlankDropStoreHome,
  "pastry-case": PastryCaseStoreHome,
  "grain-bowl": GrainBowlStoreHome,
  comilmart: ComilmartStoreHome,
  "climax-floor": ClimaxFloorStoreHome,
  "daily-gazette": DailyGazetteStoreHome,
  "mizu-springs": MizuSpringsStoreHome,
  "soft-vitrine": SoftVitrineStoreHome,
  zetu: ZetuStoreHome,
};

const LANDING_PAGES: Record<
  LandingTemplateId,
  ComponentType<LandingTemplateProps>
> = {
  "coming-soon-editorial": ComingSoonEditorialLanding,
  "coming-soon-shop": ComingSoonShopLanding,
  "neighborhood-board": NeighborhoodBoardLanding,
  "fresh-market": FreshMarketLanding,
  "butchery-cut": ButcheryCutLanding,
  "minimart-hours": MinimartHoursLanding,
  "brand-poster": BrandPosterLanding,
  "front-window": FrontWindowLanding,
};

export type StoreChromeVariant =
  | "default"
  | "dark"
  | "soft"
  | "oxide"
  | "tint-lab"
  | "milk-run"
  | "butcher-board"
  | "carbon-desk"
  | "boutique-shelf"
  | "beauty-edit"
  | "scent-story"
  | "chem-lab"
  | "spirits-cellar"
  | "print-atelier"
  | "blank-drop"
  | "pastry-case"
  | "grain-bowl"
  | "comilmart"
  | "climax-floor"
  | "daily-gazette"
  | "mizu-springs"
  | "soft-vitrine"
  | "zetu";

export function resolveStoreHome(
  themeId: string | null | undefined,
): ComponentType<StoreHomeTemplateProps> {
  return STORE_HOMES[normalizeStoreThemeId(themeId)];
}

export function resolveLandingPage(
  templateId: string | null | undefined,
): ComponentType<LandingTemplateProps> {
  return LANDING_PAGES[normalizeLandingTemplateId(templateId)];
}

export function resolveStoreChromeVariant(
  themeId: string | null | undefined,
): StoreChromeVariant {
  switch (normalizeStoreThemeId(themeId)) {
    case "oxide":
      return "oxide";
    case "tint-lab":
      return "tint-lab";
    case "milk-run":
      return "milk-run";
    case "butcher-board":
      return "butcher-board";
    case "carbon-desk":
      return "carbon-desk";
    case "boutique-shelf":
      return "boutique-shelf";
    case "beauty-edit":
      return "beauty-edit";
    case "scent-story":
      return "scent-story";
    case "chem-lab":
      return "chem-lab";
    case "spirits-cellar":
      return "spirits-cellar";
    case "print-atelier":
      return "print-atelier";
    case "blank-drop":
      return "blank-drop";
    case "pastry-case":
      return "pastry-case";
    case "grain-bowl":
      return "grain-bowl";
    case "comilmart":
      return "comilmart";
    case "climax-floor":
      return "climax-floor";
    case "daily-gazette":
      return "daily-gazette";
    case "mizu-springs":
      return "mizu-springs";
    case "soft-vitrine":
      return "soft-vitrine";
    case "zetu":
      return "zetu";
    default:
      return "default";
  }
}
