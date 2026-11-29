"use client";

import { BeautyEditCartPanel } from "@/components/storefront/templates/store/beauty-edit-cart-panel";
import { ButcherBoardCartPanel } from "@/components/storefront/templates/store/butcher-board-cart-panel";
import { ComilmartCartPanel } from "@/components/storefront/templates/store/comilmart-cart-panel";
import { DailyGazetteCartPanel } from "@/components/storefront/templates/store/daily-gazette-cart-panel";
import { GrainBowlCartPanel } from "@/components/storefront/templates/store/grain-bowl-cart-panel";
import { MizuSpringsCartPanel } from "@/components/storefront/templates/store/mizu-springs-cart-panel";
import { SoftVitrineCartPanel } from "@/components/storefront/templates/store/soft-vitrine-cart-panel";
import { ZetuCartPanel } from "@/components/storefront/templates/store/zetu-cart-panel";
import { ShopCartPanelBody } from "@/components/storefront/shop-cart-panel-body";
import beautyStyles from "@/components/storefront/templates/store/beauty-edit.module.css";
import butcherStyles from "@/components/storefront/templates/store/butcher-board.module.css";
import comilmartStyles from "@/components/storefront/templates/store/comilmart.module.css";
import gazetteStyles from "@/components/storefront/templates/store/daily-gazette.module.css";
import grainBowlStyles from "@/components/storefront/templates/store/grain-bowl.module.css";
import mizuStyles from "@/components/storefront/templates/store/mizu-springs.module.css";
import softVitrineStyles from "@/components/storefront/templates/store/soft-vitrine.module.css";
import zetuStyles from "@/components/storefront/templates/store/zetu.module.css";
import { useMediaMd } from "@/hooks/use-media-md";
import { useShopCart } from "@/hooks/use-shop-cart";
import { cn } from "@/lib/utils";

/**
 * Compact floating cart card (mobile always; desktop after add-to-cart).
 * On desktop, clicking the card expands into the full slide-over drawer.
 */
export function ShopCartMobileFloat({
  themed,
}: {
  themed?:
    | "comilmart"
    | "daily-gazette"
    | "grain-bowl"
    | "mizu-springs"
    | "butcher-board"
    | "beauty-edit"
    | "soft-vitrine"
    | "zetu";
} = {}) {
  const isMd = useMediaMd();
  const { drawerOpen, closeDrawer, showAllCartItems } = useShopCart();
  const comilmart = themed === "comilmart";
  const gazette = themed === "daily-gazette";
  const grainBowl = themed === "grain-bowl";
  const mizu = themed === "mizu-springs";
  const butcher = themed === "butcher-board";
  const beauty = themed === "beauty-edit";
  const softVitrine = themed === "soft-vitrine";
  const zetu = themed === "zetu";

  if (!drawerOpen) {
    return null;
  }

  function expandToFullDrawer() {
    if (!isMd) return;
    showAllCartItems();
  }

  const floatClass = comilmart
    ? cn(comilmartStyles.cartFloat, isMd && "cursor-pointer")
    : gazette
      ? cn(gazetteStyles.cartFloat, isMd && "cursor-pointer")
      : grainBowl
        ? cn(grainBowlStyles.cartFloat, isMd && "cursor-pointer")
        : mizu
          ? cn(mizuStyles.cartFloat, isMd && "cursor-pointer")
          : softVitrine
            ? cn(softVitrineStyles.cartFloat, isMd && "cursor-pointer")
            : zetu
              ? cn(zetuStyles.cartFloat, isMd && "cursor-pointer")
              : beauty
                ? cn(beautyStyles.cartFloat, isMd && "cursor-pointer")
                : butcher
                  ? cn(butcherStyles.cartFloat, isMd && "cursor-pointer")
                  : cn(
                "absolute flex max-h-[min(68dvh,28rem)] w-[min(calc(100vw-1.5rem),21rem)] flex-col overflow-hidden rounded-[6px] border border-[var(--storefront-card-border,#e2e5e2)] bg-[var(--storefront-paper-elevated,#fff)] shadow-[0_24px_56px_-16px_rgba(20,24,22,0.4)]",
                "origin-bottom-right animate-in fade-in-0 zoom-in-95 slide-in-from-bottom-3 duration-300",
                isMd
                  ? "bottom-6 right-6 cursor-pointer"
                  : "right-3 bottom-[calc(5.25rem+env(safe-area-inset-bottom))]",
              );

  const label = gazette
    ? isMd
      ? "Hold slip. Click to open the full slip"
      : "Hold slip"
    : grainBowl
      ? isMd
        ? "Your basket — click to open the full basket"
        : "Your basket"
      : mizu || beauty || softVitrine || zetu
        ? isMd
          ? "Your bag — click to open full bag"
          : "Your bag"
      : butcher
        ? isMd
          ? "Your slip — click to open full slip"
          : "Your slip"
        : isMd
          ? "Your cart — click to open full cart"
          : "Your cart";

  return (
    <div className="fixed inset-0 z-50" role="presentation">
      <button
        type="button"
        className="absolute inset-0 bg-black/20 backdrop-blur-[3px] transition-opacity animate-in fade-in-0 duration-200"
        aria-label={
          gazette
            ? "Close hold slip"
            : grainBowl
              ? "Close basket"
              : mizu || beauty || softVitrine || zetu
                ? "Close bag"
              : butcher
                ? "Close slip"
                : "Close cart"
        }
        onClick={closeDrawer}
      />

      <div
        className={floatClass}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        onClick={(e) => {
          if (!isMd) return;
          const target = e.target as HTMLElement | null;
          if (target?.closest("button, a, input, textarea, select")) return;
          expandToFullDrawer();
        }}
      >
        {comilmart ? (
          <ComilmartCartPanel
            onClose={closeDrawer}
            compactHeader
            onExpand={isMd ? expandToFullDrawer : undefined}
          />
        ) : gazette ? (
          <DailyGazetteCartPanel
            onClose={closeDrawer}
            compactHeader
            onExpand={isMd ? expandToFullDrawer : undefined}
          />
        ) : grainBowl ? (
          <GrainBowlCartPanel
            onClose={closeDrawer}
            compactHeader
            onExpand={isMd ? expandToFullDrawer : undefined}
          />
        ) : mizu ? (
          <MizuSpringsCartPanel
            onClose={closeDrawer}
            compactHeader
            onExpand={isMd ? expandToFullDrawer : undefined}
          />
        ) : softVitrine ? (
          <SoftVitrineCartPanel
            onClose={closeDrawer}
            compactHeader
            onExpand={isMd ? expandToFullDrawer : undefined}
          />
        ) : zetu ? (
          <ZetuCartPanel
            onClose={closeDrawer}
            compactHeader
            onExpand={isMd ? expandToFullDrawer : undefined}
          />
        ) : beauty ? (
          <BeautyEditCartPanel
            onClose={closeDrawer}
            compactHeader
            onExpand={isMd ? expandToFullDrawer : undefined}
          />
        ) : butcher ? (
          <ButcherBoardCartPanel
            onClose={closeDrawer}
            compactHeader
            onExpand={isMd ? expandToFullDrawer : undefined}
          />
        ) : (
          <ShopCartPanelBody
            onClose={closeDrawer}
            compactHeader
            onExpand={isMd ? expandToFullDrawer : undefined}
          />
        )}
      </div>
    </div>
  );
}
