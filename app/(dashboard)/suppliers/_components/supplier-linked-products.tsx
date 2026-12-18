"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { itemCatalogDisplayTitle } from "@/lib/cashier-item-display";
import {
  fetchItemsPage,
  type CategoryRecord,
  type ItemSummaryRecord,
  type SupplierItemLinkRecord,
} from "@/lib/api";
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

const LINK_PAGE = 40;

/** Catalog rows that can still be linked: sellable SKUs not already on this supplier. */
export function catalogRowsToLink(
  rows: readonly ItemSummaryRecord[],
  linkedItemIds: ReadonlySet<string>,
): ItemSummaryRecord[] {
  return rows.filter((row) => row.groupLabelOnly !== true && !linkedItemIds.has(row.id));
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

function CatalogToLink({
  supplierId,
  linkedItemIds,
  disabled,
  onLink,
}: {
  supplierId: string;
  linkedItemIds: ReadonlySet<string>;
  disabled: boolean;
  onLink: (itemIds: string[]) => Promise<void>;
}) {
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [rows, setRows] = useState<ItemSummaryRecord[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [page, setPage] = useState(0);
  const [last, setLast] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [linking, setLinking] = useState(false);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const gen = useRef(0);
  const linkedRef = useRef(linkedItemIds);
  linkedRef.current = linkedItemIds;

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(query.trim()), 200);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const ticket = ++gen.current;
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    void fetchItemsPage(debounced || undefined, {
      page: 0,
      size: LINK_PAGE,
      catalogScope: "SKUS_ONLY",
      excludeLinkedSupplierId: supplierId,
      sort: [{ property: "name", direction: "asc" }],
      signal: controller.signal,
    })
      .then((result) => {
        if (ticket !== gen.current) return;
        setRows(catalogRowsToLink(result.content, linkedRef.current));
        setTotal(result.totalElements);
        setPage(result.number);
        setLast(result.last);
      })
      .catch((caught: unknown) => {
        if (ticket !== gen.current || controller.signal.aborted) return;
        setRows([]);
        setTotal(null);
        setError(caught instanceof Error ? caught.message : "Could not load the catalog.");
      })
      .finally(() => {
        if (ticket === gen.current) setLoading(false);
      });
    return () => controller.abort();
  }, [supplierId, debounced, reload]);

  useEffect(() => {
    setRows((current) => catalogRowsToLink(current, linkedItemIds));
    setSelected((current) => {
      if (current.size === 0) return current;
      const next = new Set<string>();
      for (const id of current) {
        if (!linkedItemIds.has(id)) next.add(id);
      }
      return next.size === current.size ? current : next;
    });
  }, [linkedItemIds]);

  const visible = useMemo(
    () => catalogRowsToLink(rows, linkedItemIds),
    [rows, linkedItemIds],
  );
  const allOn = visible.length > 0 && visible.every((row) => selected.has(row.id));

  const loadMore = async () => {
    if (last || loadingMore || loading) return;
    const ticket = gen.current;
    setLoadingMore(true);
    try {
      const result = await fetchItemsPage(debounced || undefined, {
        page: page + 1,
        size: LINK_PAGE,
        catalogScope: "SKUS_ONLY",
        excludeLinkedSupplierId: supplierId,
        sort: [{ property: "name", direction: "asc" }],
      });
      if (ticket !== gen.current) return;
      setRows((current) => {
        const seen = new Set(current.map((row) => row.id));
        const extra = catalogRowsToLink(result.content, linkedRef.current).filter(
          (row) => !seen.has(row.id),
        );
        return [...current, ...extra];
      });
      setTotal(result.totalElements);
      setPage(result.number);
      setLast(result.last);
    } catch (caught) {
      if (ticket === gen.current) {
        setError(caught instanceof Error ? caught.message : "Could not load more products.");
      }
    } finally {
      if (ticket === gen.current) setLoadingMore(false);
    }
  };

  const linkIds = async (ids: string[]) => {
    const pending = ids.filter((id) => !linkedItemIds.has(id));
    if (pending.length === 0 || linking) return;
    setLinking(true);
    setError(null);
    try {
      await onLink(pending);
      setReload((current) => current + 1);
      setSelected((current) => {
        const next = new Set(current);
        for (const id of pending) next.delete(id);
        return next;
      });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not link the products.");
    } finally {
      setLinking(false);
    }
  };

  const busy = disabled || linking;
  const chosen = Array.from(selected).filter((id) => !linkedItemIds.has(id));

  return (
    <div className="mt-2">
      <input
        className={cn(selectClass, "w-full")}
        value={query}
        disabled={busy}
        placeholder="Search the catalog to link more"
        aria-label="Search the catalog to link more"
        onChange={(event) => setQuery(event.target.value)}
      />
      <div className={cn("mt-1.5 max-h-52 overflow-y-auto border bg-white", HAIRLINE)}>
        <div className={cn("sticky top-0 z-10 flex items-center gap-2 border-b bg-white px-2 py-1.5", HAIRLINE)}>
          <input
            type="checkbox"
            className="size-3.5 shrink-0 accent-[var(--pos-primary,#1D4B3B)]"
            checked={allOn}
            disabled={busy || visible.length === 0}
            aria-label="Select every product shown"
            onChange={() => {
              setSelected((current) => {
                const next = new Set(current);
                if (allOn) {
                  for (const row of visible) next.delete(row.id);
                } else {
                  for (const row of visible) next.add(row.id);
                }
                return next;
              });
            }}
          />
          <span className="min-w-0 flex-1 truncate text-[11px] text-muted-foreground">
            {loading && visible.length === 0
              ? "Loading catalog…"
              : total == null
                ? "Catalog"
                : `${total.toLocaleString("en-KE")} not linked yet`}
          </span>
          <button
            type="button"
            className="h-7 shrink-0 rounded-[2px] bg-[var(--pos-primary,#1D4B3B)] px-2 text-[12px] font-semibold text-white hover:bg-[color-mix(in_srgb,var(--pos-primary,#1D4B3B)_88%,black)] disabled:opacity-50"
            disabled={busy || chosen.length === 0}
            onClick={() => void linkIds(chosen)}
          >
            {linking ? "Linking…" : chosen.length <= 1 ? "Link" : `Link ${chosen.length}`}
          </button>
        </div>
        {error ? (
          <p className="px-2 py-1.5 text-[12px] text-[#9a2e16]" role="alert">
            {error}
          </p>
        ) : null}
        {!loading && visible.length === 0 ? (
          <p className="px-2 py-3 text-[12px] text-muted-foreground">
            {debounced
              ? "No other products match that search."
              : "Every catalog product is already linked to this supplier."}
          </p>
        ) : (
          <ul>
            {visible.map((row) => {
              const title = itemCatalogDisplayTitle(row);
              const checked = selected.has(row.id);
              return (
                <li
                  key={row.id}
                  className={cn("flex items-center gap-2 border-b px-2 py-1.5", HAIRLINE)}
                >
                  <input
                    type="checkbox"
                    className="size-3.5 shrink-0 accent-[var(--pos-primary,#1D4B3B)]"
                    checked={checked}
                    disabled={busy}
                    aria-label={`Select ${title}`}
                    onChange={() => {
                      setSelected((current) => {
                        const next = new Set(current);
                        if (next.has(row.id)) next.delete(row.id);
                        else next.add(row.id);
                        return next;
                      });
                    }}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12px] font-medium text-foreground">
                      {title}
                    </span>
                    {row.sku?.trim() ? (
                      <span className="block truncate text-[11px] text-muted-foreground">
                        {row.sku.trim()}
                      </span>
                    ) : null}
                  </span>
                  <button
                    type="button"
                    className="shrink-0 text-[12px] font-semibold text-[var(--pos-primary,#1D4B3B)] underline-offset-2 hover:underline disabled:opacity-50"
                    disabled={busy}
                    onClick={() => void linkIds([row.id])}
                  >
                    Link
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {!last && visible.length > 0 ? (
          <button
            type="button"
            className="w-full px-2 py-2 text-[12px] font-semibold text-[var(--pos-primary,#1D4B3B)] hover:bg-[color-mix(in_srgb,var(--pos-primary,#1D4B3B)_6%,white)] disabled:opacity-50"
            disabled={busy || loadingMore}
            onClick={() => void loadMore()}
          >
            {loadingMore ? "Loading…" : "Show more"}
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function SupplierLinkedProducts({
  supplierId,
  supplierType,
  links,
  linksBusy,
  categories,
  canWriteItems,
  canLinkProducts,
  onChangeCategory,
  onMoveAll,
  onLinkCatalogItems,
  onLinkProducts,
}: {
  supplierId?: string;
  supplierType: string | null | undefined;
  links: SupplierItemLinkRecord[];
  linksBusy: boolean;
  categories: CategoryRecord[];
  canWriteItems: boolean;
  canLinkProducts: boolean;
  onChangeCategory: (itemId: string, categoryId: string) => Promise<void>;
  onMoveAll: (categoryId: string) => Promise<void>;
  onLinkCatalogItems?: (itemIds: string[]) => Promise<void>;
  onLinkProducts?: () => void;
}) {
  const supplierCategory = supplierCategoryLabel(supplierType);
  const matched = categoryMatchingSupplier(supplierType, categories);
  const [bulkId, setBulkId] = useState(matched?.id ?? "");
  const [rowBusy, setRowBusy] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const linkedItemIds = useMemo(
    () => new Set(links.map((link) => link.itemId)),
    [links],
  );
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
        {canLinkProducts && supplierId && onLinkCatalogItems ? (
          <CatalogToLink
            supplierId={supplierId}
            linkedItemIds={linkedItemIds}
            disabled={linksBusy}
            onLink={onLinkCatalogItems}
          />
        ) : null}
        {canLinkProducts && onLinkProducts ? (
          <button
            type="button"
            className="mt-2 text-[12px] font-semibold text-[var(--pos-primary,#1D4B3B)] underline-offset-2 hover:underline"
            onClick={onLinkProducts}
          >
            Edit links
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
