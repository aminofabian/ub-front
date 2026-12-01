"use client";

import Image from "next/image";
import Link from "next/link";
import { Fragment, useMemo, useState } from "react";
import {
  Boxes,
  Building2,
  Camera,
  ChevronDown,
  ChevronUp,
  CircleDollarSign,
  GitBranchPlus,
  Layers,
  LineChart,
  Loader2,
  MapPin,
  Package,
  PackagePlus,
  Pencil,
  PencilLine,
  Power,
  Save,
  Scale,
  Sparkles,
  Star,
  WandSparkles,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  SupplierDisplayName,
  UnlinkedSupplierBadge,
} from "@/components/suppliers/supplier-display-name";
import { isRealSupplierLink } from "@/lib/supplier-display";
import { ProductMedicineSection } from "@/components/pharmacy/product-medicine-fields";
import { ProductTradeTermsSection } from "@/components/wholesale/product-trade-terms";
import { isPharmacyBusiness, isSupplierBusiness } from "@/lib/business-store-type";
import { useDashboard } from "@/components/dashboard-provider";
import { hasPermission, Permission } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { BarcodeScanner } from "@/components/barcode-scanner";
import { reserveBarcode } from "@/lib/barcode-generate-client";
import {
  foldVariantStockIntoBase,
  itemListThumbnailUrl,
  recordItemScan,
  type CategoryRecord,
  type ItemDetailRecord,
  type ItemSummaryRecord,
  type ItemSupplierLinkRecord,
  type ItemTypeRecord,
} from "@/lib/api";
import {
  CATALOG_FIX_NAME_LABEL,
  resolveCatalogItemName,
} from "@/lib/catalog-display";
import { productDossierPath } from "@/lib/product-dossier-url";
import { type ProductEditDraft, type QuickEditKey } from "../_types";
import {
  coverImageUrl,
  effectiveSupplierUnitCost,
  effectiveOnHand,
  formatAmount,
  formatOverallStockLabel,
  familySellsPacks,
  formatStockLabel,
  isPackUnits,
  packageUnitsPerSaleFromRow,
  saleTakesLabel,
  stockFamilySources,
  toNumber,
  unitsPerSaleOf,
  usesSharedPackageStock,
} from "../_utils";
import { quickInputClass } from "../_types";
import {
  productFormFieldClass,
  productFormGrid2Class,
  productFormInputClass,
  productFormInputMonoClass,
  productFormLabelClass,
  productFormSelectClass,
} from "./product-form-styles";
import { ProductItemTimeline } from "./ProductItemTimeline";
import { PackHowItWorksButton } from "./PackHowItWorks";
import { ProductPolishDialog } from "./ProductPolishDialog";
import {
  detailCollapsibleTriggerClass,
  detailFieldRowClass,
  detailHeroClass,
  detailInlineEditClass,
  detailMetricCellWrapClass,
  detailMetricGridClass,
  detailPackageCardClass,
  detailPanelKind,
  detailPanelTone,
  detailActionBtnPrimaryClass,
  detailBadgeClass,
  detailSectionClass,
  detailSectionHeadClass,
  detailSectionLabelClass,
  detailSellingStripClass,
  detailSkuListClass,
  detailShellClass,
  detailStatCellClass,
  detailFieldLabelClass,
  detailFieldValueClass,
  detailStickyBarClass,
  detailStatValueClass,
  detailMetaClass,
} from "./product-detail-styles";

type Props = {
  detail: ItemDetailRecord;
  patchDraft: ProductEditDraft;
  supplierLinks: ItemSupplierLinkRecord[];
  variantRows: ItemSummaryRecord[];
  variantParentDisplayName: string | null;
  parentVariants: ItemSummaryRecord[] | null;
  selectedId: string | null;
  sellPrice: number | null;
  primaryCost: number | null;
  marginPct: number | null;
  canCatalogWrite: boolean;
  canInventoryWrite: boolean;
  onMedicineStockAdded?: () => void;
  canLinkSupplier: boolean;
  branches: { id: string; name: string }[];
  // quick-edit
  quickEdit: QuickEditKey;
  quickProductName: string;
  setQuickProductName: (v: string) => void;
  quickSku: string;
  setQuickSku: (v: string) => void;
  quickBarcode: string;
  setQuickBarcode: (v: string) => void;
  quickBundleQty: string;
  setQuickBundleQty: (v: string) => void;
  quickBundlePrice: string;
  setQuickBundlePrice: (v: string) => void;
  quickBuyingPrice: string;
  setQuickBuyingPrice: (v: string) => void;
  quickMargin: string;
  setQuickMargin: (v: string) => void;
  quickMinStock: string;
  setQuickMinStock: (v: string) => void;
  quickReorderLevel: string;
  setQuickReorderLevel: (v: string) => void;
  quickReorderQty: string;
  setQuickReorderQty: (v: string) => void;
  // stock quantity quick-edit
  quickStock: string;
  setQuickStock: (v: string) => void;
  saveQuickStock: () => void;
  quickStockBranchId: string;
  setQuickStockBranchId: (v: string) => void;
  quickStockUnitCost: string;
  setQuickStockUnitCost: (v: string) => void;
  quickStockBaseline: number | null;
  quickStockBaselineLoading: boolean;
  quickSaving: boolean;
  openQuickEdit: (k: Exclude<QuickEditKey, null>) => void;
  cancelQuickEdit: () => void;
  saveQuickProductName: () => void;
  saveQuickBarcode: () => void;
  saveQuickSku: () => void;
  saveQuickBundleQty: () => void;
  saveQuickBundlePrice: () => void;
  saveQuickBuyingPrice: () => void;
  saveQuickMargin: () => void;
  saveQuickMinStock: () => void;
  saveQuickReorder: () => void;
  openQuickEditAll: () => void;
  // variant inline edit
  variantInlineEditId: string | null;
  variantEditName: string;
  setVariantEditName: (v: string) => void;
  quickSavingVariant: boolean;
  startVariantRowEdit: (v: ItemSummaryRecord, e?: React.MouseEvent) => void;
  cancelVariantInlineEdit: () => void;
  saveVariantInline: () => Promise<void>;
  // drawer toggles
  setActiveDrawer: (d: string | null) => void;
  selectProduct: (id: string | null) => void;
  onOpenPackageSales?: () => void;
  onOpenBaseStock?: () => void;
  /** Shared shelf: one modal for every pack, instead of a bare quantity. */
  onOpenPackStock?: () => void;
  onOpenAddVariant?: () => void;
  /** Attach existing standalone SKUs under this family (keeps their history). */
  onOpenAttachExisting?: () => void;
  /** When provided, the panel shows a "Change department" quick action. */
  onOpenChangeItemType?: () => void;
  /** When provided, the panel shows an "Assign shelf zone" quick action. */
  onOpenChangeAisle?: () => void;
  /** Human-friendly label of the product's current department (item type). */
  itemTypeLabel?: string;
  /** Human-friendly label of the product's shelf zone. */
  aisleLabel?: string;
  isStorefrontFeatured?: boolean;
  canManageFeatured?: boolean;
  featuredBusy?: boolean;
  featuredAtCapacity?: boolean;
  onToggleFeatured?: () => void;
  /** Toggle catalog `isWeighed` (sell by kg at the till). */
  onToggleWeighed?: () => void;
  weighedBusy?: boolean;
  /**
   * Mobile sticky Edit/Photos bar. Off inside the mobile detail drawer
   * (quick actions in the panel already cover those).
   */
  showMobileStickyActions?: boolean;
  /** Full-screen mobile app layout: tighter hero, no inline action strip. */
  mobileAppLayout?: boolean;
  /** One-click restore so cashiers can search this SKU. */
  onActivateItem?: () => Promise<void>;
  /** When provided, the panel shows a "Polish with AI" quick action. */
  polishCategories?: CategoryRecord[];
  polishItemTypes?: ItemTypeRecord[];
  polishCurrencyCode?: string;
  onProductPolished?: () => void;
  /** Refresh after option stock was folded into the family's base pool. */
  onStockFolded?: () => void;
};

