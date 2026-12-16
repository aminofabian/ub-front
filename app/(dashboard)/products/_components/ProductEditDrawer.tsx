"use client";

import Image from "next/image";
import { useEffect, useMemo, useState } from "react";
import {
  Boxes,
  Camera,
  CircleDollarSign,
  FileText,
  Layers,
  Loader2,
  Package,
  PencilLine,
  Settings2,
  Trash2,
  Warehouse,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { FormDrawer, type FormDrawerProps } from "@/components/form-drawer";
import { cn } from "@/lib/utils";
import {
  foldVariantStockIntoBase,
  postStockIncrease,
  patchItem,
  type AisleRecord,
  type CategoryRecord,
  type ItemSummaryRecord,
} from "@/lib/api";

import type { ProductDetailApi } from "../_hooks/useProductDetail";
import type { ProductMutationsApi } from "../_hooks/useProductMutations";
import {
  coverImageUrl,
  formatMutationError,
  isPackUnits,
  packEditHint,
  packageUnitsPerSaleFromRow,
  toNumber,
  usesSharedPackageStock,
} from "../_utils";
import { PackHowItWorksButton } from "./PackHowItWorks";
import { PackTypePicker } from "./pack-type-picker";
import { ProductFormField } from "./ProductFormField";
import { SearchableSelect } from "./SearchableSelect";
import { categorySelectOptions } from "./category-select-options";
import { useInlineCategoryCreate } from "../_hooks/useInlineCategoryCreate";
import { useInlineAisleCreate } from "../_hooks/useInlineAisleCreate";
import { ProductDescriptionField } from "./ProductDescriptionField";
import { resolveGeneratedCatalogIds } from "@/lib/resolve-generated-catalog";
import { joinProductNameParts } from "@/lib/catalog-display";
import { ProductFormSectionToggle } from "./ProductFormSectionToggle";
import { StockIncreaseFields } from "./StockIncreaseFields";
import {
  productFormDrawerHeroClass,
  productFormDrawerStackClass,
  productFormGrid2Class,
  productFormInputClass,
  productFormInputMonoClass,
  productFormSectionBodyClass,
  productFormSelectClass,
  productFormToggleCardClass,
} from "./product-form-styles";

type Cat = {
  id: string;
  name: string;
  active: boolean;
  parentId?: string | null;
};

const NOOP_UPSERT_CATEGORY = (_category: CategoryRecord) => {};
const NOOP_UPSERT_AISLE = (_aisle: AisleRecord) => {};

type SectionKey =
  | "basics"
  | "package"
  | "pricing"
  | "inventory"
  | "visibility"
  | "media";

export function ProductEditDrawer({
  open,
  onClose,
  banner,
  detail,
  cats,
  m,
  headerBranchId,
  syncListRowFromDetail,
  refreshSelectedDetail,
  setMessage,
  onOpenPhotos,
  docked = false,
  dockRoot = null,
  canCreateCategory = false,
  upsertCategory,
  aisles = [],
  upsertAisle,
}: {
  open: boolean;
  onClose: () => void;
  banner?: FormDrawerProps["banner"];
  detail: Pick<
    ProductDetailApi,
    "detail" | "patchDraft" | "setPatchDraft" | "variantParentDisplayName"
  >;
  cats: Cat[];
  m: Pick<
    ProductMutationsApi,
    | "onPatchItem"
    | "onDeleteItem"
    | "pendingCatalogImage"
    | "setPendingCatalogImage"
    | "catalogImageUploadBusy"
    | "catalogImageAlt"
    | "setCatalogImageAlt"
    | "catalogImagePrimary"
    | "setCatalogImagePrimary"
    | "onUploadCatalogImage"
    | "branches"
  >;
  headerBranchId?: string;
  syncListRowFromDetail: (row: ItemSummaryRecord) => void;
  refreshSelectedDetail: ProductDetailApi["refreshSelectedDetail"];
  setMessage: (msg: string) => void;
  onOpenPhotos?: () => void;
  docked?: boolean;
  dockRoot?: HTMLElement | null;
  canCreateCategory?: boolean;
  upsertCategory?: (category: CategoryRecord) => void;
  aisles?: AisleRecord[];
  upsertAisle?: (aisle: AisleRecord) => void;
}) {
  const d = detail.detail;
  const dr = detail.patchDraft;
  const sharedStock = d ? usesSharedPackageStock(d) : false;
  // Shared stock of exactly one unit is a selling unit, not a pack.
  const draftUnits = toNumber(dr.packagingUnitQtyStr);
  const packsInBulk =
    sharedStock &&
    isPackUnits(draftUnits ?? (d ? packageUnitsPerSaleFromRow(d) : null));
  const isWeighed = d?.isWeighed === true;
  const isVariant = !!d?.variantOfItemId;
  const familyName = isVariant
    ? detail.variantParentDisplayName?.trim() ||
      d?.parentName?.trim() ||
      ""
    : "";
  const variantLabel = (dr.variantName ?? "").trim();
  // A label that only repeats the family is treated as missing by the API, which
  // composes the title from the stored option instead. Mirror that in the preview.
  const labelRepeatsFamily =
    !!familyName && variantLabel.toLowerCase() === familyName.toLowerCase();
  const composedDisplayName = isVariant
    ? variantLabel
      ? labelRepeatsFamily
        ? d?.name?.trim() || familyName
        : familyName
          ? joinProductNameParts(familyName, variantLabel)
          : d?.name?.trim() || variantLabel
      : ""
    : (dr.name ?? "");

  const [stockQty, setStockQty] = useState("");
  const [stockBranchId, setStockBranchId] = useState("");
  const [stockUnitCost, setStockUnitCost] = useState("");
  const [stockSaving, setStockSaving] = useState(false);
  const [enablingStock, setEnablingStock] = useState(false);
  // G7: flipping an option that holds its own stock into a pack would strand
  // that stock — offer to fold it into the base pool at the moment of saving.
  const flippingToPack =
    !!d &&
    d.packageVariant !== true &&
    (dr.packageVariant ?? d.packageVariant) === true;
  const ownStockOnFlip = flippingToPack ? (toNumber(d?.currentStock) ?? 0) : 0;
  const [foldOnFlip, setFoldOnFlip] = useState(true);
  useEffect(() => {
    if (open) setFoldOnFlip(true);
  }, [open, d?.id]);

  const [openSections, setOpenSections] = useState<Record<SectionKey, boolean>>(
    {
      basics: true,
      package: true,
      pricing: true,
      inventory: true,
      visibility: false,
      media: false,
    },
  );

  const toggleSection = (key: SectionKey) =>
    setOpenSections((s) => ({ ...s, [key]: !s[key] }));

  useEffect(() => {
    if (!open || !d) return;
    setStockQty("");
    setStockBranchId(headerBranchId || m.branches[0]?.id || "");
    const cost = toNumber(d.buyingPrice) ?? toNumber(dr.buyingPriceStr) ?? null;
    setStockUnitCost(cost != null ? String(cost) : "");
    setOpenSections({
      basics: true,
      package: isVariant,
      pricing: true,
      inventory: sharedStock || d.isStocked === false,
      visibility: d.active === false,
      media: false,
    });
  }, [
    open,
    d?.id,
    d?.active,
    d?.buyingPrice,
    d?.isStocked,
    headerBranchId,
    dr.buyingPriceStr,
    m.branches,
    isVariant,
    sharedStock,
  ]);

  useEffect(() => {
    if (!open || !d) return;
    detail.setPatchDraft((p) => ({ ...p, webPublished: true }));
  }, [open, d?.id, detail.setPatchDraft]);

  useEffect(() => {
    if (!isVariant) return;
    if ((dr.name ?? "") === composedDisplayName) return;
    detail.setPatchDraft((p) => ({ ...p, name: composedDisplayName }));
  }, [isVariant, composedDisplayName, dr.name, detail.setPatchDraft]);

  const heroTitle = useMemo(() => {
    if (!d) return "";
    if (isVariant) {
      return composedDisplayName || d.name?.trim() || "Product";
    }
    return dr.name?.trim() || d.name?.trim() || "Product";
  }, [d, dr.name, isVariant, composedDisplayName]);

  const categoryOptions = useMemo(() => categorySelectOptions(cats), [cats]);
  const aisleOptions = useMemo(
    () =>
      aisles
        .filter((a) => a.active)
        .map((a) => ({
          value: a.id,
          label: `${a.name} (${a.code})`,
        })),
    [aisles],
  );
  const categoryCreate = useInlineCategoryCreate(
    upsertCategory ?? NOOP_UPSERT_CATEGORY,
  );
  const aisleCreate = useInlineAisleCreate(upsertAisle ?? NOOP_UPSERT_AISLE);

  const handleCreateCategory = async (name: string) => {
    const created = await categoryCreate.create(name);
    detail.setPatchDraft((p) => ({ ...p, categoryId: created.id }));
  };

  const handleCreateAisle = async (name: string) => {
    const created = await aisleCreate.create(name);
    detail.setPatchDraft((p) => ({ ...p, aisleId: created.id }));
  };

  const handleGenerated = async (
    result: Parameters<typeof resolveGeneratedCatalogIds>[0],
  ) => {
    const ids = await resolveGeneratedCatalogIds(result, {
      canCreateCategory,
      createCategory: categoryCreate.create,
    });
    const categoryId = ids.categoryId;
    if (!categoryId) return;
    detail.setPatchDraft((p) => ({ ...p, categoryId }));
  };

  const descriptionCategoryName = useMemo(() => {
    const id = dr.categoryId?.trim();
    if (!id) return undefined;
    return cats.find((c) => c.id === id)?.name;
  }, [cats, dr.categoryId]);

  const handleEnableStockTracking = async (): Promise<boolean> => {
    if (!d) return false;
    setEnablingStock(true);
    setMessage("");
    try {
      await patchItem(d.id, { isStocked: true });
      const updated = await refreshSelectedDetail();
      if (updated) syncListRowFromDetail(updated);
      setMessage(
        "Stock tracking is on. Enter a quantity below, then save or tap Add stock now.",
      );
      setOpenSections((s) => ({ ...s, inventory: true }));
      return true;
    } catch (e) {
      setMessage(
        formatMutationError(e, "Could not turn on stock tracking."),
      );
      return false;
    } finally {
      setEnablingStock(false);
    }
  };

  const handleStockIncrease = async (): Promise<boolean> => {
    if (!d) return false;
    const qtyRaw = stockQty.trim();
    if (!qtyRaw) return true;
    const qty = Number(qtyRaw);
    if (!Number.isFinite(qty) || qty <= 0) {
      setMessage("Quantity must be a positive number.");
      return false;
    }
    const branchId = stockBranchId.trim();
    if (!branchId) {
      setMessage("Select a branch.");
      return false;
    }
    const costRaw = stockUnitCost.trim();
    const unitCost = costRaw === "" ? 0 : Number(costRaw);
    if (!Number.isFinite(unitCost) || unitCost < 0) {
      setMessage("Unit cost must be a valid non-negative number.");
      return false;
    }
    // A quantity on a product that isn't tracked yet says what the person wants: switch
    // tracking on for them, then add it.
    if (d.isStocked === false && !(await handleEnableStockTracking())) {
      return false;
    }
    setStockSaving(true);
    setMessage("");
    try {
      await postStockIncrease({
        branchId,
        itemId: d.id,
        quantity: qty,
        unitCost,
      });
      const updated = await refreshSelectedDetail();
      if (updated) syncListRowFromDetail(updated);
      setStockQty("");
      setMessage("Stock increased.");
      return true;
    } catch (e) {
      setMessage(formatMutationError(e, "Stock adjustment failed."));
      return false;
    } finally {
      setStockSaving(false);
    }
  };

  const onEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (stockQty.trim()) {
      const ok = await handleStockIncrease();
      if (!ok) return;
    }
    const wantFold = flippingToPack && foldOnFlip && ownStockOnFlip > 0;
    await m.onPatchItem(e);
    if (!wantFold) return;
    // Only fold if the patch actually went through (the row is a pack now).
    const updated = await refreshSelectedDetail();
    if (!updated || updated.packageVariant !== true) return;
    try {
      const res = await foldVariantStockIntoBase({
        itemId: updated.id,
        notes: "Edit: converted to a pack — moved own stock into the base pool",
      });
      const moved = Number(res.movedBaseUnits) || 0;
      if (moved > 0) {
        setMessage(
          `Saved. Moved ${moved} unit${moved === 1 ? "" : "s"} into ${
            familyName || "the base product"
          }'s pool so packs can sell right away.`,
        );
      }
      const after = await refreshSelectedDetail();
      if (after) syncListRowFromDetail(after);
    } catch (err) {
      // Nothing on the row is a clean no-op, not a failure.
      const msg = err instanceof Error ? err.message : "";
      if (!/no stock/i.test(msg)) {
        setMessage(
          formatMutationError(
            err,
            "Saved as a pack, but its old stock could not be moved — use “Move into the base pool” on the product.",
          ),
        );
      }
    }
  };

  const thumb = d ? coverImageUrl(d) : null;

  return (
    <FormDrawer
      open={open}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      banner={banner}
      width={docked ? "default" : "wide"}
      docked={docked}
      dockRoot={dockRoot}
      appearance="sharp"
      headerDensity="compact"
      title={heroTitle}
      description={
        d
          ? [d.sku, d.variantName?.trim()].filter(Boolean).join(" · ")
          : undefined
      }
      contextLabel={
        packsInBulk
          ? "Pack"
          : sharedStock
            ? "Each"
            : isVariant
              ? "Size / pack"
              : "Product"
      }
      icon={
        sharedStock ? (
          <Boxes className="size-3.5 text-primary" aria-hidden />
        ) : isVariant ? (
          <Layers className="size-3.5 text-primary" aria-hidden />
        ) : (
          <PencilLine className="size-3.5 text-primary" aria-hidden />
        )
      }
      footer={
        <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-9 gap-1.5 text-destructive hover:bg-destructive/10 hover:text-destructive"
            onClick={() => void m.onDeleteItem()}
          >
            <Trash2 className="size-3.5" aria-hidden />
            Delete product
          </Button>
          <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="outline"
              className="h-9"
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="edit-product-form"
              className="h-9 shadow-none"
            >
              Save changes
            </Button>
          </div>
        </div>
      }
    >
      {d && (
        <form
          id="edit-product-form"
          className={productFormDrawerStackClass}
          onSubmit={(e) => void onEditSubmit(e)}
        >
          <div className={productFormDrawerHeroClass}>
            <div className="relative size-14 shrink-0 overflow-hidden rounded-none border border-border bg-muted shadow-none">
              {thumb ? (
                <Image
                  src={thumb}
                  alt=""
                  fill
                  className="object-cover"
                  sizes="56px"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center">
                  <Package
                    className="size-6 text-muted-foreground/40"
                    aria-hidden
                  />
                </div>
              )}
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <p className="truncate text-sm font-semibold text-foreground">
                {heroTitle}
              </p>
              <p className="font-mono text-xs text-muted-foreground">{d.sku}</p>
              <div className="flex flex-wrap gap-1">
                {sharedStock ? (
                  <span className="inline-flex items-center gap-0.5 rounded-none border border-border bg-muted/40 px-2 py-0.5 text-[10px] font-semibold text-foreground">
                    <Boxes className="size-2.5" aria-hidden />
                    Package
                  </span>
                ) : null}
                {isVariant && !sharedStock ? (
                  <span className="rounded-none border border-border bg-muted/40 px-2 py-0.5 text-[10px] font-semibold text-foreground">
                    Variant
                  </span>
                ) : null}
                {d.active === false ? (
                  <span className="rounded-none border border-border bg-muted/40 px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                    Inactive
                  </span>
                ) : null}
              </div>
            </div>
            {onOpenPhotos ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 shrink-0 gap-1 text-xs"
                onClick={onOpenPhotos}
              >
                <Camera className="size-3.5" aria-hidden />
                Photos
              </Button>
            ) : null}
          </div>

          <ProductFormSectionToggle
            icon={Settings2}
            label="On till & online"
            hint="Cashiers and the online shop"
            expanded={openSections.visibility}
            onToggle={() => toggleSection("visibility")}
          />
          {openSections.visibility ? (
            <div className={cn(productFormSectionBodyClass, "space-y-2")}>
              <label className={productFormToggleCardClass}>
                <input
                  type="checkbox"
                  className="size-4 shrink-0 rounded-none border-input"
                  checked={dr.active ?? true}
                  onChange={(e) =>
                    detail.setPatchDraft((p) => ({
                      ...p,
                      active: e.target.checked,
                    }))
                  }
                />
                <span className="text-sm font-medium text-foreground">
                  Active
                </span>
                <span className="block text-[11px] text-muted-foreground">
                  Cashiers can search and sell it. Off hides it from the till.
                </span>
              </label>
              <label className={productFormToggleCardClass}>
                <input
                  type="checkbox"
                  className="size-4 shrink-0 rounded-none border-input"
                  checked={dr.webPublished ?? true}
                  onChange={(e) =>
                    detail.setPatchDraft((p) => ({
                      ...p,
                      webPublished: e.target.checked,
                    }))
                  }
                />
                <span className="text-sm font-medium text-foreground">
                  Show on online shop
                </span>
                <span className="block text-[11px] text-muted-foreground">
                  Listed on your public storefront when published.
                </span>
              </label>
              <label className={productFormToggleCardClass}>
                <input
                  type="checkbox"
                  className="size-4 shrink-0 rounded-none border-input"
                  checked={dr.isClearance === true}
                  onChange={(e) =>
                    detail.setPatchDraft((p) => ({
                      ...p,
                      isClearance: e.target.checked,
                    }))
                  }
                />
                <span className="text-sm font-medium text-foreground">
                  Clearance (allow below cost)
                </span>
                <span className="block text-[11px] text-muted-foreground">
                  Margin Guard approve/hard will not block selling under cost.
                </span>
              </label>
            </div>
          ) : null}

          <ProductFormSectionToggle
            icon={FileText}
            label="Name & details"
            hint={
              isVariant
                ? "Family, option, barcode, category"
                : "Name, barcode, category"
            }
            expanded={openSections.basics}
            onToggle={() => toggleSection("basics")}
          />
          {openSections.basics ? (
            <div className={productFormSectionBodyClass}>
              {isVariant ? (
                <>
                  <ProductFormField
                    label="Family"
                    hint="From the parent product"
                  >
                    <input
                      className={productFormInputClass}
                      value={familyName}
                      readOnly
                      tabIndex={-1}
                      aria-readonly="true"
                    />
                  </ProductFormField>
                  <ProductFormField
                    label={
                      (dr.packageVariant ?? d?.packageVariant)
                        ? "Package name"
                        : "Variant label"
                    }
                    required
                    hint="Size, pack, or flavour — family name is added for you"
                  >
                    <input
                      className={productFormInputClass}
                      value={dr.variantName ?? ""}
                      onChange={(e) =>
                        detail.setPatchDraft((p) => ({
                          ...p,
                          variantName: e.target.value,
                        }))
                      }
                    />
                  </ProductFormField>
                  <ProductFormField
                    label="Display name"
                    hint="On receipts, till, and sales"
                  >
                    <div className="rounded-none border border-border/70 bg-muted/20 px-2.5 py-2">
                      <p className="text-[13px] font-medium leading-snug text-foreground">
                        {composedDisplayName || "Add a variant label"}
                      </p>
                      {familyName && (dr.variantName ?? "").trim() ? (
                        <p className="mt-0.5 text-[11px] leading-snug text-foreground/45">
                          {composedDisplayName.trim().toLowerCase() ===
                          (dr.variantName ?? "").trim().toLowerCase()
                            ? "Option already includes the family name"
                            : `${familyName} + ${(dr.variantName ?? "").trim()}`}
                        </p>
                      ) : null}
                    </div>
                  </ProductFormField>
                </>
              ) : (
                <ProductFormField label="Product name" required>
                  <input
                    className={productFormInputClass}
                    value={dr.name ?? ""}
                    onChange={(e) =>
                      detail.setPatchDraft((p) => ({
                        ...p,
                        name: e.target.value,
                      }))
                    }
                  />
                </ProductFormField>
              )}
              <div className={productFormGrid2Class}>
                <ProductFormField label="SKU" required>
                  <input
                    className={productFormInputMonoClass}
                    value={dr.sku ?? ""}
                    onChange={(e) =>
                      detail.setPatchDraft((p) => ({
                        ...p,
                        sku: e.target.value,
                      }))
                    }
                  />
                </ProductFormField>
                <ProductFormField label="Barcode">
                  <input
                    className={productFormInputMonoClass}
                    value={dr.barcode ?? ""}
                    onChange={(e) =>
                      detail.setPatchDraft((p) => ({
                        ...p,
                        barcode: e.target.value,
                      }))
                    }
                  />
                </ProductFormField>
              </div>
              {isWeighed ? (
                <ProductFormField
                  label="Scale PLU"
                  hint="5-digit code on variable-weight labels (e.g. 01234)"
                >
                  <input
                    className={productFormInputMonoClass}
                    placeholder="01234"
                    inputMode="numeric"
                    maxLength={5}
                    value={dr.pluCode ?? ""}
                    onChange={(e) =>
                      detail.setPatchDraft((p) => ({
                        ...p,
                        pluCode: e.target.value.replace(/\D/g, "").slice(0, 5),
                      }))
                    }
                  />
                </ProductFormField>
              ) : null}
              <ProductFormField label="Category">
                <SearchableSelect
                  className={productFormSelectClass}
                  value={dr.categoryId}
                  onChange={(categoryId) =>
                    detail.setPatchDraft((p) => ({ ...p, categoryId }))
                  }
                  options={categoryOptions}
                  noneLabel="None"
                  placeholder={
                    canCreateCategory ? "Find or create…" : "Type to find…"
                  }
                  aria-label="Category"
                  onCreate={
                    canCreateCategory && upsertCategory
                      ? handleCreateCategory
                      : undefined
                  }
                  createBusy={categoryCreate.busy}
                  createError={categoryCreate.error}
                />
              </ProductFormField>
              <ProductFormField label="Shelf zone">
                <SearchableSelect
                  className={productFormSelectClass}
                  value={dr.aisleId}
                  onChange={(aisleId) =>
                    detail.setPatchDraft((p) => ({ ...p, aisleId }))
                  }
                  options={aisleOptions}
                  noneLabel="None"
                  placeholder={
                    canCreateCategory ? "Find or create…" : "Type to find…"
                  }
                  aria-label="Shelf zone"
                  onCreate={
                    canCreateCategory && upsertAisle
                      ? handleCreateAisle
                      : undefined
                  }
                  createBusy={aisleCreate.busy}
                  createError={aisleCreate.error}
                  createNoun="shelf zone"
                />
              </ProductFormField>
              <ProductDescriptionField
                value={dr.description ?? ""}
                onChange={(description) =>
                  detail.setPatchDraft((p) => ({ ...p, description }))
                }
                onError={setMessage}
                onGenerated={handleGenerated}
                context={{
                  name: isVariant
                    ? composedDisplayName || dr.name?.trim() || ""
                    : dr.name?.trim() || d?.name?.trim() || "",
                  categoryName: descriptionCategoryName,
                  brand: d?.brand?.trim(),
                  size: d?.size?.trim(),
                  unitType: d?.unitType?.trim(),
                  variantName: dr.variantName?.trim() || d?.variantName?.trim(),
                  sku: dr.sku?.trim() || d?.sku?.trim(),
                  barcode: dr.barcode?.trim() || d?.barcode?.trim(),
                }}
              />
            </div>
          ) : null}

          {isVariant ? (
            <>
              <ProductFormSectionToggle
                icon={Boxes}
                label="How it sells"
                hint="A pack sells several of the product at once"
                expanded={openSections.package}
                onToggle={() => toggleSection("package")}
                badge={
                  (dr.packageVariant ?? d.packageVariant) ? (
                    <span className="rounded-none border border-border bg-muted/40 px-2 py-0.5 text-[10px] font-semibold text-foreground">
                      Pack
                    </span>
                  ) : null
                }
              />
              {openSections.package ? (
                <div className={productFormSectionBodyClass}>
                  <PackHowItWorksButton />
                  <ProductFormField
                    label={`How many ${familyName || "units"} leave the shelf`}
                    required={dr.packageVariant ?? d.packageVariant}
                    hint={
                      (dr.packageVariant ?? d.packageVariant)
                        ? packEditHint(
                            dr.packagingUnitQtyStr,
                            familyName,
                            dr.packagingUnitName || d.packagingUnitName,
                          )
                        : "1 means you sell it one at a time."
                    }
                  >
                    <input
                      className={productFormInputClass}
                      inputMode="numeric"
                      placeholder={d.packageVariant ? "30" : "1"}
                      value={dr.packagingUnitQtyStr}
                      onChange={(e) =>
                        detail.setPatchDraft((p) => ({
                          ...p,
                          packagingUnitQtyStr: e.target.value,
                        }))
                      }
                    />
                  </ProductFormField>
                  <label className={productFormToggleCardClass}>
                    <input
                      type="checkbox"
                      className="mt-0.5 size-4 shrink-0 rounded-none border-input"
                      checked={dr.packageVariant ?? d.packageVariant}
                      onChange={(e) =>
                        detail.setPatchDraft((p) => ({
                          ...p,
                          packageVariant: e.target.checked,
                        }))
                      }
                    />
                    <span className="min-w-0 text-xs leading-relaxed text-muted-foreground">
                      <span className="font-semibold text-foreground">
                        Sell as a pack
                      </span>
                      . Stock stays on {familyName || "the product"}. Each sale
                      takes the number above off that shelf.
                    </span>
                  </label>
                  {(dr.packageVariant ?? d.packageVariant) ? (
                    <PackTypePicker
                      value={dr.packagingUnitName || d.packagingUnitName || ""}
                      onHand={toNumber(d.stockQty)}
                      onChange={(next) =>
                        detail.setPatchDraft((p) => ({
                          ...p,
                          packagingUnitName: next,
                        }))
                      }
                    />
                  ) : null}
                  {flippingToPack && ownStockOnFlip > 0 ? (
                    <label className="flex cursor-pointer items-start gap-2 rounded-none border border-amber-500/30 bg-amber-500/[0.08] px-3 py-2.5">
                      <input
                        type="checkbox"
                        className="mt-0.5 size-4 shrink-0 rounded-none border-input accent-primary"
                        checked={foldOnFlip}
                        onChange={(e) => setFoldOnFlip(e.target.checked)}
                      />
                      <span className="min-w-0 text-xs leading-relaxed text-muted-foreground">
                        <span className="font-semibold text-foreground">
                          Move its {ownStockOnFlip} unit
                          {ownStockOnFlip === 1 ? "" : "s"} into{" "}
                          {familyName || "the base product"}&apos;s pool
                        </span>{" "}
                        when saving. A pack row doesn&apos;t keep stock of its
                        own — without this, those units are stranded and packs
                        show out of stock.
                      </span>
                    </label>
                  ) : null}
                </div>
              ) : null}
            </>
          ) : null}

          <ProductFormSectionToggle
            icon={CircleDollarSign}
            label="Price"
            hint="Selling price and cost"
            expanded={openSections.pricing}
            onToggle={() => toggleSection("pricing")}
          />
          {openSections.pricing ? (
            <div className={productFormSectionBodyClass}>
              <div className={productFormGrid2Class}>
                <ProductFormField
                  label={
                    isWeighed
                      ? "Selling price / kg"
                      : packsInBulk
                        ? "Price of 1 pack"
                        : "Selling price"
                  }
                >
                  <input
                    className={productFormInputClass}
                    inputMode="decimal"
                    placeholder="0.00"
                    value={dr.bundlePriceStr}
                    onChange={(e) =>
                      detail.setPatchDraft((p) => ({
                        ...p,
                        bundlePriceStr: e.target.value,
                      }))
                    }
                  />
                </ProductFormField>
                {!sharedStock ? (
                  <ProductFormField label="Pack qty" hint="Units per sell line">
                    <input
                      className={productFormInputClass}
                      inputMode="numeric"
                      placeholder="1"
                      value={dr.bundleQtyStr}
                      onChange={(e) =>
                        detail.setPatchDraft((p) => ({
                          ...p,
                          bundleQtyStr: e.target.value,
                        }))
                      }
                    />
                  </ProductFormField>
                ) : null}
                <ProductFormField
                  label={
                    isWeighed
                      ? "Cost / kg"
                      : sharedStock
                        ? "Cost of 1 pack"
                        : "Cost price"
                  }
                  hint={
                    isWeighed
                      ? "What you paid per kilogram. Profit uses the cost of every unit that leaves the shelf."
                      : sharedStock
                        ? "What you paid for the pack. Profit for each pack sold uses this pack cost."
                        : undefined
                  }
                >
                  <input
                    className={productFormInputClass}
                    inputMode="decimal"
                    placeholder="0.00"
                    value={dr.buyingPriceStr}
                    onChange={(e) =>
                      detail.setPatchDraft((p) => ({
                        ...p,
                        buyingPriceStr: e.target.value,
                      }))
                    }
                  />
                </ProductFormField>
              </div>
            </div>
          ) : null}

          <ProductFormSectionToggle
            icon={Warehouse}
            label="Stock"
            hint={
              sharedStock
                ? "Count lives on the main product"
                : d?.isStocked === false
                  ? "Tracking is off — turn it on to add quantity"
                  : "When to reorder, and add stock"
            }
            expanded={openSections.inventory}
            onToggle={() => toggleSection("inventory")}
          />
          {openSections.inventory ? (
            <div className={productFormSectionBodyClass}>
              {sharedStock ? (
                <p className="rounded-none border border-border bg-muted/20 px-3 py-2.5 text-xs leading-relaxed text-muted-foreground">
                  {packEditHint(dr.packagingUnitQtyStr, familyName)}{" "}
                  {packsInBulk
                    ? "You don’t count this pack on its own"
                    : "You don’t count it on its own"}{" "}
                  — change the quantity on {familyName || "the product"}.
                </p>
              ) : (
                <>
                  <div className={productFormGrid2Class}>
                    <ProductFormField label="Min stock">
                      <input
                        className={productFormInputClass}
                        inputMode="decimal"
                        placeholder="0"
                        value={dr.minStockLevelStr}
                        onChange={(e) =>
                          detail.setPatchDraft((p) => ({
                            ...p,
                            minStockLevelStr: e.target.value,
                          }))
                        }
                      />
                    </ProductFormField>
                    <ProductFormField label="Reorder at">
                      <input
                        className={productFormInputClass}
                        inputMode="decimal"
                        placeholder="0"
                        value={dr.reorderLevelStr}
                        onChange={(e) =>
                          detail.setPatchDraft((p) => ({
                            ...p,
                            reorderLevelStr: e.target.value,
                          }))
                        }
                      />
                    </ProductFormField>
                    <ProductFormField label="Reorder qty">
                      <input
                        className={productFormInputClass}
                        inputMode="decimal"
                        placeholder="0"
                        value={dr.reorderQtyStr}
                        onChange={(e) =>
                          detail.setPatchDraft((p) => ({
                            ...p,
                            reorderQtyStr: e.target.value,
                          }))
                        }
                      />
                    </ProductFormField>
                  </div>
                  {d.isStocked === false ? (
                    <div className="space-y-2.5 rounded-none border border-amber-600/25 bg-amber-500/[0.07] px-3 py-3 dark:border-amber-400/25 dark:bg-amber-400/10">
                      <div className="space-y-1">
                        <p className="text-[13px] font-semibold tracking-tight text-foreground">
                          Inventory isn’t counted for this product yet
                        </p>
                        <p className="text-[12px] leading-relaxed text-muted-foreground">
                          Turn on stock tracking to keep an on-hand number and
                          add quantity when you receive goods. Until then, the
                          till won’t know how many you have.
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        className="h-9 gap-1.5 shadow-none"
                        disabled={enablingStock}
                        onClick={() => void handleEnableStockTracking()}
                      >
                        {enablingStock ? (
                          <Loader2
                            className="size-3.5 animate-spin"
                            aria-hidden
                          />
                        ) : (
                          <Warehouse className="size-3.5" aria-hidden />
                        )}
                        {enablingStock
                          ? "Turning on…"
                          : "Turn on stock tracking"}
                      </Button>
                    </div>
                  ) : (
                    <>
                      <StockIncreaseFields
                        className="border-0 bg-transparent p-0 ring-0"
                        branches={m.branches}
                        branchId={stockBranchId}
                        onBranchIdChange={setStockBranchId}
                        quantity={stockQty}
                        onQuantityChange={setStockQty}
                        unitCost={stockUnitCost}
                        onUnitCostChange={setStockUnitCost}
                        itemId={d.id}
                        currentUnitCost={
                          toNumber(d.buyingPrice) ??
                          toNumber(dr.buyingPriceStr)
                        }
                        hint="Optional — applied when you save if qty is filled."
                        minimal
                      />
                      {stockQty.trim() ? (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          className="h-9 w-full text-xs sm:w-auto"
                          disabled={stockSaving}
                          onClick={() => void handleStockIncrease()}
                        >
                          {stockSaving ? (
                            <Loader2
                              className="size-3.5 animate-spin"
                              aria-hidden
                            />
                          ) : null}
                          {stockSaving ? "Adding stock…" : "Add stock now"}
                        </Button>
                      ) : null}
                    </>
                  )}
                </>
              )}
            </div>
          ) : null}

          <ProductFormSectionToggle
            icon={Camera}
            label="Photo"
            hint="Cover picture"
            expanded={openSections.media}
            onToggle={() => toggleSection("media")}
          />
          {openSections.media ? (
            <div className={productFormSectionBodyClass}>
              {onOpenPhotos ? (
                <Button
                  type="button"
                  variant="outline"
                  className="mb-3 h-9 w-full gap-2 text-xs sm:w-auto"
                  onClick={onOpenPhotos}
                >
                  <Camera className="size-3.5" aria-hidden />
                  Open photos
                </Button>
              ) : null}
              <input
                type="file"
                accept="image/*"
                className="w-full text-xs file:mr-2 file:rounded-md file:border file:bg-background file:px-3 file:py-1.5"
                onChange={(e) =>
                  m.setPendingCatalogImage(e.target.files?.[0] ?? null)
                }
              />
              <ProductFormField label="Alt text">
                <input
                  className={productFormInputClass}
                  placeholder="Optional"
                  value={m.catalogImageAlt}
                  onChange={(e) => m.setCatalogImageAlt(e.target.value)}
                />
              </ProductFormField>
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  className="size-4 rounded-none border-input"
                  checked={m.catalogImagePrimary}
                  onChange={(e) => m.setCatalogImagePrimary(e.target.checked)}
                />
                Set as cover image
              </label>
              <Button
                type="button"
                size="sm"
                className="h-9 text-xs"
                disabled={m.catalogImageUploadBusy || !m.pendingCatalogImage}
                onClick={() =>
                  void m.onUploadCatalogImage(new Event("submit") as never)
                }
              >
                {m.catalogImageUploadBusy ? "Uploading…" : "Upload cover"}
              </Button>
            </div>
          ) : null}
        </form>
      )}
    </FormDrawer>
  );
}
