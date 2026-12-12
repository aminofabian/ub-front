"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ApiRequestError,
  fetchAisles,
  fetchCatalogListStats,
  fetchCategories,
  fetchItemsPage,
  fetchItemTypes,
  fetchPriceStatusCounts,
  patchItem,
  type AisleRecord,
  type BulkPriceRequest,
  type CatalogListScope,
  type CatalogRowType,
  type CategoryRecord,
  type ItemSummaryRecord,
  type ItemTypeRecord,
  type PriceStatusCounts,
  type PriceStatusFilter,
} from "@/lib/api";
import {
  buildVariantIdsByParentId,
  CATALOG_LIST_DISPLAY_TYPES,
  isCatalogParentSelectorRow,
  resolveVariantIdsForParent,
  sortCatalogRowsParentFirst,
  type CatalogListDisplayType,
} from "../_components/catalog-list-styles";
import {
  findCatalogLetterIndex,
  type CatalogLetterKey,
} from "../_components/catalog-letter-index";

function sharedPoolRow(
  row: ItemSummaryRecord,
  parentId: string,
  baseUnits: number,
): ItemSummaryRecord {
  if (row.id === parentId && !row.variantOfItemId) {
    return { ...row, stockQty: baseUnits };
  }
  if (row.variantOfItemId?.trim() !== parentId) return row;
  const units = Number(row.packageUnitsPerSale);
  const shares = row.packageVariant || (Number.isFinite(units) && units > 0);
  if (!shares) return row;
  const perSale = Number.isFinite(units) && units > 0 ? units : 1;
  return {
    ...row,
    baseStockQty: baseUnits,
    stockQty: Math.floor(baseUnits / perSale),
  };
}

/** The shared shelf a freshly loaded row reports, if it reports one. */
function sharedPoolFromDetail(
  row: ItemSummaryRecord,
): { parentId: string; baseUnits: number } | null {
  const parentId = row.variantOfItemId?.trim();
  if (!parentId) {
    if (row.stockQty == null) return null;
    const own = Number(row.stockQty);
    return Number.isFinite(own) ? { parentId: row.id, baseUnits: own } : null;
  }
  if (row.baseStockQty == null) return null;
  const base = Number(row.baseStockQty);
  return Number.isFinite(base) ? { parentId, baseUnits: base } : null;
}

const DISPLAY_TYPE_TO_API: Record<CatalogListDisplayType, CatalogRowType> = {
  parent: "PARENT",
  variant: "VARIANT",
  standalone: "STANDALONE",
};

const MATCHING_IDS_PAGE_SIZE = 200;
const MATCHING_IDS_MAX_PAGES = 250;

function catalogRowTypesForApi(
  filter: ReadonlySet<CatalogListDisplayType>,
): CatalogRowType[] | null | undefined {
  if (filter.size === 0) return null;
  if (filter.size === CATALOG_LIST_DISPLAY_TYPES.length) return undefined;
  return CATALOG_LIST_DISPLAY_TYPES.filter((t) => filter.has(t)).map(
    (t) => DISPLAY_TYPE_TO_API[t],
  );
}