function PackSaleEquation({
  unitsPerPackage,
  stockSourceName,
  onEdit,
  onOpenStock,
}: {
  unitsPerPackage: number | null;
  stockSourceName: string | null;
  onEdit: () => void;
  onOpenStock?: () => void;
}) {
  const source = stockSourceName?.trim() || "the base product";
  const units =
    unitsPerPackage != null
      ? unitsPerPackage.toLocaleString(undefined, { maximumFractionDigits: 2 })
      : null;

  return (
    <div className={cn(detailPackageCardClass, "space-y-2")}>
      <div className="flex items-stretch gap-2">
        <div className="min-w-0 flex-1 border border-border/70 bg-background px-2 py-1.5">
          <p className={detailFieldLabelClass}>You sell</p>
          <p className="text-sm font-semibold tracking-tight text-foreground">
            1 pack
          </p>
        </div>
        <div
          className="flex items-center px-0.5 text-base font-medium text-foreground/35"
          aria-hidden
        >
          =
        </div>
        <div className="min-w-0 flex-[1.35] border border-border/70 bg-background px-2 py-1.5">
          <p className={detailFieldLabelClass}>Leaves the shelf</p>
          <p className="truncate text-sm font-semibold tracking-tight text-foreground">
            {units != null ? (
              <>
                <span className="tabular-nums">{units}</span> {source}
              </>
            ) : (
              source
            )}
          </p>
        </div>
      </div>
      <p className="text-[11px] leading-snug text-muted-foreground">
        {units != null
          ? `One sale takes ${units} of ${source} off the shelf. Price, cost, and margin below are for the pack. Profit uses what those ${units} cost in stock.`
          : `This sells from ${source}. Price, cost, and margin below are for the pack. Profit uses the cost of the units that leave stock.`}
      </p>
      <div className="flex flex-wrap gap-1.5">
        <PackHowItWorksButton />
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-7 px-2 text-[10px] shadow-none"
          onClick={onEdit}
        >
          Edit pack
        </Button>
        {onOpenStock ? (
          <Button
            type="button"
            size="sm"
            className="h-7 max-w-[16rem] gap-1 truncate px-2 text-[10px] shadow-none"
            onClick={onOpenStock}
          >
            <PackagePlus className="size-3" aria-hidden />
            {stockSourceName?.trim()
              ? `${stockSourceName.trim()} stock`
              : "Stock"}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function InactiveTillNotice({
  busy,
  onActivate,
}: {
  busy: boolean;
  onActivate: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-border bg-[color-mix(in_srgb,var(--destructive)_12%,var(--background))] px-2.5 py-2">
      <p className="min-w-0 text-[12px] font-medium leading-snug text-destructive">
        Hidden from the till. Cashiers can&apos;t find it in search.
      </p>
      <button
        type="button"
        className="inline-flex h-7 shrink-0 items-center gap-1 rounded-none bg-[var(--catalog-primary,#0f766e)] px-2.5 text-[11px] font-semibold tracking-tight text-white hover:bg-[color-mix(in_srgb,var(--catalog-primary,#0f766e)_86%,black)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--catalog-primary,#0f766e)] focus-visible:ring-offset-2 disabled:opacity-60"
        disabled={busy}
        onClick={onActivate}
      >
        {busy ? (
          <Loader2 className="size-3.5 animate-spin" aria-hidden />
        ) : (
          <Power className="size-3.5" aria-hidden />
        )}
        Activate
      </button>
    </div>
  );
}

export function ProductDetailPanel(props: Props) {
  const {
    detail,
    supplierLinks,
    variantRows,
    variantParentDisplayName,
    selectedId,
    sellPrice,
    primaryCost,
    marginPct,
    canCatalogWrite,
    canInventoryWrite,
    onMedicineStockAdded,
    branches,
    quickEdit,
    quickProductName,
    setQuickProductName,
    quickSku,
    setQuickSku,
    quickBarcode,
    setQuickBarcode,
    quickBundleQty,
    setQuickBundleQty,
    quickBundlePrice,
    setQuickBundlePrice,
    quickBuyingPrice,
    setQuickBuyingPrice,
    quickMargin,
    setQuickMargin,
    quickMinStock,
    setQuickMinStock,
    quickReorderLevel,
    setQuickReorderLevel,
    quickReorderQty,
    setQuickReorderQty,
    quickStock,
    setQuickStock,
    saveQuickStock,
    quickStockBranchId,
    setQuickStockBranchId,
    quickStockUnitCost,
    setQuickStockUnitCost,
    quickStockBaseline,
    quickStockBaselineLoading,
    quickSaving,
    openQuickEdit,
    cancelQuickEdit,
    saveQuickProductName,
    saveQuickBarcode,
    saveQuickSku,
    saveQuickBundleQty,
    saveQuickBundlePrice,
    saveQuickBuyingPrice,
    saveQuickMargin,
    saveQuickMinStock,
    saveQuickReorder,
    openQuickEditAll,
    variantInlineEditId,
    variantEditName,
    setVariantEditName,
    quickSavingVariant,
    startVariantRowEdit,
    cancelVariantInlineEdit,
    saveVariantInline,
    setActiveDrawer,
    selectProduct,
    onOpenPackageSales,
    onOpenBaseStock,
    onOpenPackStock,
    onOpenAddVariant,
    onOpenAttachExisting,
    onOpenChangeItemType,
    onOpenChangeAisle,
    itemTypeLabel,
    aisleLabel,
    isStorefrontFeatured = false,
    canManageFeatured = false,
    featuredBusy = false,
    featuredAtCapacity = false,
    onToggleFeatured,
    onToggleWeighed,
    weighedBusy = false,
    onActivateItem,
    showMobileStickyActions = true,
    mobileAppLayout = false,
    polishCategories,
    polishItemTypes,
    polishCurrencyCode,
    onProductPolished,
    onStockFolded,
  } = props;

  const [activating, setActivating] = useState(false);
  const [foldBusyId, setFoldBusyId] = useState<string | null>(null);
  const [foldNote, setFoldNote] = useState<string | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [polishOpen, setPolishOpen] = useState(false);
  const [suppliersOpen, setSuppliersOpen] = useState(
    supplierLinks.length > 0 && supplierLinks.length <= 3,
  );
  const [variantsOpen, setVariantsOpen] = useState(true);

  const visibleSupplierLinks = useMemo(
    () => supplierLinks.filter((link) => isRealSupplierLink(link)),
    [supplierLinks],
  );
  const hasOnlyPlaceholderSupplier =
    supplierLinks.length > 0 && visibleSupplierLinks.length === 0;

  const panelKind = detailPanelKind(detail, variantRows.length);
  const isChildVariant = !!detail.variantOfItemId?.trim();
  // Pharmacy: a pack or size follows its parent's class, so only the parent shows the block.
  const dashboard = useDashboard();
  const showMedicineSection = isPharmacyBusiness(dashboard.business) && !isChildVariant;
  const canManageMedicines = hasPermission(dashboard.me?.permissions, Permission.PharmacyManage);
  // A supplier's shop: minimum order and quantity prices, on anything that is itself sold.
  const showTradeTerms = isSupplierBusiness(dashboard.business) && panelKind !== "group";
  const canSetTradeTerms = hasPermission(dashboard.me?.permissions, Permission.PricingSellPriceSet);
  const parentProductId = detail.variantOfItemId?.trim() || null;
  const openAddVariant =
    onOpenAddVariant ?? (() => setActiveDrawer("add-variant"));
  const canToggleFeatured =
    canManageFeatured &&
    !!onToggleFeatured &&
    (panelKind === "standalone" || panelKind === "variant");
  const canAddPackageSales =
    canCatalogWrite && panelKind !== "group" && !!onOpenPackageSales;
  const panelTone = detailPanelTone(panelKind);
  const isParentish = panelKind === "group" || panelKind === "parent";

  const saveCancelBtns = (onSave: () => void) => (
    <div className="flex shrink-0 gap-1.5">
      <Button
        type="button"
        size="sm"
        className="h-7 gap-1 rounded-none bg-[var(--catalog-primary,#0f766e)] px-2 text-[10px] text-white hover:bg-[color-mix(in_srgb,var(--catalog-primary,#0f766e)_88%,#000)]"
        disabled={quickSaving}
        onClick={onSave}
      >
        <Save className="size-3" />
        Save
      </Button>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="h-7 rounded-none px-2 text-[10px]"
        disabled={quickSaving}
        onClick={cancelQuickEdit}
      >
        Cancel
      </Button>
    </div>
  );

  const onInlineEnter = (onSave: () => void) => (e: React.KeyboardEvent) => {
    if (e.key !== "Enter" || e.shiftKey) return;
    const tag = (e.target as HTMLElement).tagName;
    if (tag === "TEXTAREA") return;
    e.preventDefault();
    onSave();
  };

  const inlineEdit = (
    label: string,
    onSave: () => void,
    input: React.ReactNode,
    trailing?: React.ReactNode,
  ) => (
    <div className={detailInlineEditClass} onKeyDown={onInlineEnter(onSave)}>
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-0 flex-1">
          <span className={cn(productFormLabelClass, "mb-1 block")}>
            {label}
          </span>
          {input}
        </label>
        {trailing}
        {saveCancelBtns(onSave)}
      </div>
    </div>
  );

  const fieldBtn = (
    label: string,
    value: string,
    key: Exclude<QuickEditKey, null>,
    mono = false,
  ) => (
    <button
      type="button"
      className={detailFieldRowClass}
      onClick={() => openQuickEdit(key)}
    >
      <div className="min-w-0">
        <p className={detailFieldLabelClass}>{label}</p>
        <p
          className={cn(
            detailFieldValueClass,
            mono && "font-mono",
            key === "bundlePrice" && "font-bold tabular-nums",
          )}
        >
          {value}
        </p>
      </div>
      <Pencil
        className="size-3 shrink-0 text-muted-foreground/30 transition-colors group-hover:text-primary"
        aria-hidden
      />
    </button>
  );

  const sharedStock = usesSharedPackageStock(detail);
  const sellsPacks = familySellsPacks(stockFamilySources(detail, variantRows));
  const openPackStock =
    sellsPacks && canInventoryWrite && onOpenPackStock
      ? onOpenPackStock
      : undefined;
  const stockLevel = effectiveOnHand(detail);
  const stockLabel = formatStockLabel(detail);
  const overallStockLabel = formatOverallStockLabel(detail);
  const minStock = toNumber(detail.minStockLevel);
  const stockLow =
    !sharedStock &&
    stockLevel != null &&
    minStock != null &&
    stockLevel <= minStock;
  const packageVariants = variantRows.filter((v) => v.packageVariant);
  const optionVariants = variantRows.filter((v) => !v.packageVariant);
  const unitsPerPackage = packageUnitsPerSaleFromRow(detail);
  // One unit per sale is a shared selling unit, not a pack — keep pack wording off it.
  const packsInBulk = sharedStock && isPackUnits(unitsPerPackage);
  const siblingWithOwnStock = variantRows.filter(
    (v: ItemSummaryRecord) =>
      v.id !== detail.id &&
      !v.packageVariant &&
      (toNumber(v.stockQty) ?? 0) > 0,
  );
  const packagePoolEmpty =
    sharedStock &&
    (toNumber(detail.baseStockQty) ?? stockLevel ?? 0) <= 0 &&
    siblingWithOwnStock.length > 0;

  // G4 repair: fold a sibling option's own stock into the family's base pool
  // in one tap (paired ledger adjustment, atomic server-side).
  const foldSiblingStock = async (v: ItemSummaryRecord) => {
    if (foldBusyId) return;
    const label = v.variantName?.trim() || v.name;
    setFoldBusyId(v.id);
    setFoldNote(null);
    try {
      const res = await foldVariantStockIntoBase({
        itemId: v.id,
        notes: "Repair: moved option stock into the base pool",
      });
      const moved = Number(res.movedBaseUnits) || 0;
      setFoldNote(
        moved > 0
          ? `Moved ${moved} unit${moved === 1 ? "" : "s"} from “${label}” into the base pool. Packs can sell again.`
          : `“${label}” had no stock left to move.`,
      );
      onStockFolded?.();
    } catch (err) {
      setFoldNote(
        err instanceof Error
          ? err.message
          : `Could not move stock from “${label}”.`,
      );
    } finally {
      setFoldBusyId(null);
    }
  };

  const statInputClass = cn(
    productFormInputClass,
    "h-8 w-full px-2 text-xs font-bold tabular-nums",
  );

  const statMiniActions = (onSave: () => void) => (
    <div className="mt-1.5 flex gap-1">
      <Button
        type="button"
        size="sm"
        className="h-6 flex-1 rounded px-1.5 text-[9px]"
        disabled={quickSaving}
        onClick={onSave}
      >
        Save
      </Button>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="h-6 flex-1 rounded px-1.5 text-[9px]"
        disabled={quickSaving}
        onClick={cancelQuickEdit}
      >
        Cancel
      </Button>
    </div>
  );

  const renderPricingStatCell = (
    label: string,
    display: string,
    editKey: Exclude<QuickEditKey, null>,
    onSave: () => void,
    opts: {
      canEdit: boolean;
      highlight?: "success" | "danger" | "default";
      valueClass?: string;
      isEmpty?: boolean;
      onActivate?: () => void;
      editContent?: React.ReactNode;
      /** Secondary line under the value (e.g. overall stock). */
      hint?: string;
    },
  ) => {
    const isEditing = quickEdit === editKey;
    const highlight = opts.highlight ?? "default";
    return (
      <div
        key={label}
        className={cn(
          detailStatCellClass(highlight),
          detailMetricCellWrapClass,
          isEditing && "bg-white ring-1 ring-inset ring-border",
        )}
      >
        <p className={detailFieldLabelClass}>{label}</p>
        {isEditing && opts.editContent ? (
          <div className="mt-1" onKeyDown={onInlineEnter(onSave)}>
            {opts.editContent}
          </div>
        ) : isEditing ? (
          <p
            className={cn(
              detailStatValueClass,
              "text-[12px] font-medium text-foreground/50",
            )}
          >
            Editing…
          </p>
        ) : (
          <button
            type="button"
            disabled={!opts.canEdit}
            onClick={() => {
              if (opts.onActivate) {
                opts.onActivate();
              } else {
                openQuickEdit(editKey);
              }
            }}
            className={cn(
              "group/stat mt-0.5 w-full text-left",
              opts.canEdit &&
                "cursor-pointer transition-colors hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring/30",
              !opts.canEdit && "cursor-default",
            )}
          >
            <p
              className={cn(
                detailStatValueClass,
                opts.isEmpty
                  ? "text-[11px] font-medium text-foreground/35"
                  : "text-[13px] font-semibold",
                opts.valueClass,
              )}
            >
              {display}
            </p>
            {opts.hint ? (
              <p className="mt-0.5 text-[10px] tabular-nums leading-snug text-foreground/40">
                {opts.hint}
              </p>
            ) : null}
            {opts.canEdit ? (
              <span className="mt-0.5 flex items-center gap-0.5 text-[9px] font-medium text-foreground/40 opacity-100 transition-opacity sm:opacity-0 sm:group-hover/stat:opacity-100 sm:group-focus-visible/stat:opacity-100">
                <Pencil className="size-2.5" aria-hidden />
                Tap to edit
              </span>
            ) : null}
          </button>
        )}
      </div>
    );
  };

  const thumbUrl = coverImageUrl(detail);
  // The API's `name` is already the canonical ProductDisplayName (family + option).
  // Re-joining here used to collapse a variant to its bare family whenever the
  // variant label was missing, so the panel disagreed with receipts and stock.
  const displayName = resolveCatalogItemName(detail);
  const titleInitial = (
    displayName.needsNameFix && displayName.label === CATALOG_FIX_NAME_LABEL
      ? "?"
      : displayName.label.charAt(0)
  ).toUpperCase();
  const heroTitle =
    isParentish && variantRows.length > 0
      ? `${displayName.label} (${variantRows.length})`
      : displayName.label;
  const shelfDisplay =
    sellPrice != null
      ? { text: formatAmount(sellPrice), empty: false }
      : {
          text:
            panelKind === "group" ? "Price on variants" : "No sell price set",
          empty: true,
        };
  const costDisplay =
    primaryCost != null
      ? { text: formatAmount(primaryCost), empty: false }
      : { text: "No cost set", empty: true };
  const marginDisplay =
    sellPrice == null || sellPrice <= 0
      ? { text: "No sell price set", empty: true }
      : primaryCost == null
        ? { text: "No cost set", empty: true }
        : marginPct != null
          ? { text: `${marginPct.toFixed(1)}%`, empty: false }
          : { text: "—", empty: true };

  const KindIcon = panelKind === "variant" ? Layers : Package;
  const kindLabel =
    panelKind === "variant"
      ? "Variant"
      : panelKind === "group"
        ? "Group"
        : panelKind === "parent"
          ? `Parent · ${variantRows.length} variant${variantRows.length === 1 ? "" : "s"}`
          : "Standalone";

  const variantCountLabel =
    variantRows.length > 0
      ? `${variantRows.length} SKU${variantRows.length === 1 ? "" : "s"}`
      : null;

  return (
    <div
      className={cn(
        detailShellClass,
        showMobileStickyActions && "pb-[4.5rem] lg:pb-0",
        mobileAppLayout && "pb-1",
      )}
    >
      {/* Hero */}
      <div
        className={cn(
          detailHeroClass,
          mobileAppLayout && "border-0 bg-transparent p-0 shadow-none sm:p-0",
        )}
      >
        <div
          className={cn(
            "flex items-start gap-2.5",
            mobileAppLayout && "gap-3.5",
          )}
        >
          {isParentish && !thumbUrl ? (
            <span
              className={cn(
                "flex shrink-0 items-center justify-center rounded-none border border-dashed font-semibold tracking-tight",
                mobileAppLayout
                  ? "size-14 text-base"
                  : "size-10 text-sm sm:size-11",
                panelTone.accentLight,
              )}
            >
              {titleInitial}
            </span>
          ) : (
            <div
              className={cn(
                "relative shrink-0 overflow-hidden rounded-none border border-border bg-white",
                mobileAppLayout ? "size-14" : "size-10 sm:size-11",
              )}
            >
              {thumbUrl ? (
                <Image
                  src={thumbUrl}
                  alt=""
                  fill
                  className="object-cover"
                  sizes="48px"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center">
                  <Package className="size-5 text-foreground/30" aria-hidden />
                </div>
              )}
            </div>
          )}
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap gap-1">
              <span className={cn(detailBadgeClass, panelTone.badge)}>
                <KindIcon className="size-2.5" aria-hidden />
                {kindLabel}
              </span>
              {detail.active === false && (
                <span
                  className={cn(
                    detailBadgeClass,
                    "border-destructive/30 text-destructive",
                  )}
                >
                  Inactive
                </span>
              )}
              {!mobileAppLayout && detail.webPublished ? (
                <span className={detailBadgeClass}>Online</span>
              ) : null}
              {isStorefrontFeatured && (
                <span className={detailBadgeClass}>
                  <Star className="size-2.5 fill-current" aria-hidden />
                  Featured
                </span>
              )}
              {packsInBulk ? (
                <span className={detailBadgeClass}>
                  <Boxes className="size-2.5" aria-hidden />
                  Package
                </span>
              ) : sharedStock ? (
                // A one-unit Single that sells from its family's stock — not a pack.
                <span
                  className={detailBadgeClass}
                  title="Sells one at a time from the main product's stock"
                >
                  <Boxes className="size-2.5" aria-hidden />
                  Shares stock
                </span>
              ) : null}
              {detail.isWeighed === true && (
                <span className={detailBadgeClass}>
                  <Scale className="size-2.5" aria-hidden />
                  By weight
                </span>
              )}
            </div>
            {!mobileAppLayout ? (
              <div className="flex items-start justify-between gap-2">
                <h3
                  className={cn(
                    "text-[15px] font-semibold leading-snug tracking-tight text-foreground",
                    displayName.needsNameFix &&
                      "text-amber-800 dark:text-amber-300",
                  )}
                >
                  {heroTitle}
                </h3>
                <Link
                  href={productDossierPath(detail)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-none px-1.5 py-0.5 text-[11px] font-medium text-foreground/55 underline-offset-2 hover:text-foreground hover:underline"
                >
                  <LineChart className="size-3" aria-hidden />
                  Ledger
                </Link>
              </div>
            ) : null}
            <div
              className={cn(
                "flex flex-wrap items-center gap-x-2 gap-y-0.5",
                detailMetaClass,
              )}
            >
              {detail.sku && (
                <span className="font-mono text-[11px] font-medium text-foreground/80">
                  {detail.sku}
                </span>
              )}
              {detail.barcode && (
                <span className="font-mono text-[11px] text-foreground/40">
                  {detail.barcode}
                </span>
              )}
              {detail.brand && (
                <span className={detailBadgeClass}>{detail.brand}</span>
              )}
              {detail.size && (
                <span className={detailBadgeClass}>{detail.size}</span>
              )}
              {detail.variantName && (
                <span className="text-[11px] font-medium tracking-tight text-foreground/70">
                  {detail.variantName}
                </span>
              )}
            </div>
            {isChildVariant && variantParentDisplayName && parentProductId ? (
              <p className={cn(detailMetaClass, "leading-snug")}>
                One of{" "}
                <span className="tabular-nums text-foreground/80">
                  {Math.max(variantRows.length, 1)}
                </span>{" "}
                SKUs under{" "}
                <button
                  type="button"
                  className="font-medium text-foreground underline-offset-2 hover:underline"
                  onClick={() => selectProduct(parentProductId)}
                >
                  {variantParentDisplayName}
                </button>
              </p>
            ) : null}
          </div>
        </div>
      </div>

      {detail.active === false && canCatalogWrite && onActivateItem ? (
        <InactiveTillNotice
          busy={activating}
          onActivate={() => {
            if (activating) return;
            setActivating(true);
            void onActivateItem().finally(() => setActivating(false));
          }}
        />
      ) : null}

      {/* Quick actions */}
      {!mobileAppLayout ? (
        <div className={cn(detailSellingStripClass, "gap-1.5")}>
          <button
            type="button"
            className={detailActionBtnPrimaryClass}
            onClick={() => setActiveDrawer("edit-product")}
          >
            <PencilLine className="size-3" aria-hidden />
            Edit
          </button>
          <button
            type="button"
            className={detailActionBtnPrimaryClass}
            onClick={() => setActiveDrawer("photos")}
          >
            <Camera className="size-3" aria-hidden />
            Photos
          </button>
          {canCatalogWrite && polishCategories ? (
            <button
              type="button"
              className={cn(detailActionBtnPrimaryClass, "text-primary")}
              onClick={() => setPolishOpen(true)}
              title="AI review of name, description, category, pricing and stock"
            >
              <Sparkles className="size-3" aria-hidden />
              Polish
            </button>
          ) : null}
          {canCatalogWrite && onOpenChangeItemType ? (
            <button
              type="button"
              className={detailActionBtnPrimaryClass}
              onClick={onOpenChangeItemType}
              title={
                itemTypeLabel
                  ? `Current department: ${itemTypeLabel}`
                  : "Change department"
              }
            >
              <Layers className="size-3" aria-hidden />
              <span className="max-w-[7rem] truncate">
                {itemTypeLabel ? itemTypeLabel : "Department"}
              </span>
            </button>
          ) : null}
          {canCatalogWrite && onOpenChangeAisle ? (
            <button
              type="button"
              className={detailActionBtnPrimaryClass}
              onClick={onOpenChangeAisle}
              title={
                aisleLabel
                  ? `Current shelf zone: ${aisleLabel}`
                  : "Assign shelf zone"
              }
            >
              <MapPin className="size-3" aria-hidden />
              <span className="max-w-[7rem] truncate">
                {aisleLabel ? aisleLabel : "Shelf zone"}
              </span>
            </button>
          ) : null}
          {canToggleFeatured ? (
            <button
              type="button"
              className={cn(
                detailActionBtnPrimaryClass,
                isStorefrontFeatured &&
                  "border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-100",
              )}
              disabled={
                featuredBusy || (!isStorefrontFeatured && featuredAtCapacity)
              }
              onClick={onToggleFeatured}
              title={
                isStorefrontFeatured
                  ? "Remove from storefront featured list"
                  : featuredAtCapacity
                    ? "Featured list is full (max 12)"
                    : "Pin on your public storefront home"
              }
            >
              {featuredBusy ? (
                <Loader2 className="size-3 animate-spin" aria-hidden />
              ) : (
                <Star
                  className={cn(
                    "size-3",
                    isStorefrontFeatured && "fill-current text-amber-600",
                  )}
                  aria-hidden
                />
              )}
              {isStorefrontFeatured ? "Featured" : "Feature"}
            </button>
          ) : null}
          {canCatalogWrite ? (
            <button
              type="button"
              className={detailActionBtnPrimaryClass}
              onClick={openAddVariant}
              title={
                isChildVariant && variantParentDisplayName
                  ? `Add another SKU under ${variantParentDisplayName}`
                  : "Add a variant SKU to this product"
              }
            >
              {isChildVariant ? (
                <GitBranchPlus className="size-3" aria-hidden />
              ) : (
                <Layers className="size-3" aria-hidden />
              )}
              {isChildVariant ? "Sibling" : "Variant"}
            </button>
          ) : null}
        </div>
      ) : null}

      {packsInBulk ? (
        <PackSaleEquation
          unitsPerPackage={unitsPerPackage}
          stockSourceName={variantParentDisplayName}
          onEdit={() => setActiveDrawer("edit-product")}
          onOpenStock={onOpenBaseStock}
        />
      ) : null}

      {/* Commerce metrics */}
      <section id="product-commerce" className={detailSectionClass}>
        <header className={detailSectionHeadClass}>
          <CircleDollarSign
            className="size-3.5 text-foreground/35"
            aria-hidden
          />
          <span className={detailSectionLabelClass}>Commerce</span>
          {stockLow ? (
            <span
              className={cn(
                detailBadgeClass,
                "ml-auto border-destructive/30 text-destructive",
              )}
            >
              Low stock
            </span>
          ) : null}
        </header>
        <div className={detailMetricGridClass}>
          {renderPricingStatCell(
            packsInBulk ? "Pack price" : "Shelf",
            shelfDisplay.text,
            "bundlePrice",
            saveQuickBundlePrice,
            {
              canEdit: canCatalogWrite,
              isEmpty: shelfDisplay.empty,
              valueClass: shelfDisplay.empty ? undefined : "font-bold",
              editContent: (
                <>
                  <input
                    autoFocus
                    className={statInputClass}
                    inputMode="decimal"
                    value={quickBundlePrice}
                    onChange={(e) => setQuickBundlePrice(e.target.value)}
                    placeholder="0.00"
                    aria-label="Shelf price"
                  />
                  {statMiniActions(saveQuickBundlePrice)}
                </>
              ),
            },
          )}
          {renderPricingStatCell(
            packsInBulk ? "Pack cost" : "Cost",
            costDisplay.text,
            "buyingPrice",
            saveQuickBuyingPrice,
            {
              canEdit: canCatalogWrite,
              isEmpty: costDisplay.empty,
              editContent: (
                <>
                  <input
                    autoFocus
                    className={statInputClass}
                    inputMode="decimal"
                    value={quickBuyingPrice}
                    onChange={(e) => setQuickBuyingPrice(e.target.value)}
                    placeholder="0.00"
                    aria-label="Cost price"
                  />
                  {statMiniActions(saveQuickBuyingPrice)}
                </>
              ),
            },
          )}
          {renderPricingStatCell(
            packsInBulk ? "Pack margin" : "Margin",
            marginDisplay.text,
            "margin",
            saveQuickMargin,
            {
              canEdit: canCatalogWrite,
              isEmpty: marginDisplay.empty,
              highlight:
                !marginDisplay.empty && marginPct != null && marginPct > 0
                  ? "success"
                  : "default",
              valueClass:
                !marginDisplay.empty && marginPct != null && marginPct > 0
                  ? "text-emerald-600 dark:text-emerald-400"
                  : undefined,
              hint: packsInBulk ? "Against the pack cost" : undefined,
              editContent: (
                <>
                  <input
                    autoFocus
                    className={statInputClass}
                    inputMode="decimal"
                    value={quickMargin}
                    onChange={(e) => setQuickMargin(e.target.value)}
                    placeholder="%"
                    aria-label="Margin percent"
                  />
                  <p className="mt-1 text-[9px] leading-snug text-muted-foreground">
                    Updates shelf from cost
                  </p>
                  {statMiniActions(saveQuickMargin)}
                </>
              ),
            },
          )}
          {renderPricingStatCell(
            sharedStock ? "Available" : "Stock",
            stockLabel,
            "stock",
            () => void saveQuickStock(),
            {
              canEdit: openPackStock
                ? true
                : sharedStock && canInventoryWrite && !!onOpenBaseStock
                  ? true
                  : canInventoryWrite && !sharedStock,
              highlight: stockLow ? "danger" : "default",
              valueClass: stockLow
                ? "text-destructive font-semibold"
                : "font-semibold",
              onActivate: openPackStock
                ? openPackStock
                : sharedStock && onOpenBaseStock
                  ? onOpenBaseStock
                  : undefined,
              hint:
                overallStockLabel !== "—"
                  ? `Overall ${overallStockLabel}`
                  : undefined,
            },
          )}
        </div>
        {quickEdit === "stock" && !sharedStock && !openPackStock && canInventoryWrite ? (
          <div
            className="border-t border-border/40 bg-white px-2.5 py-2"
            onKeyDown={onInlineEnter(() => void saveQuickStock())}
          >
            <div className="flex flex-wrap items-end gap-2">
              <label className="min-w-[7.5rem] flex-1">
                <span className={cn(productFormLabelClass, "mb-0.5 block")}>
                  Branch
                </span>
                <select
                  className={cn(productFormSelectClass, "h-8")}
                  value={quickStockBranchId}
                  onChange={(e) => setQuickStockBranchId(e.target.value)}
                >
                  <option value="">— Select —</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="w-[5.5rem] shrink-0">
                <span className={cn(productFormLabelClass, "mb-0.5 block")}>
                  Stock
                </span>
                <input
                  autoFocus
                  className={cn(productFormInputClass, "h-8")}
                  inputMode="decimal"
                  value={quickStock}
                  onChange={(e) => setQuickStock(e.target.value)}
                  placeholder="0"
                  aria-label="Stock quantity"
                />
              </label>
              {(() => {
                const next = Number(quickStock.trim());
                const base = quickStockBaseline ?? 0;
                const needsCost = Number.isFinite(next) && next > base + 0.0001;
                if (!needsCost) return null;
                return (
                  <label className="w-[5.5rem] shrink-0">
                    <span className={cn(productFormLabelClass, "mb-0.5 block")}>
                      Unit cost
                    </span>
                    <input
                      className={cn(productFormInputClass, "h-8")}
                      inputMode="decimal"
                      value={quickStockUnitCost}
                      onChange={(e) => setQuickStockUnitCost(e.target.value)}
                      placeholder="0.00"
                    />
                  </label>
                );
              })()}
              {saveCancelBtns(() => void saveQuickStock())}
            </div>
            {quickStockBaselineLoading ? (
              <p className="mt-1 text-[10px] text-muted-foreground">
                Loading in-store stock…
              </p>
            ) : quickStockBaseline != null ? (
              <p className="mt-1 text-[10px] tabular-nums text-muted-foreground">
                Now {formatAmount(quickStockBaseline)}
                {(() => {
                  const next = Number(quickStock.trim());
                  if (!Number.isFinite(next) || quickStock.trim() === "") {
                    return null;
                  }
                  const d =
                    Math.round((next - quickStockBaseline) * 10000) / 10000;
                  if (Math.abs(d) < 0.0001) return null;
                  return (
                    <span>
                      {" "}
                      → {formatAmount(next)}
                      {d > 0
                        ? ` (+${formatAmount(d)})`
                        : ` (${formatAmount(d)})`}
                    </span>
                  );
                })()}
              </p>
            ) : null}
          </div>
        ) : null}
        {visibleSupplierLinks.length === 0 && canCatalogWrite ? (
          <p className="border-t border-border/40 px-3 py-1.5 text-[11px] text-muted-foreground">
            {hasOnlyPlaceholderSupplier ? (
              <>
                <UnlinkedSupplierBadge className="mr-1 align-middle" />
                <button
                  type="button"
                  className="font-medium text-primary transition-colors hover:text-primary/80"
                  onClick={() => setActiveDrawer("edit-product")}
                >
                  Link a supplier
                </button>{" "}
                to replace the placeholder and track cost &amp; margin.
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="font-medium text-primary transition-colors hover:text-primary/80"
                  onClick={() => setActiveDrawer("edit-product")}
                >
                  Link a supplier
                </button>{" "}
                for cost &amp; margin.
              </>
            )}
          </p>
        ) : null}
      </section>

      {/* Selling options — compact strip (packages + weight) */}
      {(canAddPackageSales ||
        (canCatalogWrite && panelKind !== "group" && onToggleWeighed) ||
        packageVariants.length > 0) &&
      !sharedStock ? (
        <div
          className={detailSellingStripClass}
          role="group"
          aria-label="Selling options"
        >
          {canAddPackageSales || packageVariants.length > 0 ? (
            <div className="flex min-w-0 flex-1 items-center gap-1.5">
              <Boxes
                className="size-3.5 shrink-0 text-foreground/40"
                aria-hidden
              />
              <span className={cn("truncate", detailMetaClass)}>
                {packageVariants.length > 0 ? (
                  <>
                    <span className="tabular-nums text-foreground/80">
                      {packageVariants.length}
                    </span>{" "}
                    pack{packageVariants.length === 1 ? "" : "s"}
                  </>
                ) : (
                  <span>No packs yet</span>
                )}
              </span>
              <div className="ml-auto flex shrink-0 items-center gap-1.5">
                <PackHowItWorksButton />
                {canAddPackageSales && packageVariants.length === 0 ? (
                  <Button
                    type="button"
                    size="sm"
                    className="h-7 shrink-0 gap-1 px-2 text-[10px] shadow-none"
                    onClick={onOpenPackageSales}
                  >
                    <PackagePlus className="size-3" aria-hidden />
                    Add package
                  </Button>
                ) : null}
              </div>
            </div>
          ) : null}
          {canCatalogWrite && panelKind !== "group" && onToggleWeighed ? (
            <div
              className={cn(
                "flex items-center gap-1.5",
                (canAddPackageSales || packageVariants.length > 0) &&
                  "border-l border-border pl-3",
              )}
            >
              <Scale
                className="size-3.5 shrink-0 text-foreground/40"
                aria-hidden
              />
              <button
                type="button"
                disabled={weighedBusy}
                onClick={onToggleWeighed}
                className={cn(
                  detailActionBtnPrimaryClass,
                  detail.isWeighed === true &&
                    "border-[var(--catalog-primary,#0f766e)] bg-[var(--catalog-primary,#0f766e)] text-white hover:bg-[color-mix(in_srgb,var(--catalog-primary,#0f766e)_88%,#000)] hover:text-white",
                  weighedBusy && "opacity-60",
                )}
                title={
                  detail.isWeighed === true
                    ? "Turn off sell by weight"
                    : "Sell by weight at the till"
                }
              >
                {weighedBusy ? (
                  <Loader2 className="size-3 animate-spin" aria-hidden />
                ) : null}
                {detail.isWeighed === true
                  ? `By ${(detail.unitType ?? "kg").trim() || "kg"}`
                  : "By weight"}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Purchase packaging — how this product is bought (ADR 0036) */}
      {detail.packs && detail.packs.length > 0 ? (
        <div
          className={cn(
            detailSectionClass,
            "flex flex-wrap items-center gap-x-2 gap-y-1.5 border-b border-border px-2.5 py-2",
          )}
          role="group"
          aria-label="Purchase packaging"
        >
          <span className="flex items-center gap-1.5">
            <Package className="size-3.5 shrink-0 text-foreground/40" aria-hidden />
            <span className={detailMetaClass}>Bought as</span>
          </span>
          <div className="flex flex-wrap gap-1">
            {detail.packs.map((pack) => (
              <span
                key={pack.id}
                className="inline-flex items-center gap-1 border border-border bg-muted/25 px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-foreground/80"
                title={
                  pack.defaultPurchase
                    ? "Default purchase unit on new receipts"
                    : undefined
                }
              >
                {pack.packUnit} ×{Number(pack.unitsPerPack)}
                {pack.innerPackUnit && pack.innerPackCount
                  ? ` · ${Number(pack.innerPackCount)} ${pack.innerPackUnit}s`
                  : ""}
                {pack.defaultPurchase ? (
                  <Star className="size-2.5 text-primary" aria-hidden />
                ) : null}
              </span>
            ))}
          </div>
        </div>
      ) : null}

      {/* Compact alerts */}
      {packagePoolEmpty ? (
        <div
          className={cn(
            "border px-3 py-2.5 text-xs leading-relaxed",
            "border-amber-500/25 bg-amber-500/[0.06] text-muted-foreground",
          )}
          role="status"
        >
          <span className="font-medium text-foreground">Stock mismatch:</span>{" "}
          base pool is empty while{" "}
          {siblingWithOwnStock
            .map((v: ItemSummaryRecord) => v.variantName?.trim() || v.name)
            .join(", ")}{" "}
          {siblingWithOwnStock.length === 1 ? "holds" : "hold"} the stock, so
          pack sizes can&apos;t sell from the shared shelf.
          {canInventoryWrite ? (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {siblingWithOwnStock.map((v: ItemSummaryRecord) => {
                const label = v.variantName?.trim() || v.name;
                const qty = toNumber(v.stockQty) ?? 0;
                const busyFold = foldBusyId === v.id;
                return (
                  <Button
                    key={v.id}
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 gap-1.5 border-amber-500/40 bg-background px-2.5 text-[11px] font-semibold"
                    disabled={foldBusyId !== null}
                    onClick={() => void foldSiblingStock(v)}
                  >
                    {busyFold ? (
                      <Loader2 className="size-3 animate-spin" aria-hidden />
                    ) : null}
                    Move {qty > 0 ? `${qty} ` : ""}from “{label}” into the base
                    pool
                  </Button>
                );
              })}
            </div>
          ) : (
            <>
              {" "}
              Ask someone with inventory access to move that quantity to{" "}
              <span className="font-medium text-foreground">
                {variantParentDisplayName ?? "the parent"}
              </span>
              .
            </>
          )}
          {foldNote ? (
            <p className="mt-1.5 font-medium text-foreground" role="status">
              {foldNote}
            </p>
          ) : null}
        </div>
      ) : null}

      {showTradeTerms ? (
        <ProductTradeTermsSection
          itemId={detail.id}
          canEdit={canSetTradeTerms}
          className={cn(detailSectionClass, "border-b border-border px-2.5 py-2.5")}
          labelClassName={detailSectionLabelClass}
        />
      ) : null}

      {showMedicineSection ? (
        <ProductMedicineSection
          itemId={detail.id}
          itemName={detail.name}
          canManage={canManageMedicines}
          onStockAdded={onMedicineStockAdded}
          className={cn(detailSectionClass, "border-b border-border px-2.5 py-2.5")}
          labelClassName={detailSectionLabelClass}
        />
      ) : null}

      {/* SKUs — variants & packages */}
      <section className={detailSectionClass}>
        <button
          type="button"
          className={detailCollapsibleTriggerClass}
          onClick={() => setVariantsOpen((o) => !o)}
          aria-expanded={variantsOpen}
        >
          <Layers
            className="size-3.5 shrink-0 text-foreground/35"
            aria-hidden
          />
          <span className={detailSectionLabelClass}>
            {isChildVariant
              ? "Sibling SKUs"
              : packageVariants.length > 0 && optionVariants.length === 0
                ? "Package sizes"
                : "SKUs & variants"}
          </span>
          {variantCountLabel ? (
            <span className={cn(detailBadgeClass, "tabular-nums")}>
              {variantCountLabel}
            </span>
          ) : null}
          <span className="ml-auto text-foreground/35">
            {variantsOpen ? (
              <ChevronUp className="size-4" aria-hidden />
            ) : (
              <ChevronDown className="size-4" aria-hidden />
            )}
          </span>
        </button>
        {variantsOpen ? (
          <>
            {isChildVariant && variantParentDisplayName ? (
              <div className="border-t border-border bg-white px-3 py-2">
                <p className={cn("leading-relaxed", detailMetaClass)}>
                  More sizes or options for{" "}
                  <span className="text-foreground/80">
                    {variantParentDisplayName}
                  </span>
                  . New siblings share the same parent in your catalog.
                </p>
                {canCatalogWrite ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="mt-2 h-8 gap-1.5 text-xs shadow-none"
                    onClick={openAddVariant}
                  >
                    <GitBranchPlus className="size-3.5" aria-hidden />
                    Add sibling SKU
                  </Button>
                ) : null}
              </div>
            ) : null}
            {!isChildVariant &&
            (canCatalogWrite ||
              (canAddPackageSales && packageVariants.length > 0)) ? (
              <div className="flex flex-wrap gap-1.5 border-t border-border bg-white px-3 py-1.5">
                {canAddPackageSales && packageVariants.length > 0 ? (
                  <Button
                    type="button"
                    size="sm"
                    className="h-7 gap-1 text-[11px] shadow-none"
                    onClick={onOpenPackageSales}
                  >
                    <Boxes className="size-3.5" aria-hidden />
                    Add package
                  </Button>
                ) : null}
                {canCatalogWrite ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 gap-1 text-[11px] shadow-none"
                    onClick={openAddVariant}
                  >
                    <PackagePlus className="size-3.5" aria-hidden />
                    Add variant
                  </Button>
                ) : null}
                {canCatalogWrite && onOpenAttachExisting ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 gap-1 text-[11px] shadow-none"
                    onClick={onOpenAttachExisting}
                  >
                    <GitBranchPlus className="size-3.5" aria-hidden />
                    Attach existing
                  </Button>
                ) : null}
              </div>
            ) : null}
            {variantRows.length === 0 ? (
              <div className="flex flex-col items-center gap-2 border-t border-border/40 px-4 py-5 text-center">
                <div className="flex size-9 items-center justify-center border border-dashed border-border/60 bg-white">
                  <Layers
                    className="size-4 text-muted-foreground/50"
                    aria-hidden
                  />
                </div>
                <div className="max-w-[14rem] space-y-0.5">
                  <p className="text-xs font-medium text-foreground">
                    No SKUs yet
                  </p>
                  <p className="text-[11px] leading-relaxed text-muted-foreground">
                    Use Add package, Add variant, or Attach existing above.
                  </p>
                </div>
              </div>
            ) : (
              <div className={detailSkuListClass}>
                {variantRows.map((v) => {
                  const vThumb = itemListThumbnailUrl(v);
                  const vSelected = selectedId === v.id;
                  const editing = variantInlineEditId === v.id;
                  return (
                    <Fragment key={v.id}>
                      <div
                        role="button"
                        tabIndex={0}
                        className={cn(
                          "flex cursor-pointer items-center gap-2 px-2.5 py-1.5 transition-colors",
                          !vSelected && panelTone.variantRowHover,
                          vSelected && panelTone.variantRowActive,
                          editing && "bg-white",
                        )}
                        onClick={() => {
                          if (!editing) selectProduct(v.id);
                        }}
                        onKeyDown={(e) => {
                          if (
                            !editing &&
                            (e.key === "Enter" || e.key === " ")
                          ) {
                            e.preventDefault();
                            selectProduct(v.id);
                          }
                        }}
                      >
                        <div className="relative size-6 shrink-0 overflow-hidden rounded-none border border-border bg-white">
                          {vThumb ? (
                            <Image
                              src={vThumb}
                              alt=""
                              width={24}
                              height={24}
                              className="object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center">
                              <Package
                                className="size-3 text-muted-foreground/40"
                                aria-hidden
                              />
                            </div>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <p className="truncate text-xs font-medium text-foreground">
                              {v.variantName?.trim() || v.name}
                            </p>
                            {v.packageVariant &&
                            isPackUnits(toNumber(v.packageUnitsPerSale)) ? (
                              <span
                                className={cn(
                                  detailBadgeClass,
                                  "tracking-[-0.02em]",
                                )}
                              >
                                <Boxes className="size-2.5" aria-hidden />
                                Pack
                              </span>
                            ) : null}
                          </div>
                          {unitsPerSaleOf(v) != null ? (
                            <p className="text-[11px] text-muted-foreground">
                              {saleTakesLabel(
                                unitsPerSaleOf(v) ?? 1,
                                variantParentDisplayName ?? detail.name,
                              )}
                              {" · "}
                              {formatStockLabel(v)}
                            </p>
                          ) : v.variantName &&
                            v.variantName.trim().toLowerCase() !==
                              v.name.trim().toLowerCase() ? (
                            <p className="truncate text-[11px] text-muted-foreground">
                              {v.name}
                            </p>
                          ) : v.sku ? (
                            <p className="truncate font-mono text-[10px] text-muted-foreground">
                              {v.sku}
                            </p>
                          ) : null}
                        </div>
                        {canCatalogWrite && (
                          <button
                            type="button"
                            className="flex size-6 shrink-0 items-center justify-center border border-border/60 bg-background text-muted-foreground transition-colors hover:text-foreground"
                            onClick={(e) => startVariantRowEdit(v, e)}
                            aria-label={`Edit ${v.variantName?.trim() || v.name}`}
                          >
                            <Pencil className="size-3" aria-hidden />
                          </button>
                        )}
                      </div>
                      {editing && (
                        <div className="border-t border-border/40 bg-white px-3 py-3">
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                            <label className="flex flex-1 flex-col gap-1.5 text-[11px] font-medium text-muted-foreground">
                              Variant label
                              <input
                                className={quickInputClass}
                                value={variantEditName}
                                onChange={(e) =>
                                  setVariantEditName(e.target.value)
                                }
                                aria-label="Variant label"
                              />
                            </label>
                            <div className="flex gap-2">
                              <Button
                                type="button"
                                size="sm"
                                className="h-8 gap-1 rounded-none"
                                disabled={quickSavingVariant}
                                onClick={() => void saveVariantInline()}
                              >
                                {quickSavingVariant ? (
                                  <Loader2
                                    className="size-3.5 animate-spin"
                                    aria-hidden
                                  />
                                ) : (
                                  "Save"
                                )}
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                className="h-8 rounded-none"
                                disabled={quickSavingVariant}
                                onClick={cancelVariantInlineEdit}
                              >
                                Cancel
                              </Button>
                            </div>
                          </div>
                          <p className="mt-2 text-[11px] text-muted-foreground">
                            Receipts and the till show family + this label,
                            without repeating the family name. SKU and pack
                            settings live in{" "}
                            <button
                              type="button"
                              className="font-medium text-primary underline-offset-2 hover:underline"
                              onClick={() => setActiveDrawer("edit-product")}
                            >
                              Details
                            </button>
                            .
                          </p>
                        </div>
                      )}
                    </Fragment>
                  );
                })}
              </div>
            )}
            {variantRows.length > 0 && isChildVariant && canCatalogWrite ? (
              <button
                type="button"
                className="flex w-full items-center justify-center gap-2 border-t border-dashed border-border/60 bg-white px-3 py-3 text-xs font-medium text-muted-foreground transition-colors hover:bg-white hover:text-foreground"
                onClick={openAddVariant}
              >
                <GitBranchPlus className="size-3.5 shrink-0" aria-hidden />
                Add another option under {variantParentDisplayName ?? "parent"}
              </button>
            ) : null}
          </>
        ) : null}
      </section>

      {/* Product details — identity & inventory alerts (no duplicate pricing) */}
      {canCatalogWrite ? (
        <section className={detailSectionClass}>
          <button
            type="button"
            className={detailCollapsibleTriggerClass}
            onClick={() => setDetailsOpen((o) => !o)}
            aria-expanded={detailsOpen}
          >
            <Pencil
              className="size-3.5 shrink-0 text-muted-foreground/70"
              aria-hidden
            />
            <span className={detailSectionLabelClass}>Product details</span>
            {quickSaving ? (
              <Loader2
                className="ml-1 size-3 animate-spin text-muted-foreground"
                aria-hidden
              />
            ) : null}
            <span className="ml-auto flex items-center gap-2">
              {!detailsOpen ? (
                <span className="text-[11px] font-medium text-muted-foreground">
                  Name, SKU, alerts
                </span>
              ) : null}
              {detailsOpen ? (
                <ChevronUp
                  className="size-4 text-muted-foreground"
                  aria-hidden
                />
              ) : (
                <ChevronDown
                  className="size-4 text-muted-foreground"
                  aria-hidden
                />
              )}
            </span>
          </button>
          {detailsOpen ? (
            <div className="divide-y divide-border/40 border-t border-border/40 bg-background/50">
              {isChildVariant ? (
                <button
                  type="button"
                  className={detailFieldRowClass}
                  onClick={() => setActiveDrawer("edit-product")}
                >
                  <div className="min-w-0">
                    <p className={detailFieldLabelClass}>Display name</p>
                    <p className={detailFieldValueClass}>{displayName.label}</p>
                    <p className="mt-0.5 text-[10px] leading-snug text-foreground/40">
                      Auto from family + option
                    </p>
                  </div>
                  <Pencil
                    className="size-3 shrink-0 text-muted-foreground/30"
                    aria-hidden
                  />
                </button>
              ) : quickEdit === "productName" ? (
                inlineEdit(
                  "Product name",
                  saveQuickProductName,
                  <input
                    autoFocus
                    className={productFormInputClass}
                    value={quickProductName}
                    onChange={(e) => setQuickProductName(e.target.value)}
                    placeholder="Customer-facing title"
                  />,
                )
              ) : (
                fieldBtn("Name", displayName.label, "productName")
              )}
              {quickEdit === "sku"
                ? inlineEdit(
                    "SKU",
                    saveQuickSku,
                    <input
                      autoFocus
                      className={productFormInputMonoClass}
                      value={quickSku}
                      onChange={(e) => setQuickSku(e.target.value)}
                      placeholder="SKU-001"
                    />,
                  )
                : fieldBtn("SKU", detail.sku, "sku", true)}
              {quickEdit === "barcode"
                ? inlineEdit(
                    "Barcode",
                    () => void saveQuickBarcode(),
                    <input
                      autoFocus
                      className={productFormInputMonoClass}
                      value={quickBarcode}
                      onChange={(e) => setQuickBarcode(e.target.value)}
                      placeholder="Scan or type…"
                    />,
                    <>
                      <button
                        type="button"
                        onClick={() => setScannerOpen(true)}
                        className="flex size-8 shrink-0 items-center justify-center rounded-none border border-input/80 bg-white text-muted-foreground shadow-none hover:bg-white"
                        aria-label="Scan barcode with camera"
                      >
                        <Camera className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void reserveBarcode()
                            .then(setQuickBarcode)
                            .catch(() => toast.error("Couldn't make a barcode. Try again."))
                        }
                        className="flex size-8 shrink-0 items-center justify-center rounded-none border border-input/80 bg-white text-muted-foreground shadow-none hover:bg-white"
                        aria-label="Generate a barcode"
                        title="Generate a barcode"
                      >
                        <WandSparkles className="size-3.5" />
                      </button>
                    </>,
                  )
                : fieldBtn(
                    "Barcode",
                    detail.barcode?.trim() || "—",
                    "barcode",
                    true,
                  )}
              {!sharedStock && detail.bundleQty != null
                ? quickEdit === "bundleQty"
                  ? inlineEdit(
                      "Pack qty",
                      saveQuickBundleQty,
                      <input
                        autoFocus
                        className={productFormInputClass}
                        inputMode="numeric"
                        value={quickBundleQty}
                        onChange={(e) => setQuickBundleQty(e.target.value)}
                        placeholder="e.g. 6"
                      />,
                    )
                  : fieldBtn("Pack qty", String(detail.bundleQty), "bundleQty")
                : null}
              {sharedStock ? (
                <div className={cn(detailFieldRowClass, "cursor-default")}>
                  <div className="min-w-0">
                    <p className={detailFieldLabelClass}>Inventory alerts</p>
                    <p className="text-xs leading-snug text-muted-foreground">
                      Min stock and reorder live on{" "}
                      <span className="font-medium text-foreground">
                        {variantParentDisplayName ?? "the base product"}
                      </span>
                      .
                    </p>
                  </div>
                  {onOpenBaseStock ? (
                    <button
                      type="button"
                      onClick={onOpenBaseStock}
                      className="shrink-0 text-[11px] font-medium text-primary"
                    >
                      Open base
                    </button>
                  ) : null}
                </div>
              ) : (
                <>
                  {quickEdit === "minStock"
                    ? inlineEdit(
                        "Min stock",
                        saveQuickMinStock,
                        <input
                          autoFocus
                          className={productFormInputClass}
                          inputMode="decimal"
                          value={quickMinStock}
                          onChange={(e) => setQuickMinStock(e.target.value)}
                          placeholder="e.g. 5"
                        />,
                      )
                    : fieldBtn(
                        "Min stock",
                        formatAmount(toNumber(detail.minStockLevel)),
                        "minStock",
                      )}
                  {quickEdit === "reorder" ? (
                    <div
                      className={detailInlineEditClass}
                      onKeyDown={onInlineEnter(saveQuickReorder)}
                    >
                      <span className={cn(productFormLabelClass, "mb-2 block")}>
                        Reorder
                      </span>
                      <div className={productFormGrid2Class}>
                        <label className={productFormFieldClass}>
                          <span className={productFormLabelClass}>
                            At level
                          </span>
                          <input
                            autoFocus
                            className={productFormInputClass}
                            inputMode="decimal"
                            value={quickReorderLevel}
                            onChange={(e) =>
                              setQuickReorderLevel(e.target.value)
                            }
                            placeholder="e.g. 10"
                          />
                        </label>
                        <label className={productFormFieldClass}>
                          <span className={productFormLabelClass}>
                            Order qty
                          </span>
                          <input
                            className={productFormInputClass}
                            inputMode="decimal"
                            value={quickReorderQty}
                            onChange={(e) => setQuickReorderQty(e.target.value)}
                            placeholder="e.g. 50"
                          />
                        </label>
                      </div>
                      <div className="mt-2 flex justify-end">
                        {saveCancelBtns(saveQuickReorder)}
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className={detailFieldRowClass}
                      onClick={() => openQuickEdit("reorder")}
                    >
                      <div className="min-w-0">
                        <p className={detailFieldLabelClass}>Reorder</p>
                        <p className="text-xs tabular-nums text-muted-foreground">
                          At{" "}
                          <strong className="text-foreground">
                            {formatAmount(toNumber(detail.reorderLevel))}
                          </strong>
                          {" · "}Order{" "}
                          <strong className="text-foreground">
                            {formatAmount(toNumber(detail.reorderQty))}
                          </strong>
                        </p>
                      </div>
                      <Pencil
                        className="size-3 shrink-0 text-muted-foreground/30 transition-colors group-hover:text-primary"
                        aria-hidden
                      />
                    </button>
                  )}
                </>
              )}
              <div className="flex items-center justify-end gap-2 px-3 py-2">
                <button
                  type="button"
                  onClick={() =>
                    sharedStock
                      ? setActiveDrawer("edit-product")
                      : openQuickEditAll()
                  }
                  className="text-[11px] font-medium text-primary"
                >
                  {packsInBulk ? "Full package edit" : "Edit all fields"}
                </button>
              </div>
            </div>
          ) : null}
        </section>
      ) : null}

      {/* Suppliers */}
      {visibleSupplierLinks.length > 0 ? (
        <section className={detailSectionClass}>
          <div
            className={cn(
              detailCollapsibleTriggerClass,
              "cursor-default hover:bg-transparent",
            )}
          >
            <button
              type="button"
              className="flex min-w-0 flex-1 items-center gap-2 text-left"
              onClick={() => setSuppliersOpen((o) => !o)}
              aria-expanded={suppliersOpen}
            >
              <Building2
                className="size-3.5 shrink-0 text-muted-foreground/70"
                aria-hidden
              />
              <span className={detailSectionLabelClass}>
                Suppliers · {visibleSupplierLinks.length}
              </span>
              {suppliersOpen ? (
                <ChevronUp
                  className="ml-1 size-4 text-muted-foreground"
                  aria-hidden
                />
              ) : (
                <ChevronDown
                  className="ml-1 size-4 text-muted-foreground"
                  aria-hidden
                />
              )}
            </button>
            <button
              type="button"
              className="shrink-0 text-[11px] font-medium text-primary transition-colors hover:text-primary/80"
              onClick={() => setActiveDrawer("edit-product")}
            >
              Manage
            </button>
          </div>
          {suppliersOpen ? (
            <div className="divide-y divide-border/40 border-t border-border/40 bg-background/50">
              {visibleSupplierLinks.map((link) => (
                <div
                  key={link.id}
                  className="flex items-center justify-between gap-2 px-3 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1">
                      <SupplierDisplayName
                        name={link.supplierName}
                        className="truncate text-xs font-medium text-foreground"
                      />
                      {link.primary && (
                        <span className="shrink-0 bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                          Primary
                        </span>
                      )}
                      {!link.active && (
                        <span className="shrink-0 bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                          Inactive
                        </span>
                      )}
                    </div>
                    {link.supplierSku && (
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {link.supplierSku}
                      </span>
                    )}
                  </div>
                  <span className="shrink-0 font-mono text-xs font-semibold tabular-nums text-foreground">
                    {formatAmount(effectiveSupplierUnitCost(link, undefined))}
                  </span>
                </div>
              ))}
            </div>
          ) : null}
        </section>
      ) : hasOnlyPlaceholderSupplier ? (
        <section className={detailSectionClass}>
          <div className="flex items-center justify-between gap-2 px-3 py-2.5">
            <div className="flex min-w-0 items-center gap-2">
              <Building2
                className="size-3.5 shrink-0 text-muted-foreground/70"
                aria-hidden
              />
              <UnlinkedSupplierBadge />
            </div>
            {canCatalogWrite ? (
              <button
                type="button"
                className="shrink-0 text-[11px] font-medium text-primary transition-colors hover:text-primary/80"
                onClick={() => setActiveDrawer("edit-product")}
              >
                Link supplier
              </button>
            ) : null}
          </div>
        </section>
      ) : null}

      <ProductItemTimeline itemId={detail.id} />

      {/* Mobile sticky actions */}
      {showMobileStickyActions ? (
        <div className={detailStickyBarClass}>
          <div className="mx-auto flex max-w-lg gap-2">
            <Button
              asChild
              variant="outline"
              className="h-10 flex-1 gap-1.5 rounded-none text-xs font-medium"
            >
              <Link href={productDossierPath(detail)}>
                <LineChart className="size-3.5" aria-hidden />
                Ledger
              </Link>
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-10 flex-1 gap-1.5 rounded-none text-xs font-medium"
              onClick={() => setActiveDrawer("edit-product")}
            >
              <PencilLine className="size-3.5" aria-hidden />
              Edit
            </Button>
            {canAddPackageSales ? (
              <Button
                type="button"
                className="h-10 flex-1 gap-1.5 rounded-none text-xs font-medium shadow-none"
                onClick={onOpenPackageSales}
              >
                <Boxes className="size-3.5" aria-hidden />
                Package
              </Button>
            ) : openPackStock ? (
              <Button
                type="button"
                className="h-10 flex-1 gap-1.5 rounded-none text-xs font-medium"
                onClick={openPackStock}
              >
                <PackagePlus className="size-3.5" aria-hidden />
                Stock
              </Button>
            ) : sharedStock && onOpenBaseStock ? (
              <Button
                type="button"
                className="h-10 flex-1 gap-1.5 rounded-none text-xs font-medium"
                onClick={onOpenBaseStock}
              >
                <PackagePlus className="size-3.5" aria-hidden />
                Base stock
              </Button>
            ) : (
              <Button
                type="button"
                variant="secondary"
                className="h-10 flex-1 gap-1.5 rounded-none text-xs font-medium"
                onClick={() => setActiveDrawer("photos")}
              >
                <Camera className="size-3.5" aria-hidden />
                Photos
              </Button>
            )}
          </div>
        </div>
      ) : null}

      {scannerOpen && (
        <BarcodeScanner
          onScan={(barcode) => {
            setQuickBarcode(barcode);
            setScannerOpen(false);
            openQuickEdit("barcode");
            void recordItemScan(detail.id, {
              source: "catalog",
              barcode,
            }).catch(() => {
              /* non-blocking timeline note */
            });
          }}
          onClose={() => setScannerOpen(false)}
        />
      )}

      {polishCategories && polishItemTypes ? (
        <ProductPolishDialog
          open={polishOpen}
          onOpenChange={setPolishOpen}
          itemId={detail.id}
          detail={detail}
          categories={polishCategories}
          itemTypes={polishItemTypes}
          currencyCode={polishCurrencyCode}
          canEdit={canCatalogWrite}
          onApplied={onProductPolished}
        />
      ) : null}
    </div>
  );
}
