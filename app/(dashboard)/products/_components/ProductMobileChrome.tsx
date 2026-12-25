"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  FileUp,
  Library,
  ListFilter,
  PackagePlus,
  ScanBarcode,
  Search,
  X,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { APP_ROUTES } from "@/lib/config";
import type { CatalogListApi } from "../_hooks/useCatalogList";
import {
  catalogFilterNeedsCountClass,
  catalogFilterNeedsRowActiveClass,
  catalogFilterNeedsRowClass,
  catalogFilterNeedsSheetClass,
  catalogFilterInputClass,
} from "./catalog-list-styles";
import { SearchableSelect } from "./SearchableSelect";
import { categorySelectOptions } from "./category-select-options";

type Props = {
  catalog: Pick<
    CatalogListApi,
    | "search"
    | "setSearch"
    | "debouncedSearch"
    | "filterCategoryId"
    | "setFilterCategoryId"
    | "catalogScope"
    | "setCatalogScope"
    | "sortedCategories"
    | "filterNoBarcode"
    | "setFilterNoBarcode"
    | "filterInactiveOnly"
    | "setFilterInactiveOnly"
    | "filterNoPrice"
    | "setFilterNoPrice"
    | "filterZeroStock"
    | "setFilterZeroStock"
    | "filterLowStock"
    | "setFilterLowStock"
    | "filterPriceLoss"
    | "setFilterPriceLoss"
    | "catalogStats"
    | "includeCategoryDescendants"
    | "setIncludeCategoryDescendants"
    | "resetFilters"
    | "listTotalElements"
    | "listHeadline"
  >;
  canCreate: boolean;
  onCreateNew: () => void;
  onAddFromCatalog?: () => void;
  canAddFromCatalog?: boolean;
  /** Opens the shared catalog with the camera on; omitted without the import permission. */
  onScanToAdd?: () => void;
  searchPlaceholder?: string;
  addLabel?: string;
};

const SCOPE = [
  ["ALL", "All"],
  ["SKUS_ONLY", "For sale"],
  ["PARENTS_ONLY", "Families"],
  ["VARIANTS_ONLY", "Packs"],
] as const;

function countPanelFilters(catalog: Props["catalog"]): number {
  let n = 0;
  if (catalog.filterCategoryId.trim()) n += 1;
  if (catalog.filterNoBarcode) n += 1;
  if (catalog.filterNoPrice) n += 1;
  if (catalog.filterZeroStock) n += 1;
  if (catalog.filterLowStock) n += 1;
  if (catalog.filterPriceLoss) n += 1;
  if (catalog.filterInactiveOnly) n += 1;
  if (catalog.filterCategoryId.trim() && !catalog.includeCategoryDescendants) {
    n += 1;
  }
  return n;
}

const toolBtn = cn(
  "relative inline-flex size-11 shrink-0 items-center justify-center",
  "border-l border-border bg-background text-foreground/55 transition-colors",
  "hover:bg-muted/40 hover:text-foreground",
  "focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring/40",
  "disabled:pointer-events-none disabled:opacity-40",
);

/**
 * Mobile catalog chrome — search, Add, scope. Filters + library live in the panel
 * so the product list keeps most of the viewport.
 */
