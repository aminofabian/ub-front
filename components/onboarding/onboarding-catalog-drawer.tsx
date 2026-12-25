"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { toast } from "sonner";

import type { OnboardingShelfLoad } from "@/components/onboarding/onboarding-catalog-loader";
import {
  OnboardingCatalogShelf,
  type CatalogParentFilter,
} from "@/components/onboarding/onboarding-catalog-shelf";
import {
  ApiRequestError,
  fetchCategories,
  fetchGlobalCatalogMeta,
  fetchGlobalCatalogPack,
  fetchGlobalCatalogPackSlice,
  fetchAllGlobalCatalogProducts,
  globalCatalogAdopt,
  previewGlobalCatalogAdopt,
  type CategoryRecord,
  type GlobalCatalogAdoptLine,
  type GlobalCatalogAdoptProgress,
  type GlobalCatalogMetaRecord,
  type GlobalProductRecord,
} from "@/lib/api";
import { selectIncomingShelfProducts } from "@/lib/catalog-shelf-load";
import { pickSuggestedOnboardingPack } from "@/lib/onboarding-suggested-pack";
import { suggestedTenantCategoryId } from "@/lib/category-suggestions";
import {
  adoptOpeningUnitCost,
  adoptShelfMoney,
} from "@/lib/global-catalog-adopt-money";
import { cn } from "@/lib/utils";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Mobile selection sheet state, owned by the provider so the back button can close it. */
  manifestOpen: boolean;
  onManifestOpenChange: (open: boolean) => void;
  /** Mirrors `importing` upward so the provider can block back-navigation mid-import. */
  importingRef?: { current: boolean };
  suggestedPackId?: string | null;
  storeTypes: readonly string[];
  openingBranchId: string;
  currency?: string | null;
  canAdopt: boolean;
  onSuccess: (importedCount: number) => void;
};

function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(id);
  }, [value, delayMs]);
  return debounced;
}

function buildAdoptLines(
  products: GlobalProductRecord[],
  webPublished: boolean,
  categoryIdFor: (product: GlobalProductRecord) => string | undefined,
): GlobalCatalogAdoptLine[] {
  return products.map((p) => ({
    globalProductId: p.id,
    sku: p.skuTemplate ?? undefined,
    categoryId: categoryIdFor(p),
    sellingPrice: adoptShelfMoney(p.recommendedSellingPrice),
    buyingPrice: adoptShelfMoney(p.recommendedBuyingPrice),
    openingUnitCost: adoptOpeningUnitCost(p.recommendedBuyingPrice),
    reorderLevel: p.defaultReorderLevel ?? undefined,
    reorderQty: p.defaultReorderQty ?? undefined,
    minStockLevel: p.defaultMinStockLevel ?? undefined,
    webPublished,
  }));
}

