"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ArrowUpDown,
  Check,
  LayoutGrid,
  LayoutList,
  Lock,
  Minus,
  Moon,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sun,
  Warehouse,
} from "lucide-react";
import { toast } from "sonner";

import {
  DASHBOARD_MAX,
  DashboardAccessDenied,
  DashboardPageHero,
} from "@/components/dashboard-page-ui";
import { useDashboard } from "@/components/dashboard-provider";
import {
  useSyncBranchFilter,
  useSessionItemType,
} from "@/hooks/use-session-scope";
import { APP_ROUTES } from "@/lib/config";
import {
  fetchAllocationPreview,
  fetchBatchDashboard,
  fetchBranches,
  fetchCategories,
  fetchAisles,
  fetchItemTypes,
  fetchItemsPage,
  fetchPriceStatusCounts,
  fetchSuppliers,
  itemListThumbnailUrl,
  patchItem,
  postBatchDecrease,
  postStockIncrease,
  type AisleRecord,
  type BranchRecord,
  type CategoryRecord,
  type BulkPriceRequest,
  type FetchItemsOpts,
  type ItemSummaryRecord,
  type PriceStatusCounts,
  type PriceStatusFilter,
  type ItemTypeRecord,
  type LowStockProductPoint,
  type SupplierRecord,
} from "@/lib/api";
import {
  formatProductNameForCatalog,
  joinProductNameParts,
} from "@/lib/catalog-display";
import {
  canEditStockLevels,
  canViewStockLevels,
  inventoryHubActionsForUser,
} from "@/lib/inventory-access";
import { hasPermission, Permission } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { ColumnResizeHandle } from "@/lib/column-resize-handle";
import { BulkPriceEditor } from "@/app/(dashboard)/products/_components/BulkPriceEditor";
import { PriceCleanupBar } from "@/app/(dashboard)/products/_components/PriceCleanupBar";
import { PackagePriceDialog } from "@/components/pricing/package-price-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  PHONE_BOTTOM_SHEET,
} from "@/components/ui/dialog";
import { useFullCountProgress } from "@/hooks/use-full-count-progress";
import { FullCountBanner } from "./full-count-banner";
import { StockActionHub } from "./stock-action-hub";
import { StockFilterBar } from "./stock-filter-bar";
import { StockFilterMenu } from "./stock-filter-menu";
import {
  describeStockFilter,
  stockStatusOption,
  type StockStatusFilter,
} from "./stock-status-filters";
import sheetStyles from "./stock-table-columns.module.css";
import {
  STOCK_COL_CSS_VARS,
  STOCK_COLUMN_LABELS,
  STOCK_COLUMN_ORDER,
  type StockResizableCol,
} from "./stock-column-widths";
import { useStockColumnWidths } from "./use-stock-column-widths";
import { StockPriceListDownload } from "./stock-price-list-download";
import {
  lockSheetPanAxis,
  sentinelIsNearEnd,
  stockPageHasMore,
} from "./stock-levels-paging";
import { kioskPlaceholderWashClass } from "@/components/cashier/kiosk-listing-styles";
import { posTileThumbUrl } from "@/lib/pos-tile-thumb";
import {
  SalesPeriodChip,
  salesSurface,
} from "@/components/sales/sales-surface";
import themeStyles from "./stock-board-theme.module.css";

const PAGE_SIZE = 50;

/** Stop requesting pages when the server keeps returning rows we already have. */
const EMPTY_PAGE_LIMIT = 3;

/**
 * Nearest ancestor that actually scrolls vertically. The stock table sets
 * overflow-x, which makes it a scroll container too — skip boxes that only
 * overflow horizontally so paging follows the dashboard main.
 */
function verticalScrollParent(node: HTMLElement | null): HTMLElement | null {
  let el = node?.parentElement ?? null;
  while (el && el !== document.body) {
    const overflowY = getComputedStyle(el).overflowY;
    const scrollsY =
      overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay";
    if (scrollsY && el.scrollHeight > el.clientHeight + 8) return el;
    el = el.parentElement;
  }
  return null;
}

/** Sort keys shown in the stock toolbar / column headers. */
type StockSortKey =
  | "attention"
  | "name"
  | "sell"
  | "buy"
  | "profit"
  | "margin";

type StockSortDir = "asc" | "desc";

type CatalogListSort = NonNullable<FetchItemsOpts["listSort"]>;

const STOCK_SORT_LABELS: Record<StockSortKey, string> = {
  attention: "Attention",
  name: "Name A–Z",
  sell: "Sell price",
  buy: "Buy price",
  profit: "Most profitable",
  margin: "Best margin",
};

const STOCK_SORT_MENU_KEYS = [
  "attention",
  "name",
  "sell",
  "buy",
  "profit",
  "margin",
] as const satisfies readonly StockSortKey[];

/** Columns that map to a server `listSort` (click toggles asc/desc). */
type StockSortableCol = "name" | "buy" | "sell";

function toCatalogListSort(
  key: StockSortKey,
  dir: StockSortDir,
): CatalogListSort | undefined {
  switch (key) {
    case "name":
      return dir === "desc" ? "NAME_DESC" : "NAME_ASC";
    case "sell":
      return dir === "desc" ? "SELL_DESC" : "SELL_ASC";
    case "buy":
      return dir === "desc" ? "BUY_DESC" : "BUY_ASC";
    case "profit":
      return dir === "asc" ? "PROFIT_ASC" : "PROFIT_DESC";
    case "margin":
      return dir === "asc" ? "MARGIN_ASC" : "MARGIN_DESC";
    case "attention":
    default:
      // Attention is applied client-side on the loaded page; fetch A→Z.
      return "NAME_ASC";
  }
}

function defaultDirForSortKey(key: StockSortKey): StockSortDir {
  switch (key) {
    case "sell":
    case "buy":
    case "profit":
    case "margin":
      return "desc";
    default:
      return "asc";
  }
}

function sortMenuLabel(key: StockSortKey, dir: StockSortDir): string {
  switch (key) {
    case "sell":
      return dir === "asc" ? "Cheapest sell" : "Highest sell";
    case "buy":
      return dir === "asc" ? "Cheapest buy" : "Highest buy";
    case "profit":
      return dir === "asc" ? "Least profitable" : "Most profitable";
    case "margin":
      return dir === "asc" ? "Thinnest margin" : "Best margin";
    case "name":
      return dir === "desc" ? "Name Z–A" : "Name A–Z";
    default:
      return STOCK_SORT_LABELS[key];
  }
}

/** Section of the row editor a tap should focus. */
type StockEditFocus = "stock" | "buy" | "sell" | "catalog";

type StockRow = {
  id: string;
  name: string;
  /** Parent / family product title when this row is a variant. */
  familyName: string | null;
  /** Option / size / variant label. */
  variantName: string | null;
  /** Parent item id when this row is a variant SKU. */
  variantOfItemId: string | null;
  sku: string;
  barcode: string;
  brand: string;
  stock: number;
  reorderLevel: number | null;
  categoryId: string | null;
  categoryName: string | null;
  /** Department / item type. */
  itemTypeId: string | null;
  departmentName: string | null;
  /** Shelf zone / aisle. */
  aisleId: string | null;
  shelfName: string | null;
  /** Catalog shelf / sell price (bundle price). */
  sellPrice: number | null;
  /** Reference buying / cost price. */
  buyPrice: number | null;
  /** Package variants hold stock on a parent SKU, so inline editing is disabled. */
  editable: boolean;
  thumbnailUrl: string | null;
};

function toNum(n: number | string | null | undefined): number | null {
  if (n == null || n === "") return null;
  const v = typeof n === "number" ? n : Number(n);
  return Number.isFinite(v) ? v : null;
}

function fmtMoney(n: number | null, currency: string): string {
  if (n == null) return "—";
  try {
    return n.toLocaleString(undefined, {
      style: "currency",
      currency,
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    });
  } catch {
    return n.toFixed(2);
  }
}

function compareText(
  a: string | null | undefined,
  b: string | null | undefined,
): number {
  const left = (a ?? "").trim();
  const right = (b ?? "").trim();
  if (!left && !right) return 0;
  if (!left) return 1;
  if (!right) return -1;
  return left.localeCompare(right, undefined, {
    numeric: true,
    sensitivity: "base",
  });
}

/** Page-local attention order when the server returned NAME_ASC. */
function sortAttentionRows(list: StockRow[]): StockRow[] {
  const next = [...list];
  next.sort((a, b) => {
    const aOut = isOutOfStock(a.stock);
    const bOut = isOutOfStock(b.stock);
    if (aOut !== bOut) return aOut ? -1 : 1;
    const aLow = isLowStock(a.stock, a.reorderLevel);
    const bLow = isLowStock(b.stock, b.reorderLevel);
    if (aLow !== bLow) return aLow ? -1 : 1;
    return a.stock - b.stock || compareText(a.name, b.name);
  });
  return next;
}

function displayItemName(item: ItemSummaryRecord): string {
  // API `name` is already ProductDisplayName.forVariant — do not re-join with variant/size.
  return item.name?.trim() || item.sku?.trim() || "Unnamed item";
}

function familyNameFromItem(item: ItemSummaryRecord): string | null {
  return (
    item.parentName?.trim() ||
    item.name?.trim() ||
    null
  );
}

function variantNameFromItem(item: ItemSummaryRecord): string | null {
  return item.variantName?.trim() || item.size?.trim() || null;
}

function mapItemToStockRow(
  item: ItemSummaryRecord,
  reorderByItemId: Map<string, number>,
  categoryByItemId: Map<string, string>,
): StockRow {
  const stock = toNum(item.stockQty) ?? 0;
  return {
    id: item.id,
    name: displayItemName(item),
    familyName: familyNameFromItem(item),
    variantName: variantNameFromItem(item),
    variantOfItemId: item.variantOfItemId?.trim() || null,
    sku: item.sku?.trim() || "",
    barcode: item.barcode?.trim() || "",
    brand: item.brand?.trim() || "",
    stock,
    reorderLevel: reorderByItemId.get(item.id) ?? null,
    categoryId: item.categoryId ?? null,
    categoryName:
      item.categoryName?.trim() ||
      categoryByItemId.get(item.id) ||
      null,
    itemTypeId: item.itemTypeId?.trim() || null,
    departmentName: null,
    aisleId: item.aisleId?.trim() || null,
    shelfName: item.aisleName?.trim() || item.aisleCode?.trim() || null,
    sellPrice: toNum(item.bundlePrice),
    buyPrice: toNum(item.buyingPrice),
    editable: !item.packageVariant,
    thumbnailUrl: itemListThumbnailUrl(item),
  };
}

function composeStockDisplayName(
  familyName: string | null,
  variantName: string | null,
  fallback: string,
): string {
  const base = familyName?.trim() || fallback.trim() || "Unnamed item";
  const suffix = variantName?.trim();
  return joinProductNameParts(base, suffix) || base;
}

/** Sell below buy = margin loss (both prices set). */
function isPriceLoss(
  buyPrice: number | null,
  sellPrice: number | null,
): boolean {
  return buyPrice != null && sellPrice != null && sellPrice < buyPrice;
}

function parseMoneyInput(raw: string): number | null | undefined {
  const t = raw.trim().replace(/,/g, "");
  if (t === "") return null;
  const n = Number(t);
  if (!Number.isFinite(n) || n < 0) return undefined;
  return n;
}

function priceInputValue(n: number | null): string {
  return n == null ? "" : String(n);
}

/** Hide native number spinners so − / + steppers stay usable for large qtys. */
const stockNumberNoSpinner = cn(
  "[appearance:textfield]",
  "[&::-webkit-inner-spin-button]:appearance-none",
  "[&::-webkit-outer-spin-button]:appearance-none",
);

const stockTool = cn(
  "h-7 rounded-xl border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white",
  "px-2 text-[11px] tracking-[-0.01em] text-[var(--order-ink,#15231f)]",
  "placeholder:text-[color-mix(in_srgb,var(--order-ink,#15231f)_38%,transparent)]",
  "caret-[var(--pos-primary,#0f766e)]",
  "selection:bg-[color-mix(in_srgb,var(--pos-primary,#0f766e)_18%,transparent)]",
  "transition-[border-color] duration-150",
  "focus-visible:border-[var(--pos-primary,#0f766e)] focus-visible:outline-none",
  "disabled:cursor-not-allowed disabled:opacity-50",
);

const stockCell = cn(
  "border-b border-[color-mix(in_srgb,var(--order-ink,#15231f)_7%,transparent)] px-2.5 py-[0.4rem] align-middle",
);

const stockHeadCell = cn(
  "sticky top-0 z-[1] whitespace-nowrap bg-white px-2.5 py-1.5 text-left",
  "text-[10px] font-semibold uppercase tracking-[0.12em]",
  "text-[color-mix(in_srgb,var(--order-ink,#15231f)_50%,transparent)]",
  "shadow-[inset_0_-1px_0_0_color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)]",
);

function StockSortHeader({
  col,
  label,
  sortKey,
  sortDir,
  onSort,
  align = "left",
  resizeHandle,
}: {
  col: StockSortableCol;
  label: string;
  sortKey: StockSortKey;
  sortDir: StockSortDir;
  onSort: (col: StockSortableCol) => void;
  align?: "left" | "right";
  resizeHandle: ReactNode;
}) {
  const active = sortKey === col;
  return (
    <th
      className={cn(
        stockHeadCell,
        "group/stock-col",
        align === "right" && "text-right",
      )}
    >
      <button
        type="button"
        onClick={() => onSort(col)}
        className={cn(
          "inline-flex max-w-full items-center gap-0.5 rounded-none",
          align === "right" && "flex-row-reverse",
          "transition-colors hover:text-[var(--order-ink,#15231f)]",
          "focus-visible:outline-none focus-visible:text-[var(--pos-primary,#0f766e)]",
          active && "text-[var(--order-ink,#15231f)]",
        )}
        aria-label={`Sort by ${label}`}
      >
        <span className="truncate">{label}</span>
        {active ? (
          sortDir === "asc" ? (
            <ArrowUp className="size-2.5 shrink-0 opacity-70" aria-hidden />
          ) : (
            <ArrowDown className="size-2.5 shrink-0 opacity-70" aria-hidden />
          )
        ) : (
          <ArrowUpDown
            className="size-2.5 shrink-0 opacity-0 transition-opacity group-hover/stock-col:opacity-40"
            aria-hidden
          />
        )}
      </button>
      {resizeHandle}
    </th>
  );
}

/** Drag handle on the right edge of a stock table header cell. */
const stockColResizeHandleClass = cn(
  "absolute inset-y-0 -right-1.5 z-20 w-3 cursor-col-resize touch-none",
  "opacity-0 transition-opacity duration-75",
  "hover:opacity-100 group-hover/stock-col:opacity-100",
  "before:absolute before:inset-y-0 before:left-1/2 before:w-0.5 before:-translate-x-1/2",
  "before:bg-transparent hover:before:bg-[var(--pos-primary,#0f766e)]",
  "group-hover/stock-col:before:bg-[color-mix(in_srgb,var(--order-ink,#15231f)_22%,transparent)]",
  "active:before:bg-[var(--pos-primary,#0f766e)]",
  "focus-visible:opacity-100 focus-visible:outline-none",
  "focus-visible:before:bg-[var(--pos-primary,#0f766e)]",
);

