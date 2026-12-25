"use client";

import type { ReactNode } from "react";

import { ProductsHubNav } from "@/components/products/products-hub-nav";
import type { CareTheme } from "@/lib/care-theme";
import { cn } from "@/lib/utils";
import { CATALOG_SURFACE } from "./catalog-chrome";

export const PRODUCTS_CATALOG_VARS = {
  ["--catalog-primary" as string]: "#1D4B3B",
  ["--catalog-ink" as string]: "#121A16",
  ["--catalog-shelf" as string]: "#FCFAF5",
  ["--catalog-slip" as string]: "#FCFAF5",
  ["--font-sans" as string]: "var(--font-manrope), system-ui, sans-serif",
  ["--font-heading" as string]: "var(--font-manrope), system-ui, sans-serif",
} as const;

export const CARE_PRODUCTS_CATALOG_VARS = {
  ...PRODUCTS_CATALOG_VARS,
  ["--catalog-shelf" as string]: "#F3F8F4",
  ["--catalog-slip" as string]: "#F9FCF9",
} as const;

export function ProductsPageLayout({
  children,
  headerActions,
  headerExtra,
  className,
  hideHubNav = false,
  hideSrHeading = false,
  careTheme = null,
}: {
  children: ReactNode;
  headerActions?: ReactNode;
  /** e.g. attention filter chips below the toolbar */
  headerExtra?: ReactNode;
  className?: string;
  /** The page brings its own heading and product-family links. */
  hideHubNav?: boolean;
  hideSrHeading?: boolean;
  careTheme?: CareTheme | null;
}) {
  const showToolbar = Boolean(headerActions || headerExtra);

  return (
    <div
      className={cn(
        "catalog-paper relative mx-auto flex h-full min-h-0 w-full max-w-[1400px] flex-col px-0 pb-[max(0.25rem,env(safe-area-inset-bottom))] pt-0 sm:px-4 sm:pb-4 sm:pt-2.5",
        careTheme && "bg-[#F6FAF7] dark:bg-[#0e1813]",
        className,
      )}
      style={careTheme ? CARE_PRODUCTS_CATALOG_VARS : PRODUCTS_CATALOG_VARS}
      data-care-theme={careTheme ?? undefined}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-[var(--catalog-shelf)] max-lg:hidden"
      />

      <div className="relative flex min-h-0 flex-1 flex-col gap-0 sm:gap-2">
        {hideHubNav ? null : (
          <div className={cn("shrink-0 p-0.5 max-lg:border-b max-lg:border-border max-lg:px-1 max-lg:py-1", CATALOG_SURFACE)}>
            <ProductsHubNav />
          </div>
        )}

        {showToolbar ? (
          <header className="shrink-0 space-y-1.5">
            {hideSrHeading ? null : <h1 className="sr-only">Products</h1>}
            {headerActions ? (
              <div className="flex min-w-0 items-center gap-2">
                {headerActions}
              </div>
            ) : null}
            {headerExtra}
          </header>
        ) : (
          hideSrHeading ? null : <h1 className="sr-only">Products</h1>
        )}

        <div className="flex min-h-0 min-w-0 flex-1 flex-col">{children}</div>
      </div>
    </div>
  );
}