export function OnboardingCatalogDrawer({
  open,
  onOpenChange,
  manifestOpen,
  onManifestOpenChange,
  importingRef,
  suggestedPackId = null,
  storeTypes,
  openingBranchId,
  currency = "KES",
  canAdopt,
  onSuccess,
}: Props) {
  const [meta, setMeta] = useState<GlobalCatalogMetaRecord | null>(null);
  const [tenantCategories, setTenantCategories] = useState<CategoryRecord[]>([]);
  const [packProducts, setPackProducts] = useState<GlobalProductRecord[]>([]);
  const [packFilter, setPackFilter] = useState<{
    packId: string;
    packName: string;
  } | null>(null);
  const [parentFilter, setParentFilter] = useState<CatalogParentFilter>({
    kind: "all",
  });
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 250);
  const [browseProducts, setBrowseProducts] = useState<GlobalProductRecord[]>(
    [],
  );
  const [browseTotal, setBrowseTotal] = useState(0);
  const [selected, setSelected] = useState<Map<string, GlobalProductRecord>>(
    () => new Map(),
  );
  const [storefrontVisible, setStorefrontVisible] = useState(true);
  const [loadingMeta, setLoadingMeta] = useState(false);
  const [loadingShelf, setLoadingShelf] = useState(false);
  const [shelfLoad, setShelfLoad] = useState<OnboardingShelfLoad | null>(null);
  const [loadAnnouncement, setLoadAnnouncement] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] =
    useState<GlobalCatalogAdoptProgress | null>(null);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const importLockRef = useRef(false);
  /** Set when the person clears the shelf, so later pages do not tick themselves again. */
  const autoSelectPausedRef = useRef(false);
  /** Products the person unticked. Later pages must not put them back. */
  const optedOutIdsRef = useRef(new Set<string>());

  useEffect(() => {
    if (importingRef) {
      importingRef.current = importing;
    }
  }, [importing, importingRef]);

  // Reset / load when opened
  useEffect(() => {
    if (!open) {
      return;
    }
    let cancelled = false;
    importLockRef.current = false;
    autoSelectPausedRef.current = false;
    optedOutIdsRef.current = new Set();
    setSelected(new Map());
    setSearch("");
    setStorefrontVisible(true);
    setErrorMessage(null);
    setImportProgress(null);
    setImportNotice(null);
    onManifestOpenChange(false);
    setLoadingShelf(false);
    setPackProducts([]);
    setShelfLoad({ loaded: 0, total: 0, startedAt: Date.now() });
    setLoadAnnouncement(null);
    setLoadingMeta(true);

    void (async () => {
      try {
        const nextMeta = await fetchGlobalCatalogMeta();
        if (cancelled) return;
        setMeta(nextMeta);

        const preferred =
          (suggestedPackId
            ? nextMeta.packs.find((p) => p.id === suggestedPackId)
            : null) ?? pickSuggestedOnboardingPack(nextMeta.packs, storeTypes);

        if (!preferred) {
          setPackFilter(null);
          setPackProducts([]);
          setParentFilter({ kind: "all" });
          return;
        }

        setPackFilter({ packId: preferred.id, packName: preferred.name });
        setParentFilter({
          kind: "pack",
          packId: preferred.id,
          packName: preferred.name,
        });

        let offset = 0;
        let firstSlice = true;
        let failures = 0;
        let importableLoaded = 0;
        let completed = false;

        for (;;) {
          let slice: Awaited<
            ReturnType<typeof fetchGlobalCatalogPackSlice>
          >;
          try {
            slice = await fetchGlobalCatalogPackSlice(preferred.id, {
              offset,
              limit: firstSlice ? 100 : 500,
              onlyNotImported: true,
            });
          } catch (sliceError) {
            const missingSliceEndpoint =
              sliceError instanceof ApiRequestError &&
              [404, 405, 501].includes(sliceError.status);
            if (firstSlice && missingSliceEndpoint) {
              // A server without the slice endpoint still loads, just in one piece.
              try {
                const detail = await fetchGlobalCatalogPack(preferred.id, {
                  onlyNotImported: true,
                });
                if (cancelled) return;
                const importable = detail.products.filter(
                  (product) => !product.alreadyImported,
                );
                setPackProducts(importable);
                setSelected(new Map(importable.map((p) => [p.id, p])));
                importableLoaded = importable.length;
                completed = true;
                break;
              } catch {
                if (!cancelled) {
                  setPackProducts([]);
                  setErrorMessage(
                    "Could not load the starter shelf. Close this and try again.",
                  );
                }
                return;
              }
            }
            failures += 1;
            if (failures >= 3) {
              if (!cancelled) {
                setErrorMessage(
                  "Some of the starter shelf did not load. Close this and try again.",
                );
              }
              break;
            }
            await new Promise((resolve) =>
              window.setTimeout(resolve, 1500 * failures),
            );
            if (cancelled) return;
            continue;
          }

          if (cancelled) return;
          failures = 0;
          firstSlice = false;
          if (!slice.done && slice.nextOffset <= offset) {
            if (!cancelled) {
              setErrorMessage(
                "The starter shelf stopped loading. Close this and try again.",
              );
            }
            break;
          }
          offset = slice.nextOffset;

          const incoming = slice.products.filter(
            (product) => !product.alreadyImported,
          );
          importableLoaded += incoming.length;
          if (incoming.length > 0) {
            setPackProducts((prev) => [...prev, ...incoming]);
            if (!autoSelectPausedRef.current) {
              setSelected((prev) => {
                const next = selectIncomingShelfProducts(
                  prev,
                  incoming,
                  optedOutIdsRef.current,
                );
                return next ?? prev;
              });
            }
          }

          setShelfLoad((prev) => ({
            loaded: slice.nextOffset,
            total: slice.total,
            startedAt: prev?.startedAt ?? Date.now(),
          }));
          if (slice.done) {
            completed = true;
            break;
          }
        }

        if (completed) {
          const noun = storeTypes.includes("pharmacy") ? "medicines" : "products";
          setLoadAnnouncement(
            importableLoaded > 0
              ? `Your starter shelf is ready. ${importableLoaded.toLocaleString("en-KE")} ${noun} loaded. Choose the products you want to import.`
              : "Your starter shelf is ready.",
          );
        }
      } catch {
        if (!cancelled) {
          setMeta(null);
          setErrorMessage("Could not load the product catalogue.");
        }
      } finally {
        if (!cancelled) {
          setLoadingMeta(false);
          setShelfLoad(null);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, suggestedPackId, storeTypes, onManifestOpenChange]);

  // The shop's own categories decide where a product lands. A chemist's therapeutic tree is
  // what the generic suggestion looks up; a fetch failure only means no suggestion.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void fetchCategories()
      .then((rows) => {
        if (!cancelled) setTenantCategories(rows.filter((category) => category.active));
      })
      .catch(() => {
        if (!cancelled) setTenantCategories([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const isPharmacy = storeTypes.includes("pharmacy");

  // Browse products for All / category (+ search overrides pack view)
  useEffect(() => {
    if (!open || !meta) {
      return;
    }

    const usePackShelf =
      parentFilter.kind === "pack" && !debouncedSearch.trim();

    if (usePackShelf) {
      setBrowseProducts([]);
      setBrowseTotal(0);
      // The starter pack is still streaming in via loadingMeta. Do not clear the
      // progress it is feeding: this effect also runs when meta arrives, before
      // the first slice has had a chance to report back.
      if (!loadingMeta) {
        setShelfLoad(null);
      }
      setLoadingShelf(false);
      return;
    }

    let cancelled = false;
    const signal = { cancelled: false };
    autoSelectPausedRef.current = false;
    optedOutIdsRef.current = new Set();
    setLoadingShelf(true);
    setShelfLoad({ loaded: 0, total: 0, startedAt: Date.now() });
    setBrowseProducts([]);
    void (async () => {
      try {
        const products = await fetchAllGlobalCatalogProducts(
          {
            categoryId:
              parentFilter.kind === "category"
                ? parentFilter.categoryId
                : null,
            q: debouncedSearch.trim() || null,
            onlyNotImported: true,
          },
          {
            pageSize: 200,
            signal,
            onPage: (page, loaded, total) => {
              if (cancelled) return;
              setBrowseProducts((prev) => prev.concat(page));
              setBrowseTotal(total);
              setShelfLoad((prev) => ({
                loaded,
                total,
                startedAt: prev?.startedAt ?? Date.now(),
              }));
              if (autoSelectPausedRef.current) return;
              setSelected((prev) => {
                const next = selectIncomingShelfProducts(
                  prev,
                  page,
                  optedOutIdsRef.current,
                );
                return next ?? prev;
              });
            },
          },
        );
        if (cancelled) return;
        setBrowseProducts(products);
        setBrowseTotal(products.length);
        if (autoSelectPausedRef.current) return;
        setSelected((prev) => {
          const next = selectIncomingShelfProducts(
            prev,
            products,
            optedOutIdsRef.current,
          );
          return next ?? prev;
        });
      } catch {
        if (!cancelled) {
          setBrowseProducts([]);
          setBrowseTotal(0);
        }
      } finally {
        if (!cancelled) {
          setLoadingShelf(false);
          setShelfLoad(null);
        }
      }
    })();

    return () => {
      cancelled = true;
      signal.cancelled = true;
    };
  }, [open, meta, parentFilter, debouncedSearch, loadingMeta]);

  const shelfProducts = useMemo(() => {
    if (parentFilter.kind === "pack" && !debouncedSearch.trim()) {
      return packProducts;
    }
    return browseProducts;
  }, [parentFilter, debouncedSearch, packProducts, browseProducts]);

  const shelfSelectable = useMemo(
    () => shelfProducts.filter((p) => !p.alreadyImported),
    [shelfProducts],
  );

  const allShelfSelected =
    shelfSelectable.length > 0 &&
    shelfSelectable.every((p) => selected.has(p.id));

  const shelfCountLabel = useMemo(() => {
    const count =
      parentFilter.kind === "pack" && !debouncedSearch.trim()
        ? shelfProducts.length
        : browseTotal || shelfProducts.length;
    if (parentFilter.kind === "pack" && !debouncedSearch.trim()) {
      return `Shelf ${count}${packFilter ? ` · ${packFilter.packName}` : ""}`;
    }
    if (parentFilter.kind === "category") {
      const name =
        meta?.categories.find((c) => c.id === parentFilter.categoryId)?.name ??
        "Category";
      return `Shelf ${count} · ${name}`;
    }
    return `Shelf ${count}`;
  }, [
    parentFilter,
    debouncedSearch,
    shelfProducts.length,
    browseTotal,
    packFilter,
    meta,
  ]);

  const parentCategories = useMemo(() => {
    const all = [...(meta?.categories ?? [])].sort(
      (a, b) => a.position - b.position || a.name.localeCompare(b.name),
    );
    const roots = all.filter((c) => !c.parentId);
    return roots.length > 0 ? roots : all;
  }, [meta?.categories]);

  const toggleProduct = useCallback((product: GlobalProductRecord) => {
    if (product.alreadyImported) {
      return;
    }
    setSelected((prev) => {
      const next = new Map(prev);
      if (next.has(product.id)) {
        next.delete(product.id);
        optedOutIdsRef.current.add(product.id);
      } else {
        next.set(product.id, product);
        optedOutIdsRef.current.delete(product.id);
      }
      return next;
    });
  }, []);

  const removeSelected = useCallback((productId: string) => {
    optedOutIdsRef.current.add(productId);
    setSelected((prev) => {
      const next = new Map(prev);
      next.delete(productId);
      return next;
    });
  }, []);

  const clearSelected = useCallback(() => {
    autoSelectPausedRef.current = true;
    setSelected(new Map());
  }, []);

  const selectAllOnShelf = useCallback(() => {
    autoSelectPausedRef.current = false;
    setSelected((prev) => {
      const next = new Map(prev);
      for (const product of shelfSelectable) {
        optedOutIdsRef.current.delete(product.id);
        next.set(product.id, product);
      }
      return next;
    });
  }, [shelfSelectable]);

  const clearShelfSelection = useCallback(() => {
    autoSelectPausedRef.current = true;
    for (const product of shelfSelectable) {
      optedOutIdsRef.current.add(product.id);
    }
    setSelected((prev) => {
      if (shelfSelectable.length === 0) {
        return prev;
      }
      const drop = new Set(shelfSelectable.map((p) => p.id));
      const next = new Map(prev);
      for (const id of drop) {
        next.delete(id);
      }
      return next;
    });
  }, [shelfSelectable]);

  const handleImport = useCallback(async () => {
    if (importLockRef.current) return;
    if (!canAdopt || selected.size === 0 || !openingBranchId.trim()) {
      if (!openingBranchId.trim()) {
        setErrorMessage(
          "Your shop location is still setting up. Wait a moment, or go back and finish branch setup, then try again.",
        );
      }
      return;
    }

    importLockRef.current = true;
    const products = [...selected.values()];
    const lines = buildAdoptLines(products, storefrontVisible, (product) => {
      const hint = meta?.categories.find(
        (category) => category.id === product.globalCategoryId,
      )?.tenantCategorySlugHint;
      return suggestedTenantCategoryId(
        product.name,
        hint,
        tenantCategories,
        isPharmacy,
      );
    });
    // A chemist files into the therapeutic tree it already has. Unmatched rows are left for the
    // catalog page's bulk setter instead of being poured into three coarse catalog buckets.
    const createMissingCategories = !isPharmacy;
    setImporting(true);
    setErrorMessage(null);
    setImportNotice(null);
    setImportProgress({
      phase: "queued",
      processed: 0,
      total: Math.max(products.length, 1),
      percent: 2,
      message: "Checking selection…",
    });

    let holdBusy = false;
    try {
      const preview = await previewGlobalCatalogAdopt(lines, {
        createMissingCategories,
      });
      const blocking = preview.lines.filter(
        (line) =>
          line.status.startsWith("error_") ||
          line.status === "skip_sku_conflict",
      );
      // First-run shops: skip hard SKU conflicts; import ready lines.
      const readyIds = new Set(
        preview.lines
          .filter((line) => line.status === "ready")
          .map((line) => line.globalProductId),
      );
      const importLines = lines.filter((line) =>
        readyIds.has(line.globalProductId),
      );

      const dropped = lines.length - importLines.length;
      if (dropped > 0 && importLines.length > 0) {
        setImportNotice(
          `${dropped} product${dropped === 1 ? "" : "s"} skipped — already in your shop or has a SKU conflict.`,
        );
      }

      if (importLines.length === 0) {
        setErrorMessage(
          blocking.length > 0
            ? "These products could not be imported (SKU conflicts). Add products manually instead."
            : "Nothing ready to import.",
        );
        setImportProgress(null);
        return;
      }

      setImportProgress({
        phase: "importing",
        processed: 0,
        total: importLines.length,
        percent: 4,
        message: `Importing 0 of ${importLines.length}…`,
      });
      const result = await globalCatalogAdopt(openingBranchId, importLines, {
        createMissingCategories,
        packId: parentFilter.kind === "pack" ? packFilter?.packId : undefined,
        onProgress: (progress) => {
          setImportProgress(progress);
        },
      });

      const imported = result.importedCount;
      if (imported <= 0) {
        setErrorMessage("Import finished but no products were added.");
        setImportProgress(null);
        return;
      }

      toast.success(
        imported === 1
          ? "1 product added to your shop"
          : `${imported} products added to your shop`,
      );
      setImportProgress({
        phase: "finishing",
        processed: imported,
        total: Math.max(importLines.length, imported),
        percent: 100,
        message: `Imported ${imported} product${imported === 1 ? "" : "s"}`,
      });
      holdBusy = true;
      window.setTimeout(() => {
        onSuccess(imported);
        onOpenChange(false);
      }, 450);
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message.toLowerCase().includes("branch")
            ? "Choose a shop location first. Pick a branch, then import again."
            : error.message
          : "Could not import products. Try again.",
      );
      setImportProgress(null);
    } finally {
      if (!holdBusy) {
        importLockRef.current = false;
        setImporting(false);
      }
    }
  }, [
    canAdopt,
    selected,
    openingBranchId,
    storefrontVisible,
    parentFilter,
    packFilter,
    onSuccess,
    onOpenChange,
    meta?.categories,
    tenantCategories,
    isPharmacy,
  ]);

  // Focus the dialog on open and restore focus to the opener when it closes.
  useEffect(() => {
    if (!open) {
      return;
    }
    const previouslyFocused = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();
    return () => {
      previouslyFocused?.focus?.();
    };
  }, [open]);

  // Escape closes the drawer unless an import is in flight.
  useEffect(() => {
    if (!open) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !importing) {
        onOpenChange(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, importing, onOpenChange]);

  function handleDialogKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key !== "Tab") {
      return;
    }
    const el = dialogRef.current;
    if (!el) {
      return;
    }
    const focusable = el.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    );
    if (focusable.length === 0) {
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;
    if (event.shiftKey) {
      if (active === first || !el.contains(active)) {
        event.preventDefault();
        last.focus();
      }
    } else if (active === last || !el.contains(active)) {
      event.preventDefault();
      first.focus();
    }
  }

  if (!open) {
    return null;
  }

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      onKeyDown={handleDialogKeyDown}
      className={cn(
        "premium-portal fixed inset-0 z-[650] flex flex-col bg-[var(--op-bg)] focus:outline-none",
        "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-200",
      )}
      role="dialog"
      aria-modal="true"
      aria-label="Starter catalogue"
    >
      <OnboardingCatalogShelf
        currency={currency ?? "KES"}
        categories={parentCategories}
        packFilter={packFilter}
        parentFilter={parentFilter}
        onParentFilterChange={setParentFilter}
        search={search}
        onSearchChange={setSearch}
        products={shelfProducts}
        selected={selected}
        onToggleProduct={toggleProduct}
        onRemoveSelected={removeSelected}
        onClearSelected={clearSelected}
        onSelectAllOnShelf={selectAllOnShelf}
        onClearShelfSelection={clearShelfSelection}
        allShelfSelected={allShelfSelected}
        shelfSelectableCount={shelfSelectable.length}
        storefrontVisible={storefrontVisible}
        onStorefrontVisibleChange={setStorefrontVisible}
        loading={loadingMeta || loadingShelf}
        preparingStarter={loadingMeta}
        loadState={shelfLoad}
        loadAnnouncement={loadAnnouncement}
        isPharmacy={isPharmacy}
        shelfCountLabel={shelfCountLabel}
        canAdopt={canAdopt}
        importing={importing}
        importProgress={importProgress}
        importNotice={importNotice}
        errorMessage={
          errorMessage ??
          (!canAdopt
            ? "You do not have permission to import the catalogue."
            : null)
        }
        onImport={() => {
          void handleImport();
        }}
        onClose={() => {
          if (!importing) {
            onOpenChange(false);
          }
        }}
        mobileManifestOpen={manifestOpen}
        onMobileManifestOpenChange={onManifestOpenChange}
      />
    </div>
  );
}
