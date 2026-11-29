"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import ShopCheckoutForm from "@/components/storefront/shop-checkout-form";
import { ShopCheckoutDrawerChrome } from "@/components/storefront/shop-checkout-drawer-chrome";
import { ShopSlideOver } from "@/components/storefront/shop-slide-over";
import { BeautyEditCheckoutChrome } from "@/components/storefront/templates/store/beauty-edit-checkout-chrome";
import { BlankDropCheckout } from "@/components/storefront/templates/store/blank-drop-checkout";
import { ButcherBoardCheckoutChrome } from "@/components/storefront/templates/store/butcher-board-checkout-chrome";
import { ComilmartCheckoutChrome } from "@/components/storefront/templates/store/comilmart-checkout-chrome";
import { DailyGazetteCheckoutChrome } from "@/components/storefront/templates/store/daily-gazette-checkout-chrome";
import { GrainBowlCheckoutChrome } from "@/components/storefront/templates/store/grain-bowl-checkout-chrome";
import { MizuSpringsCheckoutChrome } from "@/components/storefront/templates/store/mizu-springs-checkout-chrome";
import { SoftVitrineCheckoutChrome } from "@/components/storefront/templates/store/soft-vitrine-checkout-chrome";
import { ZetuCheckoutChrome } from "@/components/storefront/templates/store/zetu-checkout-chrome";
import { useShopCartOptional } from "@/hooks/use-shop-cart";
import { useMediaMd } from "@/hooks/use-media-md";
import { APP_ROUTES } from "@/lib/config";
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

type Props = {
  slug: string;
  /** Drawer from cart vs dedicated `/shop/checkout` route */
  mode: "drawer" | "page";
};

export function ShopCheckoutExperience({ slug, mode }: Props) {
  const isMd = useMediaMd();
  const router = useRouter();
  const cart = useShopCartOptional();
  const [orderPlaced, setOrderPlaced] = useState(false);
  const [thankYou, setThankYou] = useState(false);
  const blankDrop = isBlankDropStoreTheme();
  const beautyEdit = isBeautyEditStoreTheme();
  const butcher = isButcherBoardStoreTheme();
  const comilmart = isComilmartStoreTheme();
  const gazette = isDailyGazetteStoreTheme();
  const grainBowl = isGrainBowlStoreTheme();
  const mizu = isMizuSpringsStoreTheme();
  const softVitrine = isSoftVitrineStoreTheme();
  const zetu = isZetuStoreTheme();

  const onClose = () => {
    if (mode === "drawer") {
      cart?.closeCheckout();
      return;
    }
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
      return;
    }
    router.push(APP_ROUTES.shop);
  };

  if (blankDrop && mode === "page") {
    return <BlankDropCheckout slug={slug} />;
  }

  const form = (
    <ShopCheckoutForm
      slug={slug}
      embedded={isMd}
      onOrderPlacedChange={setOrderPlaced}
      onThankYouChange={setThankYou}
    />
  );

  if (blankDrop && mode === "drawer") {
    const open = Boolean(cart?.checkoutOpen);
    if (!open) return null;
    return (
      <ShopSlideOver
        variant="panel"
        open={open}
        onClose={onClose}
        ariaLabel="Checkout"
        zIndex={74}
      >
        <BlankDropCheckout slug={slug} />
      </ShopSlideOver>
    );
  }

  if (!isMd) {
    if (gazette) {
      return (
        <DailyGazetteCheckoutChrome
          onClose={onClose}
          orderPlaced={orderPlaced}
          thankYou={thankYou}
        >
          {form}
        </DailyGazetteCheckoutChrome>
      );
    }
    if (mizu) {
      return (
        <MizuSpringsCheckoutChrome
          onClose={onClose}
          orderPlaced={orderPlaced}
          thankYou={thankYou}
        >
          {form}
        </MizuSpringsCheckoutChrome>
      );
    }
    if (grainBowl) {
      return (
        <GrainBowlCheckoutChrome
          onClose={onClose}
          orderPlaced={orderPlaced}
          thankYou={thankYou}
        >
          {form}
        </GrainBowlCheckoutChrome>
      );
    }
    if (softVitrine) {
      return (
        <SoftVitrineCheckoutChrome
          onClose={onClose}
          orderPlaced={orderPlaced}
          thankYou={thankYou}
        >
          {form}
        </SoftVitrineCheckoutChrome>
      );
    }
    if (beautyEdit) {
      return (
        <BeautyEditCheckoutChrome
          onClose={onClose}
          orderPlaced={orderPlaced}
          thankYou={thankYou}
        >
          {form}
        </BeautyEditCheckoutChrome>
      );
    }
    if (zetu) {
      return (
        <ZetuCheckoutChrome
          onClose={onClose}
          orderPlaced={orderPlaced}
          thankYou={thankYou}
        >
          {form}
        </ZetuCheckoutChrome>
      );
    }
    if (butcher) {
      return (
        <ButcherBoardCheckoutChrome
          onClose={onClose}
          orderPlaced={orderPlaced}
          thankYou={thankYou}
        >
          {form}
        </ButcherBoardCheckoutChrome>
      );
    }
    return (
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">{form}</div>
    );
  }

  const open = mode === "drawer" ? Boolean(cart?.checkoutOpen) : true;

  if (mode === "drawer" && !open) {
    return null;
  }

  const CheckoutChrome = gazette
    ? DailyGazetteCheckoutChrome
    : mizu
      ? MizuSpringsCheckoutChrome
      : grainBowl
        ? GrainBowlCheckoutChrome
        : softVitrine
        ? SoftVitrineCheckoutChrome
        : zetu
          ? ZetuCheckoutChrome
          : beautyEdit
            ? BeautyEditCheckoutChrome
            : butcher
              ? ButcherBoardCheckoutChrome
              : comilmart
                ? ComilmartCheckoutChrome
                : ShopCheckoutDrawerChrome;

  return (
    <ShopSlideOver
      variant="panel"
      open={open}
      onClose={onClose}
      ariaLabel={
        gazette
          ? "File this order"
          : mizu
            ? "Complete your order"
            : grainBowl
              ? "Pack this order"
              : softVitrine || beautyEdit || zetu
              ? "Checkout"
              : butcher
                ? "Settle the slip"
                : "Checkout"
      }
      zIndex={74}
      className={
        gazette
          ? "dg-slide-over"
          : mizu
            ? "ms-slide-over"
            : grainBowl
              ? "gb-checkout-over"
              : softVitrine
              ? "sv-slide-over"
              : zetu
                ? "zt-slide-over"
                : beautyEdit
              ? "be-slide-over"
              : butcher
                ? "bb-slide-over"
                : comilmart
                  ? "cm-slide-over"
                  : undefined
      }
    >
      <CheckoutChrome
        onClose={onClose}
        orderPlaced={orderPlaced}
        thankYou={thankYou}
      >
        {form}
      </CheckoutChrome>
    </ShopSlideOver>
  );
}
