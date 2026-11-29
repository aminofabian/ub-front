"use client";

import Link from "next/link";
import { LogIn, Smartphone, UserRound } from "lucide-react";
import { Suspense, type CSSProperties } from "react";
import { usePathname, useSearchParams } from "next/navigation";

import ShopSearchBar from "@/components/storefront/shop-search-bar";
import { ShopCartTrigger } from "@/components/storefront/shop-cart-trigger";
import {
  useSignInCueClass,
  useStorefrontAccountLink,
} from "@/components/storefront/storefront-account-link";
import { StorefrontEditableLogo } from "@/components/storefront/storefront-editable-logo";
import { readableInkOn } from "@/lib/color-contrast";
import { APP_ROUTES } from "@/lib/config";
import { activeStorefrontCategorySlugFromPathname } from "@/lib/shop-url";

function AccountNavLink({
  className,
  iconClassName,
  showLabel,
  showCompactLabel,
  primaryHex,
}: {
  className: string;
  iconClassName?: string;
  showLabel?: boolean;
  /**
   * Compact headers: the word carries the door instead of a bare glyph, which
   * reads as a wishlist/profile icon. It reads "Sign in" before a session and
   * "Account" after it, so the affordance is never unlabeled.
   */
  showCompactLabel?: boolean;
  /** Shop colour for the signed-out button. */
  primaryHex?: string | null;
}) {
  const { href, label, onActivate } = useStorefrontAccountLink();
  // Pre-hydration the label reads "Account" (the hook's server snapshot), so
  // the glyph follows the label rather than the raw signed-in state.
  const signedOut = label === "Sign in";
  const Icon = signedOut ? LogIn : UserRound;
  const compactLabel = Boolean(showCompactLabel);
  const cueClass = useSignInCueClass(signedOut);

  // Signed out, this is the one door staff and shoppers both need, so it is a
  // solid button in the shop's colour rather than grey text beside the cart.
  // Once signed in it steps back to the quiet "Account" link.
  if (signedOut && (showLabel || compactLabel)) {
    const fill =
      primaryHex && /^#[0-9a-fA-F]{6}$/.test(primaryHex.trim())
        ? primaryHex.trim()
        : "#141816";
    return (
      <Link
        href={href}
        aria-label={label}
        onClick={onActivate}
        className={[
          "inline-flex shrink-0 items-center justify-center gap-2 rounded-[3px] font-semibold whitespace-nowrap",
          "shadow-[0_6px_14px_-8px_rgba(20,24,22,0.55)] transition-[transform,filter] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]",
          "hover:brightness-[0.92] active:scale-[0.97] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--signin-cue-color)]",
          compactLabel ? "h-9 px-3 text-[13px]" : "h-10 px-4 text-sm",
          cueClass,
        ].join(" ")}
        style={
          {
            backgroundColor: fill,
            color: readableInkOn(fill),
            "--signin-cue-color": fill,
          } as CSSProperties
        }
      >
        <Icon className={compactLabel ? "size-4" : "size-[18px]"} aria-hidden />
        {label}
      </Link>
    );
  }

  return (
    <Link
      href={href}
      className={className}
      aria-label={label}
      onClick={onActivate}
      style={compactLabel ? { width: "auto", paddingLeft: 6, paddingRight: 6 } : undefined}
    >
      {showLabel ? (
        <>
          <span className="flex size-8 items-center justify-center rounded-[3px] bg-[var(--storefront-paper,#f4f5f4)] transition-colors group-hover:bg-[var(--storefront-rule,#e4e6e4)]">
            <Icon className="size-4" aria-hidden />
          </span>
          <span className="hidden whitespace-nowrap sm:inline">{label}</span>
        </>
      ) : compactLabel ? (
        <span className="whitespace-nowrap text-[11px] font-semibold tracking-tight">
          {label}
        </span>
      ) : (
        <Icon className={iconClassName ?? "size-4.5"} aria-hidden />
      )}
    </Link>
  );
}

