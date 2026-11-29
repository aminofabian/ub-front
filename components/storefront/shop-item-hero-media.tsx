"use client";

import Image from "next/image";

import { StorefrontProductPhotoButton } from "@/components/storefront/storefront-product-photo-button";
import { useStorefrontDisplayImage } from "@/components/storefront/storefront-staff-edit";
import { cn } from "@/lib/utils";

/** PDP hero image with optional staff photo upload in edit mode. */
export function ShopItemHeroMedia({
  itemId,
  itemName,
  imageUrl,
  imageAlt,
  plate = false,
}: {
  itemId: string;
  itemName: string;
  imageUrl: string | null;
  imageAlt?: string | null;
  /** Draw the product on a round plate over the shop's colour, instead of in a square on a muted field. */
  plate?: boolean;
}) {
  const displayUrl = useStorefrontDisplayImage(itemId, imageUrl);

  return (
    <div
      className={cn(
        "relative aspect-square w-full",
        plate
          ? "rounded-full bg-primary-foreground/15 ring-1 ring-primary-foreground/30"
          : "overflow-hidden rounded-xl bg-muted",
      )}
    >
      {displayUrl ? (
        <Image
          src={displayUrl}
          alt={imageAlt?.trim() || itemName}
          fill
          className={plate ? "object-contain p-[4%]" : "object-cover"}
          sizes="(max-width: 1024px) 100vw, 640px"
          priority
        />
      ) : (
        <div
          className={cn(
            "flex h-full items-center justify-center font-medium",
            plate ? "text-7xl font-extrabold text-primary-foreground" : "text-6xl text-muted-foreground/40",
          )}
        >
          {itemName.slice(0, 1).toUpperCase()}
        </div>
      )}
      <StorefrontProductPhotoButton itemId={itemId} itemName={itemName} />
    </div>
  );
}
