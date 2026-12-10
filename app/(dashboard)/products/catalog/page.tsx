"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  BookOpen,
  Loader2,
  Package,
  PackagePlus,
  PenLine,
  ScanBarcode,
  Search,
  ShoppingCart,
  Store,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { ActiveScopeSubtitle } from "@/components/active-scope-subtitle";
import { Input } from "@/components/ui/input";
import { useDashboard } from "@/components/dashboard-provider";
import { showThemedConfirmToast } from "@/components/super-admin/themed-confirm-toast";
import { GlobalCatalogLoadMoreSkeleton } from "@/components/products/global-catalog-product-skeleton";
import { CatalogShelfLoader } from "@/components/products/catalog-shelf-loader";
import { shelfAisles, type ShelfAisle } from "@/lib/catalog-shelf-load";
import { CatalogImportCeremony } from "@/components/products/catalog-import-ceremony";
import { CatalogImportSheet } from "./catalog-import-sheet";
import { CatalogMobileCards } from "./catalog-mobile-cards";
import { useCatalogScan } from "./use-catalog-scan";
import { GlobalCatalogBuildPaths } from "@/components/products/global-catalog-build-paths";
import {
  GlobalCatalogActionProgressBar,
  type CatalogActionPhase,
} from "@/components/products/global-catalog-action-progress-bar";
import { GlobalCatalogReviewImportDialog } from "@/components/products/global-catalog-review-import-dialog";
import { useGlobalCatalogTenantSync } from "@/hooks/use-global-catalog-tenant-sync";
import { hasPermission, Permission } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import {
  salesInk,
  salesMute,
  salesSurface,
  salesToolBtnClass,
} from "@/components/sales/sales-surface";
import { isGlobalCatalogShellEmpty } from "@/lib/global-catalog-empty";
import { APP_ROUTES } from "@/lib/config";
import { flattenGlobalCategoriesForNav } from "@/lib/global-catalog-category-nav";
import {
  ApiRequestError,
  type GlobalCatalogAdoptLine,
  type GlobalCatalogAdoptProgress,
  type GlobalCatalogAdoptResult,
  type GlobalCategoryRecord,
  type GlobalProductPackRecord,
  type GlobalProductRecord,
  type CategoryRecord,
  fetchCategories,
  fetchGlobalCatalogMeta,
  fetchGlobalCatalogPack,
  fetchGlobalCatalogPackSlice,
  fetchAllGlobalCatalogProducts,
  fetchGlobalCatalogProducts,
  previewGlobalCatalogAdopt,
  previewGlobalCatalogReplace,
  previewGlobalCatalogRefresh,
  globalCatalogAdopt,
  refreshGlobalCatalog,
  replaceGlobalCatalog,
} from "@/lib/api";
import {
  allocateRenamedSkuAvoiding,
  isImportableAdoptStatus,
  isSkippablePreviewStatus,
  isUnresolvedSkuConflict,
  suggestRenamedSku,
} from "@/lib/global-catalog-sku-conflict";
import {
  getBusinessStoreTypes,
  isButcheryOnlyBusiness,
} from "@/lib/business-store-type";
import { scopePacksForStoreTypes } from "@/lib/onboarding-suggested-pack";
import { suggestedTenantCategoryId } from "@/lib/category-suggestions";
import {
  adoptOpeningUnitCost,
  adoptShelfMoney,
} from "@/lib/global-catalog-adopt-money";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const PAGE_SIZE = 50;
const SEARCH_DEBOUNCE_MS = 320;

function globalCatalogImageSrc(url?: string | null): string | null {
  const trimmed = url?.trim();
  if (!trimmed || trimmed.startsWith("/api/media/")) {
    return null;
  }
  return trimmed;
}

function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);

  return debounced;
}