function SearchFields({ primaryHex }: { primaryHex: string | null }) {
  const pathname = usePathname();
  const sp = useSearchParams();
  const q = sp.get("q")?.trim() ?? "";
  const pathSlug = activeStorefrontCategorySlugFromPathname(pathname);
  const categoryId = sp.get("categoryId")?.trim() || undefined;
  const typeId =
    sp.get("typeId")?.trim() || sp.get("departmentId")?.trim() || undefined;
  const searchActionPath =
    pathSlug !== "" ? pathname || APP_ROUTES.shop : undefined;
  return (
    <ShopSearchBar
      variant="header"
      defaultQuery={q || undefined}
      categoryId={pathSlug ? undefined : categoryId}
      typeId={typeId}
      searchActionPath={searchActionPath}
      accentHex={primaryHex}
    />
  );
}

export function ShopHeaderBar({
  slug,
  headerTitle,
  logoUrl,
  primaryHex,
}: {
  slug: string;
  headerTitle: string;
  logoUrl: string | null;
  primaryHex: string | null;
}) {
  return (
    <div className="border-b border-[var(--storefront-rule,#e4e6e4)] bg-[var(--storefront-paper-elevated,#fff)]/95 backdrop-blur-md">
      <div className="mx-auto max-w-7xl px-3 py-2 sm:px-6 sm:py-2.5">
        <div className="flex flex-col gap-2 lg:grid lg:grid-cols-[auto_1fr_auto] lg:items-center lg:gap-5">
          <div className="flex items-center gap-2 lg:contents">
            <StorefrontEditableLogo
              brand={headerTitle}
              logoUrl={logoUrl}
              primaryColor={primaryHex}
              variant="storefront"
              size="sm"
              href={APP_ROUTES.shop}
              className="min-w-0 flex-1 lg:hidden"
            />
            <StorefrontEditableLogo
              brand={headerTitle}
              logoUrl={logoUrl}
              primaryColor={primaryHex}
              variant="storefront"
              size="md"
              href={APP_ROUTES.shop}
              className="hidden shrink-0 self-center lg:inline-flex"
            />

            <div className="flex shrink-0 items-center justify-end gap-0.5 lg:hidden">
              {slug ? (
                <Link
                  href={APP_ROUTES.shopperPwa(slug)}
                  className="inline-flex h-9 items-center gap-1 rounded-lg px-1.5 text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground"
                  aria-label={`Add ${headerTitle} to your phone`}
                >
                  <Smartphone className="size-4.5 shrink-0" aria-hidden />
                  <span className="text-[11px] font-semibold tracking-tight">
                    App
                  </span>
                </Link>
              ) : null}
              <AccountNavLink
                showCompactLabel
                primaryHex={primaryHex}
                className="inline-flex size-9 items-center justify-center rounded-[3px] text-[var(--storefront-ink-muted,#5c6560)] transition-colors hover:bg-[var(--storefront-paper,#f4f5f4)] hover:text-[var(--storefront-ink,#141816)]"
              />
              {slug ? (
                <ShopCartTrigger accentHex={primaryHex} compact className="px-1" />
              ) : null}
            </div>
          </div>

          <div className="min-w-0 flex-1 lg:max-w-2xl lg:justify-self-stretch">
            <Suspense
              fallback={
                <div
                  className="h-9 animate-pulse rounded-[3px] bg-[var(--storefront-paper,#f4f5f4)] sm:h-10"
                  aria-hidden
                />
              }
            >
              <SearchFields primaryHex={primaryHex} />
            </Suspense>
          </div>

          <div className="hidden shrink-0 items-center justify-end gap-1.5 sm:gap-2 lg:flex">
            {slug ? (
              <Link
                href={APP_ROUTES.shopperPwa(slug)}
                className="inline-flex items-center gap-1.5 rounded-[3px] px-2 py-1.5 text-sm font-medium text-[var(--storefront-ink-muted,#5c6560)] transition-colors hover:bg-[var(--storefront-paper,#f4f5f4)] hover:text-[var(--storefront-ink,#141816)]"
              >
                <Smartphone className="size-4" aria-hidden />
                Get the app
              </Link>
            ) : null}
            <AccountNavLink
              showLabel
              primaryHex={primaryHex}
              className="group inline-flex items-center gap-1.5 rounded-[3px] px-2 py-1.5 text-sm font-medium text-[var(--storefront-ink-muted,#5c6560)] transition-colors hover:bg-[var(--storefront-paper,#f4f5f4)] hover:text-[var(--storefront-ink,#141816)]"
            />
            {slug ? <ShopCartTrigger accentHex={primaryHex} /> : null}
          </div>
        </div>
      </div>
    </div>
  );
}