const stockMute =
  "text-[color-mix(in_srgb,var(--order-ink,#15231f)_50%,transparent)]";

const stockInk = "text-[var(--order-ink,#15231f)]";

const stockHair =
  "border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)]";

/**
 * Sideways pan only. overflow-x:auto makes this a scrollport, and iPad Safari
 * then keeps the finger here — including a vertical swipe — so the page never
 * moves. touch-action: none stops Safari choosing this sheet as the scroller.
 * The touch handler pans the page vertically and the sheet horizontally.
 */
const stockTableScroll = cn(
  sheetStyles.shell,
  "hidden overflow-x-auto overflow-y-hidden overscroll-x-contain touch-none md:block",
);

function isOutOfStock(stock: number): boolean {
  return stock <= 0;
}

function isLowStock(stock: number, reorderLevel: number | null): boolean {
  if (isOutOfStock(stock)) return false;
  if (reorderLevel != null && reorderLevel > 0) return stock <= reorderLevel;
  return false;
}

function isInStock(stock: number, reorderLevel: number | null): boolean {
  return stock > 0 && !isLowStock(stock, reorderLevel);
}

function matchesStockStatus(
  row: StockRow,
  status: StockStatusFilter,
): boolean {
  switch (status) {
    case "in_stock":
      return isInStock(row.stock, row.reorderLevel);
    case "low":
      return isLowStock(row.stock, row.reorderLevel);
    case "out":
      return isOutOfStock(row.stock);
    case "loss":
      return isPriceLoss(row.buyPrice, row.sellPrice);
    case "poor_margin": {
      if (row.buyPrice == null || row.buyPrice <= 0) return false;
      if (row.sellPrice == null || row.sellPrice <= 0) return false;
      if (row.sellPrice < row.buyPrice) return false;
      const pct = ((row.sellPrice - row.buyPrice) / row.buyPrice) * 100;
      return pct < 15;
    }
    case "no_buy":
      return row.buyPrice == null || row.buyPrice <= 0;
    case "no_sell":
      return row.sellPrice == null || row.sellPrice <= 0;
    default:
      return true;
  }
}

function stockStatusFetchOpts(
  status: StockStatusFilter,
): Pick<
  FetchItemsOpts,
  | "zeroStock"
  | "lowStock"
  | "inStock"
  | "priceLoss"
  | "poorMargin"
  | "poorMarginMaxPct"
  | "noBuyingPrice"
  | "noPrice"
> {
  switch (status) {
    case "out":
      return { zeroStock: true };
    case "low":
      return { lowStock: true };
    case "in_stock":
      return { inStock: true };
    case "loss":
      return { priceLoss: true };
    case "poor_margin":
      return { poorMargin: true, poorMarginMaxPct: 15 };
    case "no_buy":
      return { noBuyingPrice: true };
    case "no_sell":
      return { noPrice: true };
    default:
      return {};
  }
}


type StockRowItemProps = {
  row: StockRow;
  currency: string;
  canWrite: boolean;
  canCatalogWrite: boolean;
  /** True while a catalog field on this row is being saved. */
  savingCatalog: boolean;
  /** Opens the row editor, optionally focused on a section. */
  onOpenEdit: (focus?: StockEditFocus) => void;
};

function stockStatusMeta(row: StockRow): {
  out: boolean;
  low: boolean;
  loss: boolean;
  label: string;
  className: string;
} {
  const out = isOutOfStock(row.stock);
  const low = isLowStock(row.stock, row.reorderLevel);
  const loss = isPriceLoss(row.buyPrice, row.sellPrice);
  const label = out ? "Out" : low ? "Low" : "OK";
  const className = out
    ? "bg-[var(--bs-bad-bg,#fef2f2)] text-[var(--bs-bad,#b91c1c)]"
    : low
      ? "bg-transparent text-[var(--bs-warn,#a16207)]"
      : "bg-transparent text-[var(--op-muted)]";
  return { out, low, loss, label, className };
}

const dialogField = cn(
  "h-11 w-full rounded-xl border bg-[var(--op-surface)] px-3 text-[15px] leading-none",
  "border-[color-mix(in_srgb,var(--order-ink,#15231f)_14%,transparent)]",
  "text-[var(--order-ink,#15231f)]",
  "placeholder:text-[color-mix(in_srgb,var(--order-ink,#15231f)_38%,transparent)]",
  "caret-[var(--pos-primary,#0f766e)]",
  "transition-colors duration-150",
  "focus-visible:border-[var(--pos-primary,#0f766e)] focus-visible:outline-none",
  "focus-visible:ring-2 focus-visible:ring-[var(--pos-primary,#0f766e)]",
  "disabled:cursor-not-allowed disabled:opacity-50",
);

const dialogStepBtn = cn(
  "inline-flex size-12 shrink-0 items-center justify-center rounded-xl border bg-[var(--op-surface)] transition-colors",
  "border-[color-mix(in_srgb,var(--order-ink,#15231f)_14%,transparent)]",
  "text-[var(--order-ink,#15231f)]",
  "active:scale-[0.96] active:bg-[color-mix(in_srgb,var(--pos-primary,#0f766e)_12%,var(--op-surface))]",
  "disabled:cursor-not-allowed disabled:opacity-40",
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--pos-primary,#0f766e)]",
);

const dialogLabel = cn(
  "mb-1 block text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--op-muted)]",
);

/** Compact tappable cell that opens the row editor. */
const stockCellButton = cn(
  "group/cell flex w-full items-center justify-between gap-1 px-2 py-1.5 text-left text-[12px] transition-colors duration-150",
  "hover:bg-[color-mix(in_srgb,var(--order-ink,#15231f)_4%,transparent)]",
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--pos-primary,#0f766e)]",
);

type StockMobileCardProps = {
  row: StockRow;
  currency: string;
  canWrite: boolean;
  canCatalogWrite: boolean;
  /** Opens the row editor, optionally focused on a section. */
  onOpenEdit: (focus?: StockEditFocus) => void;
};

/** Thumb-first stock row — the whole card opens the editor dialog. */
function StockMobileCard({
  row,
  currency,
  canWrite,
  canCatalogWrite,
  onOpenEdit,
}: StockMobileCardProps) {
  const { out, low, loss, label, className: statusClass } = stockStatusMeta(row);
  const metaBits = [row.shelfName, row.barcode || row.sku].filter(Boolean);
  const canEditStock = canWrite && row.editable;
  const canOpen = canEditStock || canCatalogWrite;

  const qtyTone = out
    ? "border-[var(--bs-bad-line,#fecaca)] bg-[var(--bs-bad-bg,#fef2f2)] text-[var(--bs-bad,#b91c1c)]"
    : low
      ? "border-[var(--bs-warn-line,#fde68a)] bg-[var(--bs-warn-bg,#fffbeb)] text-[var(--bs-warn,#a16207)]"
      : "border-[var(--bs-accent-line,#a7f3d0)] bg-[var(--bs-accent-soft,#ecfdf5)] text-[var(--op-ink)]";

  return (
    <article
      className={cn(
        "transition-colors",
        loss ? "bg-[var(--bs-warn-bg,#fffbeb)]" : "bg-[var(--op-surface)]",
      )}
    >
      <button
        type="button"
        onClick={
          canOpen
            ? () => onOpenEdit(canEditStock ? "stock" : "catalog")
            : undefined
        }
        disabled={!canOpen}
        className={cn(
          "flex w-full items-center gap-3 px-3.5 py-3 text-left transition-colors",
          canOpen &&
            "active:bg-[color-mix(in_srgb,var(--pos-primary,#0f766e)_7%,var(--op-surface))]",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--pos-primary,#0f766e)]",
          "disabled:cursor-default",
        )}
        aria-label={canOpen ? `Edit ${row.name}` : row.name}
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-2">
            <p
              className={cn(
                "min-w-0 flex-1 text-[15px] font-semibold leading-snug tracking-[-0.015em]",
                stockInk,
              )}
            >
              {row.name}
            </p>
            <span
              className={cn(
                "mt-0.5 inline-flex shrink-0 items-center justify-center rounded-full px-2 py-0.5 text-[11px] font-semibold tracking-[-0.01em]",
                statusClass,
              )}
            >
              {label}
            </span>
          </div>
          {metaBits.length > 0 ? (
            <p
              className={cn(
                "mt-1 truncate text-[12px] tabular-nums",
                stockMute,
              )}
            >
              {metaBits.join(" · ")}
            </p>
          ) : null}
          <p className={cn("mt-1 text-[12px] tabular-nums", stockMute)}>
            Sell{" "}
            <span className={cn("font-semibold", stockInk)}>
              {fmtMoney(row.sellPrice, currency)}
            </span>
            {row.buyPrice != null ? (
              <>
                <span className="mx-1.5 opacity-40">·</span>
                Buy{" "}
                <span className={cn("font-semibold", stockInk)}>
                  {fmtMoney(row.buyPrice, currency)}
                </span>
              </>
            ) : null}
            {loss ? (
              <span className="ml-1.5 font-semibold text-[var(--bs-warn,#a16207)]">
                Loss
              </span>
            ) : null}
          </p>
          {!row.editable ? (
            <p className={cn("mt-1 text-[12px]", stockMute)}>
              Stock on parent SKU
            </p>
          ) : null}
        </div>

        <div
          className={cn(
            "flex min-h-[3.75rem] min-w-[5.25rem] shrink-0 flex-col items-center justify-center gap-1 rounded-2xl border px-2.5",
            qtyTone,
          )}
        >
          <span className="font-heading text-[1.7rem] font-semibold tabular-nums leading-none tracking-[-0.02em]">
            {row.stock.toLocaleString("en-KE")}
          </span>
          <span
            className={cn(
              "text-[10px] font-semibold uppercase tracking-[0.08em]",
              canOpen ? "text-[var(--pos-primary,#0f766e)]" : "opacity-60",
            )}
          >
            {canEditStock ? "Tap to edit" : canOpen ? "Edit" : "Qty"}
          </span>
        </div>
      </button>
    </article>
  );
}

type StockDisplayMode = "list" | "grid";

function StockDisplayToggle({
  value,
  onChange,
  size,
}: {
  value: StockDisplayMode;
  onChange: (next: StockDisplayMode) => void;
  size: "touch" | "compact";
}) {
  const touch = size === "touch";
  const option = (mode: StockDisplayMode, label: string, icon: ReactNode) => {
    const selected = value === mode;
    return (
      <button
        type="button"
        aria-pressed={selected}
        aria-label={label}
        onClick={() => onChange(mode)}
        className={cn(
          "inline-flex items-center justify-center transition-colors",
          touch ? "h-12 w-11" : "size-7",
          selected
            ? "bg-[var(--order-ink,#15231f)] text-[var(--op-bg,#f4f6f0)]"
            : cn(stockInk, "hover:bg-[color-mix(in_srgb,var(--order-ink,#15231f)_6%,transparent)]"),
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--pos-primary,#0f766e)]",
        )}
      >
        {icon}
      </button>
    );
  };
  return (
    <div
      role="group"
      aria-label="Stock display"
      className={cn(
        "inline-flex shrink-0 overflow-hidden rounded-xl border bg-[var(--op-surface)]",
        stockHair,
      )}
    >
      {option("list", "List", <LayoutList className={touch ? "size-4" : "size-3.5"} aria-hidden />)}
      {option("grid", "Grid", <LayoutGrid className={touch ? "size-4" : "size-3.5"} aria-hidden />)}
    </div>
  );
}

/** Cashier-style product tile: photo, name, sell price, on-hand qty. */
function StockGridCard({
  row,
  currency,
  canWrite,
  canCatalogWrite,
  onOpenEdit,
}: StockMobileCardProps) {
  const [photoFailed, setPhotoFailed] = useState(false);
  const { out, low, loss } = stockStatusMeta(row);
  const canEditStock = canWrite && row.editable;
  const canOpen = canEditStock || canCatalogWrite;
  const thumb = photoFailed ? null : posTileThumbUrl(row.name, row.thumbnailUrl);
  const qty = row.stock.toLocaleString("en-KE");

  return (
    <button
      type="button"
      onClick={
        canOpen
          ? () => onOpenEdit(canEditStock ? "stock" : "catalog")
          : undefined
      }
      disabled={!canOpen}
      className={cn(
        "group flex h-full min-w-0 flex-col overflow-hidden rounded-none border text-left transition-colors",
        "border-[color-mix(in_srgb,var(--order-ink,#15231f)_10%,transparent)] bg-[var(--op-surface)]",
        "hover:border-[color-mix(in_srgb,var(--order-ink,#15231f)_22%,transparent)]",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--pos-primary,#0f766e)]",
        "disabled:cursor-default",
        out && "opacity-70",
        loss && "bg-[var(--bs-warn-bg,#fffbeb)]",
      )}
      aria-label={
        canOpen
          ? `Edit ${row.name}, ${qty} in stock, sell ${fmtMoney(row.sellPrice, currency)}`
          : `${row.name}, ${qty} in stock`
      }
    >
      <span
        className={cn(
          "relative block aspect-[4/3] w-full shrink-0 border-b border-[color-mix(in_srgb,var(--order-ink,#15231f)_8%,transparent)]",
          "bg-[color-mix(in_srgb,var(--op-bg,#f4f6f0)_70%,var(--op-surface))]",
        )}
      >
        {thumb ? (
          <img
            src={thumb}
            alt=""
            loading="lazy"
            decoding="async"
            onError={() => setPhotoFailed(true)}
            className="absolute inset-0 size-full object-contain p-1.5 motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-[1.04]"
          />
        ) : (
          <span
            className={cn(
              "flex size-full items-center justify-center bg-gradient-to-br",
              kioskPlaceholderWashClass(row.name),
            )}
            aria-hidden
          >
            <Package className="size-7 opacity-55" strokeWidth={1.5} />
          </span>
        )}
        <span
          className={cn(
            "absolute right-1.5 top-1.5 z-[1] inline-flex h-5 min-w-5 items-center justify-center px-1.5 text-[10px] font-semibold tabular-nums",
            out
              ? "bg-[var(--bs-bad,#c62835)] text-white"
              : low
                ? "bg-[var(--bs-warn,#a66a00)] text-white"
                : "bg-[#121A16] text-[#F4F1EA]",
          )}
        >
          {qty}
        </span>
        {out || low ? (
          <span
            className={cn(
              "absolute bottom-1.5 left-1.5 z-[1] px-1 py-px text-[8px] font-semibold uppercase tracking-wide",
              out
                ? "bg-[var(--order-ink,#15231f)] text-[var(--op-bg,#f4f6f0)]"
                : "bg-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,var(--op-surface))] text-[var(--order-ink,#15231f)]",
            )}
          >
            {out ? "Out" : "Low"}
          </span>
        ) : null}
      </span>
      <span className="flex min-h-[4.25rem] flex-1 flex-col justify-center gap-0.5 px-2 pb-2 pt-1.5">
        <span
          className={cn(
            "line-clamp-2 text-left text-[12px] font-semibold leading-snug sm:text-[13px]",
            stockInk,
          )}
        >
          {row.name}
        </span>
        {row.shelfName || row.categoryName ? (
          <span className={cn("truncate text-[10px]", stockMute)}>
            {[row.shelfName, row.categoryName].filter(Boolean).join(" · ")}
          </span>
        ) : null}
        <span className="flex items-baseline justify-between gap-1">
          <span className={cn("truncate font-mono text-[12px] font-semibold tabular-nums", stockInk)}>
            {fmtMoney(row.sellPrice, currency)}
          </span>
          {loss ? (
            <span className="shrink-0 text-[9px] font-semibold uppercase tracking-[0.06em] text-[var(--bs-warn,#a16207)]">
              Loss
            </span>
          ) : row.buyPrice != null ? (
            <span className={cn("shrink-0 text-[10px] tabular-nums", stockMute)}>
              {fmtMoney(row.buyPrice, currency)}
            </span>
          ) : null}
        </span>
      </span>
    </button>
  );
}

