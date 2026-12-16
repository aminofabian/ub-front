"use client";

import type { Dispatch, SetStateAction } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Camera,
  ChevronDown,
  ChevronRight,
  ImagePlus,
  Plus,
  Trash2,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { BarcodeScanner } from "@/components/barcode-scanner";
import { FormDrawerFields, FormDrawerSheet } from "@/components/form-drawer";
import { cn } from "@/lib/utils";
import type { BranchRecord, CategoryRecord, SupplierRecord } from "@/lib/api";
import {
  normalizeFamilyPrefix,
  stripFamilyPrefixFromInput,
} from "./_components/CreateGroupOptionsPad";
import {
  FamilyRosterPad,
  type ExistingFamilyOption,
} from "./_components/FamilyRosterPad";
import { type VariantDraft, emptyVariantDraft } from "./_types";
import { formatAmount, PACK_TYPE_CHOICES, toNumber } from "./_utils";
import { PackTypePicker } from "./_components/pack-type-picker";
import { StockIncreaseFields } from "./_components/StockIncreaseFields";
import { SearchableSelect } from "./_components/SearchableSelect";
import { categorySelectOptions } from "./_components/category-select-options";
import { PackHowItWorksButton } from "./_components/PackHowItWorks";
import {
  productFormHintClass,
  productFormInputClass,
  productFormLabelClass,
  productFormMetaClass,
  productFormRequiredClass,
  productFormSectionTitleClass,
  productFormSelectClass,
  productFormTextareaClass,
} from "./_components/product-form-styles";

export type VariantDrawerDraft = VariantDraft;

export type { ExistingFamilyOption };

type Props = {
  variantDraftRows: VariantDraft[];
  setVariantDraftRows: Dispatch<SetStateAction<VariantDraft[]>>;
  addVariantDraftRow: () => void;
  removeVariantDraftRow: (index: number) => void;
  parentIsProductGroup: boolean;
  parentCategoryId?: string;
  parentCategoryName?: string;
  /** Live family / parent name shown as a prefix on each option field. */
  familyName?: string;
  /** Options already under this family (editable roster). */
  existingOptions?: ExistingFamilyOption[];
  rosterBranchId?: string;
  canCatalogWrite?: boolean;
  onRefreshRoster?: () => void | Promise<void>;
  onRosterMessage?: (message: string) => void;
  sortedCategories: CategoryRecord[];
  branches: BranchRecord[];
  suppliersForLink: SupplierRecord[];
  suppliersLoading: boolean;
  loadSuppliersForLink: () => void | Promise<void>;
  canLinkSupplier: boolean;
  canListSuppliers: boolean;
  canSetSellPrice: boolean;
  canInventoryWrite: boolean;
  currencyCode: string;
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void | Promise<void>;
  suggestedNextSku?: string | null;
};

function packCreateHint(unitsRaw: string, source: string): string {
  const units = toNumber(unitsRaw);
  const name = source.trim() || "the product";
  if (units != null && units > 1) {
    const shown = Number.isInteger(units)
      ? units.toLocaleString()
      : units.toLocaleString(undefined, { maximumFractionDigits: 2 });
    return `1 pack = ${shown} ${name}. That many leave the shelf each time this sells.`;
  }
  return `Type how many ${name} are in one pack. A tray of 30 is 30.`;
}

function icClass(disabled?: boolean) {
  return cn(
    productFormInputClass,
    disabled && "cursor-not-allowed bg-muted/50 text-muted-foreground",
  );
}

function Label({
  label,
  children,
  className,
  required,
}: {
  label: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  required?: boolean;
}) {
  return (
    <label className={cn("flex flex-col gap-1.5", className)}>
      <span className={cn(productFormLabelClass, "flex items-center gap-1")}>
        {label}
        {required ? (
          <span className={productFormRequiredClass} aria-hidden>
            *
          </span>
        ) : null}
      </span>
      {children}
    </label>
  );
}

