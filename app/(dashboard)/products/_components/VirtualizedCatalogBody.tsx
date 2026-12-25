"use client";

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
} from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { CatalogEmptyShelf } from "./CatalogEmptyShelf";

import {
  itemListThumbnailUrl,
  type CategoryRecord,
  type ItemSummaryRecord,
} from "@/lib/api";
import type { MedicineAmongRecord } from "@/lib/pharmacy-api";
import { useMediaLg } from "@/hooks/use-media-lg";
import { cn } from "@/lib/utils";

import {
  catalogQtyPresentation,
  isPackUnits,
  packChipLabel,
  packEqualsLabel,
  toNumber,
} from "../_utils";
import {
  CATALOG_FIX_NAME_LABEL,
  findDuplicateCatalogRowIds,
  resolveCatalogCategoryLabel,
  resolveCatalogItemName,
  resolveCatalogListSubtitle,
  resolveCatalogVariantListTitle,
} from "@/lib/catalog-display";
import { CatalogColResizeHandle } from "./CatalogColResizeHandle";
import { CatalogListSkeleton } from "./CatalogListSkeleton";
import { CatalogListThumb } from "./CatalogListThumb";
import { CatalogPriceInput } from "./CatalogPriceInput";
import {
  listMarginPct,
  listSellPrice,
} from "./catalog-price-format";
import sheetStyles from "./catalog-list-grid.module.css";
import { useCatalogColumnWidths } from "./use-catalog-column-widths";
import {
  buildCatalogRowMeta,
  catalogListCategoryTagClass,
  catalogListGridClass,
  catalogListHeaderRowClass,
  catalogListMetricCellClass,
  catalogListMetricHeaderClass,
  catalogListCheckboxCellClass,
  catalogListProductCellClass,
  catalogListShellClass,
  catalogGridCol,
  catalogVariantRowIndentClass,
  catalogRowAccentClass,
  catalogRowHeightPx,
  catalogRowHierarchyClass,
  catalogRowInteractionClasses,
  catalogRowTone,
  catalogSheetRowHeaderClass,
  catalogStockTone,
  isCatalogParentSelectorRow,
} from "./catalog-list-styles";

export type CatalogDensity = "comfortable" | "dense";

export type VirtualizedCatalogBodyHandle = {
  scrollToIndex: (index: number) => void;
};

export type VirtualizedCatalogBodyProps = {
  rows: ItemSummaryRecord[];
  categoryById: Map<string, CategoryRecord>;
  variantIdsByParentId: Map<string, string[]>;
  selectedId: string | null;
  selectedIds: Set<string>;
  density: CatalogDensity;
  onRowClick: (id: string) => void;
  onToggleRowSelect: (id: string) => void | Promise<void>;
  onToggleSelectAllLoaded?: () => void;
  /** Header checkbox label. Defaults to selecting the loaded page. */
  selectLoadedLabel?: string;
  isRowActive: (row: ItemSummaryRecord) => boolean;
  loadingMore: boolean;
  hasMore: boolean;
  onLoadMore: () => void;
  initialLoading: boolean;
  catalogEmpty?: boolean;
  onAddFromCatalog?: () => void;
  canAddFromCatalog?: boolean;
  /** Current search text, so the no-match state can hand it to the shared catalog. */
  noMatchSearchTerm?: string;
  onSearchCatalog?: (q: string) => void;
  onCreateNew?: () => void;
  canCreateNew?: boolean;
  /** Inline Buy / Sell / Margin edits on sellable rows. */
  canEditBuyingPrice?: boolean;
  canEditSellingPrice?: boolean;
  /** Medicines among the loaded rows, straight from the pharmacy summary. */
  medicineByItemId?: ReadonlyMap<string, MedicineAmongRecord>;
  onCommitBuyingPrice?: (itemId: string, price: number) => void | Promise<void>;
  onCommitSellingPrice?: (itemId: string, price: number) => void | Promise<void>;
  onCommitMarginPct?: (
    itemId: string,
    marginPct: number,
    buy: number,
  ) => void | Promise<void>;
};

