"use client";

import { useMemo, useState } from "react";

import type { CategoryRecord, SupplierItemLinkRecord } from "@/lib/api";
import { supplierCategoryLabel } from "@/lib/supplier-roster";
import { cn } from "@/lib/utils";

import { HAIRLINE } from "./supplier-ui-tokens";

const selectClass = cn(
  "h-8 min-w-0 rounded-[2px] border bg-white px-1.5 text-[12px] text-foreground",
  HAIRLINE,
  "focus-visible:outline-none focus-visible:border-[var(--pos-primary,#1D4B3B)]",
  "disabled:cursor-not-allowed disabled:opacity-50",
);

/** Catalog category whose name is the supplier's category, if the shop has one. */
export function categoryMatchingSupplier(
  supplierType: string | null | undefined,
  categories: readonly CategoryRecord[],
): CategoryRecord | null {
  const label = supplierCategoryLabel(supplierType);
  if (!label) return null;
  const key = label.toLowerCase();
  const matches = categories.filter(
    (category) => category.active && category.name.trim().toLowerCase() === key,
  );
  if (matches.length === 0) return null;
  return matches.find((category) => !category.parentId) ?? matches[0];
}

function categoryLabel(
  category: CategoryRecord,
  byId: ReadonlyMap<string, CategoryRecord>,
): string {
  const names: string[] = [];
  let current: CategoryRecord | undefined = category;
  const seen = new Set<string>();
  while (current && !seen.has(current.id) && names.length < 4) {
    seen.add(current.id);
    names.unshift(current.name.trim());
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return names.join(" / ");
}

export function SupplierColumnSwitch({
  pane,
  productCount,
  onChange,
}: {
  pane: "details" | "products";
  productCount: number | null;
  onChange: (pane: "details" | "products") => void;
}) {
  const options = [
    { id: "details" as const, label: "Details" },
    {
      id: "products" as const,
      label: productCount == null ? "Products" : `Products ${productCount}`,
    },
  ];
  return (
    <div
      className={cn("grid shrink-0 grid-cols-2 border-b bg-white", HAIRLINE)}
      role="tablist"
      aria-label="Supplier column"
    >
      {options.map((option) => {
        const selected = pane === option.id;
        return (
          <button
            key={option.id}
            type="button"
            role="tab"
            aria-selected={selected}
            className={cn(
              "h-9 text-[12px] font-semibold tracking-[-0.02em]",
              selected
                ? "bg-[var(--pos-primary,#1D4B3B)] text-white"
                : "text-[color-mix(in_srgb,var(--order-ink,#121A16)_62%,transparent)] hover:bg-[color-mix(in_srgb,var(--pos-primary,#1D4B3B)_6%,white)]",
            )}
            onClick={() => onChange(option.id)}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export function SupplierLinkedProducts({
  supplierType,
  links,
  linksBusy,
  categories,
  canWriteItems,
  canLinkProducts,
  onChangeCategory,
  onMoveAll,
  onLinkProducts,
}: {
  supplierType: string | null | undefined;
  links: SupplierItemLinkRecord[];
  linksBusy: boolean;
  categories: CategoryRecord[];
  canWriteItems: boolean;
  canLinkProducts: boolean;
  onChangeCategory: (itemId: string, categoryId: string) => Promise<void>;
  onMoveAll: (categoryId: string) => Promise<void>;
  onLinkProducts?: () => void;
}) {
  const supplierCategory = supplierCategoryLabel(supplierType);
  const matched = categoryMatchingSupplier(supplierType, categories);
  const [bulkId, setBulkId] = useState(matched?.id ?? "");
  const [rowBusy, setRowBusy] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const byId = useMemo(
    () => new Map(categories.map((category) => [category.id, category])),
    [categories],
  );
  const options = useMemo(
    () =>
      categories
        .filter((category) => category.active)
        .map((category) => ({ id: category.id, label: categoryLabel(category, byId) }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [byId, categories],
  );
  const chosenBulk = bulkId || matched?.id || "";
  const already =
    chosenBulk === ""
      ? 0
      : links.filter((link) => link.categoryId === chosenBulk).length;

  const saveOne = async (itemId: string, categoryId: string) => {
    setRowBusy(itemId);
    setError(null);
    try {
      await onChangeCategory(itemId, categoryId);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not change the category.");
    } finally {
      setRowBusy(null);
    }
  };

  const moveAll = async () => {
    if (!chosenBulk) return;
    setBulkBusy(true);
    setError(null);
    try {
      await onMoveAll(chosenBulk);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not move the products.");
    } finally {
      setBulkBusy(false);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className={cn("shrink-0 border-b px-3 py-2.5", HAIRLINE)}>
        <p className="text-[12px] text-[color-mix(in_srgb,var(--order-ink,#121A16)_62%,transparent)]">
          {supplierCategory
            ? `Supplier category is ${supplierCategory}`
            : "This supplier has no category yet."}
          {matched ? "" : supplierCategory ? " No product category uses that name." : ""}
        </p>
        {canWriteItems && links.length > 0 ? (
          <div className="mt-2 flex gap-1.5">
            <select
              className={cn(selectClass, "min-w-0 flex-1")}
              aria-label="Category for every linked product"
              value={chosenBulk}
              disabled={bulkBusy || linksBusy}
              onChange={(event) => setBulkId(event.target.value)}
            >
              <option value="">Choose a category</option>
              {options.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="h-8 shrink-0 rounded-[2px] bg-[var(--pos-primary,#1D4B3B)] px-2.5 text-[12px] font-semibold text-white hover:bg-[color-mix(in_srgb,var(--pos-primary,#1D4B3B)_88%,black)] disabled:opacity-50"
              disabled={!chosenBulk || bulkBusy || linksBusy || already === links.length}
              onClick={() => void moveAll()}
            >
              {bulkBusy ? "Moving…" : already === links.length && chosenBulk ? "Already there" : "Move all"}
            </button>
          </div>
        ) : null}
        {canLinkProducts && onLinkProducts ? (
          <button
            type="button"
            className="mt-2 text-[12px] font-semibold text-[var(--pos-primary,#1D4B3B)] underline-offset-2 hover:underline"
            onClick={onLinkProducts}
          >
            Link products
          </button>
        ) : null}
        {error ? (
          <p className="mt-1.5 text-[12px] text-[#9a2e16]" role="alert">
            {error}
          </p>
        ) : null}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {linksBusy && links.length === 0 ? (
          <p className="px-3 py-6 text-[13px] text-muted-foreground">Loading products…</p>
        ) : links.length === 0 ? (
          <p className="px-3 py-6 text-[13px] text-[color-mix(in_srgb,var(--order-ink,#121A16)_70%,transparent)]">
            No products are linked to this supplier yet.
          </p>
        ) : (
          <ul>
            {links.map((link) => (
              <li
                key={link.id}
                className={cn(
                  "grid grid-cols-[minmax(0,1fr)_9.5rem] items-center gap-2 border-b px-3 py-2",
                  HAIRLINE,
                )}
              >
                <span className="min-w-0">
                  <span className="block truncate text-[13px] font-medium text-foreground">
                    {link.itemName}
                  </span>
                  <span className="block truncate text-[11px] text-muted-foreground">
                    {[link.sku, link.primary ? "Primary" : null].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <select
                  className={selectClass}
                  aria-label={`Category for ${link.itemName}`}
                  value={link.categoryId ?? ""}
                  disabled={!canWriteItems || rowBusy === link.itemId || bulkBusy}
                  onChange={(event) => void saveOne(link.itemId, event.target.value)}
                >
                  <option value="">Not set</option>
                  {options.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.label}
                    </option>
                  ))}
                  {link.categoryId && !options.some((option) => option.id === link.categoryId) ? (
                    <option value={link.categoryId}>This category</option>
                  ) : null}
                </select>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