export function ProductMobileChrome({
  catalog,
  canCreate,
  onCreateNew,
  onAddFromCatalog,
  canAddFromCatalog = false,
  onScanToAdd,
  searchPlaceholder = "Search products",
  addLabel = "Add product",
}: Props) {
  const [panelOpen, setPanelOpen] = useState(false);
  const categoryOptions = useMemo(
    () => categorySelectOptions(catalog.sortedCategories),
    [catalog.sortedCategories],
  );
  const searchPending =
    catalog.search.trim() !== catalog.debouncedSearch.trim();
  const panelCount = countPanelFilters(catalog);
  const panelForced = panelCount > 0;
  const showPanel = panelOpen || panelForced;
  const filtersDirty =
    panelCount > 0 ||
    catalog.catalogScope !== "ALL" ||
    Boolean(catalog.search.trim());

  const needs = (
    [
      [
        "No barcode",
        catalog.filterNoBarcode,
        () => catalog.setFilterNoBarcode((v) => !v),
        catalog.catalogStats.missingBarcode,
      ],
      [
        "No price",
        catalog.filterNoPrice,
        () => catalog.setFilterNoPrice((v) => !v),
        catalog.catalogStats.missingPrice,
      ],
      [
        "Out of stock",
        catalog.filterZeroStock,
        () => catalog.setFilterZeroStock((v) => !v),
        catalog.catalogStats.zeroStock,
      ],
      [
        "Low stock",
        catalog.filterLowStock,
        () => catalog.setFilterLowStock((v) => !v),
        catalog.catalogStats.lowStock,
      ],
      [
        "Inactive",
        catalog.filterInactiveOnly,
        () => catalog.setFilterInactiveOnly((v) => !v),
        catalog.catalogStats.inactive,
      ],
      [
        "Negative margin",
        catalog.filterPriceLoss,
        () => catalog.setFilterPriceLoss((v) => !v),
        catalog.catalogStats.priceLoss,
      ],
    ] as const
  ).filter(
    ([label, active, , count]) =>
      label === "Negative margin" || count > 0 || active,
  );

  return (
    <div className="sticky top-0 z-20 shrink-0 border-b border-border bg-background lg:hidden">
      <div className="flex flex-col">
        {/* Search + filter + Add — library/import moved into the panel */}
        <div className="flex items-stretch border-b border-border">
          <div className="relative min-w-0 flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-foreground/40"
              aria-hidden
            />
            <input
              id="catalog-omni-mobile"
              data-catalog-omni
              className={cn(
                "h-11 w-full border-0 bg-transparent pl-10 pr-9 text-[16px] text-foreground shadow-none",
                "placeholder:text-foreground/35",
                "focus-visible:outline-none focus-visible:ring-0",
              )}
              value={catalog.search}
              onChange={(e) => catalog.setSearch(e.target.value)}
              placeholder={`${searchPlaceholder}…`}
              aria-label={searchPlaceholder}
              enterKeyHint="search"
              autoCapitalize="off"
              autoCorrect="off"
            />
            {catalog.search ? (
              <button
                type="button"
                onClick={() => catalog.setSearch("")}
                className="absolute right-2 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center text-foreground/40 hover:text-foreground"
                aria-label="Clear search"
              >
                <X className="size-4" aria-hidden />
              </button>
            ) : null}
          </div>

          <button
            type="button"
            onClick={() => setPanelOpen((v) => !v)}
            aria-expanded={showPanel}
            aria-label="Filters"
            className={cn(
              toolBtn,
              "size-11",
              (showPanel || panelCount > 0) &&
                "bg-foreground text-background hover:bg-foreground hover:text-background",
            )}
          >
            <ListFilter className="size-4" aria-hidden />
            {panelCount > 0 ? (
              <span className="absolute right-1.5 top-1.5 flex size-3.5 items-center justify-center bg-background text-[8px] font-bold tabular-nums text-foreground">
                {panelCount}
              </span>
            ) : null}
          </button>

          {onScanToAdd ? (
            <button
              type="button"
              onClick={onScanToAdd}
              aria-label="Scan barcodes to add from the shared catalog"
              title="Scan barcodes to add from the shared catalog"
              className={cn(toolBtn, "size-11")}
            >
              <ScanBarcode className="size-4" aria-hidden />
            </button>
          ) : null}

          <button
            type="button"
            disabled={!canCreate}
            onClick={onCreateNew}
            className={cn(
              "relative inline-flex h-11 shrink-0 items-center gap-1.5 border-l border-border px-3.5 text-[13px] font-semibold tracking-tight",
              "bg-[var(--catalog-primary,#0f766e)] text-white",
              "transition-colors active:bg-[color-mix(in_srgb,var(--catalog-primary,#0f766e)_88%,#000)]",
              "focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-white/50",
              "disabled:pointer-events-none disabled:bg-foreground/25 disabled:text-background/80",
            )}
            aria-label={addLabel}
          >
            <PackagePlus className="size-4 shrink-0" aria-hidden />
            Add
          </button>
        </div>

        {/* Scope + live count on one row */}
        <div className="flex items-stretch border-b border-border">
          <div
            className="grid min-w-0 flex-1 grid-cols-4 divide-x divide-border"
            role="tablist"
            aria-label="Catalog scope"
          >
            {SCOPE.map(([value, label]) => {
              const active = catalog.catalogScope === value;
              return (
                <button
                  key={value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => catalog.setCatalogScope(value)}
                  className={cn(
                    "h-9 text-[11px] font-medium tracking-tight transition-colors",
                    active
                      ? "bg-muted/50 font-semibold text-foreground"
                      : "bg-background text-foreground/50 hover:bg-muted/30 hover:text-foreground",
                  )}
                >
                  {label}
                </button>
              );
            })}
          </div>
          <div className="flex h-9 shrink-0 items-center gap-2 border-l border-border bg-muted/15 px-2.5">
            <p className="text-[11px] font-semibold tabular-nums tracking-tight text-foreground/55">
              {catalog.listHeadline.count.toLocaleString()}
              {searchPending ? (
                <span className="font-medium text-foreground/35">…</span>
              ) : null}
            </p>
            {filtersDirty ? (
              <button
                type="button"
                onClick={() => {
                  catalog.resetFilters();
                  setPanelOpen(false);
                }}
                className="text-[10px] font-semibold tracking-tight text-foreground/50 hover:text-foreground"
              >
                Clear
              </button>
            ) : null}
          </div>
        </div>

        {showPanel ? (
          <div className="space-y-3 border-t border-border bg-background px-3 py-3">
            <div className="grid grid-cols-2 gap-2">
              {onAddFromCatalog && canAddFromCatalog ? (
                <button
                  type="button"
                  disabled={!canCreate}
                  onClick={onAddFromCatalog}
                  className="flex h-11 items-center justify-center gap-2 rounded-xl border border-border bg-background text-[13px] font-semibold text-foreground/80 disabled:opacity-40"
                >
                  <Library className="size-4" aria-hidden />
                  Library
                </button>
              ) : null}
              <Link
                href={APP_ROUTES.businessImport}
                className={cn(
                  "flex h-11 items-center justify-center gap-2 rounded-xl border border-border bg-background text-[13px] font-semibold text-foreground/80",
                  !(onAddFromCatalog && canAddFromCatalog) && "col-span-2",
                )}
              >
                <FileUp className="size-4" aria-hidden />
                Import CSV
              </Link>
            </div>

            <div className="space-y-1.5">
              <p className="text-[10px] font-semibold tracking-[-0.02em] text-foreground/40">
                Category
              </p>
              <SearchableSelect
                className={cn(
                  catalogFilterInputClass,
                  "h-11 w-full rounded-xl text-[15px] sm:rounded-none sm:text-[13px]",
                )}
                value={catalog.filterCategoryId}
                onChange={catalog.setFilterCategoryId}
                options={categoryOptions}
                noneLabel="All categories"
                placeholder="Type to find…"
                aria-label="Filter by category"
              />
              {catalog.filterCategoryId ? (
                <button
                  type="button"
                  onClick={() =>
                    catalog.setIncludeCategoryDescendants((v) => !v)
                  }
                  aria-pressed={catalog.includeCategoryDescendants}
                  className={cn(
                    "flex h-11 w-full items-center justify-between rounded-xl border border-border px-3 text-[13px] font-medium",
                    catalog.includeCategoryDescendants
                      ? "bg-muted/50 text-foreground"
                      : "bg-background text-foreground/55",
                  )}
                >
                  Include subcategories
                  <span className="text-[10px] tracking-[-0.02em] text-foreground/40">
                    {catalog.includeCategoryDescendants ? "On" : "Off"}
                  </span>
                </button>
              ) : null}
            </div>

            {needs.length > 0 ? (
              <div className="space-y-1.5">
                <p className="text-[10px] font-semibold tracking-[-0.02em] text-foreground/40">
                  Needs
                </p>
                <div className={catalogFilterNeedsSheetClass}>
                  {needs.map(([label, active, onClick, count]) => (
                    <button
                      key={label}
                      type="button"
                      onClick={onClick}
                      aria-pressed={active}
                      className={cn(
                        catalogFilterNeedsRowClass,
                        "h-11",
                        active && catalogFilterNeedsRowActiveClass,
                      )}
                    >
                      <span className="min-w-0 truncate">{label}</span>
                      <span className={catalogFilterNeedsCountClass}>
                        {count.toLocaleString()}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-[11px] text-foreground/45">
                No attention filters right now.
              </p>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