export default function GlobalCatalogPage() {
  const router = useRouter();
  // Pharmacy: products that arrive as medicines have no class yet and cannot be sold. Say so
  // here, where the import happened, with the way to the place that fixes it.
  const notifyMedicinesAdded = (lines: Array<{ status: string; message?: string | null }>) => {
    const count = lines.filter(
      (l) => l.status === "imported" && (l.message ?? "").includes("Marked as a medicine"),
    ).length;
    if (count === 0) return;
    toast.info(
      count === 1
        ? "1 product was added as a medicine. It cannot be sold until its class is set."
        : `${count.toLocaleString()} products were added as medicines. They cannot be sold until their classes are set.`,
      {
        duration: 20000,
        action: {
          label: "Set classes",
          onClick: () => router.push(`${APP_ROUTES.pharmacy}?tab=medicines`),
        },
      },
    );
  };
  const searchParams = useSearchParams();
  const { me, business, branches, branchId } = useDashboard();
  const canAdopt = hasPermission(
    me?.permissions,
    Permission.CatalogGlobalAdopt,
  );

  const [meta, setMeta] = useState<{
    catalogId: string;
    catalogCode?: string;
    catalogName: string;
    currency: string;
    categories: GlobalCategoryRecord[];
    packs: GlobalProductPackRecord[];
  } | null>(null);
  const [products, setProducts] = useState<GlobalProductRecord[]>([]);
  const [initialLoading, setInitialLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  // Arrives pre-filled when the products page hands over a search that found
  // nothing on the shelf ("Find X in the shared catalog").
  const [searchInput, setSearchInput] = useState(() => searchParams.get("q") ?? "");
  const debouncedSearch = useDebouncedValue(searchInput, SEARCH_DEBOUNCE_MS);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(
    null,
  );
  const [selectedPackId, setSelectedPackId] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(true);
  const [totalElements, setTotalElements] = useState<number | null>(null);
  const [selected, setSelected] = useState<Map<string, GlobalProductRecord>>(
    new Map(),
  );
  const [reviewOpen, setReviewOpen] = useState(false);
  const [adopting, setAdopting] = useState(false);
  const [importProgress, setImportProgress] =
    useState<GlobalCatalogAdoptProgress | null>(null);
  const [lineOverrides, setLineOverrides] = useState<
    Map<string, GlobalCatalogAdoptLine>
  >(new Map());
  const [skippedProductIds, setSkippedProductIds] = useState<Set<string>>(
    new Set(),
  );
  const [hideImported, setHideImported] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [tenantCategories, setTenantCategories] = useState<CategoryRecord[]>(
    [],
  );
  const [previewResult, setPreviewResult] =
    useState<GlobalCatalogAdoptResult | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [refreshOpen, setRefreshOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshSell, setRefreshSell] = useState(true);
  const [refreshBuy, setRefreshBuy] = useState(false);
  const [refreshImage, setRefreshImage] = useState(true);
  const [refreshForceImage, setRefreshForceImage] = useState(false);
  const [skipCustomSell, setSkipCustomSell] = useState(false);
  const [createMissingCategories, setCreateMissingCategories] = useState(
    () => searchParams.get("from") === "onboarding",
  );
  /** Selected parents also bring their published variants (one linked family). */
  const [includeVariants, setIncludeVariants] = useState(true);
  const [replacing, setReplacing] = useState(false);
  const [actionPhase, setActionPhase] = useState<CatalogActionPhase>("ready");
  const adoptLockRef = useRef(false);
  const reviewLockRef = useRef(false);
  /** A shop that turns the review toggle on/off keeps that choice for this visit. */
  const createMissingCategoriesTouchedRef = useRef(false);

  const fromOnboarding = searchParams.get("from") === "onboarding";
  /** A starter pack arriving in slices: what has landed, out of how many, and since when. */
  const [packLoad, setPackLoad] = useState<{
    packId: string;
    loaded: number;
    total: number;
    done: boolean;
    startedAt: number;
  } | null>(null);
  /** Bumped by every load, so a slice loop for a pack the person has left stops quietly. */
  const packLoadGenRef = useRef(0);
  const packLoadingRef = useRef(false);
  /** Onboarding ticks each slice as it lands, until the person clears the selection. */
  const autoCollectRef = useRef(true);
  /** Rows on screen. A pack of thousands is drawn a screenful at a time, not all at once. */
  const [renderLimit, setRenderLimit] = useState(120);
  const packIdFromUrl = searchParams.get("packId");

  const scrollRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef(0);
  const hasMoreRef = useRef(true);
  const loadingRef = useRef(false);
  const syncingRef = useRef(false);
  const selectedPackIdRef = useRef<string | null>(null);
  const productsCountRef = useRef(0);
  /** Pack id the current `products` list belongs to (null = browse-all). */
  const productsSourcePackIdRef = useRef<string | null>(null);
  /** Last pack we auto-selected rows for (onboarding only). */
  const autoSelectedForPackIdRef = useRef<string | null>(null);
  /** Bumped to cancel an in-flight progressive auto-select. */
  const selectGenerationRef = useRef(0);

  const defaultBranchId = branchId || branches[0]?.id;

  useEffect(() => {
    hasMoreRef.current = hasMore;
  }, [hasMore]);

  useEffect(() => {
    selectedPackIdRef.current = selectedPackId;
  }, [selectedPackId]);

  useEffect(() => {
    productsCountRef.current = products.length;
  }, [products.length]);

  const pruneSelectedImported = useCallback((rows: GlobalProductRecord[]) => {
    setSelected((prev) => {
      if (prev.size === 0) return prev;
      const importedIds = new Set(
        rows
          .filter((product) => product.alreadyImported)
          .map((product) => product.id),
      );
      if (importedIds.size === 0) return prev;
      const next = new Map(prev);
      for (const id of importedIds) {
        next.delete(id);
      }
      return next.size === prev.size ? prev : next;
    });
  }, []);

  const loadMeta = useCallback(async () => {
    try {
      const m = await fetchGlobalCatalogMeta();
      setMeta(m);
    } catch {
      toast.error("Could not load global catalog");
    }
  }, []);

  const loadTenantCategories = useCallback(async () => {
    try {
      const categories = await fetchCategories();
      setTenantCategories(categories.filter((category) => category.active));
    } catch {
      setTenantCategories([]);
    }
  }, []);

  const storeTypes = useMemo(() => getBusinessStoreTypes(business), [business]);
  const pharmacyStore = storeTypes.includes("pharmacy");

  /**
   * A chemist's real taxonomy is the therapeutic tree; the catalog's three coarse buckets
   * (Pharmaceuticals, Vital Therapeutics, Medical Supplies) are not classes a counter uses.
   * Leave unmatched medicines uncategorized for the generic suggestion and the bulk setter,
   * unless the shop deliberately turns category creation back on in the review dialog.
   */
  useEffect(() => {
    if (pharmacyStore && !createMissingCategoriesTouchedRef.current) {
      setCreateMissingCategories(false);
    }
  }, [pharmacyStore]);

  const changeCreateMissingCategories = useCallback((next: boolean) => {
    createMissingCategoriesTouchedRef.current = true;
    setCreateMissingCategories(next);
  }, []);

  const orderedPacks = useMemo(() => {
    const packs = meta?.packs ?? [];
    if (packs.length === 0) {
      return packs;
    }
    const preferred = new Set<string>(storeTypes);
    return [...packs].sort((a, b) => {
      const aReady = a.productCount > 0 ? 0 : 1;
      const bReady = b.productCount > 0 ? 0 : 1;
      if (aReady !== bReady) return aReady - bReady;
      const aMatch = a.storeKitId && preferred.has(a.storeKitId) ? 0 : 1;
      const bMatch = b.storeKitId && preferred.has(b.storeKitId) ? 0 : 1;
      if (aMatch !== bMatch) return aMatch - bMatch;
      return a.sortOrder - b.sortOrder;
    });
  }, [meta?.packs, storeTypes]);

  const readyPacks = useMemo(
    () => orderedPacks.filter((p) => p.productCount > 0),
    [orderedPacks],
  );
  const comingSoonPacks = useMemo(
    () => orderedPacks.filter((p) => p.productCount <= 0),
    [orderedPacks],
  );
  // The sidebar only lists packs that belong to this shop's verticals, so a pharmacy never sees the
  // mini-mart starter (or vice versa). Unknown shop formats keep the full list.
  const visibleReadyPacks = useMemo(
    () => scopePacksForStoreTypes(readyPacks, storeTypes),
    [readyPacks, storeTypes],
  );
  const visibleComingSoonPacks = useMemo(
    () => scopePacksForStoreTypes(comingSoonPacks, storeTypes),
    [comingSoonPacks, storeTypes],
  );
  const selectedPack = useMemo(
    () => orderedPacks.find((p) => p.id === selectedPackId) ?? null,
    [orderedPacks, selectedPackId],
  );
  const selectedPackEmpty = !!selectedPack && selectedPack.productCount <= 0;
  const suggestedReadyPack = useMemo(() => {
    const matched = visibleReadyPacks.find(
      (p) => !!p.storeKitId && storeTypes.some((t) => t === p.storeKitId),
    );
    if (matched) return matched;
    // visibleReadyPacks is already vertical-scoped, so its head is a safe fallback — never another
    // vertical's starter.
    return visibleReadyPacks[0] ?? null;
  }, [visibleReadyPacks, storeTypes]);
  const categoryNavNodes = useMemo(
    () => flattenGlobalCategoriesForNav(meta?.categories ?? []),
    [meta?.categories],
  );
  const shopDepartments = useMemo(() => {
    const byParent = new Map<string | null, CategoryRecord[]>();
    for (const category of tenantCategories) {
      const parent = category.parentId ?? null;
      const list = byParent.get(parent) ?? [];
      list.push(category);
      byParent.set(parent, list);
    }
    const out: { id: string; name: string; depth: number }[] = [];
    const walk = (parentId: string | null, depth: number) => {
      for (const category of byParent.get(parentId) ?? []) {
        out.push({ id: category.id, name: category.name, depth });
        walk(category.id, depth + 1);
      }
    };
    walk(null, 0);
    if (out.length < tenantCategories.length) {
      const seen = new Set(out.map((row) => row.id));
      for (const category of tenantCategories) {
        if (!seen.has(category.id)) {
          out.push({ id: category.id, name: category.name, depth: 0 });
        }
      }
    }
    return out;
  }, [tenantCategories]);

  const autoPickedPackRef = useRef(false);
  useEffect(() => {
    if (autoPickedPackRef.current || !meta || initialLoading) return;
    if (selectedPackId != null) return;

    if (packIdFromUrl) {
      const fromUrl = orderedPacks.find((p) => p.id === packIdFromUrl);
      if (fromUrl && fromUrl.productCount > 0) {
        autoPickedPackRef.current = true;
        setSelectedPackId(fromUrl.id);
        return;
      }
    }

    if (!fromOnboarding) return;
    const matched = readyPacks.find(
      (p) => !!p.storeKitId && storeTypes.some((t) => t === p.storeKitId),
    );
    const groceryFallback = storeTypes.some(
      (type) => type === "mini-mart" || type === "mixed-shop",
    );
    const pick =
      matched ?? (groceryFallback ? readyPacks[0] : undefined);
    if (!pick) return;
    autoPickedPackRef.current = true;
    setSelectedPackId(pick.id);
  }, [
    meta,
    initialLoading,
    selectedPackId,
    readyPacks,
    orderedPacks,
    storeTypes,
    fromOnboarding,
    packIdFromUrl,
  ]);

  // Auto-select every importable product in the starter pack once it has loaded.
  // Wait until `products` belongs to `selectedPackId` — otherwise we latch onto
  // the previous browse page (often 50 rows) and leave pack checkboxes empty.
  // Select in batches so the progress bar can show items being marked to sell.
  useEffect(() => {
    if (!fromOnboarding || !selectedPackId || initialLoading) return;
    if (productsSourcePackIdRef.current !== selectedPackId) return;
    if (autoSelectedForPackIdRef.current === selectedPackId) return;
    const importable = products.filter((p) => !p.alreadyImported);
    if (importable.length === 0) return;

    autoSelectedForPackIdRef.current = selectedPackId;
    const generation = ++selectGenerationRef.current;
    setActionPhase("selecting");
    setSelected(new Map());

    let index = 0;
    const batchSize = Math.max(1, Math.ceil(importable.length / 24));
    const selectedSoFar = new Map<string, GlobalProductRecord>();
    let cancelled = false;

    const tick = () => {
      if (cancelled || generation !== selectGenerationRef.current) return;
      const end = Math.min(index + batchSize, importable.length);
      for (; index < end; index += 1) {
        const product = importable[index];
        selectedSoFar.set(product.id, product);
      }
      setSelected(new Map(selectedSoFar));
      if (index >= importable.length) {
        setActionPhase("ready");
        return;
      }
      window.setTimeout(tick, 28);
    };

    tick();
    return () => {
      cancelled = true;
    };
  }, [fromOnboarding, selectedPackId, initialLoading, products]);

  useEffect(() => {
    if (!reviewOpen) {
      reviewLockRef.current = false;
    }
    if (adopting) {
      setActionPhase("importing");
      return;
    }
    if (reviewOpen) {
      setActionPhase("reviewing");
      return;
    }
    setActionPhase((prev) => {
      if (prev === "reviewing" || prev === "importing") {
        return "ready";
      }
      return prev;
    });
    if (!fromOnboarding || !selectedPackId) return;
    if (autoSelectedForPackIdRef.current === selectedPackId) return;
    if (initialLoading || productsSourcePackIdRef.current !== selectedPackId) {
      setActionPhase("loading");
    }
  }, [
    adopting,
    reviewOpen,
    fromOnboarding,
    selectedPackId,
    initialLoading,
    products,
  ]);

  const fetchProducts = useCallback(
    async ({
      reset,
      page,
      categoryId,
      packId,
    }: {
      reset: boolean;
      page: number;
      categoryId: string | null;
      packId: string | null;
    }) => {
      if (loadingRef.current) return;
      loadingRef.current = true;
      // Whatever was arriving for the previous pack is no longer wanted.
      const generation = ++packLoadGenRef.current;
      packLoadingRef.current = false;

      if (reset) {
        setInitialLoading(true);
      } else {
        setLoadingMore(true);
      }

      try {
        if (packId) {
          if (reset) {
            productsSourcePackIdRef.current = null;
          }
          setHasMore(false);
          hasMoreRef.current = false;
          pageRef.current = 0;
          setRenderLimit(120);
          autoCollectRef.current = true;
          const startedAt = Date.now();
          setPackLoad({ packId, loaded: 0, total: 0, done: false, startedAt });
          packLoadingRef.current = true;

          // Tick a slice's products as they land (onboarding selects the whole pack to sell).
          const collect = (rows: GlobalProductRecord[]) => {
            if (!fromOnboarding || !autoCollectRef.current) return;
            setSelected((prev) => {
              const next = new Map(prev);
              for (const p of rows) {
                if (!p.alreadyImported) next.set(p.id, p);
              }
              return next;
            });
          };

          let first: Awaited<ReturnType<typeof fetchGlobalCatalogPackSlice>>;
          try {
            // A small first slice, so there is something to choose from within seconds.
            first = await fetchGlobalCatalogPackSlice(packId, {
              offset: 0,
              limit: 100,
              onlyNotImported: hideImported,
            });
          } catch {
            // A server without the slice endpoint: load the pack whole, as before.
            const pack = await fetchGlobalCatalogPack(packId, {
              onlyNotImported: hideImported,
            });
            if (generation !== packLoadGenRef.current) return;
            packLoadingRef.current = false;
            productsSourcePackIdRef.current = packId;
            setProducts(pack.products);
            setTotalElements(pack.products.length);
            setPackLoad(null);
            return;
          }
          if (generation !== packLoadGenRef.current) return;
          productsSourcePackIdRef.current = packId;
          if (fromOnboarding) {
            // The slices are ticked as they land, so the old tick-everything-at-the-end pass is skipped.
            autoSelectedForPackIdRef.current = packId;
            setSelected(new Map());
            setActionPhase("ready");
          }
          setProducts(first.products);
          collect(first.products);
          setTotalElements(first.total);
          setPackLoad({
            packId,
            loaded: first.nextOffset,
            total: first.total,
            done: first.done,
            startedAt,
          });
          if (first.done) {
            packLoadingRef.current = false;
            return;
          }

          // The rest arrives in the background while the person starts choosing.
          void (async () => {
            let offset = first.nextOffset;
            let failures = 0;
            while (generation === packLoadGenRef.current) {
              try {
                const slice = await fetchGlobalCatalogPackSlice(packId, {
                  offset,
                  limit: 500,
                  onlyNotImported: hideImported,
                });
                if (generation !== packLoadGenRef.current) return;
                failures = 0;
                offset = slice.nextOffset;
                setProducts((prev) => [...prev, ...slice.products]);
                collect(slice.products);
                setPackLoad({
                  packId,
                  loaded: slice.nextOffset,
                  total: slice.total,
                  done: slice.done,
                  startedAt,
                });
                if (slice.done) break;
              } catch {
                failures += 1;
                if (failures >= 3) {
                  if (generation === packLoadGenRef.current) {
                    toast.error("Some of the pack did not load. Check the connection and reopen the pack.");
                    setPackLoad((prev) => (prev ? { ...prev, done: true, total: prev.loaded } : prev));
                  }
                  break;
                }
                await new Promise((resolve) => window.setTimeout(resolve, 1500 * failures));
              }
            }
            if (generation === packLoadGenRef.current) packLoadingRef.current = false;
          })();
          return;
        }
        setPackLoad(null);

        const result = await fetchGlobalCatalogProducts({
          categoryId: categoryId ?? undefined,
          q: debouncedSearch || undefined,
          onlyNotImported: hideImported,
          page,
          size: PAGE_SIZE,
        });

        if (reset) {
          productsSourcePackIdRef.current = null;
        }
        setProducts((prev) =>
          reset ? result.content : [...prev, ...result.content],
        );
        const nextHasMore = !result.last;
        setHasMore(nextHasMore);
        hasMoreRef.current = nextHasMore;
        setTotalElements(result.totalElements);
        pageRef.current = page;
      } catch {
        toast.error("Could not load products");
      } finally {
        loadingRef.current = false;
        setInitialLoading(false);
        setLoadingMore(false);
      }
    },
    [debouncedSearch, hideImported, fromOnboarding],
  );

  const syncLoadedProducts = useCallback(async () => {
    if (loadingRef.current || syncingRef.current || initialLoading) return;
    // A pack still arriving in slices must not be replaced by a whole-pack refetch.
    if (packLoadingRef.current) return;

    syncingRef.current = true;
    setSyncing(true);
    const previousCount = productsCountRef.current;

    try {
      if (selectedPackId) {
        const pack = await fetchGlobalCatalogPack(selectedPackId, {
          onlyNotImported: hideImported,
        });
        productsSourcePackIdRef.current = selectedPackId;
        setProducts(pack.products);
        setTotalElements(pack.products.length);
        pruneSelectedImported(pack.products);
        return;
      }

      const pagesToLoad = Math.max(1, pageRef.current + 1);
      const results = await Promise.all(
        Array.from({ length: pagesToLoad }, (_, page) =>
          fetchGlobalCatalogProducts({
            categoryId: selectedCategoryId ?? undefined,
            q: debouncedSearch || undefined,
            onlyNotImported: hideImported,
            page,
            size: PAGE_SIZE,
          }),
        ),
      );

      const merged = results.flatMap((result) => result.content);
      const lastResult = results[results.length - 1];
      const nextHasMore = !lastResult?.last;

      setProducts(merged);
      pruneSelectedImported(merged);
      setHasMore(nextHasMore);
      hasMoreRef.current = nextHasMore;
      setTotalElements(lastResult?.totalElements ?? merged.length);

      if (hideImported && merged.length < previousCount && nextHasMore) {
        const backfillPage = pageRef.current + 1;
        const backfill = await fetchGlobalCatalogProducts({
          categoryId: selectedCategoryId ?? undefined,
          q: debouncedSearch || undefined,
          onlyNotImported: hideImported,
          page: backfillPage,
          size: PAGE_SIZE,
        });
        if (backfill.content.length > 0) {
          setProducts((prev) => [...prev, ...backfill.content]);
          pageRef.current = backfillPage;
          const backfillHasMore = !backfill.last;
          setHasMore(backfillHasMore);
          hasMoreRef.current = backfillHasMore;
        }
      }
    } catch {
      // Background sync — avoid noisy toasts while browsing.
    } finally {
      syncingRef.current = false;
      setSyncing(false);
    }
  }, [
    debouncedSearch,
    hideImported,
    initialLoading,
    pruneSelectedImported,
    selectedCategoryId,
    selectedPackId,
  ]);

  useGlobalCatalogTenantSync({
    enabled: !initialLoading,
    onSync: syncLoadedProducts,
  });

  const loadMore = useCallback(() => {
    if (loadingRef.current || !hasMoreRef.current || selectedPackIdRef.current)
      return;
    void fetchProducts({
      reset: false,
      page: pageRef.current + 1,
      categoryId: selectedCategoryId,
      packId: null,
    });
  }, [fetchProducts, selectedCategoryId]);

  const loadMoreRef = useRef(loadMore);
  useEffect(() => {
    loadMoreRef.current = loadMore;
  }, [loadMore]);

  useEffect(() => {
    void loadMeta();
    void loadTenantCategories();
  }, [loadMeta, loadTenantCategories]);

  useEffect(() => {
    pageRef.current = 0;
    void fetchProducts({
      reset: true,
      page: 0,
      categoryId: selectedCategoryId,
      packId: selectedPackId,
    });
  }, [
    selectedCategoryId,
    selectedPackId,
    debouncedSearch,
    hideImported,
    fetchProducts,
  ]);

  useEffect(() => {
    if (initialLoading || !hasMore || selectedPackId) return;

    const root = scrollRef.current;
    const sentinel = sentinelRef.current;
    if (!root || !sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          void loadMoreRef.current();
        }
      },
      {
        root,
        rootMargin: "160px 0px",
        threshold: 0,
      },
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [initialLoading, hasMore, selectedPackId, products.length]);

  // Pack mode: draw the next screenful when the end of the drawn rows comes into view.
  const packSentinelRef = useRef<HTMLDivElement>(null);
  const moreRowsToDraw = !!selectedPackId && renderLimit < products.length;
  useEffect(() => {
    if (!moreRowsToDraw || initialLoading) return;
    const root = scrollRef.current;
    const sentinel = packSentinelRef.current;
    if (!root || !sentinel) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) setRenderLimit((n) => n + 120);
      },
      { root, rootMargin: "400px 0px", threshold: 0 },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [moreRowsToDraw, initialLoading, renderLimit]);

  const toggleProduct = (product: GlobalProductRecord) => {
    setSelected((prev) => {
      const next = new Map(prev);
      if (next.has(product.id)) {
        next.delete(product.id);
      } else {
        next.set(product.id, product);
      }
      return next;
    });
  };

  const selectAllVisible = () => {
    setSelected((prev) => {
      const next = new Map(prev);
      for (const p of products) {
        if (p.alreadyImported) continue;
        next.set(p.id, p);
      }
      return next;
    });
  };

  const packLoading = !!packLoad && packLoad.packId === selectedPackId;
  // In pack mode only a window of rows is drawn; scrolling near the end draws more.
  const shownProducts = useMemo(
    () => (selectedPackId ? products.slice(0, renderLimit) : products),
    [products, renderLimit, selectedPackId],
  );
  const packAisles = useMemo(
    () => (packLoading && fromOnboarding ? shelfAisles(products, (id) => selected.has(id)) : []),
    [packLoading, fromOnboarding, products, selected],
  );
  const toggleAisle = (aisle: ShelfAisle) => {
    const inAisle = products.filter(
      (p) => !p.alreadyImported && (p.categoryName?.trim() || "Other").toLowerCase() === aisle.key,
    );
    setSelected((prev) => {
      const next = new Map(prev);
      const allTicked = inAisle.every((p) => next.has(p.id));
      for (const p of inAisle) {
        if (allTicked) next.delete(p.id);
        else next.set(p.id, p);
      }
      return next;
    });
  };

  const selectedImportable = useMemo(
    () => Array.from(selected.values()).filter((p) => !p.alreadyImported),
    [selected],
  );
  const selectedImported = useMemo(
    () => Array.from(selected.values()).filter((p) => p.alreadyImported),
    [selected],
  );

  const clearSelection = () => {
    autoCollectRef.current = false;
    selectGenerationRef.current += 1;
    setSelected(new Map());
    setSkippedProductIds(new Set());
    setActionPhase("ready");
  };

  const updateOverride = (
    productId: string,
    patch: Partial<GlobalCatalogAdoptLine>,
  ) => {
    setLineOverrides((prev) => {
      const next = new Map(prev);
      const existing = next.get(productId) ?? { globalProductId: productId };
      next.set(productId, { ...existing, ...patch });
      return next;
    });
  };

  const applyBulkDefaults = (patch: Partial<GlobalCatalogAdoptLine>) => {
    if (Object.keys(patch).length === 0) return;
    const targets = selectedImportable.filter(
      (product) => !skippedProductIds.has(product.id),
    );
    if (targets.length === 0) return;
    setLineOverrides((prev) => {
      const next = new Map(prev);
      for (const product of targets) {
        const existing = next.get(product.id) ?? {
          globalProductId: product.id,
        };
        next.set(product.id, { ...existing, ...patch });
      }
      return next;
    });
    toast.success(`Applied defaults to ${targets.length} products`);
  };

  const skipSingleProduct = (productId: string) => {
    setSkippedProductIds((prev) => new Set(prev).add(productId));
    setLineOverrides((prev) => {
      const next = new Map(prev);
      const existing = next.get(productId) ?? { globalProductId: productId };
      next.set(productId, { ...existing, onSkuConflict: "skip" });
      return next;
    });
  };

  const unskipSingleProduct = (productId: string) => {
    setSkippedProductIds((prev) => {
      const next = new Set(prev);
      next.delete(productId);
      return next;
    });
    setLineOverrides((prev) => {
      const next = new Map(prev);
      const existing = next.get(productId);
      if (!existing) return prev;
      next.set(productId, { ...existing, onSkuConflict: undefined });
      return next;
    });
  };

  /**
   * The shop category a catalog product should land in. A tenant category matching the global
   * category's slug hint wins; a chemist's pack otherwise falls back to the therapeutic class
   * its generic name names. The import and the row picker use this same answer, so what the
   * cashier sees is what gets saved.
   */
  const suggestedDepartmentId = useCallback(
    (product: GlobalProductRecord): string | undefined => {
      const globalCategory = meta?.categories.find(
        (category) => category.id === product.globalCategoryId,
      );
      return suggestedTenantCategoryId(
        product.name,
        globalCategory?.tenantCategorySlugHint,
        tenantCategories,
        storeTypes.includes("pharmacy"),
      );
    },
    [meta?.categories, tenantCategories, storeTypes],
  );

  const buildLines = useCallback((): GlobalCatalogAdoptLine[] => {
    return selectedImportable
      .filter((p) => !skippedProductIds.has(p.id))
      .map((p) => {
        const override = lineOverrides.get(p.id);
        return {
          globalProductId: p.id,
          sku: override?.sku ?? p.skuTemplate ?? undefined,
          categoryId: override?.categoryId ?? suggestedDepartmentId(p) ?? undefined,
          sellingPrice: adoptShelfMoney(
            override?.sellingPrice ?? p.recommendedSellingPrice,
          ),
          buyingPrice: adoptShelfMoney(
            override?.buyingPrice ?? p.recommendedBuyingPrice,
          ),
          openingQty: override?.openingQty ?? undefined,
          openingUnitCost: adoptOpeningUnitCost(
            override?.openingUnitCost ??
              override?.buyingPrice ??
              p.recommendedBuyingPrice,
          ),
          reorderLevel:
            override?.reorderLevel ?? p.defaultReorderLevel ?? undefined,
          reorderQty: override?.reorderQty ?? p.defaultReorderQty ?? undefined,
          minStockLevel:
            override?.minStockLevel ?? p.defaultMinStockLevel ?? undefined,
          onSkuConflict: override?.onSkuConflict ?? undefined,
          adoptAsStandalone: override?.adoptAsStandalone ?? undefined,
        };
      });
  }, [
    selectedImportable,
    skippedProductIds,
    lineOverrides,
    suggestedDepartmentId,
  ]);

  const runPreview = useCallback(async () => {
    if (selectedImportable.length === 0) {
      setPreviewResult(null);
      return;
    }
    setPreviewLoading(true);
    try {
      const result = await previewGlobalCatalogAdopt(buildLines(), {
        createMissingCategories,
        includeVariants,
      });
      setPreviewResult(result);
    } catch {
      toast.error("Could not preview import");
      setPreviewResult(null);
    } finally {
      setPreviewLoading(false);
    }
  }, [buildLines, selectedImportable.length, createMissingCategories, includeVariants]);

  useEffect(() => {
    if (!reviewOpen) {
      setPreviewResult(null);
      return;
    }
    setPreviewLoading(true);
    const timer = window.setTimeout(() => {
      void runPreview();
    }, 350);
    return () => window.clearTimeout(timer);
  }, [
    reviewOpen,
    runPreview,
    lineOverrides,
    selectedImportable,
    skippedProductIds,
    createMissingCategories,
  ]);

  const readyImportCount = useMemo(
    () =>
      previewResult?.lines.filter((line) =>
        isImportableAdoptStatus(line.status),
      ).length ?? buildLines().length,
    [previewResult, buildLines],
  );

  const unresolvedConflictCount = useMemo(() => {
    if (!previewResult) {
      return 0;
    }
    return previewResult.lines.filter((line) =>
      isUnresolvedSkuConflict(
        line.status,
        lineOverrides.get(line.globalProductId)?.onSkuConflict,
        skippedProductIds.has(line.globalProductId),
      ),
    ).length;
  }, [previewResult, skippedProductIds, lineOverrides]);

  const unresolvedConflictLines = useMemo(() => {
    if (!previewResult) {
      return [];
    }
    return previewResult.lines.filter((line) =>
      isUnresolvedSkuConflict(
        line.status,
        lineOverrides.get(line.globalProductId)?.onSkuConflict,
        skippedProductIds.has(line.globalProductId),
      ),
    );
  }, [previewResult, skippedProductIds, lineOverrides]);

  const duplicateImportLines = useMemo(() => {
    if (!previewResult) {
      return [];
    }
    return previewResult.lines.filter(
      (line) =>
        line.status === "skip_already_imported" &&
        !skippedProductIds.has(line.globalProductId),
    );
  }, [previewResult, skippedProductIds]);

  const skippablePreviewLines = useMemo(() => {
    if (!previewResult) {
      return [];
    }
    return previewResult.lines.filter(
      (line) =>
        isSkippablePreviewStatus(line.status) &&
        !skippedProductIds.has(line.globalProductId),
    );
  }, [previewResult, skippedProductIds]);

  const nonImportableLines = useMemo(() => {
    if (!previewResult) {
      return [];
    }
    return previewResult.lines.filter(
      (line) =>
        !isImportableAdoptStatus(line.status) &&
        !skippedProductIds.has(line.globalProductId),
    );
  }, [previewResult, skippedProductIds]);

  const applyBulkSkip = (productIds: string[]) => {
    if (productIds.length === 0) {
      return;
    }
    setSkippedProductIds((prev) => {
      const next = new Set(prev);
      for (const id of productIds) {
        next.add(id);
      }
      return next;
    });
    setLineOverrides((prev) => {
      const next = new Map(prev);
      for (const id of productIds) {
        const existing = next.get(id) ?? { globalProductId: id };
        next.set(id, { ...existing, onSkuConflict: "skip" });
      }
      return next;
    });
  };

  const bulkSkipProductIds = (productIds: string[], label: string) => {
    if (productIds.length === 0) {
      return;
    }
    applyBulkSkip(productIds);
    toast.success(`${label} (${productIds.length})`);
  };

  const bulkSkipSkuConflicts = () => {
    bulkSkipProductIds(
      unresolvedConflictLines.map((line) => line.globalProductId),
      "Skipped SKU conflicts",
    );
  };

  const bulkMergeSkuConflicts = () => {
    const conflicts = unresolvedConflictLines;
    if (conflicts.length === 0) {
      return;
    }
    setSkippedProductIds((prev) => {
      const next = new Set(prev);
      for (const line of conflicts) {
        next.delete(line.globalProductId);
      }
      return next;
    });
    setLineOverrides((prev) => {
      const next = new Map(prev);
      for (const line of conflicts) {
        const existing = next.get(line.globalProductId) ?? {
          globalProductId: line.globalProductId,
        };
        next.set(line.globalProductId, { ...existing, onSkuConflict: "merge" });
      }
      return next;
    });
    toast.success(`Will merge ${conflicts.length} SKU conflicts`);
  };

  const bulkRenameSkuConflicts = () => {
    const conflicts = unresolvedConflictLines;
    if (conflicts.length === 0) {
      return;
    }
    const taken = new Set<string>();
    for (const line of conflicts) {
      const sku = line.sku?.trim();
      if (sku) {
        taken.add(sku);
      }
    }
    setSkippedProductIds((prev) => {
      const next = new Set(prev);
      for (const line of conflicts) {
        next.delete(line.globalProductId);
      }
      return next;
    });
    setLineOverrides((prev) => {
      const next = new Map(prev);
      for (const line of conflicts) {
        const product = selected.get(line.globalProductId);
        const existing = next.get(line.globalProductId) ?? {
          globalProductId: line.globalProductId,
        };
        const base =
          line.sku?.trim() ||
          existing.sku?.trim() ||
          product?.skuTemplate?.trim() ||
          "";
        const renamed =
          allocateRenamedSkuAvoiding(base, taken) ?? suggestRenamedSku(base);
        next.set(line.globalProductId, {
          ...existing,
          onSkuConflict: "rename",
          sku: renamed,
        });
      }
      return next;
    });
    toast.success(`Renamed ${conflicts.length} conflicting SKUs`);
  };

  const bulkSkipDuplicates = () => {
    bulkSkipProductIds(
      duplicateImportLines.map((line) => line.globalProductId),
      "Skipped duplicates",
    );
  };

  const bulkSkipAllProblems = () => {
    bulkSkipProductIds(
      nonImportableLines.map((line) => line.globalProductId),
      "Skipped non-importable rows",
    );
  };

  const bulkClearSkipped = () => {
    if (skippedProductIds.size === 0) {
      return;
    }
    setSkippedProductIds(new Set());
    toast.info("Restored skipped rows");
  };

  const markSkuConflictSkip = (productId: string) => {
    setSkippedProductIds((prev) => new Set(prev).add(productId));
    setLineOverrides((prev) => {
      const next = new Map(prev);
      const existing = next.get(productId) ?? { globalProductId: productId };
      next.set(productId, { ...existing, onSkuConflict: "skip" });
      return next;
    });
  };

  const markSkuConflictMerge = (productId: string) => {
    setSkippedProductIds((prev) => {
      const next = new Set(prev);
      next.delete(productId);
      return next;
    });
    setLineOverrides((prev) => {
      const next = new Map(prev);
      const existing = next.get(productId) ?? { globalProductId: productId };
      next.set(productId, { ...existing, onSkuConflict: "merge" });
      return next;
    });
  };

  const markSkuConflictRename = (productId: string, currentSku: string) => {
    setSkippedProductIds((prev) => {
      const next = new Set(prev);
      next.delete(productId);
      return next;
    });
    setLineOverrides((prev) => {
      const next = new Map(prev);
      const existing = next.get(productId) ?? { globalProductId: productId };
      next.set(productId, {
        ...existing,
        onSkuConflict: "rename",
        sku: suggestRenamedSku(currentSku || existing.sku || ""),
      });
      return next;
    });
  };

  const handlePreview = () => {
    if (reviewLockRef.current || reviewOpen || adopting) return;
    if (selectedImportable.length === 0) {
      toast.error("Select products that are not already in your catalog.");
      return;
    }
    reviewLockRef.current = true;
    setActionPhase("reviewing");
    setReviewOpen(true);
  };

  const handleRefreshEntry = () => {
    if (!defaultBranchId) {
      toast.error("No branch selected");
      return;
    }
    if (selectedImported.length === 0) {
      // Nothing refreshable is selected yet. "Hide items you already have" defaults on, so
      // reveal the imported items and guide the user instead of failing silently.
      if (hideImported) {
        setHideImported(false);
        toast.message("Showing items you already import", {
          description:
            "Select the products to refresh, then choose Refresh from template.",
        });
      } else {
        toast.message("Select products already in your shop to refresh", {
          description: "Items you already import are annotated in the list.",
        });
      }
      return;
    }
    setRefreshOpen(true);
  };

  const handleRefreshFromTemplate = async () => {
    if (!defaultBranchId) {
      toast.error("No branch selected");
      return;
    }
    if (selectedImported.length === 0) {
      toast.error(
        "Select products already in your catalog (uncheck Hide already in catalog).",
      );
      return;
    }
    if (!refreshSell && !refreshBuy && !refreshImage) {
      toast.error("Choose at least one update: sell, buy, or image.");
      return;
    }
    setRefreshing(true);
    try {
      const body = {
        branchId: defaultBranchId,
        globalProductIds: selectedImported.map((p) => p.id),
        refreshSellingPrice: refreshSell,
        refreshBuyingPrice: refreshBuy,
        refreshImage,
        forceImage: refreshImage && refreshForceImage,
        skipCustomizedSellingPrice: skipCustomSell,
      };
      const preview = await previewGlobalCatalogRefresh(body);
      if (preview.updatedCount === 0) {
        toast.message("Nothing to update", {
          description:
            preview.lines[0]?.message ?? "All selected products were skipped.",
        });
        setRefreshOpen(false);
        return;
      }
      showThemedConfirmToast({
        id: "catalog-refresh-template",
        title: `Update ${preview.updatedCount} product${preview.updatedCount === 1 ? "" : "s"}?`,
        description: `${preview.skippedCount} will be skipped.`,
        confirmLabel: "Apply updates",
        confirmVariant: "default",
        onConfirm: async () => {
          setRefreshing(true);
          try {
            const result = await refreshGlobalCatalog(body);
            toast.success(
              `Updated ${result.updatedCount} · skipped ${result.skippedCount}`,
            );
            setRefreshOpen(false);
            clearSelection();
          } catch (e) {
            toast.error(e instanceof Error ? e.message : "Refresh failed");
          } finally {
            setRefreshing(false);
          }
        },
      });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Refresh failed");
    } finally {
      setRefreshing(false);
    }
  };

  const linesForProducts = useCallback(
    (rows: GlobalProductRecord[]): GlobalCatalogAdoptLine[] => {
      return rows
        .filter((p) => !p.alreadyImported)
        .map((p) => {
          const override = lineOverrides.get(p.id);
          return {
            globalProductId: p.id,
            sku: override?.sku ?? p.skuTemplate ?? undefined,
            categoryId: override?.categoryId ?? suggestedDepartmentId(p) ?? undefined,
            sellingPrice: adoptShelfMoney(
              override?.sellingPrice ?? p.recommendedSellingPrice,
            ),
            buyingPrice: adoptShelfMoney(
              override?.buyingPrice ?? p.recommendedBuyingPrice,
            ),
            openingUnitCost: adoptOpeningUnitCost(
              override?.openingUnitCost ??
                override?.buyingPrice ??
                p.recommendedBuyingPrice,
            ),
            reorderLevel: p.defaultReorderLevel ?? undefined,
            reorderQty: p.defaultReorderQty ?? undefined,
            minStockLevel: p.defaultMinStockLevel ?? undefined,
            onSkuConflict: "merge" as const,
          };
        });
    },
    [lineOverrides, suggestedDepartmentId],
  );

  const handleImportAll = () => {
    if (!canAdopt || adopting) return;
    if (!defaultBranchId) {
      toast.error("No branch selected");
      return;
    }
    const known =
      totalElements != null && hideImported && !selectedPackId
        ? totalElements
        : null;
    const scope = selectedPack
      ? selectedPack.name
      : selectedCategoryId
        ? (meta?.categories.find((c) => c.id === selectedCategoryId)?.name ??
          "this category")
        : debouncedSearch
          ? `“${debouncedSearch}”`
          : "the catalog";
    showThemedConfirmToast({
      id: "catalog-import-all",
      title: known
        ? `Import all ${known.toLocaleString()} products?`
        : "Import every available product?",
      description: `Brings in everything not already in your shop from ${scope}. Recommended prices are used. Products that share a SKU with one you already have are linked instead of duplicated.\n\nStay on this screen while products upload — don’t refresh or close the tab.`,
      confirmLabel: "Import all",
      confirmVariant: "default",
      onConfirm: () => {
        if (adoptLockRef.current) return;
        adoptLockRef.current = true;
        void (async () => {
          setAdopting(true);
          setActionPhase("importing");
          setImportProgress({
            phase: "queued",
            processed: 0,
            total: Math.max(known ?? 1, 1),
            percent: 2,
            message: "Loading the full catalog…",
          });
          try {
            let rows: GlobalProductRecord[];
            if (selectedPackId) {
              const pack = await fetchGlobalCatalogPack(selectedPackId, {
                onlyNotImported: true,
              });
              rows = pack.products;
            } else {
              rows = await fetchAllGlobalCatalogProducts(
                {
                  categoryId: selectedCategoryId,
                  q: debouncedSearch || undefined,
                  onlyNotImported: true,
                },
                {
                  pageSize: 200,
                  onProgress: (loaded, total) => {
                    setImportProgress({
                      phase: "queued",
                      processed: 0,
                      total: Math.max(total, 1),
                      percent: 2,
                      message: `Loading ${loaded.toLocaleString()} of ${total.toLocaleString()}…`,
                    });
                  },
                },
              );
            }
            const lines = linesForProducts(rows);
            if (lines.length === 0) {
              toast.message("Everything in this view is already in your shop.");
              setActionPhase("ready");
              return;
            }
            setImportProgress({
              phase: "importing",
              processed: 0,
              total: lines.length,
              percent: 4,
              message: "Importing…",
            });
            const result = await globalCatalogAdopt(defaultBranchId, lines, {
              // A chemist imports into the therapeutic tree it already has. Unmatched rows stay
              // uncategorized for the bulk setter instead of refilling three coarse buckets.
              createMissingCategories: pharmacyStore ? createMissingCategories : true,
              packId: selectedPackId,
              onProgress: setImportProgress,
            });
            const importedNew = result.lines.filter(
              (l) => l.status === "imported",
            ).length;
            const mergedCount = result.lines.filter(
              (l) => l.status === "merged",
            ).length;
            notifyMedicinesAdded(result.lines);
            if (importedNew === 0 && mergedCount === 0) {
              toast.error("No products were imported.");
              setActionPhase("ready");
              return;
            }
            setImportProgress({
              phase: "finishing",
              processed: lines.length,
              total: Math.max(lines.length, 1),
              percent: 100,
              message: "Import complete",
            });
            setActionPhase("done");
            toast.success(
              mergedCount > 0
                ? `Imported ${importedNew.toLocaleString()} · linked ${mergedCount.toLocaleString()} to existing`
                : `Imported ${result.importedCount.toLocaleString()} products`,
            );
            if (result.skippedCount > 0) {
              toast.info(`${result.skippedCount.toLocaleString()} skipped`);
            }
            setSelected(new Map());
            setSkippedProductIds(new Set());
            setLineOverrides(new Map());
            try {
              await loadTenantCategories();
            } catch {
              /* ignore */
            }
            void fetchProducts({
              reset: true,
              page: 0,
              categoryId: selectedCategoryId,
              packId: selectedPackId,
            });
          } catch (e) {
            setActionPhase("ready");
            if (!(e instanceof ApiRequestError)) {
              toast.error(e instanceof Error ? e.message : "Import failed");
            }
          } finally {
            adoptLockRef.current = false;
            setAdopting(false);
            setImportProgress(null);
          }
        })();
      },
    });
  };

  const handleAdopt = async () => {
    if (adoptLockRef.current) return;
    if (!defaultBranchId) {
      toast.error("No branch selected");
      return;
    }
    adoptLockRef.current = true;
    setAdopting(true);
    try {
      const lines = buildLines();
      const preview =
        previewResult ??
        (await previewGlobalCatalogAdopt(lines, { createMissingCategories, includeVariants }));
      const hasErrors = preview.lines.some((l) => l.status.startsWith("error"));
      const readyCount = preview.lines.filter((l) =>
        isImportableAdoptStatus(l.status),
      ).length;
      if (hasErrors) {
        toast.error("Preview has errors. Fix or remove those products.");
        setPreviewResult(preview);
        return;
      }
      if (unresolvedConflictCount > 0) {
        toast.error(
          "Resolve SKU conflicts (skip, rename, or merge) before importing.",
        );
        setPreviewResult(preview);
        return;
      }
      if (readyCount === 0) {
        toast.error("No products are ready to import.");
        setPreviewResult(preview);
        return;
      }
      const stillUnresolved = preview.lines.filter((line) =>
        isUnresolvedSkuConflict(
          line.status,
          lineOverrides.get(line.globalProductId)?.onSkuConflict,
          skippedProductIds.has(line.globalProductId),
        ),
      ).length;
      if (stillUnresolved > 0) {
        toast.error(
          "Resolve SKU conflicts (skip, rename, or merge) before importing.",
        );
        setPreviewResult(preview);
        return;
      }

      setImportProgress({
        phase: "importing",
        processed: 0,
        total: Math.max(lines.length, 1),
        percent: 4,
        message: "Importing…",
      });

      const result = await globalCatalogAdopt(defaultBranchId, lines, {
        createMissingCategories,
        includeVariants,
        packId: selectedPackId,
        onProgress: setImportProgress,
      });
      const importedNew = result.lines.filter(
        (l) => l.status === "imported",
      ).length;
      const mergedCount = result.lines.filter(
        (l) => l.status === "merged",
      ).length;
            notifyMedicinesAdded(result.lines);
      const skuSkipped = result.lines.filter(
        (l) => l.status === "skip_sku_conflict",
      ).length;
      if (importedNew === 0 && mergedCount === 0) {
        toast.error(
          skuSkipped > 0
            ? "Import blocked by SKU conflicts — use skip, rename, or merge in the review dialog."
            : "No products were imported.",
        );
        setPreviewResult(result);
        return;
      }
      setImportProgress({
        phase: "finishing",
        processed: lines.length,
        total: Math.max(lines.length, 1),
        percent: 100,
        message: "Import complete",
      });
      setActionPhase("done");
      await new Promise((resolve) => window.setTimeout(resolve, 650));
      toast.success(
        mergedCount > 0
          ? `Imported ${importedNew} · linked ${mergedCount} to existing`
          : `Imported ${result.importedCount} products`,
      );
      if (result.skippedCount > 0) {
        toast.info(`${result.skippedCount} skipped`);
      }
      setReviewOpen(false);
      setSelected(new Map());
      setSkippedProductIds(new Set());
      setLineOverrides(new Map());
      try {
        await loadTenantCategories();
      } catch {
        /* ignore */
      }
      if (fromOnboarding) {
        toast.message(
          `${importedNew + mergedCount} products ready in your catalog`,
        );
        router.replace(
          isButcheryOnlyBusiness(business)
            ? APP_ROUTES.butcher
            : APP_ROUTES.business,
        );
        return;
      }
      void fetchProducts({
        reset: true,
        page: 0,
        categoryId: selectedCategoryId,
        packId: selectedPackId,
      });
    } catch (e) {
      if (!(e instanceof ApiRequestError)) {
        toast.error("Adopt failed");
      }
    } finally {
      adoptLockRef.current = false;
      setAdopting(false);
      setImportProgress(null);
    }
  };

  const handleReplaceWithPack = async () => {
    if (!canAdopt || !selectedPackId || !defaultBranchId || replacing) return;
    const packName =
      orderedPacks.find((p) => p.id === selectedPackId)?.name ??
      "this starter pack";
    try {
      const eligibility = await previewGlobalCatalogReplace(selectedPackId);
      if (!eligibility.eligible) {
        toast.error(
          eligibility.blockReason || "Cannot replace catalogue for this shop.",
        );
        return;
      }
      showThemedConfirmToast({
        id: `catalog-replace-pack-${selectedPackId}`,
        title: `Replace catalogue with “${packName}”?`,
        description:
          `This soft-deletes ${eligibility.activeItemCount} current product(s) and imports ${eligibility.packProductCount} pack product(s). ` +
          `Only empty shops (no sales, no stock) can do this.`,
        confirmLabel: "Replace catalogue",
        onConfirm: async () => {
          setReplacing(true);
          try {
            const result = await replaceGlobalCatalog(
              defaultBranchId,
              selectedPackId,
            );
            toast.success(
              `Replaced catalogue: removed ${result.softDeletedCount}, imported ${result.adopt.importedCount}`,
            );
            if (result.adopt.skippedCount > 0) {
              toast.info(`${result.adopt.skippedCount} pack products skipped`);
            }
            setSelected(new Map());
            void fetchProducts({
              reset: true,
              page: 0,
              categoryId: selectedCategoryId,
              packId: selectedPackId,
            });
          } catch (e) {
            if (!(e instanceof ApiRequestError)) {
              toast.error("Replace catalogue failed");
            }
          } finally {
            setReplacing(false);
          }
        },
      });
    } catch (e) {
      if (!(e instanceof ApiRequestError)) {
        toast.error("Replace catalogue failed");
      }
    }
  };

  const currency = business?.currency?.trim() || "KES";
  const isSearching = searchInput !== debouncedSearch;
  const showEmptyState = !initialLoading && products.length === 0;
  const catalogShellEmpty =
    showEmptyState &&
    isGlobalCatalogShellEmpty({
      meta,
      productCount: products.length,
      totalElements,
      search: debouncedSearch,
      categoryId: selectedCategoryId,
      packId: selectedPackId,
    });
  const loadedLabel =
    totalElements != null && totalElements > products.length
      ? `${products.length} of ${totalElements}`
      : `${products.length}`;

  const searchInputRef = useRef<HTMLInputElement>(null);

  const goCreateFromScratch = useCallback(() => {
    router.push(`${APP_ROUTES.products}?onboarding=create-product`);
  }, [router]);

  const goSuggestedPack = useCallback(() => {
    if (suggestedReadyPack) {
      setSelectedCategoryId(null);
      setSelectedPackId(suggestedReadyPack.id);
      return;
    }
    setSelectedPackId(null);
    setSelectedCategoryId(null);
  }, [suggestedReadyPack]);

  const goBrowseAll = useCallback(() => {
    setSelectedPackId(null);
    setSelectedCategoryId(null);
    setSearchInput("");
    window.requestAnimationFrame(() => searchInputRef.current?.focus());
  }, []);

  // Scan to add: the camera stays open and every barcode that matches one catalogue
  // product goes into the import; "Review & import" works as it always does.
  const selectedRef = useRef(selected);
  useEffect(() => {
    selectedRef.current = selected;
  }, [selected]);

  const { scanner: catalogScanner, openScanner: openCatalogScanner } =
    useCatalogScan({
      isSelected: (productId) => selectedRef.current.has(productId),
      onSelect: (product) =>
        setSelected((prev) => {
          if (prev.has(product.id)) return prev;
          const next = new Map(prev);
          next.set(product.id, product);
          return next;
        }),
      onShowMatches: (code) => {
        setSelectedPackId(null);
        setSelectedCategoryId(null);
        setSearchInput(code);
      },
      onOpenShopItem: (itemId) =>
        router.push(
          `${APP_ROUTES.products}?product=${encodeURIComponent(itemId)}`,
        ),
      onCreateNew: (code) =>
        router.push(
          `${APP_ROUTES.products}?onboarding=create-product&barcode=${encodeURIComponent(code)}`,
        ),
    });

  // "Scan to add" on the Products page lands here with the camera already on.
  const scanOnOpen = searchParams.get("scan") === "1";
  const scanOpenedFromUrlRef = useRef(false);
  useEffect(() => {
    if (!scanOnOpen || !canAdopt) return;
    const timer = window.setTimeout(() => {
      if (scanOpenedFromUrlRef.current) return;
      scanOpenedFromUrlRef.current = true;
      openCatalogScanner();
      const rest = new URLSearchParams(searchParams.toString());
      rest.delete("scan");
      const query = rest.toString();
      router.replace(
        query
          ? `${APP_ROUTES.productsCatalog}?${query}`
          : APP_ROUTES.productsCatalog,
      );
    }, 0);
    return () => window.clearTimeout(timer);
  }, [scanOnOpen, canAdopt, openCatalogScanner, router, searchParams]);

  const onboardingToastRef = useRef(false);
  useEffect(() => {
    if (!fromOnboarding) return;
    if (initialLoading) return;
    if (onboardingToastRef.current) return;
    if (catalogShellEmpty) {
      onboardingToastRef.current = true;
      toast.message(
        "No starter products for your country yet — add products manually or check back soon.",
      );
      return;
    }
    // Wait for pack auto-pick before toasting so the message matches the pack.
    if (!selectedPack && readyPacks.length > 0) return;
    onboardingToastRef.current = true;
    if (selectedPack) {
      toast.message(
        `${selectedPack.name} is ready — all items are selected to sell. Review prices, then import.`,
      );
      return;
    }
    toast.message(
      "Pick a starter pack to import ready-made products, or select items below.",
    );
  }, [
    fromOnboarding,
    initialLoading,
    catalogShellEmpty,
    selectedPack,
    readyPacks.length,
  ]);

  return (
    <div className="absolute inset-0 z-0 flex min-h-0 flex-col overflow-hidden max-lg:bg-[#f4f7f5] 2xl:static 2xl:h-full 2xl:overflow-visible">
      <header
        className={cn(
          salesSurface,
          "shrink-0 items-center justify-between rounded-none ring-0 sm:mx-2 sm:mt-2 sm:rounded-2xl lg:mx-3 lg:mt-3",
          "flex px-3 py-2",
        )}
      >
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => router.push("/products")}
            className={cn(salesToolBtnClass(), "size-8 justify-center px-0")}
            aria-label="Back to products"
          >
            <ArrowLeft className="size-3.5" />
          </button>
          <div>
            <h1 className={cn("text-sm font-semibold", salesInk)}>
              {fromOnboarding
                ? "Import products we already have"
                : "Stock your shelves"}
            </h1>
            <p className="text-xs text-muted-foreground">
              {fromOnboarding ? (
                <>
                  These are ready-made products with barcodes and prices.
                  Everything in the pack is selected to sell — uncheck anything
                  you don&apos;t carry, then press{" "}
                  <span className="font-medium text-foreground">
                    Review &amp; import
                  </span>
                  .
                </>
              ) : (
                <>
                  Import ready-made products with barcodes and prices, then
                  press{" "}
                  <span className="font-medium text-foreground">
                    Review &amp; import
                  </span>
                  .
                </>
              )}
            </p>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px] text-muted-foreground/80">
              <ActiveScopeSubtitle className="text-[11px]" />
              {meta?.catalogName ? (
                <span>
                  · {meta.catalogName}
                  {meta.catalogCode ? (
                    <span className="ml-1 font-mono opacity-80">
                      ({meta.catalogCode})
                    </span>
                  ) : null}
                </span>
              ) : null}
              {!initialLoading && products.length > 0 ? (
                <span className="tabular-nums opacity-70">
                  · {loadedLabel} shown
                </span>
              ) : null}
              {syncing ? (
                <span className="inline-flex items-center gap-1 text-primary/80">
                  <span className="size-1.5 animate-pulse rounded-full bg-primary" />
                  Updating…
                </span>
              ) : null}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {selected.size > 0 && (
            <span className="text-xs text-muted-foreground">
              {selected.size} selected
            </span>
          )}
          <Button
            size="sm"
            variant="ghost"
            className={cn(salesToolBtnClass(), "h-8 gap-1.5")}
            onClick={goCreateFromScratch}
          >
            <PenLine className="size-3.5" />
            <span className="hidden sm:inline">Add your own product</span>
            <span className="sm:hidden">Add own</span>
          </Button>
          {selectedPackId && canAdopt ? (
            <Button
              size="sm"
              variant="ghost"
              className={cn(salesToolBtnClass(), "h-8")}
              disabled={replacing || !defaultBranchId || selectedPackEmpty}
              title={
                selectedPackEmpty
                  ? "This pack has no products yet"
                  : "Replace your catalogue with this pack (empty shops only)"
              }
              onClick={() => void handleReplaceWithPack()}
            >
              {replacing ? (
                <Loader2 className="mr-1.5 size-4 animate-spin" />
              ) : (
                <PackagePlus className="mr-1.5 size-4" />
              )}
              Replace with pack
            </Button>
          ) : null}
          {canAdopt ? (
            <Button
              size="sm"
              variant="ghost"
              className={cn(salesToolBtnClass(), "h-8")}
              disabled={!defaultBranchId}
              title="Apply the latest catalog prices or images to items you already import"
              onClick={handleRefreshEntry}
            >
              Refresh from template
            </Button>
          ) : null}
          <Button
            size="sm"
            disabled={
              selectedImportable.length === 0 ||
              !canAdopt ||
              reviewOpen ||
              previewLoading ||
              adopting
            }
            aria-busy={reviewOpen || previewLoading}
            title={
              selectedImportable.length === 0
                ? "Select products below to enable import"
                : undefined
            }
            className={cn(
              "relative h-8 overflow-hidden rounded-xl bg-[var(--catalog-primary,#0f766e)] text-white hover:bg-[color-mix(in_srgb,var(--catalog-primary,#0f766e)_88%,#000)]",
              (reviewOpen || previewLoading) && "disabled:opacity-100",
            )}
            onClick={handlePreview}
          >
            {reviewOpen || previewLoading ? (
              <span
                className="catalog-btn-sheen pointer-events-none absolute inset-y-0 left-0 w-2/5 bg-white/25"
                aria-hidden
              />
            ) : null}
            {reviewOpen || previewLoading ? (
              <Loader2 className="relative mr-1.5 size-4 animate-spin" aria-hidden />
            ) : (
              <ShoppingCart className="mr-1.5 size-4" />
            )}
            {reviewOpen || previewLoading ? "Reviewing…" : "Review & import"}
            {!reviewOpen && !previewLoading && selectedImportable.length > 0
              ? ` (${selectedImportable.length.toLocaleString("en-KE")})`
              : ""}
          </Button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 gap-2 px-2 pb-2 lg:gap-3 lg:px-3 lg:pb-3">
        <aside
          className={cn(
            salesSurface,
            "hidden w-72 shrink-0 flex-col overflow-hidden lg:flex",
          )}
        >
          <div className="flex-1 overflow-auto p-3">
            <div className="mb-4">
              <h3 className="mb-1 flex items-center gap-1.5 text-xs font-semibold tracking-[-0.02em] text-muted-foreground">
                <Package className="size-3.5" /> Starter packs
              </h3>
              <p className="mb-2 text-[11px] leading-snug text-muted-foreground">
                Bundles of products shops like yours already sell. Open one to
                import them in a click.
              </p>
              <div className="space-y-1">
                {visibleReadyPacks.map((pack) => {
                  const recommended =
                    !!pack.storeKitId &&
                    storeTypes.some((t) => t === pack.storeKitId);
                  const active = selectedPackId === pack.id;
                  return (
                    <button
                      key={pack.id}
                      type="button"
                      onClick={() => {
                        setSelectedCategoryId(null);
                        setSelectedPackId(
                          pack.id === selectedPackId ? null : pack.id,
                        );
                      }}
                      className={cn(
                        "flex w-full items-start gap-2 rounded-none border px-2.5 py-2 text-left transition-colors",
                        active
                          ? "border-[var(--catalog-primary,#0f766e)] bg-white text-[var(--catalog-primary,#0f766e)] shadow-none"
                          : "border-transparent hover:border-border hover:bg-white",
                      )}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-medium">
                          {pack.name}
                        </span>
                        {recommended ? (
                          <span className="mt-0.5 inline-flex rounded-none border border-[var(--catalog-primary,#0f766e)] bg-white px-1.5 py-px text-[10px] font-medium text-[var(--catalog-primary,#0f766e)]">
                            Matches your shop
                          </span>
                        ) : null}
                      </span>
                      <span
                        className={cn(
                          "shrink-0 rounded-none border px-1.5 py-0.5 text-[10px] tabular-nums",
                          active
                            ? "border-[var(--catalog-primary,#0f766e)] bg-white text-[var(--catalog-primary,#0f766e)]"
                            : "border-border bg-white text-muted-foreground",
                        )}
                      >
                        {pack.productCount}
                      </span>
                    </button>
                  );
                })}
              </div>
              {visibleComingSoonPacks.length > 0 ? (
                <div className="mt-3 space-y-1">
                  <p className="px-1 text-[10px] font-semibold tracking-[-0.02em] text-muted-foreground/70">
                    Coming soon
                  </p>
                  {visibleComingSoonPacks.map((pack) => {
                    const active = selectedPackId === pack.id;
                    return (
                      <button
                        key={pack.id}
                        type="button"
                        onClick={() => {
                          setSelectedCategoryId(null);
                          setSelectedPackId(
                            pack.id === selectedPackId ? null : pack.id,
                          );
                        }}
                        className={cn(
                          "flex w-full items-center justify-between rounded-none px-2.5 py-1.5 text-left text-xs text-muted-foreground transition-colors",
                          active
                            ? "border border-[var(--catalog-primary,#0f766e)] bg-white text-[var(--catalog-primary,#0f766e)]"
                            : "hover:bg-white",
                        )}
                      >
                        <span className="truncate">{pack.name}</span>
                        <span className="shrink-0 text-[10px] opacity-70">
                          0
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>

            <div className="my-3 border-t" />

            <div>
              <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold tracking-[-0.02em] text-muted-foreground">
                <BookOpen className="size-3.5" /> Browse by category
              </h3>
              <div className="space-y-1">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedPackId(null);
                    setSelectedCategoryId(null);
                  }}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-none px-2.5 py-1.5 text-left text-xs transition-colors",
                    selectedCategoryId === null && selectedPackId === null
                      ? "border border-[var(--catalog-primary,#0f766e)] bg-white font-medium text-[var(--catalog-primary,#0f766e)]"
                      : "hover:bg-white",
                  )}
                >
                  <Store className="size-3.5" /> All products
                </button>
                {categoryNavNodes.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setSelectedPackId(null);
                      setSelectedCategoryId(
                        cat.id === selectedCategoryId ? null : cat.id,
                      );
                    }}
                    style={{ paddingLeft: `${0.625 + cat.depth * 0.75}rem` }}
                    className={cn(
                      "w-full rounded-none py-1.5 pr-2.5 text-left text-xs transition-colors",
                      selectedCategoryId === cat.id
                        ? "border border-[var(--catalog-primary,#0f766e)] bg-white font-medium text-[var(--catalog-primary,#0f766e)]"
                        : "hover:bg-white",
                      cat.depth > 0 && "text-muted-foreground",
                    )}
                  >
                    {cat.name}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </aside>

        <main className={cn(salesSurface, "flex min-w-0 flex-1 flex-col overflow-hidden")}>
          <div className="flex shrink-0 flex-col gap-2 border-b border-black/[0.05] p-2.5">
            {/* Phone-only pack rail — the desktop aside (starter packs) is
                hidden below `lg`, so phones need their own pack navigation. */}
            {visibleReadyPacks.length > 0 ? (
              <div className="-mx-2.5 flex gap-1.5 overflow-x-auto px-2.5 pb-0.5 lg:hidden [scrollbar-width:none]">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedPackId(null);
                    setSelectedCategoryId(null);
                  }}
                  className={cn(
                    "shrink-0 whitespace-nowrap rounded-full border px-3 py-2 text-xs transition-colors",
                    selectedPackId === null && selectedCategoryId === null
                      ? "border-[var(--catalog-primary,#0f766e)] bg-[color-mix(in_srgb,var(--catalog-primary,#0f766e)_8%,white)] font-medium text-[var(--catalog-primary,#0f766e)]"
                      : cn("border-transparent bg-white ring-1 ring-black/[0.05]", salesMute),
                  )}
                >
                  All products
                </button>
                {visibleReadyPacks.map((pack) => {
                  const active = selectedPackId === pack.id;
                  return (
                    <button
                      key={pack.id}
                      type="button"
                      onClick={() => {
                        setSelectedCategoryId(null);
                        setSelectedPackId(
                          pack.id === selectedPackId ? null : pack.id,
                        );
                      }}
                      className={cn(
                        "flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-2 text-xs transition-colors",
                        active
                          ? "border-[var(--catalog-primary,#0f766e)] bg-[color-mix(in_srgb,var(--catalog-primary,#0f766e)_8%,white)] font-medium text-[var(--catalog-primary,#0f766e)]"
                          : cn("border-transparent bg-white ring-1 ring-black/[0.05]", salesMute),
                      )}
                    >
                      {pack.name}
                      <span className="tabular-nums opacity-70">
                        {pack.productCount}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : null}
            {selectedPack || selectedCategoryId ? (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-muted-foreground">Viewing</span>
                <span className="inline-flex items-center gap-1.5 rounded-xl bg-[color-mix(in_srgb,var(--catalog-primary,#0f766e)_8%,white)] px-2.5 py-1 font-medium ring-1 ring-black/[0.05]">
                  {selectedPack ? (
                    <>
                      <Package className="size-3.5 text-primary" />
                      {selectedPack.name}
                      {selectedPackEmpty ? (
                        <span className="rounded bg-amber-500/15 px-1.5 py-px text-[10px] font-medium text-amber-800 dark:text-amber-200">
                          Empty
                        </span>
                      ) : (
                        <span className="tabular-nums text-muted-foreground">
                          {selectedPack.productCount}
                        </span>
                      )}
                    </>
                  ) : (
                    <>
                      <BookOpen className="size-3.5 text-primary" />
                      {meta?.categories.find((c) => c.id === selectedCategoryId)
                        ?.name ?? "Category"}
                    </>
                  )}
                </span>
                <button
                  type="button"
                  className="text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                  onClick={() => {
                    setSelectedPackId(null);
                    setSelectedCategoryId(null);
                  }}
                >
                  Clear filter
                </button>
              </div>
            ) : null}
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search
                  className={cn(
                    "absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground transition-opacity",
                    isSearching && "opacity-40",
                  )}
                />
                <Input
                  ref={searchInputRef}
                  placeholder="Search by name, SKU, brand, or barcode..."
                  className={cn("pl-9", canAdopt && "pr-10")}
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                />
                {isSearching ? (
                  <Loader2
                    className={cn(
                      "absolute top-1/2 size-4 -translate-y-1/2 animate-spin text-muted-foreground",
                      canAdopt ? "right-10" : "right-2.5",
                    )}
                  />
                ) : null}
                {canAdopt ? (
                  <button
                    type="button"
                    onClick={openCatalogScanner}
                    aria-label="Scan barcodes to add products"
                    title="Scan barcodes to add products"
                    className="absolute right-1 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 max-sm:size-8"
                  >
                    <ScanBarcode className="size-4" aria-hidden />
                  </button>
                ) : null}
              </div>
              <label className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  checked={hideImported}
                  onChange={(e) => setHideImported(e.target.checked)}
                  className="size-4 rounded border"
                />
                Hide items you already have
              </label>
              {selectedImportable.length > 0 && shopDepartments.length > 0 ? (
                <label className="hidden shrink-0 items-center gap-1.5 sm:flex">
                  <span className="sr-only">Set category for selected products</span>
                  <select
                    className="h-8 max-w-[12rem] rounded-lg border border-input bg-background px-2 text-xs"
                    value=""
                    onChange={(event) => {
                      const categoryId = event.target.value;
                      if (!categoryId) return;
                      applyBulkDefaults({
                        categoryId:
                          categoryId === "__uncategorized__" ? "" : categoryId,
                      });
                    }}
                    title={`Set a counter category for the ${selectedImportable.length} selected products`}
                  >
                    <option value="">
                      Set category for {selectedImportable.length}…
                    </option>
                    <option value="__uncategorized__">Uncategorized</option>
                    {shopDepartments.map((department) => (
                      <option key={department.id} value={department.id}>
                        {"\u00a0".repeat(department.depth * 2)}
                        {department.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              {selected.size > 0 && (
                <Button variant="ghost" size="sm" onClick={clearSelection}>
                  Clear
                </Button>
              )}
              <Button
                size="sm"
                disabled={
                  !canAdopt ||
                  adopting ||
                  initialLoading ||
                  (hideImported && (totalElements ?? 0) === 0 && products.length === 0)
                }
                aria-busy={adopting}
                title="Import every product in this view that is not already in your shop"
                className={cn(
                  "relative h-8 overflow-hidden rounded-xl bg-[var(--catalog-primary,#0f766e)] text-white hover:bg-[color-mix(in_srgb,var(--catalog-primary,#0f766e)_88%,#000)]",
                  adopting && "disabled:opacity-100",
                )}
                onClick={handleImportAll}
              >
                {adopting ? (
                  <span
                    className="catalog-btn-sheen pointer-events-none absolute inset-y-0 left-0 w-2/5 bg-white/25"
                    aria-hidden
                  />
                ) : null}
                {adopting ? (
                  <Loader2 className="relative mr-1.5 size-3.5 animate-spin" aria-hidden />
                ) : null}
                {adopting ? "Importing…" : "Import all"}
                {!adopting && hideImported && totalElements != null && !selectedPackId
                  ? ` (${totalElements.toLocaleString()})`
                  : ""}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className={cn(salesToolBtnClass(), "h-8")}
                disabled={products.every((p) => p.alreadyImported)}
                onClick={selectAllVisible}
              >
                {fromOnboarding ? "Select all to sell" : "Select all"}
              </Button>
            </div>
          </div>

          <div
            ref={scrollRef}
            className="relative flex-1 overflow-auto scroll-smooth"
          >
            {packLoad && packLoading ? (
              <CatalogShelfLoader
                loaded={packLoad.loaded}
                total={packLoad.total}
                done={packLoad.done}
                startedAt={packLoad.startedAt}
                noun={storeTypes.includes("pharmacy") ? "medicines" : "products"}
                selectedCount={selectedImportable.length}
                selectableCount={products.filter((p) => !p.alreadyImported).length}
                aisles={packAisles}
                onToggleAisle={fromOnboarding ? toggleAisle : undefined}
              />
            ) : null}
            {/* Desktop/tablet: the spreadsheet grid. Its 7 columns need a
                horizontal scroll on laptops, so it lives in `overflow-x-auto`. */}
            <div className="hidden lg:block">
              <div className="overflow-x-auto">
                <div className="min-w-[44rem]">
                  <CatalogImportSheet
                    products={shownProducts}
                    selectedIds={new Set(selected.keys())}
                    overrides={lineOverrides}
                    categoryName={(categoryId) =>
                      meta?.categories.find((c) => c.id === categoryId)?.name ?? "—"
                    }
                    departments={shopDepartments}
                    suggestedDepartmentId={(product) => {
                      const globalCategory = meta?.categories.find(
                        (category) => category.id === product.globalCategoryId,
                      );
                      const slug = globalCategory?.tenantCategorySlugHint?.trim();
                      if (!slug) return undefined;
                      return tenantCategories.find(
                        (category) => category.slug === slug,
                      )?.id;
                    }}
                    currency={currency}
                    imageSrc={globalCatalogImageSrc}
                    onToggle={toggleProduct}
                    onEdit={updateOverride}
                    onOpenOwned={(itemId) =>
                      router.push(`/products?product=${itemId}`)
                    }
                    loading={initialLoading}
                  />
                </div>
              </div>
            </div>

            {/* Phone: the grid is unusable at ~390px — one card per product. */}
            <div className="lg:hidden">
              <CatalogMobileCards
                products={shownProducts}
                selectedIds={new Set(selected.keys())}
                overrides={lineOverrides}
                categoryName={(categoryId) =>
                  meta?.categories.find((c) => c.id === categoryId)?.name ?? "—"
                }
                departments={shopDepartments}
                suggestedDepartmentId={suggestedDepartmentId}
                currency={currency}
                imageSrc={globalCatalogImageSrc}
                onToggle={toggleProduct}
                onEdit={updateOverride}
                onOpenOwned={(itemId) =>
                  router.push(`/products?product=${itemId}`)
                }
                loading={initialLoading}
              />
            </div>

            {showEmptyState ? (
              <div className="flex flex-col items-center justify-center px-4 py-12 sm:px-6 sm:py-16">
                {catalogShellEmpty ? (
                  <div className="w-full text-center">
                    <GlobalCatalogBuildPaths
                      suggestedPackName={suggestedReadyPack?.name}
                      onScratch={goCreateFromScratch}
                      onPack={goSuggestedPack}
                      onBrowse={goBrowseAll}
                    />
                    <p className="mt-6 text-[11px] text-muted-foreground">
                      {meta?.catalogName
                        ? `${meta.catalogName} is still light on templates`
                        : "Regional templates are still landing"}
                      — creating from scratch always works.
                    </p>
                  </div>
                ) : selectedPackEmpty ? (
                  <div className="w-full max-w-2xl text-center">
                    <p className="text-sm font-semibold">
                      {selectedPack?.name ?? "This pack"} isn’t stocked yet
                    </p>
                    <p className="mx-auto mt-1 max-w-md text-xs text-muted-foreground">
                      Products for this pack are on the way. Meanwhile, add your
                      own product or pick another pack.
                    </p>
                    <div className="mt-6">
                      <GlobalCatalogBuildPaths
                        compact
                        suggestedPackName={suggestedReadyPack?.name}
                        onScratch={goCreateFromScratch}
                        onPack={goSuggestedPack}
                        onBrowse={goBrowseAll}
                      />
                    </div>
                  </div>
                ) : debouncedSearch ? (
                  <div className="w-full max-w-lg text-center">
                    <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-none border bg-white">
                      <Search className="size-5 text-muted-foreground" />
                    </div>
                    <p className="text-sm font-semibold">
                      No luck for &ldquo;{debouncedSearch}&rdquo;
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Not every product is in the catalog yet. Add it yourself,
                      or try a different search.
                    </p>
                    <div className="mt-5">
                      <GlobalCatalogBuildPaths
                        compact
                        suggestedPackName={suggestedReadyPack?.name}
                        onScratch={goCreateFromScratch}
                        onPack={goSuggestedPack}
                        onBrowse={() => {
                          setSearchInput("");
                          goBrowseAll();
                        }}
                      />
                    </div>
                  </div>
                ) : hideImported ? (
                  <div className="w-full max-w-lg text-center">
                    <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-none border bg-white">
                      <Package className="size-5 text-muted-foreground" />
                    </div>
                    <p className="text-sm font-semibold">
                      Everything here is already on your shelves
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Nice progress. Show what you&apos;ve imported, try another
                      pack, or add a new product.
                    </p>
                    <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setHideImported(false)}
                      >
                        Show imported products
                      </Button>
                      <Button
                        size="sm"
                        className="gap-1.5"
                        onClick={goCreateFromScratch}
                      >
                        <PenLine className="size-3.5" />
                        Add from scratch
                      </Button>
                      {suggestedReadyPack &&
                      suggestedReadyPack.id !== selectedPackId ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={goSuggestedPack}
                        >
                          Try {suggestedReadyPack.name}
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ) : (
                  <GlobalCatalogBuildPaths
                    suggestedPackName={suggestedReadyPack?.name}
                    onScratch={goCreateFromScratch}
                    onPack={goSuggestedPack}
                    onBrowse={goBrowseAll}
                  />
                )}
              </div>
            ) : null}

            {loadingMore ? <GlobalCatalogLoadMoreSkeleton rows={5} /> : null}

            {selectedPackId && !initialLoading && shownProducts.length < products.length ? (
              <div
                ref={packSentinelRef}
                className="flex min-h-16 items-center justify-center py-4 text-xs text-muted-foreground"
              >
                Showing {shownProducts.length.toLocaleString()} of {products.length.toLocaleString()}. Scroll for more.
              </div>
            ) : null}

            {!initialLoading && hasMore && !selectedPackId ? (
              <div
                ref={sentinelRef}
                className="flex min-h-16 items-center justify-center py-4"
                aria-live="polite"
              >
                {loadingMore ? (
                  <span className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Loader2 className="size-3.5 animate-spin" />
                    Loading more products…
                  </span>
                ) : (
                  <span className="sr-only">
                    More products load as you scroll
                  </span>
                )}
              </div>
            ) : null}

            {!initialLoading && !hasMore && products.length > 0 ? (
              <p className="pb-20 pt-2 text-center text-[11px] text-muted-foreground/50">
                You&apos;ve reached the end · {products.length} product
                {products.length === 1 ? "" : "s"}
              </p>
            ) : !showEmptyState && !initialLoading ? (
              <div className="h-16" aria-hidden />
            ) : null}
          </div>

          {(!showEmptyState && !initialLoading) ||
          actionPhase === "loading" ||
          actionPhase === "selecting" ||
          actionPhase === "importing" ||
          actionPhase === "done" ? (
            <>
              {importProgress &&
              (actionPhase === "importing" || actionPhase === "done") ? (
                <CatalogImportCeremony progress={importProgress} />
              ) : null}
              {!(
                importProgress &&
                (actionPhase === "importing" || actionPhase === "done")
              ) ? (
                <div className="pointer-events-none absolute inset-x-0 bottom-[calc(var(--shell-bottom-inset)+0.75rem)] z-20 flex justify-center px-3 xl:bottom-3">
                  {selected.size > 0 ||
                  actionPhase === "loading" ||
                  actionPhase === "selecting" ||
                  actionPhase === "reviewing" ||
                  actionPhase === "importing" ||
                  actionPhase === "done" ? (
                    <GlobalCatalogActionProgressBar
                      phase={actionPhase}
                      selectedCount={selectedImportable.length}
                      totalCount={
                        selectedPack && !selectedPackEmpty
                          ? Math.max(
                              selectedPack.productCount,
                              products.filter((p) => !p.alreadyImported).length,
                            )
                          : Math.max(
                              products.filter((p) => !p.alreadyImported).length,
                              selectedImportable.length,
                            )
                      }
                      importProgress={importProgress}
                      // Not while a pack is still arriving: reviewing then would quietly leave
                      // out everything that has not landed yet.
                      canImport={
                        selectedImportable.length > 0 &&
                        canAdopt &&
                        !(packLoading && packLoad != null && !packLoad.done)
                      }
                      onReview={handlePreview}
                      onClear={clearSelection}
                      className="motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2 motion-safe:duration-400"
                    />
                  ) : (
                    <div
                      className={cn(
                        salesSurface,
                        "pointer-events-auto flex max-w-xl items-center gap-2 px-2 py-1.5 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2 motion-safe:duration-400",
                      )}
                    >
                      <span className="hidden pl-2 text-[11px] text-muted-foreground sm:inline">
                        Can&apos;t find a product?
                      </span>
                      <Button
                        size="sm"
                        variant="outline"
                        className={cn(salesToolBtnClass(), "h-8 gap-1.5")}
                        onClick={goCreateFromScratch}
                      >
                        <PenLine className="size-3.5" />
                        Add your own
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className={cn(salesToolBtnClass(), "h-8 text-xs")}
                        onClick={goBrowseAll}
                      >
                        Clear filters
                      </Button>
                    </div>
                  )}
                </div>
              ) : null}
            </>
          ) : null}
        </main>
      </div>

      <Dialog open={refreshOpen} onOpenChange={setRefreshOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Refresh from template</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <p className="text-muted-foreground">
              Apply latest catalog recommendations to {selectedImported.length}{" "}
              product
              {selectedImported.length === 1 ? "" : "s"} already in your shop.
              Nothing changes until you confirm.
            </p>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                className="size-4 rounded border"
                checked={refreshSell}
                onChange={(e) => setRefreshSell(e.target.checked)}
              />
              Update selling prices
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                className="size-4 rounded border"
                checked={refreshBuy}
                onChange={(e) => setRefreshBuy(e.target.checked)}
              />
              Update buying prices
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                className="size-4 rounded border"
                checked={refreshImage}
                onChange={(e) => setRefreshImage(e.target.checked)}
              />
              Fill missing product images
            </label>
            {refreshImage ? (
              <label className="ml-6 flex items-center gap-2 text-muted-foreground">
                <input
                  type="checkbox"
                  className="size-4 rounded border"
                  checked={refreshForceImage}
                  onChange={(e) => setRefreshForceImage(e.target.checked)}
                />
                Replace existing images too
              </label>
            ) : null}
            <label className="flex items-center gap-2 text-muted-foreground">
              <input
                type="checkbox"
                className="size-4 rounded border"
                checked={skipCustomSell}
                onChange={(e) => setSkipCustomSell(e.target.checked)}
                disabled={!refreshSell}
              />
              Skip products with customized sell prices
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                variant="outline"
                onClick={() => setRefreshOpen(false)}
                disabled={refreshing}
              >
                Cancel
              </Button>
              <Button
                disabled={refreshing}
                onClick={() => void handleRefreshFromTemplate()}
              >
                {refreshing ? (
                  <Loader2 className="mr-1.5 size-4 animate-spin" />
                ) : null}
                Preview & apply
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {catalogScanner}

      <GlobalCatalogReviewImportDialog
        open={reviewOpen}
        onOpenChange={setReviewOpen}
        products={selectedImportable}
        branchName={
          branches.find((b) => b.id === defaultBranchId)?.name ??
          "default branch"
        }
        currency={meta?.currency}
        tenantCategories={tenantCategories}
        metaCategories={meta?.categories ?? []}
        lineOverrides={lineOverrides}
        skippedProductIds={skippedProductIds}
        previewResult={previewResult}
        previewLoading={previewLoading}
        readyImportCount={readyImportCount}
        createMissingCategories={createMissingCategories}
        onCreateMissingCategoriesChange={changeCreateMissingCategories}
        includeVariants={includeVariants}
        onIncludeVariantsChange={setIncludeVariants}
        adopting={adopting}
        importProgress={importProgress}
        canAdopt={canAdopt}
        unresolvedConflictCount={unresolvedConflictCount}
        unresolvedConflictLines={unresolvedConflictLines}
        duplicateImportLines={duplicateImportLines}
        nonImportableLines={nonImportableLines}
        skippablePreviewLines={skippablePreviewLines}
        onUpdateOverride={updateOverride}
        onApplyBulkDefaults={applyBulkDefaults}
        onMarkSkuConflictSkip={markSkuConflictSkip}
        onMarkSkuConflictRename={markSkuConflictRename}
        onMarkSkuConflictMerge={markSkuConflictMerge}
        onSkipProduct={skipSingleProduct}
        onUnskipProduct={unskipSingleProduct}
        onBulkSkipSkuConflicts={bulkSkipSkuConflicts}
        onBulkRenameSkuConflicts={bulkRenameSkuConflicts}
        onBulkMergeSkuConflicts={bulkMergeSkuConflicts}
        onBulkSkipDuplicates={bulkSkipDuplicates}
        onBulkSkipAllProblems={bulkSkipAllProblems}
        onBulkClearSkipped={bulkClearSkipped}
        onImport={handleAdopt}
        onViewExisting={(itemId) => router.push(`/products?product=${itemId}`)}
      />
    </div>
  );
}
