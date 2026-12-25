"use client";

import { useVirtualizer } from "@tanstack/react-virtual";
import { ChevronLeft, Loader2, Search, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import {
  OnboardingCatalogLoader,
  type OnboardingShelfLoad,
} from "@/components/onboarding/onboarding-catalog-loader";
import {
  OnboardingOpeningQuest,
  type OpeningDayStep,
} from "@/components/onboarding/onboarding-opening-quest";
import {
  CatalogViewSwitch,
  OnboardingCatalogProducts,
  type CatalogProductsView,
} from "@/components/onboarding/onboarding-catalog-products";
import { Switch } from "@/components/ui/switch";
import type {
  GlobalCatalogAdoptProgress,
  GlobalCategoryRecord,
  GlobalProductRecord,
} from "@/lib/api";
import { hapticTap } from "@/lib/haptics";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";

export type CatalogParentFilter =
  | { kind: "all" }
  | { kind: "pack"; packId: string; packName: string }
  | { kind: "category"; categoryId: string };

/** The first product whose bottom is still inside the shelf's scroll window. */
function firstVisibleProductId(container: HTMLElement): string | null {
  const top = container.getBoundingClientRect().top;
  const products = container.querySelectorAll<HTMLElement>("[data-product-id]");
  for (const product of products) {
    if (product.getBoundingClientRect().bottom > top) {
      return product.dataset.productId ?? null;
    }
  }
  return null;
}

function ParentButton({
  active,
  label,
  hint,
  onClick,
}: {
  active: boolean;
  label: string;
  hint?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "flex min-h-11 w-full shrink-0 items-center rounded-[14px] px-3 py-2 text-left text-[13px] leading-snug touch-manipulation",
        "transition-[background-color,color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4B3B] focus-visible:ring-offset-1 focus-visible:ring-offset-[#EFEBE2]",
        active
          ? "bg-[#1D4B3B] font-semibold text-[#F4F1EA]"
          : "font-medium text-[#2A332E] hover:bg-[#E6E1D6] hover:text-[#121A16]",
      )}
      title={hint ?? label}
    >
      <span className="line-clamp-2">{label}</span>
    </button>
  );
}

export type OnboardingCatalogShelfProps = {
  currency: string;
  categories: GlobalCategoryRecord[];
  packFilter: { packId: string; packName: string } | null;
  parentFilter: CatalogParentFilter;
  onParentFilterChange: (filter: CatalogParentFilter) => void;
  search: string;
  onSearchChange: (value: string) => void;
  products: GlobalProductRecord[];
  selected: Map<string, GlobalProductRecord>;
  onToggleProduct: (product: GlobalProductRecord) => void;
  onRemoveSelected: (productId: string) => void;
  onClearSelected: () => void;
  onSelectAllOnShelf?: () => void;
  onClearShelfSelection?: () => void;
  allShelfSelected?: boolean;
  shelfSelectableCount?: number;
  storefrontVisible: boolean;
  onStorefrontVisibleChange: (value: boolean) => void;
  loading?: boolean;
  /** The first load of the starter shelf, not a later search or aisle change. */
  preparingStarter?: boolean;
  loadState?: OnboardingShelfLoad | null;
  loadAnnouncement?: string | null;
  isPharmacy?: boolean;
  shelfCountLabel: string;
  canAdopt: boolean;
  importing?: boolean;
  importProgress?: GlobalCatalogAdoptProgress | null;
  /** Non-blocking note (e.g. lines skipped by preview) shown near the import button. */
  importNotice?: string | null;
  errorMessage?: string | null;
  onImport: () => void;
  onClose: () => void;
  mobileManifestOpen: boolean;
  onMobileManifestOpenChange: (open: boolean) => void;
  headerExtra?: ReactNode;
};

