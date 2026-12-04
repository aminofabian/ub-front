"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  FileSpreadsheet,
  ImageOff,
  Loader2,
  Package,
  RefreshCw,
  Search,
  Upload,
} from "lucide-react";

import { useDashboard } from "@/components/dashboard-provider";
import { DashboardAccessDenied } from "@/components/dashboard-page-ui";
import { hasPermission, Permission } from "@/lib/permissions";
import { APP_ROUTES } from "@/lib/config";
import { useSessionItemType, useSessionAisle } from "@/hooks/use-session-scope";
import {
  DashboardLoading,
  DashboardFeedback,
  DASHBOARD_MAX_WIDE,
  dashboardSelectClass,
} from "@/components/dashboard-page-ui";
import { FilterSheet, FilterSheetTrigger } from "@/components/ui/filter-sheet";
import { ActiveScopeSubtitle } from "@/components/active-scope-subtitle";
import { cn } from "@/lib/utils";
import {
  fetchBranches,
  fetchCategories,
  fetchItemTypes,
  fetchItemsPage,
  patchItem,
  getCloudinarySignature,
  uploadToCloudinary,
  postBulkItemImageImport,
  postBulkItemImageUpload,
  type BranchRecord,
  type BulkItemImageImportResponse,
  type CategoryRecord,
  type ItemsPageResult,
  type ItemSummaryRecord,
  type ItemTypeRecord,
} from "@/lib/api";
import { productDossierPath } from "@/lib/product-dossier-url";

const INLINE_FILTER_SELECT =
  "h-7.5 rounded-none border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-muted/30 px-2.5 pr-7 text-[11px] font-medium text-foreground/80 outline-none transition-colors hover:border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/30";

/* ------------------------------------------------------------------ */
/* Helpers */
/* ------------------------------------------------------------------ */
function toNum(n: number | string | null | undefined): number {
  if (n == null) return 0;
  return typeof n === "number" ? n : Number(n);
}