function CompactSectionToggle({
  label,
  expanded,
  onToggle,
  badge,
}: {
  label: string;
  expanded: boolean;
  onToggle: () => void;
  badge?: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className="flex w-full items-center gap-2 border-y border-border bg-muted/15 px-3 py-2 text-left transition-colors hover:bg-muted/25"
    >
      {expanded ? (
        <ChevronDown
          className="size-3.5 shrink-0 text-foreground/40"
          aria-hidden
        />
      ) : (
        <ChevronRight
          className="size-3.5 shrink-0 text-foreground/40"
          aria-hidden
        />
      )}
      <span className="min-w-0 flex-1 text-[11px] font-semibold tracking-tight text-foreground/70">
        {label}
      </span>
      {badge}
    </button>
  );
}

function ToggleChip({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-medium transition",
        checked
          ? "border-foreground bg-foreground text-background"
          : "border-border bg-background text-foreground/55 hover:border-foreground/40 hover:text-foreground",
      )}
    >
      <span
        className={cn(
          "flex size-3 items-center justify-center border transition",
          checked
            ? "border-background/40 bg-transparent text-background"
            : "border-muted-foreground/45 bg-background",
        )}
      >
        {checked ? (
          <svg width="8" height="8" viewBox="0 0 10 10" fill="none" aria-hidden>
            <path
              d="M2 5L4 7L8 3"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        ) : null}
      </span>
      {label}
    </button>
  );
}

function syncCostsFromBuy(buyRaw: string, prev: VariantDraft): VariantDraft {
  const buy = toNumber(buyRaw);
  if (buy == null) {
    return { ...prev, defaultCostPrice: buyRaw, openingUnitCost: "" };
  }
  const packQty = Math.max(1, toNumber(prev.bundleQty) ?? 1);
  const perUnit = buy / packQty;
  const perUnitStr = Number.isFinite(perUnit) ? String(perUnit) : "";
  return {
    ...prev,
    defaultCostPrice: buyRaw,
    // Stock unit cost mirrors buy price — no separate field in the drawer.
    openingUnitCost: perUnitStr,
  };
}

function VariantPricingRow({
  draft,
  onPatch,
  currencyCode,
}: {
  draft: VariantDraft;
  onPatch: (partial: Partial<VariantDraft>) => void;
  currencyCode: string;
}) {
  const cur = currencyCode ? ` (${currencyCode})` : "";
  const buy = toNumber(draft.defaultCostPrice);
  const sell = toNumber(draft.bundlePrice);
  const packQty = Math.max(1, toNumber(draft.bundleQty) ?? 1);
  const marginInfo = useMemo(() => {
    if (buy == null || sell == null || sell <= 0) return null;
    const profit = sell - buy / packQty;
    const margin = (profit / sell) * 100;
    return { profit, margin, valid: true as const };
  }, [buy, sell, packQty]);

  const tone =
    marginInfo && marginInfo.margin >= 20
      ? "text-emerald-700 dark:text-emerald-400"
      : marginInfo && marginInfo.margin >= 10
        ? "text-amber-700 dark:text-amber-400"
        : marginInfo
          ? "text-red-700 dark:text-red-400"
          : "text-foreground/35";

  return (
    <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:items-end">
      <Label required label={`Sell price${cur}`}>
        <input
          type="number"
          inputMode="decimal"
          className={icClass()}
          placeholder="0.00"
          value={draft.bundlePrice}
          onChange={(e) => onPatch({ bundlePrice: e.target.value })}
        />
      </Label>
      <div
        className="flex min-w-[4.5rem] flex-col items-center justify-end gap-1 rounded-none border border-border bg-muted/15 px-2 py-1.5 sm:min-h-[4.25rem]"
        aria-live="polite"
      >
        <span className={productFormSectionTitleClass}>Margin</span>
        <span
          className={cn(
            "text-base font-semibold tabular-nums leading-none",
            tone,
          )}
        >
          {marginInfo ? `${marginInfo.margin.toFixed(0)}%` : "—"}
        </span>
        {marginInfo ? (
          <span className={cn(productFormHintClass, "tabular-nums")}>
            +{currencyCode || "KES"} {formatAmount(marginInfo.profit)}
          </span>
        ) : (
          <span className={productFormHintClass}>per sale</span>
        )}
      </div>
      <Label label={`Buy price${cur}`}>
        <input
          type="number"
          inputMode="decimal"
          className={icClass()}
          placeholder="0.00"
          value={draft.defaultCostPrice}
          onChange={(e) => onPatch(syncCostsFromBuy(e.target.value, draft))}
        />
      </Label>
    </div>
  );
}