function FixNamePill() {
  return (
    <span className="inline-flex shrink-0 items-center gap-0.5 rounded-none border border-amber-600/35 bg-amber-500/10 px-1 py-px text-[8px] font-medium text-amber-800 dark:text-amber-200">
      {CATALOG_FIX_NAME_LABEL}
    </span>
  );
}

function compactStockDisplay(row: ItemSummaryRecord): {
  label: string;
  className: string;
  title: string;
  note: string | null;
} {
  const tone = catalogStockTone(row.stockQty);
  const presented = catalogQtyPresentation(row);
  return {
    label: presented.label,
    className:
      presented.label === "—" ? "text-muted-foreground/35" : tone.className,
    title: presented.title,
    note: presented.note,
  };
}

export const VirtualizedCatalogBody = forwardRef<
  VirtualizedCatalogBodyHandle,
  VirtualizedCatalogBodyProps
>(function VirtualizedCatalogBody(
  {
    rows,
    categoryById,
    variantIdsByParentId,
    selectedId,
    selectedIds,
    density,
    onRowClick,
    onToggleRowSelect,
    onToggleSelectAllLoaded,
    selectLoadedLabel = "Select this page",
    isRowActive,
    loadingMore,
    hasMore,
    onLoadMore,
    initialLoading,
    catalogEmpty = false,
    onAddFromCatalog,
    canAddFromCatalog = false,
    noMatchSearchTerm = "",
    onSearchCatalog,
    onCreateNew,
    canCreateNew = false,
    canEditBuyingPrice = false,
    canEditSellingPrice = false,
    medicineByItemId,
    onCommitBuyingPrice,
    onCommitSellingPrice,
    onCommitMarginPct,
  },
  ref,
) {
  const shellRef = useRef<HTMLDivElement>(null);
  const parentRef = useRef<HTMLDivElement>(null);
  const isLg = useMediaLg();
  const { guideRef, beginResize, resetColumn } =
    useCatalogColumnWidths(shellRef);
  const rowMetaById = useMemo(() => buildCatalogRowMeta(rows), [rows]);
  const duplicateRowIds = useMemo(
    () => findDuplicateCatalogRowIds(rows),
    [rows],
  );
  const rowById = useMemo(() => new Map(rows.map((r) => [r.id, r])), [rows]);
  const allLoadedSelected =
    rows.length > 0 && rows.every((row) => selectedIds.has(row.id));
  const someLoadedSelected =
    !allLoadedSelected && rows.some((row) => selectedIds.has(row.id));

  const checkLoadMore = useCallback(
    (el: HTMLDivElement) => {
      const { scrollTop, scrollHeight, clientHeight } = el;
      if (
        scrollHeight - scrollTop - clientHeight < 320 &&
        hasMore &&
        !loadingMore
      ) {
        onLoadMore();
      }
    },
    [hasMore, loadingMore, onLoadMore],
  );

  // eslint-disable-next-line react-hooks/incompatible-library -- TanStack Virtual list
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => parentRef.current,
    estimateSize: (index) => {
      const row = rows[index];
      const meta = rowMetaById.get(row.id);
      const kind = meta?.kind ?? "standalone";
      const base = catalogRowHeightPx(kind, density, meta);
      // Phone rows are taller (touch + readable name) — CSS min-height ~2.85rem.
      return isLg ? base : Math.max(base, 46);
    },
    overscan: 12,
  });

  useImperativeHandle(
    ref,
    () => ({
      scrollToIndex: (index: number) => {
        if (index < 0 || index >= rows.length) return;
        virtualizer.scrollToIndex(index, {
          align: "start",
          behavior: "smooth",
        });
      },
    }),
    [rows.length, virtualizer],
  );

  useEffect(() => {
    const el = parentRef.current;
    if (!el) return;
    checkLoadMore(el);
  }, [checkLoadMore, rows.length]);

  useEffect(() => {
    virtualizer.measure();
  }, [density, rows.length, virtualizer, isLg]);

  return (
    <div
      ref={shellRef}
      className={cn(catalogListShellClass, sheetStyles.shell)}
    >
      <div
        ref={guideRef}
        className={sheetStyles.guide}
        hidden
        aria-hidden
      />
      <div className={sheetStyles.sheetScroll}>
        <div className={sheetStyles.sheetInner}>
      {catalogEmpty ? null : (
        <div
          className={cn(
            sheetStyles.grid,
            catalogListGridClass,
            catalogListHeaderRowClass,
          )}
          role="row"
          aria-label="Catalog columns"
        >
          <span className={cn(catalogGridCol.check, "group/cat-col relative")}>
            {onToggleSelectAllLoaded && rows.length > 0 ? (
              <button
                type="button"
                onClick={onToggleSelectAllLoaded}
                className={cn(
                  catalogSheetRowHeaderClass,
                  "text-[9px] font-semibold tracking-[-0.02em]",
                  allLoadedSelected &&
                    "border border-[var(--catalog-primary,#0f766e)] bg-white text-[var(--catalog-primary,#0f766e)] hover:bg-white",
                  someLoadedSelected &&
                    !allLoadedSelected &&
                    "border border-[var(--catalog-primary,#0f766e)] bg-white text-[var(--catalog-primary,#0f766e)]",
                )}
                aria-label={
                  allLoadedSelected
                    ? "Clear selection"
                    : selectLoadedLabel
                }
                title={allLoadedSelected ? "Clear selection" : selectLoadedLabel}
              >
                {allLoadedSelected ? "✓" : someLoadedSelected ? "−" : "#"}
              </button>
            ) : (
              <span className="text-[9px] font-semibold text-muted-foreground/60">
                #
              </span>
            )}
            <CatalogColResizeHandle
              edge="check"
              label="#"
              onResizeStart={beginResize}
              onReset={() => resetColumn("check")}
            />
          </span>
          <span
            className={cn(
              catalogGridCol.product,
              "group/cat-col relative text-[10px] font-semibold tracking-[-0.02em] text-foreground/40",
            )}
          >
            Product
            <CatalogColResizeHandle
              edge="product"
              label="Product"
              onResizeStart={beginResize}
              onReset={() => resetColumn("product")}
            />
          </span>
          <span
            className={cn(
              catalogListMetricHeaderClass,
              catalogGridCol.stock,
              "group/cat-col relative",
            )}
          >
            Qty
            <CatalogColResizeHandle
              edge="stock"
              label="Qty"
              onResizeStart={beginResize}
              onReset={() => resetColumn("stock")}
            />
          </span>
          <span
            className={cn(
              catalogListMetricHeaderClass,
              catalogGridCol.buy,
              "group/cat-col relative",
            )}
          >
            Buy
            <CatalogColResizeHandle
              edge="buy"
              label="Buying price"
              onResizeStart={beginResize}
              onReset={() => resetColumn("buy")}
              className="max-lg:hidden"
            />
          </span>
          <span
            className={cn(
              catalogListMetricHeaderClass,
              catalogGridCol.sell,
              "group/cat-col relative",
            )}
          >
            Sell
            <CatalogColResizeHandle
              edge="sell"
              label="Selling price"
              onResizeStart={beginResize}
              onReset={() => resetColumn("sell")}
            />
          </span>
          <span
            className={cn(
              catalogListMetricHeaderClass,
              catalogGridCol.margin,
              "group/cat-col relative pr-2.5",
            )}
          >
            Margin
            <CatalogColResizeHandle
              edge="margin"
              label="Margin"
              onResizeStart={beginResize}
              onReset={() => resetColumn("margin")}
              className="max-lg:hidden"
            />
          </span>
          <span
            className={cn(
              catalogListMetricHeaderClass,
              catalogGridCol.category,
              "group/cat-col relative",
            )}
          >
            Category
            <CatalogColResizeHandle
              edge="category"
              label="Category"
              onResizeStart={beginResize}
              onReset={() => resetColumn("category")}
              className="max-xl:hidden"
            />
          </span>
        </div>
      )}

      <div
        ref={parentRef}
        className="min-h-0 flex-1 overflow-x-clip overflow-y-auto overscroll-contain scroll-smooth"
        tabIndex={-1}
        onScroll={(event) => checkLoadMore(event.currentTarget)}
      >
        {initialLoading ? (
          <CatalogListSkeleton density={density} gridClassName={sheetStyles.grid} />
        ) : rows.length === 0 ? (
          <div
            className={
              catalogEmpty
                ? "flex min-h-full flex-col items-center justify-center px-4 py-8"
                : "mx-3 my-8 flex flex-col items-stretch sm:mx-4 sm:my-10"
            }
          >
            {catalogEmpty ? (
              <CatalogEmptyShelf
                onCreateNew={onCreateNew}
                canCreateNew={canCreateNew}
                onAddFromCatalog={onAddFromCatalog}
                canAddFromCatalog={canAddFromCatalog}
              />
            ) : (
              <div className="mx-auto flex max-w-[20rem] flex-col items-center gap-2 py-10 text-center">
                <p className="text-sm font-semibold tracking-tight text-foreground">
                  {noMatchSearchTerm.trim()
                    ? `Nothing in your shop matches “${noMatchSearchTerm.trim()}”`
                    : "No products match"}
                </p>
                <p className="text-xs leading-relaxed text-foreground/50">
                  Broaden search or reset filters in the sidebar.
                </p>
                {onSearchCatalog && noMatchSearchTerm.trim() ? (
                  <button
                    type="button"
                    onClick={() => onSearchCatalog(noMatchSearchTerm.trim())}
                    className="mt-2 inline-flex min-h-9 items-center justify-center gap-1.5 rounded-none border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted/50"
                  >
                    Find “{noMatchSearchTerm.trim()}” in the shared catalog
                  </button>
                ) : null}
              </div>
            )}
          </div>
        ) : (
          <div
            className="relative w-full"
            style={{ height: virtualizer.getTotalSize() }}
          >
            {virtualizer.getVirtualItems().map((vi) => {
              const row = rows[vi.index];
              const meta = rowMetaById.get(row.id) ?? {
                kind: "standalone" as const,
                variantCount: 0,
                opensVariantGroup: false,
                continuesVariantGroup: false,
                endsVariantGroup: false,
                startsParentBlock: false,
              };
              const tone = catalogRowTone(meta.kind, meta.variantCount);
              const category =
                row.categoryId != null && row.categoryId !== ""
                  ? categoryById.get(row.categoryId)
                  : undefined;
              const categoryLabel = resolveCatalogCategoryLabel(
                row.categoryName?.trim() ||
                  (category != null
                    ? `${category.name}${!category.active ? " (inactive)" : ""}`
                    : row.categoryId
                      ? "Unknown"
                      : null),
              );
              const listThumb = itemListThumbnailUrl(row);
              const active = isRowActive(row);
              const stock = compactStockDisplay(row);
              const isGroup = meta.kind === "group";
              const isVariant = meta.kind === "variant";
              const variantIdsUnderParent =
                variantIdsByParentId.get(row.id) ??
                rows
                  .filter((r) => r.variantOfItemId?.trim() === row.id)
                  .map((r) => r.id);
              const parentRow = row.variantOfItemId
                ? rowById.get(row.variantOfItemId.trim())
                : undefined;
              const parentInList = parentRow != null;
              const variantTitle = isVariant
                ? resolveCatalogVariantListTitle(row, {
                    parentInList,
                    parentRow,
                  })
                : null;
              const nameResolution = isVariant
                ? {
                    label: variantTitle!.combined,
                    needsNameFix: variantTitle!.needsNameFix,
                  }
                : resolveCatalogItemName(row);
              const titleInitial =
                (nameResolution.needsNameFix &&
                nameResolution.label === CATALOG_FIX_NAME_LABEL
                  ? "?"
                  : (variantTitle?.family ?? nameResolution.label).charAt(0)
                ).toUpperCase() || "?";
              const effectiveVariantCount = Math.max(
                meta.variantCount,
                variantIdsUnderParent.length,
              );
              const buy = toNumber(row.buyingPrice);
              const sell = listSellPrice(row, toNumber);
              const margin = listMarginPct(sell, buy);
              const isParentSelector = isCatalogParentSelectorRow(
                row,
                effectiveVariantCount,
              );
              const pricesOnParent = isParentSelector;
              const canEditRowPrices = !pricesOnParent && !isGroup;
              const primaryName = nameResolution.label;
              const medicine = medicineByItemId?.get(row.id) ?? null;
              const medicineClass =
                medicine == null
                  ? null
                  : medicine.dispensingClass === "UNCLASSIFIED"
                    ? "No class"
                    : medicine.dispensingClass === "PRESCRIPTION_ONLY"
                      ? "Prescription only"
                      : medicine.dispensingClass === "CONTROLLED"
                        ? "Controlled"
                        : "OTC";
              const medicineDetails =
                medicine == null
                  ? null
                  : [medicine.genericName, medicine.strength, medicine.dosageForm]
                      .filter(Boolean)
                      .join(" · ");
              const medicineAria =
                medicine == null
                  ? null
                  : [medicineClass, medicineDetails].filter(Boolean).join(", ");
              const secondaryLine = resolveCatalogListSubtitle(row, {
                isVariant,
                isGroup,
                variantCount: effectiveVariantCount,
                primaryName: variantTitle?.option ?? primaryName,
                parentRow,
              });
              const isDuplicateName = duplicateRowIds.has(row.id);

              let checkboxChecked = selectedIds.has(row.id);
              let checkboxIndeterminate = false;
              if (isParentSelector && variantIdsUnderParent.length > 0) {
                const targetIds = isGroup
                  ? variantIdsUnderParent
                  : [row.id, ...variantIdsUnderParent];
                checkboxChecked =
                  targetIds.length > 0 &&
                  targetIds.every((tid) => selectedIds.has(tid));
                checkboxIndeterminate =
                  !checkboxChecked &&
                  targetIds.some((tid) => selectedIds.has(tid));
              }
              const rowBulkSelected =
                (isParentSelector &&
                  variantIdsUnderParent.length > 0 &&
                  variantIdsUnderParent.some((vid) => selectedIds.has(vid)) &&
                  !checkboxChecked) ||
                (checkboxChecked && !isParentSelector);
              const rowInteraction = {
                isDetailActive: active,
                isBulkSelected: rowBulkSelected,
                isCheckboxChecked: checkboxChecked && !active,
                zebra: vi.index % 2 === 1,
                sheetBanded: isVariant || isGroup || effectiveVariantCount > 0,
              };

              return (
                <div
                  key={row.id}
                  data-index={vi.index}
                  ref={virtualizer.measureElement}
                  className="absolute left-0 top-0 flex w-full min-w-0 max-w-full flex-col"
                  style={{ transform: `translateY(${vi.start}px)` }}
                >
                  <div
                    role="button"
                    tabIndex={0}
                    aria-label={
                      `${
                        isVariant
                          ? `Variant ${variantTitle?.combined ?? primaryName}`
                          : isGroup
                            ? `Parent group: ${primaryName}`
                            : effectiveVariantCount > 0
                              ? `Parent product: ${primaryName}, ${effectiveVariantCount} variants`
                              : `Product: ${primaryName}`
                      }${medicineAria ? `, ${medicineAria}` : ""}`
                    }
                    className={cn(
                      sheetStyles.grid,
                      catalogListGridClass,
                      "group relative min-w-0 max-w-none text-left",
                      density === "dense"
                        ? "min-h-[2.85rem] lg:min-h-[1.375rem]"
                        : "min-h-[2.85rem] lg:min-h-9",
                      catalogRowHierarchyClass(meta, tone),
                      catalogRowAccentClass(tone, active),
                      catalogRowInteractionClasses(tone, rowInteraction),
                      row.active === false && "opacity-50",
                    )}
                    onClick={() => onRowClick(row.id)}
                    onDoubleClick={(event) => {
                      event.preventDefault();
                      void onToggleRowSelect(row.id);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        onRowClick(row.id);
                      }
                    }}
                  >
                    <span
                      className={cn(
                        catalogGridCol.check,
                        catalogListCheckboxCellClass(isVariant),
                      )}
                      onClick={(event) => event.stopPropagation()}
                      onDoubleClick={(event) => event.stopPropagation()}
                      onKeyDown={(event) => event.stopPropagation()}
                    >
                      <button
                        type="button"
                        className={cn(
                          catalogSheetRowHeaderClass,
                          checkboxChecked &&
                            "border border-[var(--catalog-primary,#0f766e)] bg-white font-semibold text-[var(--catalog-primary,#0f766e)] hover:bg-white hover:text-[var(--catalog-primary,#0f766e)]",
                          checkboxIndeterminate &&
                            !checkboxChecked &&
                            "border border-[var(--catalog-primary,#0f766e)] bg-white font-semibold text-[var(--catalog-primary,#0f766e)]",
                        )}
                        onClick={() => void onToggleRowSelect(row.id)}
                        aria-pressed={checkboxChecked}
                        aria-label={
                          isParentSelector && variantIdsUnderParent.length > 0
                            ? isGroup
                              ? `Select all variants under ${primaryName}`
                              : `Select ${primaryName} and all variants`
                            : `Select ${primaryName}`
                        }
                      >
                        {checkboxChecked
                          ? "✓"
                          : checkboxIndeterminate
                            ? "−"
                            : vi.index + 1}
                      </button>
                    </span>

                    <div
                      className={cn(
                        catalogListProductCellClass,
                        catalogGridCol.product,
                        "gap-1",
                        isVariant && catalogVariantRowIndentClass(density),
                      )}
                    >
                      {density !== "dense" && !isVariant && listThumb ? (
                        <span className="hidden sm:inline-flex">
                          <CatalogListThumb
                            src={listThumb}
                            titleInitial={titleInitial}
                            kind={meta.kind}
                            tone={tone}
                            isActive={active}
                            isInactive={row.active === false}
                          />
                        </span>
                      ) : null}

                      <div className="min-w-0 flex-1">
                        <div className="flex min-w-0 items-center gap-1">
                          {nameResolution.needsNameFix ? (
                            <>
                              {nameResolution.label !==
                              CATALOG_FIX_NAME_LABEL ? (
                                <span className="min-w-0 truncate text-[11px] font-medium tracking-tight text-foreground max-lg:text-[13px] max-lg:font-semibold">
                                  {nameResolution.label}
                                </span>
                              ) : null}
                              <FixNamePill />
                            </>
                          ) : isVariant && variantTitle?.family ? (
                            <span
                              className="min-w-0 truncate text-[11px] tracking-tight max-lg:text-[13px]"
                              title={variantTitle.combined}
                            >
                              <span className="font-normal text-foreground/45">
                                {variantTitle.family}
                              </span>
                              <span
                                className="mx-0.5 text-foreground/25"
                                aria-hidden
                              >
                                /
                              </span>
                              <span className="font-medium text-foreground">
                                {variantTitle.option}
                              </span>
                            </span>
                          ) : (
                            <span
                              className={cn(
                                "min-w-0 truncate tracking-tight max-lg:text-[13px] max-lg:font-semibold lg:text-[11px]",
                                isParentSelector
                                  ? "font-semibold text-foreground"
                                  : "font-medium text-foreground max-lg:font-semibold",
                              )}
                              title={
                                isVariant
                                  ? (variantTitle?.option ?? primaryName)
                                  : primaryName
                              }
                            >
                              {isVariant
                                ? (variantTitle?.option ?? primaryName)
                                : primaryName}
                              {isParentSelector && effectiveVariantCount > 0 ? (
                                <span className="ml-1 font-normal text-foreground/40">
                                  · {effectiveVariantCount}
                                </span>
                              ) : null}
                            </span>
                          )}
                          {row.packageVariant &&
                          isPackUnits(toNumber(row.packageUnitsPerSale)) ? (
                            <span
                              className="hidden shrink-0 rounded-none border border-border bg-white px-0.5 text-[8px] font-medium tracking-[-0.02em] text-foreground/55 sm:inline-flex"
                              title={packEqualsLabel(
                                toNumber(row.packageUnitsPerSale),
                                row.parentName,
                                row.packagingUnitName || row.variantName,
                              )}
                            >
                              {packChipLabel(
                                toNumber(row.packageUnitsPerSale),
                                row.packagingUnitName || row.variantName,
                              )}
                            </span>
                          ) : null}
                          {row.aisleCode?.trim() ? (
                            <span
                              className="hidden shrink-0 rounded-none border border-border bg-white px-0.5 font-mono text-[8px] font-medium tracking-[-0.02em] text-foreground/55 sm:inline-flex"
                              title={row.aisleName?.trim() || row.aisleCode}
                            >
                              {row.aisleCode.trim()}
                            </span>
                          ) : null}
                          {isDuplicateName ? (
                            <span className="hidden shrink-0 rounded-none border border-red-500/30 bg-red-500/10 px-0.5 text-[8px] font-medium text-red-800 dark:text-red-300 sm:inline-flex">
                              Dup
                            </span>
                          ) : null}
                          {row.active === false ? (
                            <span className="shrink-0 text-[8px] font-medium tracking-[-0.02em] text-foreground/40">
                              Off
                            </span>
                          ) : null}
                        </div>

                        {density !== "dense" && medicine ? (
                          <div className="mt-0.5 flex min-w-0 items-center gap-1 text-[10px] leading-4">
                            <span
                              className={cn(
                                "shrink-0 font-semibold",
                                medicine.dispensingClass === "UNCLASSIFIED"
                                  ? "text-amber-700 dark:text-amber-300"
                                  : "text-[var(--catalog-primary,#1d4b3b)]",
                              )}
                            >
                              {medicineClass}
                            </span>
                            {medicineDetails ? (
                              <span
                                className="truncate text-foreground/65"
                                title={medicineDetails}
                              >
                                · {medicineDetails}
                              </span>
                            ) : null}
                          </div>
                        ) : null}

                        {density !== "dense" &&
                        isParentSelector &&
                        effectiveVariantCount > 0 ? (
                          <div className="mt-0.5 truncate text-[10px] font-medium tracking-tight text-foreground/40">
                            {effectiveVariantCount.toLocaleString()}{" "}
                            {effectiveVariantCount === 1
                              ? "variant"
                              : "variants"}
                          </div>
                        ) : density !== "dense" &&
                          !isParentSelector &&
                          secondaryLine ? (
                          <div className="mt-0.5 hidden min-w-0 truncate font-mono text-[10px] tracking-tight text-foreground/35 sm:block">
                            {secondaryLine}
                          </div>
                        ) : null}
                      </div>
                    </div>

                    <span
                      className={cn(
                        catalogListMetricCellClass,
                        catalogGridCol.stock,
                      )}
                    >
                      {isParentSelector ? (
                        <span
                          className="text-[10px] tabular-nums text-foreground/20"
                          title="Stock on variants"
                        >
                          –
                        </span>
                      ) : stock.label !== "—" ? (
                        <span
                          className="flex flex-col items-end leading-none"
                          title={stock.title}
                        >
                          <span
                            className={cn(
                              "text-[11px] font-medium tabular-nums tracking-tight",
                              stock.className.includes("red")
                                ? "text-red-600 dark:text-red-400"
                                : stock.className.includes("amber")
                                  ? "text-amber-700 dark:text-amber-300"
                                  : "text-foreground",
                            )}
                          >
                            {stock.label}
                          </span>
                          {stock.note ? (
                            <span className="mt-0.5 text-[9px] font-normal tabular-nums text-foreground/45">
                              {stock.note}
                            </span>
                          ) : null}
                        </span>
                      ) : (
                        <span className="text-[10px] tabular-nums text-foreground/20">
                          –
                        </span>
                      )}
                    </span>

                    <span
                      className={cn(
                        catalogListMetricCellClass,
                        catalogGridCol.buy,
                        "px-0.5",
                      )}
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => e.stopPropagation()}
                    >
                      {pricesOnParent ? (
                        <span
                          className="text-[10px] tabular-nums text-foreground/20"
                          title="Prices on variants"
                        >
                          –
                        </span>
                      ) : (
                        <CatalogPriceInput
                          value={buy}
                          editable={
                            canEditRowPrices &&
                            canEditBuyingPrice &&
                            Boolean(onCommitBuyingPrice)
                          }
                          ariaLabel={`Buying price for ${primaryName}`}
                          emptyTitle="No buying price"
                          warnEmpty
                          onCommit={(n) => {
                            if (n == null || !onCommitBuyingPrice) return;
                            return onCommitBuyingPrice(row.id, n);
                          }}
                        />
                      )}
                    </span>

                    <span
                      className={cn(
                        catalogListMetricCellClass,
                        catalogGridCol.sell,
                        "px-0.5",
                      )}
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => e.stopPropagation()}
                    >
                      {pricesOnParent ? (
                        <span
                          className="text-[10px] tabular-nums text-foreground/20"
                          title="Prices on variants"
                        >
                          –
                        </span>
                      ) : (
                        <CatalogPriceInput
                          value={sell}
                          editable={
                            canEditRowPrices &&
                            canEditSellingPrice &&
                            Boolean(onCommitSellingPrice)
                          }
                          ariaLabel={`Selling price for ${primaryName}`}
                          emptyTitle="No selling price"
                          warnEmpty
                          onCommit={(n) => {
                            if (n == null || !onCommitSellingPrice) return;
                            return onCommitSellingPrice(row.id, n);
                          }}
                        />
                      )}
                    </span>

                    <span
                      className={cn(
                        catalogListMetricCellClass,
                        catalogGridCol.margin,
                        "px-0.5 pr-1.5",
                      )}
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => e.stopPropagation()}
                    >
                      {pricesOnParent ? (
                        <span className="text-[10px] tabular-nums text-foreground/20">
                          –
                        </span>
                      ) : (
                        <CatalogPriceInput
                          value={margin}
                          suffix="%"
                          editable={
                            canEditRowPrices &&
                            canEditSellingPrice &&
                            Boolean(onCommitMarginPct) &&
                            buy != null &&
                            buy > 0
                          }
                          ariaLabel={`Margin for ${primaryName}`}
                          emptyTitle={
                            buy == null || buy <= 0
                              ? "Set buying price to edit margin"
                              : "No margin yet"
                          }
                          onCommit={(n) => {
                            if (
                              n == null ||
                              !onCommitMarginPct ||
                              buy == null ||
                              buy <= 0
                            ) {
                              return;
                            }
                            return onCommitMarginPct(row.id, n, buy);
                          }}
                        />
                      )}
                    </span>

                    <span
                      className={cn(
                        catalogListMetricCellClass,
                        catalogGridCol.category,
                      )}
                    >
                      {!isParentSelector && categoryLabel ? (
                        <span
                          className={catalogListCategoryTagClass()}
                          title={categoryLabel}
                        >
                          {categoryLabel}
                        </span>
                      ) : null}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        {loadingMore ? (
          <div className="border-t border-border/40 bg-background/95 backdrop-blur-md">
            <CatalogListSkeleton
              density={density}
              count={4}
              gridClassName={sheetStyles.grid}
            />
          </div>
        ) : null}
      </div>
        </div>
      </div>
    </div>
  );
});
