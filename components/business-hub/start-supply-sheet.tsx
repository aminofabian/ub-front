"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Loader2,
  Package,
  PackagePlus,
  Plus,
  Search,
  Truck,
} from "lucide-react";

import { FormDrawer } from "@/components/form-drawer";
import { QuickAddSupplierDialog } from "@/components/procurement/quick-add-supplier-dialog";
import { Button } from "@/components/ui/button";
import {
  fetchItemSupplierLinks,
  fetchItems,
  fetchSupplierById,
  fetchSuppliersPage,
  type ItemSummaryRecord,
  type SupplierRecord,
} from "@/lib/api";
import { getSessionTenantId } from "@/lib/auth";
import { APP_ROUTES } from "@/lib/config";
import { displaySupplierName } from "@/lib/supplier-display";
import { cn } from "@/lib/utils";

const SEARCH_DEBOUNCE_MS = 220;
const RECENT_KEY_PREFIX = "kiosk.hub.start-supply.recent";

/** Per business: a tablet shared by two shops must not offer the other's suppliers. */
function recentKey(): string | null {
  const tenant = getSessionTenantId()?.trim();
  return tenant ? `${RECENT_KEY_PREFIX}:${tenant}` : null;
}
const RECENT_LIMIT = 6;
const ALL_SUPPLIERS_LIMIT = 200;

export type RecentSupplier = {
  id: string;
  name: string;
};

type ProductHit = {
  item: ItemSummaryRecord;
  suppliers: { id: string; name: string; primary: boolean }[];
};

type SeedSupplier = {
  id: string;
  name: string;
};

export function readRecent(): RecentSupplier[] {
  if (typeof window === "undefined") return [];
  try {
    const key = recentKey();
    if (!key) return [];
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (row): row is RecentSupplier =>
          !!row &&
          typeof row === "object" &&
          typeof (row as RecentSupplier).id === "string" &&
          typeof (row as RecentSupplier).name === "string",
      )
      .slice(0, RECENT_LIMIT);
  } catch {
    return [];
  }
}

function writeRecent(supplier: SupplierRecord) {
  if (typeof window === "undefined") return;
  const next: RecentSupplier = {
    id: supplier.id,
    name: displaySupplierName({ name: supplier.name }) || supplier.name,
  };
  const key = recentKey();
  if (!key) return;
  const prev = readRecent().filter((row) => row.id !== next.id);
  try {
    window.localStorage.setItem(
      key,
      JSON.stringify([next, ...prev].slice(0, RECENT_LIMIT)),
    );
  } catch {
    /* ignore quota */
  }
}

export function mergeSeedIntoRecent(
  recent: RecentSupplier[],
  seeds: SeedSupplier[],
): RecentSupplier[] {
  const out: RecentSupplier[] = [];
  const seen = new Set<string>();
  for (const row of [...recent, ...seeds]) {
    const id = row.id?.trim();
    const name = row.name?.trim();
    if (!id || !name || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, name });
    if (out.length >= RECENT_LIMIT) break;
  }
  return out;
}

/**
 * Full supplier record for the delivery drawer. If the lookup fails the drawer
 * still works from id + name, so fall back to a minimal record.
 */
export async function resolveSupplierForSupply(
  id: string,
  fallbackName: string,
): Promise<SupplierRecord> {
  try {
    return await fetchSupplierById(id);
  } catch {
    return {
      id,
      name: fallbackName,
      code: null,
      supplierType: "VENDOR",
      vatPin: null,
      taxExempt: false,
      creditTermsDays: null,
      creditLimit: null,
      rating: null,
      status: "ACTIVE",
      notes: null,
      paymentMethodPreferred: null,
      paymentDetails: null,
      payoutType: null,
      payoutPhone: null,
      version: 0,
      createdAt: "",
      updatedAt: "",
    };
  }
}