function VariantRowFields({
  row,
  index,
  canRemove,
  onRemove,
  onPatch,
  suggestedNextSku,
  currencyCode,
  branches,
  canInventoryWrite,
  parentIsProductGroup,
  parentCategoryId,
  familyName = "",
  sortedCategories,
  onScanBarcode,
  onChoosePhoto,
}: {
  row: VariantDraft;
  index: number;
  canRemove: boolean;
  onRemove: () => void;
  onPatch: (partial: Partial<VariantDraft>) => void;
  suggestedNextSku?: string | null;
  currencyCode: string;
  branches: BranchRecord[];
  canInventoryWrite: boolean;
  parentIsProductGroup: boolean;
  parentCategoryId?: string;
  familyName?: string;
  sortedCategories: CategoryRecord[];
  onScanBarcode: () => void;
  onChoosePhoto: () => void;
}) {
  const familyPrefix = normalizeFamilyPrefix(familyName);
  const costPerUnit = useMemo(() => {
    const buy = toNumber(row.defaultCostPrice);
    const pack = Math.max(1, toNumber(row.bundleQty) ?? 1);
    if (buy != null) return buy / pack;
    return null;
  }, [row.defaultCostPrice, row.bundleQty]);

  const categoryOptions = useMemo(
    () => categorySelectOptions(sortedCategories),
    [sortedCategories],
  );

  const categorySelectValue =
    row.categoryId.trim() || parentCategoryId?.trim() || "";

  const categoryField = (
    <Label className="gap-0.5" label="Category">
      <SearchableSelect
        className={productFormSelectClass}
        value={categorySelectValue}
        onChange={(categoryId) => onPatch({ categoryId })}
        options={categoryOptions}
        noneLabel={parentCategoryId ? undefined : "None"}
        placeholder="Type to find…"
        aria-label="Category"
      />
    </Label>
  );

  const namePlaceholder = row.isPackageVariant
    ? "Tray of 30"
    : familyPrefix
      ? "1kg, 20ml…"
      : "500 g · Blue";

  return (
    <div className="space-y-2">
      {canRemove ? (
        <div className="flex justify-end">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 gap-1 px-1.5 text-[11px] text-destructive hover:bg-destructive/10 hover:text-destructive"
            onClick={onRemove}
          >
            <Trash2 className="size-3" aria-hidden />
            Remove
          </Button>
        </div>
      ) : null}

      <FormDrawerSheet>
        <FormDrawerFields appearance="sharp" embedded>
          {!parentIsProductGroup ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <ToggleChip
                checked={row.isPackageVariant}
                onChange={(v) =>
                  onPatch({
                    isPackageVariant: v,
                    openingQty: v ? "" : row.openingQty,
                  })
                }
                label="Sell as a pack"
              />
              <PackHowItWorksButton />
            </div>
          ) : null}

          <div className="flex items-start gap-2">
            <div className="flex flex-col gap-1.5">
              <span className={productFormLabelClass}>Photo</span>
              <button
                type="button"
                className={cn(
                  "flex size-9 shrink-0 items-center justify-center overflow-hidden border border-dashed border-border bg-muted/30 text-muted-foreground hover:border-foreground/40 hover:text-foreground",
                  row.imagePreview && "border-solid p-0",
                )}
                aria-label={
                  row.imagePreview
                    ? `Change photo for ${row.variantName.trim() || `size ${index + 1}`}`
                    : `Add photo for ${row.variantName.trim() || `size ${index + 1}`}`
                }
                onClick={onChoosePhoto}
              >
                {row.imagePreview ? (
                  // eslint-disable-next-line @next/next/no-img-element -- local draft preview
                  <img
                    src={row.imagePreview}
                    alt=""
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <ImagePlus className="size-4" aria-hidden />
                )}
              </button>
            </div>
            <div className="min-w-0 flex-1">
              <Label
                required
                label={row.isPackageVariant ? "Package name" : "Size or flavour"}
              >
            {familyPrefix && !row.isPackageVariant ? (
              <div
                className={cn(
                  "flex h-9 w-full min-w-0 items-stretch overflow-hidden border border-border bg-background",
                  "focus-within:border-[var(--catalog-primary,#0f766e)] focus-within:ring-2 focus-within:ring-[color-mix(in_srgb,var(--catalog-primary,#0f766e)_22%,transparent)]",
                )}
              >
                <span
                  className="flex max-w-[46%] shrink-0 items-center truncate border-r border-border bg-muted/40 px-2.5 text-[12px] font-medium text-muted-foreground"
                  title={familyPrefix}
                >
                  {familyPrefix}
                </span>
                <input
                  className={cn(
                    icClass(),
                    "min-w-0 flex-1 border-0 shadow-none focus-visible:ring-0",
                  )}
                  placeholder={namePlaceholder}
                  value={row.variantName}
                  onChange={(e) =>
                    onPatch({
                      variantName: stripFamilyPrefixFromInput(
                        e.target.value,
                        familyPrefix,
                      ),
                    })
                  }
                  required={index === 0}
                  autoComplete="off"
                  aria-label={`Size or flavour after ${familyPrefix}`}
                />
              </div>
            ) : (
              <input
                className={icClass()}
                placeholder={namePlaceholder}
                value={row.variantName}
                onChange={(e) => onPatch({ variantName: e.target.value })}
                required={index === 0}
                autoComplete="off"
              />
            )}
            {familyPrefix && !row.isPackageVariant ? (
              <span className={productFormHintClass}>
                Only type what’s different — the family name is already set.
              </span>
            ) : null}
          </Label>
            </div>
          </div>

          {row.isPackageVariant ? (
            <>
              <PackTypePicker
                value={row.packagingUnitName}
                onChange={(next) => {
                  const previous = row.packagingUnitName.trim().toLowerCase();
                  const name = row.variantName.trim().toLowerCase();
                  const known = (PACK_TYPE_CHOICES as readonly string[]).includes(name);
                  const replaceName = !name || name === previous || known;
                  onPatch({
                    packagingUnitName: next,
                    ...(replaceName
                      ? {
                          variantName: next
                            ? next.charAt(0).toUpperCase() + next.slice(1)
                            : "",
                        }
                      : {}),
                  });
                }}
              />
              <Label
                required
                label={`How many ${familyPrefix || "units"} leave the shelf`}
              >
                <input
                  type="number"
                  inputMode="numeric"
                  className={icClass()}
                  placeholder="30"
                  min={1}
                  value={row.unitsPerPackage}
                  onChange={(e) => onPatch({ unitsPerPackage: e.target.value })}
                />
                <span className={productFormHintClass}>
                  {packCreateHint(row.unitsPerPackage, familyPrefix)}
                </span>
              </Label>
              <Label
                label={`Price of 1 pack${currencyCode ? ` (${currencyCode})` : ""}`}
              >
                <input
                  type="number"
                  inputMode="decimal"
                  className={icClass()}
                  placeholder="0.00"
                  value={row.bundlePrice}
                  onChange={(e) => onPatch({ bundlePrice: e.target.value })}
                />
                <span className={productFormHintClass}>
                  What the customer pays for the pack, not for each unit.
                </span>
              </Label>
            </>
          ) : (
            <VariantPricingRow
              draft={row}
              onPatch={onPatch}
              currencyCode={currencyCode}
            />
          )}
        </FormDrawerFields>

        <FormDrawerFields legend="Codes" appearance="sharp" embedded>
          <div className="grid gap-2 sm:grid-cols-2">
            <Label label="Barcode">
              <div className="flex gap-px overflow-hidden rounded-none border border-border bg-border">
                <input
                  className={cn(
                    icClass(),
                    "min-w-0 flex-1 border-0 font-mono text-xs focus-visible:ring-inset",
                  )}
                  placeholder="Scan or type"
                  value={row.barcode}
                  onChange={(e) => onPatch({ barcode: e.target.value })}
                />
                <button
                  type="button"
                  onClick={onScanBarcode}
                  className="flex size-8 shrink-0 items-center justify-center bg-background text-foreground/50 hover:bg-muted/50 hover:text-foreground"
                  aria-label="Scan barcode"
                >
                  <Camera className="size-3.5" aria-hidden />
                </button>
              </div>
            </Label>
            <div className="flex min-w-0 flex-col gap-1.5">
              <span className={productFormLabelClass}>SKU</span>
              <div className="flex gap-1.5">
                <input
                  className={cn(icClass(), "min-w-0 flex-1 font-mono text-xs")}
                  placeholder="Auto"
                  value={row.sku}
                  onChange={(e) => onPatch({ sku: e.target.value })}
                />
                {index === 0 && suggestedNextSku ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 shrink-0 rounded-none px-2 font-mono text-[10px] tracking-tight shadow-none"
                    onClick={() => onPatch({ sku: suggestedNextSku })}
                  >
                    {suggestedNextSku}
                  </Button>
                ) : null}
              </div>
            </div>
          </div>
        </FormDrawerFields>

        {row.isPackageVariant ? (
          <FormDrawerFields legend="Stock" appearance="sharp" embedded>
            <p className="text-[11px] leading-snug text-muted-foreground">
              You don’t count this pack. Stock stays on{" "}
              {familyPrefix || "the product"}, and each sale takes the number
              above off that shelf.
            </p>
            {categoryField}
          </FormDrawerFields>
        ) : canInventoryWrite ? (
          <FormDrawerFields legend="Stock" appearance="sharp" embedded>
            <StockIncreaseFields
              mode="opening"
              minimal
              hideUnitCostInput
              branches={branches}
              branchId={row.openingBranchId}
              onBranchIdChange={(id) => onPatch({ openingBranchId: id })}
              quantity={row.openingQty}
              onQuantityChange={(v) => onPatch({ openingQty: v })}
              unitCost={row.openingUnitCost}
              onUnitCostChange={(v) => onPatch({ openingUnitCost: v })}
              currentUnitCost={costPerUnit}
              quantityAside={categoryField}
              className="space-y-2 border-0 bg-transparent p-0 shadow-none ring-0"
            />
          </FormDrawerFields>
        ) : (
          <FormDrawerFields legend="Category" appearance="sharp" embedded>
            {categoryField}
          </FormDrawerFields>
        )}
      </FormDrawerSheet>
    </div>
  );
}

