"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRightLeft,
  BarChart3,
  Calculator,
  CheckCircle2,
  ClipboardList,
  Download,
  Eye,
  Layers,
  Loader2,
  PackageX,
  Pencil,
  RefreshCw,
  Search,
  Truck,
  Warehouse,
  X,
  XOctagon,
} from "lucide-react";

import {
  DASHBOARD_MAX_WIDE,
  DashboardAccessDenied,
} from "@/components/dashboard-page-ui";
import { Button } from "@/components/ui/button";
import { useDashboard } from "@/components/dashboard-provider";
import { useSyncBranchFilter } from "@/hooks/use-session-scope";
import { APP_ROUTES } from "@/lib/config";
import {
  fetchBranches,
  fetchSupplyBatches,
  fetchSupplyBatchesPage,
  fetchSuppliers,
  patchSupplyBatch,
  recalculateSupplyBatch,
  clearSupplyBatch,
  type BranchRecord,
  type SupplyBatchStatusCountsRecord,
  type SupplierRecord,
  type SupplyBatchSummaryRecord,
} from "@/lib/api";
import { hasPermission, Permission } from "@/lib/permissions";
import { filterInventoryQuickLinksForUser } from "@/lib/inventory-access";
import { cn } from "@/lib/utils";

import {
  HAIRLINE,
  PAPER,
  ROSTER,
  statusBadgeClass,
  supFieldLabel,
  supFilterRail,
  supFormCellInput,
  supInput,
  supKicker,
  supSelect,
  supTableCell,
  supTableHead,
  supTableRow,
} from "@/app/(dashboard)/suppliers/_components/supplier-ui-tokens";

const SUPPLY_BATCH_PAGE_SIZE = 25;

// ── Formatters ──────────────────────────────────────────────────────────

function formatQty(v: number | string): string {
  const n = typeof v === "number" ? v : Number(v);
  if (Number.isNaN(n)) return "—";
  return n.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

function formatMoneyShort(v: number | string): string {
  const n = typeof v === "number" ? v : Number(v);
  if (Number.isNaN(n)) return "—";
  return n.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

// ── Status badge ────────────────────────────────────────────────────────

function statusBadge(status: string): { label: string; className: string } {
  const s = status?.toLowerCase() ?? "";
  if (s === "active") {
    return {
      label: "Active",
      className: statusBadgeClass("active"),
    };
  }
  if (s === "soldout" || s === "sold_out" || s === "sold out") {
    return {
      label: "Sold out",
      className:
        "rounded-full border border-[color-mix(in_srgb,var(--order-ink,#15231f)_14%,transparent)] bg-transparent text-[var(--order-ink,#15231f)]",
    };
  }
  if (s === "partial" || s === "clearing") {
    return {
      label: s === "clearing" ? "Clearing" : "Partial",
      className: statusBadgeClass("blocked"),
    };
  }
  if (s === "closed") {
    return {
      label: "Closed",
      className: statusBadgeClass("inactive"),
    };
  }
  return {
    label: status,
    className: statusBadgeClass("inactive"),
  };
}

function soldPct(pct: number | string) {
  const p = typeof pct === "number" ? pct : Number(pct);
  const val = Number.isNaN(p) ? 0 : Math.min(100, Math.max(0, p));
  return (
    <span
      className={cn(
        "tabular-nums text-xs",
        val >= 90
          ? "font-semibold text-[var(--pos-primary,#0f766e)]"
          : val >= 50
            ? "text-[color-mix(in_srgb,var(--order-ink,#15231f)_72%,transparent)]"
            : "text-muted-foreground",
      )}
    >
      {val.toFixed(0)}%
    </span>
  );
}

type StatusFilterBtnProps = {
  label: string;
  value: number;
  active: boolean;
  tone?: "default" | "success" | "info" | "muted";
  onClick: () => void;
};

function StatusFilterBtn({
  label,
  value,
  active,
  tone = "default",
  onClick,
}: StatusFilterBtnProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "inline-flex h-8 items-center gap-2 rounded-full px-2.5 text-left text-[11px] font-semibold tracking-[-0.02em] transition-colors",
        active
          ? "bg-[var(--pos-primary,#0f766e)] text-white"
          : "text-muted-foreground hover:bg-[color-mix(in_srgb,var(--order-ink,#15231f)_4%,white)] hover:text-foreground",
      )}
    >
      <span>{label}</span>
      <span
        className={cn(
          "tabular-nums",
          active
            ? "text-white/85"
            : tone === "success"
              ? "text-[var(--pos-primary,#0f766e)]"
              : "text-muted-foreground",
        )}
      >
        {value.toLocaleString("en-KE")}
      </span>
    </button>
  );
}

// ── Wastage reasons ─────────────────────────────────────────────────────

const WASTAGE_REASONS = [
  { value: "EXPIRED", label: "Expired" },
  { value: "SPOILAGE", label: "Spoilage" },
  { value: "BREAKAGE", label: "Breakage" },
  { value: "THEFT", label: "Theft" },
  { value: "SAMPLE", label: "Sample" },
  { value: "PERSONAL_USE", label: "Personal use" },
  { value: "COUNTING_ERROR", label: "Counting error" },
  { value: "OTHER", label: "Other" },
];

