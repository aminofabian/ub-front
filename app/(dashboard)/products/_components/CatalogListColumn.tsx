"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  GitBranchPlus,
  Layers,
  Loader2,
  MapPin,
  Power,
  RefreshCw,
  Trash2,
  Warehouse,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import type { CatalogListApi } from "../_hooks/useCatalogList";
import type { ItemSummaryRecord } from "@/lib/api";
import type { MedicineAmongRecord } from "@/lib/pharmacy-api";
import {
  catalogListToolbarClass,
  catalogListToolbarMetaClass,
  type CatalogListDisplayType,
} from "./catalog-list-styles";
import { CatalogLetterJumpRail } from "./CatalogLetterJumpRail";
import { PriceCleanupBar } from "./PriceCleanupBar";
import type { CatalogLetterKey } from "./catalog-letter-index";
import {
  VirtualizedCatalogBody,
  type VirtualizedCatalogBodyHandle,
} from "./VirtualizedCatalogBody";

type Props = {
  catalog: CatalogListApi;
  selectedId: string | null;
  onRowClick: (id: string) => void;
  isRowActive: (row: ItemSummaryRecord) => boolean;
  canCatalogWrite: boolean;
  canInventoryWrite: boolean;
  bulkDeleteBusy: boolean;
  bulkChangeDepartmentBusy?: boolean;
  bulkChangeAisleBusy?: boolean;
  bulkActivateBusy?: boolean;
  bulkRegroupBusy?: boolean;
  bulkSyncStockCostBusy?: boolean;
  onBulkDelete: () => void | Promise<void>;
  onBulkChangeDepartment?: () => void;
  onBulkChangeAisle?: () => void;
  onBulkActivate?: () => void;
  onActivateAllMatching?: () => void;
  onBulkAdjustStock?: () => void;
  onBulkRegroup?: () => void;
  onBulkEditPrices?: () => void;
  onBulkSyncStockCosts?: () => void;
  /** Label for the regroup bulk action (e.g. "Change family" when variants are selected). */
  bulkRegroupLabel?: string;
  onAddFromCatalog?: () => void;
  canAddFromCatalog?: boolean;
  /** Jump to the shared catalog pre-filtered to the current search. */
  onSearchCatalog?: (q: string) => void;
  onCreateNew?: () => void;
  canCreateNew?: boolean;
  canEditBuyingPrice?: boolean;
  canEditSellingPrice?: boolean;
  medicineByItemId?: ReadonlyMap<string, MedicineAmongRecord>;
};

const ROW_TYPE_LEGEND: {
  id: CatalogListDisplayType;
  label: string;
}[] = [
  { id: "parent", label: "Families" },
  { id: "variant", label: "Packs" },
  { id: "standalone", label: "Items" },
];

