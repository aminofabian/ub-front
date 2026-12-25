"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ListFilter, Search } from "lucide-react";

import { ActiveScopeSubtitle } from "@/components/active-scope-subtitle";
import { DashboardNotice } from "@/components/dashboard-page-ui";
import {
  FormDrawer,
  FormDrawerMessageBanner,
  catalogMessageBannerTone,
} from "@/components/form-drawer";
import { useDashboard } from "@/components/dashboard-provider";
import { cn } from "@/lib/utils";
import { APP_ROUTES } from "@/lib/config";
import { hasPermission, Permission } from "@/lib/permissions";
import { canLinkSupplierProducts } from "@/lib/supplier-access";
import { itemListThumbnailUrl, type BulkPriceRequest } from "@/lib/api";
import {
  EMPTY_PARENT,
  type ProductDrawerId,
  emptyVariantDraft,
  releaseVariantDraftPreviews,
} from "./_types";
import { useCatalogList } from "./_hooks/useCatalogList";
import { useProductDetail } from "./_hooks/useProductDetail";
import { useQuickEdit } from "./_hooks/useQuickEdit";
import { useProductMutations } from "./_hooks/useProductMutations";
import { useStorefrontFeatured } from "./_hooks/useStorefrontFeatured";
import { careThemeFor } from "@/lib/care-theme";
import {
  fetchMedicinesAmong,
  type MedicineAmongRecord,
} from "@/lib/pharmacy-api";
import { CatalogListColumn } from "./_components/CatalogListColumn";
import { ProductDetailPanel } from "./_components/ProductDetailPanel";
import { ProductAttentionBar } from "./_components/ProductHeroHeader";
import { ProductHeaderActions } from "./_components/ProductHeaderActions";
import { CareCatalogBand } from "./_components/CareCatalogBand";
import { ProductsPageLayout } from "./_components/products-page-layout";
import { ProductMobileChrome } from "./_components/ProductMobileChrome";
import { CatalogCreateDraftBanner } from "./_components/CatalogCreateDraftBanner";
import { ProductCreateModal } from "./_components/ProductCreateModal";
import { VariantCreateDrawer } from "./_components/VariantCreateDrawer";
import { VariantParentPickDrawer } from "./_components/VariantParentPickDrawer";
import { AddPackageModal } from "./_components/AddPackageModal";
import { ChangeItemTypeModal } from "./_components/ChangeItemTypeModal";
import { ChangeAisleModal } from "./_components/ChangeAisleModal";
import { BulkStockAdjustModal } from "./_components/BulkStockAdjustModal";
import { PackStockModal } from "./_components/PackStockModal";
import { BulkPriceEditor } from "./_components/BulkPriceEditor";
import { SyncStockCostsDialog } from "./_components/SyncStockCostsDialog";
import { RegroupProductsModal } from "./_components/RegroupProductsModal";
import {
  buildVariantIdsByParentId,
  catalogListDisplayType,
} from "./_components/catalog-list-styles";
import {
  familySellsPacks,
  resolveCatalogParentId,
  baseUnitCost,
  stockCatalogItemId,
  unitsPerSaleOf,
  stockFamilySources,
  toNumber,
} from "./_utils";
import { ProductFilterSidebar } from "./_components/ProductFilterSidebar";
import { ProductEditDrawer } from "./_components/ProductEditDrawer";
import {
  readShelfZoneBannerDismissed,
  UnassignedShelfZoneBanner,
} from "./_components/UnassignedShelfZoneBanner";
import {
  ProductPhotosDrawer,
  ProductQuickEditAllDrawer,
  ProductMobileDetailDrawer,
} from "./_components/ProductDrawers";
import { usePosEvents } from "@/hooks/use-pos-events";
import { fetchUnassignedAisleCount } from "@/lib/api";

const PRODUCT_VIEW_LINK =
  "inline-flex h-11 items-center whitespace-nowrap text-[12.5px] font-medium text-[var(--op-muted)] underline-offset-4 transition-colors hover:text-[var(--op-ink)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--op-accent)] sm:h-auto";
const PRODUCT_TOOL_BTN =
  "inline-flex h-11 items-center justify-center gap-1.5 rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-surface)] px-3 text-[12.5px] font-medium text-[var(--op-ink)] transition-colors hover:bg-[var(--op-bg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--op-accent)] disabled:cursor-not-allowed disabled:opacity-50 sm:h-10";