/** Drop a supplier from the recent list (deleted, inactive, or not found). */
export function forgetSupplySupplier(id: string) {
  if (typeof window === "undefined") return;
  const key = recentKey();
  if (!key) return;
  try {
    window.localStorage.setItem(
      key,
      JSON.stringify(readRecent().filter((row) => row.id !== id)),
    );
  } catch {
    /* ignore quota */
  }
}

/**
 * Strict lookup for one-tap shortcuts: only a supplier that exists and is
 * active in this business. Null means "drop the shortcut", never a guess.
 */
export async function findActiveSupplier(id: string): Promise<SupplierRecord | null> {
  try {
    const supplier = await fetchSupplierById(id);
    return supplier.status?.trim().toLowerCase() === "active" ? supplier : null;
  } catch {
    return null;
  }
}

/** Remember a supplier as recently used, e.g. after picking from a shortcut. */
export function rememberSupplySupplier(supplier: SupplierRecord) {
  writeRecent(supplier);
}

/** Two-step header shared by the supplier step and the delivery step. */
export function SupplyStepper({ step }: { step: 1 | 2 }) {
  const steps = ["Choose the supplier", "Count what arrived"];
  return (
    <ol className="grid grid-cols-2 gap-1.5" aria-label={`Step ${step} of 2`}>
      {steps.map((label, index) => {
        const n = index + 1;
        const done = n < step;
        const current = n === step;
        return (
          <li key={label} className="min-w-0">
            <span
              className={cn(
                "block h-[3px]",
                done || current
                  ? "bg-[var(--hub-accent,#0F4A38)]"
                  : "bg-[var(--hub-rule,#E7E3D8)]",
              )}
            />
            <span
              className={cn(
                "mt-1.5 flex items-center gap-1.5 truncate text-[11px]",
                current
                  ? "font-semibold text-[var(--hub-ink,#14211C)]"
                  : "text-[var(--hub-muted,#5E6B65)]",
              )}
            >
              <span className="tabular-nums">{n}</span>
              <span className="truncate">{label}</span>
              {current ? <span className="sr-only">(current step)</span> : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * First step of recording a delivery from the business hub: find who brought
 * the goods (by supplier name or by a product they supply), then hand off to
 * New supply with that vendor already chosen.
 */
export function StartSupplySheet({
  open,
  onOpenChange,
  onPick,
  seedSuppliers = [],
  canAddSupplier = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPick: (supplier: SupplierRecord) => void;
  /** Today's delivery vendors — shown with recent when the search is empty. */
  seedSuppliers?: SeedSupplier[];
  /** Show "Add a new supplier" (needs supplier write access). */
  canAddSupplier?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [loading, setLoading] = useState(false);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [suppliers, setSuppliers] = useState<SupplierRecord[]>([]);
  const [productHits, setProductHits] = useState<ProductHit[]>([]);
  const [recent, setRecent] = useState<RecentSupplier[]>([]);
  /** Every active supplier, A–Z, so a new user can pick without knowing names. */
  const [allSuppliers, setAllSuppliers] = useState<SupplierRecord[]>([]);
  const [allTotal, setAllTotal] = useState(0);
  const [allLoading, setAllLoading] = useState(false);
  /** Name to prefill in the quick-add dialog; null = closed. */
  const [newSupplierName, setNewSupplierName] = useState<string | null>(null);
  const quickAddOpenRef = useRef(false);

  const seedRef = useRef(seedSuppliers);
  seedRef.current = seedSuppliers;

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setDebounced("");
    setSuppliers([]);
    setProductHits([]);
    setError(null);
    setResolvingId(null);
    setNewSupplierName(null);
    quickAddOpenRef.current = false;
    setRecent(mergeSeedIntoRecent(readRecent(), seedRef.current));
    const t = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 40);
    return () => window.clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setAllLoading(true);
    fetchSuppliersPage({ status: "active", page: 0, size: ALL_SUPPLIERS_LIMIT })
      .then((page) => {
        if (cancelled) return;
        const rows = [...(page.content ?? [])].sort((a, b) =>
          a.name.localeCompare(b.name, "en", { sensitivity: "base" }),
        );
        setAllSuppliers(rows);
        setAllTotal(page.totalElements ?? rows.length);
      })
      .catch(() => {
        if (cancelled) return;
        setAllSuppliers([]);
        setAllTotal(0);
      })
      .finally(() => {
        if (!cancelled) setAllLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(query.trim()), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(t);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    if (!debounced) {
      setSuppliers([]);
      setProductHits([]);
      setLoading(false);
      setError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    void (async () => {
      try {
        const [supplierPage, items] = await Promise.all([
          fetchSuppliersPage({
            search: debounced,
            status: "active",
            page: 0,
            size: 12,
          }),
          fetchItems(debounced, { page: 0, size: 8 }),
        ]);
        if (cancelled) return;

        const supplierRows = supplierPage.content ?? [];
        setSuppliers(supplierRows);

        const topItems = items.slice(0, 5);
        const linkBatches = await Promise.all(
          topItems.map(async (item) => {
            try {
              const links = await fetchItemSupplierLinks(item.id);
              return {
                item,
                suppliers: links
                  .filter((link) => link.active !== false)
                  .map((link) => ({
                    id: link.supplierId,
                    name: link.supplierName,
                    primary: link.primary === true,
                  })),
              } satisfies ProductHit;
            } catch {
              return { item, suppliers: [] } satisfies ProductHit;
            }
          }),
        );
        if (cancelled) return;
        setProductHits(linkBatches.filter((hit) => hit.suppliers.length > 0));
      } catch (e) {
        if (cancelled) return;
        setSuppliers([]);
        setProductHits([]);
        setError(e instanceof Error ? e.message : "Could not search suppliers");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [debounced, open]);

  const supplierIdsFromProducts = useMemo(() => {
    const ids = new Set<string>();
    for (const hit of productHits) {
      for (const s of hit.suppliers) ids.add(s.id);
    }
    return ids;
  }, [productHits]);

  const namedSuppliers = useMemo(
    () => suppliers.filter((s) => !supplierIdsFromProducts.has(s.id)),
    [suppliers, supplierIdsFromProducts],
  );

  const finishPick = (supplier: SupplierRecord) => {
    writeRecent(supplier);
    quickAddOpenRef.current = false;
    onPick(supplier);
    onOpenChange(false);
  };

  const openQuickAdd = (name: string) => {
    // Set before the dialog mounts and takes focus (see onOpenChange above).
    quickAddOpenRef.current = true;
    setNewSupplierName(name);
  };

  const resolveAndPick = async (id: string, fallbackName: string) => {
    const known =
      suppliers.find((s) => s.id === id) ?? allSuppliers.find((s) => s.id === id);
    if (known) {
      finishPick(known);
      return;
    }
    setResolvingId(id);
    setError(null);
    try {
      finishPick(await resolveSupplierForSupply(id, fallbackName));
    } finally {
      setResolvingId(null);
    }
  };

  const searching = debounced.length > 0;
  const emptySearch =
    searching && !loading && namedSuppliers.length === 0 && productHits.length === 0;
  const busy = loading || resolvingId != null;

  return (
    <>
    <FormDrawer
      open={open}
      onOpenChange={(next) => {
        // The quick-add dialog sits on top; focus moving into it must not
        // close this step underneath.
        if (!next && quickAddOpenRef.current) return;
        onOpenChange(next);
      }}
      title="Add supplies"
      description="Who delivered the goods? Search by supplier, or by a product they bring."
      icon={<PackagePlus className="size-4 text-[var(--hub-accent,#0F4A38)]" aria-hidden />}
      appearance="sharp"
      headerDensity="compact"
      width="default"
    >
      <div className="flex flex-col gap-4 px-1 pb-2">
        <SupplyStepper step={1} />
        <label className="relative block">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[var(--hub-muted,#5E6B65)]"
            aria-hidden
          />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Lucy Eggs, Royco, tray…"
            autoComplete="off"
            spellCheck={false}
            disabled={resolvingId != null}
            className={cn(
              "h-12 w-full border border-[var(--hub-rule,#E7E3D8)] bg-[var(--hub-paper,#fff)]",
              "pl-10 pr-3 text-[15px] text-[var(--hub-ink,#14211C)] outline-none",
              "placeholder:text-[var(--hub-muted,#5E6B65)]",
              "focus:border-[var(--hub-accent,#0F4A38)]/45 focus:ring-2 focus:ring-[var(--hub-accent,#0F4A38)]/20",
            )}
            aria-label="Search supplier or product"
          />
        </label>

        {error ? (
          <p role="alert" className="text-[13px] text-red-700">
            {error}
          </p>
        ) : null}

        {busy ? (
          <p className="inline-flex items-center gap-2 text-[13px] text-[var(--hub-muted,#5E6B65)]">
            <Loader2 className="size-3.5 animate-spin" aria-hidden />
            {resolvingId ? "Opening…" : "Looking up…"}
          </p>
        ) : null}

        {!searching && recent.length > 0 ? (
          <section className="space-y-1.5">
            <h3 className="text-[12px] font-semibold text-[var(--hub-ink,#14211C)]">
              Recent
            </h3>
            <ul className="divide-y divide-[var(--hub-rule,#E7E3D8)] border border-[var(--hub-rule,#E7E3D8)] bg-[var(--hub-paper,#fff)]">
              {recent.map((row) => (
                <li key={row.id}>
                  <button
                    type="button"
                    disabled={resolvingId != null}
                    className="flex w-full items-center gap-3 px-3 py-3 text-left transition-colors hover:bg-[color-mix(in_srgb,var(--hub-accent,#0F4A38)_6%,white)] disabled:opacity-60"
                    onClick={() => void resolveAndPick(row.id, row.name)}
                  >
                    <span className="grid size-9 shrink-0 place-items-center border border-[var(--hub-rule,#E7E3D8)] bg-[color-mix(in_srgb,var(--hub-accent,#0F4A38)_8%,white)] text-[var(--hub-accent,#0F4A38)]">
                      <Truck className="size-4" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-semibold text-[var(--hub-ink,#14211C)]">
                        {row.name}
                      </span>
                      <span className="mt-0.5 block text-[11px] text-[var(--hub-muted,#5E6B65)]">
                        Tap to record what they brought
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {!searching && canAddSupplier ? (
          <button
            type="button"
            onClick={() => openQuickAdd("")}
            className="flex w-full items-center gap-3 border border-dashed border-[color-mix(in_srgb,var(--hub-accent,#0F4A38)_40%,transparent)] px-3 py-3 text-left transition-colors hover:bg-[color-mix(in_srgb,var(--hub-accent,#0F4A38)_5%,white)]"
          >
            <span className="grid size-9 shrink-0 place-items-center bg-[var(--hub-accent,#0F4A38)] text-white">
              <Plus className="size-4" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[14px] font-semibold text-[var(--hub-ink,#14211C)]">
                Add a new supplier
              </span>
              <span className="mt-0.5 block text-[11px] text-[var(--hub-muted,#5E6B65)]">
                First delivery from someone new? A name is enough.
              </span>
            </span>
          </button>
        ) : null}

        {!searching ? (
          <section className="space-y-1.5">
            <h3 className="flex items-baseline justify-between text-[12px] font-semibold text-[var(--hub-ink,#14211C)]">
              All suppliers
              {allSuppliers.length > 0 ? (
                <span className="text-[11px] font-normal tabular-nums text-[var(--hub-muted,#5E6B65)]">
                  {allTotal > allSuppliers.length
                    ? `${allSuppliers.length} of ${allTotal} · search for more`
                    : allSuppliers.length}
                </span>
              ) : null}
            </h3>
            {allLoading && allSuppliers.length === 0 ? (
              <p className="inline-flex items-center gap-2 text-[13px] text-[var(--hub-muted,#5E6B65)]">
                <Loader2 className="size-3.5 animate-spin" aria-hidden />
                Loading suppliers…
              </p>
            ) : allSuppliers.length === 0 ? (
              <div className="border border-dashed border-[var(--hub-rule,#E7E3D8)] px-4 py-6 text-center">
                <Package
                  className="mx-auto size-6 text-[var(--hub-accent,#0F4A38)]/70"
                  aria-hidden
                />
                <p className="mt-2 font-[family-name:var(--font-cormorant)] text-[1.35rem] leading-none text-[var(--hub-ink,#14211C)]">
                  No suppliers yet
                </p>
                <p className="mt-1.5 text-[13px] leading-snug text-[var(--hub-muted,#5E6B65)]">
                  {canAddSupplier
                    ? "Add the person or company who delivered, then count what they brought."
                    : "Ask the owner to add suppliers first."}
                </p>
              </div>
            ) : (
              <ul className="max-h-[min(50dvh,26rem)] divide-y divide-[var(--hub-rule,#E7E3D8)] overflow-y-auto border border-[var(--hub-rule,#E7E3D8)] bg-[var(--hub-paper,#fff)] [scrollbar-width:thin]">
                {allSuppliers.map((supplier) => {
                  const label =
                    displaySupplierName({ name: supplier.name }) || supplier.name;
                  return (
                    <li key={supplier.id}>
                      <button
                        type="button"
                        disabled={resolvingId != null}
                        className="flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-[color-mix(in_srgb,var(--hub-accent,#0F4A38)_6%,white)] disabled:opacity-60"
                        onClick={() => finishPick(supplier)}
                      >
                        <span
                          aria-hidden
                          className="grid size-8 shrink-0 place-items-center border border-[var(--hub-rule,#E7E3D8)] text-[12px] font-semibold uppercase text-[var(--hub-accent,#0F4A38)]"
                        >
                          {label.trim().charAt(0) || "?"}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-[14px] font-medium text-[var(--hub-ink,#14211C)]">
                          {label}
                        </span>
                        <ArrowRight
                          className="size-3.5 shrink-0 text-[var(--hub-muted,#5E6B65)]"
                          aria-hidden
                        />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        ) : null}

        {namedSuppliers.length > 0 ? (
          <section className="space-y-1.5">
            <h3 className="text-[12px] font-semibold text-[var(--hub-ink,#14211C)]">
              Suppliers
            </h3>
            <ul className="divide-y divide-[var(--hub-rule,#E7E3D8)] border border-[var(--hub-rule,#E7E3D8)] bg-[var(--hub-paper,#fff)]">
              {namedSuppliers.map((supplier) => {
                const label =
                  displaySupplierName({ name: supplier.name }) || supplier.name;
                return (
                  <li key={supplier.id}>
                    <button
                      type="button"
                      disabled={resolvingId != null}
                      className="flex w-full items-center gap-3 px-3 py-3 text-left transition-colors hover:bg-[color-mix(in_srgb,var(--hub-accent,#0F4A38)_6%,white)] disabled:opacity-60"
                      onClick={() => finishPick(supplier)}
                    >
                      <span className="grid size-9 shrink-0 place-items-center border border-[var(--hub-rule,#E7E3D8)] text-[var(--hub-accent,#0F4A38)]">
                        <Truck className="size-4" aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14px] font-semibold text-[var(--hub-ink,#14211C)]">
                          {label}
                        </span>
                        <span className="mt-0.5 block truncate text-[11px] text-[var(--hub-muted,#5E6B65)]">
                          {supplier.notes?.trim() || "Record this delivery"}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}

        {productHits.length > 0 ? (
          <section className="space-y-1.5">
            <h3 className="text-[12px] font-semibold text-[var(--hub-ink,#14211C)]">
              Found on a product
            </h3>
            <ul className="space-y-2">
              {productHits.map((hit) => (
                <li
                  key={hit.item.id}
                  className="border border-[var(--hub-rule,#E7E3D8)] bg-[var(--hub-paper,#fff)]"
                >
                  <div className="flex items-start gap-2 border-b border-[var(--hub-rule,#E7E3D8)] px-3 py-2">
                    <Package
                      className="mt-0.5 size-3.5 shrink-0 text-[var(--hub-accent,#0F4A38)]"
                      aria-hidden
                    />
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-semibold text-[var(--hub-ink,#14211C)]">
                        {hit.item.name}
                      </p>
                      <p className="text-[11px] text-[var(--hub-muted,#5E6B65)]">
                        Who supplies this
                      </p>
                    </div>
                  </div>
                  <ul className="divide-y divide-[var(--hub-rule,#E7E3D8)]">
                    {hit.suppliers.map((supplier) => (
                      <li key={`${hit.item.id}:${supplier.id}`}>
                        <button
                          type="button"
                          disabled={resolvingId != null}
                          className="flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-[color-mix(in_srgb,var(--hub-accent,#0F4A38)_6%,white)] disabled:opacity-60"
                          onClick={() =>
                            void resolveAndPick(supplier.id, supplier.name)
                          }
                        >
                          <Truck
                            className="size-3.5 shrink-0 text-[var(--hub-accent,#0F4A38)]"
                            aria-hidden
                          />
                          <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-[var(--hub-ink,#14211C)]">
                            {supplier.name}
                          </span>
                          {supplier.primary ? (
                            <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wide text-[var(--hub-accent,#0F4A38)]">
                              Usual
                            </span>
                          ) : null}
                        </button>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {emptySearch ? (
          <div className="border border-[var(--hub-rule,#E7E3D8)] px-4 py-5 text-center">
            <p className="text-[14px] font-semibold text-[var(--hub-ink,#14211C)]">
              Nothing matched “{debounced}”
            </p>
            <p className="mt-1 text-[12px] text-[var(--hub-muted,#5E6B65)]">
              {canAddSupplier
                ? "New supplier? Add them now and carry on with this delivery."
                : "Try the supplier’s name, or a product they bring."}
            </p>
            {canAddSupplier ? (
              <Button
                type="button"
                className="mt-3 h-10 gap-1.5 rounded-[2px] bg-[var(--hub-accent,#0F4A38)] px-4 text-white hover:bg-[color-mix(in_srgb,var(--hub-accent,#0F4A38)_88%,black)]"
                onClick={() => openQuickAdd(debounced)}
              >
                <Plus className="size-4" aria-hidden />
                Add “{debounced}” as a supplier
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                className="mt-3 h-9 rounded-[2px]"
                asChild
              >
                <Link href={APP_ROUTES.suppliers} onClick={() => onOpenChange(false)}>
                  Open suppliers
                </Link>
              </Button>
            )}
          </div>
        ) : null}
      </div>
    </FormDrawer>
    <QuickAddSupplierDialog
      open={newSupplierName !== null}
      initialName={newSupplierName ?? ""}
      layer="over-drawer"
      onOpenChange={(next) => {
        if (next) return;
        setNewSupplierName(null);
        window.setTimeout(() => {
          quickAddOpenRef.current = false;
        }, 0);
      }}
      onCreated={(created) => finishPick(created)}
    />
    </>
  );
}

/**
 * Business-hub entry for adding supplies. Spells out the two steps, and offers
 * the suppliers this shop used last as one-tap shortcuts that skip step 1.
 */
export function AddSuppliesCard({
  onStart,
  onPickRecent,
  seedSuppliers = [],
  compact = false,
  className,
}: {
  /**
   * One row for a shop that already runs: the title, the recent suppliers and the button. The
   * three-step explainer is for a shop adding its first delivery.
   */
  compact?: boolean;
  /** Opens step 1 (choose the supplier). */
  onStart: () => void;
  /**
   * Jumps straight to step 2 for a supplier used recently. Resolves false when
   * the supplier is gone, so the shortcut is dropped.
   */
  onPickRecent: (supplier: RecentSupplier) => Promise<boolean>;
  /** Today's delivery vendors, merged after this device's recent picks. */
  seedSuppliers?: SeedSupplier[];
  className?: string;
}) {
  const [stored, setStored] = useState<RecentSupplier[]>([]);
  const [hidden, setHidden] = useState<string[]>([]);
  /** One shortcut at a time: a second tap while loading must not race the first. */
  const [pendingId, setPendingId] = useState<string | null>(null);
  useEffect(() => {
    // localStorage is client-only; read after mount so SSR markup matches.
    setStored(readRecent());
  }, []);
  const recent = useMemo(
    () =>
      mergeSeedIntoRecent(stored, seedSuppliers)
        .filter((row) => !hidden.includes(row.id))
        .slice(0, 3),
    [stored, seedSuppliers, hidden],
  );

  const pickRecent = async (supplier: RecentSupplier) => {
    if (pendingId) return;
    setPendingId(supplier.id);
    try {
      const ok = await onPickRecent(supplier);
      if (!ok) setHidden((prev) => [...prev, supplier.id]);
    } finally {
      setPendingId(null);
    }
  };

  if (compact) {
    return (
      <section
        aria-labelledby="add-supplies-title"
        className={cn(
          "flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[2px] border border-[var(--hub-rule,#E7E3D8)] bg-[var(--hub-paper,#fff)] px-3 py-2.5",
          className,
        )}
      >
        <span className="grid size-9 shrink-0 place-items-center bg-[color-mix(in_srgb,var(--hub-accent,#0F4A38)_10%,white)] text-[var(--hub-accent,#0F4A38)]">
          <PackagePlus className="size-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1 basis-[10rem]">
          <h2
            id="add-supplies-title"
            className="text-[13px] font-semibold tracking-[-0.01em] text-[var(--hub-ink,#14211C)]"
          >
            Goods arrived?
          </h2>
          <p className="truncate text-[11px] text-[var(--hub-muted,#5E6B65)]">
            Count the delivery and your stock goes up.
          </p>
        </div>
        {recent.length > 0 ? (
          <div className="flex min-w-0 flex-wrap items-center gap-1.5 max-sm:order-last max-sm:w-full">
            {recent.map((supplier) => (
              <button
                key={supplier.id}
                type="button"
                onClick={() => void pickRecent(supplier)}
                disabled={pendingId != null}
                aria-busy={pendingId === supplier.id}
                title={`Add supplies from ${supplier.name}`}
                className="inline-flex h-9 max-w-[11rem] items-center gap-1.5 border border-[var(--hub-rule,#E7E3D8)] px-2.5 text-[12px] font-medium text-[var(--hub-ink,#14211C)] transition-colors hover:border-[color-mix(in_srgb,var(--hub-accent,#0F4A38)_40%,transparent)] hover:bg-[color-mix(in_srgb,var(--hub-accent,#0F4A38)_5%,white)] disabled:opacity-60"
              >
                {pendingId === supplier.id ? (
                  <Loader2
                    className="size-3.5 shrink-0 animate-spin text-[var(--hub-accent,#0F4A38)]"
                    aria-hidden
                  />
                ) : (
                  <Truck
                    className="size-3.5 shrink-0 text-[var(--hub-accent,#0F4A38)]"
                    aria-hidden
                  />
                )}
                <span className="truncate">{supplier.name}</span>
              </button>
            ))}
          </div>
        ) : null}
        <button
          type="button"
          onClick={onStart}
          disabled={pendingId != null}
          className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 bg-[var(--hub-accent,#0F4A38)] px-3.5 text-[13px] font-semibold text-white transition-colors hover:bg-[color-mix(in_srgb,var(--hub-accent,#0F4A38)_88%,black)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--hub-accent,#0F4A38)]/35 focus-visible:ring-offset-2 disabled:opacity-60"
        >
          Add supplies
          <ArrowRight className="size-3.5" aria-hidden />
        </button>
      </section>
    );
  }

  return (
    <section
      aria-labelledby="add-supplies-title"
      className={cn(
        "border border-[color-mix(in_srgb,var(--hub-accent,#0F4A38)_22%,transparent)] bg-[var(--hub-paper,#fff)]",
        className,
      )}
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-4">
        <span className="grid size-11 shrink-0 place-items-center bg-[var(--hub-accent,#0F4A38)] text-white">
          <PackagePlus className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1 basis-[14rem]">
          <h2
            id="add-supplies-title"
            className="font-[family-name:var(--font-cormorant)] text-[1.45rem] leading-none tracking-tight text-[var(--hub-ink,#14211C)]"
          >
            Add supplies
          </h2>
          <p className="mt-1.5 text-[13px] leading-snug text-[var(--hub-muted,#5E6B65)]">
            Goods just arrived? Choose who delivered them, count what came in,
            and your stock goes up.
          </p>
        </div>
        <button
          type="button"
          onClick={onStart}
          disabled={pendingId != null}
          className="inline-flex h-11 w-full shrink-0 items-center justify-center gap-2 bg-[var(--hub-accent,#0F4A38)] px-5 text-[14px] font-semibold text-white transition-colors hover:bg-[color-mix(in_srgb,var(--hub-accent,#0F4A38)_88%,black)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--hub-accent,#0F4A38)]/35 focus-visible:ring-offset-2 disabled:opacity-60 sm:w-auto"
        >
          Add supplies
          <ArrowRight className="size-4" aria-hidden />
        </button>
      </div>

      <ol
        className="grid grid-cols-3 border-t border-[var(--hub-rule,#E7E3D8)] text-[11px] text-[var(--hub-muted,#5E6B65)]"
        aria-label="How adding supplies works"
      >
        {[
          { n: 1, label: "Choose the supplier" },
          { n: 2, label: "Count what arrived" },
          { n: 3, label: "Stock goes up" },
        ].map((step) => (
          <li
            key={step.n}
            className="flex min-w-0 items-center gap-2 border-r border-[var(--hub-rule,#E7E3D8)] px-3 py-2.5 last:border-r-0 sm:px-4"
          >
            <span
              aria-hidden
              className="grid size-5 shrink-0 place-items-center border border-[color-mix(in_srgb,var(--hub-accent,#0F4A38)_35%,transparent)] text-[10px] font-semibold tabular-nums text-[var(--hub-accent,#0F4A38)]"
            >
              {step.n}
            </span>
            <span className="min-w-0 truncate">{step.label}</span>
          </li>
        ))}
      </ol>

      {recent.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 border-t border-[var(--hub-rule,#E7E3D8)] px-4 py-3">
          <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--hub-muted,#5E6B65)]">
            Again from
          </span>
          {recent.map((supplier) => (
            <button
              key={supplier.id}
              type="button"
              onClick={() => void pickRecent(supplier)}
              disabled={pendingId != null}
              aria-busy={pendingId === supplier.id}
              title={`Add supplies from ${supplier.name}`}
              className="inline-flex h-9 max-w-[14rem] disabled:opacity-60 items-center gap-1.5 border border-[var(--hub-rule,#E7E3D8)] bg-[var(--hub-paper,#fff)] px-3 text-[13px] font-medium text-[var(--hub-ink,#14211C)] transition-colors hover:border-[color-mix(in_srgb,var(--hub-accent,#0F4A38)_40%,transparent)] hover:bg-[color-mix(in_srgb,var(--hub-accent,#0F4A38)_5%,white)]"
            >
              {pendingId === supplier.id ? (
                <Loader2
                  className="size-3.5 shrink-0 animate-spin text-[var(--hub-accent,#0F4A38)]"
                  aria-hidden
                />
              ) : (
                <Truck
                  className="size-3.5 shrink-0 text-[var(--hub-accent,#0F4A38)]"
                  aria-hidden
                />
              )}
              <span className="truncate">{supplier.name}</span>
            </button>
          ))}
        </div>
      ) : null}
    </section>
  );
}