function StockRowItem({
  row,
  currency,
  canWrite,
  canCatalogWrite,
  savingCatalog,
  onOpenEdit,
}: StockRowItemProps) {
  const {
    out,
    low,
    loss,
    label: statusLabel,
    className: statusClass,
  } = stockStatusMeta(row);
  const canEditQty = canWrite && row.editable;

  const textCell = (value: string | null, label: string) =>
    canCatalogWrite ? (
      <button
        type="button"
        onClick={() => onOpenEdit("catalog")}
        disabled={savingCatalog}
        className={cn(
          stockCellButton,
          stockMute,
          "hover:text-[var(--order-ink,#15231f)]",
        )}
        aria-label={label}
      >
        <span className="truncate">{value?.trim() ? value : "—"}</span>
        <Pencil
          className="size-2.5 shrink-0 opacity-40 group-hover/cell:opacity-80"
          aria-hidden
        />
      </button>
    ) : (
      <span
        className={cn("block truncate px-2 py-1.5 text-[12px]", stockMute)}
      >
        {value?.trim() ? value : "—"}
      </span>
    );

  const moneyCell = (
    value: number | null,
    label: string,
    focus: StockEditFocus,
  ) =>
    canCatalogWrite ? (
      <button
        type="button"
        onClick={() => onOpenEdit(focus)}
        disabled={savingCatalog}
        className={cn(
          stockCellButton,
          "justify-end gap-1 tabular-nums",
          loss ? "font-semibold text-[var(--bs-warn,#a16207)]" : stockInk,
        )}
        aria-label={label}
      >
        <span>{fmtMoney(value, currency)}</span>
        <Pencil
          className="size-2.5 shrink-0 opacity-40 group-hover/cell:opacity-80"
          aria-hidden
        />
      </button>
    ) : (
      <span
        className={cn(
          "block px-2 py-1.5 text-right text-[12px] tabular-nums",
          loss ? "font-semibold text-[var(--bs-warn,#a16207)]" : stockInk,
        )}
      >
        {fmtMoney(value, currency)}
      </span>
    );

  return (
    <tr
      className={cn(
        "transition-colors duration-150",
        "hover:bg-[color-mix(in_srgb,var(--order-ink,#15231f)_3%,transparent)]",
        loss && "bg-[var(--bs-warn-bg,#fffbeb)]",
      )}
    >
      <td className={stockCell}>
        <Link
          href={`${APP_ROUTES.products}?search=${encodeURIComponent(row.name)}`}
          className={cn(
            "block truncate text-[12.5px] font-medium tracking-[-0.01em]",
            stockInk,
            "underline-offset-2 hover:text-[var(--pos-primary,#0f766e)] hover:underline",
          )}
        >
          {row.name}
        </Link>
        {row.barcode ? (
          <span
            className={cn(
              "mt-0.5 block truncate text-[10px] tabular-nums",
              stockMute,
            )}
          >
            {row.barcode}
          </span>
        ) : null}
      </td>
      <td className={cn(stockCell, "p-0")}>
        {textCell(row.familyName, `Family name for ${row.name}`)}
      </td>
      <td className={cn(stockCell, "p-0")}>
        {textCell(row.variantName, `Variant name for ${row.name}`)}
      </td>
      <td className={cn(stockCell, "p-0")}>
        {textCell(row.categoryName, `Category for ${row.name}`)}
      </td>
      <td className={cn(stockCell, "p-0")}>
        {textCell(row.shelfName, `Shelf for ${row.name}`)}
      </td>
      <td className={cn(stockCell, "p-1")}>
        {canEditQty ? (
          <button
            type="button"
            onClick={() => onOpenEdit("stock")}
            className={cn(
              "group flex w-full flex-col items-end gap-0.5 rounded-md border px-2 py-1 text-right transition-colors",
              out || low
                ? "border-[var(--bs-bad-line,#fecaca)] bg-[var(--bs-bad-bg,#fef2f2)]"
                : cn(
                    stockHair,
                    "bg-[color-mix(in_srgb,var(--pos-primary,#0f766e)_6%,var(--op-surface))]",
                    "hover:border-[color-mix(in_srgb,var(--pos-primary,#0f766e)_35%,transparent)]",
                    "hover:bg-[color-mix(in_srgb,var(--pos-primary,#0f766e)_11%,var(--op-surface))]",
                  ),
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--pos-primary,#0f766e)]",
            )}
            aria-label={`Set in-store qty for ${row.name}, currently ${row.stock}`}
          >
            <span
              className={cn(
                "text-[14px] font-semibold tabular-nums leading-none tracking-[-0.02em]",
                out || low ? "text-[var(--bs-bad,#b91c1c)]" : stockInk,
              )}
            >
              {row.stock.toLocaleString("en-KE")}
            </span>
            <span className="inline-flex items-center gap-0.5 text-[9px] font-semibold uppercase tracking-[0.06em] text-[var(--pos-primary,#0f766e)]">
              <Pencil className="size-2.5 opacity-80" aria-hidden />
              Tap to set
            </span>
          </button>
        ) : (
          <span
            className={cn(
              "block px-2 py-1.5 text-right text-[12px] tabular-nums",
              out || low
                ? "font-semibold text-[var(--bs-bad,#b91c1c)]"
                : stockInk,
            )}
          >
            {row.stock.toLocaleString("en-KE")}
          </span>
        )}
      </td>
      <td className={cn(stockCell, "p-0")}>
        {moneyCell(row.buyPrice, `Buy price for ${row.name}`, "buy")}
      </td>
      <td className={cn(stockCell, "p-0")}>
        {moneyCell(row.sellPrice, `Sell price for ${row.name}`, "sell")}
      </td>
      <td className={stockCell}>
        <span
          className={cn(
            "inline-flex min-w-[2.25rem] items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-semibold tracking-[-0.02em]",
            statusClass,
          )}
        >
          {statusLabel}
        </span>
      </td>
      <td className={cn(stockCell, "p-1 text-right")}>
        {canEditQty ? (
          <button
            type="button"
            onClick={() => onOpenEdit("stock")}
            className={cn(
              "inline-flex h-8 items-center justify-center gap-1 rounded-md border px-2.5 text-[11px] font-semibold transition-colors",
              stockHair,
              "bg-white text-[var(--pos-primary,#0f766e)]",
              "hover:bg-[color-mix(in_srgb,var(--pos-primary,#0f766e)_8%,var(--op-surface))]",
            )}
            aria-label={`Edit ${row.name}`}
          >
            <Pencil className="size-3" aria-hidden />
            Edit
          </button>
        ) : canCatalogWrite ? (
          <button
            type="button"
            onClick={() => onOpenEdit("catalog")}
            className={cn(
              "inline-flex h-8 items-center justify-center gap-1 rounded-md border px-2.5 text-[11px] font-semibold transition-colors",
              stockHair,
              "bg-white text-[var(--pos-primary,#0f766e)]",
              "hover:bg-[color-mix(in_srgb,var(--pos-primary,#0f766e)_8%,var(--op-surface))]",
            )}
            aria-label={`Edit ${row.name}`}
          >
            <Pencil className="size-3" aria-hidden />
            Edit
          </button>
        ) : !row.editable ? (
          <span
            className={cn("block px-2 text-[10px]", stockMute)}
            title="Stock lives on the parent SKU"
          >
            Parent
          </span>
        ) : (
          <span className={cn("block px-2 text-[10px]", stockMute)}>—</span>
        )}
      </td>
    </tr>
  );
}

type StockRowDialogProps = {
  row: StockRow | null;
  open: boolean;
  focus: StockEditFocus;
  theme: "light" | "dark";
  currency: string;
  canWrite: boolean;
  canCatalogWrite: boolean;
  categories: CategoryRecord[];
  itemTypes: ItemTypeRecord[];
  aisles: AisleRecord[];
  editQty: string;
  editCost: string;
  savingStock: boolean;
  savingCatalog: boolean;
  onEditQtyChange: (value: string) => void;
  onEditCostChange: (value: string) => void;
  onOpenChange: (open: boolean) => void;
  onSaveStock: () => void;
  onSaveFamily: (value: string) => void;
  onSaveVariant: (value: string) => void;
  onSaveCategory: (categoryId: string) => void;
  onSaveDepartment: (itemTypeId: string) => void;
  onSaveShelf: (aisleId: string) => void;
  onSaveBuyPrice: (value: string) => void;
  onSaveSellPrice: (value: string) => void;
  onOpenPackage: (kind: "buyPrice" | "editCost") => void;
};

/**
 * One dialog for every row action: shelf quantity, sell/buy price and catalog
 * fields. Tapping a cell in the board opens it focused on that section.
 */