// ── Component ───────────────────────────────────────────────────────────

type SortCol =
  | "batchNumber"
  | "batchName"
  | "supplierName"
  | "itemCount"
  | "soldPercentage"
  | "totalCost"
  | "totalRevenue"
  | "totalAssociatedCosts"
  | "totalRemainingQuantity"
  | "status"
  | "receivedAt";

export function SupplyBatchListPage() {
  const { me } = useDashboard();
  const allowed = hasPermission(me?.permissions, Permission.InventoryRead);
  const canWrite = hasPermission(me?.permissions, Permission.InventoryWrite);

  const [batches, setBatches] = useState<SupplyBatchSummaryRecord[]>([]);
  const [branches, setBranches] = useState<BranchRecord[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierRecord[]>([]);
  const [branchFilter, setBranchFilter] = useState("");
  const [supplierFilter, setSupplierFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState(false);
  const [totalElements, setTotalElements] = useState(0);
  const [statusCounts, setStatusCounts] =
    useState<SupplyBatchStatusCountsRecord>({
      total: 0,
      active: 0,
      soldout: 0,
      closed: 0,
    });
  const [exporting, setExporting] = useState(false);
  const [message, setMessage] = useState("");

  // Paging guards. Refs are read from the scroll observer and event handlers;
  // state mirrors them for the render.
  const requestSeq = useRef(0);
  const loadedPageRef = useRef(-1);
  const hasMoreRef = useRef(false);
  const loadingMoreRef = useRef(false);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  const branchIds = useMemo(() => branches.map((b) => b.id), [branches]);
  // Report page: follow the header branch, allowing an empty "All branches" view.
  const { branchLocked } = useSyncBranchFilter({
    value: branchFilter,
    setValue: setBranchFilter,
    availableIds: branches.length > 0 ? branchIds : undefined,
    allowAll: true,
  });

  // Server-side sort: changing either restarts the list at page 0.
  const [sortBy, setSortBy] = useState<SortCol>("receivedAt");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  // Inline edit
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [savingId, setSavingId] = useState<string | null>(null);

  // Recalculate
  const [recalcId, setRecalcId] = useState<string | null>(null);

  // Clear dialog
  const [clearDialog, setClearDialog] = useState<{
    id: string;
    batchNumber: string;
    hasRemaining: boolean;
  } | null>(null);
  const [clearReason, setClearReason] = useState("EXPIRED");
  const [clearNotes, setClearNotes] = useState("");
  const [clearing, setClearing] = useState(false);
  const [clearResult, setClearResult] = useState<string | null>(null);

  // ── Data loading ────────────────────────────────────────────────────

  // Debounce the search so paging is not restarted on every keystroke.
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed === debouncedSearch) return;
    const timer = window.setTimeout(() => setDebouncedSearch(trimmed), 300);
    return () => window.clearTimeout(timer);
  }, [searchQuery, debouncedSearch]);

  const queryParams = useMemo(
    () => ({
      branchId: branchFilter || undefined,
      supplierId: supplierFilter || undefined,
      status: statusFilter || undefined,
      search: debouncedSearch || undefined,
      sortBy,
      sortDir,
    }),
    [
      branchFilter,
      supplierFilter,
      statusFilter,
      debouncedSearch,
      sortBy,
      sortDir,
    ],
  );

  const loadPage = useCallback(
    async (opts: { reset: boolean }) => {
      if (!allowed) return;
      if (opts.reset) {
        requestSeq.current += 1;
        loadingMoreRef.current = false;
        setLoadingMore(false);
        setLoading(true);
        setMessage("");
        setBatches([]);
        setHasMore(false);
        setLoadMoreError(false);
        hasMoreRef.current = false;
        loadedPageRef.current = -1;
      } else {
        if (loadingMoreRef.current || !hasMoreRef.current) return;
        loadingMoreRef.current = true;
        setLoadingMore(true);
        setLoadMoreError(false);
      }

      const seq = requestSeq.current;
      const page = opts.reset ? 0 : loadedPageRef.current + 1;
      try {
        const result = await fetchSupplyBatchesPage({
          ...queryParams,
          page,
          size: SUPPLY_BATCH_PAGE_SIZE,
        });
        if (seq !== requestSeq.current) return;

        setBatches((prev) => {
          if (opts.reset) return result.content;
          const seen = new Set(prev.map((row) => row.id));
          return [
            ...prev,
            ...result.content.filter((row) => !seen.has(row.id)),
          ];
        });
        loadedPageRef.current = page;
        setTotalElements(result.totalElements);
        setStatusCounts(result.statusCounts);
        const more = result.hasMore && result.content.length > 0;
        hasMoreRef.current = more;
        setHasMore(more);
        setLoadMoreError(false);
      } catch (error) {
        if (seq !== requestSeq.current) return;
        setMessage(
          error instanceof Error
            ? error.message
            : opts.reset
              ? "Failed to load supply batches."
              : "Failed to load the next page of supply batches.",
        );
        if (opts.reset) {
          hasMoreRef.current = false;
          setHasMore(false);
        } else {
          setLoadMoreError(true);
        }
      } finally {
        if (opts.reset) {
          if (seq === requestSeq.current) setLoading(false);
        } else {
          loadingMoreRef.current = false;
          setLoadingMore(false);
        }
      }
    },
    [allowed, queryParams],
  );

  /** Re-fetch the pages already on screen, keeping the loaded rows in place. */
  const reloadLoaded = useCallback(async () => {
    if (!allowed) return;
    const pageCount = loadedPageRef.current + 1;
    if (pageCount <= 0) {
      await loadPage({ reset: true });
      return;
    }

    requestSeq.current += 1;
    const seq = requestSeq.current;
    loadingMoreRef.current = false;
    setLoadingMore(false);
    setLoading(true);
    setMessage("");
    try {
      const results = await Promise.all(
        Array.from({ length: pageCount }, (_, page) =>
          fetchSupplyBatchesPage({
            ...queryParams,
            page,
            size: SUPPLY_BATCH_PAGE_SIZE,
          }),
        ),
      );
      if (seq !== requestSeq.current) return;
      const seen = new Set<string>();
      const next: SupplyBatchSummaryRecord[] = [];
      for (const result of results) {
        for (const row of result.content) {
          if (seen.has(row.id)) continue;
          seen.add(row.id);
          next.push(row);
        }
      }
      const last = results[results.length - 1];
      setBatches(next);
      loadedPageRef.current = last.page;
      setTotalElements(last.totalElements);
      setStatusCounts(last.statusCounts);
      const more = last.hasMore && last.content.length > 0;
      hasMoreRef.current = more;
      setHasMore(more);
      setLoadMoreError(false);
    } catch (error) {
      if (seq === requestSeq.current) {
        setMessage(
          error instanceof Error
            ? error.message
            : "Failed to load supply batches.",
        );
      }
    } finally {
      if (seq === requestSeq.current) setLoading(false);
    }
  }, [allowed, queryParams, loadPage]);

  useEffect(() => {
    if (!allowed) return;
    let cancelled = false;
    Promise.all([fetchBranches(), fetchSuppliers()])
      .then(([bList, sList]) => {
        if (!cancelled) {
          setBranches(bList.filter((b) => b.active));
          setSuppliers(sList);
        }
      })
      .catch(() => {
        if (!cancelled) setMessage("Failed to load filters.");
      });
    return () => {
      cancelled = true;
    };
  }, [allowed]);

  useEffect(() => {
    if (!allowed) return;
    void loadPage({ reset: true });
  }, [allowed, loadPage]);

  // Load the next page when the list bottom nears the dashboard scroll area.
  useEffect(() => {
    if (!allowed || loading || loadingMore || !hasMore || loadMoreError) return;
    const sentinel = sentinelRef.current;
    if (!sentinel || typeof IntersectionObserver === "undefined") return;
    const scroller = sentinel.closest("main");
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          void loadPage({ reset: false });
        }
      },
      { root: scroller, rootMargin: "640px 0px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [
    allowed,
    loading,
    loadingMore,
    hasMore,
    loadMoreError,
    batches.length,
    loadPage,
  ]);

  // ── Handlers ─────────────────────────────────────────────────────────

  const handleSort = (col: SortCol) => {
    if (sortBy === col) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(col);
      setSortDir("desc");
    }
  };

  const handleSaveName = async (id: string) => {
    setSavingId(id);
    try {
      await patchSupplyBatch(id, { batchName: editDraft.trim() });
      setBatches((prev) =>
        prev.map((b) =>
          b.id === id ? { ...b, batchName: editDraft.trim() } : b,
        ),
      );
      setEditingId(null);
    } finally {
      setSavingId(null);
    }
  };

  const handleRecalculate = async (id: string) => {
    setRecalcId(id);
    try {
      await recalculateSupplyBatch(id);
      await reloadLoaded();
    } finally {
      setRecalcId(null);
    }
  };

  const handleClear = async () => {
    if (!clearDialog) return;
    setClearing(true);
    try {
      await clearSupplyBatch(clearDialog.id, {
        reason: clearReason,
        notes: clearNotes || null,
      });
      setClearResult(
        `Batch ${clearDialog.batchNumber} ${clearDialog.hasRemaining ? "cleared" : "closed"} successfully.`,
      );
      setClearDialog(null);
      await reloadLoaded();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Clear failed.");
    } finally {
      setClearing(false);
    }
  };

  const exportCSV = useCallback(async () => {
    setExporting(true);
    setMessage("");
    try {
      // Export every batch that matches, not only the pages already scrolled.
      const rows = await fetchSupplyBatches({
        branchId: branchFilter || undefined,
        supplierId: supplierFilter || undefined,
        status: statusFilter || undefined,
        search: debouncedSearch || undefined,
        sortBy,
        sortDir,
      });
      const headers = [
        "Batch #",
        "Name",
        "Supplier",
        "Items",
        "Initial Qty",
        "Remaining",
        "Sold %",
        "Cost (KES)",
        "Revenue (KES)",
        "Extras (KES)",
        "Status",
        "Received",
      ];
      const lines = rows.map((b) => [
        b.batchNumber,
        b.batchName ?? "",
        b.supplierName ?? "",
        b.itemCount,
        b.totalInitialQuantity,
        b.totalRemainingQuantity,
        b.soldPercentage + "%",
        b.totalCost,
        b.totalRevenue,
        b.totalAssociatedCosts,
        b.status,
        b.receivedAt,
      ]);
      const csv = [headers, ...lines]
        .map((l) =>
          l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","),
        )
        .join("\n");
      const blob = new Blob([csv], { type: "text/csv" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `supply-batches-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Failed to export supply batches.",
      );
    } finally {
      setExporting(false);
    }
  }, [
    branchFilter,
    supplierFilter,
    statusFilter,
    debouncedSearch,
    sortBy,
    sortDir,
  ]);

  const hasFilters =
    branchFilter || supplierFilter || statusFilter || searchQuery;

  type StatusFilter = "" | "active" | "soldout" | "closed";

  const setStatusFilterQuick = (value: StatusFilter) => {
    setStatusFilter((prev) => (prev === value ? "" : value));
  };

  // ── Sort indicator helper ────────────────────────────────────────────

  const sortIndicator = (col: SortCol): string => {
    if (sortBy !== col) return "";
    return sortDir === "asc" ? " ▲" : " ▼";
  };

  const quickLinks = useMemo(
    () =>
      filterInventoryQuickLinksForUser(me, [
        {
          href: APP_ROUTES.inventoryStock,
          label: "Stock",
          desc: "On-hand",
          icon: Warehouse,
        },
        {
          href: APP_ROUTES.inventoryRestock,
          label: "Out of stock",
          desc: "Restock",
          icon: PackageX,
        },
        {
          href: APP_ROUTES.purchasingAddSupplies,
          label: "Receive supplies",
          desc: "New delivery",
          icon: Truck,
        },
        {
          href: APP_ROUTES.inventoryValuation,
          label: "Valuation",
          desc: "Extension value",
          icon: BarChart3,
        },
        {
          href: APP_ROUTES.inventoryStockTake,
          label: "Stock take",
          desc: "Counts",
          icon: ClipboardList,
        },
        {
          href: APP_ROUTES.inventoryTransfers,
          label: "Transfers",
          desc: "Move stock",
          icon: ArrowRightLeft,
        },
      ]),
    [me],
  );

  // ── Permission gate ──────────────────────────────────────────────────

  if (!allowed) {
    return (
      <DashboardAccessDenied
        title="Supply batches"
        description={
          <>
            You do not have permission to view supply batches. Ask an
            administrator to grant{" "}
            <code className="rounded bg-muted px-1 py-0.5 text-xs">
              {Permission.InventoryRead}
            </code>
            .
          </>
        }
        backHref={APP_ROUTES.business}
        backLabel="Business settings"
      />
    );
  }

  // ── Render ───────────────────────────────────────────────────────────

  return (
    <div className={cn(DASHBOARD_MAX_WIDE, "px-3 pt-1 sm:px-5 sm:pt-1.5")}>
      <div className="relative flex min-h-0 flex-1 flex-col gap-1.5">
        <header
          className={cn(
            "flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 border bg-white px-2.5 py-1.5 sm:px-3",
            HAIRLINE,
          )}
        >
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2.5 gap-y-0.5">
            <div className="flex min-w-0 items-center gap-2">
              <span className="inline-flex size-7 shrink-0 items-center justify-center border bg-[var(--pos-primary,#0f766e)] text-white">
                <Layers className="size-3.5" aria-hidden />
              </span>
              <div className="min-w-0">
                <h1
                  className="truncate text-[15px] font-semibold tracking-[-0.02em] text-foreground"
                  style={{ fontFamily: "var(--font-heading)" }}
                >
                  Stock batches
                </h1>
                <p className="hidden truncate text-[10px] text-muted-foreground sm:block">
                  Each batch of stock, what it cost and how much has sold
                </p>
              </div>
            </div>
            {quickLinks.length > 0 ? (
              <>
                <span
                  aria-hidden
                  className="hidden h-3.5 w-px bg-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] sm:block"
                />
                <nav className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]">
                  {quickLinks.map((link) => (
                    <Link
                      key={link.href}
                      href={link.href}
                      className="truncate text-muted-foreground hover:text-[var(--pos-primary,#0f766e)]"
                    >
                      {link.label}
                    </Link>
                  ))}
                </nav>
              </>
            ) : null}
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-1">
            <Button
              asChild
              variant="outline"
              size="sm"
              className="h-8 shrink-0 gap-1.5 rounded-lg px-2.5 text-[12px]"
            >
              <Link href={APP_ROUTES.inventorySupplyBatchPulse}>
                <Activity className="size-3.5" aria-hidden />
                Batch pulse
              </Link>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 shrink-0 gap-1.5 rounded-lg px-2.5 text-[12px]"
              disabled={loading}
              onClick={() => void reloadLoaded()}
            >
              <RefreshCw
                className={cn("size-3.5", loading && "animate-spin")}
              />
              {loading ? "…" : "Refresh"}
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 shrink-0 gap-1.5 rounded-lg px-2.5 text-[12px]"
              onClick={() => void exportCSV()}
              disabled={exporting || totalElements === 0}
            >
              <Download className="size-3.5" />
              {exporting ? "Exporting…" : "CSV"}
            </Button>
          </div>
        </header>

        <div
          className={cn(
            "flex min-h-0 flex-1 flex-col overflow-hidden border",
            HAIRLINE,
            PAPER,
          )}
        >
        <div className={cn(supFilterRail, "flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-end")}>
          {(statusCounts.total > 0 || loading) && (
            <div
              className={cn("inline-flex flex-wrap border bg-white p-0.5", HAIRLINE)}
              role="group"
              aria-label="Batch summary"
            >
              <StatusFilterBtn
                label="All"
                value={statusCounts.total}
                active={!statusFilter}
                onClick={() => setStatusFilter("")}
              />
              <StatusFilterBtn
                label="Active"
                value={statusCounts.active}
                active={statusFilter === "active"}
                tone="success"
                onClick={() => setStatusFilterQuick("active")}
              />
              <StatusFilterBtn
                label="Sold out"
                value={statusCounts.soldout}
                active={statusFilter === "soldout"}
                tone="info"
                onClick={() => setStatusFilterQuick("soldout")}
              />
              <StatusFilterBtn
                label="Closed"
                value={statusCounts.closed}
                active={statusFilter === "closed"}
                tone="muted"
                onClick={() => setStatusFilterQuick("closed")}
              />
            </div>
          )}

          <div className="flex flex-1 flex-wrap items-end gap-2">
            <label className="flex min-w-[10rem] flex-[2] flex-col gap-1">
              <span className={supFieldLabel}>Search</span>
              <span className="relative">
                <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="search"
                  placeholder="Batch #, name, supplier…"
                  className={cn(supInput, "h-8 w-full bg-white py-0 pl-8 text-xs")}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  aria-label="Search batches"
                />
              </span>
            </label>
            <label className="flex min-w-[9rem] flex-1 flex-col gap-1 sm:max-w-[10rem]">
              <span className={supFieldLabel}>Branch</span>
              <select
                className={cn(
                  supSelect,
                  "h-8 bg-white py-0 text-xs disabled:cursor-not-allowed disabled:opacity-60",
                )}
                value={branchFilter}
                onChange={(e) => setBranchFilter(e.target.value)}
                disabled={branchLocked}
                aria-label="Branch filter"
              >
                <option value="">All branches</option>
                {branches
                  .filter((b) => !branchLocked || b.id === me?.branchId)
                  .map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
              </select>
            </label>
            <label className="flex min-w-[9rem] flex-1 flex-col gap-1 sm:max-w-[10rem]">
              <span className={supFieldLabel}>Supplier</span>
              <select
                className={cn(supSelect, "h-8 bg-white py-0 text-xs")}
                value={supplierFilter}
                onChange={(e) => setSupplierFilter(e.target.value)}
                aria-label="Supplier filter"
              >
                <option value="">All suppliers</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            {hasFilters ? (
              <Button
                variant="outline"
                size="sm"
                type="button"
                className="h-8 shrink-0 gap-1 rounded-lg px-2.5 text-xs"
                onClick={() => {
                  setBranchFilter("");
                  setSupplierFilter("");
                  setStatusFilter("");
                  setSearchQuery("");
                  setDebouncedSearch("");
                }}
              >
                <X className="size-3.5" />
                Clear
              </Button>
            ) : null}
          </div>
        </div>

        {message ? (
          <p className="border-b border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">
            {message}
          </p>
        ) : null}
        {clearResult ? (
          <div className="flex items-center justify-between gap-2 border-b border-[color-mix(in_srgb,var(--pos-primary,#0f766e)_28%,transparent)] bg-[color-mix(in_srgb,var(--pos-primary,#0f766e)_8%,white)] px-3 py-2">
            <p className="text-xs text-[var(--pos-primary,#0f766e)]">
              {clearResult}
            </p>
            <Button
              variant="ghost"
              size="sm"
              type="button"
              className="h-7 shrink-0 rounded-lg px-2 text-xs"
              onClick={() => setClearResult(null)}
            >
              Dismiss
            </Button>
          </div>
        ) : null}

        <section className={cn("relative flex min-h-0 flex-1 flex-col overflow-hidden border-t", HAIRLINE, ROSTER)}>
          <div
            className={cn(
              "flex flex-wrap items-center justify-between gap-2 border-b bg-white px-2.5 py-1.5",
              HAIRLINE,
            )}
          >
            <h2 className="text-xs font-semibold tracking-tight text-foreground">
              {loading ? (
                <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                  <Loader2 className="size-3.5 animate-spin" />
                  Loading…
                </span>
              ) : (
                <>
                  {totalElements.toLocaleString("en-KE")} batch
                  {totalElements === 1 ? "" : "es"}
                  {debouncedSearch ? " match your search" : ""}
                </>
              )}
            </h2>
          </div>

        <div className="overflow-x-auto">
        <table className="hidden sm:table w-full min-w-[56rem] border-collapse border-0 text-left text-xs">
          <thead>
            <tr className={supTableHead}>
              <th
                scope="col"
                className={cn(supTableCell, "cursor-pointer select-none")}
                onClick={() => handleSort("batchNumber")}
              >
                Batch #{sortIndicator("batchNumber")}
              </th>
              <th
                scope="col"
                className={cn(supTableCell, "cursor-pointer select-none")}
                onClick={() => handleSort("batchName")}
              >
                Name{sortIndicator("batchName")}
              </th>
              <th
                scope="col"
                className={cn(supTableCell, "cursor-pointer select-none")}
                onClick={() => handleSort("supplierName")}
              >
                Supplier{sortIndicator("supplierName")}
              </th>
              <th
                scope="col"
                className={cn(supTableCell, "hidden cursor-pointer select-none text-right md:table-cell")}
                onClick={() => handleSort("itemCount")}
              >
                Items{sortIndicator("itemCount")}
              </th>
              <th
                scope="col"
                className={cn(supTableCell, "cursor-pointer select-none text-right")}
                onClick={() => handleSort("soldPercentage")}
              >
                Sold{sortIndicator("soldPercentage")}
              </th>
              <th
                scope="col"
                className={cn(supTableCell, "hidden cursor-pointer select-none text-right lg:table-cell")}
                onClick={() => handleSort("totalCost")}
              >
                Cost{sortIndicator("totalCost")}
              </th>
              <th
                scope="col"
                className={cn(supTableCell, "cursor-pointer select-none text-right")}
                onClick={() => handleSort("totalRevenue")}
              >
                Revenue{sortIndicator("totalRevenue")}
              </th>
              <th
                scope="col"
                className={cn(supTableCell, "hidden cursor-pointer select-none text-right lg:table-cell")}
                onClick={() => handleSort("totalAssociatedCosts")}
              >
                Extras{sortIndicator("totalAssociatedCosts")}
              </th>
              <th
                scope="col"
                className={cn(supTableCell, "hidden cursor-pointer select-none text-right md:table-cell")}
                onClick={() => handleSort("totalRemainingQuantity")}
              >
                Left{sortIndicator("totalRemainingQuantity")}
              </th>
              <th
                scope="col"
                className={cn(supTableCell, "cursor-pointer select-none")}
                onClick={() => handleSort("status")}
              >
                Status{sortIndicator("status")}
              </th>
              <th
                scope="col"
                className={cn(supTableCell, "hidden cursor-pointer select-none lg:table-cell")}
                onClick={() => handleSort("receivedAt")}
              >
                Received{sortIndicator("receivedAt")}
              </th>
              <th
                scope="col"
                className={cn(supTableCell, "text-right")}
              >
                Actions
              </th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr className={supTableRow}>
                <td
                  colSpan={13}
                  className={cn(supTableCell, "py-8 text-center text-sm text-muted-foreground")}
                >
                  <div className="flex items-center justify-center gap-2">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Loading supply batches…
                  </div>
                </td>
              </tr>
            ) : batches.length === 0 ? (
              <tr className={supTableRow}>
                <td
                  colSpan={13}
                  className={cn(supTableCell, "py-8 text-center text-sm text-muted-foreground")}
                >
                  {hasFilters
                    ? "No supply batches match your filters."
                    : "No stock batches yet. A batch is created each time you receive a delivery under Buying → Receive delivery."}
                </td>
              </tr>
            ) : (
              batches.map((b) => {
                const isClosed = b.status?.toLowerCase() === "closed";
                const isSoldout =
                  b.status?.toLowerCase() === "soldout" ||
                  b.status?.toLowerCase() === "sold_out";
                const canAct = canWrite && !isClosed;
                const st = statusBadge(b.status);

                return (
                  <tr key={b.id} className={supTableRow}>
                    <td className={supTableCell}>
                      <Link
                        href={`/inventory/supply-batches/${b.id}`}
                        className="font-medium text-[var(--order-ink,#15231f)] hover:text-[var(--pos-primary,#0f766e)] hover:underline"
                      >
                        {b.batchNumber}
                      </Link>
                    </td>

                    <td className={supTableCell}>
                      {editingId === b.id ? (
                        <div className={cn("flex items-center gap-0 border", HAIRLINE)}>
                          <input
                            className={cn(
                              supFormCellInput,
                              "h-8 w-36 border-0 text-sm",
                            )}
                            value={editDraft}
                            onChange={(e) => setEditDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") handleSaveName(b.id);
                              if (e.key === "Escape") setEditingId(null);
                            }}
                            autoFocus
                          />
                          <button
                            type="button"
                            className="inline-flex size-8 items-center justify-center border-l border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-[var(--pos-primary,#0f766e)] text-white disabled:opacity-40"
                            onClick={() => handleSaveName(b.id)}
                            disabled={savingId === b.id}
                          >
                            <CheckCircle2 className="size-3.5" />
                          </button>
                          <button
                            type="button"
                            className="inline-flex size-8 items-center justify-center border-l border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] text-muted-foreground hover:bg-[color-mix(in_srgb,var(--order-ink,#15231f)_4%,white)]"
                            onClick={() => setEditingId(null)}
                          >
                            <X className="size-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm">{b.batchName ?? "—"}</span>
                          {canAct && (
                            <button
                              type="button"
                              className="text-muted-foreground hover:text-foreground"
                              onClick={() => {
                                setEditingId(b.id);
                                setEditDraft(b.batchName ?? "");
                              }}
                            >
                              <Pencil className="size-3" />
                            </button>
                          )}
                        </div>
                      )}
                    </td>

                    <td className={cn(supTableCell, "text-muted-foreground")}>
                      {b.supplierName ?? "—"}
                    </td>

                    <td className={cn(supTableCell, "hidden text-right tabular-nums text-muted-foreground md:table-cell")}>
                      {b.itemCount}
                    </td>

                    <td className={cn(supTableCell, "text-right")}>
                      {soldPct(b.soldPercentage)}
                    </td>

                    <td className={cn(supTableCell, "hidden text-right tabular-nums lg:table-cell")}>
                      {formatMoneyShort(b.totalCost)}
                    </td>

                    <td className={cn(supTableCell, "text-right tabular-nums font-medium text-[var(--pos-primary,#0f766e)]")}>
                      {formatMoneyShort(b.totalRevenue)}
                    </td>

                    <td className={cn(supTableCell, "hidden text-right tabular-nums text-muted-foreground lg:table-cell")}>
                      {formatMoneyShort(b.totalAssociatedCosts)}
                    </td>

                    <td className={cn(supTableCell, "hidden text-right tabular-nums md:table-cell")}>
                      <span
                        className={cn(
                          Number(b.totalRemainingQuantity) <= 0
                            ? "text-muted-foreground"
                            : "font-medium text-foreground",
                        )}
                      >
                        {formatQty(b.totalRemainingQuantity)}
                      </span>
                    </td>

                    <td className={supTableCell}>
                      <span
                        className={cn(
                          "inline-flex items-center px-1.5 py-px text-[10px] font-semibold tracking-[-0.02em]",
                          st.className,
                        )}
                      >
                        {st.label}
                      </span>
                    </td>

                    <td className={cn(supTableCell, "hidden text-xs text-muted-foreground lg:table-cell")}>
                      {new Date(b.receivedAt).toLocaleDateString(undefined, {
                        dateStyle: "medium",
                      })}
                    </td>

                    <td className={cn(supTableCell, "text-right")}>
                      <div className="flex flex-wrap justify-end gap-1">
                        <Link href={`/inventory/supply-batches/${b.id}`}>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 gap-1 rounded-lg px-2 text-xs"
                          >
                            <Eye className="size-3.5" />
                            View
                          </Button>
                        </Link>
                        {canAct && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 gap-1 rounded-lg px-2 text-xs"
                            onClick={() => handleRecalculate(b.id)}
                            disabled={recalcId === b.id}
                          >
                            <Calculator
                              className={cn(
                                "size-3.5",
                                recalcId === b.id && "animate-spin",
                              )}
                            />
                            Recalc
                          </Button>
                        )}
                        {canAct && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 gap-1 rounded-lg px-2 text-xs text-[#9a2e16] hover:text-[#7a2412]"
                            onClick={() =>
                              setClearDialog({
                                id: b.id,
                                batchNumber: b.batchNumber,
                                hasRemaining: !(
                                  isSoldout ||
                                  Number(b.totalRemainingQuantity) === 0
                                ),
                              })
                            }
                          >
                            <XOctagon className="size-3.5" />
                            {isSoldout || Number(b.totalRemainingQuantity) === 0
                              ? "Close"
                              : "Clear"}
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
        </div>

        <div className={cn("flex flex-col divide-y sm:hidden", "divide-[color-mix(in_srgb,var(--order-ink,#15231f)_10%,transparent)]")}>
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading supply batches…
            </div>
          ) : batches.length === 0 ? (
            <div className="py-8 text-center text-sm text-muted-foreground">
              {hasFilters
                ? "No supply batches match your filters."
                : "No stock batches yet. A batch is created each time you receive a delivery under Buying → Receive delivery."}
            </div>
          ) : (
            batches.map((b) => {
              const isClosed = b.status?.toLowerCase() === "closed";
              const isSoldout =
                b.status?.toLowerCase() === "soldout" ||
                b.status?.toLowerCase() === "sold_out";
              const canAct = canWrite && !isClosed;
              const st = statusBadge(b.status);

              return (
                <div
                  key={b.id}
                  className="bg-white p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <Link
                      href={`/inventory/supply-batches/${b.id}`}
                      className="font-medium text-[var(--order-ink,#15231f)] hover:text-[var(--pos-primary,#0f766e)] hover:underline"
                    >
                      {b.batchNumber}
                    </Link>
                    <span
                      className={cn(
                        "inline-flex px-1.5 py-px text-[10px] font-semibold tracking-[-0.02em]",
                        st.className,
                      )}
                    >
                      {st.label}
                    </span>
                  </div>

                  <div className="mt-2 text-sm text-muted-foreground">
                    {b.supplierName ?? "—"}
                  </div>

                  <div className="mt-2 flex items-center justify-between gap-3">
                    <span className="tabular-nums font-medium text-[var(--pos-primary,#0f766e)]">
                      {formatMoneyShort(b.totalRevenue)}
                    </span>
                    {soldPct(b.soldPercentage)}
                  </div>

                  <div className="mt-3 flex flex-wrap gap-1">
                    <Link href={`/inventory/supply-batches/${b.id}`}>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-8 gap-1 rounded-lg px-2 text-xs"
                      >
                        <Eye className="size-3.5" />
                        View
                      </Button>
                    </Link>
                    {canAct && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-8 gap-1 rounded-lg px-2 text-xs"
                        onClick={() => handleRecalculate(b.id)}
                        disabled={recalcId === b.id}
                      >
                        <Calculator
                          className={cn(
                            "size-3.5",
                            recalcId === b.id && "animate-spin",
                          )}
                        />
                        Recalc
                      </Button>
                    )}
                    {canAct && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-8 gap-1 rounded-lg px-2 text-xs text-[#9a2e16] hover:text-[#7a2412]"
                        onClick={() =>
                          setClearDialog({
                            id: b.id,
                            batchNumber: b.batchNumber,
                            hasRemaining: !(
                              isSoldout ||
                              Number(b.totalRemainingQuantity) === 0
                            ),
                          })
                        }
                      >
                        <XOctagon className="size-3.5" />
                        {isSoldout || Number(b.totalRemainingQuantity) === 0
                          ? "Close"
                          : "Clear"}
                      </Button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div ref={sentinelRef} className="h-px w-full" aria-hidden />
        {!loading && loadMoreError ? (
          <div className="flex items-center justify-center gap-2 py-3 text-xs text-muted-foreground">
            Could not load more batches.
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 rounded-lg px-2 text-xs"
              onClick={() => {
                setLoadMoreError(false);
                void loadPage({ reset: false });
              }}
            >
              Try again
            </Button>
          </div>
        ) : loadingMore ? (
          <div className="flex items-center justify-center gap-2 py-3 text-xs text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" />
            Loading more batches…
          </div>
        ) : hasMore && !loading ? (
          <div className="flex items-center justify-center py-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 rounded-lg px-2 text-xs"
              onClick={() => void loadPage({ reset: false })}
            >
              Load more
            </Button>
          </div>
        ) : null}

        {!loading && batches.length > 0 ? (
          <div
            className={cn(
              "border-t bg-white px-2.5 py-1.5 text-[10px] text-muted-foreground",
              HAIRLINE,
            )}
          >
            <span className={supKicker}>Tip</span>
            <span className="ml-2">
              Showing {batches.length.toLocaleString("en-KE")} of{" "}
              {totalElements.toLocaleString("en-KE")} · Click column headers to
              sort. Export CSV for spreadsheet analysis.
            </span>
          </div>
        ) : null}
      </section>
        </div>

      {clearDialog && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4">
          <div
            className={cn(
              "max-h-[92dvh] w-full overflow-y-auto border bg-white shadow-lg",
              "rounded-t-[1.25rem] pb-[env(safe-area-inset-bottom)] sm:max-w-lg sm:rounded-xl sm:pb-0",
              HAIRLINE,
            )}
          >
            <div className={cn("border-b bg-white px-4 py-3", HAIRLINE)}>
              <h2
                className="text-base font-semibold tracking-tight"
                style={{ fontFamily: "var(--font-heading)" }}
              >
                {clearDialog.hasRemaining
                  ? "Clear Supply Batch?"
                  : "Close Supply Batch?"}
              </h2>
              <p className="mt-1 text-xs text-muted-foreground">
                You are about to close <strong>{clearDialog.batchNumber}</strong>.
                This action cannot be undone.
              </p>
            </div>

            {clearDialog.hasRemaining ? (
              <div className="space-y-3 px-4 py-4">
                <label className="flex flex-col gap-1">
                  <span className={supFieldLabel}>Reason for write-off</span>
                  <select
                    className={cn(supSelect, "h-11 bg-white text-sm sm:h-8")}
                    value={clearReason}
                    onChange={(e) => setClearReason(e.target.value)}
                  >
                    {WASTAGE_REASONS.map((r) => (
                      <option key={r.value} value={r.value}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  <span className={supFieldLabel}>Notes</span>
                  <input
                    className={cn(supInput, "h-11 bg-white text-sm sm:h-8")}
                    value={clearNotes}
                    onChange={(e) => setClearNotes(e.target.value)}
                    placeholder="Optional notes…"
                  />
                </label>
              </div>
            ) : (
              <div className="px-4 py-4" />
            )}

            <div className={cn("flex justify-end gap-2 border-t bg-[color-mix(in_srgb,var(--order-ink,#15231f)_3%,white)] px-4 py-3", HAIRLINE)}>
              <Button
                variant="outline"
                className="rounded-lg"
                onClick={() => setClearDialog(null)}
                disabled={clearing}
              >
                Cancel
              </Button>
              <Button
                className="rounded-lg bg-[#9a2e16] text-white hover:bg-[#7a2412]"
                onClick={handleClear}
                disabled={clearing}
              >
                {clearing
                  ? "Processing…"
                  : clearDialog.hasRemaining
                    ? "Confirm — clear batch"
                    : "Close batch"}
              </Button>
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
