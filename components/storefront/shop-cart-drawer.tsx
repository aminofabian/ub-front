"use client";

import { BeautyEditCartPanel } from "@/components/storefront/templates/store/beauty-edit-cart-panel";
import { BlankDropCartPanel } from "@/components/storefront/templates/store/blank-drop-cart";
import { ButcherBoardCartPanel } from "@/components/storefront/templates/store/butcher-board-cart-panel";
import { ComilmartCartPanel } from "@/components/storefront/templates/store/comilmart-cart-panel";
import { DailyGazetteCartPanel } from "@/components/storefront/templates/store/daily-gazette-cart-panel";
import { GrainBowlCartPanel } from "@/components/storefront/templates/store/grain-bowl-cart-panel";
import { MizuSpringsCartPanel } from "@/components/storefront/templates/store/mizu-springs-cart-panel";
import { SoftVitrineCartPanel } from "@/components/storefront/templates/store/soft-vitrine-cart-panel";
import { ZetuCartPanel } from "@/components/storefront/templates/store/zetu-cart-panel";
import { ShopCartMobileFloat } from "@/components/storefront/shop-cart-mobile-float";
import { ShopCartPanelBody } from "@/components/storefront/shop-cart-panel-body";
import { ShopSlideOver } from "@/components/storefront/shop-slide-over";
import { useMediaMd } from "@/hooks/use-media-md";
import { useShopCart } from "@/hooks/use-shop-cart";
import {
  isBeautyEditStoreTheme,
  isBlankDropStoreTheme,
  isButcherBoardStoreTheme,
  isComilmartStoreTheme,
  isDailyGazetteStoreTheme,
  isGrainBowlStoreTheme,
  isMizuSpringsStoreTheme,
  isSoftVitrineStoreTheme,
  isZetuStoreTheme,
} from "@/lib/storefront-theme-detect";

/**
 * After add-to-cart on desktop: compact floating card, then full drawer.
 * Mobile web skips the overlay and uses the cart dock instead.
 * Blank-drop, Butcher board, Comilmart, Daily gazette, Mizu Springs, Soft
 * vitrine, Zetu and Grain bowl use theme-specific bag panels.
 */
export function ShopCartDrawer() {
  const isMd = useMediaMd();
  const { drawerOpen, closeDrawer, cartViewMode } = useShopCart();
  const blankDrop = isBlankDropStoreTheme();
  const beautyEdit = isBeautyEditStoreTheme();
  const butcher = isButcherBoardStoreTheme();
  const comilmart = isComilmartStoreTheme();
  const gazette = isDailyGazetteStoreTheme();
  const grainBowl = isGrainBowlStoreTheme();
  const mizu = isMizuSpringsStoreTheme();
  const softVitrine = isSoftVitrineStoreTheme();
  const zetu = isZetuStoreTheme();

  if (!drawerOpen) {
    return null;
  }

  if (blankDrop) {
    return (
      <ShopSlideOver
        variant="panel"
        open={drawerOpen}
        onClose={closeDrawer}
        ariaLabel="Bag"
      >
        <BlankDropCartPanel onClose={closeDrawer} />
      </ShopSlideOver>
    );
  }

  if (comilmart) {
    if (!isMd || cartViewMode === "focus") {
      return <ShopCartMobileFloat themed="comilmart" />;
    }
    return (
      <ShopSlideOver
        variant="floating"
        open={drawerOpen}
        onClose={closeDrawer}
        ariaLabel="Your cart"
        className="cm-slide-over"
      >
        <ComilmartCartPanel onClose={closeDrawer} />
      </ShopSlideOver>
    );
  }

  if (gazette) {
    if (!isMd || cartViewMode === "focus") {
      return <ShopCartMobileFloat themed="daily-gazette" />;
    }
    return (
      <ShopSlideOver
        variant="floating"
        open={drawerOpen}
        onClose={closeDrawer}
        ariaLabel="Hold slip"
        className="dg-slide-over"
      >
        <DailyGazetteCartPanel onClose={closeDrawer} />
      </ShopSlideOver>
    );
  }

  if (mizu) {
    if (!isMd || cartViewMode === "focus") {
      return <ShopCartMobileFloat themed="mizu-springs" />;
    }
    return (
      <ShopSlideOver
        variant="floating"
        open={drawerOpen}
        onClose={closeDrawer}
        ariaLabel="Your bag"
        className="ms-slide-over"
      >
        <MizuSpringsCartPanel onClose={closeDrawer} />
      </ShopSlideOver>
    );
  }

  if (grainBowl) {
    if (!isMd || cartViewMode === "focus") {
      return <ShopCartMobileFloat themed="grain-bowl" />;
    }
    return (
      <ShopSlideOver
        variant="floating"
        open={drawerOpen}
        onClose={closeDrawer}
        ariaLabel="Your basket"
        className="gb-cart-over"
      >
        <GrainBowlCartPanel onClose={closeDrawer} />
      </ShopSlideOver>
    );
  }

  if (softVitrine) {
    if (!isMd || cartViewMode === "focus") {
      return <ShopCartMobileFloat themed="soft-vitrine" />;
    }
    return (
      <ShopSlideOver
        variant="floating"
        open={drawerOpen}
        onClose={closeDrawer}
        ariaLabel="Your bag"
        className="sv-slide-over"
      >
        <SoftVitrineCartPanel onClose={closeDrawer} />
      </ShopSlideOver>
    );
  }

  if (zetu) {
    if (!isMd || cartViewMode === "focus") {
      return <ShopCartMobileFloat themed="zetu" />;
    }
    return (
      <ShopSlideOver
        variant="floating"
        open={drawerOpen}
        onClose={closeDrawer}
        ariaLabel="Your bag"
        className="zt-slide-over"
      >
        <ZetuCartPanel onClose={closeDrawer} />
      </ShopSlideOver>
    );
  }

  if (beautyEdit) {
    if (!isMd || cartViewMode === "focus") {
      return <ShopCartMobileFloat themed="beauty-edit" />;
    }
    return (
      <ShopSlideOver
        variant="floating"
        open={drawerOpen}
        onClose={closeDrawer}
        ariaLabel="Your bag"
        className="be-slide-over"
      >
        <BeautyEditCartPanel onClose={closeDrawer} />
      </ShopSlideOver>
    );
  }

  if (butcher) {
    if (!isMd || cartViewMode === "focus") {
      return <ShopCartMobileFloat themed="butcher-board" />;
    }
    return (
      <ShopSlideOver
        variant="floating"
        open={drawerOpen}
        onClose={closeDrawer}
        ariaLabel="Your slip"
        className="bb-slide-over"
      >
        <ButcherBoardCartPanel onClose={closeDrawer} />
      </ShopSlideOver>
    );
  }

  if (!isMd || cartViewMode === "focus") {
    return <ShopCartMobileFloat />;
  }

  return (
    <ShopSlideOver
      variant="floating"
      open={drawerOpen}
      onClose={closeDrawer}
      ariaLabel="Your cart"
    >
      <ShopCartPanelBody onClose={closeDrawer} />
    </ShopSlideOver>
  );
}