export function OnboardingCatalogShelf({
  currency,
  categories,
  packFilter,
  parentFilter,
  onParentFilterChange,
  search,
  onSearchChange,
  products,
  selected,
  onToggleProduct,
  onRemoveSelected,
  onClearSelected,
  onSelectAllOnShelf,
  onClearShelfSelection,
  allShelfSelected = false,
  shelfSelectableCount = 0,
  storefrontVisible,
  onStorefrontVisibleChange,
  loading = false,
  preparingStarter = false,
  loadState = null,
  loadAnnouncement = null,
  isPharmacy = false,
  shelfCountLabel,
  canAdopt,
  importing = false,
  importProgress = null,
  importNotice = null,
  errorMessage = null,
  onImport,
  onClose,
  mobileManifestOpen,
  onMobileManifestOpenChange,
  headerExtra,
}: OnboardingCatalogShelfProps) {
  const selectedList = [...selected.values()];
  const selectedCount = selectedList.length;
  const [catalogView, setCatalogView] = useState<CatalogProductsView>("shelf");
  const openingDayStep: OpeningDayStep = importing
    ? 3
    : preparingStarter
      ? 1
      : 2;
  const openingDayComplete =
    importing && importProgress?.phase === "finishing";
  const fallbackLoadStartedAt = useRef(Date.now());
  const productScrollRef = useRef<HTMLDivElement>(null);
  const pendingViewAnchor = useRef<string | null>(null);
  const manifestScrollRef = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line react-hooks/incompatible-library -- TanStack Virtual list
  const manifestVirtualizer = useVirtualizer({
    count: selectedCount,
    getScrollElement: () => manifestScrollRef.current,
    estimateSize: () => 52,
    overscan: 8,
  });

  useEffect(() => {
    const anchorId = pendingViewAnchor.current;
    if (!anchorId) return;
    pendingViewAnchor.current = null;
    const container = productScrollRef.current;
    if (!container) return;
    const match = [
      ...container.querySelectorAll<HTMLElement>("[data-product-id]"),
    ].find((node) => node.dataset.productId === anchorId);
    if (!match) return;
    const containerTop = container.getBoundingClientRect().top;
    const stickyHeader =
      catalogView === "ledger"
        ? container.querySelector<HTMLElement>("[data-ledger-head]")
        : null;
    const safeTop =
      containerTop + (stickyHeader?.getBoundingClientRect().height ?? 0) + 2;
    container.scrollTop += match.getBoundingClientRect().top - safeTop;
  }, [catalogView]);

  const importPercent = importProgress
    ? Math.min(100, Math.max(0, importProgress.percent))
    : 0;
  const importDetail =
    importProgress?.message?.trim() ||
    (importProgress
      ? `Importing ${importProgress.processed} of ${importProgress.total}…`
      : null);

  const parentRail = (
    <>
      <p className="shrink-0 border-b border-[rgba(18,26,22,0.1)] px-4 py-3 text-[13px] font-semibold text-[#121A16]">
        Parent
      </p>
      <div className="flex flex-col gap-0.5 overflow-y-auto p-2">
        {packFilter ? (
          <ParentButton
            active={parentFilter.kind === "pack"}
            label="Suggested"
            hint={packFilter.packName}
            onClick={() =>
              onParentFilterChange({
                kind: "pack",
                packId: packFilter.packId,
                packName: packFilter.packName,
              })
            }
          />
        ) : null}
        <ParentButton
          active={parentFilter.kind === "all"}
          label="All"
          onClick={() => onParentFilterChange({ kind: "all" })}
        />
        {categories.map((cat) => (
          <ParentButton
            key={cat.id}
            active={
              parentFilter.kind === "category" &&
              parentFilter.categoryId === cat.id
            }
            label={cat.name}
            onClick={() =>
              onParentFilterChange({
                kind: "category",
                categoryId: cat.id,
              })
            }
          />
        ))}
      </div>
    </>
  );

  const manifestBody = (
    <>
      <div className="border-b border-[rgba(18,26,22,0.1)] px-4 py-4">
        <p className="text-balance font-serif text-[1.3rem] font-medium leading-[1.15] text-[#121A16]">
          {selectedCount === 0
            ? "Nothing selected yet"
            : storefrontVisible
              ? `${selectedCount} product${selectedCount === 1 ? "" : "s"} · ready for your storefront`
              : `${selectedCount} product${selectedCount === 1 ? "" : "s"} · in-store only`}
        </p>
      </div>

      <div
        ref={manifestScrollRef}
        className="min-h-0 flex-1 overflow-y-auto px-3 py-3"
      >
        {selectedCount === 0 ? (
          <div className="flex h-full min-h-[10rem] items-center justify-center border border-dashed border-[rgba(18,26,22,0.22)] px-5 py-6 text-center text-[13px] leading-relaxed text-[#556159]">
            Tap shelf products to build your starter catalogue. Drafts stay until
            you import.
          </div>
        ) : (
          <ul
            className="relative w-full"
            style={{ height: manifestVirtualizer.getTotalSize() }}
          >
            {manifestVirtualizer.getVirtualItems().map((item) => {
              const product = selectedList[item.index];
              if (!product) return null;
              return (
                <li
                  key={product.id}
                  data-index={item.index}
                  ref={manifestVirtualizer.measureElement}
                  className="absolute left-0 top-0 flex w-full items-center gap-2 border-b border-dashed border-[rgba(18,26,22,0.2)] py-1 pl-1"
                  style={{ transform: `translateY(${item.start}px)` }}
                >
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-[13px] font-medium leading-snug text-[#121A16]">
                      {product.name}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] tabular-nums text-[#556159]">
                      {product.recommendedSellingPrice != null
                        ? formatMoney(product.recommendedSellingPrice, currency)
                        : "—"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoveSelected(product.id)}
                    disabled={importing}
                    className="inline-flex size-11 shrink-0 items-center justify-center rounded-[14px] text-[#626D66] transition-colors hover:text-[#121A16] active:bg-[#EFEBE2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4B3B] disabled:opacity-40"
                    aria-label={`Remove ${product.name}`}
                  >
                    <X className="size-4" aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="space-y-3 border-t border-[rgba(18,26,22,0.1)] px-4 py-4">
        <label className="flex items-center justify-between gap-3">
          <span className="text-[13px] font-medium text-[#2A332E]">
            Show on online store
          </span>
          <Switch
            checked={storefrontVisible}
            onCheckedChange={onStorefrontVisibleChange}
            disabled={importing}
          />
        </label>
        {errorMessage ? (
          <p className="text-[13px] leading-relaxed text-[#8F3F2F]" role="alert">
            {errorMessage}
          </p>
        ) : null}
        {importNotice ? (
          <p className="text-[13px] leading-relaxed text-[#8F3F2F]" role="status">
            {importNotice}
          </p>
        ) : null}
        {importing && importProgress ? (
          <p className="font-mono text-[12px] tabular-nums text-[#1D4B3B]" role="status">
            {importPercent}% · {importProgress.processed.toLocaleString()} /{" "}
            {importProgress.total.toLocaleString()} products
          </p>
        ) : null}
        <button
          type="button"
          disabled={(!canAdopt || selectedCount === 0) && !importing}
          aria-disabled={!canAdopt || selectedCount === 0 || importing}
          aria-busy={importing}
          onClick={() => {
            if (!canAdopt || selectedCount === 0 || importing) return;
            onImport();
          }}
          className={cn(
            "relative flex h-12 w-full items-center justify-center gap-2 overflow-hidden rounded-[14px] text-[15px] font-semibold tracking-[-0.01em]",
            "transition-[transform,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4B3B] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FCFAF5]",
            "motion-safe:active:scale-[0.97]",
            importing
              ? "pointer-events-none cursor-progress bg-[#1D4B3B] text-[#F4F1EA]"
              : canAdopt && selectedCount > 0
                ? "bg-[#1D4B3B] text-[#F4F1EA] hover:bg-[#163B2E]"
                : "cursor-not-allowed bg-[#E4DFD3] text-[#626D66]",
          )}
        >
          {importing ? (
            <span
              className="catalog-btn-sheen pointer-events-none absolute inset-y-0 left-0 w-2/5 bg-white/25"
              aria-hidden
            />
          ) : null}
          <span className="relative inline-flex items-center gap-2">
            {importing ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : null}
            {importing
              ? importProgress
                ? `Importing… ${importPercent}%`
                : "Importing…"
              : selectedCount > 0
                ? `Import ${selectedCount.toLocaleString("en-KE")} product${selectedCount === 1 ? "" : "s"}`
                : "Select products to import"}
          </span>
        </button>
        {selectedCount > 0 && !importing ? (
          <button
            type="button"
            onClick={onClearSelected}
            title="Clears every selected product, including other aisles"
            className="min-h-11 w-full text-center text-[13px] text-[#556159] underline-offset-4 hover:text-[#121A16] hover:underline"
          >
            Clear all selected
          </button>
        ) : null}
      </div>
    </>
  );

  const chipClass = (active: boolean) =>
    cn(
      "shrink-0 rounded-[14px] border px-3.5 py-2.5 text-[13px] font-medium touch-manipulation transition-colors duration-200 motion-safe:active:scale-[0.97]",
      active
        ? "border-[#1D4B3B] bg-[#1D4B3B] text-[#F4F1EA]"
        : "border-[rgba(18,26,22,0.14)] bg-[#FCFAF5] text-[#2A332E]",
    );

  return (
    <div className="kiosk-setup flex h-dvh max-h-dvh min-h-0 flex-col bg-[#F4F1EA] text-[#121A16]">
      <header className="shrink-0 border-b border-[rgba(18,26,22,0.1)] bg-[#F4F1EA]">
        <div className="flex items-center justify-between gap-3 px-3 pb-3 pt-[max(0.65rem,env(safe-area-inset-top))] sm:px-5 lg:py-4">
          <button
            type="button"
            onClick={onClose}
            disabled={importing}
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-[14px] border border-[rgba(18,26,22,0.14)] bg-[#FCFAF5] text-[#121A16] motion-safe:active:scale-95 disabled:opacity-50 lg:hidden"
            aria-label="Close catalogue"
          >
            <ChevronLeft className="size-5" aria-hidden />
          </button>
          <div className="min-w-0 flex-1 lg:pl-0">
            <h2 className="truncate font-serif text-[1.45rem] font-medium leading-tight text-[#121A16] lg:text-[1.75rem]">
              {importing && importProgress
                ? `Importing ${importProgress.processed.toLocaleString()} of ${importProgress.total.toLocaleString()}`
                : "Stock your shelves"}
            </h2>
            {importing ? null : loading ? (
              <p className="truncate text-[13px] text-[#556159]">
                Getting the shelf ready
              </p>
            ) : (
              <p className="truncate text-[13px] text-[#556159]">
                Tap products to add them to your shop
              </p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {importing && importProgress ? (
              <span className="font-mono text-sm font-semibold tabular-nums text-[#1D4B3B]">
                {importPercent}%
              </span>
            ) : null}
            {headerExtra}
            <button
              type="button"
              onClick={onClose}
              disabled={importing}
              className="hidden h-10 rounded-[14px] border border-[rgba(18,26,22,0.16)] bg-[#FCFAF5] px-4 text-[13px] font-semibold text-[#121A16] transition-colors hover:border-[rgba(18,26,22,0.4)] disabled:opacity-50 lg:inline-flex lg:items-center"
            >
              Close
            </button>
          </div>
        </div>
        {importing && importProgress ? (
          <div className="space-y-1.5 px-3 pb-3 sm:px-5">
            <div
              className="h-[3px] overflow-hidden bg-[rgba(18,26,22,0.12)]"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={importPercent}
              aria-label="Catalogue import progress"
            >
              <div
                className="h-full bg-[#1D4B3B] transition-[width] duration-300 ease-out"
                style={{ width: `${importPercent}%` }}
              />
            </div>
            {importDetail ? (
              <p className="truncate text-[12px] text-[#1D4B3B]" role="status">
                {importDetail}
              </p>
            ) : null}
          </div>
        ) : null}
      </header>

      <OnboardingOpeningQuest
        step={openingDayStep}
        complete={openingDayComplete}
      />

      <span className="sr-only" aria-live="polite" aria-atomic="true">
        {loadAnnouncement}
      </span>

      {loading && preparingStarter ? (
        <OnboardingCatalogLoader
          loaded={loadState?.loaded ?? 0}
          total={loadState?.total ?? 0}
          startedAt={loadState?.startedAt ?? fallbackLoadStartedAt.current}
          isPharmacy={isPharmacy}
        />
      ) : (
        <>
          <div className="mx-auto flex h-full min-h-0 w-full max-w-[1600px] flex-1 flex-col lg:flex-row">
            <aside className="hidden w-[11rem] shrink-0 flex-col border-r border-[rgba(18,26,22,0.1)] bg-[#EFEBE2] xl:w-[12.5rem] lg:flex">
              {parentRail}
            </aside>

            <div className="flex min-h-0 min-w-0 flex-1 flex-col">
              <div className="-mx-0 flex gap-1.5 overflow-x-auto overscroll-x-contain border-b border-[rgba(18,26,22,0.1)] bg-[#EFEBE2] px-2 py-2.5 [scrollbar-width:none] lg:hidden [&::-webkit-scrollbar]:hidden">
                {packFilter ? (
                  <button
                    type="button"
                    onClick={() =>
                      onParentFilterChange({
                        kind: "pack",
                        packId: packFilter.packId,
                        packName: packFilter.packName,
                      })
                    }
                    className={chipClass(parentFilter.kind === "pack")}
                  >
                    Suggested
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => onParentFilterChange({ kind: "all" })}
                  className={chipClass(parentFilter.kind === "all")}
                >
                  All
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() =>
                      onParentFilterChange({
                        kind: "category",
                        categoryId: cat.id,
                      })
                    }
                    className={chipClass(
                      parentFilter.kind === "category" &&
                        parentFilter.categoryId === cat.id,
                    )}
                  >
                    {cat.name}
                  </button>
                ))}
              </div>

              <div className="space-y-2.5 border-b border-[rgba(18,26,22,0.1)] bg-[#F4F1EA] px-3 py-3 sm:px-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <label className="relative block w-full min-w-0 sm:flex-1">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#626D66]"
                      aria-hidden
                    />
                    <input
                      type="search"
                      value={search}
                      onChange={(e) => onSearchChange(e.target.value)}
                      placeholder="Search products or type a barcode…"
                      className="h-12 w-full rounded-[14px] border border-[rgba(18,26,22,0.18)] bg-[#FCFAF5] pl-10 pr-3 text-base text-[#121A16] outline-none transition-[border-color,box-shadow] duration-200 placeholder:text-[#626D66] focus:border-[#1D4B3B] focus:ring-2 focus:ring-[#1D4B3B]/15 sm:h-11 sm:text-sm"
                      enterKeyHint="search"
                      autoCapitalize="off"
                      autoCorrect="off"
                    />
                  </label>
                  <CatalogViewSwitch
                    value={catalogView}
                    onChange={(next) => {
                      if (next === catalogView) return;
                      pendingViewAnchor.current = productScrollRef.current
                        ? firstVisibleProductId(productScrollRef.current)
                        : null;
                      setCatalogView(next);
                    }}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 text-[13px] text-[#556159]">
                  <h3 className="font-semibold text-[#121A16]">
                    {shelfCountLabel}
                  </h3>
                  <div className="flex items-center gap-3">
                    {loading ? (
                      <span role="status">
                        {loadState && loadState.total > 0
                          ? `Loading ${loadState.loaded.toLocaleString("en-KE")} of ${loadState.total.toLocaleString("en-KE")}…`
                          : "Loading…"}
                      </span>
                    ) : null}
                    {shelfSelectableCount > 0 && !importing ? (
                      <>
                        <button
                          type="button"
                          onClick={
                            allShelfSelected
                              ? onClearShelfSelection
                              : onSelectAllOnShelf
                          }
                          className="min-h-11 font-semibold text-[#1D4B3B] underline-offset-4 hover:underline active:opacity-70"
                        >
                          {allShelfSelected
                            ? "Deselect all"
                            : `Select all (${shelfSelectableCount})`}
                        </button>
                        {selectedCount > 0 ? (
                          <>
                            <span className="text-[#C9C3B5]" aria-hidden>
                              ·
                            </span>
                            <button
                              type="button"
                              onClick={onClearSelected}
                              title="Clears every selected product, including other aisles"
                              className="min-h-11 text-[#556159] underline-offset-4 hover:text-[#121A16] hover:underline active:opacity-70"
                            >
                              Clear all selected
                            </button>
                          </>
                        ) : null}
                      </>
                    ) : null}
                  </div>
                </div>
              </div>

              <div
                ref={productScrollRef}
                className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain p-2 pb-24 sm:p-3 lg:pb-3"
              >
                {products.length === 0 && !loading ? (
                  <div className="flex h-48 items-center justify-center text-[15px] text-[#556159]">
                    No products in this view.
                  </div>
                ) : (
                  <OnboardingCatalogProducts
                    view={catalogView}
                    products={products}
                    selected={selected}
                    currency={currency}
                    isPharmacy={isPharmacy}
                    onToggle={onToggleProduct}
                  />
                )}
              </div>
            </div>

            <aside className="hidden w-[min(100%,20rem)] shrink-0 flex-col border-l border-[rgba(18,26,22,0.1)] bg-[#FCFAF5] xl:w-[22rem] lg:flex">
              {manifestBody}
            </aside>
          </div>

          <div className="fixed inset-x-0 bottom-0 z-10 border-t border-[rgba(18,26,22,0.1)] bg-[#FCFAF5] p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden">
            <button
              type="button"
              aria-disabled={importing || selectedCount === 0}
              aria-busy={importing}
              onClick={() => {
                if (selectedCount === 0 || importing || mobileManifestOpen) {
                  return;
                }
                hapticTap(8);
                onMobileManifestOpenChange(true);
              }}
              className={cn(
                "relative flex h-12 w-full items-center justify-between overflow-hidden rounded-[14px] px-4 text-[15px] font-semibold",
                "transition-[transform,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] touch-manipulation",
                "motion-safe:active:scale-[0.97]",
                importing
                  ? "pointer-events-none cursor-progress bg-[#1D4B3B] text-[#F4F1EA]"
                  : selectedCount > 0
                    ? "bg-[#1D4B3B] text-[#F4F1EA]"
                    : "border border-[rgba(18,26,22,0.14)] bg-[#FCFAF5] text-[#556159]",
              )}
            >
              {importing ? (
                <span
                  className="catalog-btn-sheen pointer-events-none absolute inset-y-0 left-0 w-2/5 bg-white/25"
                  aria-hidden
                />
              ) : null}
              <span className="relative inline-flex items-center gap-2">
                {importing ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                ) : null}
                {importing
                  ? "Importing…"
                  : selectedCount > 0
                    ? "Review selection"
                    : "Tap products to add them"}
              </span>
              {selectedCount > 0 && !importing ? (
                <span className="relative font-mono text-[13px] tabular-nums">
                  {selectedCount.toLocaleString("en-KE")} selected
                </span>
              ) : null}
            </button>
          </div>

          {mobileManifestOpen ? (
            <div className="fixed inset-0 z-20 lg:hidden">
              <button
                type="button"
                className="absolute inset-0 bg-[#0D1713]/45"
                aria-label="Close selection"
                onClick={() => onMobileManifestOpenChange(false)}
              />
              <div className="absolute inset-x-0 bottom-0 flex max-h-[min(92dvh,40rem)] flex-col rounded-t-[2px] bg-[#FCFAF5] shadow-[0_-18px_44px_-22px_rgba(13,23,19,0.35)] motion-safe:animate-in motion-safe:slide-in-from-bottom-4 motion-safe:duration-250">
                <div className="flex shrink-0 flex-col items-center pt-2">
                  <span className="h-1 w-10 rounded-full bg-[#C9C3B5]" aria-hidden />
                </div>
                <div className="flex items-center justify-between px-4 pb-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onMobileManifestOpenChange(false)}
                    className="inline-flex size-11 items-center justify-center rounded-[14px] border border-[rgba(18,26,22,0.14)] text-[#121A16] motion-safe:active:scale-95"
                    aria-label="Back to shelf"
                  >
                    <ChevronLeft className="size-5" aria-hidden />
                  </button>
                  <p className="text-[15px] font-semibold text-[#121A16]">Your selection</p>
                  <span className="size-11" aria-hidden />
                </div>
                <div className="flex min-h-0 flex-1 flex-col overflow-hidden pb-[env(safe-area-inset-bottom)]">
                  {manifestBody}
                </div>
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