function fmtQty(n: number | string | null | undefined): string {
  const v = toNum(n);
  if (Number.isInteger(v)) return v.toLocaleString();
  return v.toLocaleString(undefined, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

function fmtMoney(n: number | string | null | undefined): string {
  const v = toNum(n);
  if (v === 0) return "—";
  return v.toLocaleString(undefined, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });
}

const PAGE_SIZE = 60;
const MAX_ITEMS = 500; // don't hammer the API — cap at 500

/* ------------------------------------------------------------------ */
/* Upload button (per card) */
/* ------------------------------------------------------------------ */
function QuickUpload({
  itemId,
  onDone,
}: {
  itemId: string;
  onDone: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLInputElement>(null);

  const handle = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const f = e.target.files?.[0];
      if (!f) return;
      setBusy(true);
      try {
        const sig = await getCloudinarySignature("items");
        const r = await uploadToCloudinary(f, sig);
        await patchItem(itemId, { imageKey: r.public_id });
        onDone();
      } catch {
        // silently ignore — the card just stays
      } finally {
        setBusy(false);
        if (ref.current) ref.current.value = "";
      }
    },
    [itemId, onDone],
  );

  return (
    <>
      <button
        type="button"
        disabled={busy}
        onClick={() => ref.current?.click()}
        className={cn(
          "inline-flex h-7 items-center gap-1 rounded-none px-2.5 text-[10px] font-semibold transition-all",
          "border border-primary/25 bg-primary/5 text-primary hover:bg-primary/10 active:scale-95",
          busy && "opacity-50",
        )}
      >
        {busy ? (
          <Loader2 className="size-3 animate-spin" />
        ) : (
          <Upload className="size-3" />
        )}
        {busy ? "Uploading…" : "Upload"}
      </button>
      <input
        ref={ref}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handle}
      />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Bulk import (CSV of sku,image_url, or SKU-named image files) */
/* ------------------------------------------------------------------ */
type BulkMode = "files" | "csv";

function BulkImageImport({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState<BulkMode>("files");
  const [files, setFiles] = useState<File[]>([]);
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<BulkItemImageImportResponse | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const pickRef = useRef<HTMLInputElement>(null);

  const submit = async () => {
    if (busy) return;
    if (mode === "files") {
      if (files.length === 0) return;
      setBusy(true);
      setError(null);
      setResult(null);
      try {
        const res = await postBulkItemImageUpload(files);
        setResult(res);
        onDone();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Upload failed.");
      } finally {
        setBusy(false);
        setFiles([]);
        if (pickRef.current) pickRef.current.value = "";
      }
      return;
    }
    if (!csvFile) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const res = await postBulkItemImageImport(csvFile);
      setResult(res);
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Bulk import failed.");
    } finally {
      setBusy(false);
      setCsvFile(null);
      if (pickRef.current) pickRef.current.value = "";
    }
  };

  const issues = (result?.notFound ?? []).concat(result?.invalid ?? []);
  const readyCount = mode === "files" ? files.length : csvFile ? 1 : 0;

  return (
    <div className="rounded-none border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white p-4 shadow-none">
      <div className="flex flex-wrap items-center gap-2">
        <FileSpreadsheet className="size-4 shrink-0 text-primary" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-[12px] font-semibold text-foreground/90">
            Bulk add images by SKU
          </p>
          <p className="text-xs leading-relaxed text-muted-foreground/60">
            {mode === "files"
              ? "Pick image files named by SKU (e.g. SKU-001.jpg) — each becomes that product's photo."
              : "CSV with columns sku, image_url — a public image URL or Cloudinary key. Existing images are replaced; unknown SKUs are reported, not skipped silently."}
          </p>
        </div>
      </div>

      {/* Mode toggle */}
      <div className="mt-2.5 flex items-center gap-1 rounded-none bg-muted/30 p-0.5">
        {(
          [
            { key: "files", label: "Files (named by SKU)" },
            { key: "csv", label: "URL list (CSV)" },
          ] as { key: BulkMode; label: string }[]
        ).map((opt) => (
          <button
            key={opt.key}
            type="button"
            disabled={busy}
            onClick={() => {
              setMode(opt.key);
              setFiles([]);
              setCsvFile(null);
              setResult(null);
              setError(null);
              if (pickRef.current) pickRef.current.value = "";
            }}
            className={cn(
              "flex-1 rounded-none px-2 py-1 text-[11px] font-semibold transition-colors",
              mode === opt.key
                ? "bg-background text-foreground shadow-none"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {mode === "files" ? (
        <input
          ref={pickRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            setFiles(Array.from(e.target.files ?? []));
            setResult(null);
            setError(null);
          }}
        />
      ) : (
        <input
          ref={pickRef}
          type="file"
          accept=".csv,text/csv"
          className="hidden"
          onChange={(e) => {
            setCsvFile(e.target.files?.[0] ?? null);
            setResult(null);
            setError(null);
          }}
        />
      )}

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => pickRef.current?.click()}
          className={cn(
            "inline-flex h-7 items-center gap-1 rounded-none px-2.5 text-[10px] font-semibold transition-all",
            "border border-primary/25 bg-primary/5 text-primary hover:bg-primary/10 active:scale-95",
            busy && "opacity-50",
          )}
        >
          {mode === "files" ? "Choose image files…" : "Choose CSV…"}
        </button>
        <button
          type="button"
          disabled={busy || readyCount === 0}
          onClick={() => void submit()}
          className={cn(
            "inline-flex h-7 items-center gap-1 rounded-none px-3 text-[10px] font-semibold transition-all",
            "bg-primary text-primary-foreground hover:bg-primary/90 active:scale-95",
            (busy || readyCount === 0) && "opacity-50",
          )}
        >
          {busy ? (
            <Loader2 className="size-3 animate-spin" aria-hidden />
          ) : (
            <Upload className="size-3" aria-hidden />
          )}
          {busy
            ? mode === "files"
              ? "Uploading…"
              : "Importing…"
            : readyCount === 0
              ? "Nothing selected"
              : mode === "files"
                ? `Upload ${readyCount}`
                : "Import"}
        </button>
      </div>

      {mode === "files" && files.length > 0 ? (
        <ul className="mt-2 max-h-28 space-y-0.5 overflow-y-auto rounded-none border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-muted/15 px-2.5 py-1.5">
          {files.slice(0, 12).map((f, i) => (
            <li
              key={`${f.name}-${i}`}
              className="truncate font-mono text-[11px] text-foreground/75"
              title={f.name}
            >
              {f.name}
            </li>
          ))}
          {files.length > 12 ? (
            <li className="text-[11px] text-muted-foreground/60">
              …and {files.length - 12} more
            </li>
          ) : null}
        </ul>
      ) : null}

      {mode === "csv" && csvFile ? (
        <div className="mt-2 truncate rounded-none border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-muted/15 px-2.5 py-1.5 font-mono text-[11px] text-foreground/75">
          {csvFile.name}
        </div>
      ) : null}

      {error ? (
        <p className="mt-2 text-[11px] text-destructive">{error}</p>
      ) : null}

      {result ? (
        <div className="mt-3 rounded-none border border-emerald-500/20 bg-emerald-500/[0.06] px-3 py-2">
          <p className="text-[11px] font-semibold text-emerald-900 dark:text-emerald-100">
            {result.updated} image(s) set · {result.notFound.length} SKU(s) not
            found · {result.invalid.length} file(s)/row(s) invalid
          </p>
          {issues.length > 0 ? (
            <ul className="mt-1 max-h-32 list-inside list-disc space-y-0.5 overflow-y-auto text-[11px] text-muted-foreground">
              {issues.map((iss, i) => (
                <li key={`${iss.line}-${i}`}>
                  <span className="font-mono text-foreground/80">
                    {iss.sku || `item ${iss.line}`}
                  </span>
                  : {iss.message}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Page */
/* ------------------------------------------------------------------ */
/**
 * Adding pictures writes to the catalogue. The page is now linked from Stock → No picture for
 * people with catalog write access; anyone else who opens the address gets the no-access state
 * (the server refuses the uploads either way).
 */
export default function InventoryMissingImagesPage() {
  const { me } = useDashboard();
  if (!hasPermission(me?.permissions, Permission.CatalogItemsWrite)) {
    return (
      <DashboardAccessDenied
        title="Products without a picture"
        description="You need permission to edit products to add pictures."
        backHref={APP_ROUTES.inventoryStock}
        backLabel="Back to stock"
      />
    );
  }
  return <InventoryMissingImagesWorkspace />;
}

function InventoryMissingImagesWorkspace() {
  const { setBranchId: setHeaderBranchId } = useDashboard();
  const { itemTypeId: headerItemTypeId } = useSessionItemType();
  const { aisleId: headerAisleId } = useSessionAisle();

  // Data
  const [branches, setBranches] = useState<BranchRecord[]>([]);
  const [itemTypes, setItemTypes] = useState<ItemTypeRecord[]>([]);
  const [categories, setCategories] = useState<CategoryRecord[]>([]);

  // Filters
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [branchId, setBranchId] = useState("");
  const [itemTypeId, setItemTypeId] = useState(headerItemTypeId ?? "");
  const [categoryId, setCategoryId] = useState("");
  const [filtersSheetOpen, setFiltersSheetOpen] = useState(false);

  const clearFilters = useCallback(() => {
    setBranchId("");
    setItemTypeId("");
    setCategoryId("");
  }, []);

  // Results
  const [items, setItems] = useState<ItemSummaryRecord[]>([]);
  const [totalMissing, setTotalMissing] = useState(0);
  const [totalAll, setTotalAll] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [capped, setCapped] = useState(false);

  // Load reference data once
  useEffect(() => {
    Promise.all([fetchBranches(), fetchItemTypes(), fetchCategories()])
      .then(([b, t, c]) => {
        setBranches(b);
        setItemTypes(t);
        setCategories(c);
      })
      .catch(() => {});
  }, []);

  // Keep header branch in sync
  useEffect(() => {
    if (branchId) setHeaderBranchId(branchId);
  }, [branchId, setHeaderBranchId]);

  // Load items
  const load = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const all: ItemSummaryRecord[] = [];
      let page = 0;
      let total = 0;
      let hitCap = false;

      while (all.length < MAX_ITEMS) {
        const res: ItemsPageResult<ItemSummaryRecord> = await fetchItemsPage(
          query || undefined,
          {
            page,
            size: PAGE_SIZE,
            branchId: branchId || undefined,
            itemTypeId: itemTypeId || undefined,
            categoryId: categoryId || undefined,
            aisleUnset: headerAisleId === "__unset__" ? true : undefined,
            aisleId:
              headerAisleId && headerAisleId !== "__unset__"
                ? headerAisleId
                : undefined,
            sort: [{ property: "name", direction: "asc" }],
          },
        );

        total = res.totalElements;

        // Filter to items *without* any image
        for (const item of res.content) {
          const hasImage = item.imageKey?.trim() || item.thumbnailUrl?.trim();
          if (!hasImage) {
            all.push(item);
            if (all.length >= MAX_ITEMS) {
              hitCap = true;
              break;
            }
          }
        }

        if (hitCap || res.last) break;
        page++;
      }

      setItems(all);
      setTotalMissing(all.length);
      setTotalAll(total);
      setCapped(hitCap);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load items.");
    } finally {
      setLoading(false);
    }
  }, [query, branchId, itemTypeId, categoryId, headerAisleId]);

  useEffect(() => {
    load();
  }, [load]);

  // Debounced search
  const searchTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const handleSearch = useCallback((v: string) => {
    setSearch(v);
    clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => setQuery(v), 300);
  }, []);

  const removeItem = useCallback((id: string) => {
    setItems((prev) => prev.filter((i) => i.id !== id));
    setTotalMissing((n) => n - 1);
  }, []);

  const activeTypeName = useMemo(
    () => itemTypes.find((t) => t.id === itemTypeId)?.label,
    [itemTypes, itemTypeId],
  );

  // Quick links to other inventory pages
  const quickLinks = [
    {
      href: "/inventory/missing-barcodes",
      label: "Missing barcodes",
      desc: "Products without barcodes",
    },
    {
      href: "/inventory/stock",
      label: "Stock levels",
      desc: "Current stock across branches",
    },
    {
      href: "/inventory/valuation",
      label: "Valuation",
      desc: "Inventory value report",
    },
    {
      href: "/inventory/restock",
      label: "Restock",
      desc: "Low-stock reorder suggestions",
    },
  ];

  return (
      <div className="relative isolate h-full scroll-smooth overflow-y-auto overscroll-contain bg-white">
      <div className={cn(DASHBOARD_MAX_WIDE, "!space-y-1 !pb-8")}>
        <div className="sticky top-0 z-30 overflow-hidden rounded-none border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-2.5 py-1 sm:px-3">
            <div className="flex min-w-0 items-center gap-2">
              <Link
                href="/inventory/stock"
                className="inline-flex size-7 shrink-0 items-center justify-center rounded-none border border-[var(--pos-primary,#0f766e)] bg-white text-[var(--pos-primary,#0f766e)]"
                aria-label="Back to inventory"
              >
                <ArrowLeft className="size-3.5" />
              </Link>
              <div className="flex min-w-0 flex-col">
                <span className="font-heading text-[15px] font-semibold tracking-[-0.02em] text-[var(--order-ink,#15231f)]">
                  Missing Images
                </span>
                <ActiveScopeSubtitle className="text-[11px] tracking-[-0.02em]" />
              </div>
            </div>

            <span
              className="hidden h-5 w-px bg-border/60 sm:block"
              aria-hidden
            />

            {/* Stats pill */}
            {!loading ? (
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1.5 rounded-full border border-orange-400/20 bg-orange-400/[0.06] px-3 py-1">
                  <ImageOff className="size-3 text-orange-500" />
                  <span className="text-[11px] font-semibold tabular-nums text-orange-700">
                    {totalMissing}
                    {capped ? "+" : ""}
                  </span>
                  <span className="text-xs text-orange-600/60">
                    without image
                  </span>
                </div>
                {totalAll > 0 ? (
                  <span className="text-xs text-muted-foreground/50">
                    of {totalAll.toLocaleString()} total
                  </span>
                ) : null}
              </div>
            ) : null}

            <div className="ml-auto flex items-center gap-2">
              <button
                type="button"
                onClick={load}
                disabled={loading}
                className="group flex size-7.5 shrink-0 items-center justify-center rounded-none border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-muted/30 text-muted-foreground/80 transition-all hover:border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] hover:bg-muted/50 hover:text-foreground active:scale-95 disabled:opacity-40"
                aria-label="Refresh"
              >
                <RefreshCw
                  className={cn(
                    "size-3.5 transition-transform",
                    loading && "animate-spin",
                  )}
                />
              </button>
            </div>
          </div>

          {/* ── Filters bar ── */}
          <div className="flex flex-wrap items-center gap-2 border-t border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] px-4 py-2">
            {/* Search stays on the page (§4.5). */}
            <div className="relative min-w-[140px] flex-1 sm:max-w-[220px]">
              <Search className="absolute left-2.5 top-1/2 size-3 -translate-y-1/2 text-muted-foreground/50" />
              <input
                placeholder="Search products…"
                value={search}
                onChange={(e) => handleSearch(e.target.value)}
                className="h-7.5 w-full rounded-none border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-muted/30 pl-7.5 pr-2.5 text-[11px] outline-none transition-colors hover:border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/30 placeholder:text-muted-foreground/45"
              />
            </div>

            {/* Phone: remaining filters live in a bottom sheet. */}
            <FilterSheetTrigger
              className="h-7.5 gap-1 px-2.5 text-[11px] sm:hidden"
              onClick={() => setFiltersSheetOpen(true)}
            />

            {/* ≥sm: inline selects. */}
            <select
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              aria-label="Branch"
              className={cn(INLINE_FILTER_SELECT, "hidden sm:block")}
            >
              <option value="">All branches</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>

            <select
              value={itemTypeId}
              onChange={(e) => setItemTypeId(e.target.value)}
              aria-label="Department"
              className={cn(INLINE_FILTER_SELECT, "hidden sm:block")}
            >
              <option value="">All departments</option>
              {itemTypes.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>

            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              aria-label="Category"
              className={cn(INLINE_FILTER_SELECT, "hidden sm:block")}
            >
              <option value="">All categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <FilterSheet
            open={filtersSheetOpen}
            onOpenChange={setFiltersSheetOpen}
            onReset={clearFilters}
          >
            <label className="grid gap-1 text-xs">
              <span className="text-muted-foreground">Branch</span>
              <select
                className={cn(dashboardSelectClass(), "text-sm")}
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
              >
                <option value="">All branches</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-xs">
              <span className="text-muted-foreground">Department</span>
              <select
                className={cn(dashboardSelectClass(), "text-sm")}
                value={itemTypeId}
                onChange={(e) => setItemTypeId(e.target.value)}
              >
                <option value="">All departments</option>
                {itemTypes.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-xs">
              <span className="text-muted-foreground">Category</span>
              <select
                className={cn(dashboardSelectClass(), "text-sm")}
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
              >
                <option value="">All categories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          </FilterSheet>
        </div>

        {/* ── Bulk import ── */}
        <BulkImageImport onDone={() => void load()} />

        {/* ── Content ── */}
        {error ? <DashboardFeedback kind="error" text={error} /> : null}

        {loading ? (
          <DashboardLoading
            label={`Scanning ${activeTypeName ? activeTypeName.toLowerCase() : "catalog"} for items without images…`}
          />
        ) : items.length === 0 ? (
          /* Empty state */
          <div className="flex flex-col items-center gap-4 py-16">
            <div className="flex size-20 items-center justify-center rounded-3xl border-2 border-dashed border-emerald-400/30 bg-emerald-400/[0.04]">
              <ImageOff className="size-8 text-emerald-400/60" />
            </div>
            <div className="text-center">
              <p className="text-sm font-semibold text-foreground/80">
                All products have images
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {query || branchId || itemTypeId || categoryId || headerAisleId
                  ? "No matching items found without images. Try adjusting your filters."
                  : "Every product in the catalog has a photo. Great job! ✨"}
              </p>
            </div>
          </div>
        ) : (
          <>
            {/* Info banner */}
            {capped ? (
              <div className="flex items-center gap-2 rounded-none border border-amber-400/25 bg-amber-400/[0.05] px-4 py-2.5">
                <Package className="size-4 shrink-0 text-amber-500" />
                <p className="text-[11px] text-amber-800">
                  Showing the first {MAX_ITEMS} items without images. Narrow
                  your search or filters to see more specific results.
                </p>
              </div>
            ) : null}

            {/* ── Card grid ── */}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {items.map((item) => (
                <div
                  key={item.id}
                  className="group relative flex flex-col gap-3 overflow-hidden rounded-none border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white p-4 shadow-none transition-all hover:border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] "
                >
                  {/* Placeholder image area */}
                  <div className="flex aspect-[4/3] items-center justify-center rounded-none border-2 border-dashed border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-muted/20 transition-colors group-hover:border-orange-400/20 group-hover:bg-orange-400/[0.03]">
                    <div className="flex flex-col items-center gap-1.5">
                      <ImageOff className="size-8 text-muted-foreground/25 group-hover:text-orange-400/30" />
                      <span className="text-[10px] font-medium tracking-[-0.02em] text-muted-foreground/35 group-hover:text-orange-400/40">
                        No image
                      </span>
                    </div>
                  </div>

                  {/* Details */}
                  <div className="flex flex-col gap-1">
                    <Link
                      href={productDossierPath(item)}
                      className="line-clamp-2 text-[12.5px] font-semibold leading-snug text-foreground/90 transition-colors hover:text-primary"
                    >
                      {item.name}
                    </Link>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="font-mono text-[11px] text-muted-foreground/55">
                        {item.sku}
                      </span>
                      {item.categoryName ? (
                        <>
                          <span className="text-[11px] text-muted-foreground/25">
                            ·
                          </span>
                          <span className="truncate text-[11px] text-muted-foreground/50">
                            {item.categoryName}
                          </span>
                        </>
                      ) : null}
                    </div>

                    {/* Meta row */}
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
                      {item.stockQty != null ? (
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums text-muted-foreground/70">
                          <span className="text-[11px] text-muted-foreground/40">
                            Stock
                          </span>
                          {fmtQty(item.stockQty)}
                        </span>
                      ) : null}
                      {item.buyingPrice != null &&
                      toNum(item.buyingPrice) > 0 ? (
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums text-muted-foreground/70">
                          <span className="text-[11px] text-muted-foreground/40">
                            Buy
                          </span>
                          {fmtMoney(item.buyingPrice)}
                        </span>
                      ) : null}
                      {item.bundlePrice != null &&
                      toNum(item.bundlePrice) > 0 ? (
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums text-muted-foreground/70">
                          <span className="text-[11px] text-muted-foreground/40">
                            Sell
                          </span>
                          {fmtMoney(item.bundlePrice)}
                        </span>
                      ) : null}
                    </div>
                  </div>

                  {/* Upload action */}
                  <div className="mt-auto flex items-center justify-between gap-2 border-t border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] pt-3">
                    <Link
                      href={productDossierPath(item)}
                      className="text-[11px] font-medium text-muted-foreground/60 transition-colors hover:text-foreground"
                    >
                      View product →
                    </Link>
                    <QuickUpload
                      itemId={item.id}
                      onDone={() => removeItem(item.id)}
                    />
                  </div>
                </div>
              ))}
            </div>

            {/* ── Quick links footer ── */}
            <div className="rounded-none border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-muted/10 p-4">
              <p className="mb-3 text-xs font-semibold tracking-[-0.02em] text-muted-foreground/60">
                Quick actions
              </p>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {quickLinks.map((l) => (
                  <Link
                    key={l.href}
                    href={l.href}
                    className="group flex flex-col gap-0.5 rounded-none border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white px-3.5 py-2.5 transition-all hover:border-primary/20 hover:bg-primary/[0.03] "
                  >
                    <span className="text-[11px] font-semibold text-foreground/80 group-hover:text-primary">
                      {l.label}
                    </span>
                    <span className="text-[11px] text-muted-foreground/50">
                      {l.desc}
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