function StockRowDialog({
  row,
  open,
  focus,
  theme,
  currency,
  canWrite,
  canCatalogWrite,
  categories,
  itemTypes,
  aisles,
  editQty,
  editCost,
  savingStock,
  savingCatalog,
  onEditQtyChange,
  onEditCostChange,
  onOpenChange,
  onSaveStock,
  onSaveFamily,
  onSaveVariant,
  onSaveCategory,
  onSaveDepartment,
  onSaveShelf,
  onSaveBuyPrice,
  onSaveSellPrice,
  onOpenPackage,
}: StockRowDialogProps) {
  const stockInputRef = useRef<HTMLInputElement>(null);
  const buyInputRef = useRef<HTMLInputElement>(null);
  const sellInputRef = useRef<HTMLInputElement>(null);
  const familyInputRef = useRef<HTMLInputElement>(null);

  const target = Number(editQty.trim());
  const targetOk =
    editQty.trim() !== "" && Number.isFinite(target) && target >= 0;
  const delta =
    row && targetOk ? Math.round((target - row.stock) * 10000) / 10000 : 0;
  const showCost = row != null && targetOk && target > row.stock;
  const canEditStock = canWrite && row?.editable === true;
  const loss = row ? isPriceLoss(row.buyPrice, row.sellPrice) : false;
  const marginPct =
    row && row.buyPrice != null && row.sellPrice != null && row.sellPrice > 0
      ? ((row.sellPrice - row.buyPrice) / row.sellPrice) * 100
      : null;

  const bumpQty = (step: number) => {
    if (!row) return;
    const current = Number(editQty.trim());
    const base = Number.isFinite(current) ? current : row.stock;
    const next = Math.max(0, Math.round((base + step) * 10000) / 10000);
    onEditQtyChange(String(next));
  };

  return (
    <Dialog open={open && row != null} onOpenChange={onOpenChange}>
      <DialogContent
        side="center"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          const el =
            (focus === "sell" ? sellInputRef.current : null) ??
            (focus === "buy" ? buyInputRef.current : null) ??
            (focus === "catalog" ? familyInputRef.current : null) ??
            stockInputRef.current ??
            sellInputRef.current ??
            buyInputRef.current ??
            familyInputRef.current;
          if (el) {
            el.focus();
            el.select?.();
          }
        }}
        className={cn(
          "max-h-[min(90dvh,46rem)] max-w-lg !gap-0 !p-0",
          PHONE_BOTTOM_SHEET,
          theme === "light" ? themeStyles.themeLight : themeStyles.themeDark,
        )}
      >
        {row ? (
          <>
            <div className="shrink-0 border-b border-[var(--op-rule)] px-5 pb-3 pt-4 pr-12">
              <DialogTitle
                className="text-[19px] font-semibold leading-tight tracking-[-0.015em]"
                style={{ fontFamily: "inherit" }}
              >
                {row.name}
              </DialogTitle>
              <DialogDescription className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px]">
                <span>
                  Sell{" "}
                  <span className="font-semibold text-[var(--op-ink)]">
                    {fmtMoney(row.sellPrice, currency)}
                  </span>
                </span>
                <span className="opacity-40">·</span>
                <span>
                  Buy{" "}
                  <span className="font-semibold text-[var(--op-ink)]">
                    {fmtMoney(row.buyPrice, currency)}
                  </span>
                </span>
                {marginPct != null ? (
                  <>
                    <span className="opacity-40">·</span>
                    <span
                      className={cn(
                        "font-semibold",
                        loss
                          ? "text-[var(--bs-bad,#b91c1c)]"
                          : "text-[var(--bs-good,#15803d)]",
                      )}
                    >
                      {marginPct.toFixed(0)}% margin
                    </span>
                  </>
                ) : null}
              </DialogDescription>
            </div>

            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
              {canEditStock ? (
                <DialogSection
                  title="On the shelf"
                  hint={`system ${row.stock.toLocaleString("en-KE")}`}
                >
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => bumpQty(-1)}
                      disabled={savingStock || (targetOk && target <= 0)}
                      className={dialogStepBtn}
                      aria-label="Decrease by 1"
                    >
                      <Minus className="size-5" strokeWidth={2.25} aria-hidden />
                    </button>
                    <label className="min-w-0 flex-1">
                      <span className="sr-only">On shelf now</span>
                      <input
                        ref={stockInputRef}
                        type="number"
                        inputMode="decimal"
                        min={0}
                        step="any"
                        value={editQty}
                        disabled={savingStock}
                        onChange={(e) => onEditQtyChange(e.target.value)}
                        onFocus={(e) => e.currentTarget.select()}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") onSaveStock();
                        }}
                        className={cn(
                          dialogField,
                          stockNumberNoSpinner,
                          "h-12 text-center text-[1.5rem] font-semibold tabular-nums",
                        )}
                        placeholder="0"
                        aria-label={`New stock for ${row.name}`}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => bumpQty(1)}
                      disabled={savingStock}
                      className={dialogStepBtn}
                      aria-label="Increase by 1"
                    >
                      <Plus className="size-5" strokeWidth={2.25} aria-hidden />
                    </button>
                  </div>

                  <p className="text-[12px] text-[var(--op-muted)]">
                    {targetOk && Math.abs(delta) >= 0.0001 ? (
                      <>
                        New total{" "}
                        <span className="font-semibold text-[var(--op-ink)]">
                          {target.toLocaleString("en-KE")}
                        </span>{" "}
                        <span
                          className={cn(
                            "font-semibold tabular-nums",
                            delta > 0
                              ? "text-[var(--bs-good,#15803d)]"
                              : "text-[var(--bs-bad,#b91c1c)]",
                          )}
                        >
                          ({delta > 0 ? "+" : ""}
                          {delta.toLocaleString("en-KE")})
                        </span>
                      </>
                    ) : (
                      "Type the count on the shelf."
                    )}
                  </p>

                  {showCost ? (
                    <label className="block">
                      <span className={dialogLabel}>
                        Unit cost for the +{delta.toLocaleString("en-KE")}
                        {row.buyPrice != null ? (
                          <span className="ml-1 font-normal normal-case tracking-normal">
                            (buy {fmtMoney(row.buyPrice, currency)})
                          </span>
                        ) : null}
                      </span>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          inputMode="decimal"
                          min={0}
                          step="any"
                          value={editCost}
                          disabled={savingStock}
                          onChange={(e) => onEditCostChange(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") onSaveStock();
                          }}
                          className={cn(
                            dialogField,
                            "min-w-0 flex-1 tabular-nums",
                          )}
                          placeholder="0"
                          aria-label={`Unit cost for ${row.name}`}
                        />
                        <button
                          type="button"
                          onClick={() => onOpenPackage("editCost")}
                          disabled={savingStock}
                          title={`Buy ${row.name} in a package`}
                          aria-label={`Buy ${row.name} in a package`}
                          className={dialogStepBtn}
                        >
                          <Package
                            className="size-5"
                            strokeWidth={2.1}
                            aria-hidden
                          />
                        </button>
                      </div>
                    </label>
                  ) : null}

                  <button
                    type="button"
                    onClick={onSaveStock}
                    disabled={
                      savingStock || !targetOk || Math.abs(delta) < 0.0001
                    }
                    className="inline-flex h-12 w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--pos-primary,#0f766e)] text-[15px] font-semibold text-[var(--bs-on-accent,#fff)] transition-[opacity,transform] active:scale-[0.99] active:opacity-90 disabled:opacity-40"
                  >
                    <Check className="size-5" aria-hidden />
                    {savingStock
                      ? "Saving…"
                      : targetOk && Math.abs(delta) >= 0.0001
                        ? `Save ${target.toLocaleString("en-KE")}`
                        : "Save stock"}
                  </button>
                </DialogSection>
              ) : (
                <DialogSection title="On the shelf">
                  <p className="text-[13px] text-[var(--op-muted)]">
                    {row.editable
                      ? "You need stock edit access to change this quantity."
                      : "Stock is managed on the parent SKU."}
                  </p>
                </DialogSection>
              )}

              {canCatalogWrite ? (
                <DialogSection
                  title="Pricing"
                  hint={loss ? "selling below buy" : undefined}
                >
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block">
                      <span className={dialogLabel}>
                        Buy price ({currency})
                      </span>
                      <div className="flex items-center gap-1.5">
                        <input
                          ref={buyInputRef}
                          key={`buy-${row.id}-${row.buyPrice ?? ""}`}
                          type="number"
                          inputMode="decimal"
                          min={0}
                          step="any"
                          defaultValue={priceInputValue(row.buyPrice)}
                          disabled={savingCatalog}
                          onBlur={(e) => onSaveBuyPrice(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") e.currentTarget.blur();
                            if (e.key === "Escape") {
                              e.currentTarget.value = priceInputValue(
                                row.buyPrice,
                              );
                              e.currentTarget.blur();
                            }
                          }}
                          className={cn(dialogField, "tabular-nums")}
                          placeholder="Buy"
                          aria-label={`Buy price for ${row.name}`}
                        />
                        <button
                          type="button"
                          onClick={() => onOpenPackage("buyPrice")}
                          disabled={savingCatalog}
                          title={`Buy ${row.name} in a package`}
                          aria-label={`Buy ${row.name} in a package`}
                          className={cn(dialogStepBtn, "size-11")}
                        >
                          <Package className="size-4" aria-hidden />
                        </button>
                      </div>
                    </label>
                    <label className="block">
                      <span className={dialogLabel}>
                        Sell price ({currency})
                      </span>
                      <input
                        ref={sellInputRef}
                        key={`sell-${row.id}-${row.sellPrice ?? ""}`}
                        type="number"
                        inputMode="decimal"
                        min={0}
                        step="any"
                        defaultValue={priceInputValue(row.sellPrice)}
                        disabled={savingCatalog}
                        onBlur={(e) => onSaveSellPrice(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") e.currentTarget.blur();
                          if (e.key === "Escape") {
                            e.currentTarget.value = priceInputValue(
                              row.sellPrice,
                            );
                            e.currentTarget.blur();
                          }
                        }}
                        className={cn(
                          dialogField,
                          "tabular-nums",
                          loss &&
                            "font-semibold text-[var(--bs-warn,#a16207)]",
                        )}
                        placeholder="Sell"
                        aria-label={`Sell price for ${row.name}`}
                      />
                    </label>
                  </div>
                  <p className="text-[11px] text-[var(--op-muted)]">
                    Saved when you leave a field.
                  </p>
                </DialogSection>
              ) : null}

              {canCatalogWrite ? (
                <DialogSection title="Catalog">
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <label className="block">
                      <span className={dialogLabel}>Family</span>
                      <input
                        ref={familyInputRef}
                        key={`family-${row.id}-${row.familyName ?? ""}`}
                        type="text"
                        defaultValue={row.familyName ?? ""}
                        disabled={savingCatalog}
                        onBlur={(e) => onSaveFamily(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") e.currentTarget.blur();
                          if (e.key === "Escape") {
                            e.currentTarget.value = row.familyName ?? "";
                            e.currentTarget.blur();
                          }
                        }}
                        className={dialogField}
                        placeholder="Family name"
                        aria-label={`Family name for ${row.name}`}
                      />
                    </label>
                    <label className="block">
                      <span className={dialogLabel}>Variant</span>
                      <input
                        key={`variant-${row.id}-${row.variantName ?? ""}`}
                        type="text"
                        defaultValue={row.variantName ?? ""}
                        disabled={savingCatalog}
                        onBlur={(e) => onSaveVariant(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") e.currentTarget.blur();
                          if (e.key === "Escape") {
                            e.currentTarget.value = row.variantName ?? "";
                            e.currentTarget.blur();
                          }
                        }}
                        className={dialogField}
                        placeholder="Variant"
                        aria-label={`Variant name for ${row.name}`}
                      />
                    </label>
                    <label className="block">
                      <span className={dialogLabel}>Category</span>
                      <select
                        value={row.categoryId ?? ""}
                        disabled={savingCatalog}
                        onChange={(e) => onSaveCategory(e.target.value)}
                        className={cn(dialogField, "cursor-pointer")}
                        aria-label={`Category for ${row.name}`}
                      >
                        <option value="">—</option>
                        {categories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block">
                      <span className={dialogLabel}>Department</span>
                      <select
                        value={row.itemTypeId ?? ""}
                        disabled={savingCatalog}
                        onChange={(e) => onSaveDepartment(e.target.value)}
                        className={cn(dialogField, "cursor-pointer")}
                        aria-label={`Department for ${row.name}`}
                      >
                        <option value="">—</option>
                        {itemTypes.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block sm:col-span-2">
                      <span className={dialogLabel}>Shelf</span>
                      <select
                        value={row.aisleId ?? ""}
                        disabled={savingCatalog}
                        onChange={(e) => onSaveShelf(e.target.value)}
                        className={cn(dialogField, "cursor-pointer")}
                        aria-label={`Shelf for ${row.name}`}
                      >
                        <option value="">—</option>
                        {aisles.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.code?.trim() ? `${a.code} · ${a.name}` : a.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                </DialogSection>
              ) : null}

              {!canCatalogWrite && !canEditStock ? (
                <p className="rounded-xl border border-[var(--op-rule)] bg-[var(--op-accent-soft)] px-3 py-2 text-[12px] text-[var(--op-muted)]">
                  View-only — ask an admin for stock or catalog edit access.
                </p>
              ) : null}
            </div>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function DialogSection({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--op-muted)]">
          {title}
        </h3>
        {hint ? (
          <span className="text-[11px] text-[var(--op-muted)]">· {hint}</span>
        ) : null}
      </div>
      {children}
    </section>
  );
}

function StockSkeletonBlock({ rows }: { rows: number }) {
  const bar =
    "animate-pulse rounded-sm bg-[color-mix(in_srgb,var(--order-ink,#15231f)_7%,transparent)]";
  return (
    <div aria-hidden>
      <div className="divide-y divide-[color-mix(in_srgb,var(--order-ink,#15231f)_8%,transparent)] md:hidden">
        {Array.from({ length: Math.min(rows, 6) }).map((_, i) => (
          <div
            key={i}
            className="flex items-start justify-between gap-3 px-3 py-3.5"
          >
            <div className="min-w-0 flex-1 space-y-2">
              <div className={cn(bar, "h-3.5 w-[70%]")} />
              <div className={cn(bar, "h-2.5 w-[45%]")} />
              <div className={cn(bar, "h-2.5 w-[55%]")} />
            </div>
            <div className={cn(bar, "h-12 w-[4.5rem] shrink-0 rounded-2xl")} />
          </div>
        ))}
      </div>

      <div className={cn(sheetStyles.shell, stockTableScroll)}>
        <table
          className="table-fixed border-collapse"
          style={{ width: "var(--stock-table-min-width)" }}
        >
          <colgroup>
            {STOCK_COLUMN_ORDER.map((col) => (
              <col
                key={col}
                style={{ width: `var(${STOCK_COL_CSS_VARS[col]})` }}
              />
            ))}
          </colgroup>
          <tbody>
            {Array.from({ length: rows }).map((_, i) => (
              <tr
                key={i}
                className="border-b border-[color-mix(in_srgb,var(--order-ink,#15231f)_7%,transparent)]"
              >
                <td className="px-2.5 py-2">
                  <div className={cn(bar, "h-3 w-[80%]")} />
                  <div className={cn(bar, "mt-1 h-2 w-[45%]")} />
                </td>
                <td className="px-2.5 py-2">
                  <div className={cn(bar, "h-2.5 w-[75%]")} />
                </td>
                <td className="px-2.5 py-2">
                  <div className={cn(bar, "h-2.5 w-[60%]")} />
                </td>
                <td className="px-2.5 py-2">
                  <div className={cn(bar, "h-2.5 w-[70%]")} />
                </td>
                <td className="px-2.5 py-2">
                  <div className={cn(bar, "h-2.5 w-[55%]")} />
                </td>
                <td className="px-2.5 py-2">
                  <div className={cn(bar, "ml-auto h-6 w-14")} />
                </td>
                <td className="px-2.5 py-2">
                  <div className={cn(bar, "ml-auto h-2.5 w-10")} />
                </td>
                <td className="px-2.5 py-2">
                  <div className={cn(bar, "ml-auto h-2.5 w-10")} />
                </td>
                <td className="px-2.5 py-2">
                  <div className={cn(bar, "h-4 w-9")} />
                </td>
                <td className="px-2.5 py-2">
                  <div className={cn(bar, "ml-auto h-6 w-12")} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function StockListSkeleton() {
  return <StockSkeletonBlock rows={8} />;
}

function StockMoreSkeleton() {
  return (
    <div className="border-t border-[color-mix(in_srgb,var(--order-ink,#15231f)_7%,transparent)]">
      <StockSkeletonBlock rows={5} />
    </div>
  );
}

export function StockLevelsPage() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const isLevelsView = searchParams.get("view") === "levels";
  const themeKey = "kiosk.stock-levels.theme";
  const [theme, setTheme] = useState<"light" | "dark">("light");

  useEffect(() => {
    const stored = window.localStorage.getItem(themeKey);
    if (stored === "dark" || stored === "light") setTheme(stored);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      window.localStorage.setItem(themeKey, next);
      return next;
    });
  }, []);

  const displayKey = "kiosk.stock-levels.display";
  const [display, setDisplay] = useState<StockDisplayMode>("list");
  useEffect(() => {
    const stored = window.localStorage.getItem(displayKey);
    if (stored === "grid" || stored === "list") setDisplay(stored);
  }, []);
  const setDisplayMode = useCallback((next: StockDisplayMode) => {
    setDisplay(next);
    window.localStorage.setItem(displayKey, next);
  }, []);

  const { me, business, setBranchId: setHeaderBranchId } = useDashboard();
  const {
    itemTypeId: headerItemTypeId,
    setItemTypeId,
    itemTypeLabel,
    itemTypes: sessionItemTypes,
  } = useSessionItemType();
  const allowed = canViewStockLevels(me, business);
  const canWrite = canEditStockLevels(me, business);
  const canCatalogWrite = hasPermission(
    me?.permissions,
    Permission.CatalogItemsWrite,
  );
  const currency = business?.currency?.trim() || "KES";
  const departmentLocked =
    me?.role?.key === "grocery_clerk" && sessionItemTypes.length === 1;

  const hubActions = useMemo(
    () => inventoryHubActionsForUser(me, business),
    [me, business],
  );

  const openLevels = useCallback(
    (status: "out" | "low" | "all" = "all") => {
      const params = new URLSearchParams();
      params.set("view", "levels");
      if (status === "out" || status === "low") {
        params.set("status", status);
      }
      router.push(`${pathname}?${params.toString()}`);
    },
    [pathname, router],
  );

  const closeLevels = useCallback(() => {
    router.push(pathname);
  }, [pathname, router]);


  const [branches, setBranches] = useState<BranchRecord[]>([]);
  const [categories, setCategories] = useState<CategoryRecord[]>([]);
  const [itemTypes, setItemTypes] = useState<ItemTypeRecord[]>([]);
  const [aisles, setAisles] = useState<AisleRecord[]>([]);
  const [branchId, setBranchId] = useState("");
  const branchIds = useMemo(() => branches.map((b) => b.id), [branches]);
  // Follow the global header branch selection (pinned for locked roles).
  const { branchLocked: isBranchLockedRole } = useSyncBranchFilter({
    value: branchId,
    setValue: setBranchId,
    availableIds: branches.length > 0 ? branchIds : undefined,
  });
  // Two-way binding: changing the branch on this page updates the global header
  // so the rest of the app follows along.
  const onChangeBranch = useCallback(
    (id: string) => {
      setBranchId(id);
      if (!isBranchLockedRole) setHeaderBranchId(id);
    },
    [isBranchLockedRole, setHeaderBranchId],
  );
  const [categoryId, setCategoryId] = useState("");
  const [statusFilter, setStatusFilter] = useState<StockStatusFilter>("all");
  const [priceStatus, setPriceStatus] = useState<PriceStatusFilter>("ALL");
  const [priceCounts, setPriceCounts] = useState<PriceStatusCounts>({
    missingBuying: 0,
    missingSelling: 0,
    bothMissing: 0,
    bothSet: 0,
  });
  const [priceMatchAll, setPriceMatchAll] = useState(false);
  const [priceSelectedIds, setPriceSelectedIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [priceEditorOpen, setPriceEditorOpen] = useState(false);
  const [priceEditorTarget, setPriceEditorTarget] = useState<Omit<
    BulkPriceRequest,
    "buying" | "selling" | "rounding" | "acknowledgeLosses"
  > | null>(null);
  const [sortKey, setSortKey] = useState<StockSortKey>("name");
  const [sortDir, setSortDir] = useState<StockSortDir>("asc");
  const [supplierId, setSupplierId] = useState("");
  const [suppliers, setSuppliers] = useState<SupplierRecord[]>([]);
  useEffect(() => {
    if (!isLevelsView) return;
    const raw = searchParams.get("status");
    if (
      raw === "all" ||
      raw === "in_stock" ||
      raw === "low" ||
      raw === "out" ||
      raw === "loss" ||
      raw === "poor_margin" ||
      raw === "no_buy" ||
      raw === "no_sell"
    ) {
      setStatusFilter(raw);
    }
  }, [isLevelsView, searchParams]);

  const [rows, setRows] = useState<StockRow[]>([]);
  const [lowStockProducts, setLowStockProducts] = useState<
    LowStockProductPoint[]
  >([]);
  /**
   * Package → unit-price calculator target: either the item's reference buy
   * price (desktop Buy column) or the draft unit cost of a stock increase.
   */
  const [packageTarget, setPackageTarget] = useState<
    { kind: "buyPrice" | "editCost"; row: StockRow } | null
  >(null);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(search.trim()), 280);
    return () => window.clearTimeout(t);
  }, [search]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [totalElements, setTotalElements] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const [editId, setEditId] = useState<string | null>(null);
  const [editFocus, setEditFocus] = useState<StockEditFocus>("stock");
  const [editQty, setEditQty] = useState("");
  const [editCost, setEditCost] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [savingCatalogId, setSavingCatalogId] = useState<string | null>(null);
  /** Mobile: branch / supplier / sort stay collapsed until needed. */
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const pageRef = useRef(0);
  const hasMoreRef = useRef(false);
  const loadingMoreRef = useRef(false);
  const loadMoreRef = useRef<() => void>(() => {});
  const rowIdsRef = useRef(new Set<string>());
  const emptyPageStreakRef = useRef(0);
  const [listEpoch, setListEpoch] = useState(0);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const shellRef = useRef<HTMLDivElement | null>(null);
  const { guideRef, beginResize, resetColumn } =
    useStockColumnWidths(shellRef);
  const renderColHandle = (edge: StockResizableCol) => (
    <ColumnResizeHandle
      edge={edge}
      label={STOCK_COLUMN_LABELS[edge]}
      onResizeStart={beginResize}
      onReset={() => resetColumn(edge)}
      className={stockColResizeHandleClass}
    />
  );
  const reorderByItemIdRef = useRef(new Map<string, number>());
  const categoryByItemIdRef = useRef(new Map<string, string>());

  const departmentLabelById = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of itemTypes) {
      map.set(t.id, t.label);
    }
    return map;
  }, [itemTypes]);

  const shelfLabelById = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of aisles) {
      const code = a.code?.trim();
      map.set(a.id, code ? `${code} · ${a.name}` : a.name);
    }
    return map;
  }, [aisles]);

  const categoryLabelById = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of categories) {
      map.set(c.id, c.name);
    }
    return map;
  }, [categories]);

  const startEdit = useCallback(
    (row: StockRow, focus: StockEditFocus = "stock") => {
      setEditFocus(focus);
      setEditId(row.id);
      setEditQty(String(row.stock));
      // Prefill catalog buy price so increasing stock rarely needs retyping cost.
      setEditCost(row.buyPrice != null ? String(row.buyPrice) : "");
    },
    [],
  );

  const cancelEdit = useCallback(() => {
    setEditId(null);
    setEditQty("");
    setEditCost("");
  }, []);

  const editRow = useMemo(
    () => (editId ? rows.find((r) => r.id === editId) ?? null : null),
    [editId, rows],
  );

  const saveFamily = useCallback(
    async (row: StockRow, raw: string) => {
      if (!canCatalogWrite) return;
      const next = formatProductNameForCatalog(raw);
      const prev = (row.familyName ?? "").trim();
      if (next === prev) return;
      if (!next) {
        toast.error("Family name is required.");
        return;
      }
      const targetId = row.variantOfItemId?.trim() || row.id;
      setSavingCatalogId(row.id);
      try {
        await patchItem(targetId, { name: next });
        setRows((list) =>
          list.map((r) => {
            if (r.id !== targetId && r.variantOfItemId !== targetId) {
              return r;
            }
            return {
              ...r,
              familyName: next,
              name: composeStockDisplayName(
                next,
                r.variantName,
                next,
              ),
            };
          }),
        );
        toast.success("Family name updated.");
      } catch (e) {
        toast.error(
          e instanceof Error ? e.message : "Could not update family name.",
        );
      } finally {
        setSavingCatalogId(null);
      }
    },
    [canCatalogWrite],
  );

  const saveVariant = useCallback(
    async (row: StockRow, raw: string) => {
      if (!canCatalogWrite) return;
      const next = raw.trim().replace(/\s+/g, " ");
      const prev = (row.variantName ?? "").trim();
      if (next === prev) return;
      setSavingCatalogId(row.id);
      try {
        await patchItem(row.id, { variantName: next });
        const variantName = next || null;
        setRows((list) =>
          list.map((r) =>
            r.id === row.id
              ? {
                  ...r,
                  variantName,
                  name: composeStockDisplayName(
                    r.familyName,
                    variantName,
                    r.familyName || r.name,
                  ),
                }
              : r,
          ),
        );
        toast.success("Variant name updated.");
      } catch (e) {
        toast.error(
          e instanceof Error ? e.message : "Could not update variant name.",
        );
      } finally {
        setSavingCatalogId(null);
      }
    },
    [canCatalogWrite],
  );

  const saveCategory = useCallback(
    async (row: StockRow, nextCategoryId: string) => {
      if (!canCatalogWrite) return;
      const next = nextCategoryId.trim();
      const prev = (row.categoryId ?? "").trim();
      if (next === prev) return;
      setSavingCatalogId(row.id);
      try {
        await patchItem(row.id, { categoryId: next });
        setRows((list) =>
          list.map((r) =>
            r.id === row.id
              ? {
                  ...r,
                  categoryId: next || null,
                  categoryName: next
                    ? categoryLabelById.get(next) ?? r.categoryName
                    : null,
                }
              : r,
          ),
        );
        toast.success("Category updated.");
      } catch (e) {
        toast.error(
          e instanceof Error ? e.message : "Could not update category.",
        );
      } finally {
        setSavingCatalogId(null);
      }
    },
    [canCatalogWrite, categoryLabelById],
  );

  const saveDepartment = useCallback(
    async (row: StockRow, nextItemTypeId: string) => {
      if (!canCatalogWrite) return;
      const next = nextItemTypeId.trim();
      const prev = (row.itemTypeId ?? "").trim();
      if (next === prev) return;
      if (!next) {
        toast.error("Pick a department.");
        return;
      }
      setSavingCatalogId(row.id);
      try {
        await patchItem(row.id, { itemTypeId: next });
        setRows((list) =>
          list.map((r) =>
            r.id === row.id
              ? {
                  ...r,
                  itemTypeId: next,
                  departmentName: departmentLabelById.get(next) ?? r.departmentName,
                }
              : r,
          ),
        );
        toast.success("Department updated.");
      } catch (e) {
        toast.error(
          e instanceof Error ? e.message : "Could not update department.",
        );
      } finally {
        setSavingCatalogId(null);
      }
    },
    [canCatalogWrite, departmentLabelById],
  );

  const saveShelf = useCallback(
    async (row: StockRow, nextAisleId: string) => {
      if (!canCatalogWrite) return;
      const next = nextAisleId.trim();
      const prev = (row.aisleId ?? "").trim();
      if (next === prev) return;
      setSavingCatalogId(row.id);
      try {
        await patchItem(row.id, { aisleId: next });
        setRows((list) =>
          list.map((r) =>
            r.id === row.id
              ? {
                  ...r,
                  aisleId: next || null,
                  shelfName: next
                    ? shelfLabelById.get(next) ?? r.shelfName
                    : null,
                }
              : r,
          ),
        );
        toast.success(next ? "Shelf updated." : "Shelf cleared.");
      } catch (e) {
        toast.error(
          e instanceof Error ? e.message : "Could not update shelf.",
        );
      } finally {
        setSavingCatalogId(null);
      }
    },
    [canCatalogWrite, shelfLabelById],
  );

  const saveBuyPrice = useCallback(
    async (row: StockRow, raw: string) => {
      if (!canCatalogWrite) return;
      const parsed = parseMoneyInput(raw);
      if (parsed === undefined) {
        toast.error("Enter a valid buy price of zero or more.");
        return;
      }
      const prev = row.buyPrice;
      if (parsed == null && prev == null) return;
      if (parsed != null && prev != null && Math.abs(parsed - prev) < 0.0001) {
        return;
      }
      if (parsed == null) {
        toast.error("Buy price is required.");
        return;
      }
      setSavingCatalogId(row.id);
      try {
        await patchItem(row.id, { buyingPrice: parsed });
        setRows((list) =>
          list.map((r) =>
            r.id === row.id ? { ...r, buyPrice: parsed } : r,
          ),
        );
        toast.success("Buy price updated.");
      } catch (e) {
        toast.error(
          e instanceof Error ? e.message : "Could not update buy price.",
        );
      } finally {
        setSavingCatalogId(null);
      }
    },
    [canCatalogWrite],
  );

  const saveSellPrice = useCallback(
    async (row: StockRow, raw: string) => {
      if (!canCatalogWrite) return;
      const parsed = parseMoneyInput(raw);
      if (parsed === undefined) {
        toast.error("Enter a valid sell price of zero or more.");
        return;
      }
      const prev = row.sellPrice;
      if (parsed == null && prev == null) return;
      if (parsed != null && prev != null && Math.abs(parsed - prev) < 0.0001) {
        return;
      }
      if (parsed == null) {
        toast.error("Sell price is required.");
        return;
      }
      setSavingCatalogId(row.id);
      try {
        await patchItem(row.id, { bundlePrice: parsed });
        setRows((list) =>
          list.map((r) =>
            r.id === row.id ? { ...r, sellPrice: parsed } : r,
          ),
        );
        toast.success("Sell price updated.");
      } catch (e) {
        toast.error(
          e instanceof Error ? e.message : "Could not update sell price.",
        );
      } finally {
        setSavingCatalogId(null);
      }
    },
    [canCatalogWrite],
  );

  const saveEdit = useCallback(
    async (row: StockRow) => {
      const branch = branchId.trim();
      if (!branch || !canWrite) return;
      const targetRaw = editQty.trim();
      const target = Number(targetRaw);
      if (!targetRaw || !Number.isFinite(target) || target < 0) {
        toast.error("Enter an in-store quantity of zero or more.");
        return;
      }
      const delta = Math.round((target - row.stock) * 10000) / 10000;
      if (Math.abs(delta) < 0.0001) {
        cancelEdit();
        return;
      }

      setSavingEdit(true);
      try {
        if (delta > 0) {
          const costRaw = editCost.trim();
          const unitCost = costRaw === "" ? 0 : Number(costRaw);
          if (!Number.isFinite(unitCost) || unitCost < 0) {
            toast.error("Unit cost must be a valid non-negative number.");
            setSavingEdit(false);
            return;
          }
          await postStockIncrease({
            branchId: branch,
            itemId: row.id,
            quantity: delta,
            unitCost,
            notes: "Stock set from stock levels page",
          });
        } else {
          const decreaseQty = Math.abs(delta);
          const allocations = await fetchAllocationPreview({
            itemId: row.id,
            branchId: branch,
            quantity: decreaseQty,
          });
          if (!allocations.length) {
            toast.error("Could not allocate stock to remove for this branch.");
            setSavingEdit(false);
            return;
          }
          let allocated = 0;
          for (const line of allocations) {
            const q = Number(line.quantity);
            if (!Number.isFinite(q) || q <= 0) continue;
            allocated += q;
            await postBatchDecrease({
              batchId: line.batchId,
              quantity: q,
              reason: "Stock set from stock levels page",
            });
          }
          if (allocated < decreaseQty - 0.0001) {
            toast.error(
              `Only ${allocated} could be removed; check batch availability.`,
            );
            setRows((prev) =>
              prev.map((r) =>
                r.id === row.id ? { ...r, stock: row.stock - allocated } : r,
              ),
            );
            setSavingEdit(false);
            setEditId(null);
            return;
          }
        }
        setRows((prev) =>
          prev.map((r) => (r.id === row.id ? { ...r, stock: target } : r)),
        );
        toast.success(`${row.name} set to ${target.toLocaleString("en-KE")}.`);
        setEditId(null);
        setEditQty("");
        setEditCost("");
      } catch (e) {
        toast.error(
          e instanceof Error ? e.message : "Stock update failed.",
        );
      } finally {
        setSavingEdit(false);
      }
    },
    [branchId, canWrite, editQty, editCost, cancelEdit],
  );

  useEffect(() => {
    void Promise.all([
      fetchBranches().catch(() => [] as BranchRecord[]),
      fetchCategories().catch(() => [] as CategoryRecord[]),
      fetchItemTypes().catch(() => [] as ItemTypeRecord[]),
      fetchAisles().catch(() => [] as AisleRecord[]),
      fetchSuppliers().catch(() => [] as SupplierRecord[]),
    ]).then(
      ([branchList, categoryList, itemTypeList, aisleList, supplierList]) => {
        setBranches(branchList);
        setCategories(
          [...categoryList]
            .filter((c) => c.active !== false)
            .sort((a, b) => a.name.localeCompare(b.name)),
        );
        setItemTypes(
          [...itemTypeList]
            .filter((t) => t.active !== false)
            .sort(
              (a, b) =>
                a.sortOrder - b.sortOrder || a.label.localeCompare(b.label),
            ),
        );
        setAisles(
          [...aisleList]
            .filter((a) => a.active !== false)
            .sort(
              (a, b) =>
                a.sortOrder - b.sortOrder || a.name.localeCompare(b.name),
            ),
        );
        setSuppliers(
          [...supplierList]
            .filter((s) => (s.status || "").toLowerCase() !== "inactive")
            .sort((a, b) => a.name.localeCompare(b.name)),
        );
      },
    );
  }, []);

  // Fall back to the first active branch when the header has no selection.
  useEffect(() => {
    if (isBranchLockedRole || branchId || branches.length === 0) return;
    const fallback = branches.find((b) => b.active)?.id ?? branches[0]?.id ?? "";
    if (fallback) setBranchId(fallback);
  }, [isBranchLockedRole, branchId, branches]);

  const fullCountProgress = useFullCountProgress(branchId, allowed);

  const priceListOpts = useMemo(
    () => ({
      branchId: branchId.trim() || undefined,
      itemTypeId: headerItemTypeId?.trim() || undefined,
      catalogScope: "SKUS_ONLY" as const,
      categoryId: categoryId.trim() || undefined,
      includeCategoryDescendants: Boolean(categoryId.trim()),
      ...stockStatusFetchOpts(statusFilter),
      priceStatus: priceStatus === "ALL" ? undefined : priceStatus,
      linkedSupplierId: supplierId.trim() || undefined,
    }),
    [branchId, headerItemTypeId, categoryId, statusFilter, priceStatus, supplierId],
  );

  const loadPage = useCallback(
    async (opts: { reset: boolean }) => {
      const branch = branchId.trim();
      if (!branch) {
        setRows([]);
        rowIdsRef.current = new Set();
        setLowStockProducts([]);
        setHasMore(false);
        hasMoreRef.current = false;
        setTotalElements(0);
        setLoading(false);
        setLoadingMore(false);
        return;
      }

      if (opts.reset) {
        setLoading(true);
        setError(null);
        setEditId(null);
        setLoadingMore(false);
        loadingMoreRef.current = false;
        setPriceMatchAll(false);
        setPriceSelectedIds(new Set());
        pageRef.current = 0;
        hasMoreRef.current = true;
        setHasMore(true);
      } else {
        if (loadingMoreRef.current || !hasMoreRef.current) return;
        loadingMoreRef.current = true;
        setLoadingMore(true);
      }

      try {
        if (opts.reset) {
          const reorderByItemId = new Map<string, number>();
          const categoryByItemId = new Map<string, string>();
          const dashboard = await fetchBatchDashboard({
            branchId: branch,
          }).catch(() => null);
          for (const product of dashboard?.lowStockProducts ?? []) {
            const level = toNum(product.reorderLevel);
            if (level != null) reorderByItemId.set(product.itemId, level);
            if (product.categoryName?.trim()) {
              categoryByItemId.set(product.itemId, product.categoryName.trim());
            }
          }
          reorderByItemIdRef.current = reorderByItemId;
          categoryByItemIdRef.current = categoryByItemId;
          setLowStockProducts(dashboard?.lowStockProducts ?? []);
        }

        const page = opts.reset ? 0 : pageRef.current + 1;
        const listSort = toCatalogListSort(sortKey, sortDir);
        const result = await fetchItemsPage(debouncedSearch || undefined, {
          ...priceListOpts,
          branchId: branch,
          page,
          size: PAGE_SIZE,
          listSort,
        });

        const mapped = result.content
          .filter((item) => !item.groupLabelOnly)
          .map((item) =>
            mapItemToStockRow(
              item,
              reorderByItemIdRef.current,
              categoryByItemIdRef.current,
            ),
          );

        const seen = opts.reset ? new Set<string>() : rowIdsRef.current;
        const extra = opts.reset
          ? mapped
          : mapped.filter((row) => !seen.has(row.id));
        if (opts.reset) {
          rowIdsRef.current = new Set(mapped.map((row) => row.id));
          setRows(mapped);
        } else if (extra.length > 0) {
          for (const row of extra) rowIdsRef.current.add(row.id);
          setRows((prev) => [...prev, ...extra]);
        }

        pageRef.current = page;
        const pageSize = result.size > 0 ? result.size : PAGE_SIZE;
        let more = stockPageHasMore({
          page,
          pageSize,
          totalElements: result.totalElements ?? 0,
          contentLength: result.content.length,
          last: result.last,
        });
        if (extra.length === 0 && more) {
          emptyPageStreakRef.current += 1;
          if (emptyPageStreakRef.current >= EMPTY_PAGE_LIMIT) more = false;
        } else {
          emptyPageStreakRef.current = 0;
        }
        hasMoreRef.current = more;
        setHasMore(more);
        setTotalElements(result.totalElements ?? 0);
        setListEpoch((n) => n + 1);
      } catch (e) {
        if (opts.reset) {
          setError(
            e instanceof Error ? e.message : "Failed to load stock levels.",
          );
          setRows([]);
          rowIdsRef.current = new Set();
          setHasMore(false);
          hasMoreRef.current = false;
          setTotalElements(0);
        } else {
          toast.error(
            e instanceof Error ? e.message : "Failed to load more stock.",
          );
        }
      } finally {
        if (opts.reset) setLoading(false);
        loadingMoreRef.current = false;
        setLoadingMore(false);
      }
    },
    [branchId, debouncedSearch, priceListOpts, sortKey, sortDir],
  );

  const load = useCallback(() => {
    void loadPage({ reset: true });
  }, [loadPage]);

  const loadPriceListPage = useCallback(
    (page: number, size: number) =>
      fetchItemsPage(debouncedSearch || undefined, {
        ...priceListOpts,
        branchId: branchId.trim() || undefined,
        page,
        size,
        listSort: "NAME_ASC",
      }),
    [branchId, debouncedSearch, priceListOpts],
  );

  const loadMore = useCallback(() => {
    void loadPage({ reset: false });
  }, [loadPage]);

  useEffect(() => {
    loadMoreRef.current = loadMore;
  }, [loadMore]);

  useEffect(() => {
    if (departmentLabelById.size === 0 && shelfLabelById.size === 0) return;
    setRows((prev) => {
      let changed = false;
      const next = prev.map((r) => {
        let row = r;
        if (departmentLabelById.size > 0) {
          if (!r.itemTypeId) {
            if (r.departmentName != null) {
              changed = true;
              row = { ...row, departmentName: null };
            }
          } else {
            const label = departmentLabelById.get(r.itemTypeId) ?? null;
            if (label !== row.departmentName) {
              changed = true;
              row = { ...row, departmentName: label };
            }
          }
        }
        if (shelfLabelById.size > 0 && r.aisleId) {
          const shelf = shelfLabelById.get(r.aisleId) ?? row.shelfName;
          if (shelf !== row.shelfName) {
            changed = true;
            row = { ...row, shelfName: shelf };
          }
        }
        return row;
      });
      return changed ? next : prev;
    });
  }, [departmentLabelById, shelfLabelById]);

  useEffect(() => {
    if (!allowed) return;
    void loadPage({ reset: true });
  }, [loadPage, allowed]);

  useEffect(() => {
    if (!allowed || !branchId.trim()) return;
    let cancelled = false;
    const countOpts = { ...priceListOpts, priceStatus: undefined };
    void fetchPriceStatusCounts(debouncedSearch || undefined, countOpts)
      .then((counts) => {
        if (!cancelled) setPriceCounts(counts);
      })
      .catch(() => {
        // The list still loads. Counts refresh with the next filter change.
      });
    return () => {
      cancelled = true;
    };
  }, [allowed, branchId, debouncedSearch, priceListOpts]);

  const filteredRows = useMemo(() => {
    const filtered = rows;
    // Attention is the only page-local reorder; pricing sorts come from the API.
    if (sortKey === "attention") {
      return sortAttentionRows(filtered);
    }
    return filtered;
  }, [rows, sortKey]);

  const applySortPreset = useCallback((key: StockSortKey) => {
    setSortKey(key);
    setSortDir(defaultDirForSortKey(key));
  }, []);

  const toggleColumnSort = useCallback((col: StockSortableCol) => {
    setSortKey((prev) => {
      if (prev === col) {
        setSortDir((d) => (d === "asc" ? "desc" : "asc"));
        return prev;
      }
      setSortDir(defaultDirForSortKey(col));
      return col;
    });
  }, []);

  useEffect(() => {
    if (loading || !hasMore) return;
    const sentinel = sentinelRef.current;
    if (!sentinel) return;

    const scroller =
      verticalScrollParent(sentinel) ?? sentinel.closest("main");
    let frame = 0;
    const check = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const scrollerBottom = scroller
          ? scroller.getBoundingClientRect().bottom
          : window.innerHeight;
        const rootBottom = Math.min(scrollerBottom, window.innerHeight);
        if (
          sentinelIsNearEnd(sentinel.getBoundingClientRect().top, rootBottom)
        ) {
          loadMoreRef.current();
        }
      });
    };

    const targets = new Set<EventTarget>([window]);
    if (scroller) targets.add(scroller);
    const main = sentinel.closest("main");
    if (main) targets.add(main);
    for (const target of targets) {
      target.addEventListener("scroll", check, { passive: true });
    }
    window.addEventListener("resize", check);
    check();
    return () => {
      cancelAnimationFrame(frame);
      for (const target of targets) {
        target.removeEventListener("scroll", check);
      }
      window.removeEventListener("resize", check);
    };
  }, [loading, hasMore, rows.length, listEpoch, display]);

  useEffect(() => {
    const shell = shellRef.current;
    if (!shell || display !== "list") return;

    const pageScroller = () =>
      verticalScrollParent(shell.parentElement) ?? shell.closest("main");

    const onWheel = (event: WheelEvent) => {
      const line = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? window.innerHeight : 1;
      const deltaY = event.deltaY * line;
      const deltaX = event.deltaX * line;
      if (deltaY === 0 || Math.abs(deltaY) <= Math.abs(deltaX)) return;
      if (shell.scrollHeight > shell.clientHeight + 1) return;
      const scroller = pageScroller();
      if (!scroller) return;
      scroller.scrollTop += deltaY;
      event.preventDefault();
    };

    // Safari will not move another scroller while this sheet owns the finger.
    // touch-action: none (on the shell) leaves the gesture to this handler.
    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let lastY = 0;
    let lastT = 0;
    let velocityX = 0;
    let velocityY = 0;
    let axis: "x" | "y" | null = null;
    let ignore = false;
    let fling = 0;

    const stopFling = () => {
      if (!fling) return;
      cancelAnimationFrame(fling);
      fling = 0;
    };

    const onTouchStart = (event: TouchEvent) => {
      if (event.touches.length !== 1) {
        ignore = true;
        axis = null;
        return;
      }
      const target = event.target;
      ignore =
        target instanceof Element &&
        Boolean(
          target.closest(
            '[role="separator"], input, textarea, select, [contenteditable="true"]',
          ),
        );
      if (ignore) return;
      stopFling();
      const touch = event.touches[0];
      startX = lastX = touch.clientX;
      startY = lastY = touch.clientY;
      lastT = event.timeStamp;
      velocityX = 0;
      velocityY = 0;
      axis = null;
    };

    const onTouchMove = (event: TouchEvent) => {
      if (ignore || event.touches.length !== 1) return;
      const touch = event.touches[0];
      if (!axis) {
        axis = lockSheetPanAxis(touch.clientX - startX, touch.clientY - startY);
        if (!axis) return;
      }
      const now = event.timeStamp;
      const dt = Math.max(now - lastT, 1);
      if (axis === "y") {
        if (shell.scrollHeight > shell.clientHeight + 1) return;
        const scroller = pageScroller();
        if (!scroller) return;
        if (event.cancelable) event.preventDefault();
        const dy = touch.clientY - lastY;
        velocityY = dy / dt;
        scroller.scrollTop -= dy;
      } else {
        if (event.cancelable) event.preventDefault();
        const dx = touch.clientX - lastX;
        velocityX = dx / dt;
        shell.scrollLeft -= dx;
      }
      lastX = touch.clientX;
      lastY = touch.clientY;
      lastT = now;
    };

    const onTouchEnd = (event: TouchEvent) => {
      const ended = axis;
      const scroller =
        !ignore && ended === "y"
          ? pageScroller()
          : !ignore && ended === "x"
            ? shell
            : null;
      const heldStill = event.timeStamp - lastT > 48;
      const velocity = heldStill ? 0 : ended === "y" ? velocityY : velocityX;
      ignore = false;
      axis = null;
      if (!scroller || !ended || Math.abs(velocity) < 0.05) return;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      let v = velocity;
      let prev = performance.now();
      const tick = (now: number) => {
        const dt = now - prev;
        prev = now;
        if (ended === "y") scroller.scrollTop -= v * dt;
        else scroller.scrollLeft -= v * dt;
        v *= Math.exp(-dt / 280);
        if (Math.abs(v) > 0.02) fling = requestAnimationFrame(tick);
        else fling = 0;
      };
      fling = requestAnimationFrame(tick);
    };

    const onTouchCancel = () => {
      ignore = false;
      axis = null;
      stopFling();
    };

    shell.addEventListener("wheel", onWheel, { passive: false });
    shell.addEventListener("touchstart", onTouchStart, { passive: true });
    shell.addEventListener("touchmove", onTouchMove, { passive: false });
    shell.addEventListener("touchend", onTouchEnd);
    shell.addEventListener("touchcancel", onTouchCancel);
    return () => {
      stopFling();
      shell.removeEventListener("wheel", onWheel);
      shell.removeEventListener("touchstart", onTouchStart);
      shell.removeEventListener("touchmove", onTouchMove);
      shell.removeEventListener("touchend", onTouchEnd);
      shell.removeEventListener("touchcancel", onTouchCancel);
    };
  }, [display, loading, filteredRows.length]);

  const stockCounts = useMemo(
    () => ({
      total: rows.length,
      inStock: rows.filter((r) => isInStock(r.stock, r.reorderLevel)).length,
      low: rows.filter((r) => isLowStock(r.stock, r.reorderLevel)).length,
      out: rows.filter((r) => isOutOfStock(r.stock)).length,
      loss: rows.filter((r) => isPriceLoss(r.buyPrice, r.sellPrice)).length,
      poorMargin: rows.filter((r) => matchesStockStatus(r, "poor_margin"))
        .length,
      noBuy: rows.filter((r) => matchesStockStatus(r, "no_buy")).length,
      noSell: rows.filter((r) => matchesStockStatus(r, "no_sell")).length,
    }),
    [rows],
  );

  const emptyMessage = useMemo(() => {
    if (supplierId.trim()) return "No stocked products for this supplier.";
    if (search.trim()) return "No products match your search.";
    if (statusFilter === "low") return "No low-stock products for this branch.";
    if (statusFilter === "out") return "No out-of-stock products for this branch.";
    if (statusFilter === "in_stock") return "No in-stock products for this branch.";
    if (statusFilter === "loss") return "No products selling below buy price.";
    if (statusFilter === "poor_margin")
      return "No products with thin margin (under 15%).";
    if (statusFilter === "no_buy") return "No products missing a buy price.";
    if (statusFilter === "no_sell") return "No products missing a sell price.";
    if (priceStatus === "MISSING_BUYING") return "No products missing a buying price.";
    if (priceStatus === "MISSING_SELLING") return "No products missing a selling price.";
    if (priceStatus === "BOTH_MISSING") return "No products missing both prices.";
    if (priceStatus === "BOTH_SET") return "No products with both prices set.";
    if (categoryId) return "No products in this category.";
    return "No stocked products found for this branch.";
  }, [
    search,
    statusFilter,
    categoryId,
    supplierId,
    priceStatus,
  ]);

  const sortFilterOptions = useMemo(
    () =>
      STOCK_SORT_MENU_KEYS.map((key) => ({
        value: key,
        label: sortMenuLabel(key, key === sortKey ? sortDir : defaultDirForSortKey(key)),
      })),
    [sortKey, sortDir],
  );

  const supplierFilterOptions = useMemo(
    () => [
      { value: "", label: "All suppliers" },
      ...suppliers.map((s) => ({
        value: s.id,
        label: s.name,
      })),
    ],
    [suppliers],
  );

  const categoryFilterOptions = useMemo(
    () => [
      { value: "", label: "All categories" },
      ...categories.map((c) => ({
        value: c.id,
        label: c.name,
      })),
    ],
    [categories],
  );

  const activeBranchName =
    branches.find((b) => b.id === branchId)?.name?.trim() || "";

  const priceListScope = useMemo(() => {
    const category = categoryId
      ? categories.find((categoryRow) => categoryRow.id === categoryId)?.name?.trim()
      : "";
    const supplier = supplierId
      ? suppliers.find((supplier) => supplier.id === supplierId)?.name?.trim()
      : "";
    const status =
      statusFilter === "all" ? "" : (stockStatusOption(statusFilter)?.label ?? "");
    const department = headerItemTypeId?.trim() ? itemTypeLabel : "";
    return [department, category, supplier, status, debouncedSearch]
      .map((part) => part?.trim())
      .filter((part): part is string => Boolean(part))
      .join("   ·   ");
  }, [
    categoryId,
    categories,
    supplierId,
    suppliers,
    statusFilter,
    headerItemTypeId,
    itemTypeLabel,
    debouncedSearch,
  ]);

  const priceSelectionCount = priceMatchAll
    ? totalElements
    : priceSelectedIds.size;

  const onPriceStatus = (next: PriceStatusFilter) => {
    setPriceStatus(next);
    setPriceMatchAll(false);
    setPriceSelectedIds(new Set());
  };

  const onSelectAllPrices = () => {
    setPriceSelectedIds(new Set());
    setPriceMatchAll(true);
  };

  const openPriceEditor = () => {
    setPriceEditorTarget({
      selectAllMatching: priceMatchAll,
      itemIds: priceMatchAll ? [] : [...priceSelectedIds],
      excludedItemIds: [],
      search: debouncedSearch || undefined,
      ...priceListOpts,
    });
    setPriceEditorOpen(true);
  };

  if (!allowed) {
    return (
      <DashboardAccessDenied
        title="Stock levels"
        description="You need inventory read access to view stock levels."
        backHref={APP_ROUTES.business}
        backLabel="Back to business"
      />
    );
  }

  const departmentRail = (
    <div
      className={cn(
        "flex items-center gap-1 border-b px-2 py-1 sm:px-1.5 sm:py-1",
        "bg-[color-mix(in_srgb,var(--pos-primary,#0f766e)_7%,var(--op-surface))]",
        "border-[color-mix(in_srgb,var(--pos-primary,#0f766e)_22%,transparent)]",
      )}
    >
      <span
        className={cn(
          "shrink-0 px-1 text-[9px] font-bold uppercase tracking-[0.16em]",
          "text-[var(--pos-primary,#0f766e)]",
        )}
      >
        Dept
      </span>
      {departmentLocked ? (
        <span
          className={cn(
            "inline-flex min-w-0 flex-1 items-center gap-1.5 truncate px-1.5 py-1 text-[12px] font-semibold sm:text-[12px]",
            stockInk,
          )}
          title="Department switching is disabled for your role"
        >
          <Lock className="size-3 shrink-0 opacity-60" aria-hidden />
          {itemTypeLabel || sessionItemTypes[0]?.label || "Department"}
        </span>
      ) : (
        <div
          className="flex min-w-0 flex-1 gap-1 overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          role="group"
          aria-label="Department"
        >
          <SalesPeriodChip
            active={!headerItemTypeId.trim()}
            className="h-7 px-2.5 text-[11px]"
            onClick={() => setItemTypeId("")}
          >
            All
          </SalesPeriodChip>
          {sessionItemTypes.map((t) => {
            const active = headerItemTypeId === t.id;
            return (
              <SalesPeriodChip
                key={t.id}
                active={active}
                className="h-7 max-w-[9rem] truncate px-2.5 text-[11px]"
                onClick={() => setItemTypeId(t.id)}
              >
                {t.label}
                {t.isDefault ? " ★" : ""}
              </SalesPeriodChip>
            );
          })}
        </div>
      )}
      {isLevelsView ? (
        <StockPriceListDownload
          variant="bar"
          disabled={!branchId}
          currency={currency}
          businessName={business?.name?.trim() || "Shop"}
          branchName={activeBranchName}
          scope={priceListScope}
          loadPage={loadPriceListPage}
        />
      ) : null}
      {isLevelsView && (rows.length > 0 || loading) ? (
        <>
          <p
            className={cn(
              "hidden shrink-0 truncate pl-1 text-[10px] sm:block",
              stockMute,
            )}
          >
            <span className={cn("font-semibold tabular-nums", stockInk)}>
              {filteredRows.length.toLocaleString("en-KE")}
            </span>
            {hasMore || (totalElements > 0 && rows.length < totalElements)
              ? ` · ${rows.length.toLocaleString("en-KE")}${
                  totalElements > 0
                    ? `/${totalElements.toLocaleString("en-KE")}`
                    : ""
                }`
              : " shown"}
          </p>
          {/* Filter changes are silent on a dense strip; announce the result. */}
          <p className="sr-only" role="status">
            {`Showing ${filteredRows.length.toLocaleString("en-KE")} ${
              stockStatusOption(statusFilter)?.label ?? "items"
            }`}
          </p>
        </>
      ) : null}
    </div>
  );

  if (!isLevelsView) {
    return (
      <div className={cn("premium-stock-levels relative min-h-full bg-[var(--op-bg)]", theme === "light" ? themeStyles.themeLight : themeStyles.themeDark)}>
        <div className={cn(DASHBOARD_MAX, "gap-2 pb-[calc(var(--shell-bottom-inset)+1.5rem)] sm:pb-8", themeStyles.gridGlow)}>
          <DashboardPageHero
            icon={Warehouse}
            title="Stock"
            description={
              [activeBranchName, itemTypeLabel].filter(Boolean).join(" · ") ||
              "Choose a branch to see in-store stock"
            }
          >
            <button
              type="button"
              onClick={toggleTheme}
              className={themeStyles.heroTool}
              aria-label={
                theme === "light"
                  ? "Switch to dark theme"
                  : "Switch to light theme"
              }
              title={
                theme === "light"
                  ? "Switch to dark theme"
                  : "Switch to light theme"
              }
            >
              {theme === "light" ? (
                <Moon className="size-3.5" aria-hidden />
              ) : (
                <Sun className="size-3.5" aria-hidden />
              )}
              {theme === "light" ? "Dark" : "Light"}
            </button>
          </DashboardPageHero>
          <div
            className={cn(
              salesSurface,
              themeStyles.boardPanel,
              "overflow-hidden border border-[var(--op-rule)] bg-[var(--op-surface)] shadow-none ring-0",
            )}
          >
            {departmentRail}
            <div className="px-3.5 pb-1 pt-4 sm:px-5 sm:pt-5">
              <StockActionHub
                actions={hubActions}
                outCount={loading && rows.length === 0 ? null : stockCounts.out}
                lowCount={loading && rows.length === 0 ? null : stockCounts.low}
                countsLoading={loading && rows.length === 0}
                onOpenLevels={openLevels}
                fullCountProgress={fullCountProgress}
                watchlist={lowStockProducts}
              />
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={cn("premium-stock-levels relative min-h-full bg-[var(--op-bg)]", theme === "light" ? themeStyles.themeLight : themeStyles.themeDark)}>
      <div className={cn(DASHBOARD_MAX, "gap-2 pb-[calc(var(--shell-bottom-inset)+1.5rem)] sm:pb-8", themeStyles.gridGlow)}>
      <div className="flex flex-col gap-2">
        <header className="sticky top-0 z-20 shrink-0 -mx-3 bg-[color-mix(in_srgb,var(--op-bg)_94%,transparent)] backdrop-blur-md sm:mx-0">
          <DashboardPageHero
            icon={Package}
            title="Stock levels"
            description={
              [
                activeBranchName,
                itemTypeLabel,
                canWrite
                  ? display === "grid"
                    ? "Tap a product to edit"
                    : "Tap a row to edit"
                  : null,
              ]
                .filter(Boolean)
                .join(" · ") || "Choose a branch to see in-store stock"
            }
          >
            <button
              type="button"
              onClick={closeLevels}
              className={themeStyles.heroTool}
            >
              <ArrowLeft className="size-3.5" aria-hidden />
              Stock
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              className={themeStyles.heroTool}
              aria-label={
                theme === "light"
                  ? "Switch to dark theme"
                  : "Switch to light theme"
              }
              title={
                theme === "light"
                  ? "Switch to dark theme"
                  : "Switch to light theme"
              }
            >
              {theme === "light" ? (
                <Moon className="size-3.5" aria-hidden />
              ) : (
                <Sun className="size-3.5" aria-hidden />
              )}
              {theme === "light" ? "Dark" : "Light"}
            </button>
          </DashboardPageHero>
        </header>

        <div className={cn(salesSurface, themeStyles.boardPanel, "overflow-hidden border border-[var(--op-rule)]")}>
          {departmentRail}

          {fullCountProgress ? <FullCountBanner progress={fullCountProgress} /> : null}

          {/* Search + status + filters — always above the list on mobile */}
          <div
            className={cn(
              "shrink-0 border-b bg-[var(--op-surface)]",
              stockHair,
            )}
          >
            {/* Mobile / tablet: search + icon tools */}
            <div className="flex items-center gap-2 px-3 pb-2 pt-3 md:hidden">
              <span className="relative min-w-0 flex-1">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[color-mix(in_srgb,var(--order-ink,#15231f)_40%,transparent)]"
                  aria-hidden
                />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name, barcode, SKU…"
                  className={cn(
                    "h-12 w-full rounded-xl border-0 bg-[color-mix(in_srgb,var(--order-ink,#15231f)_5%,var(--op-surface))] pl-10 pr-3 text-[16px] transition-shadow",
                    "focus:bg-[var(--op-surface)] focus:shadow-[0_0_0_2px_var(--pos-primary,#0f766e)]",
                    stockInk,
                    "placeholder:text-[color-mix(in_srgb,var(--order-ink,#15231f)_38%,transparent)]",
                    "caret-[var(--pos-primary,#0f766e)]",
                    "focus-visible:outline-none",
                  )}
                  aria-label="Search stock"
                />
              </span>
              <button
                type="button"
                onClick={() => setMobileFiltersOpen((v) => !v)}
                className={cn(
                  "relative inline-flex size-12 shrink-0 items-center justify-center rounded-xl transition-colors",
                  mobileFiltersOpen
                    ? "bg-[var(--order-ink,#15231f)] text-white"
                    : cn("bg-[color-mix(in_srgb,var(--order-ink,#15231f)_5%,var(--op-surface))]", stockInk),
                )}
                aria-expanded={mobileFiltersOpen}
                aria-label="More filters"
              >
                <SlidersHorizontal className="size-4" aria-hidden />
                {supplierId ||
                categoryId ||
                sortKey !== "name" ||
                sortDir !== "asc" ||
                statusFilter === "loss" ||
                statusFilter === "poor_margin" ||
                statusFilter === "no_buy" ||
                statusFilter === "no_sell" ? (
                  <span className="absolute right-2 top-2 size-2 rounded-full bg-[var(--pos-primary,#0f766e)] ring-2 ring-white" />
                ) : null}
              </button>
              <StockDisplayToggle
                value={display}
                onChange={setDisplayMode}
                size="touch"
              />
              <button
                type="button"
                onClick={() => void load()}
                disabled={loading || !branchId}
                className={cn(
                  "inline-flex size-12 shrink-0 items-center justify-center rounded-xl bg-[color-mix(in_srgb,var(--order-ink,#15231f)_5%,var(--op-surface))] transition-colors",
                  stockInk,
                  "disabled:opacity-50",
                )}
                aria-label="Refresh stock"
              >
                <RefreshCw
                  className={cn("size-4", loading && "animate-spin")}
                  aria-hidden
                />
              </button>
            </div>

            {/* Mobile: status filters, same options as desktop */}
            {(rows.length > 0 || loading) && (
              <div className="border-b border-[color-mix(in_srgb,var(--order-ink,#15231f)_10%,transparent)] px-2 pb-2.5 pt-0.5 md:hidden">
                <StockFilterBar
                  variant="bar"
                  size="touch"
                  value={statusFilter}
                  counts={stockCounts}
                  onChange={setStatusFilter}
                />
              </div>
            )}

            {/* Show the active pricing filter when the Filters panel is closed */}
            {!mobileFiltersOpen && describeStockFilter(statusFilter) ? (
              <div className="flex items-center gap-2 px-2.5 pb-2 md:hidden">
                <span
                  className={cn(
                    "inline-flex h-9 flex-1 items-center justify-between rounded-2xl border px-3 text-[12px] font-semibold",
                    stockHair,
                    "bg-[color-mix(in_srgb,var(--pos-primary,#0f766e)_8%,var(--op-surface))]",
                    stockInk,
                  )}
                >
                  {describeStockFilter(statusFilter)}
                  <button
                    type="button"
                    onClick={() => setStatusFilter("all")}
                    className="ml-2 text-[11px] font-semibold text-[var(--pos-primary,#0f766e)]"
                  >
                    Clear
                  </button>
                </span>
              </div>
            ) : null}

            {/* Mobile: secondary filters panel */}
            {mobileFiltersOpen ? (
              <div className="space-y-2.5 border-t border-[color-mix(in_srgb,var(--order-ink,#15231f)_10%,transparent)] px-2.5 py-2.5 md:hidden">
                <StockFilterBar
                  variant="panels"
                  value={statusFilter}
                  counts={stockCounts}
                  onChange={setStatusFilter}
                />
                <div className="grid grid-cols-2 gap-2">
                  {!isBranchLockedRole ? (
                    <label className="col-span-2 block min-w-0">
                      <span
                        className={cn(
                          "mb-1 block text-[10px] font-semibold uppercase tracking-[0.1em]",
                          stockMute,
                        )}
                      >
                        Branch
                      </span>
                      <select
                        value={branchId}
                        onChange={(e) => onChangeBranch(e.target.value)}
                        className={cn(
                          "h-12 w-full cursor-pointer rounded-2xl border bg-white px-3 text-[15px]",
                          stockHair,
                          stockInk,
                        )}
                        aria-label="Branch"
                      >
                        <option value="">Choose branch…</option>
                        {branches
                          .filter((b) => b.active || b.id === branchId)
                          .map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.name}
                            </option>
                          ))}
                      </select>
                    </label>
                  ) : null}
                  <div className="min-w-0">
                    <span
                      className={cn(
                        "mb-1 block text-[10px] font-semibold uppercase tracking-[0.1em]",
                        stockMute,
                      )}
                    >
                      Category
                    </span>
                    <StockFilterMenu
                      className="w-full [&_button]:h-12 [&_button]:rounded-2xl [&_button]:text-[13px]"
                      label="Category"
                      value={categoryId}
                      options={categoryFilterOptions}
                      onChange={setCategoryId}
                      disabled={!branchId}
                      wide
                    />
                  </div>
                  <div className="min-w-0">
                    <span
                      className={cn(
                        "mb-1 block text-[10px] font-semibold uppercase tracking-[0.1em]",
                        stockMute,
                      )}
                    >
                      Supplier
                    </span>
                    <StockFilterMenu
                      className="w-full [&_button]:h-12 [&_button]:rounded-2xl [&_button]:text-[13px]"
                      label="Supplier"
                      value={supplierId}
                      options={supplierFilterOptions}
                      onChange={setSupplierId}
                      disabled={!branchId || suppliers.length === 0}
                      wide
                    />
                  </div>
                  <div className="col-span-2 min-w-0">
                    <span
                      className={cn(
                        "mb-1 block text-[10px] font-semibold uppercase tracking-[0.1em]",
                        stockMute,
                      )}
                    >
                      Sort
                    </span>
                    <StockFilterMenu
                      className="w-full [&_button]:h-12 [&_button]:rounded-2xl [&_button]:text-[13px]"
                      label="Sort"
                      value={sortKey}
                      options={sortFilterOptions}
                      onChange={applySortPreset}
                      disabled={!branchId}
                    />
                  </div>
                </div>
              </div>
            ) : null}

            {/* Desktop: dense one-row toolbar */}
            <div
              className={cn(
                "hidden flex-wrap items-center gap-x-1.5 gap-y-1 px-1.5 py-1 md:flex",
              )}
            >
              {(rows.length > 0 || loading) && (
                <StockFilterBar
                  variant="bar"
                  value={statusFilter}
                  counts={stockCounts}
                  onChange={setStatusFilter}
                />
              )}

              <span className="relative min-w-0 flex-1 basis-[8rem]">
                <Search
                  className="pointer-events-none absolute left-2 top-1/2 size-3 -translate-y-1/2 text-[color-mix(in_srgb,var(--order-ink,#15231f)_40%,transparent)]"
                  aria-hidden
                />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search…"
                  className={cn(stockTool, "w-full pl-7")}
                  aria-label="Search stock"
                />
              </span>

              {!isBranchLockedRole ? (
                <select
                  value={branchId}
                  onChange={(e) => onChangeBranch(e.target.value)}
                  className={cn(
                    stockTool,
                    "w-[8.25rem] cursor-pointer py-0",
                  )}
                  aria-label="Branch"
                >
                  <option value="">Branch…</option>
                  {branches
                    .filter((b) => b.active || b.id === branchId)
                    .map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                </select>
              ) : null}

              <StockFilterMenu
                className="w-[8.75rem]"
                label="Category"
                value={categoryId}
                options={categoryFilterOptions}
                onChange={setCategoryId}
                disabled={!branchId}
                wide
              />

              <StockFilterMenu
                className="w-[9.5rem]"
                label="Supplier"
                value={supplierId}
                options={supplierFilterOptions}
                onChange={setSupplierId}
                disabled={!branchId || suppliers.length === 0}
                wide
              />

              <StockFilterMenu
                className="w-[9.25rem]"
                label="Sort"
                value={sortKey}
                options={sortFilterOptions}
                onChange={applySortPreset}
                disabled={!branchId}
                align="end"
              />

              <StockDisplayToggle
                value={display}
                onChange={setDisplayMode}
                size="compact"
              />
              <button
                type="button"
                onClick={() => void load()}
                disabled={loading || !branchId}
                className={cn(
                  stockTool,
                  "inline-flex size-7 shrink-0 items-center justify-center px-0",
                  "hover:border-[var(--pos-primary,#0f766e)] hover:text-[var(--pos-primary,#0f766e)]",
                  "disabled:opacity-50",
                )}
                aria-label="Refresh stock"
              >
                <RefreshCw
                  className={cn("size-3.5", loading && "animate-spin")}
                  aria-hidden
                />
              </button>
            </div>
          </div>

          {branchId ? (
            <div className="hidden md:block">
              <PriceCleanupBar
                status={priceStatus}
                counts={priceCounts}
                listTotal={totalElements}
                listLoading={loading}
                matchAll={priceMatchAll}
                onStatus={onPriceStatus}
                onSelectAll={onSelectAllPrices}
              />
            </div>
          ) : null}

          {priceSelectionCount > 0 ? (
            <div
              className={cn(
                "flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2 md:py-1.5",
                stockHair,
                "bg-[color-mix(in_srgb,var(--pos-primary,#0f766e)_8%,var(--op-surface))]",
              )}
            >
              <span className={cn("text-[13px] font-semibold tabular-nums md:text-[12px]", stockInk)}>
                {priceSelectionCount.toLocaleString("en-KE")}{" "}
                {priceSelectionCount === 1 ? "item" : "items"} selected
              </span>
              <div className="flex items-center gap-1.5">
                {canCatalogWrite ? (
                  <button
                    type="button"
                    className="h-11 rounded-2xl bg-[var(--pos-primary,#0f766e)] px-3.5 text-[13px] font-semibold text-white md:h-7 md:rounded-xl md:px-2 md:text-[12px]"
                    onClick={openPriceEditor}
                  >
                    Edit prices
                  </button>
                ) : null}
                <button
                  type="button"
                  className={cn(
                    "h-11 rounded-2xl px-3 text-[13px] font-medium md:h-7 md:rounded-xl md:px-2 md:text-[12px]",
                    stockMute,
                  )}
                  onClick={() => {
                    setPriceMatchAll(false);
                    setPriceSelectedIds(new Set());
                  }}
                >
                  Clear
                </button>
              </div>
            </div>
          ) : null}

          {error ? (
            <p className="border-b border-[var(--bs-bad-line,#fecaca)] bg-[var(--bs-bad-bg,#fef2f2)] px-3 py-1.5 text-xs text-[var(--bs-bad,#b91c1c)]">
              {error}
            </p>
          ) : null}

          {canWrite && rows.length > 0 ? (
            <p
              className={cn(
                "border-b px-3 py-2 text-[12px] sm:text-[11px]",
                stockHair,
                "bg-[color-mix(in_srgb,var(--pos-primary,#0f766e)_5%,var(--op-surface))] text-[var(--order-ink,#15231f)]",
              )}
            >
              <span className="font-semibold text-[var(--pos-primary,#0f766e)]">
                {display === "grid" ? "Tap a product to edit" : "Tap any row to edit"}
              </span>
              <span className={stockMute}>
                {" "}
                · stock, selling price, buying price and catalog
              </span>
            </p>
          ) : !canWrite && !canCatalogWrite && rows.length > 0 ? (
            <p
              className={cn(
                "border-b px-3 py-1.5 text-[11px]",
                stockHair,
                stockMute,
              )}
            >
              View-only — ask an admin for stock or catalog edit access.
            </p>
          ) : null}

          {!branchId ? (
            <div className="flex flex-col items-center justify-center gap-2 px-4 py-12 text-center">
              <Package
                className="size-6 text-[color-mix(in_srgb,var(--order-ink,#15231f)_26%,transparent)]"
                aria-hidden
              />
              <p className={cn("max-w-sm text-[13px]", stockMute)}>
                {isBranchLockedRole
                  ? "Your account is not assigned to a branch. Contact your administrator."
                  : "Choose a branch to see in-store stock."}
              </p>
            </div>
          ) : loading ? (
            <StockListSkeleton />
          ) : filteredRows.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 px-4 py-12 text-center text-[13px]">
              <Package
                className="size-6 text-[color-mix(in_srgb,var(--order-ink,#15231f)_26%,transparent)]"
                aria-hidden
              />
              <p className={cn("font-medium", stockInk)}>
                {loadingMore || hasMore
                  ? "Loading more products…"
                  : emptyMessage}
              </p>
              {!loadingMore && !hasMore ? (
                statusFilter !== "all" ? (
                  <button
                    type="button"
                    onClick={() => setStatusFilter("all")}
                    className={cn(
                      "mt-1 rounded-lg bg-white px-2.5 py-1 text-[12px] font-semibold ring-1 ring-black/[0.05] transition-colors",
                      stockMute,
                      "hover:text-[var(--pos-primary,#0f766e)]",
                    )}
                  >
                    Show all items
                  </button>
                ) : (
                  <p className="text-[11px]">
                    Try another category, supplier, or search.
                  </p>
                )
              ) : null}
              <div ref={sentinelRef} className="h-1 w-full" aria-hidden />
            </div>
          ) : (
            <div className="pb-4 selection:bg-[color-mix(in_srgb,var(--pos-primary,#0f766e)_16%,transparent)]">
              {display === "grid" ? (
                <div className="grid grid-cols-2 gap-2 p-2 sm:grid-cols-3 sm:gap-2.5 sm:p-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                  {filteredRows.map((row) => (
                    <StockGridCard
                      key={row.id}
                      row={row}
                      currency={currency}
                      canWrite={canWrite}
                      canCatalogWrite={canCatalogWrite}
                      onOpenEdit={(focus) => startEdit(row, focus)}
                    />
                  ))}
                </div>
              ) : (
              <>
              {/* Mobile / tablet: stacked cards — edit stock without horizontal scroll */}
              <div
                className={cn(
                  "divide-y md:hidden",
                  "divide-[color-mix(in_srgb,var(--order-ink,#15231f)_9%,transparent)]",
                )}
              >
                {filteredRows.map((row) => (
                  <StockMobileCard
                    key={row.id}
                    row={row}
                    currency={currency}
                    canWrite={canWrite}
                    canCatalogWrite={canCatalogWrite}
                    onOpenEdit={(focus) => startEdit(row, focus)}
                  />
                ))}
              </div>

              {/* Desktop: full spreadsheet */}
              <div
                ref={shellRef}
                className={stockTableScroll}
              >
                <div
                  ref={guideRef}
                  className={sheetStyles.guide}
                  hidden
                  aria-hidden
                />
                <table
                  className="table-fixed border-collapse text-left"
                  style={{ width: "var(--stock-table-min-width)" }}
                >
                  <colgroup>
                    {STOCK_COLUMN_ORDER.map((col) => (
                      <col
                        key={col}
                        style={{ width: `var(${STOCK_COL_CSS_VARS[col]})` }}
                      />
                    ))}
                  </colgroup>
                  <thead>
                    <tr>
                      <StockSortHeader
                        col="name"
                        label="Product"
                        sortKey={sortKey}
                        sortDir={sortDir}
                        onSort={toggleColumnSort}
                        resizeHandle={renderColHandle("product")}
                      />
                      <th className={cn(stockHeadCell, "group/stock-col")}>
                        Family
                        {renderColHandle("family")}
                      </th>
                      <th className={cn(stockHeadCell, "group/stock-col")}>
                        Variant
                        {renderColHandle("variant")}
                      </th>
                      <th className={cn(stockHeadCell, "group/stock-col")}>
                        Category
                        {renderColHandle("category")}
                      </th>
                      <th className={cn(stockHeadCell, "group/stock-col")}>
                        Shelf
                        {renderColHandle("shelf")}
                      </th>
                      <th
                        className={cn(
                          stockHeadCell,
                          "group/stock-col text-right",
                        )}
                      >
                        Stock
                        {canWrite ? (
                          <span className="ml-1 font-normal opacity-70">
                            · tap
                          </span>
                        ) : null}
                        {renderColHandle("inStore")}
                      </th>
                      <StockSortHeader
                        col="buy"
                        label="Buy"
                        sortKey={sortKey}
                        sortDir={sortDir}
                        onSort={toggleColumnSort}
                        align="right"
                        resizeHandle={renderColHandle("buy")}
                      />
                      <StockSortHeader
                        col="sell"
                        label="Sell"
                        sortKey={sortKey}
                        sortDir={sortDir}
                        onSort={toggleColumnSort}
                        align="right"
                        resizeHandle={renderColHandle("sell")}
                      />
                      <th className={cn(stockHeadCell, "group/stock-col")}>
                        Status
                        {renderColHandle("status")}
                      </th>
                      <th
                        className={cn(
                          stockHeadCell,
                          "group/stock-col text-right",
                        )}
                      >
                        Edit
                        {renderColHandle("edit")}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRows.map((row) => (
                      <StockRowItem
                        key={row.id}
                        row={row}
                        currency={currency}
                        canWrite={canWrite}
                        canCatalogWrite={canCatalogWrite}
                        savingCatalog={savingCatalogId === row.id}
                        onOpenEdit={(focus) => startEdit(row, focus)}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
              </>
              )}

              {loadingMore ? <StockMoreSkeleton /> : null}
              <div ref={sentinelRef} className="h-8 w-full" aria-hidden />
              {!hasMore && rows.length > 0 ? (
                <p
                  className={cn(
                    "border-t px-3 py-1.5 text-center text-[11px]",
                    stockHair,
                    "text-[color-mix(in_srgb,var(--order-ink,#15231f)_40%,transparent)]",
                  )}
                >
                  End of list
                </p>
              ) : null}
            </div>
          )}
        </div>
      </div>
      <StockRowDialog
        row={editRow}
        open={editId != null}
        focus={editFocus}
        theme={theme}
        currency={currency}
        canWrite={canWrite}
        canCatalogWrite={canCatalogWrite}
        categories={categories}
        itemTypes={itemTypes}
        aisles={aisles}
        editQty={editQty}
        editCost={editCost}
        savingStock={savingEdit}
        savingCatalog={savingCatalogId === editRow?.id}
        onEditQtyChange={setEditQty}
        onEditCostChange={setEditCost}
        onOpenChange={(next) => {
          if (!next) cancelEdit();
        }}
        onSaveStock={() => {
          if (editRow) void saveEdit(editRow);
        }}
        onSaveFamily={(value) => {
          if (editRow) void saveFamily(editRow, value);
        }}
        onSaveVariant={(value) => {
          if (editRow) void saveVariant(editRow, value);
        }}
        onSaveCategory={(value) => {
          if (editRow) void saveCategory(editRow, value);
        }}
        onSaveDepartment={(value) => {
          if (editRow) void saveDepartment(editRow, value);
        }}
        onSaveShelf={(value) => {
          if (editRow) void saveShelf(editRow, value);
        }}
        onSaveBuyPrice={(value) => {
          if (editRow) void saveBuyPrice(editRow, value);
        }}
        onSaveSellPrice={(value) => {
          if (editRow) void saveSellPrice(editRow, value);
        }}
        onOpenPackage={(kind) => {
          if (editRow) setPackageTarget({ kind, row: editRow });
        }}
      />
      <BulkPriceEditor
        open={priceEditorOpen}
        onOpenChange={setPriceEditorOpen}
        currencyCode={currency}
        selectionCount={priceSelectionCount}
        target={priceEditorTarget}
        onApplied={(updated) => {
          setPriceMatchAll(false);
          setPriceSelectedIds(new Set());
          void load();
          toast.success(
            updated === 0
              ? "No prices changed."
              : `Updated prices on ${updated.toLocaleString("en-KE")} ${updated === 1 ? "item" : "items"}.`,
          );
        }}
      />
      <PackagePriceDialog
        open={packageTarget != null}
        onOpenChange={(next) => {
          if (!next) setPackageTarget(null);
        }}
        title={
          packageTarget
            ? `${
                packageTarget.kind === "editCost"
                  ? "Package cost"
                  : "Buy in a package"
              } — ${packageTarget.row.name}`
            : "Buy in a package"
        }
        priceLabel={`Buying price (${currency})`}
        unitNoun="units"
        currency={currency}
        decimals={packageTarget?.kind === "editCost" ? 4 : 2}
        onApply={async (unitPrice) => {
          const target = packageTarget;
          if (!target) return;
          // Stock-in cost is still a draft until Save, so only the reference buy
          // price is patched straight away.
          if (target.kind === "editCost") {
            setEditCost(String(unitPrice));
            return;
          }
          await saveBuyPrice(target.row, String(unitPrice));
        }}
      />
      </div>
    </div>
  );
}