export function VariantDrawerForm({
  variantDraftRows,
  setVariantDraftRows,
  addVariantDraftRow,
  removeVariantDraftRow,
  parentIsProductGroup,
  parentCategoryId,
  parentCategoryName: _parentCategoryName,
  familyName = "",
  existingOptions = [],
  rosterBranchId = "",
  canCatalogWrite = false,
  onRefreshRoster,
  onRosterMessage,
  sortedCategories,
  branches,
  suppliersForLink,
  suppliersLoading,
  loadSuppliersForLink,
  canLinkSupplier,
  canListSuppliers,
  canSetSellPrice,
  canInventoryWrite,
  currencyCode,
  onSubmit,
  suggestedNextSku,
}: Props) {
  const [extrasRow, setExtrasRow] = useState(0);
  const [moreExpanded, setMoreExpanded] = useState(false);
  const [scannerRow, setScannerRow] = useState<number | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const photoRowRef = useRef<number | null>(null);
  const familyPrefix = normalizeFamilyPrefix(familyName);

  useEffect(() => {
    setExtrasRow((i) => Math.min(i, Math.max(0, variantDraftRows.length - 1)));
  }, [variantDraftRows.length]);

  useEffect(() => {
    const parentCat = parentCategoryId?.trim();
    if (!parentCat) return;
    setVariantDraftRows((rows) => {
      let changed = false;
      const next = rows.map((r) => {
        if (r.categoryId.trim()) return r;
        changed = true;
        return { ...r, categoryId: parentCat };
      });
      return changed ? next : rows;
    });
  }, [parentCategoryId, setVariantDraftRows]);

  const patchRow = useCallback(
    (index: number, partial: Partial<VariantDraft>) => {
      setVariantDraftRows((rows) =>
        rows.map((r, i) => (i === index ? { ...r, ...partial } : r)),
      );
    },
    [setVariantDraftRows],
  );

  const extrasDraft = variantDraftRows[extrasRow] ?? emptyVariantDraft();

  const hasMoreData = Boolean(
    extrasDraft.description ||
      extrasDraft.unitType ||
      extrasDraft.minStockLevel ||
      extrasDraft.reorderLevel ||
      extrasDraft.reorderQty ||
      extrasDraft.supplierId ||
      extrasDraft.supplierSku ||
      extrasDraft.sellingPrice ||
      extrasDraft.sellBranchId,
  );

  const applyRowPhoto = useCallback(
    (index: number, file: File | null) => {
      setVariantDraftRows((rows) =>
        rows.map((row, i) => {
          if (i !== index) return row;
          if (row.imagePreview) URL.revokeObjectURL(row.imagePreview);
          if (!file) return { ...row, imageFile: null, imagePreview: null };
          return {
            ...row,
            imageFile: file,
            imagePreview: URL.createObjectURL(file),
            imageKey: "",
          };
        }),
      );
    },
    [setVariantDraftRows],
  );

  return (
    <form id="add-variant-form" className="space-y-3" onSubmit={onSubmit}>
      <input
        ref={photoInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        onChange={(e) => {
          const index = photoRowRef.current;
          const file = e.target.files?.[0] ?? null;
          photoRowRef.current = null;
          e.target.value = "";
          if (index == null || !file || !file.type.startsWith("image/")) return;
          applyRowPhoto(index, file);
        }}
      />
      <div className="space-y-1">
        <p className={productFormSectionTitleClass}>
          {variantDraftRows.some((r) => r.isPackageVariant)
            ? "New pack"
            : "New size"}
        </p>
        {variantDraftRows.some((r) => r.isPackageVariant) ? (
          <p className={productFormHintClass}>
            A pack is another way to sell {familyPrefix || "this product"}. One
            sale takes several units off that shelf.
          </p>
        ) : familyPrefix ? (
          <p className={productFormHintClass}>
            Type only the size or flavour — “{familyPrefix}” stays as the
            family.
          </p>
        ) : null}
      </div>

      {variantDraftRows.map((row, index) => (
        <VariantRowFields
          key={index}
          row={row}
          index={index}
          canRemove={index > 0}
          onRemove={() => removeVariantDraftRow(index)}
          onPatch={(partial) => patchRow(index, partial)}
          suggestedNextSku={suggestedNextSku}
          currencyCode={currencyCode}
          branches={branches}
          canInventoryWrite={canInventoryWrite}
          parentIsProductGroup={parentIsProductGroup}
          parentCategoryId={parentCategoryId}
          familyName={familyPrefix}
          sortedCategories={sortedCategories}
          onScanBarcode={() => setScannerRow(index)}
          onChoosePhoto={() => {
            photoRowRef.current = index;
            photoInputRef.current?.click();
          }}
        />
      ))}

      <div className="flex justify-center pt-1">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 gap-1.5 text-xs shadow-none"
          onClick={addVariantDraftRow}
        >
          <Plus className="size-3.5" aria-hidden />
          Add another size
        </Button>
      </div>

      {variantDraftRows.length > 1 ? (
        <div
          className={cn(
            "flex flex-wrap items-center gap-2",
            productFormMetaClass,
          )}
        >
          <span>More options for</span>
          <select
            className={cn(productFormSelectClass, "h-8 max-w-[12rem] text-xs")}
            value={extrasRow}
            onChange={(e) => setExtrasRow(Number(e.target.value))}
          >
            {variantDraftRows.map((r, i) => (
              <option key={i} value={i}>
                {r.variantName.trim() || `Variant ${i + 1}`}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      <CompactSectionToggle
        label="More options"
        expanded={moreExpanded}
        onToggle={() => setMoreExpanded((o) => !o)}
        badge={
          hasMoreData ? (
            <span className="inline-flex size-1.5 rounded-none bg-foreground" />
          ) : undefined
        }
      />

      {moreExpanded ? (
        <div className="space-y-3 border border-t-0 border-border bg-background p-3 shadow-none">
          {canLinkSupplier ? (
            <div className="space-y-2">
              {canListSuppliers && suppliersForLink.length === 0 ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs"
                  disabled={suppliersLoading}
                  onClick={() => void loadSuppliersForLink()}
                >
                  {suppliersLoading ? "Loading…" : "Load suppliers"}
                </Button>
              ) : null}
              <Label label="Supplier">
                <select
                  className={productFormSelectClass}
                  value={
                    suppliersForLink.some(
                      (s) => s.id === extrasDraft.supplierId,
                    )
                      ? extrasDraft.supplierId
                      : ""
                  }
                  onChange={(e) =>
                    patchRow(extrasRow, { supplierId: e.target.value })
                  }
                >
                  <option value="">— None —</option>
                  {suppliersForLink.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </Label>
              <div className="grid gap-2 sm:grid-cols-2">
                <Label label="Supplier SKU">
                  <input
                    className={icClass()}
                    value={extrasDraft.supplierSku}
                    onChange={(e) =>
                      patchRow(extrasRow, { supplierSku: e.target.value })
                    }
                  />
                </Label>
                <label className="flex items-center gap-2 pt-5 text-xs">
                  <input
                    type="checkbox"
                    checked={extrasDraft.setPrimarySupplier}
                    onChange={(e) =>
                      patchRow(extrasRow, {
                        setPrimarySupplier: e.target.checked,
                      })
                    }
                    className="size-3.5 rounded-none border-border"
                  />
                  Primary supplier
                </label>
              </div>
            </div>
          ) : null}

          {canSetSellPrice ? (
            <div className="grid gap-2 sm:grid-cols-2">
              <Label
                label={`Branch sell price${currencyCode ? ` (${currencyCode})` : ""}`}
              >
                <input
                  type="number"
                  inputMode="decimal"
                  className={icClass()}
                  placeholder="0.00"
                  value={extrasDraft.sellingPrice}
                  onChange={(e) =>
                    patchRow(extrasRow, { sellingPrice: e.target.value })
                  }
                />
              </Label>
              <Label label="Effective from">
                <input
                  type="date"
                  className={icClass()}
                  value={extrasDraft.sellEffectiveFrom}
                  onChange={(e) =>
                    patchRow(extrasRow, { sellEffectiveFrom: e.target.value })
                  }
                />
              </Label>
              <Label className="sm:col-span-2" label="Branch">
                <select
                  className={productFormSelectClass}
                  value={extrasDraft.sellBranchId}
                  onChange={(e) =>
                    patchRow(extrasRow, { sellBranchId: e.target.value })
                  }
                >
                  <option value="">All locations</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </Label>
            </div>
          ) : null}

          <Label label="Description">
            <textarea
              className={productFormTextareaClass}
              placeholder="Optional"
              rows={2}
              value={extrasDraft.description}
              onChange={(e) =>
                patchRow(extrasRow, { description: e.target.value })
              }
            />
          </Label>

          <Label label="Unit">
            <input
              className={icClass()}
              placeholder="each, kg…"
              value={extrasDraft.unitType}
              onChange={(e) =>
                patchRow(extrasRow, { unitType: e.target.value })
              }
            />
          </Label>

          <div className="grid gap-2 sm:grid-cols-3">
            <Label label="Min stock">
              <input
                type="number"
                inputMode="decimal"
                className={icClass()}
                placeholder="—"
                value={extrasDraft.minStockLevel}
                onChange={(e) =>
                  patchRow(extrasRow, { minStockLevel: e.target.value })
                }
              />
            </Label>
            <Label label="Reorder at">
              <input
                type="number"
                inputMode="decimal"
                className={icClass()}
                placeholder="—"
                value={extrasDraft.reorderLevel}
                onChange={(e) =>
                  patchRow(extrasRow, { reorderLevel: e.target.value })
                }
              />
            </Label>
            <Label label="Reorder qty">
              <input
                type="number"
                inputMode="decimal"
                className={icClass()}
                placeholder="—"
                value={extrasDraft.reorderQty}
                onChange={(e) =>
                  patchRow(extrasRow, { reorderQty: e.target.value })
                }
              />
            </Label>
          </div>
        </div>
      ) : null}

      <FamilyRosterPad
        options={existingOptions}
        familyName={familyPrefix}
        currencyCode={currencyCode}
        branchId={rosterBranchId}
        canCatalogWrite={canCatalogWrite}
        canInventoryWrite={canInventoryWrite}
        onRefresh={onRefreshRoster}
        onMessage={onRosterMessage}
      />

      {scannerRow != null ? (
        <BarcodeScanner
          onScan={(barcode) => {
            patchRow(scannerRow, { barcode });
            setScannerRow(null);
          }}
          onClose={() => setScannerRow(null)}
        />
      ) : null}
    </form>
  );
}