export function useCatalogList(
  catalogBranchId?: string | null,
  catalogItemTypeId?: string | null,
  catalogAisleId?: string | null,
) {
  const branchIdForStock = catalogBranchId?.trim() || undefined;
  const itemTypeIdForList = catalogItemTypeId?.trim() || undefined;
  const aisleIdForList = catalogAisleId?.trim() || "";
  const [itemTypes, setItemTypes] = useState<ItemTypeRecord[]>([]);
  const [categories, setCategories] = useState<CategoryRecord[]>([]);
  const [listRows, setListRows] = useState<ItemSummaryRecord[]>([]);
  const [listTotalElements, setListTotalElements] = useState(0);
  const [listLast, setListLast] = useState(true);
  const [listLoadingInitial, setListLoadingInitial] = useState(true);
  const [listLoadingMore, setListLoadingMore] = useState(false);
  const nextPageRef = useRef(0);

  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [filterCategoryId, setFilterCategoryId] = useState("");
  const [filterSupplierId, setFilterSupplierId] = useState("");
  const [includeCategoryDescendants, setIncludeCategoryDescendants] =
    useState(true);
  const [catalogScope, setCatalogScope] = useState<CatalogListScope>("ALL");
  const [barcodeExact, setBarcodeExact] = useState("");
  const [filterNoBarcode, setFilterNoBarcode] = useState(false);
  const [filterInactiveOnly, setFilterInactiveOnly] = useState(false);
  const [filterNoPrice, setFilterNoPrice] = useState(false);
  const [filterZeroStock, setFilterZeroStock] = useState(false);
  const [filterLowStock, setFilterLowStock] = useState(false);
  const [filterPriceLoss, setFilterPriceLoss] = useState(false);
  const [priceStatus, setPriceStatus] = useState<PriceStatusFilter>("ALL");
  const [priceCounts, setPriceCounts] = useState<PriceStatusCounts>({
    missingBuying: 0,
    missingSelling: 0,
    bothMissing: 0,
    bothSet: 0,
  });
  const [aisles, setAisles] = useState<AisleRecord[]>([]);

  const [rowSelection, setRowSelection] = useState<Set<string>>(
    () => new Set(),
  );
  const [matchAll, setMatchAll] = useState(false);
  const [excludedIds, setExcludedIds] = useState<Set<string>>(() => new Set());
  const matchAllRef = useRef(false);
  const excludedRef = useRef(excludedIds);
  matchAllRef.current = matchAll;
  excludedRef.current = excludedIds;
  const [variantIdsByParentId, setVariantIdsByParentId] = useState<
    Record<string, string[]>
  >({});
  const [message, setMessage] = useState("");
  const [rowTypeFilter, setRowTypeFilter] = useState<
    Set<CatalogListDisplayType>
  >(() => new Set(CATALOG_LIST_DISPLAY_TYPES));
  const [catalogStats, setCatalogStats] = useState({
    parents: 0,
    variants: 0,
    standalones: 0,
    missingBarcode: 0,
    inactive: 0,
    missingPrice: 0,
    zeroStock: 0,
    lowStock: 0,
    products: 0,
    priceLoss: 0,
  });
  const [letterJumpBusy, setLetterJumpBusy] = useState(false);

  const listRowsRef = useRef(listRows);
  listRowsRef.current = listRows;
  const listLastRef = useRef(listLast);
  listLastRef.current = listLast;
  const letterJumpInFlightRef = useRef(false);

  const variantIdsByParent = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const [parentId, ids] of Object.entries(variantIdsByParentId)) {
      if (ids.length > 0) map.set(parentId, ids);
    }
    return map;
  }, [variantIdsByParentId]);

  /** Parents first, then their variants — API default sort is flat by name. */
  const catalogRows = useMemo(
    () => sortCatalogRowsParentFirst(listRows),
    [listRows],
  );
  const catalogRowsRef = useRef(catalogRows);
  catalogRowsRef.current = catalogRows;

  const rowTypeFilterActive =
    rowTypeFilter.size > 0 &&
    rowTypeFilter.size < CATALOG_LIST_DISPLAY_TYPES.length;

  const attentionFiltersActive =
    filterNoBarcode ||
    filterInactiveOnly ||
    filterNoPrice ||
    filterZeroStock ||
    filterLowStock ||
    filterPriceLoss ||
    priceStatus !== "ALL";

  const stockFiltersNeedBranch =
    (filterZeroStock || filterLowStock) && !branchIdForStock;

  /**
   * The number beside the list. The server's product count (packs plus standalone items; a
   * family row only groups its packs) is what a shop means by "products". A needs-a-look,
   * price or row-type filter narrows the list in ways that count doesn't follow, so there
   * the figure is the rows that matched.
   */
  const listHeadline = useMemo(
    () =>
      attentionFiltersActive || rowTypeFilterActive
        ? { count: listTotalElements, noun: "matching" as const }
        : { count: catalogStats.products, noun: "products" as const },
    [
      attentionFiltersActive,
      rowTypeFilterActive,
      listTotalElements,
      catalogStats.products,
    ],
  );

  const listStatsOpts = useMemo(
    () => ({
      categoryId: filterCategoryId.trim() || undefined,
      linkedSupplierId: filterSupplierId.trim() || undefined,
      includeCategoryDescendants,
      catalogScope,
      barcode: barcodeExact.trim() || undefined,
      branchId: branchIdForStock,
      // Typed search should find the product even if it was created under a
      // different department / aisle than the header scope.
      itemTypeId: debouncedSearch.trim() ? undefined : itemTypeIdForList,
      aisleUnset: debouncedSearch.trim()
        ? undefined
        : aisleIdForList === "__unset__"
          ? true
          : undefined,
      aisleId: debouncedSearch.trim()
        ? undefined
        : aisleIdForList && aisleIdForList !== "__unset__"
          ? aisleIdForList
          : undefined,
    }),
    [
      filterCategoryId,
      filterSupplierId,
      includeCategoryDescendants,
      catalogScope,
      barcodeExact,
      branchIdForStock,
      itemTypeIdForList,
      debouncedSearch,
      aisleIdForList,
    ],
  );

  const listFetchOpts = useMemo(
    () => ({
      ...listStatsOpts,
      noBarcode: filterNoBarcode,
      inactiveOnly: filterInactiveOnly,
      noPrice: filterNoPrice,
      zeroStock: filterZeroStock && !!branchIdForStock,
      lowStock: filterLowStock && !!branchIdForStock,
      priceLoss: filterPriceLoss,
      priceStatus: priceStatus === "ALL" ? undefined : priceStatus,
    }),
    [
      listStatsOpts,
      filterNoBarcode,
      filterInactiveOnly,
      filterNoPrice,
      filterZeroStock,
      filterLowStock,
      filterPriceLoss,
      branchIdForStock,
      priceStatus,
    ],
  );

  const toggleRowTypeFilter = useCallback((type: CatalogListDisplayType) => {
    setRowTypeFilter((prev) => {
      const next = new Set(prev);
      if (next.has(type)) next.delete(type);
      else next.add(type);
      return next;
    });
  }, []);

  const sortedCategories = useMemo(
    () =>
      [...categories].sort(
        (a, b) => a.position - b.position || a.name.localeCompare(b.name),
      ),
    [categories],
  );

  const categoryById = useMemo(() => {
    const map = new Map<string, CategoryRecord>();
    for (const c of categories) map.set(c.id, c);
    return map;
  }, [categories]);

  const loadCategoriesAndTypes = useCallback(async () => {
    const [types, cats, zoneList] = await Promise.all([
      fetchItemTypes(),
      fetchCategories(),
      fetchAisles(),
    ]);
    setItemTypes(types);
    setCategories(cats);
    setAisles(zoneList);
  }, []);

  const upsertAisle = useCallback((aisle: AisleRecord) => {
    setAisles((prev) => {
      const i = prev.findIndex((a) => a.id === aisle.id);
      if (i < 0) return [...prev, aisle];
      const next = [...prev];
      next[i] = aisle;
      return next;
    });
  }, []);

  const upsertCategory = useCallback((category: CategoryRecord) => {
    setCategories((prev) => {
      const i = prev.findIndex((c) => c.id === category.id);
      if (i < 0) return [...prev, category];
      const next = [...prev];
      next[i] = category;
      return next;
    });
  }, []);

  const upsertItemType = useCallback((itemType: ItemTypeRecord) => {
    setItemTypes((prev) => {
      const i = prev.findIndex((t) => t.id === itemType.id);
      if (i < 0) return [...prev, itemType];
      const next = [...prev];
      next[i] = itemType;
      return next;
    });
  }, []);

  const refreshFullCatalog = useCallback(async () => {
    setListLoadingInitial(true);
    setMessage("");
    nextPageRef.current = 0;
    const rowTypes = catalogRowTypesForApi(rowTypeFilter);
    try {
      if (rowTypes === null) {
        setListRows([]);
        setListTotalElements(0);
        setListLast(true);
        setRowSelection(new Set());
        setMatchAll(false);
        setExcludedIds(new Set());
      } else {
        const page = await fetchItemsPage(debouncedSearch || undefined, {
          ...listFetchOpts,
          catalogRowTypes: rowTypes,
          page: 0,
          size: 80,
        });
        setListRows(page.content);
        setListTotalElements(page.totalElements);
        setListLast(page.last);
        nextPageRef.current = page.last ? 0 : 1;
        setRowSelection(new Set());
        setMatchAll(false);
        setExcludedIds(new Set());
      }
      const stats = await fetchCatalogListStats(
        debouncedSearch || undefined,
        listStatsOpts,
      );
      setCatalogStats(stats);
      if (rowTypes !== null) {
        try {
          const counts = await fetchPriceStatusCounts(
            debouncedSearch || undefined,
            {
              ...listFetchOpts,
              priceStatus: undefined,
              catalogRowTypes: rowTypes,
            },
          );
          setPriceCounts(counts);
        } catch {
          // The list is already loaded. Counts refresh on the next filter change.
        }
      } else {
        setPriceCounts({
          missingBuying: 0,
          missingSelling: 0,
          bothMissing: 0,
          bothSet: 0,
        });
      }
    } catch (error) {
      if (!(error instanceof ApiRequestError)) {
        setMessage(
          error instanceof Error ? error.message : "Failed to load catalog.",
        );
      }
    } finally {
      setListLoadingInitial(false);
    }
  }, [debouncedSearch, listFetchOpts, listStatsOpts, rowTypeFilter]);

  /**
   * One shelf count feeds every pack row already loaded. Whole packs are
   * floor(base / units per sale); the single keeps the base count.
   */
  const syncSharedPoolStock = useCallback(
    (parentId: string, baseUnits: number) => {
      const holder = parentId.trim();
      if (!holder || !Number.isFinite(baseUnits)) return;
      setListRows((prev) =>
        prev.map((row) => sharedPoolRow(row, holder, baseUnits)),
      );
    },
    [],
  );

  /** Patch one loaded list row in place — keeps scroll position and loaded pages. */
  const syncListRowFromDetail = useCallback(
    (row: ItemSummaryRecord & { currentStock?: number | string | null }) => {
      const categoryName =
        row.categoryName?.trim() ||
        (row.categoryId
          ? categories.find((c) => c.id === row.categoryId)?.name
          : undefined);
      setListRows((prev) => {
        const i = prev.findIndex((r) => r.id === row.id);
        if (i < 0) return prev;
        const existing = prev[i];
        const next = [...prev];
        next[i] = {
          ...existing,
          name: row.name,
          sku: row.sku,
          barcode: row.barcode,
          variantName: row.variantName,
          variantOfItemId: row.variantOfItemId,
          categoryId: row.categoryId ?? null,
          categoryName: categoryName ?? existing.categoryName,
          imageKey: row.imageKey,
          active: row.active,
          webPublished: row.webPublished,
          stockQty: row.stockQty ?? existing.stockQty,
          bundlePrice: row.bundlePrice ?? existing.bundlePrice,
          buyingPrice: row.buyingPrice ?? existing.buyingPrice,
          sellingPrice:
            row.sellingPrice ??
            row.bundlePrice ??
            existing.sellingPrice ??
            existing.bundlePrice,
          packageVariant: row.packageVariant ?? existing.packageVariant,
          packageUnitsPerSale:
            row.packageUnitsPerSale ?? existing.packageUnitsPerSale,
          baseStockQty: row.baseStockQty ?? existing.baseStockQty,
        };
        // A fresh count on one selling unit is the family's count: carry it
        // to the base row and every sibling that draws from the same shelf.
        const pool = sharedPoolFromDetail(row);
        return pool
          ? next.map((r) => sharedPoolRow(r, pool.parentId, pool.baseUnits))
          : next;
      });
    },
    [categories],
  );

  const loadMoreCatalog = useCallback(async () => {
    if (
      listLast ||
      listLoadingMore ||
      listLoadingInitial ||
      nextPageRef.current <= 0
    )
      return;
    const rowTypes = catalogRowTypesForApi(rowTypeFilter);
    if (rowTypes === null) return;
    setListLoadingMore(true);
    try {
      const pagen = nextPageRef.current;
      const page = await fetchItemsPage(debouncedSearch || undefined, {
        ...listFetchOpts,
        catalogRowTypes: rowTypes,
        page: pagen,
        size: 80,
      });
      setListRows((prev) => [...prev, ...page.content]);
      if (matchAllRef.current) {
        setRowSelection((prev) => {
          const next = new Set(prev);
          for (const row of page.content) {
            if (!excludedRef.current.has(row.id)) next.add(row.id);
          }
          return next;
        });
      }
      setListLast(page.last);
      nextPageRef.current = page.last ? 0 : pagen + 1;
    } catch (error) {
      if (!(error instanceof ApiRequestError)) {
        setMessage(
          error instanceof Error ? error.message : "Failed to load more.",
        );
      }
    } finally {
      setListLoadingMore(false);
    }
  }, [
    listLast,
    listLoadingMore,
    listLoadingInitial,
    debouncedSearch,
    listFetchOpts,
    rowTypeFilter,
  ]);

  /**
   * Ensure rows for `letter` are loaded (paging ahead if needed), then return
   * the display-list index to scroll to. Returns -1 when the letter has no rows.
   */
  const jumpToLetter = useCallback(
    async (letter: CatalogLetterKey): Promise<number> => {
      const locate = () =>
        findCatalogLetterIndex(catalogRowsRef.current, letter);

      let index = locate();
      if (index >= 0) return index;
      if (letterJumpInFlightRef.current) return -1;

      const rowTypes = catalogRowTypesForApi(rowTypeFilter);
      if (rowTypes === null) return -1;

      letterJumpInFlightRef.current = true;
      setLetterJumpBusy(true);
      try {
        // Keep the same page size as normal paging so Spring offsets stay aligned.
        while (index < 0 && !listLastRef.current && nextPageRef.current > 0) {
          const pagen = nextPageRef.current;
          const page = await fetchItemsPage(debouncedSearch || undefined, {
            ...listFetchOpts,
            catalogRowTypes: rowTypes,
            page: pagen,
            size: 80,
          });
          const merged = [...listRowsRef.current, ...page.content];
          listRowsRef.current = merged;
          setListRows(merged);
          setListLast(page.last);
          listLastRef.current = page.last;
          nextPageRef.current = page.last ? 0 : pagen + 1;
          // Keep catalogRowsRef in sync before the next React render.
          catalogRowsRef.current = sortCatalogRowsParentFirst(merged);
          index = locate();
        }
        return index;
      } catch (error) {
        if (!(error instanceof ApiRequestError)) {
          setMessage(
            error instanceof Error
              ? error.message
              : "Failed to jump to letter.",
          );
        }
        return -1;
      } finally {
        letterJumpInFlightRef.current = false;
        setLetterJumpBusy(false);
      }
    },
    [debouncedSearch, listFetchOpts, rowTypeFilter],
  );

  useEffect(() => {
    const fromRows = buildVariantIdsByParentId(listRows);
    setVariantIdsByParentId((prev) => {
      const next = { ...prev };
      for (const [parentId, ids] of fromRows) {
        const existing = next[parentId];
        if (!existing || ids.length >= existing.length) {
          next[parentId] = ids;
        }
      }
      return next;
    });
  }, [listRows]);

  const onToggleRowSelect = useCallback(
    async (id: string) => {
      const row = listRows.find((r) => r.id === id);
      if (!row) return;

      const localVariantIds = listRows
        .filter((r) => r.variantOfItemId?.trim() === id)
        .map((r) => r.id);
      const cachedVariantIds = variantIdsByParentId[id];
      const isGroupLabel = row.groupLabelOnly === true;
      const variantCount = cachedVariantIds?.length ?? localVariantIds.length;
      const isParentSelector = isCatalogParentSelectorRow(row, variantCount);

      let variantIds = cachedVariantIds ?? localVariantIds;
      if (isParentSelector) {
        variantIds = await resolveVariantIdsForParent(id, listRows);
        setVariantIdsByParentId((prev) => ({ ...prev, [id]: variantIds }));
      }

      setRowSelection((prev) => {
        const turningOff = (ids: string[]) =>
          ids.length > 0 && ids.every((tid) => prev.has(tid));
        let nextIds: string[];
        let remove: boolean;
        if (!isParentSelector) {
          nextIds = [id];
          remove = prev.has(id);
        } else {
          nextIds = isGroupLabel ? variantIds : [id, ...variantIds];
          remove = turningOff(nextIds);
        }
        const next = new Set(prev);
        if (remove) {
          for (const tid of nextIds) next.delete(tid);
        } else {
          for (const tid of nextIds) next.add(tid);
        }
        if (matchAllRef.current) {
          setExcludedIds((excluded) => {
            const nextExcluded = new Set(excluded);
            if (remove) {
              for (const tid of nextIds) nextExcluded.add(tid);
            } else {
              for (const tid of nextIds) nextExcluded.delete(tid);
            }
            return nextExcluded;
          });
        }
        return next;
      });
    },
    [listRows, variantIdsByParentId],
  );

  const resetFilters = useCallback(() => {
    setSearch("");
    setDebouncedSearch("");
    setBarcodeExact("");
    setFilterCategoryId("");
    setFilterSupplierId("");
    setCatalogScope("ALL");
    setIncludeCategoryDescendants(true);
    setFilterNoBarcode(false);
    setFilterInactiveOnly(false);
    setFilterNoPrice(false);
    setFilterZeroStock(false);
    setFilterLowStock(false);
    setFilterPriceLoss(false);
    setPriceStatus("ALL");
    setRowTypeFilter(new Set(CATALOG_LIST_DISPLAY_TYPES));
    setMessage("");
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => setDebouncedSearch(search.trim()), 280);
    return () => window.clearTimeout(id);
  }, [search]);

  useEffect(() => {
    void loadCategoriesAndTypes().catch((error) => {
      if (!(error instanceof ApiRequestError)) {
        setMessage(
          error instanceof Error ? error.message : "Failed to load categories.",
        );
      }
    });
  }, [loadCategoriesAndTypes]);

  useEffect(() => {
    void refreshFullCatalog().catch((error) => {
      if (!(error instanceof ApiRequestError)) {
        setMessage(
          error instanceof Error ? error.message : "Failed to load catalog.",
        );
      }
    });
  }, [refreshFullCatalog]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const tag = event.target;
      if (
        tag instanceof HTMLInputElement ||
        tag instanceof HTMLTextAreaElement ||
        tag instanceof HTMLSelectElement
      )
        return;
      if (
        event.key === "/" &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey
      ) {
        event.preventDefault();
        const inputs =
          document.querySelectorAll<HTMLInputElement>("[data-catalog-omni]");
        for (const input of inputs) {
          if (input.offsetParent !== null) {
            input.focus();
            break;
          }
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const rowTypeCounts = useMemo(
    () => ({
      parent: catalogStats.parents,
      variant: catalogStats.variants,
      standalone: catalogStats.standalones,
    }),
    [catalogStats],
  );

  const clearRowSelection = useCallback(() => {
    setMatchAll(false);
    setExcludedIds(new Set());
    setRowSelection(new Set());
  }, []);

  const selectLoadedPage = useCallback(() => {
    setMatchAll(false);
    setExcludedIds(new Set());
    setRowSelection(new Set(catalogRowsRef.current.map((row) => row.id)));
  }, []);

  const selectAllMatching = useCallback(() => {
    setMatchAll(true);
    setExcludedIds(new Set());
    setRowSelection(new Set(catalogRowsRef.current.map((row) => row.id)));
  }, []);

  const collectMatchingItemIds = useCallback(
    async (respectExclusions: boolean) => {
      const rowTypes = catalogRowTypesForApi(rowTypeFilter);
      if (rowTypes === null) return [];
      const ids: string[] = [];
      let pageIndex = 0;
      let last = false;
      while (!last && pageIndex < MATCHING_IDS_MAX_PAGES) {
        const page = await fetchItemsPage(debouncedSearch || undefined, {
          ...listFetchOpts,
          catalogRowTypes: rowTypes,
          page: pageIndex,
          size: MATCHING_IDS_PAGE_SIZE,
        });
        for (const row of page.content) {
          if (respectExclusions && excludedRef.current.has(row.id)) continue;
          ids.push(row.id);
        }
        last = page.last;
        pageIndex += 1;
      }
      return ids;
    },
    [debouncedSearch, listFetchOpts, rowTypeFilter],
  );

  const selectedCount = matchAll
    ? Math.max(0, listTotalElements - excludedIds.size)
    : rowSelection.size;

  const bulkPriceTarget = useCallback((): Omit<
    BulkPriceRequest,
    "buying" | "selling" | "rounding" | "acknowledgeLosses"
  > => {
    const rowTypes = catalogRowTypesForApi(rowTypeFilter);
    return {
      selectAllMatching: matchAll,
      itemIds: matchAll ? [] : [...rowSelection],
      excludedItemIds: matchAll ? [...excludedIds] : [],
      search: debouncedSearch.trim() || undefined,
      ...listFetchOpts,
      catalogRowTypes: rowTypes ?? undefined,
    };
  }, [
    matchAll,
    rowSelection,
    excludedIds,
    debouncedSearch,
    listFetchOpts,
    rowTypeFilter,
  ]);

  const applyListPriceLocal = useCallback(
    (
      itemId: string,
      patch: {
        buyingPrice?: number;
        sellingPrice?: number;
        bundlePrice?: number;
      },
    ) => {
      setListRows((prev) => {
        const i = prev.findIndex((r) => r.id === itemId);
        if (i < 0) return prev;
        const next = [...prev];
        next[i] = { ...prev[i], ...patch };
        return next;
      });
    },
    [],
  );

  const commitListBuyingPrice = useCallback(
    async (itemId: string, price: number) => {
      try {
        await patchItem(itemId, { buyingPrice: price });
        applyListPriceLocal(itemId, { buyingPrice: price });
        setMessage("Buying price updated.");
      } catch (error) {
        setMessage(
          error instanceof ApiRequestError
            ? error.message
            : error instanceof Error
              ? error.message
              : "Could not update buying price.",
        );
        throw error;
      }
    },
    [applyListPriceLocal],
  );

  const commitListSellingPrice = useCallback(
    async (itemId: string, price: number) => {
      try {
        await patchItem(itemId, { bundlePrice: price });
        applyListPriceLocal(itemId, {
          bundlePrice: price,
          sellingPrice: price,
        });
        setMessage("Selling price updated.");
      } catch (error) {
        setMessage(
          error instanceof ApiRequestError
            ? error.message
            : error instanceof Error
              ? error.message
              : "Could not update selling price.",
        );
        throw error;
      }
    },
    [applyListPriceLocal],
  );

  const commitListMarginPct = useCallback(
    async (itemId: string, marginPct: number, buy: number) => {
      if (!Number.isFinite(marginPct) || marginPct < 0 || marginPct >= 100) {
        setMessage("Margin must be at least 0% and below 100%.");
        throw new Error("Invalid margin");
      }
      if (!Number.isFinite(buy) || buy < 0) {
        setMessage("Set a buying price first, then set margin.");
        throw new Error("Missing buy");
      }
      const shelf = Math.round((buy / (1 - marginPct / 100)) * 100) / 100;
      await commitListSellingPrice(itemId, shelf);
      setMessage(`Selling price set to ${shelf} from ${marginPct}% margin.`);
    },
    [commitListSellingPrice],
  );

  return {
    itemTypes,
    categories,
    aisles,
    sortedCategories,
    categoryById,
    listRows: catalogRows,
    displayRows: catalogRows,
    listRowsRaw: listRows,
    catalogStats,
    rowTypeCounts,
    rowTypeFilter,
    rowTypeFilterActive,
    attentionFiltersActive,
    listHeadline,
    stockFiltersNeedBranch,
    toggleRowTypeFilter,
    setRowTypeFilter,
    listTotalElements,
    listLast,
    listLoadingInitial,
    listLoadingMore,
    letterJumpBusy,
    search,
    setSearch,
    debouncedSearch,
    setDebouncedSearch,
    filterCategoryId,
    setFilterCategoryId,
    filterSupplierId,
    setFilterSupplierId,
    includeCategoryDescendants,
    setIncludeCategoryDescendants,
    catalogScope,
    setCatalogScope,
    barcodeExact,
    setBarcodeExact,
    filterNoBarcode,
    setFilterNoBarcode,
    filterInactiveOnly,
    setFilterInactiveOnly,
    filterNoPrice,
    setFilterNoPrice,
    filterZeroStock,
    setFilterZeroStock,
    filterLowStock,
    setFilterLowStock,
    filterPriceLoss,
    setFilterPriceLoss,
    priceStatus,
    setPriceStatus,
    priceCounts,
    matchAll,
    selectedCount,
    selectLoadedPage,
    selectAllMatching,
    collectMatchingItemIds,
    clearRowSelection,
    bulkPriceTarget,
    commitListBuyingPrice,
    commitListSellingPrice,
    commitListMarginPct,
    rowSelection,
    setRowSelection,
    onToggleRowSelect,
    variantIdsByParent,
    message,
    setMessage,
    loadCategoriesAndTypes,
    upsertCategory,
    upsertItemType,
    upsertAisle,
    refreshFullCatalog,
    syncListRowFromDetail,
    syncSharedPoolStock,
    loadMoreCatalog,
    jumpToLetter,
    resetFilters,
  };
}

export type CatalogListApi = ReturnType<typeof useCatalogList>;