export function ProductsWorkspace() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    me,
    business,
    branchId,
    branches,
    itemTypeId: dashboardItemTypeId,
    aisleId: dashboardAisleId,
    setAisleId,
  } = useDashboard();
  const canCatalogWrite = hasPermission(
    me?.permissions,
    Permission.CatalogItemsWrite,
  );
  const canLinkSupplier = canLinkSupplierProducts(me, business);
  const canListSuppliers = hasPermission(
    me?.permissions,
    Permission.SuppliersRead,
  );
  const canSetSellPrice = hasPermission(
    me?.permissions,
    Permission.PricingSellPriceSet,
  );
  const canSetCostPrice = hasPermission(
    me?.permissions,
    Permission.PricingCostPriceSet,
  );
  const canInventoryWrite = hasPermission(
    me?.permissions,
    Permission.InventoryWrite,
  );
  const canGlobalCatalog = hasPermission(
    me?.permissions,
    Permission.CatalogGlobalRead,
  );
  const canGlobalAdopt = hasPermission(
    me?.permissions,
    Permission.CatalogGlobalAdopt,
  );
  const canCreateCategory = hasPermission(
    me?.permissions,
    Permission.CatalogCategoriesWrite,
  );

  const catalog = useCatalogList(
    branchId,
    dashboardItemTypeId,
    dashboardAisleId,
  );
  const careTheme = careThemeFor(business);
  const careCopy =
    careTheme === "pharmacy"
      ? {
          title: "Medicines",
          single: "medicine",
          plural: "medicines",
          search: "Search medicines or barcode",
          addLabel: "Add medicine",
        }
      : careTheme === "clinic"
        ? {
            title: "Clinic stock",
            single: "item",
            plural: "items",
            search: "Search clinic stock or barcode",
            addLabel: "Add stock item",
          }
        : null;
  const [medicineByItemId, setMedicineByItemId] = useState<
    Map<string, MedicineAmongRecord>
  >(new Map());
  const medicineCheckedIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!careTheme) {
      medicineCheckedIdsRef.current = new Set();
      setMedicineByItemId(new Map());
      return;
    }
    const missing = catalog.listRows
      .map((row) => row.id)
      .filter((id) => !medicineCheckedIdsRef.current.has(id));
    if (missing.length === 0) return;

    let cancelled = false;
    const batches: string[][] = [];
    for (let index = 0; index < missing.length; index += 300) {
      batches.push(missing.slice(index, index + 300));
    }
    void Promise.all(batches.map((ids) => fetchMedicinesAmong(ids)))
      .then((groups) => {
        if (cancelled) return;
        for (const id of missing) medicineCheckedIdsRef.current.add(id);
        const found = groups.flat();
        if (found.length === 0) return;
        setMedicineByItemId((prev) => {
          const next = new Map(prev);
          for (const medicine of found) next.set(medicine.itemId, medicine);
          return next;
        });
      })
      .catch(() => {
        // Keep the ordinary product list if the medicine summary is unavailable.
      });
    return () => {
      cancelled = true;
    };
  }, [careTheme, catalog.listRows]);
  const activeCatalogFilterCount = [
    catalog.debouncedSearch.trim(),
    catalog.barcodeExact.trim(),
    catalog.filterCategoryId.trim(),
    catalog.filterSupplierId.trim(),
    catalog.catalogScope !== "ALL",
    catalog.attentionFiltersActive,
    catalog.priceStatus !== "ALL",
    catalog.rowTypeFilterActive,
  ].filter(Boolean).length;
  const catalogHeadlineNoun =
    catalog.listHeadline.noun === "products" && careCopy
      ? catalog.listHeadline.count === 1
        ? careCopy.single
        : careCopy.plural
      : catalog.listHeadline.noun === "products" &&
          catalog.listHeadline.count === 1
        ? "product"
        : catalog.listHeadline.noun;
  const detail = useProductDetail(branchId);
  const featured = useStorefrontFeatured(catalog.setMessage);
  const quick = useQuickEdit({
    selectedId: detail.selectedId,
    detail: detail.detail,
    primaryCost: detail.primaryCost,
    primaryLink: detail.primaryLink ?? null,
    setSupplierLinks: detail.setSupplierLinks,
    canCatalogWrite,
    canInventoryWrite,
    branches: branches,
    defaultBranchId: branchId,
    syncListRowFromDetail: catalog.syncListRowFromDetail,
    refreshSelectedDetail: detail.refreshSelectedDetail,
    setMessage: catalog.setMessage,
  });
  const [activeDrawer, setActiveDrawer] = useState<ProductDrawerId | null>(
    null,
  );
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [packageModalOpen, setPackageModalOpen] = useState(false);
  const [packStockOpen, setPackStockOpen] = useState(false);
  const [changeItemTypeOpen, setChangeItemTypeOpen] = useState(false);
  const [changeItemTypeMode, setChangeItemTypeMode] = useState<
    "single" | "bulk"
  >("single");
  const [changeAisleOpen, setChangeAisleOpen] = useState(false);
  const [changeAisleMode, setChangeAisleMode] = useState<"single" | "bulk">(
    "single",
  );
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const [variantParentPickBusy, setVariantParentPickBusy] = useState(false);
  const [bulkStockOpen, setBulkStockOpen] = useState(false);
  const [priceEditorOpen, setPriceEditorOpen] = useState(false);
  const [syncStockCostOpen, setSyncStockCostOpen] = useState(false);
  const [syncStockCostIds, setSyncStockCostIds] = useState<string[]>([]);
  const [syncStockCostPreparing, setSyncStockCostPreparing] = useState(false);
  const [priceEditorTarget, setPriceEditorTarget] = useState<Omit<
    BulkPriceRequest,
    "buying" | "selling" | "rounding" | "acknowledgeLosses"
  > | null>(null);
  const [regroupOpen, setRegroupOpen] = useState(false);
  const [regroupLockedParent, setRegroupLockedParent] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [unassignedAisleCount, setUnassignedAisleCount] = useState<
    number | null
  >(null);
  const [shelfZoneBannerDismissed, setShelfZoneBannerDismissed] = useState(() =>
    readShelfZoneBannerDismissed(business?.id),
  );
  const didAutoOpenCreate = useRef(false);

  const openShelfStock = useCallback(() => {
    setPackStockOpen(true);
  }, []);
  const shelfSellsPacks =
    detail.detail != null &&
    familySellsPacks(stockFamilySources(detail.detail, detail.variantRows));

  const openBaseStock = useCallback(async () => {
    const pid = detail.detail?.variantOfItemId?.trim();
    if (!pid) return;
    detail.selectProduct(pid);
    await detail.refreshSelectedDetail(pid);
    if (shelfSellsPacks) return;
    quick.openQuickEdit("stock");
  }, [
    detail.detail?.variantOfItemId,
    detail.selectProduct,
    detail.refreshSelectedDetail,
    quick.openQuickEdit,
    shelfSellsPacks,
  ]);
  /** Jump straight to one product's on-hand editor (used by the pack guard). */
  const openStockForProduct = useCallback(
    async (id: string | null) => {
      const target = id?.trim();
      if (!target) return;
      detail.selectProduct(target);
      await detail.refreshSelectedDetail(target);
      if (shelfSellsPacks) {
        openShelfStock();
        return;
      }
      quick.openQuickEdit("stock");
    },
    [
      detail.selectProduct,
      detail.refreshSelectedDetail,
      quick.openQuickEdit,
      shelfSellsPacks,
      openShelfStock,
    ],
  );
  const [isLg, setIsLg] = useState(false);
  const [dockRoot, setDockRoot] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    setIsLg(mq.matches);
    mq.addEventListener("change", () => setIsLg(mq.matches));
    return () => mq.removeEventListener("change", () => setIsLg(mq.matches));
  }, []);

  useEffect(() => {
    if (searchParams.get("onboarding") === "create-product") {
      setActiveDrawer("create-parent");
    }
    const aisleId = searchParams.get("aisleId")?.trim();
    const aisleUnset = searchParams.get("aisleUnset");
    if (aisleUnset === "1" || aisleUnset === "true") {
      setAisleId("__unset__");
    } else if (aisleId) {
      setAisleId(aisleId);
    }
    const search =
      searchParams.get("search")?.trim() || searchParams.get("q")?.trim();
    if (search) {
      catalog.setSearch(search);
      catalog.setDebouncedSearch(search);
    }
    const productId = searchParams.get("product")?.trim();
    if (productId) {
      detail.selectProduct(productId);
      setMobileDetailOpen(true);
    }
  }, [
    searchParams,
    setAisleId,
    detail.selectProduct,
    catalog.setSearch,
    catalog.setDebouncedSearch,
  ]);

  useEffect(() => {
    if (searchParams.get("action") === "global-catalog" && canGlobalCatalog) {
      router.replace(APP_ROUTES.productsCatalog);
    }
  }, [searchParams, canGlobalCatalog, router]);

  const m = useProductMutations({
    selectedId: detail.selectedId,
    detail: detail.detail,
    patchDraft: detail.patchDraft,
    setPatchDraft: detail.setPatchDraft,
    setDetail: detail.setDetail,
    setSupplierLinks: detail.setSupplierLinks,
    setParentVariants: detail.setParentVariants,
    setVariantParentDisplayName: detail.setVariantParentDisplayName,
    rowSelection: catalog.rowSelection,
    setRowSelection: catalog.setRowSelection,
    listRows: catalog.listRows,
    canCatalogWrite,
    canLinkSupplier,
    canListSuppliers,
    canSetSellPrice,
    canInventoryWrite,
    canGlobalAdopt,
    currencyCode: business?.currency?.trim() || "",
    refreshFullCatalog: catalog.refreshFullCatalog,
    syncListRowFromDetail: catalog.syncListRowFromDetail,
    refreshSelectedDetail: detail.refreshSelectedDetail,
    setMessage: catalog.setMessage,
    selectProduct: (id) => {
      detail.selectProduct(id);
      setMobileDetailOpen(!!id);
    },
    activeDrawer,
    setActiveDrawer,
    itemTypes: catalog.itemTypes,
    aisles: catalog.aisles,
    dashboardItemTypeId,
    headerBranchId: branchId,
  });

  // "Scan to add": the shared catalogue opens with the camera already on.
  const scanToAdd =
    canGlobalCatalog && canGlobalAdopt
      ? () => router.push(`${APP_ROUTES.productsCatalog}?scan=1`)
      : undefined;

  // "Add as new" in that scanner lands here with the scanned barcode: open Add
  // product with it already in place.
  const wantsNewProduct = searchParams.get("onboarding") === "create-product";
  const barcodeFromUrl = searchParams.get("barcode")?.trim() ?? "";
  const prefilledBarcodeRef = useRef("");
  const { setParentDraft } = m;
  useEffect(() => {
    if (!wantsNewProduct || !barcodeFromUrl) return;
    if (prefilledBarcodeRef.current === barcodeFromUrl) return;
    prefilledBarcodeRef.current = barcodeFromUrl;
    setParentDraft((prev) => ({ ...prev, barcode: barcodeFromUrl }));
  }, [wantsNewProduct, barcodeFromUrl, setParentDraft]);

  /** Rows the bulk stock adjuster can touch: non-package items in the current selection. */
  const bulkStockRows = useMemo(
    () =>
      catalog.listRows.filter(
        (r) => catalog.rowSelection.has(r.id) && !r.packageVariant,
      ),
    [catalog.listRows, catalog.rowSelection],
  );

  /** Standalone products and option variants that can join / move between families. */
  const regroupEligibleRows = useMemo(() => {
    const selected = catalog.listRows.filter((r) =>
      catalog.rowSelection.has(r.id),
    );
    const variantIdsByParent = buildVariantIdsByParentId(catalog.listRows);
    return selected.filter((row) => {
      const variantCount = variantIdsByParent.get(row.id)?.length ?? 0;
      const kind = catalogListDisplayType(row, variantCount);
      return kind === "standalone" || kind === "variant";
    });
  }, [catalog.listRows, catalog.rowSelection]);

  const regroupSelectionIsMostlyVariants = useMemo(
    () =>
      regroupEligibleRows.length > 0 &&
      regroupEligibleRows.filter((r) => Boolean(r.variantOfItemId?.trim()))
        .length >= Math.ceil(regroupEligibleRows.length / 2),
    [regroupEligibleRows],
  );

  const openRegroupFromSelection = useCallback(() => {
    if (regroupEligibleRows.length === 0) {
      catalog.setMessage(
        "Select sizes or standalone products to change or create a family. Family header rows cannot be moved.",
      );
      return;
    }
    setRegroupLockedParent(null);
    setRegroupOpen(true);
  }, [regroupEligibleRows.length, catalog]);

  usePosEvents({
    onPriceChanged: (frame) => {
      const itemId = String(frame.data.itemId ?? "");
      if (!itemId) return;
      void catalog.refreshFullCatalog();
      if (detail.selectedId === itemId) {
        void detail.refreshSelectedDetail();
      }
    },
  });

  const isListRowActive = useCallback(
    (row: { id: string; variantOfItemId?: string }) =>
      detail.selectedId === row.id ||
      (!!detail.selectedId &&
        !!detail.detail &&
        detail.detail.variantOfItemId === row.id),
    [detail.selectedId, detail.detail],
  );

  const D = detail.detail;
  const isViewingVariant = !!D?.variantOfItemId?.trim();
  const openAttachExistingToParent = useCallback(() => {
    if (!D || D.variantOfItemId?.trim()) return;
    setRegroupLockedParent({
      id: D.id,
      name: D.name?.trim() || "Family",
    });
    setRegroupOpen(true);
  }, [D]);
  const variantDrawerParentName =
    (isViewingVariant && detail.variantParentDisplayName?.trim()) ||
    D?.name?.trim() ||
    "This product";
  const variantDrawerParentIsGroup = isViewingVariant
    ? detail.variantParentIsGroup
    : !!D && !D.variantOfItemId?.trim() && D.isSellable === false;
  const variantDrawerParentCategoryId =
    (isViewingVariant
      ? detail.variantParentCategoryId?.trim()
      : D && !D.variantOfItemId?.trim()
        ? D.categoryId?.trim()
        : "") || "";
  const variantDrawerParentCategoryName = variantDrawerParentCategoryId
    ? catalog.sortedCategories.find(
        (c) => c.id === variantDrawerParentCategoryId,
      )?.name ||
      D?.categoryName?.trim() ||
      ""
    : "";
  const handleOpenAddVariant = useCallback(() => {
    catalog.setMessage("");
    const seed = emptyVariantDraft();
    const parentCategory =
      variantDrawerParentCategoryId ||
      (isViewingVariant
        ? D?.categoryId?.trim() || ""
        : D && !D.variantOfItemId?.trim()
          ? D.categoryId?.trim() || ""
          : "");
    if (parentCategory) seed.categoryId = parentCategory;
    if (isViewingVariant && D) {
      seed.unitType = D.unitType?.trim() || "";
      seed.isPackageVariant = D.packageVariant ?? false;
    }
    m.setVariantDraftRows((rows) => {
      releaseVariantDraftPreviews(rows);
      return [seed];
    });
    setActiveDrawer("add-variant");
  }, [D, catalog, isViewingVariant, m, variantDrawerParentCategoryId]);
  const currencyCode = business?.currency?.trim() || "";
  const variantDrawerExistingOptions = useMemo(() => {
    return detail.variantRows.map((v) => {
      const rawLabel = v.variantName?.trim() || v.name?.trim() || "Option";
      const family = variantDrawerParentName.trim();
      const label =
        family && rawLabel.toLowerCase().startsWith(family.toLowerCase())
          ? rawLabel.slice(family.length).replace(/^[\s·•\-–,]+/, "") ||
            rawLabel
          : rawLabel;
      return {
        id: v.id,
        label,
        thumbnailUrl: itemListThumbnailUrl(v),
        sell: toNumber(v.bundlePrice),
        cost: toNumber(v.buyingPrice),
        stockQty: toNumber(v.stockQty),
        barcode: v.barcode?.trim() || null,
        isPackage: !!v.packageVariant,
        unitsPerSale: toNumber(v.packageUnitsPerSale),
        baseStockQty: toNumber(v.baseStockQty),
      };
    });
  }, [detail.variantRows, variantDrawerParentName]);
  const refreshVariantRoster = useCallback(async () => {
    await detail.refreshSelectedDetail();
  }, [detail]);
  const variantCreateSubmitCount = m.variantDraftRows.filter((r) =>
    r.variantName.trim(),
  ).length;
  const handleVariantParentPicked = useCallback(
    async (hit: { id: string }) => {
      setVariantParentPickBusy(true);
      catalog.setMessage("");
      detail.selectProduct(hit.id);
      setMobileDetailOpen(true);
      const row = await detail.refreshSelectedDetail(hit.id);
      if (!row || row.variantOfItemId?.trim()) {
        catalog.setMessage("Could not load the parent product.");
        setActiveDrawer("pick-variant-parent");
        setVariantParentPickBusy(false);
        return;
      }
      m.setVariantDraftRows((rows) => {
        releaseVariantDraftPreviews(rows);
        return [emptyVariantDraft()];
      });
      m.setPendingVariantImage(null);
      catalog.setMessage("");
      setActiveDrawer("add-variant");
      setVariantParentPickBusy(false);
    },
    [catalog, detail, m],
  );

  const catalogMessageInDrawer =
    !!catalog.message.trim() &&
    !!(activeDrawer || quick.quickEditAllOpen || (mobileDetailOpen && !isLg));
  const catalogBanner = (text: string) => (
    <FormDrawerMessageBanner
      text={text}
      tone={catalogMessageBannerTone(text)}
    />
  );
  const quickEditDrawerBanner =
    quick.quickEditAllOpen && (quick.qeaError || catalog.message.trim()) ? (
      <div className="flex flex-col gap-2">
        {quick.qeaError ? (
          <FormDrawerMessageBanner text={quick.qeaError} />
        ) : null}
        {catalog.message.trim() ? catalogBanner(catalog.message) : null}
      </div>
    ) : undefined;
  const p = {
    detail: D!,
    patchDraft: detail.patchDraft,
    supplierLinks: detail.supplierLinks,
    variantRows: detail.variantRows,
    variantParentDisplayName: detail.variantParentDisplayName,
    parentVariants: detail.parentVariants,
    selectedId: detail.selectedId,
    sellPrice: detail.sellPrice,
    primaryCost: detail.primaryCost,
    marginPct: detail.marginPct,
    canCatalogWrite,
    canInventoryWrite,
    // Pharmacy: stock added from the Medicine block should show in the figures beside it.
    onMedicineStockAdded: () => {
      const id = detail.selectedId;
      if (id) void detail.refreshSelectedDetail(id);
      void catalog.refreshFullCatalog();
    },
    branches,
    canLinkSupplier,
    quickEdit: quick.quickEdit,
    quickProductName: quick.quickProductName,
    setQuickProductName: quick.setQuickProductName,
    quickSku: quick.quickSku,
    setQuickSku: quick.setQuickSku,
    quickBarcode: quick.quickBarcode,
    setQuickBarcode: quick.setQuickBarcode,
    quickBundleQty: quick.quickBundleQty,
    setQuickBundleQty: quick.setQuickBundleQty,
    quickBundlePrice: quick.quickBundlePrice,
    setQuickBundlePrice: quick.setQuickBundlePrice,
    quickBuyingPrice: quick.quickBuyingPrice,
    setQuickBuyingPrice: quick.setQuickBuyingPrice,
    quickMargin: quick.quickMargin,
    setQuickMargin: quick.setQuickMargin,
    quickMinStock: quick.quickMinStock,
    setQuickMinStock: quick.setQuickMinStock,
    quickReorderLevel: quick.quickReorderLevel,
    setQuickReorderLevel: quick.setQuickReorderLevel,
    quickReorderQty: quick.quickReorderQty,
    setQuickReorderQty: quick.setQuickReorderQty,
    quickSaving: quick.quickSaving,
    openQuickEdit: quick.openQuickEdit,
    cancelQuickEdit: quick.cancelQuickEdit,
    saveQuickProductName: quick.saveQuickProductName,
    saveQuickBarcode: quick.saveQuickBarcode,
    saveQuickSku: quick.saveQuickSku,
    saveQuickBundleQty: quick.saveQuickBundleQty,
    saveQuickBundlePrice: quick.saveQuickBundlePrice,
    saveQuickBuyingPrice: quick.saveQuickBuyingPrice,
    saveQuickMargin: quick.saveQuickMargin,
    saveQuickMinStock: quick.saveQuickMinStock,
    saveQuickReorder: quick.saveQuickReorder,
    quickStock: quick.quickStock,
    setQuickStock: quick.setQuickStock,
    quickStockBranchId: quick.quickStockBranchId,
    setQuickStockBranchId: quick.setQuickStockBranchId,
    quickStockUnitCost: quick.quickStockUnitCost,
    setQuickStockUnitCost: quick.setQuickStockUnitCost,
    quickStockBaseline: quick.quickStockBaseline,
    quickStockBaselineLoading: quick.quickStockBaselineLoading,
    saveQuickStock: quick.saveQuickStock,
    openQuickEditAll: quick.openQuickEditAll,
    variantInlineEditId: m.variantInlineEditId,
    variantEditName: m.variantEditName,
    setVariantEditName: m.setVariantEditName,
    quickSavingVariant: m.quickSavingVariant,
    startVariantRowEdit: m.startVariantRowEdit,
    cancelVariantInlineEdit: m.cancelVariantInlineEdit,
    saveVariantInline: m.saveVariantInline,
    setActiveDrawer: (d: string | null) =>
      setActiveDrawer(d as ProductDrawerId | null),
    selectProduct: (id: string | null) => {
      detail.selectProduct(id);
    },
    onOpenPackageSales: canCatalogWrite
      ? () => setPackageModalOpen(true)
      : undefined,
    onOpenBaseStock: canInventoryWrite ? () => void openBaseStock() : undefined,
    onOpenPackStock: canInventoryWrite
      ? () => setPackStockOpen(true)
      : undefined,
    onOpenChangeItemType: canCatalogWrite
      ? () => {
          setChangeItemTypeMode("single");
          setChangeItemTypeOpen(true);
        }
      : undefined,
    onOpenChangeAisle: canCatalogWrite
      ? () => {
          setChangeAisleMode("single");
          setChangeAisleOpen(true);
        }
      : undefined,
    onOpenAddVariant: canCatalogWrite ? handleOpenAddVariant : undefined,
    onOpenAttachExisting: canCatalogWrite
      ? openAttachExistingToParent
      : undefined,
    itemTypeLabel:
      catalog.itemTypes.find((t) => t.id === D?.itemTypeId)?.label?.trim() ||
      undefined,
    aisleLabel:
      catalog.aisles.find((a) => a.id === D?.aisleId)?.name?.trim() ||
      D?.aisleName?.trim() ||
      undefined,
    isStorefrontFeatured: D?.id ? featured.isFeatured(D.id) : false,
    canManageFeatured: featured.canManageFeatured,
    featuredBusy: featured.featuredBusy,
    featuredAtCapacity: featured.featuredAtCapacity,
    onToggleFeatured: D?.id
      ? () => void featured.toggleFeatured(D.id)
      : undefined,
    onToggleWeighed: canCatalogWrite
      ? () => void m.onToggleWeighed()
      : undefined,
    onActivateItem: canCatalogWrite
      ? () => m.onActivateSelectedItem()
      : undefined,
    weighedBusy: m.weighedBusy,
    polishCategories: catalog.sortedCategories,
    polishItemTypes: catalog.itemTypes,
    polishCurrencyCode: business?.currency?.trim() || "",
    onProductPolished: () => {
      void detail.refreshSelectedDetail();
      if (D) catalog.syncListRowFromDetail(D);
    },
    onStockFolded: () => {
      void detail.refreshSelectedDetail();
      void catalog.refreshFullCatalog();
    },
  };

  const attentionStats = [
    {
      id: "missingBarcode" as const,
      count: catalog.catalogStats.missingBarcode,
      label: "missing barcode",
      active: catalog.filterNoBarcode,
    },
    {
      id: "noPrice" as const,
      count: catalog.catalogStats.missingPrice,
      label: "no price",
      active: catalog.filterNoPrice,
    },
    {
      id: "zeroStock" as const,
      count: catalog.catalogStats.zeroStock,
      label: "zero stock",
      active: catalog.filterZeroStock,
    },
    {
      id: "lowStock" as const,
      count: catalog.catalogStats.lowStock,
      label: "low stock",
      active: catalog.filterLowStock,
    },
    {
      id: "inactive" as const,
      count: catalog.catalogStats.inactive,
      label: "inactive",
      active: catalog.filterInactiveOnly,
    },
    {
      id: "priceLoss" as const,
      count: catalog.catalogStats.priceLoss,
      label: "negative margin",
      active: catalog.filterPriceLoss,
    },
  ];

  const catalogEmpty =
    catalog.listTotalElements === 0 &&
    !catalog.listLoadingInitial &&
    !catalog.debouncedSearch.trim() &&
    !catalog.filterCategoryId.trim() &&
    catalog.catalogScope === "ALL" &&
    !catalog.barcodeExact.trim() &&
    !catalog.attentionFiltersActive;

  useEffect(() => {
    if (!canCatalogWrite) return;
    let cancelled = false;
    void fetchUnassignedAisleCount()
      .then((count) => {
        if (!cancelled) setUnassignedAisleCount(count);
      })
      .catch(() => {
        if (!cancelled) setUnassignedAisleCount(null);
      });
    return () => {
      cancelled = true;
    };
  }, [canCatalogWrite, catalog.listTotalElements]);

  const showShelfZoneBanner =
    canCatalogWrite &&
    !shelfZoneBannerDismissed &&
    unassignedAisleCount != null &&
    unassignedAisleCount > 0 &&
    !dashboardAisleId &&
    catalog.aisles.length > 0;

  useEffect(() => {
    if (didAutoOpenCreate.current) return;
    if (!catalogEmpty) return;
    if (!canCatalogWrite || catalog.itemTypes.length === 0) return;
    didAutoOpenCreate.current = true;
    try {
      if (sessionStorage.getItem("kiosk.autoOpenAddProduct") === "1") return;
      sessionStorage.setItem("kiosk.autoOpenAddProduct", "1");
    } catch {
      /* private mode: still open once this visit */
    }
    setActiveDrawer("create-parent");
  }, [catalogEmpty, canCatalogWrite, catalog.itemTypes.length]);

  const onAttentionToggle = (id: (typeof attentionStats)[number]["id"]) => {
    if (id === "missingBarcode") {
      catalog.setFilterNoBarcode((v) => !v);
    } else if (id === "noPrice") {
      catalog.setFilterNoPrice((v) => !v);
    } else if (id === "zeroStock") {
      catalog.setFilterZeroStock((v) => !v);
    } else if (id === "lowStock") {
      catalog.setFilterLowStock((v) => !v);
    } else if (id === "priceLoss") {
      catalog.setFilterPriceLoss((v) => !v);
    } else {
      catalog.setFilterInactiveOnly((v) => !v);
    }
  };

  return (
    <>
      <ProductsPageLayout
        careTheme={careTheme}
        headerActions={
          <div className="flex w-full min-w-0 flex-col gap-3">
            <header className="flex flex-col gap-4 border-b border-[var(--op-rule)] pb-5 lg:flex-row lg:items-end lg:justify-between">
              <div className="min-w-0">
                <h1 className="font-serif text-[2.25rem] font-semibold leading-[0.95] tracking-[-0.02em] text-[var(--op-ink)] sm:text-[2.5rem]">
                  {careCopy?.title ?? "Products"}
                </h1>
                <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] leading-relaxed text-[var(--op-muted)]">
                  <ActiveScopeSubtitle className="text-[13px]" />
                  <span className="tabular-nums">
                    {catalog.listHeadline.count.toLocaleString("en-KE")}{" "}
                    {catalogHeadlineNoun}
                  </span>
                </div>
                <label className="relative mt-3 hidden max-w-md lg:block">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-[var(--op-muted)]"
                    aria-hidden
                  />
                  <input
                    type="search"
                    data-catalog-omni
                    value={catalog.search}
                    onChange={(e) => catalog.setSearch(e.target.value)}
                    placeholder={careCopy?.search ?? "Search products"}
                    aria-label={careCopy?.search ?? "Search products"}
                    className="h-10 w-full rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-surface)] pl-9 pr-3 text-[13px] text-[var(--op-ink)] outline-none placeholder:text-[var(--op-muted)] focus:border-[var(--op-accent)] focus-visible:ring-2 focus-visible:ring-[var(--op-accent)]/20"
                  />
                </label>
              </div>

              <div className="flex w-full flex-col gap-3 lg:w-auto lg:items-end">
                <nav
                  aria-label="Product directories"
                  className="flex flex-wrap items-center gap-x-4 gap-y-1"
                >
                  <Link href={APP_ROUTES.priceTags} className={PRODUCT_VIEW_LINK}>
                    Price tags
                  </Link>
                  <Link href={APP_ROUTES.barcodes} className={PRODUCT_VIEW_LINK}>
                    Barcodes
                  </Link>
                  <Link href={APP_ROUTES.itemTypes} className={PRODUCT_VIEW_LINK}>
                    Departments
                  </Link>
                  <Link href={APP_ROUTES.categories} className={PRODUCT_VIEW_LINK}>
                    Categories
                  </Link>
                  <Link
                    href={APP_ROUTES.productsCatalog}
                    className={PRODUCT_VIEW_LINK}
                  >
                    Global catalog
                  </Link>
                </nav>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setFiltersOpen(true)}
                    className={cn(PRODUCT_TOOL_BTN, "hidden lg:inline-flex")}
                  >
                    <ListFilter className="size-3.5" aria-hidden />
                    Filters
                    {activeCatalogFilterCount > 0 ? (
                      <span className="inline-flex min-w-[1.25rem] items-center justify-center rounded-[2px] bg-[var(--op-accent)] px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-none text-[#F4F2EC]">
                        {activeCatalogFilterCount}
                      </span>
                    ) : null}
                  </button>
                  <div className="hidden flex-wrap items-center gap-2 lg:flex [&_a]:h-10 [&_button]:h-10">
                    <ProductHeaderActions
                      canCreate={catalog.itemTypes.length > 0}
                      onCreateNew={() => setActiveDrawer("create-parent")}
                      onBrowseCatalog={
                        canGlobalCatalog
                          ? () => router.push(APP_ROUTES.productsCatalog)
                          : undefined
                      }
                      onScanToAdd={scanToAdd}
                      addLabel={careCopy?.addLabel}
                    />
                  </div>
                </div>
              </div>
            </header>

            {careTheme ? <CareCatalogBand theme={careTheme} /> : null}

            {showShelfZoneBanner && !catalogEmpty ? (
              <UnassignedShelfZoneBanner
                count={unassignedAisleCount ?? 0}
                businessId={business?.id}
                onDismiss={() => setShelfZoneBannerDismissed(true)}
                className="min-w-0"
              />
            ) : null}
          </div>
        }
        headerExtra={
          catalogEmpty ? undefined : (
            <div className="hidden lg:block">
              <ProductAttentionBar
                attentionStats={attentionStats}
                onAttentionToggle={onAttentionToggle}
              />
            </div>
          )
        }
        hideHubNav
        hideSrHeading
      >
        <div className="relative flex min-h-0 min-w-0 max-w-full flex-1 flex-col gap-0 overflow-x-hidden lg:min-h-[min(72dvh,40rem)]">
          <CatalogCreateDraftBanner
            businessId={business?.id ?? ""}
            hidden={activeDrawer === "create-parent"}
            onContinue={() => setActiveDrawer("create-parent")}
            onDiscard={() =>
              m.setParentDraft((prev) => ({
                ...EMPTY_PARENT,
                itemTypeId: prev.itemTypeId,
                openingBranchId: prev.openingBranchId,
              }))
            }
          />
          <div className="relative flex min-h-0 min-w-0 max-w-full flex-1 flex-col gap-0">
            {catalogEmpty ? null : (
              <ProductMobileChrome
                catalog={catalog}
                canCreate={catalog.itemTypes.length > 0}
                onCreateNew={() => setActiveDrawer("create-parent")}
                onAddFromCatalog={
                  canGlobalCatalog
                    ? () => router.push(APP_ROUTES.productsCatalog)
                    : undefined
                }
                canAddFromCatalog={canGlobalCatalog}
                onScanToAdd={scanToAdd}
                searchPlaceholder={careCopy?.search ?? "Search products"}
                addLabel={careCopy?.addLabel ?? "Add product"}
              />
            )}
            <section
              className={cn(
                "flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden",
                catalogEmpty
                  ? "bg-transparent"
                  : [
                      "lg:rounded-none lg:border lg:border-[color-mix(in_srgb,var(--catalog-ink,#15231f)_8%,transparent)] lg:bg-white",
                      "lg:shadow-none",
                      "border-0 bg-transparent",
                    ],
              )}
            >
              <div
                className={cn(
                  "grid min-h-0 min-w-0 max-w-full flex-1 grid-cols-1 gap-0 overflow-x-hidden p-0",
                  !catalogEmpty &&
                    "lg:grid-cols-[minmax(0,1fr)_minmax(18rem,min(24rem,30vw))] lg:items-stretch 2xl:grid-cols-[minmax(0,1fr)_minmax(19rem,min(28rem,32vw))]",
                )}
              >
                <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden lg:flex-row lg:items-stretch">
                  <CatalogListColumn
                    catalog={catalog}
                    medicineByItemId={medicineByItemId}
                    selectedId={detail.selectedId}
                    onRowClick={(id) => {
                      detail.selectProduct(id);
                      setMobileDetailOpen(true);
                    }}
                    isRowActive={isListRowActive}
                    canCatalogWrite={canCatalogWrite}
                    canInventoryWrite={canInventoryWrite}
                    bulkDeleteBusy={m.bulkDeleteBusy}
                    bulkChangeDepartmentBusy={m.changeItemTypeBusy}
                    bulkChangeAisleBusy={m.changeAisleBusy}
                    bulkActivateBusy={m.bulkActivateBusy}
                    bulkSyncStockCostBusy={syncStockCostPreparing}
                    onBulkDelete={m.onBulkDeleteSelected}
                    onBulkActivate={
                      canCatalogWrite
                        ? () => {
                            const count = catalog.selectedCount;
                            const matchAll = catalog.matchAll;
                            const selected = [...catalog.rowSelection];
                            m.onBulkActivateIds(
                              () =>
                                matchAll
                                  ? catalog.collectMatchingItemIds(true)
                                  : Promise.resolve(selected),
                              count,
                            );
                          }
                        : undefined
                    }
                    onActivateAllMatching={
                      canCatalogWrite
                        ? () =>
                            m.onBulkActivateIds(
                              () => catalog.collectMatchingItemIds(false),
                              catalog.listTotalElements,
                            )
                        : undefined
                    }
                    onBulkAdjustStock={
                      canInventoryWrite
                        ? () => setBulkStockOpen(true)
                        : undefined
                    }
                    onBulkRegroup={
                      canCatalogWrite ? openRegroupFromSelection : undefined
                    }
                    bulkRegroupBusy={m.regroupBusy}
                    bulkRegroupLabel={
                      regroupSelectionIsMostlyVariants
                        ? "Change family"
                        : "Group as family"
                    }
                    onBulkChangeDepartment={
                      canCatalogWrite
                        ? () => {
                            setChangeItemTypeMode("bulk");
                            setChangeItemTypeOpen(true);
                          }
                        : undefined
                    }
                    onBulkChangeAisle={
                      canCatalogWrite
                        ? () => {
                            setChangeAisleMode("bulk");
                            setChangeAisleOpen(true);
                          }
                        : undefined
                    }
                    onBulkEditPrices={
                      canCatalogWrite
                        ? () => {
                            setPriceEditorTarget(catalog.bulkPriceTarget());
                            setPriceEditorOpen(true);
                          }
                        : undefined
                    }
                    onBulkSyncStockCosts={
                      canCatalogWrite && canSetCostPrice
                        ? () => {
                            if (!catalog.matchAll) {
                              setSyncStockCostIds([...catalog.rowSelection]);
                              setSyncStockCostOpen(true);
                              return;
                            }
                            setSyncStockCostPreparing(true);
                            void catalog
                              .collectMatchingItemIds(true)
                              .then((ids) => {
                                if (ids.length === 0) {
                                  catalog.setMessage(
                                    "No products match the current filters.",
                                  );
                                  return;
                                }
                                setSyncStockCostIds(ids);
                                setSyncStockCostOpen(true);
                              })
                              .catch(() => {
                                catalog.setMessage(
                                  "Could not load the products matching this selection.",
                                );
                              })
                              .finally(() => setSyncStockCostPreparing(false));
                          }
                        : undefined
                    }
                    onAddFromCatalog={
                      canGlobalCatalog
                        ? () => router.push(APP_ROUTES.productsCatalog)
                        : undefined
                    }
                    canAddFromCatalog={canGlobalCatalog}
                    onSearchCatalog={
                      canGlobalCatalog
                        ? (q: string) =>
                            router.push(
                              `${APP_ROUTES.productsCatalog}?q=${encodeURIComponent(q)}`,
                            )
                        : undefined
                    }
                    onCreateNew={
                      canCatalogWrite
                        ? () => setActiveDrawer("create-parent")
                        : undefined
                    }
                    canCreateNew={
                      canCatalogWrite && catalog.itemTypes.length > 0
                    }
                    canEditBuyingPrice={canCatalogWrite}
                    canEditSellingPrice={canCatalogWrite && canSetSellPrice}
                  />
                </div>
                {catalogEmpty ? null : (
                  <div
                    ref={setDockRoot}
                    className="relative hidden min-h-0 min-w-0 max-w-full overflow-hidden lg:flex lg:flex-col lg:border-l lg:border-[color-mix(in_srgb,var(--catalog-ink,#15231f)_8%,transparent)]"
                  >
                    {isLg && activeDrawer === "edit-product" && D ? null : D ? (
                      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain scroll-pb-24 p-0">
                        <ProductDetailPanel {...p} />
                      </div>
                    ) : (
                      <div className="flex flex-col items-center justify-center gap-3 px-8 py-16 text-center">
                        <p className="max-w-[18ch] font-serif text-[2rem] font-normal leading-[1.05] tracking-[-0.02em] text-[var(--op-ink)]">
                          Select a product
                        </p>
                        <p className="max-w-[32ch] text-[13px] leading-[1.7] text-[var(--op-muted)]">
                          Price, stock, supplier links, and the shelf zone appear
                          here.
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </section>
            {catalog.message && !catalogMessageInDrawer ? (
              <div className="shrink-0 px-1">
                <DashboardNotice text={catalog.message} />
              </div>
            ) : null}
          </div>
        </div>
      </ProductsPageLayout>

      <FormDrawer
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        title="Filter products"
        description="Search the catalog and narrow by scope, category, supplier, or shelf status."
        appearance="sharp"
        bodyLayout="fill"
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              className={PRODUCT_TOOL_BTN}
              onClick={() => catalog.resetFilters()}
              disabled={activeCatalogFilterCount === 0}
            >
              Clear filters
            </button>
            <button
              type="button"
              className="inline-flex h-11 items-center justify-center rounded-[2px] bg-[var(--op-accent)] px-3.5 text-[12.5px] font-semibold text-[#F4F2EC] transition-colors hover:bg-[var(--op-accent-deep)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--op-accent)] sm:h-10"
              onClick={() => setFiltersOpen(false)}
            >
              Show {catalog.listHeadline.count.toLocaleString("en-KE")}{" "}
              {catalogHeadlineNoun}
            </button>
          </div>
        }
      >
        <ProductFilterSidebar
          catalog={catalog}
          hideToolbar
          className="flex h-full min-h-0 w-full flex-1 shrink-0 border-r-0"
        />
      </FormDrawer>

      <VariantParentPickDrawer
        open={activeDrawer === "pick-variant-parent"}
        onClose={() => {
          if (!variantParentPickBusy) setActiveDrawer(null);
        }}
        busy={variantParentPickBusy}
        onParentSelected={handleVariantParentPicked}
      />

      <ProductCreateModal
        open={activeDrawer === "create-parent"}
        onClose={() => setActiveDrawer(null)}
        banner={
          activeDrawer === "create-parent" && catalog.message.trim()
            ? catalogBanner(catalog.message)
            : undefined
        }
        catalog={catalog}
        m={m}
        canLinkSupplier={canLinkSupplier}
        canListSuppliers={canListSuppliers}
        currencyCode={business?.currency?.trim() || ""}
        branches={branches}
        canGlobalCatalog={canGlobalCatalog}
        canCreateCategory={canCreateCategory}
        onCatalogRefresh={() => {
          void catalog.refreshFullCatalog();
        }}
      />

      <ProductEditDrawer
        open={activeDrawer === "edit-product" && !!D}
        docked={isLg}
        dockRoot={dockRoot}
        onClose={() => setActiveDrawer(null)}
        banner={
          activeDrawer === "edit-product" && catalog.message.trim()
            ? catalogBanner(catalog.message)
            : undefined
        }
        detail={detail}
        cats={catalog.sortedCategories}
        m={m}
        headerBranchId={branchId}
        syncListRowFromDetail={catalog.syncListRowFromDetail}
        refreshSelectedDetail={detail.refreshSelectedDetail}
        setMessage={catalog.setMessage}
        onOpenPhotos={() => setActiveDrawer("photos")}
        canCreateCategory={canCreateCategory}
        upsertCategory={catalog.upsertCategory}
        aisles={catalog.aisles}
        upsertAisle={catalog.upsertAisle}
      />

      <ProductPhotosDrawer
        open={activeDrawer === "photos" && !!D}
        onClose={() => setActiveDrawer(null)}
        banner={
          activeDrawer === "photos" && catalog.message.trim()
            ? catalogBanner(catalog.message)
            : undefined
        }
        detail={detail}
        m={m}
      />

      <VariantCreateDrawer
        open={activeDrawer === "add-variant" && !!D}
        onClose={() => setActiveDrawer(null)}
        banner={
          activeDrawer === "add-variant" && catalog.message.trim()
            ? catalogBanner(catalog.message)
            : undefined
        }
        parentDisplayName={variantDrawerParentName}
        parentIsProductGroup={variantDrawerParentIsGroup}
        parentCategoryId={variantDrawerParentCategoryId || undefined}
        parentCategoryName={variantDrawerParentCategoryName || undefined}
        siblingContextLabel={
          isViewingVariant
            ? D?.variantName?.trim() || D?.name?.trim() || undefined
            : undefined
        }
        existingOptions={variantDrawerExistingOptions}
        rosterBranchId={branchId || ""}
        canCatalogWrite={canCatalogWrite}
        onRefreshRoster={refreshVariantRoster}
        onRosterMessage={catalog.setMessage}
        variantCreateSubmitCount={variantCreateSubmitCount}
        sortedCategories={catalog.sortedCategories}
        branches={m.branches}
        m={m}
        canLinkSupplier={canLinkSupplier}
        canListSuppliers={canListSuppliers}
        canSetSellPrice={canSetSellPrice}
        canInventoryWrite={canInventoryWrite}
        currencyCode={currencyCode}
      />

      {D ? (
        <AddPackageModal
          open={packageModalOpen}
          onOpenChange={setPackageModalOpen}
          parentId={resolveCatalogParentId(D, detail.selectedId)}
          parentName={
            D.variantOfItemId
              ? detail.variantParentDisplayName?.trim() ||
                D.name?.trim() ||
                "Product"
              : D.name?.trim() || "Product"
          }
          baseUnitHint={
            D.variantOfItemId
              ? detail.variantParentDisplayName?.trim() || "base unit"
              : D.name?.trim() || "base unit"
          }
          currencyCode={business?.currency?.trim() || ""}
          branchId={branchId || null}
          onOpenStock={() => {
            setPackageModalOpen(false);
            void openStockForProduct(
              resolveCatalogParentId(D, detail.selectedId),
            );
          }}
          busy={m.packageCreateBusy}
          onCreatePackages={m.onCreatePackages}
        />
      ) : null}

      {changeItemTypeOpen && (changeItemTypeMode === "bulk" || D) ? (
        <ChangeItemTypeModal
          open={changeItemTypeOpen}
          onOpenChange={setChangeItemTypeOpen}
          productName={D?.name?.trim() || "Product"}
          itemTypes={catalog.itemTypes}
          currentItemTypeId={
            changeItemTypeMode === "bulk"
              ? dashboardItemTypeId?.trim() || null
              : (D?.itemTypeId ?? null)
          }
          selectionCount={
            changeItemTypeMode === "bulk"
              ? catalog.rowSelection.size
              : undefined
          }
          busy={m.changeItemTypeBusy}
          onSave={(nextId) =>
            changeItemTypeMode === "bulk"
              ? m.onBulkChangeItemType(nextId)
              : m.onChangeItemType(nextId)
          }
        />
      ) : null}

      {changeAisleOpen && (changeAisleMode === "bulk" || D) ? (
        <ChangeAisleModal
          open={changeAisleOpen}
          onOpenChange={setChangeAisleOpen}
          productName={D?.name?.trim() || "Product"}
          aisles={catalog.aisles}
          currentAisleId={
            changeAisleMode === "bulk" ? null : (D?.aisleId ?? null)
          }
          selectionCount={
            changeAisleMode === "bulk" ? catalog.rowSelection.size : undefined
          }
          busy={m.changeAisleBusy}
          onSave={(nextId) =>
            changeAisleMode === "bulk"
              ? m.onBulkChangeAisle(nextId)
              : m.onChangeAisle(nextId)
          }
        />
      ) : null}

      <ProductQuickEditAllDrawer
        open={quick.quickEditAllOpen}
        onClose={() => quick.setQuickEditAllOpen(false)}
        banner={quickEditDrawerBanner}
        detail={detail}
        quick={quick}
      />

      {D ? (
        <PackStockModal
          open={packStockOpen}
          onOpenChange={setPackStockOpen}
          detail={D}
          variantRows={detail.variantRows}
          parentName={detail.variantParentDisplayName}
          branches={branches}
          initialBranchId={branchId || ""}
          defaultUnitCost={baseUnitCost(detail.primaryCost, unitsPerSaleOf(D))}
          onSave={async (input) => {
            const result = await quick.saveOnHandQty(input);
            if (result.ok) {
              catalog.syncSharedPoolStock(stockCatalogItemId(D), input.target);
            }
            return result;
          }}
        />
      ) : null}

      <BulkStockAdjustModal
        open={bulkStockOpen}
        onOpenChange={setBulkStockOpen}
        rows={bulkStockRows}
        totalSelected={catalog.rowSelection.size}
        branches={m.branches}
        currencyCode={business?.currency?.trim() || ""}
        apply={m.onBulkAdjustStock}
      />

      <BulkPriceEditor
        open={priceEditorOpen}
        onOpenChange={setPriceEditorOpen}
        currencyCode={business?.currency?.trim() || ""}
        selectionCount={catalog.selectedCount}
        target={priceEditorTarget}
        onApplied={(updated) => {
          catalog.clearRowSelection();
          void catalog.refreshFullCatalog().then(() => {
            catalog.setMessage(
              updated === 0
                ? "No prices changed."
                : `Updated prices on ${updated.toLocaleString()} ${updated === 1 ? "item" : "items"}.`,
            );
          });
        }}
      />

      <SyncStockCostsDialog
        open={syncStockCostOpen}
        onOpenChange={(next) => {
          setSyncStockCostOpen(next);
          if (!next) setSyncStockCostIds([]);
        }}
        itemIds={syncStockCostIds}
        branches={branches}
        defaultBranchId={branchId}
        currencyCode={business?.currency?.trim() || ""}
        onSynced={(result, notice) => {
          catalog.clearRowSelection();
          void catalog.refreshFullCatalog();
          catalog.setMessage(
            notice ??
              (result.itemsRecosted > 0
                ? `Synced stock costs for ${result.itemsRecosted.toLocaleString()} ${
                    result.itemsRecosted === 1 ? "product" : "products"
                  }.`
                : "No stock costs needed syncing."),
          );
        }}
      />

      <RegroupProductsModal
        open={regroupOpen}
        onOpenChange={(o) => {
          setRegroupOpen(o);
          if (!o) setRegroupLockedParent(null);
        }}
        rows={regroupEligibleRows}
        itemTypes={catalog.itemTypes}
        defaultItemTypeId={dashboardItemTypeId}
        lockedParent={regroupLockedParent}
        busy={m.regroupBusy}
        apply={m.onRegroupProducts}
      />

      <ProductMobileDetailDrawer
        open={mobileDetailOpen && !isLg}
        onClose={() => setMobileDetailOpen(false)}
        banner={
          mobileDetailOpen && !isLg && catalog.message.trim()
            ? catalogBanner(catalog.message)
            : undefined
        }
        detail={detail}
        detailPanelProps={p}
      />
    </>
  );
}