export function CatalogListColumn({
  catalog,
  selectedId,
  onRowClick,
  isRowActive,
  canCatalogWrite,
  canInventoryWrite,
  bulkDeleteBusy,
  bulkChangeDepartmentBusy = false,
  bulkChangeAisleBusy = false,
  bulkActivateBusy = false,
  bulkRegroupBusy = false,
  bulkSyncStockCostBusy = false,
  onBulkDelete,
  onBulkChangeDepartment,
  onBulkChangeAisle,
  onBulkActivate,
  onActivateAllMatching,
  onBulkAdjustStock,
  onBulkRegroup,
  onBulkEditPrices,
  onBulkSyncStockCosts,
  bulkRegroupLabel = "Group as family",
  onAddFromCatalog,
  canAddFromCatalog = false,
  onSearchCatalog,
  onCreateNew,
  canCreateNew = false,
  canEditBuyingPrice = false,
  canEditSellingPrice = false,
  medicineByItemId,
}: Props) {
  const searchParams = useSearchParams();
  const deepLinkedProductId = searchParams.get("product")?.trim() || null;
  const scrolledDeepLinkRef = useRef<string | null>(null);
  const selectionCount = catalog.selectedCount;
  const hasSelection = selectionCount > 0;
  const loadedCount = catalog.displayRows.length;
  const pageFullySelected =
    loadedCount > 0 &&
    catalog.displayRows.every((row) => catalog.rowSelection.has(row.id));
  const pageVsAll =
    catalog.listTotalElements > loadedCount &&
    (catalog.matchAll || pageFullySelected);
  const selectionBusy =
    bulkDeleteBusy ||
    bulkChangeDepartmentBusy ||
    bulkChangeAisleBusy ||
    bulkActivateBusy ||
    bulkRegroupBusy ||
    bulkSyncStockCostBusy;
  const listBodyRef = useRef<VirtualizedCatalogBodyHandle>(null);
  const pendingScrollIndexRef = useRef<number | null>(null);
  const [activeLetter, setActiveLetter] = useState<CatalogLetterKey | null>(
    null,
  );

  const filtersActive = useMemo(() => {
    return (
      !!catalog.debouncedSearch.trim() ||
      !!catalog.filterCategoryId.trim() ||
      catalog.catalogScope !== "ALL" ||
      !!catalog.barcodeExact.trim() ||
      catalog.attentionFiltersActive
    );
  }, [
    catalog.debouncedSearch,
    catalog.filterCategoryId,
    catalog.catalogScope,
    catalog.barcodeExact,
    catalog.attentionFiltersActive,
  ]);

  const loadedHint =
    catalog.listRows.length < catalog.listTotalElements
      ? `${catalog.listRows.length} loaded`
      : null;
  const visibleRowTypeLegend = ROW_TYPE_LEGEND.filter(
    ({ id }) => catalog.rowTypeCounts[id] > 0,
  );
  const showRowTypeLegend = visibleRowTypeLegend.some(
    ({ id }) => id !== "standalone",
  );

  const catalogEmpty =
    catalog.listTotalElements === 0 &&
    !catalog.listLoadingInitial &&
    !filtersActive;

  const scrollToPending = useCallback(() => {
    const index = pendingScrollIndexRef.current;
    if (index == null) return;
    if (index >= catalog.displayRows.length) return;
    listBodyRef.current?.scrollToIndex(index);
    pendingScrollIndexRef.current = null;
  }, [catalog.displayRows.length]);

  useEffect(() => {
    scrollToPending();
  }, [scrollToPending, catalog.displayRows.length]);

  // From hub “Open product”: scroll the deep-linked row into view once listed.
  useEffect(() => {
    if (!deepLinkedProductId || selectedId !== deepLinkedProductId) return;
    if (scrolledDeepLinkRef.current === deepLinkedProductId) return;
    const index = catalog.displayRows.findIndex(
      (row) => row.id === deepLinkedProductId,
    );
    if (index < 0) return;
    scrolledDeepLinkRef.current = deepLinkedProductId;
    pendingScrollIndexRef.current = index;
    scrollToPending();
  }, [
    deepLinkedProductId,
    selectedId,
    catalog.displayRows,
    scrollToPending,
  ]);

  const jumpToLetter = catalog.jumpToLetter;

  const handleLetterJump = useCallback(
    async (letter: CatalogLetterKey) => {
      setActiveLetter(letter);
      const index = await jumpToLetter(letter);
      if (index < 0) {
        setActiveLetter(null);
        return;
      }
      pendingScrollIndexRef.current = index;
      scrollToPending();
    },
    [jumpToLetter, scrollToPending],
  );

  const onToggleSelectAllLoaded = useCallback(() => {
    const loadedIds = catalog.displayRows.map((row) => row.id);
    if (loadedIds.length === 0) return;
    const allSelected =
      catalog.matchAll ||
      loadedIds.every((id) => catalog.rowSelection.has(id));
    if (allSelected) {
      catalog.clearRowSelection();
      return;
    }
    catalog.selectLoadedPage();
  }, [catalog]);

  return (
    <div className="flex min-h-0 min-w-0 max-w-full flex-1 flex-col gap-0 overflow-x-hidden lg:overflow-hidden">
      <PriceCleanupBar
        status={catalog.priceStatus}
        counts={catalog.priceCounts}
        listTotal={catalog.listTotalElements}
        listLoading={catalog.listLoadingInitial}
        matchAll={catalog.matchAll}
        onStatus={catalog.setPriceStatus}
        onSelectAll={catalog.selectAllMatching}
      />
      {catalog.filterInactiveOnly &&
      canCatalogWrite &&
      onActivateAllMatching &&
      !catalog.listLoadingInitial &&
      catalog.listTotalElements > 0 ? (
        <div className={catalogListToolbarClass}>
          <span className="text-xs font-medium text-destructive">
            {catalog.listTotalElements.toLocaleString()} hidden from the till
          </span>
          <Button
            type="button"
            size="sm"
            className="h-7 gap-1 rounded-lg bg-[var(--catalog-primary,#0f766e)] px-2 text-xs text-white hover:bg-[color-mix(in_srgb,var(--catalog-primary,#0f766e)_86%,black)]"
            disabled={selectionBusy}
            onClick={onActivateAllMatching}
          >
            {bulkActivateBusy ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
            ) : (
              <Power className="size-3.5" aria-hidden />
            )}
            Activate all
          </Button>
        </div>
      ) : null}
      {hasSelection ? (
        <div
          className={cn(
            catalogListToolbarClass,
            "border-[color-mix(in_srgb,var(--catalog-primary,#0f766e)_28%,transparent)] bg-[color-mix(in_srgb,var(--catalog-primary,#0f766e)_8%,white)]",
          )}
        >
          <span className="text-xs font-semibold tabular-nums text-[var(--catalog-ink,#15231f)]">
            {selectionCount.toLocaleString()}{" "}
            {selectionCount === 1 ? "item" : "items"} selected
          </span>
          <div className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-1">
            {pageVsAll ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 px-2 text-xs"
                onClick={
                  catalog.matchAll
                    ? catalog.selectLoadedPage
                    : catalog.selectAllMatching
                }
              >
                {catalog.matchAll
                  ? "This page only"
                  : `Select all ${catalog.listTotalElements.toLocaleString()}`}
              </Button>
            ) : null}
            {canCatalogWrite && onBulkActivate ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 gap-1 rounded-lg border px-2 text-xs"
                disabled={selectionBusy}
                onClick={onBulkActivate}
              >
                {bulkActivateBusy ? (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden />
                ) : (
                  <Power className="size-3.5" aria-hidden />
                )}
                Activate
              </Button>
            ) : null}
            {canCatalogWrite && onBulkEditPrices ? (
              <Button
                type="button"
                size="sm"
                className="h-7 rounded-lg bg-[var(--catalog-primary,#0f766e)] px-2 text-xs text-white hover:bg-[color-mix(in_srgb,var(--catalog-primary,#0f766e)_86%,black)]"
                disabled={selectionBusy}
                onClick={onBulkEditPrices}
              >
                Edit prices
              </Button>
            ) : null}
            {onBulkSyncStockCosts ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 gap-1 border px-2 text-xs"
                disabled={selectionBusy}
                onClick={onBulkSyncStockCosts}
              >
                {bulkSyncStockCostBusy ? (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden />
                ) : (
                  <RefreshCw className="size-3.5" aria-hidden />
                )}
                <span className="sm:hidden">Sync costs</span>
                <span className="hidden sm:inline">Sync stock costs</span>
              </Button>
            ) : null}
            {!catalog.matchAll && canCatalogWrite && onBulkRegroup ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 gap-1 border px-2 text-xs"
                disabled={selectionBusy}
                onClick={onBulkRegroup}
              >
                {bulkRegroupBusy ? (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden />
                ) : (
                  <GitBranchPlus className="size-3.5" aria-hidden />
                )}
                <span className="sm:hidden">Family</span>
                <span className="hidden sm:inline">{bulkRegroupLabel}</span>
              </Button>
            ) : null}
            {!catalog.matchAll && canInventoryWrite && onBulkAdjustStock ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 gap-1 border px-2 text-xs"
                disabled={selectionBusy}
                onClick={onBulkAdjustStock}
              >
                <Warehouse className="size-3.5" aria-hidden />
                <span className="sm:hidden">Stock</span>
                <span className="hidden sm:inline">Adjust stock</span>
              </Button>
            ) : null}
            {!catalog.matchAll && canCatalogWrite && onBulkChangeDepartment ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 gap-1 border px-2 text-xs"
                disabled={selectionBusy}
                onClick={onBulkChangeDepartment}
              >
                {bulkChangeDepartmentBusy ? (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden />
                ) : (
                  <Layers className="size-3.5" aria-hidden />
                )}
                <span className="sm:hidden">Department</span>
                <span className="hidden sm:inline">Change department</span>
              </Button>
            ) : null}
            {!catalog.matchAll && canCatalogWrite && onBulkChangeAisle ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 gap-1 border px-2 text-xs"
                disabled={selectionBusy}
                onClick={onBulkChangeAisle}
              >
                {bulkChangeAisleBusy ? (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden />
                ) : (
                  <MapPin className="size-3.5" aria-hidden />
                )}
                <span className="sm:hidden">Zone</span>
                <span className="hidden sm:inline">Shelf zone</span>
              </Button>
            ) : null}
            {!catalog.matchAll && canCatalogWrite ? (
              <Button
                type="button"
                size="sm"
                variant="destructive"
                className="h-7 gap-1 border px-2 text-xs"
                disabled={selectionBusy}
                onClick={() => void onBulkDelete()}
              >
                {bulkDeleteBusy ? (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden />
                ) : (
                  <Trash2 className="size-3.5" aria-hidden />
                )}
                Delete
              </Button>
            ) : null}
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 gap-1 rounded-lg px-2 text-xs"
              disabled={selectionBusy}
              onClick={() => catalog.clearRowSelection()}
            >
              <X className="size-3.5" aria-hidden />
              Clear
            </Button>
          </div>
        </div>
      ) : catalogEmpty ? null : (
        <div className={cn(catalogListToolbarClass, "hidden lg:flex")}>
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
            <p className={catalogListToolbarMetaClass}>
              <span className="tabular-nums font-medium text-foreground">
                {catalog.listHeadline.count.toLocaleString()}
              </span>{" "}
              {catalog.listHeadline.noun === "products" &&
              catalog.listHeadline.count === 1
                ? "product"
                : catalog.listHeadline.noun}
              {loadedHint ? (
                <span className="text-muted-foreground"> · {loadedHint}</span>
              ) : null}
              {filtersActive ? (
                <span className="text-muted-foreground"> · filtered</span>
              ) : null}
            </p>
            {showRowTypeLegend ? (
              <p
                className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 border-l border-border/40 pl-2 text-[10px] text-muted-foreground"
                aria-label="Row type counts"
              >
              {visibleRowTypeLegend.map(({ id, label }, index) => {
                const count = catalog.rowTypeCounts[id];
                return (
                  <span key={id} className="inline-flex items-center gap-0.5">
                    {index > 0 ? (
                      <span className="text-border" aria-hidden>
                        ·
                      </span>
                    ) : null}
                    <span className="tabular-nums font-semibold text-foreground">
                      {count.toLocaleString()}
                    </span>
                    <span className="hidden sm:inline">{label}</span>
                  </span>
                );
              })}
              </p>
            ) : null}
          </div>
        </div>
      )}

      <div className="relative min-h-0 flex-1 overflow-hidden lg:pr-5">
        <VirtualizedCatalogBody
          ref={listBodyRef}
          rows={catalog.displayRows}
          categoryById={catalog.categoryById}
          variantIdsByParentId={catalog.variantIdsByParent}
          selectedId={selectedId}
          selectedIds={catalog.rowSelection}
          density="comfortable"
          medicineByItemId={medicineByItemId}
          onRowClick={onRowClick}
          onToggleRowSelect={catalog.onToggleRowSelect}
          onToggleSelectAllLoaded={onToggleSelectAllLoaded}
          selectLoadedLabel={
            catalog.matchAll
              ? "Clear selection"
              : catalog.listTotalElements > catalog.displayRows.length
                ? "Select this page"
                : "Select all loaded products"
          }
          isRowActive={isRowActive}
          loadingMore={catalog.listLoadingMore || catalog.letterJumpBusy}
          hasMore={!catalog.listLast}
          onLoadMore={catalog.loadMoreCatalog}
          initialLoading={catalog.listLoadingInitial}
          catalogEmpty={catalogEmpty}
          onAddFromCatalog={onAddFromCatalog}
          canAddFromCatalog={canAddFromCatalog}
          onSearchCatalog={onSearchCatalog}
          noMatchSearchTerm={catalog.debouncedSearch}
          onCreateNew={onCreateNew}
          canCreateNew={canCreateNew}
          canEditBuyingPrice={canEditBuyingPrice}
          canEditSellingPrice={canEditSellingPrice}
          onCommitBuyingPrice={catalog.commitListBuyingPrice}
          onCommitSellingPrice={catalog.commitListSellingPrice}
          onCommitMarginPct={catalog.commitListMarginPct}
        />
        {catalog.displayRows.length > 0 ? (
          <CatalogLetterJumpRail
            rows={catalog.displayRows}
            listComplete={catalog.listLast && !catalog.listLoadingInitial}
            busy={catalog.letterJumpBusy}
            activeLetter={activeLetter}
            onJump={(letter) => void handleLetterJump(letter)}
            className="hidden lg:flex"
          />
        ) : null}
      </div>
    </div>
  );
}
