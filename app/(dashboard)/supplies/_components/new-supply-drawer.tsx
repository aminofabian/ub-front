"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  Loader2,
  PackagePlus,
  Plus,
  Trash2,
} from "lucide-react";

import { FormDrawer, FormDrawerMessageBanner } from "@/components/form-drawer";
import { CashierCreateProductModal } from "@/components/cashier/cashier-create-product-modal";
import { Button } from "@/components/ui/button";
import { useDashboard } from "@/components/dashboard-provider";
import { useFeatureFlags } from "@/components/providers/tenant-provider";
import {
  addItemSupplierLink,
  addSupplyBatchExpense,
  createItemPackOption,
  fetchSellPriceSuggestion,
  fetchSupplierById,
  fetchSupplierItemLinks,
  fetchSuppliersPage,
  postPathBSession,
  postSellingPrice,
  type ItemLinkPackOfferRecord,
  type ItemSummaryRecord,
  type SupplierItemLinkRecord,
  type SupplierRecord,
} from "@/lib/api";
import { APP_ROUTES } from "@/lib/config";
import { costIssuesSellsAtLossHref, isSellBelowCost } from "@/lib/margin-guard";
import { toast } from "sonner";
import { helpHostUrl } from "@/lib/help/help-url";
import { posBrandThemeStyle } from "@/lib/brand-theme";
import { itemCatalogDisplayTitle } from "@/lib/cashier-item-display";
import { isBranchLockedRole } from "@/lib/branch-access";
import { nextIdempotencyKey } from "@/lib/idempotency-key";
import { ONBOARDING_TARGETS } from "@/lib/onboarding-tour";
import { useScopeChangeGuard } from "@/hooks/use-scope-change-guard";
import { useSupplyReceiveLayout } from "@/hooks/use-supply-receive-layout";
import { hasPermission, Permission } from "@/lib/permissions";
import { POS_CASHIER_CAPABILITY_FLAGS } from "@/lib/pos-cashier-capabilities";
import { canAdminEditOnHandStock } from "@/lib/set-on-hand-stock";
import { canLinkSupplierProducts, canWriteSuppliers } from "@/lib/supplier-access";
import { QuickAddSupplierDialog } from "@/components/procurement/quick-add-supplier-dialog";
import { displaySupplierName } from "@/lib/supplier-display";
import { getSessionTenantId } from "@/lib/auth";
import {
  clearNewSupplyDraft,
  loadNewSupplyDraft,
  mergeNewSupplyRowsOntoLinks,
  newSupplyDraftHasProgress,
  saveNewSupplyDraft,
  type SupplyDraftRowPersisted,
} from "@/lib/supply-draft-storage";
import {
  buildSupplyClientDraftJson,
  clearSupplyPathBDraftLines,
  composeSupplySessionNotes,
  ensureSupplyPathBSession,
  findLatestSupplyPathBDraft,
  loadSupplyPathBDraftSession,
  parseSupplyClientDraftJson,
  parseSupplyNotesParts,
  pathBLineToSyncFields,
  syncSupplyPathBLines,
  type SyncableSupplyRow,
} from "@/lib/supply-pathb-draft-sync";
import { isMultiUnitPackSku, packSkuContentsLabel } from "@/lib/pack-sell-sku";
import { posTileThumbUrl } from "@/lib/pos-tile-thumb";
import { cn } from "@/lib/utils";
import { todayYmdLocal } from "@/lib/ymd-date";

import { supBtnPrimary } from "../../suppliers/_components/supplier-ui-tokens";
import { DeliverySetupSection } from "./delivery-setup-section";
import {
  LinkSupplierProductModal,
  type LinkSupplierProductDraft,
} from "./add-supply-line-modal";
import {
  nsdAlert,
  nsdTableCell,
  nsdTableHead,
  nsdTableRow,
  nsdTableRowNeed,
  nsdTableRowReady,
  nsdTableTh,
  nsdEntryLaneCell,
  nsdEntryLaneHead,
  nsdReadoutCell,
  nsdStickyProductCell,
  nsdStickyProductHead,
  SupplyDrawerSection,
  SupplyEmptyState,
  SupplyLinesToolbar,
  SupplyLoadingInline,
  SupplyTableSkeleton,
  SupplyWorkflowRail,
} from "./new-supply-drawer-ui";
import { ProductPickCell } from "./product-pick-cell";
import { SupplyDraftLineCard } from "./supply-draft-line-card";
import { SupplyShelfTile } from "./supply-shelf-tile";
import { SupplyPackGuideHintButton } from "./supply-pack-guide-drawer";
import {
  linkReorderLevel,
  rowReferenceCost,
  SupplyCostCell,
  SupplyExpiryCell,
  SupplyLineTotalCell,
  SupplyQtyCell,
} from "./supply-line-metric-cells";
import {
  formatSupplyMoney,
  supplyEntryQty,
  supplyLineTotal,
  supplyMarginCost,
  supplyPackSell,
  supplyPackUnitLabel,
  supplyRetailRevenue,
  pieceEntryBreakdown,
  postedPackSkuQty,
  supplyStockQty,
  supplyUnitCost,
  toCatalogSellPrice,
  toPackEntry,
  toPackLineSell,
  toPieceLineSell,
  toUnitEntry,
  type SupplyPackMode,
} from "@/lib/supply-pack-math";
import { WholesalePackStamp } from "@/components/pack/wholesale-pack-stamp";
import { resolveSupplyPackDefaults } from "./supply-pack-qty-modal";
import {
  formatSupplyMargin,
  SupplyShelfPriceCell,
  type ShelfPriceHint,
} from "./supply-shelf-price-cell";
import {
  SupplyDrawerSummaryPanel,
  type SupplySlipLine,
} from "./supply-drawer-summary";
import { SupplyReceiptDrawer } from "./supply-receipt-drawer";
import { formatSupplyMoneyCompact } from "./supplies-shared";

function receivedLocalToYmd(receivedAtLocal: string): string {
  const t = receivedAtLocal.trim();
  if (t.length >= 10) {
    return t.slice(0, 10);
  }
  return todayYmdLocal();
}

type NsdField = "qty" | "cost" | "total" | "retail" | "expiry";

function focusNsdField(rowKey: string, field: NsdField) {
  window.requestAnimationFrame(() => {
    const roots = document.querySelectorAll<HTMLElement>(
      `[data-nsd-row="${rowKey}"]`,
    );
    if (roots.length === 0) {
      return;
    }
    // A line can be mounted twice (phone card and desktop tile). Focus the copy
    // that is actually on screen.
    const root =
      Array.from(roots).find((node) => node.offsetParent !== null) ?? roots[0];
    root.scrollIntoView({ block: "nearest" });
    const el = root.querySelector(`[data-nsd-${field}]`) as HTMLElement | null;
    if (!el) {
      return;
    }
    if (el instanceof HTMLInputElement) {
      el.focus();
      el.select();
      return;
    }
    const nested = el.querySelector("button, input") as HTMLElement | null;
    nested?.focus();
  });
}

export type SupplyDraftRow = {
  key: string;
  source: "linked" | "adhoc";
  link?: SupplierItemLinkRecord;
  item: ItemSummaryRecord | null;
  qtyStr: string;
  unitStr: string;
  sellPriceStr: string;
  sellPriceTouched: boolean;
  expiry: string;
  /** Manufacturer's lot number; the server requires it (with an expiry) for medicines. */
  lot?: string;
  serverLineId?: string | null;
  packMode?: SupplyPackMode | null;
  /** Saved item pack option id when pack mode came from a saved option. */
  packOptionId?: string | null;
};

function newRowKey(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `r-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function roundMoney2(n: number): number {
  return Math.round(n * 100) / 100;
}

function parsePositiveQty(raw: string): number | null {
  const t = raw.trim();
  if (!t) {
    return null;
  }
  const n = Number(t);
  if (!Number.isFinite(n) || n <= 0) {
    return null;
  }
  return n;
}

function parseNonNeg(raw: string): number | null {
  const t = raw.trim();
  if (!t) {
    return null;
  }
  const n = Number(t);
  if (!Number.isFinite(n) || n < 0) {
    return null;
  }
  return n;
}

function parseRetailPrice(raw: string): number | null {
  const t = raw.trim();
  if (!t) {
    return null;
  }
  const n = Number(t);
  if (!Number.isFinite(n) || n < 0.01) {
    return null;
  }
  return roundMoney2(n);
}

function parseMoneyApi(v: number | string | null | undefined): number | null {
  if (v == null) {
    return null;
  }
  const n = typeof v === "number" ? v : Number(String(v).trim());
  return Number.isFinite(n) ? n : null;
}

function localDateYmdFromDatetimeLocal(isoLocal: string): string {
  const d = new Date(isoLocal);
  if (!Number.isFinite(d.getTime())) {
    const fallback = new Date();
    const y = fallback.getFullYear();
    const m = String(fallback.getMonth() + 1).padStart(2, "0");
    const day = String(fallback.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

type RowPricingHint = ShelfPriceHint;

/** Parses `rowPricingDepsKey` segment `itemId:unitStr` for this item. */
function draftBuyingUnitFromPricingKey(
  depsKey: string,
  itemId: string,
): number | null {
  if (!depsKey) {
    return null;
  }
  const prefix = `${itemId}:`;
  for (const segment of depsKey.split(";")) {
    if (segment.startsWith(prefix)) {
      const raw = segment.slice(prefix.length);
      const u = parseNonNeg(raw);
      if (u != null && u > 0) {
        return u;
      }
      return null;
    }
  }
  return null;
}

/** Prefer last/default link cost, then catalog buying price; treat 0 / blank as unset. */
function positiveMoneyStr(raw: number | string | null | undefined): string {
  if (raw == null || String(raw).trim() === "") {
    return "";
  }
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) {
    return "";
  }
  return n.toFixed(2);
}

function linkSeedUnitCost(link: SupplierItemLinkRecord): string {
  return (
    positiveMoneyStr(link.lastCostPrice) ||
    positiveMoneyStr(link.defaultCostPrice) ||
    positiveMoneyStr(link.catalogBuyingPrice)
  );
}

function linkSeedShelfPrice(link: SupplierItemLinkRecord): string {
  return positiveMoneyStr(link.catalogShelfPrice);
}

function unitCostMissing(unitStr: string): boolean {
  const n = parseNonNeg(unitStr);
  return n == null || n <= 0;
}

function rowItemId(row: SupplyDraftRow): string | null {
  if (row.source === "linked" && row.link) {
    return row.link.itemId;
  }
  return row.item?.id ?? null;
}

function rowLabel(row: SupplyDraftRow): string {
  if (row.source === "linked" && row.link) {
    return row.link.itemName;
  }
  return row.item ? itemCatalogDisplayTitle(row.item) : "—";
}

function rowSku(row: SupplyDraftRow): string {
  if (row.source === "linked" && row.link) {
    return row.link.sku;
  }
  return row.item?.sku ?? "—";
}

function rowBarcode(row: SupplyDraftRow): string {
  if (row.source === "linked" && row.link) {
    return row.link.barcode?.trim() || "—";
  }
  return row.item?.barcode?.trim() || "—";
}

function rowLineSearchHaystack(row: SupplyDraftRow): string {
  const parts = [
    rowLabel(row),
    rowSku(row),
    rowBarcode(row),
    rowItemId(row),
    row.source === "linked" ? row.link?.supplierSku : null,
  ];
  return parts
    .filter((p): p is string => Boolean(p && p !== "—"))
    .join(" ")
    .toLowerCase();
}

function rowMatchesLineSearch(row: SupplyDraftRow, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) {
    return true;
  }
  return rowLineSearchHaystack(row).includes(q);
}

function rowStock(row: SupplyDraftRow): number | null {
  // Prefer branch on-hand from catalog detail when hydrated.
  if (row.item?.stockQty != null && String(row.item.stockQty).trim() !== "") {
    const n = Number(row.item.stockQty);
    return Number.isFinite(n) ? n : null;
  }
  if (row.source === "linked" && row.link?.currentStock != null) {
    const n = Number(row.link.currentStock);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/**
 * True when the line's product is itself a multi-unit pack (Tray, Crate…).
 * The grid counts that line in singles. Save divides by the pack size so the
 * server's one expansion puts those singles on the shelf, not singles × size.
 */
function rowPackSkuSource(row: SupplyDraftRow) {
  if (row.item) return row.item;
  if (!row.link) return null;
  return {
    packageVariant: row.link.packageVariant,
    variantOfItemId: row.link.variantOfItemId,
    packageUnitsPerSale: row.link.packageUnitsPerSale,
    variantName: row.link.variantName,
  };
}

function rowIsPackSku(row: SupplyDraftRow): boolean {
  return isMultiUnitPackSku(rowPackSkuSource(row));
}

/** Base units in one of this SKU (30 for a tray). Null when it is not a multi-unit pack. */
function rowUnitsPerSale(row: SupplyDraftRow): number | null {
  if (!rowIsPackSku(row)) return null;
  const raw =
    row.item?.packageUnitsPerSale ??
    row.link?.packageUnitsPerSale ??
    null;
  const n = raw == null || raw === "" ? NaN : Number(raw);
  return Number.isFinite(n) && n > 1 ? n : null;
}

/**
 * Quantity in this SKU's own unit. Singles typed on a tray are divided by the
 * tray size so the server's one expansion lands back on those singles.
 */
function postedCatalogQty(row: SupplyDraftRow): number | null {
  const buying = rowPack(row);
  if (buying) return supplyStockQty(row.qtyStr, buying);
  const typed = parsePositiveQty(row.qtyStr);
  if (typed == null) return null;
  const countingPacks = Boolean(
    row.packMode && row.packMode.unitsPerPack > 1,
  );
  return postedPackSkuQty(typed, rowUnitsPerSale(row), countingPacks);
}

/** "300 singles · 10 trays" while a pack SKU is counted in singles. */
function rowReceiveCaption(row: SupplyDraftRow): string | null {
  if (row.packMode && row.packMode.unitsPerPack > 1) return null;
  const units = rowUnitsPerSale(row);
  const typed = parsePositiveQty(row.qtyStr);
  if (units == null || typed == null) return null;
  const name =
    row.link?.variantName?.trim() ||
    row.item?.variantName?.trim() ||
    "tray";
  return pieceEntryBreakdown(typed, units, name);
}

/** "1 tray = 30 pcs" for pack-SKU lines; null otherwise. */
function rowPackSkuHint(row: SupplyDraftRow): string | null {
  if (!rowIsPackSku(row)) return null;
  const source = row.item ?? row.link;
  return (
    packSkuContentsLabel({
      packageVariant: source?.packageVariant,
      variantOfItemId: source?.variantOfItemId,
      packageUnitsPerSale: source?.packageUnitsPerSale,
      variantName: source?.variantName,
    }) ?? "Already a pack"
  );
}

function rowPack(row: SupplyDraftRow): SupplyPackMode | null {
  if (rowIsPackSku(row)) return null;
  if (row.packMode && row.packMode.unitsPerPack > 0) return row.packMode;
  return null;
}

function applyRowPackMode(
  row: SupplyDraftRow,
  next: SupplyPackMode | null,
  packOptionId?: string | null,
): SupplyDraftRow {
  const current = rowPack(row);
  if (!next) {
    if (!current) return { ...row, packMode: null, packOptionId: null };
    const converted = toUnitEntry(
      row.qtyStr,
      row.unitStr,
      current.unitsPerPack,
    );
    const sell = parseNonNeg(row.sellPriceStr);
    const sellStr =
      sell != null
        ? formatSupplyMoney(toPieceLineSell(sell, current.unitsPerPack))
        : row.sellPriceStr;
    return {
      ...row,
      ...converted,
      sellPriceStr: sellStr,
      packMode: null,
      packOptionId: null,
    };
  }
  const packCost = current
    ? parseNonNeg(row.unitStr)
    : (() => {
        const converted = toPackEntry(
          row.qtyStr,
          row.unitStr,
          next.unitsPerPack,
        );
        return parseNonNeg(converted.unitStr);
      })();
  const sell = parseNonNeg(row.sellPriceStr);
  const sellStr =
    sell != null
      ? formatSupplyMoney(
          toPackLineSell(sell, next.unitsPerPack, packCost, row.item),
        )
      : row.sellPriceStr;
  if (current) {
    return {
      ...row,
      sellPriceStr: sellStr,
      packMode: next,
      packOptionId: packOptionId ?? null,
    };
  }
  const converted = toPackEntry(row.qtyStr, row.unitStr, next.unitsPerPack);
  return {
    ...row,
    ...converted,
    sellPriceStr: sellStr,
    packMode: next,
    packOptionId: packOptionId ?? null,
  };
}

/** Saved pack shapes offered by the row's supplier link (Unit-only when empty). */
function rowSavedPacks(row: SupplyDraftRow): ItemLinkPackOfferRecord[] | null {
  return row.link?.packs && row.link.packs.length > 0 ? row.link.packs : null;
}

function rowCatalogPack(
  row: SupplyDraftRow,
): { size: number; unit: string } | null {
  if (rowIsPackSku(row)) return null;
  const size = Number(row.link?.packSize ?? row.item?.packageUnitsPerSale);
  if (!Number.isFinite(size) || size <= 1) return null;
  const unit = row.link?.packUnit?.trim() || "pack";
  return { size, unit };
}

function rowPackDefaults(row: SupplyDraftRow) {
  const units = rowUnitsPerSale(row);
  return resolveSupplyPackDefaults({
    productLabel: rowLabel(row) === "—" ? null : rowLabel(row),
    packUnit: rowIsPackSku(row)
      ? row.link?.variantName || row.item?.variantName || row.link?.packUnit
      : row.link?.packUnit,
    packSize: units ?? row.link?.packSize,
    packageUnitsPerSale:
      row.item?.packageUnitsPerSale ?? row.link?.packageUnitsPerSale,
  });
}

/** Persist custom pack shapes the operator asked to remember, keyed by row key. */
async function persistRememberedPacks(
  rows: SupplyDraftRow[],
  canSave: boolean,
): Promise<Map<string, string>> {
  const ids = new Map<string, string>();
  if (!canSave) return ids;
  for (const row of rows) {
    const pack = rowPack(row);
    if (!pack || row.packOptionId || !pack.remember) continue;
    const itemId = rowItemId(row);
    if (!itemId) continue;
    const existing = row.link?.packs?.find(
      (p) =>
        (p.packUnit || "pack").toLowerCase() ===
          (pack.packUnit || "pack").toLowerCase() &&
        Number(p.unitsPerPack) === pack.unitsPerPack,
    );
    if (existing) {
      ids.set(row.key, existing.id);
      continue;
    }
    try {
      const created = await createItemPackOption(itemId, {
        packUnit: pack.packUnit || "pack",
        unitsPerPack: pack.unitsPerPack,
        innerPackUnit: pack.innerPackUnit ?? null,
        innerPackCount: pack.innerPackCount ?? null,
        baseUnitsPerInner: pack.baseUnitsPerInner ?? null,
      });
      ids.set(row.key, created.id);
    } catch {
      // Shape already exists (409) or no permission: keep the receipt line working.
    }
  }
  return ids;
}

function applyOnHandToRows(
  prev: SupplyDraftRow[],
  itemId: string,
  nextStock: number,
): SupplyDraftRow[] {
  return prev.map((r) => {
    if (rowItemId(r) !== itemId) {
      return r;
    }
    if (r.source === "linked" && r.link) {
      return { ...r, link: { ...r.link, currentStock: nextStock } };
    }
    if (r.item) {
      return {
        ...r,
        item: { ...r.item, stockQty: nextStock },
      };
    }
    return r;
  });
}

function linePayload(row: SupplyDraftRow): {
  description: string;
  amountMoney: number;
  suggestedItemId: string;
} | null {
  const itemId = rowItemId(row);
  if (!itemId) {
    return null;
  }
  const qty = supplyStockQty(row.qtyStr, rowPack(row));
  const unit = supplyUnitCost(row.unitStr, rowPack(row));
  if (qty == null || unit == null) {
    return null;
  }
  const amountMoney = supplyLineTotal(row.qtyStr, row.unitStr, rowPack(row));
  if (amountMoney == null || amountMoney <= 0) {
    return null;
  }
  const sku = rowSku(row);
  return {
    description: `${rowLabel(row)} (${sku})`,
    amountMoney,
    suggestedItemId: itemId,
  };
}

type NewSupplyDrawerProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPosted: () => void;
  /** Pre-select a vendor when opening from the suppliers page. */
  initialSupplier?: SupplierRecord | null;
  /** Override the drawer heading, e.g. "Add supplies" from the business hub. */
  title?: string;
  description?: string;
};

export function NewSupplyDrawer({
  open,
  onOpenChange,
  onPosted,
  initialSupplier = null,
  title = "Record supplies directly",
  description = "Records what arrived straight into stock — no purchase order needed. Enter what came and what it cost; stock goes up when you tap Add to stock.",
}: NewSupplyDrawerProps) {
  const {
    branches,
    branchId,
    setBranchId,
    branchesLoading,
    me,
    business,
    itemTypes,
    itemTypeId,
  } = useDashboard();
  const currency = business?.currency?.trim() || "KES";
  const draftBusinessId =
    business?.id?.trim() || getSessionTenantId()?.trim() || "";
  const draftUserId = me?.id?.trim() || "";
  const featureFlags = useFeatureFlags();
  const canSetSellPrice = hasPermission(
    me?.permissions,
    Permission.PricingSellPriceSet,
  );
  const canLinkProducts = canLinkSupplierProducts(me, business);
  const canAddSupplier = canWriteSuppliers(me, business);
  /** Name typed into the supplier search when "Add as new supplier" was tapped; null = closed. */
  const [quickSupplierName, setQuickSupplierName] = useState<string | null>(null);
  // Ref, like the other child-modal guards: the drawer is non-modal, so focus
  // moving into this dialog must not read as "close the drawer".
  const quickSupplierOpenRef = useRef(false);
  const canCreateProduct =
    hasPermission(me?.permissions, Permission.CatalogItemsWrite) ||
    featureFlags[POS_CASHIER_CAPABILITY_FLAGS.createProduct] === true;
  const canEditOnHandStock = canAdminEditOnHandStock(me);
  const branchLocked = isBranchLockedRole(me?.role?.key);
  const brandTheme = useMemo(
    () => posBrandThemeStyle(business?.branding ?? null),
    [business?.branding],
  );
  const {
    effective: receiveLayout,
    isLedger: receiveIsLedger,
    setLayout: setReceiveLayout,
  } = useSupplyReceiveLayout();

  const [supplierQuery, setSupplierQuery] = useState("");
  const [supplierHits, setSupplierHits] = useState<SupplierRecord[]>([]);
  const [supplierLoading, setSupplierLoading] = useState(false);
  const [supplier, setSupplier] = useState<SupplierRecord | null>(null);

  const [linksLoading, setLinksLoading] = useState(false);
  const [rows, setRows] = useState<SupplyDraftRow[]>([]);

  const defaultReceived = useMemo(() => {
    const d = new Date();
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 16);
  }, []);
  const [receivedAtLocal, setReceivedAtLocal] = useState(defaultReceived);
  const [notes, setNotes] = useState("");
  const [docRef, setDocRef] = useState("");

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [rowPricing, setRowPricing] = useState<Record<string, RowPricingHint>>(
    {},
  );

  const [extras, setExtras] = useState<
    { key: string; category: string; amount: string; desc: string }[]
  >([]);
  const [addLineOpen, setAddLineOpen] = useState(false);
  const [createProductOpen, setCreateProductOpen] = useState(false);
  const [linkModalSupplierId, setLinkModalSupplierId] = useState<string | null>(
    null,
  );
  const [lineSearchQuery, setLineSearchQuery] = useState("");
  const [lineFocus, setLineFocus] = useState<"all" | "fill" | "ready">("all");
  /** Optional expiry column — sell + margin stay visible. */
  const [showExpiry, setShowExpiry] = useState(false);
  const [receiptDrawerOpen, setReceiptDrawerOpen] = useState(false);
  const [receiptFocusExtras, setReceiptFocusExtras] = useState(false);
  const receiptDrawerOpenRef = useRef(false);
  /** True after local draft restore (or confirmed empty) so auto-save may run. */
  const [draftReady, setDraftReady] = useState(false);
  const [draftRestoredAt, setDraftRestoredAt] = useState<number | null>(null);
  const [serverSessionId, setServerSessionId] = useState<string | null>(null);
  const [serverSyncState, setServerSyncState] = useState<
    "idle" | "syncing" | "synced" | "error"
  >("idle");
  const pricingGenRef = useRef(0);
  const linesSectionRef = useRef<HTMLDivElement | null>(null);
  const addLineOpenRef = useRef(false);
  const packModalOpenRef = useRef(false);
  const [packGuideOpen, setPackGuideOpen] = useState(false);
  /** Ignore Post supply briefly after pack modal closes (click-through guard). */
  const suppressPostUntilRef = useRef(0);
  const didAttemptRestoreRef = useRef(false);
  const didAttemptServerResumeRef = useRef(false);
  const serverSyncGenRef = useRef(0);
  /** Stable key so double-submit / retry of Post supply does not create duplicate invoices. */
  const postIdempotencyKeyRef = useRef<string | null>(null);
  /** Rows to merge onto the next supplier-link fetch (browser draft restore). */
  const pendingMergeRowsRef = useRef<SupplyDraftRowPersisted[] | null>(null);
  const rowsRef = useRef<SupplyDraftRow[]>([]);
  const prevSupplierIdRef = useRef<string | null>(null);
  const lastOpenSnapshotRef = useRef<{
    businessId: string;
    userId: string;
    branchId: string;
    supplier: SupplierRecord | null;
    receivedAtLocal: string;
    notes: string;
    docRef: string;
    rows: SupplyDraftRow[];
    extras: { key: string; category: string; amount: string; desc: string }[];
    showExpiry: boolean;
    serverSessionId?: string | null;
  } | null>(null);

  useEffect(() => {
    addLineOpenRef.current = addLineOpen;
  }, [addLineOpen]);

  useEffect(() => {
    receiptDrawerOpenRef.current = receiptDrawerOpen;
  }, [receiptDrawerOpen]);

  const handleDrawerOpenChange = useCallback(
    (next: boolean) => {
      if (
        !next &&
        (addLineOpenRef.current ||
          packModalOpenRef.current ||
          packGuideOpen ||
          quickSupplierOpenRef.current ||
          receiptDrawerOpenRef.current)
      ) {
        return;
      }
      onOpenChange(next);
    },
    [onOpenChange, packGuideOpen],
  );

  const openReceiptDrawer = useCallback((focusExtras = false) => {
    setReceiptFocusExtras(focusExtras);
    setReceiptDrawerOpen(true);
  }, []);

  const handlePackModalOpenChange = useCallback((open: boolean) => {
    if (packModalOpenRef.current && !open) {
      suppressPostUntilRef.current = Date.now() + 400;
    }
    packModalOpenRef.current = open;
  }, []);

  const handlePackGuideOpenChange = useCallback(
    (open: boolean) => {
      if (packGuideOpen && !open) {
        suppressPostUntilRef.current = Date.now() + 400;
      }
      setPackGuideOpen(open);
      packModalOpenRef.current = open;
    },
    [packGuideOpen],
  );

  useEffect(() => {
    if (!open || supplier) {
      return;
    }
    const q = supplierQuery.trim();
    const id = window.setTimeout(
      () => {
        setSupplierLoading(true);
        void fetchSuppliersPage({
          ...(q ? { search: q } : {}),
          page: 0,
          size: 50,
        })
          .then((p) => setSupplierHits(p.content))
          .catch(() => setSupplierHits([]))
          .finally(() => setSupplierLoading(false));
      },
      q.length > 0 ? 260 : 0,
    );
    return () => window.clearTimeout(id);
  }, [open, supplier, supplierQuery]);

  const loadLinks = useCallback(
    async (sid: string) => {
      setLinksLoading(true);
      setError(null);
      try {
        const list = await fetchSupplierItemLinks(sid, {
          branchId: branchId.trim() || undefined,
        });
        const active = list.filter((l) => l.active);
        const seedRow = (link: SupplierItemLinkRecord): SupplyDraftRow => ({
          key: newRowKey(),
          source: "linked",
          link,
          item: null,
          qtyStr: "",
          unitStr: linkSeedUnitCost(link),
          sellPriceStr: linkSeedShelfPrice(link),
          sellPriceTouched: false,
          expiry: "",
        });
        const mergeFrom =
          pendingMergeRowsRef.current ??
          (rowsRef.current.length > 0
            ? (rowsRef.current as SupplyDraftRowPersisted[])
            : null);
        pendingMergeRowsRef.current = null;
        if (mergeFrom && mergeFrom.length > 0) {
          setRows(
            mergeNewSupplyRowsOntoLinks(active, mergeFrom, seedRow, (row) =>
              row.source === "linked" && row.link
                ? row.link.itemId
                : (row.item?.id ?? null),
            ) as SupplyDraftRow[],
          );
        } else {
          setRows(active.map(seedRow));
        }
        if (active.length === 0 && !(mergeFrom && mergeFrom.length > 0)) {
          setError(
            "No catalog products are linked to this supplier yet. Use Link product or link SKUs on the supplier profile.",
          );
        }
      } catch (e) {
        setError(
          e instanceof Error ? e.message : "Failed to load supplier catalog.",
        );
        const mergeFrom =
          pendingMergeRowsRef.current ??
          (rowsRef.current.length > 0
            ? (rowsRef.current as SupplyDraftRowPersisted[])
            : null);
        pendingMergeRowsRef.current = null;
        if (mergeFrom && mergeFrom.length > 0) {
          setRows(mergeFrom as SupplyDraftRow[]);
        } else {
          setRows([]);
        }
      } finally {
        setLinksLoading(false);
      }
    },
    [branchId],
  );

  useEffect(() => {
    rowsRef.current = rows;
  }, [rows]);

  useEffect(() => {
    if (!open) {
      didAttemptRestoreRef.current = false;
      didAttemptServerResumeRef.current = false;
      pendingMergeRowsRef.current = null;
      prevSupplierIdRef.current = null;
      setDraftReady(false);
      setDraftRestoredAt(null);
      setServerSessionId(null);
      setServerSyncState("idle");
      setSupplier(null);
      setSupplierQuery("");
      setSupplierHits([]);
      setRows([]);
      setNotes("");
      setDocRef("");
      setError(null);
      setReceivedAtLocal(defaultReceived);
      setRowPricing({});
      setLineSearchQuery("");
      setLineFocus("all");
      setShowExpiry(false);
      setReceiptDrawerOpen(false);
      setReceiptFocusExtras(false);
      setAddLineOpen(false);
      setLinkModalSupplierId(null);
      return;
    }

    if (didAttemptRestoreRef.current) {
      return;
    }
    if (!draftBusinessId || !draftUserId) {
      return;
    }
    didAttemptRestoreRef.current = true;

    const stored = loadNewSupplyDraft(draftBusinessId, draftUserId);
    const storedSupplierId = stored?.supplier?.id ?? null;
    const wantSupplierId = initialSupplier?.id ?? null;
    const storedMatchesOpenContext =
      !wantSupplierId ||
      !storedSupplierId ||
      storedSupplierId === wantSupplierId;

    if (
      stored &&
      newSupplyDraftHasProgress(stored) &&
      storedMatchesOpenContext
    ) {
      pendingMergeRowsRef.current = stored.rows;
      setSupplier(stored.supplier);
      setSupplierQuery("");
      setSupplierHits([]);
      setReceivedAtLocal(stored.receivedAtLocal.trim() || defaultReceived);
      setNotes(stored.notes);
      setDocRef(stored.docRef);
      setExtras(stored.extras);
      setShowExpiry(stored.showExpiry);
      setReceiptDrawerOpen(false);
      setDraftRestoredAt(stored.updatedAt);
      setServerSessionId(stored.serverSessionId?.trim() || null);
      if (
        stored.branchId.trim() &&
        stored.branchId !== branchId &&
        !branchLocked
      ) {
        setBranchId(stored.branchId);
      }
      if (!stored.supplier) {
        setRows(stored.rows as SupplyDraftRow[]);
        pendingMergeRowsRef.current = null;
      }
      setDraftReady(true);
      return;
    }

    // Opening from a supplier page must not restore another supplier's draft.
    if (initialSupplier) {
      setSupplier(initialSupplier);
      setSupplierQuery("");
      setSupplierHits([]);
      setReceiptDrawerOpen(false);
      setServerSessionId(null);
    }
    setDraftReady(true);
  }, [
    open,
    defaultReceived,
    initialSupplier,
    draftBusinessId,
    draftUserId,
    branchId,
    branchLocked,
    setBranchId,
  ]);

  useEffect(() => {
    if (!supplier) {
      prevSupplierIdRef.current = null;
      setServerSessionId(null);
      setServerSyncState("idle");
      if (pendingMergeRowsRef.current == null) {
        setRows([]);
      }
      return;
    }
    const prevId = prevSupplierIdRef.current;
    const supplierChanged = prevId != null && prevId !== supplier.id;
    prevSupplierIdRef.current = supplier.id;
    if (supplierChanged) {
      pendingMergeRowsRef.current = null;
      rowsRef.current = [];
      serverSyncGenRef.current += 1;
      setServerSessionId(null);
      setServerSyncState("idle");
    }
    void loadLinks(supplier.id);
  }, [supplier, loadLinks]);

  useEffect(() => {
    if (!open || !draftReady) {
      return;
    }
    lastOpenSnapshotRef.current = {
      businessId: draftBusinessId,
      userId: draftUserId,
      branchId,
      supplier,
      receivedAtLocal,
      notes,
      docRef,
      rows,
      extras,
      showExpiry,
      serverSessionId,
    };
  }, [
    open,
    draftReady,
    draftBusinessId,
    draftUserId,
    branchId,
    supplier,
    receivedAtLocal,
    notes,
    docRef,
    rows,
    extras,
    showExpiry,
    serverSessionId,
  ]);

  useEffect(() => {
    if (!open || !draftReady || !draftBusinessId || !draftUserId) {
      return;
    }
    const t = window.setTimeout(() => {
      saveNewSupplyDraft({
        businessId: draftBusinessId,
        userId: draftUserId,
        branchId,
        supplier,
        receivedAtLocal,
        notes,
        docRef,
        rows,
        extras,
        showExpiry,
        serverSessionId,
      });
    }, 400);
    return () => window.clearTimeout(t);
  }, [
    open,
    draftReady,
    draftBusinessId,
    draftUserId,
    branchId,
    supplier,
    receivedAtLocal,
    notes,
    docRef,
    rows,
    extras,
    showExpiry,
    serverSessionId,
  ]);

  useEffect(() => {
    if (open) {
      return;
    }
    const snap = lastOpenSnapshotRef.current;
    if (!snap?.businessId || !snap.userId) {
      return;
    }
    saveNewSupplyDraft(snap);
  }, [open]);

  useEffect(() => {
    if (!open || !draftReady) {
      return;
    }
    const flush = () => {
      const snap = lastOpenSnapshotRef.current;
      if (!snap?.businessId || !snap.userId) {
        return;
      }
      saveNewSupplyDraft(snap);
    };
    window.addEventListener("beforeunload", flush);
    return () => window.removeEventListener("beforeunload", flush);
  }, [open, draftReady]);

  /** Resume a Path B server draft when this browser has no local draft. */
  useEffect(() => {
    if (!open || !draftReady || didAttemptServerResumeRef.current) {
      return;
    }
    if (serverSessionId) {
      didAttemptServerResumeRef.current = true;
      return;
    }
    const hasTypedProgress =
      rows.some(
        (r) =>
          r.qtyStr.trim() ||
          r.expiry.trim() ||
          r.sellPriceTouched ||
          r.source === "adhoc" ||
          Boolean(r.serverLineId),
      ) ||
      Boolean(notes.trim() || docRef.trim()) ||
      extras.some((e) => e.amount.trim() || e.desc.trim());
    if (hasTypedProgress) {
      didAttemptServerResumeRef.current = true;
      return;
    }
    if (!branchId.trim()) {
      return;
    }
    // Never resume "latest any supplier" — that can attach Oreste's draft while
    // the user is receiving for Robinson.
    const resumeSupplierId = supplier?.id ?? initialSupplier?.id;
    if (!resumeSupplierId) {
      return;
    }
    didAttemptServerResumeRef.current = true;
    let cancelled = false;
    void (async () => {
      try {
        const latest = await findLatestSupplyPathBDraft({
          branchId,
          supplierId: resumeSupplierId,
        });
        if (cancelled || !latest) {
          return;
        }
        const detail = await loadSupplyPathBDraftSession(latest.id);
        if (cancelled || detail.status !== "draft") {
          return;
        }
        if (detail.supplierId !== resumeSupplierId) {
          return;
        }
        const supplierRec = await fetchSupplierById(detail.supplierId);
        if (cancelled) {
          return;
        }
        const noteParts = parseSupplyNotesParts(detail.notes);
        const client = parseSupplyClientDraftJson(detail.clientDraftJson);
        const mergeRows: SupplyDraftRowPersisted[] = detail.lines
          .filter((l) => l.lineStatus === "pending" && l.suggestedItemId)
          .map((line) => {
            const fields = pathBLineToSyncFields(line);
            const restoredPack =
              fields.unitsPerPurchaseUnit != null &&
              fields.unitsPerPurchaseUnit > 1 &&
              fields.purchaseQty != null
                ? {
                    unitsPerPack: fields.unitsPerPurchaseUnit,
                    packUnit: fields.packUnit || "pack",
                  }
                : null;
            return {
              key: newRowKey(),
              source: "linked" as const,
              link: {
                id: `draft-${line.id}`,
                itemId: line.suggestedItemId as string,
                itemName: line.descriptionText,
                sku: "",
                primary: false,
                active: true,
              },
              item: null,
              // A packaged line reopens as packs (the way it was typed), not expanded pieces.
              qtyStr: restoredPack
                ? String(fields.purchaseQty)
                : fields.qtyStr,
              unitStr:
                restoredPack && fields.packPrice != null
                  ? fields.packPrice.toFixed(2)
                  : fields.unitStr,
              sellPriceStr: fields.sellPriceStr,
              sellPriceTouched: fields.sellPriceTouched,
              expiry: fields.expiry,
              lot: fields.lot,
              packMode: restoredPack,
              packOptionId: fields.packOptionId,
              serverLineId: line.id,
            };
          });
        pendingMergeRowsRef.current = mergeRows;
        setSupplier(supplierRec);
        setNotes(noteParts.notes);
        setDocRef(client?.docRef ?? noteParts.docRef);
        setExtras(client?.extras ?? []);
        setShowExpiry(Boolean(client?.showExpiry));
        setReceiptDrawerOpen(false);
        setServerSessionId(detail.id);
        setDraftRestoredAt(Date.now());
        if (
          detail.branchId.trim() &&
          detail.branchId !== branchId &&
          !branchLocked
        ) {
          setBranchId(detail.branchId);
        }
        const received = new Date(detail.receivedAt);
        if (Number.isFinite(received.getTime())) {
          received.setMinutes(
            received.getMinutes() - received.getTimezoneOffset(),
          );
          setReceivedAtLocal(received.toISOString().slice(0, 16));
        }
      } catch {
        /* no server draft / offline */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    open,
    draftReady,
    serverSessionId,
    supplier,
    notes,
    docRef,
    rows,
    extras,
    branchId,
    initialSupplier?.id,
    branchLocked,
    setBranchId,
  ]);

  /** Debounced Path B server draft sync for filled lines. */
  useEffect(() => {
    if (!open || !draftReady || !supplier || !branchId.trim() || busy) {
      return;
    }
    const syncableCount = rows.filter((r) => linePayload(r) != null).length;
    if (syncableCount === 0 && !serverSessionId) {
      return;
    }
    const gen = ++serverSyncGenRef.current;
    const t = window.setTimeout(() => {
      void (async () => {
        setServerSyncState("syncing");
        try {
          const rememberedPacks = await persistRememberedPacks(rows, canCreateProduct);
          if (rememberedPacks.size > 0) {
            setRows((prev) =>
              prev.map((r) => {
                const id = rememberedPacks.get(r.key);
                return id
                  ? {
                      ...r,
                      packOptionId: id,
                      packMode: r.packMode
                        ? { ...r.packMode, remember: false }
                        : r.packMode,
                    }
                  : r;
              }),
            );
          }
          const syncRows: SyncableSupplyRow[] = rows.map((row) => {
            const payload = linePayload(row);
            const pack = rowPack(row);
            const qty = supplyStockQty(row.qtyStr, pack);
            const unitCost = supplyUnitCost(row.unitStr, pack);
            const sell = parseRetailPrice(row.sellPriceStr);
            return {
              key: row.key,
              serverLineId: row.serverLineId,
              qtyStr: row.qtyStr,
              unitStr: row.unitStr,
              sellPriceStr: row.sellPriceStr,
              sellPriceTouched: row.sellPriceTouched,
              expiry: row.expiry,
              lot: row.lot ?? "",
              description: payload?.description ?? rowLabel(row),
              suggestedItemId: payload?.suggestedItemId ?? rowItemId(row),
              amountMoney: payload?.amountMoney ?? null,
              qty,
              unitCost,
              sellPrice: sell,
              purchaseUnit: pack ? pack.packUnit : (row.item?.unitType ?? null),
              purchaseQty: pack ? (parsePositiveQty(row.qtyStr) ?? qty) : qty,
              unitsPerPurchaseUnit: pack ? pack.unitsPerPack : 1,
              packPrice: pack ? parseNonNeg(row.unitStr) : null,
              packOptionId: rememberedPacks.get(row.key) ?? row.packOptionId ?? null,
            };
          });
          const ensured = await ensureSupplyPathBSession({
            sessionId: serverSessionId,
            supplier,
            branchId,
            receivedAtIso: new Date(receivedAtLocal).toISOString(),
            notes: composeSupplySessionNotes(docRef, notes),
            clientDraftJson: buildSupplyClientDraftJson({
              docRef,
              showExpiry,
              extras,
            }),
          });
          if (serverSyncGenRef.current !== gen) {
            return;
          }
          const synced = await syncSupplyPathBLines(
            ensured.sessionId,
            syncRows,
            { resetServerLineIds: !ensured.reused },
          );
          if (serverSyncGenRef.current !== gen) {
            return;
          }
          setServerSessionId(ensured.sessionId);
          setRows((prev) =>
            prev.map((row) => {
              const match = synced.find((s) => s.key === row.key);
              if (!match) {
                return row;
              }
              return { ...row, serverLineId: match.serverLineId ?? null };
            }),
          );
          setServerSyncState("synced");
        } catch {
          if (serverSyncGenRef.current === gen) {
            setServerSyncState("error");
          }
        }
      })();
    }, 1200);
    return () => window.clearTimeout(t);
  }, [
    open,
    draftReady,
    supplier,
    branchId,
    busy,
    rows,
    serverSessionId,
    receivedAtLocal,
    docRef,
    notes,
    showExpiry,
    extras,
    canCreateProduct,
  ]);

  const discardLocalDraft = useCallback(() => {
    const sid = serverSessionId?.trim();
    if (draftBusinessId && draftUserId) {
      clearNewSupplyDraft(draftBusinessId, draftUserId);
    }
    lastOpenSnapshotRef.current = null;
    pendingMergeRowsRef.current = null;
    setDraftRestoredAt(null);
    setServerSessionId(null);
    setServerSyncState("idle");
    setSupplier(null);
    setSupplierQuery("");
    setSupplierHits([]);
    setRows([]);
    setNotes("");
    setDocRef("");
    setExtras([]);
    setError(null);
    setReceivedAtLocal(defaultReceived);
    setRowPricing({});
    setLineSearchQuery("");
    setLineFocus("all");
    setShowExpiry(false);
    setReceiptDrawerOpen(false);
    if (sid) {
      void clearSupplyPathBDraftLines(sid);
    }
  }, [draftBusinessId, draftUserId, defaultReceived, serverSessionId]);

  useEffect(() => {
    setLineSearchQuery("");
  }, [supplier?.id]);

  /** Only wipe draft shelf prices when the branch actually changes while open. */
  const pricingBranchRef = useRef<string | null>(null);
  useEffect(() => {
    if (!open) {
      pricingBranchRef.current = null;
      return;
    }
    if (pricingBranchRef.current === null) {
      pricingBranchRef.current = branchId;
      return;
    }
    if (pricingBranchRef.current === branchId) {
      return;
    }
    pricingBranchRef.current = branchId;
    setRows((prev) =>
      prev.map((r) => ({ ...r, sellPriceStr: "", sellPriceTouched: false })),
    );
  }, [branchId, open]);

  const rowItemIdsKey = useMemo(() => {
    const ids = new Set<string>();
    for (const r of rows) {
      const id = rowItemId(r);
      if (id) {
        ids.add(id);
      }
    }
    return [...ids].sort().join(",");
  }, [rows]);

  const rowPricingDepsKey = useMemo(() => {
    const parts: string[] = [];
    for (const r of rows) {
      const id = rowItemId(r);
      if (id) {
        parts.push(`${id}:${r.unitStr.trim()}`);
      }
    }
    return parts.sort().join(";");
  }, [rows]);

  useEffect(() => {
    if (!open || !supplier?.id || !branchId.trim()) {
      return;
    }
    const ids = rowItemIdsKey.split(",").filter(Boolean);
    if (ids.length === 0) {
      setRowPricing({});
      return;
    }
    let cancelled = false;
    const gen = ++pricingGenRef.current;
    const initial: Record<string, RowPricingHint> = {};
    for (const id of ids) {
      initial[id] = {
        loading: true,
        currentSellPrice: null,
        suggestedSellPrice: null,
        note: null,
      };
    }
    setRowPricing(initial);

    void Promise.all(
      ids.map(async (itemId) => {
        try {
          const draftUnit = draftBuyingUnitFromPricingKey(
            rowPricingDepsKey,
            itemId,
          );
          const rec = await fetchSellPriceSuggestion(
            itemId,
            supplier.id,
            branchId,
            draftUnit,
          );
          if (cancelled || pricingGenRef.current !== gen) {
            return;
          }
          const cur = parseMoneyApi(rec.currentSellPrice);
          const sug = parseMoneyApi(rec.suggestedSellPrice);
          const latestCost = parseMoneyApi(rec.latestUnitCost);
          setRowPricing((m) => ({
            ...m,
            [itemId]: {
              loading: false,
              currentSellPrice: cur,
              suggestedSellPrice: sug,
              note: rec.note ?? null,
            },
          }));
          setRows((prev) =>
            prev.map((r) => {
              if (rowItemId(r) !== itemId) {
                return r;
              }
              let next = r;
              if (
                unitCostMissing(r.unitStr) &&
                latestCost != null &&
                latestCost > 0
              ) {
                next = { ...next, unitStr: latestCost.toFixed(2) };
              }
              // Prefer live current/suggested shelf over catalog seed when available.
              if (!r.sellPriceTouched) {
                const shelf = cur ?? sug;
                if (shelf != null) {
                  next = { ...next, sellPriceStr: shelf.toFixed(2) };
                }
              }
              return next;
            }),
          );
        } catch {
          if (cancelled || pricingGenRef.current !== gen) {
            return;
          }
          setRowPricing((m) => ({
            ...m,
            [itemId]: {
              loading: false,
              error: "unavailable",
              currentSellPrice: null,
              suggestedSellPrice: null,
              note: null,
            },
          }));
        }
      }),
    );

    return () => {
      cancelled = true;
      pricingGenRef.current += 1;
    };
  }, [open, supplier?.id, branchId, rowItemIdsKey, rowPricingDepsKey]);

  const estimatedProfit = useMemo(() => {
    let cost = 0;
    let revenue = 0;
    for (const row of rows) {
      const pack = rowPack(row);
      const costLine = supplyLineTotal(row.qtyStr, row.unitStr, pack);
      const sellLine = supplyRetailRevenue(
        row.qtyStr,
        row.sellPriceStr,
        pack,
        row.item,
        row.unitStr,
      );
      if (costLine != null) cost += costLine;
      if (sellLine != null) revenue += sellLine;
    }
    return {
      cost: roundMoney2(cost),
      revenue: roundMoney2(revenue),
      profit: roundMoney2(revenue - cost),
    };
  }, [rows]);

  const slipLines = useMemo((): SupplySlipLine[] => {
    const lines: SupplySlipLine[] = [];
    for (const row of rows) {
      const pack = rowPack(row);
      const entry = supplyEntryQty(row.qtyStr, pack);
      if (entry == null) continue;
      const total = supplyLineTotal(row.qtyStr, row.unitStr, pack);
      const unit = pack ? parseNonNeg(row.unitStr) : supplyUnitCost(row.unitStr, pack);
      const noun = pack ? supplyPackUnitLabel(pack) : "each";
      const exp = row.expiry.trim();
      lines.push({
        key: row.key,
        label: rowLabel(row),
        thumbUrl: posTileThumbUrl(
          rowLabel(row),
          row.item?.thumbnailUrl ?? row.link?.thumbnailUrl,
        ),
        qtyLabel: Number.isInteger(entry) ? String(entry) : entry.toFixed(2),
        unitLabel: unit != null ? `${unit.toFixed(2)} / ${noun}` : "—",
        totalLabel:
          total != null
            ? total.toLocaleString("en-KE", {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })
            : "—",
        ready: linePayload(row) != null,
        expiryLabel: exp.length >= 8 ? exp : null,
      });
    }
    return lines;
  }, [rows]);

  const focusSlipLine = useCallback((key: string) => {
    focusNsdField(key, "qty");
  }, []);

  // Pack lines always price sell per pack. Lift a leftover each price (15 next
  // to a 430 tray) so the field, margin, and sell total stay in one unit.
  const packSellHealKey = rows
    .map((row) => {
      const pack = rowPack(row);
      if (!pack) return `${row.key}:`;
      return `${row.key}:${pack.unitsPerPack}:${row.unitStr}:${row.sellPriceStr}`;
    })
    .join("|");
  useEffect(() => {
    setRows((prev) => {
      let changed = false;
      const next = prev.map((row) => {
        const pack = rowPack(row);
        if (!pack) return row;
        const sell = parseNonNeg(row.sellPriceStr);
        if (sell == null) return row;
        const lifted = toPackLineSell(
          sell,
          pack.unitsPerPack,
          parseNonNeg(row.unitStr),
          row.item,
        );
        if (Math.abs(lifted - sell) < 0.005) return row;
        changed = true;
        return { ...row, sellPriceStr: formatSupplyMoney(lifted) };
      });
      return changed ? next : prev;
    });
  }, [packSellHealKey]);

  const extrasTotal = useMemo(() => {
    let sum = 0;
    for (const e of extras) {
      const n = parseNonNeg(e.amount);
      if (n != null) sum += n;
    }
    return roundMoney2(sum);
  }, [extras]);

  const payableTotal = useMemo(
    () => roundMoney2(estimatedProfit.cost + extrasTotal),
    [estimatedProfit.cost, extrasTotal],
  );

  const selectedBranchName =
    branches.find((b) => b.id === branchId)?.name ?? "";

  const duplicateIds = useMemo(() => {
    const m = new Map<string, number>();
    for (const row of rows) {
      const id = rowItemId(row);
      if (!id) {
        continue;
      }
      if (parsePositiveQty(row.qtyStr) == null) {
        continue;
      }
      m.set(id, (m.get(id) ?? 0) + 1);
    }
    return [...m.entries()].filter(([, c]) => c > 1).map(([id]) => id);
  }, [rows]);

  const lineStats = useMemo(() => {
    let withQty = 0;
    let valid = 0;
    for (const row of rows) {
      if (parsePositiveQty(row.qtyStr) != null) {
        withQty += 1;
      }
      if (linePayload(row)) {
        valid += 1;
      }
    }
    return { totalRows: rows.length, withQty, valid };
  }, [rows]);

  const hasSupplyDraft = useMemo(() => {
    if (!open) return false;
    if (lineStats.valid > 0 || lineStats.withQty > 0) return true;
    if (supplier) return true;
    if (notes.trim() || docRef.trim()) return true;
    if (extras.some((e) => e.amount.trim())) return true;
    return false;
  }, [open, lineStats, supplier, notes, docRef, extras]);

  useScopeChangeGuard(
    "new-supply-drawer",
    hasSupplyDraft,
    "A supply receipt draft is open with lines or delivery details.",
  );

  const needsCount = useMemo(
    () => rows.filter((row) => parsePositiveQty(row.qtyStr) == null).length,
    [rows],
  );

  const visibleRows = useMemo(() => {
    let list = rows;
    if (lineFocus === "fill") {
      list = list.filter((row) => parsePositiveQty(row.qtyStr) == null);
    } else if (lineFocus === "ready") {
      list = list.filter((row) => linePayload(row) != null);
    }
    const q = lineSearchQuery.trim();
    if (!q) {
      return list;
    }
    return list.filter((row) => rowMatchesLineSearch(row, q));
  }, [rows, lineSearchQuery, lineFocus]);

  const focusNextEmptyQty = useCallback(
    (afterKey: string) => {
      const keys = rows.map((r) => r.key);
      const start = keys.indexOf(afterKey);
      if (start < 0) return;
      for (let i = 1; i <= keys.length; i++) {
        const row = rows[(start + i) % keys.length];
        if (!row || parsePositiveQty(row.qtyStr) != null) continue;
        focusNsdField(row.key, "qty");
        return;
      }
    },
    [rows],
  );

  const receivedYmd = useMemo(
    () => receivedLocalToYmd(receivedAtLocal),
    [receivedAtLocal],
  );

  const didAutofocusQtyRef = useRef(false);

  useEffect(() => {
    if (!open) {
      didAutofocusQtyRef.current = false;
      return;
    }
    if (linksLoading) {
      didAutofocusQtyRef.current = false;
      return;
    }
    if (!supplier || rows.length === 0 || didAutofocusQtyRef.current) {
      return;
    }
    const firstEmpty = rows.find((r) => parsePositiveQty(r.qtyStr) == null);
    if (!firstEmpty) {
      return;
    }
    didAutofocusQtyRef.current = true;
    const id = window.setTimeout(() => {
      focusNsdField(firstEmpty.key, "qty");
    }, 80);
    return () => window.clearTimeout(id);
  }, [open, linksLoading, supplier, rows]);

  const workflowSteps = useMemo(
    () => [
      { id: "supplier", label: "Who delivered", done: supplier != null },
      {
        id: "receipt",
        label: "When and where",
        done: Boolean(branchId.trim() && receivedAtLocal),
      },
      {
        id: "lines",
        label: "What arrived",
        done: lineStats.valid > 0 && duplicateIds.length === 0,
      },
    ],
    [supplier, branchId, receivedAtLocal, lineStats.valid, duplicateIds.length],
  );

  const canPost =
    supplier != null && lineStats.valid > 0 && duplicateIds.length === 0;

  const openLinkModal = () => {
    const sid = supplier?.id?.trim();
    if (!sid) {
      return;
    }
    setLinkModalSupplierId(sid);
    // Defer so the opening click is not treated as an outside dismiss on the nested dialog.
    window.setTimeout(() => setAddLineOpen(true), 0);
  };

  const openCreateProductModal = () => {
    if (!supplier?.id?.trim() || !branchId.trim()) {
      return;
    }
    window.setTimeout(() => setCreateProductOpen(true), 0);
  };

  const focusExtraCosts = () => {
    openReceiptDrawer(true);
  };

  const selectSupplier = (s: SupplierRecord) => {
    if (supplier?.id !== s.id) {
      serverSyncGenRef.current += 1;
      setServerSessionId(null);
      setServerSyncState("idle");
      setRows((prev) => prev.map((r) => ({ ...r, serverLineId: null })));
    }
    setSupplier(s);
    setSupplierQuery("");
    setSupplierHits([]);
    setReceiptDrawerOpen(false);
  };

  const clearSupplier = () => {
    serverSyncGenRef.current += 1;
    setServerSessionId(null);
    setServerSyncState("idle");
    setSupplier(null);
    setSupplierQuery("");
    setSupplierHits([]);
    setReceiptDrawerOpen(false);
  };

  const linkProductFromModal = async (draft: LinkSupplierProductDraft) => {
    const supplierId = draft.supplierId.trim();
    if (!supplierId) {
      throw new Error("Select a supplier first.");
    }
    if (!canLinkProducts) {
      throw new Error(
        "You do not have permission to link products to suppliers.",
      );
    }

    await addItemSupplierLink(draft.item.id, {
      supplierId,
      supplierSku: draft.supplierSku,
      defaultCostPrice: draft.defaultCostPrice,
    });

    const links = await fetchSupplierItemLinks(supplierId, {
      branchId: branchId.trim() || undefined,
    });
    const link = links.find((l) => l.itemId === draft.item.id && l.active);
    if (!link) {
      throw new Error("Product linked but catalog row could not be loaded.");
    }

    const seeded = linkSeedUnitCost(link);
    const draftCost =
      draft.defaultCostPrice != null && draft.defaultCostPrice > 0
        ? String(draft.defaultCostPrice)
        : "";
    const defaultUnit = seeded || draftCost;

    setRows((prev) => {
      const idx = prev.findIndex((row) => rowItemId(row) === draft.item.id);
      const catalogShelf = linkSeedShelfPrice(link);
      const preserved =
        idx >= 0
          ? {
              qtyStr: prev[idx].qtyStr,
              sellPriceStr: prev[idx].sellPriceStr.trim() || catalogShelf,
              sellPriceTouched: prev[idx].sellPriceTouched,
              expiry: prev[idx].expiry,
              lot: prev[idx].lot,
            }
          : {
              qtyStr: "",
              sellPriceStr: catalogShelf,
              sellPriceTouched: false,
              expiry: "",
            };

      const linkedRow: SupplyDraftRow = {
        key: idx >= 0 ? prev[idx].key : newRowKey(),
        source: "linked",
        link,
        item: null,
        unitStr: defaultUnit,
        ...preserved,
      };

      if (idx >= 0) {
        return prev.map((row, i) => (i === idx ? linkedRow : row));
      }
      return [...prev, linkedRow];
    });

    window.requestAnimationFrame(() => {
      linesSectionRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
    });
  };

  const onProductCreatedForSupply = async (
    item: ItemSummaryRecord,
    unitPrice: string,
  ) => {
    const supplierId = supplier?.id?.trim();
    if (!supplierId) {
      return;
    }
    try {
      await linkProductFromModal({
        item,
        supplierId,
      });
      const sell = unitPrice.trim();
      if (sell) {
        setRows((prev) =>
          prev.map((row) =>
            rowItemId(row) === item.id
              ? {
                  ...row,
                  sellPriceStr: row.sellPriceStr.trim() || sell,
                  sellPriceTouched:
                    row.sellPriceTouched || !row.sellPriceStr.trim(),
                }
              : row,
          ),
        );
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Product created but could not add it to this delivery.",
      );
    }
  };

  const removeRow = (key: string) => {
    setRows((r) => r.filter((row) => row.key !== key));
  };

  const onSubmit = async () => {
    setError(null);
    if (!supplier) {
      setError("Choose a supplier.");
      return;
    }
    if (!branchId.trim()) {
      setError("Choose a receiving branch.");
      return;
    }
    const activeRows = rows.filter(
      (r) => parsePositiveQty(r.qtyStr) != null && linePayload(r),
    );
    if (activeRows.length === 0) {
      setError("Enter quantity and cost for at least one line.");
      return;
    }
    if (duplicateIds.length > 0) {
      setError(
        "Each product can appear only once — adjust quantities on a single row.",
      );
      return;
    }
    setBusy(true);
    serverSyncGenRef.current += 1;
    if (!postIdempotencyKeyRef.current) {
      postIdempotencyKeyRef.current = nextIdempotencyKey();
    }
    try {
      const rememberedPacks = await persistRememberedPacks(rows, canCreateProduct);
      if (rememberedPacks.size > 0) {
        setRows((prev) =>
          prev.map((r) => {
            const id = rememberedPacks.get(r.key);
            return id
              ? {
                  ...r,
                  packOptionId: id,
                  packMode: r.packMode
                    ? { ...r.packMode, remember: false }
                    : r.packMode,
                }
              : r;
          }),
        );
      }
      const syncRows: SyncableSupplyRow[] = rows.map((row) => {
        const payload = linePayload(row);
        const pack = rowPack(row);
        const qty = supplyStockQty(row.qtyStr, pack);
        const unitCost = supplyUnitCost(row.unitStr, pack);
        const sell = parseRetailPrice(row.sellPriceStr);
        return {
          key: row.key,
          serverLineId: row.serverLineId,
          qtyStr: row.qtyStr,
          unitStr: row.unitStr,
          sellPriceStr: row.sellPriceStr,
          sellPriceTouched: row.sellPriceTouched,
          expiry: row.expiry,
          lot: row.lot ?? "",
          description: payload?.description ?? rowLabel(row),
          suggestedItemId: payload?.suggestedItemId ?? rowItemId(row),
          amountMoney: payload?.amountMoney ?? null,
          qty,
          unitCost,
          sellPrice: sell,
          purchaseUnit: pack ? pack.packUnit : (row.item?.unitType ?? null),
          purchaseQty: pack ? (parsePositiveQty(row.qtyStr) ?? qty) : qty,
          unitsPerPurchaseUnit: pack ? pack.unitsPerPack : 1,
          packPrice: pack ? parseNonNeg(row.unitStr) : null,
          packOptionId: rememberedPacks.get(row.key) ?? row.packOptionId ?? null,
        };
      });
      const ensured = await ensureSupplyPathBSession({
        sessionId: serverSessionId,
        supplier,
        branchId,
        receivedAtIso: new Date(receivedAtLocal).toISOString(),
        notes: composeSupplySessionNotes(docRef, notes),
        clientDraftJson: buildSupplyClientDraftJson({
          docRef,
          showExpiry,
          extras,
        }),
      });
      const syncedRows = await syncSupplyPathBLines(
        ensured.sessionId,
        syncRows,
        { resetServerLineIds: !ensured.reused },
      );
      setServerSessionId(ensured.sessionId);
      const synced = syncedRows
        .map((s) => {
          const row = rows.find((r) => r.key === s.key);
          if (!row || !s.serverLineId || linePayload(row) == null) {
            return null;
          }
          return { row, serverLineId: s.serverLineId };
        })
        .filter(
          (x): x is { row: SupplyDraftRow; serverLineId: string } => x != null,
        );
      if (synced.length === 0) {
        throw new Error("Enter quantity and cost for at least one line.");
      }
      const sessionId = ensured.sessionId;
      const postBody = {
        lines: synced.map(({ row, serverLineId }) => {
          const pack = rowPack(row);
          const qty = postedCatalogQty(row) ?? 0;
          const exp = row.expiry.trim();
          return {
            lineId: serverLineId,
            itemId: rowItemId(row) as string,
            usableQty: qty,
            wastageQty: 0,
            expiryDate: exp.length >= 8 ? exp : null,
            lotNumber: row.lot?.trim() || null,
            purchaseQty: pack ? (parsePositiveQty(row.qtyStr) ?? undefined) : undefined,
            purchaseUnit: pack ? pack.packUnit : undefined,
            unitsPerPurchaseUnit: pack ? pack.unitsPerPack : undefined,
            packPrice: pack ? (parseNonNeg(row.unitStr) ?? undefined) : undefined,
            packOptionId: rememberedPacks.get(row.key) ?? row.packOptionId ?? undefined,
          };
        }),
      };
      const postResult = await postPathBSession(sessionId, postBody, {
        idempotencyKey: postIdempotencyKeyRef.current ?? undefined,
      });

      // Save extras/expenses to the new supply batch
      const sbId = postResult.supplyBatchId;
      if (sbId && extras.length > 0) {
        for (const e of extras) {
          const amount = parseNonNeg(e.amount);
          if (amount == null || amount <= 0 || !e.category?.trim()) continue;
          try {
            await addSupplyBatchExpense(sbId, {
              category: e.category.trim(),
              amount,
              description: e.desc?.trim() || null,
            });
          } catch {
            /* non-critical */
          }
        }
      }
      const eff = localDateYmdFromDatetimeLocal(receivedAtLocal);
      const priceErrors: string[] = [];
      if (canSetSellPrice) {
        for (const row of activeRows) {
          const iid = rowItemId(row) as string;
          const parsed = parseRetailPrice(row.sellPriceStr);
          if (parsed == null) {
            continue;
          }
          const pack = rowPack(row);
          const packSell = pack
            ? supplyPackSell(row.sellPriceStr, row.unitStr, pack, row.item)
            : parsed;
          if (packSell == null) continue;
          const catalogSell = toCatalogSellPrice(packSell, pack, row.item);
          const hint = rowPricing[iid];
          const cur = hint?.currentSellPrice ?? null;
          if (cur != null && Math.abs(cur - catalogSell) < 0.005) {
            continue;
          }
          try {
            await postSellingPrice({
              itemId: iid,
              branchId: branchId.trim(),
              price: catalogSell,
              effectiveFrom: eff,
              notes: supplier ? `Retail after supply (${supplier.name})` : null,
            });
          } catch (pe) {
            const msg = pe instanceof Error ? pe.message : "";
            if (
              !msg.toLowerCase().includes("conflict") &&
              !msg.toLowerCase().includes("already starts")
            ) {
              priceErrors.push(
                `${rowLabel(row)}: ${msg || "price update failed"}`,
              );
            }
          }
        }
      }
      onPosted();
      if (draftBusinessId && draftUserId) {
        clearNewSupplyDraft(draftBusinessId, draftUserId);
      }
      lastOpenSnapshotRef.current = null;
      setDraftRestoredAt(null);
      setServerSessionId(null);
      setServerSyncState("idle");
      postIdempotencyKeyRef.current = null;
      if (priceErrors.length > 0) {
        setError(
          `Added to stock, but the shelf price could not be updated for: ${priceErrors.join("; ")}`,
        );
        return;
      }
      const catchUpLabels: string[] = [];
      for (const row of activeRows) {
        const iid = rowItemId(row) as string | null;
        if (!iid) continue;
        const pack = rowPack(row);
        const marginCost = supplyMarginCost(row.unitStr, pack);
        if (marginCost == null || marginCost <= 0) continue;
        const sell =
          supplyPackSell(
            row.sellPriceStr,
            row.unitStr,
            pack,
            row.item,
          ) ??
          rowPricing[iid]?.currentSellPrice ??
          null;
        if (isSellBelowCost(sell, marginCost)) {
          catchUpLabels.push(rowLabel(row));
        }
      }
      if (catchUpLabels.length > 0) {
        const href = costIssuesSellsAtLossHref(APP_ROUTES.inventoryCostIssues);
        toast.warning(
          catchUpLabels.length === 1
            ? `1 item needs a higher shelf price (cost rose above sell)`
            : `${catchUpLabels.length} items need a higher shelf price (cost rose above sell)`,
          {
            action: {
              label: "Fix prices",
              onClick: () => {
                window.location.assign(href);
              },
            },
            duration: 12_000,
          },
        );
      }
      onOpenChange(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add this delivery to stock.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <FormDrawer
        open={open}
        onboardingTarget={ONBOARDING_TARGETS.suppliesDrawer}
        onOpenChange={handleDrawerOpenChange}
        title={title}
        description={description}
        width="full"
        appearance="sharp"
        headerDensity="compact"
        bodyLayout="fill"
        icon={<PackagePlus className="size-3.5 text-primary" aria-hidden />}
        contextLabel="Receive"
        banner={
          error ? <FormDrawerMessageBanner text={error} sharp /> : undefined
        }
        footer={
          <div className="flex w-full flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
            <div className="flex min-w-0 items-center justify-between gap-3 sm:flex-row sm:items-baseline sm:justify-start sm:gap-2">
              <div className="flex items-baseline gap-1.5">
                <span className="text-[10px] font-bold tracking-[-0.02em] text-muted-foreground">
                  Bill total
                </span>
                <p className="font-mono text-xl font-bold tabular-nums text-foreground sm:text-base">
                  {formatSupplyMoneyCompact(payableTotal, currency)}
                </p>
              </div>
              <p className="truncate text-[11px] text-muted-foreground sm:text-[10px]">
                {lineStats.totalRows === 0
                  ? "No items yet"
                  : `${lineStats.valid} of ${lineStats.totalRows} ${lineStats.totalRows === 1 ? "item" : "items"} complete`}
                {supplier
                  ? ` · ${displaySupplierName({ name: supplier.name, code: supplier.code })}`
                  : ""}
                {canPost ? (
                  <span className="ml-1 font-semibold text-primary">
                    · Ready to add
                  </span>
                ) : null}
              </p>
              <Link
                href={helpHostUrl(APP_ROUTES.helpSupplierFlow)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[10px] font-medium text-muted-foreground/80 underline-offset-2 hover:text-primary hover:underline"
              >
                <BookOpen className="size-3" aria-hidden />
                Receiving tips &amp; guide
              </Link>
            </div>
            <div className="grid grid-cols-[auto_1fr] gap-2 sm:flex sm:shrink-0 sm:items-center sm:gap-1.5">
              <Button
                type="button"
                variant="outline"
                className="h-12 rounded-none px-4 text-sm touch-manipulation sm:h-8 sm:px-3 sm:text-xs"
                disabled={busy}
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                form="new-supply-form"
                className={cn(
                  supBtnPrimary,
                  "h-12 rounded-none px-4 text-[15px] font-semibold touch-manipulation sm:h-8 sm:px-4 sm:text-xs",
                )}
                disabled={busy || !canPost}
              >
                {busy ? "Adding to stock…" : "Add to stock"}
              </Button>
            </div>
          </div>
        }
      >
        <form
          id="new-supply-form"
          className="flex min-h-0 flex-1 flex-col gap-2 px-3 pb-2 pt-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            if (Date.now() < suppressPostUntilRef.current) {
              return;
            }
            void onSubmit();
          }}
        >
          {draftRestoredAt != null || serverSessionId ? (
            <div
              className={cn(
                nsdAlert,
                "flex flex-wrap items-center justify-between gap-2",
              )}
              role="status"
            >
              <p className="text-[11px] leading-snug">
                {draftRestoredAt != null
                  ? `Restored unsaved draft${
                      Number.isFinite(draftRestoredAt)
                        ? ` from ${new Date(draftRestoredAt).toLocaleString()}`
                        : ""
                    }. `
                  : null}
                {serverSessionId
                  ? serverSyncState === "syncing"
                    ? "Saving to server…"
                    : serverSyncState === "error"
                      ? "Server save failed — browser draft is still kept."
                      : "Also saved on the server for this branch."
                  : "Edits are saved in this browser until you post."}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 shrink-0 rounded-none px-2 text-[11px]"
                disabled={busy}
                onClick={discardLocalDraft}
              >
                Discard draft
              </Button>
            </div>
          ) : null}

          {!supplier ? <SupplyWorkflowRail steps={workflowSteps} /> : null}

          {!supplier ? (
            <div className="flex min-h-[min(28rem,70vh)] flex-1 flex-col lg:min-h-0">
              <DeliverySetupSection
                layout="pick"
                busy={busy}
                supplier={supplier}
                supplierQuery={supplierQuery}
                supplierHits={supplierHits}
                supplierLoading={supplierLoading}
                onSupplierQueryChange={setSupplierQuery}
                onSelectSupplier={selectSupplier}
                onClearSupplier={clearSupplier}
                onAddSupplier={
                  canAddSupplier
                    ? (name) => {
                        // Set before the dialog mounts and grabs focus.
                        quickSupplierOpenRef.current = true;
                        setQuickSupplierName(name);
                      }
                    : undefined
                }
                branchId={branchId}
                branches={branches}
                branchesLoading={branchesLoading}
                branchLocked={branchLocked}
                selectedBranchName={selectedBranchName}
                onBranchChange={setBranchId}
                receivedAtLocal={receivedAtLocal}
                onReceivedAtChange={setReceivedAtLocal}
                docRef={docRef}
                onDocRefChange={setDocRef}
                notes={notes}
                onNotesChange={setNotes}
                extras={extras}
                onExtrasChange={setExtras}
                showExtras={false}
              />
            </div>
          ) : (
            <div className="grid min-h-0 flex-1 gap-2 lg:grid-cols-[minmax(0,1fr)_minmax(15.5rem,18rem)] lg:items-stretch">
              <div className="flex min-h-0 min-w-0 flex-col gap-2">
                <DeliverySetupSection
                  layout="strip"
                  busy={busy}
                  supplier={supplier}
                  supplierQuery={supplierQuery}
                  supplierHits={supplierHits}
                  supplierLoading={supplierLoading}
                  onSupplierQueryChange={setSupplierQuery}
                  onSelectSupplier={selectSupplier}
                  onClearSupplier={clearSupplier}
                  branchId={branchId}
                  branches={branches}
                  branchesLoading={branchesLoading}
                  branchLocked={branchLocked}
                  selectedBranchName={selectedBranchName}
                  onBranchChange={setBranchId}
                  receivedAtLocal={receivedAtLocal}
                  onReceivedAtChange={setReceivedAtLocal}
                  docRef={docRef}
                  onDocRefChange={setDocRef}
                  notes={notes}
                  onNotesChange={setNotes}
                  extras={extras}
                  onExtrasChange={setExtras}
                  showExtras
                  onEditDelivery={() => openReceiptDrawer(false)}
                />

                <div ref={linesSectionRef} className="flex min-h-0 flex-1 flex-col">
                <SupplyDrawerSection
                  title="Receive stock"
                  hint="Qty, cost, sell, and margin. Turn on Expiry only if needed."
                  done={lineStats.valid > 0 && duplicateIds.length === 0}
                  className="flex min-h-0 flex-1 flex-col overflow-hidden"
                  action={
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      <SupplyPackGuideHintButton
                        open={packGuideOpen}
                        onOpenChange={handlePackGuideOpenChange}
                      />
                      {canLinkProducts && supplier ? (
                        <>
                          {canCreateProduct ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-9 gap-1 rounded-none px-2.5 text-xs touch-manipulation sm:h-8 sm:px-2 sm:text-[10px]"
                              onClick={openCreateProductModal}
                              disabled={busy || !branchId.trim()}
                            >
                              <PackagePlus className="size-3.5" aria-hidden />
                              Create product
                            </Button>
                          ) : null}
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-9 gap-1 rounded-none px-2.5 text-xs touch-manipulation sm:h-8 sm:px-2 sm:text-[10px]"
                            onClick={openLinkModal}
                            disabled={busy}
                          >
                            <Plus className="size-3.5" aria-hidden />
                            Add product
                          </Button>
                        </>
                      ) : null}
                    </div>
                  }
                  bodyClassName="flex min-h-0 flex-1 flex-col p-0"
                >
                  {linksLoading ? (
                    <>
                      <SupplyLoadingInline label="Loading products…" />
                      <SupplyTableSkeleton />
                    </>
                  ) : rows.length === 0 ? (
                    <SupplyEmptyState
                      icon={PackagePlus}
                      title="No products linked yet"
                      description="Add a catalog product to this supplier, then receive it here."
                      action={
                        canLinkProducts ? (
                          <div className="flex flex-wrap items-center justify-center gap-2">
                            {canCreateProduct ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="gap-1 rounded-none"
                                onClick={openCreateProductModal}
                                disabled={busy || !supplier || !branchId.trim()}
                              >
                                <PackagePlus className="size-3.5" aria-hidden />
                                Create product
                              </Button>
                            ) : null}
                            <Button
                              type="button"
                              size="sm"
                              className="gap-1 rounded-none"
                              onClick={openLinkModal}
                              disabled={busy || !supplier}
                            >
                              <Plus className="size-3.5" aria-hidden />
                              Add product
                            </Button>
                          </div>
                        ) : null
                      }
                    />
                  ) : (
                    <>
                      {duplicateIds.length > 0 ? (
                        <div className={cn(nsdAlert, "m-2")}>
                          Duplicate products in the grid — keep one row per SKU.
                        </div>
                      ) : null}

                      <SupplyLinesToolbar
                        searchQuery={lineSearchQuery}
                        onSearchChange={setLineSearchQuery}
                        visibleCount={visibleRows.length}
                        totalCount={rows.length}
                        readyCount={lineStats.valid}
                        needsCount={needsCount}
                        lineFocus={lineFocus}
                        onLineFocusChange={setLineFocus}
                        showExpiry={showExpiry}
                        onShowExpiryChange={setShowExpiry}
                        layout={receiveLayout}
                        onLayoutChange={setReceiveLayout}
                        disabled={busy}
                      />

                      {visibleRows.length === 0 ? (
                        <div className="px-3 py-6 text-center">
                          <p className="text-sm text-muted-foreground">
                            {lineSearchQuery.trim()
                              ? `No lines match “${lineSearchQuery.trim()}”.`
                              : lineFocus === "fill"
                                ? "All quantities entered — switch to All to finish cost & retail."
                                : lineFocus === "ready"
                                  ? "No ready lines yet — enter qty & cost."
                                  : "No lines to show."}
                          </p>
                          {lineFocus !== "all" && !lineSearchQuery.trim() ? (
                            <button
                              type="button"
                              className="mt-2 text-xs font-semibold text-primary underline-offset-2 hover:underline"
                              onClick={() => setLineFocus("all")}
                            >
                              Show all lines
                            </button>
                          ) : null}
                        </div>
                      ) : (
                        <>
                          {!receiveIsLedger ? (
                            <div className="grid min-h-0 flex-1 content-start items-start justify-start gap-2 overflow-auto p-2 lg:auto-rows-max lg:grid-cols-[repeat(auto-fill,minmax(12.75rem,14.5rem))] lg:gap-2.5 lg:p-2.5">
                            {visibleRows.map((row) => {
                              const p = linePayload(row);
                              const pack = rowPack(row);
                              const stock = rowStock(row);
                              const qty = supplyStockQty(row.qtyStr, pack);
                              const entryQty = supplyEntryQty(row.qtyStr, pack);
                              const catalogQty = postedCatalogQty(row);
                              const stockAfter =
                                stock != null && catalogQty != null
                                  ? stock + catalogQty
                                  : null;
                              const countNote = rowReceiveCaption(row);
                              const iid = rowItemId(row);
                              const hint = iid ? rowPricing[iid] : undefined;
                              const unitCost = supplyUnitCost(
                                row.unitStr,
                                pack,
                              );
                              const marginCost = supplyMarginCost(
                                row.unitStr,
                                pack,
                              );
                              const packPrice =
                                pack != null
                                  ? parseNonNeg(row.unitStr)
                                  : null;
                              const packSell = supplyPackSell(
                                row.sellPriceStr,
                                row.unitStr,
                                pack,
                                row.item,
                              );
                              const referenceCost =
                                row.source === "linked"
                                  ? rowReferenceCost(row.link)
                                  : null;
                              const reorderLevel =
                                row.source === "linked"
                                  ? linkReorderLevel(row.link)
                                  : null;
                              return (
                                <Fragment key={row.key}>
                                  <div
                                    className="lg:hidden"
                                    data-nsd-row={row.key}
                                  >
                                  <SupplyDraftLineCard
                                    canSavePackOption={canCreateProduct}
                                    row={row}
                                    label={rowLabel(row)}
                                    barcode={rowBarcode(row)}
                                    busy={busy}
                                    canSetSellPrice={canSetSellPrice}
                                    isReady={p != null}
                                    stock={stock}
                                    stockAfter={stockAfter}
                                    lineTotal={p?.amountMoney ?? null}
                                    qty={pack ? entryQty : qty}
                                    unitCost={pack ? packPrice : unitCost}
                                    marginCost={marginCost}
                                    packSell={packSell}
                                    sellUnitLabel={
                                      pack ? supplyPackUnitLabel(pack) : null
                                    }
                                    referenceCost={referenceCost}
                                    reorderLevel={reorderLevel}
                                    pricingHint={hint}
                                    hasItemId={Boolean(iid)}
                                    branchId={branchId}
                                    canEditStock={
                                      canEditOnHandStock && Boolean(iid)
                                    }
                                    itemId={iid}
                                    receivedYmd={receivedYmd}
                                    showSellExpiry
                                    showExpiryColumn={showExpiry}
                                    shelfMode
                                    thumbUrl={posTileThumbUrl(
                                      rowLabel(row),
                                      row.item?.thumbnailUrl ??
                                        row.link?.thumbnailUrl,
                                    )}
                                    packMode={rowPack(row)}
                                    packSkuHint={rowPackSkuHint(row)}
                                    onStockChange={(next) => {
                                      if (!iid) return;
                                      setRows((prev) =>
                                        applyOnHandToRows(prev, iid, next),
                                      );
                                    }}
                                    onQtyChange={(value) =>
                                      setRows((prev) =>
                                        prev.map((r) =>
                                          r.key === row.key
                                            ? { ...r, qtyStr: value }
                                            : r,
                                        ),
                                      )
                                    }
                                    onPackModeChange={(next) =>
                                      setRows((prev) =>
                                        prev.map((r) =>
                                          r.key === row.key
                                            ? applyRowPackMode(r, next)
                                            : r,
                                        ),
                                      )
                                    }
                                    savedOptions={rowSavedPacks(row)}
                                    onPackOptionIdChange={(packOptionId) =>
                                      setRows((prev) =>
                                        prev.map((r) =>
                                          r.key === row.key
                                            ? { ...r, packOptionId }
                                            : r,
                                        ),
                                      )
                                    }
                                    onUnitChange={(value) =>
                                      setRows((prev) =>
                                        prev.map((r) =>
                                          r.key === row.key
                                            ? { ...r, unitStr: value }
                                            : r,
                                        ),
                                      )
                                    }
                                    onSellPriceChange={(value) =>
                                      setRows((prev) =>
                                        prev.map((r) =>
                                          r.key === row.key
                                            ? {
                                                ...r,
                                                sellPriceStr: value,
                                                sellPriceTouched: true,
                                              }
                                            : r,
                                        ),
                                      )
                                    }
                                    onExpiryChange={(value) =>
                                      setRows((prev) =>
                                        prev.map((r) =>
                                          r.key === row.key
                                            ? { ...r, expiry: value }
                                            : r,
                                        ),
                                      )
                                    }
                                    onLotChange={(value) =>
                                      setRows((prev) =>
                                        prev.map((r) =>
                                          r.key === row.key
                                            ? { ...r, lot: value }
                                            : r,
                                        ),
                                      )
                                    }
                                    onItemChange={(item) =>
                                      setRows((prev) =>
                                        prev.map((r) =>
                                          r.key === row.key
                                            ? {
                                                ...r,
                                                item,
                                                sellPriceStr: "",
                                                sellPriceTouched: false,
                                              }
                                            : r,
                                        ),
                                      )
                                    }
                                    onRemove={() => removeRow(row.key)}
                                    onQtyEnterNext={() =>
                                      focusNextEmptyQty(row.key)
                                    }
                                    onFocusCost={() =>
                                      focusNsdField(row.key, "cost")
                                    }
                                    onFocusRetail={() =>
                                      focusNsdField(row.key, "retail")
                                    }
                                    onFocusExpiry={() =>
                                      focusNsdField(row.key, "expiry")
                                    }
                                  />
                                  </div>
                                  <div
                                    className="hidden lg:block"
                                    data-nsd-row={row.key}
                                  >
                                    <SupplyShelfTile
                                      canSavePackOption={canCreateProduct}
                                      row={row}
                                      label={rowLabel(row)}
                                      barcode={rowBarcode(row)}
                                      sku={rowSku(row)}
                                      thumbUrl={posTileThumbUrl(
                                        rowLabel(row),
                                        row.item?.thumbnailUrl ??
                                          row.link?.thumbnailUrl,
                                      )}
                                      busy={busy}
                                      canSetSellPrice={canSetSellPrice}
                                      isReady={p != null}
                                      stock={stock}
                                      stockAfter={stockAfter}
                                      lineTotal={p?.amountMoney ?? null}
                                      qty={pack ? entryQty : qty}
                                      unitCost={pack ? packPrice : unitCost}
                                      marginCost={marginCost}
                                      sellUnitLabel={
                                        pack ? supplyPackUnitLabel(pack) : null
                                      }
                                      referenceCost={referenceCost}
                                      pricingHint={hint}
                                      hasItemId={Boolean(iid)}
                                      branchId={branchId}
                                      packDefaults={rowPackDefaults(row)}
                                      packSkuHint={rowPackSkuHint(row)}
                                      packMode={rowPack(row)}
                                      savedOptions={rowSavedPacks(row)}
                                      onQtyChange={(value) =>
                                        setRows((prev) =>
                                          prev.map((r) =>
                                            r.key === row.key
                                              ? { ...r, qtyStr: value }
                                              : r,
                                          ),
                                        )
                                      }
                                      onUnitChange={(value) =>
                                        setRows((prev) =>
                                          prev.map((r) =>
                                            r.key === row.key
                                              ? { ...r, unitStr: value }
                                              : r,
                                          ),
                                        )
                                      }
                                      onSellPriceChange={(value) =>
                                        setRows((prev) =>
                                          prev.map((r) =>
                                            r.key === row.key
                                              ? {
                                                  ...r,
                                                  sellPriceStr: value,
                                                  sellPriceTouched: true,
                                                }
                                              : r,
                                          ),
                                        )
                                      }
                                      onItemChange={(item) =>
                                        setRows((prev) =>
                                          prev.map((r) =>
                                            r.key === row.key
                                              ? {
                                                  ...r,
                                                  item,
                                                  sellPriceStr: "",
                                                  sellPriceTouched: false,
                                                }
                                              : r,
                                          ),
                                        )
                                      }
                                      onRemove={() => removeRow(row.key)}
                                      onPackModeChange={(next) =>
                                        setRows((prev) =>
                                          prev.map((r) =>
                                            r.key === row.key
                                              ? applyRowPackMode(r, next)
                                              : r,
                                          ),
                                        )
                                      }
                                      onPackOptionIdChange={(packOptionId) =>
                                        setRows((prev) =>
                                          prev.map((r) =>
                                            r.key === row.key
                                              ? { ...r, packOptionId }
                                              : r,
                                          ),
                                        )
                                      }
                                      onPackModalOpenChange={
                                        handlePackModalOpenChange
                                      }
                                      onQtyEnterNext={() =>
                                        focusNextEmptyQty(row.key)
                                      }
                                      onFocusCost={() =>
                                        focusNsdField(row.key, "cost")
                                      }
                                      onFocusRetail={() =>
                                        focusNsdField(row.key, "retail")
                                      }
                                      expiry={row.expiry}
                                      lot={row.lot ?? ""}
                                      receivedYmd={receivedYmd}
                                      countNote={countNote}
                                      onExpiryChange={(value) =>
                                        setRows((prev) =>
                                          prev.map((r) =>
                                            r.key === row.key
                                              ? { ...r, expiry: value }
                                              : r,
                                          ),
                                        )
                                      }
                                      onLotChange={(value) =>
                                        setRows((prev) =>
                                          prev.map((r) =>
                                            r.key === row.key
                                              ? { ...r, lot: value }
                                              : r,
                                          ),
                                        )
                                      }
                                    />
                                  </div>
                                </Fragment>
                              );
                            })}
                          </div>
                          ) : null}

                          {receiveIsLedger ? (
                            <div className="min-h-0 flex-1 overflow-auto border-t border-border">
                            <table
                              className={cn(
                                "w-full border-collapse border border-border text-left text-xs",
                                showExpiry ? "min-w-[50rem]" : "min-w-[42rem]",
                              )}
                            >
                              <thead>
                                <tr className={nsdTableHead}>
                                  <th
                                    className={cn(
                                      nsdTableTh,
                                      nsdStickyProductHead,
                                    )}
                                  >
                                    Product
                                  </th>
                                  <th
                                    className={cn(
                                      nsdTableTh,
                                      nsdEntryLaneHead,
                                      "w-[5.25rem] text-right",
                                    )}
                                    title="Enter quantity first"
                                  >
                                    <span className="mr-1 font-mono text-[9px] opacity-70">
                                      1
                                    </span>
                                    Qty
                                  </th>
                                  <th
                                    className={cn(
                                      nsdTableTh,
                                      nsdEntryLaneHead,
                                      "w-[5.25rem] text-right",
                                    )}
                                    title="Then unit cost"
                                  >
                                    <span className="mr-1 font-mono text-[9px] opacity-70">
                                      2
                                    </span>
                                    Cost
                                  </th>
                                  <th
                                    className={cn(
                                      nsdTableTh,
                                      nsdEntryLaneHead,
                                      "w-[5.75rem] text-right",
                                    )}
                                    title="Qty × cost, or type total to set unit cost"
                                  >
                                    Total
                                  </th>
                                  <th
                                    className={cn(
                                      nsdTableTh,
                                      "w-[5.25rem] text-right",
                                    )}
                                    title="Optional shelf price"
                                  >
                                    <span className="mr-1 font-mono text-[9px] opacity-70">
                                      3
                                    </span>
                                    Sell
                                  </th>
                                  <th
                                    className={cn(
                                      nsdTableTh,
                                      nsdReadoutCell,
                                      "w-[4.25rem] text-right",
                                    )}
                                  >
                                    Margin
                                  </th>
                                  {showExpiry ? (
                                    <th
                                      className={cn(nsdTableTh, "min-w-[6rem]")}
                                    >
                                      Lot / expires
                                    </th>
                                  ) : null}
                                  <th className={cn(nsdTableTh, "w-7")} />
                                </tr>
                              </thead>
                              <tbody>
                                {visibleRows.map((row) => {
                                  const p = linePayload(row);
                                  const stock = rowStock(row);
                                  const pack = rowPack(row);
                                  const qty = supplyStockQty(row.qtyStr, pack);
                                  const entryQty = supplyEntryQty(
                                    row.qtyStr,
                                    pack,
                                  );
                                  const catalogQty = postedCatalogQty(row);
                                  const stockAfter =
                                    stock != null && catalogQty != null
                                      ? stock + catalogQty
                                      : null;
                                  const countNote = rowReceiveCaption(row);
                                  const iid = rowItemId(row);
                                  const hint = iid
                                    ? rowPricing[iid]
                                    : undefined;
                                  const isReady = p != null;
                                  const needsQty =
                                    parsePositiveQty(row.qtyStr) == null;
                                  const unitCost = supplyUnitCost(
                                    row.unitStr,
                                    pack,
                                  );
                                  const marginCost = supplyMarginCost(
                                    row.unitStr,
                                    pack,
                                  );
                                  const packPrice =
                                    pack != null
                                      ? parseNonNeg(row.unitStr)
                                      : null;
                                  const packSell = supplyPackSell(
                                    row.sellPriceStr,
                                    row.unitStr,
                                    pack,
                                    row.item,
                                  );
                                  const marginLabel =
                                    marginCost != null &&
                                    marginCost > 0 &&
                                    packSell != null
                                      ? formatSupplyMargin(
                                          packSell,
                                          marginCost,
                                        )
                                      : null;
                                  const belowCost =
                                    marginCost != null &&
                                    packSell != null &&
                                    marginCost > 0 &&
                                    packSell < marginCost;
                                  const referenceCost =
                                    row.source === "linked"
                                      ? rowReferenceCost(row.link)
                                      : null;
                                  const catalogPack = rowCatalogPack(row);
                                  const sellUnitLabel = pack
                                    ? supplyPackUnitLabel(pack)
                                    : null;
                                  return (
                                    <tr
                                      key={row.key}
                                      data-nsd-row={row.key}
                                      className={cn(
                                        nsdTableRow,
                                        needsQty ? nsdTableRowNeed : null,
                                        isReady ? nsdTableRowReady : null,
                                      )}
                                    >
                                      <td
                                        className={cn(
                                          nsdTableCell,
                                          nsdStickyProductCell,
                                          "bg-inherit py-1.5 align-middle",
                                        )}
                                      >
                                        <div className="flex min-w-0 items-start gap-2 pl-0.5">
                                          {rowPack(row) ? (
                                            <WholesalePackStamp
                                              units={rowPack(row)!.unitsPerPack}
                                              packCount={
                                                parsePositiveQty(row.qtyStr) ??
                                                1
                                              }
                                              packUnit={rowPack(row)!.packUnit}
                                              className="mt-0.5 shrink-0"
                                            />
                                          ) : catalogPack ? (
                                            <WholesalePackStamp
                                              units={catalogPack.size}
                                              packUnit={catalogPack.unit}
                                              className="mt-0.5 shrink-0 opacity-80"
                                            />
                                          ) : null}
                                          <div className="min-w-0 flex-1">
                                            {row.source === "adhoc" ? (
                                              <ProductPickCell
                                                sharp
                                                branchId={branchId}
                                                item={row.item}
                                                disabled={busy}
                                                onItemChange={(item) =>
                                                  setRows((prev) =>
                                                    prev.map((r) =>
                                                      r.key === row.key
                                                        ? {
                                                            ...r,
                                                            item,
                                                            sellPriceStr: "",
                                                            sellPriceTouched: false,
                                                          }
                                                        : r,
                                                    ),
                                                  )
                                                }
                                              />
                                            ) : (
                                              <div
                                                className="max-w-[16rem] truncate text-[13px] font-medium leading-snug"
                                                title={rowLabel(row)}
                                              >
                                                {rowLabel(row)}
                                              </div>
                                            )}
                                            {stock != null ? (
                                              <p
                                                className={cn(
                                                  "mt-0.5 text-[10px] tabular-nums text-muted-foreground",
                                                  stock <= 0 &&
                                                    "font-medium text-red-700 dark:text-red-300",
                                                )}
                                              >
                                                Stock{" "}
                                                {Number.isInteger(stock)
                                                  ? stock
                                                  : stock.toFixed(1)}
                                                {stockAfter != null &&
                                                catalogQty != null
                                                  ? ` → ${
                                                      Number.isInteger(
                                                        stockAfter,
                                                      )
                                                        ? stockAfter
                                                        : stockAfter.toFixed(1)
                                                    }`
                                                  : ""}
                                              </p>
                                            ) : null}
                                            {countNote ? (
                                              <p className="mt-0.5 text-[10px] font-medium tabular-nums text-primary">
                                                {countNote}
                                              </p>
                                            ) : null}
                                          </div>
                                        </div>
                                      </td>
                                      <td
                                        className={cn(
                                          nsdTableCell,
                                          nsdEntryLaneCell,
                                          "p-0 align-middle",
                                        )}
                                      >
                                        <SupplyQtyCell
                                          canSavePackOption={canCreateProduct}
                                          compact
                                          quiet
                                          value={row.qtyStr}
                                          packDefaults={rowPackDefaults(row)}
                                          packSkuHint={rowPackSkuHint(row)}
                                          initialPackPrice={
                                            pack ? row.unitStr : null
                                          }
                                          knownEachPrice={
                                            pack ? null : row.unitStr
                                          }
                                          packMode={pack}
                                          onPackModeChange={(next) =>
                                            setRows((prev) =>
                                              prev.map((r) =>
                                                r.key === row.key
                                                  ? applyRowPackMode(r, next)
                                                  : r,
                                              ),
                                            )
                                          }
                                          savedOptions={rowSavedPacks(row)}
                                          onPackOptionIdChange={(
                                            packOptionId,
                                          ) =>
                                            setRows((prev) =>
                                              prev.map((r) =>
                                                r.key === row.key
                                                  ? { ...r, packOptionId }
                                                  : r,
                                              ),
                                            )
                                          }
                                          onPackModalOpenChange={
                                            handlePackModalOpenChange
                                          }
                                          onChange={(value) =>
                                            setRows((prev) =>
                                              prev.map((r) =>
                                                r.key === row.key
                                                  ? { ...r, qtyStr: value }
                                                  : r,
                                              ),
                                            )
                                          }
                                          onUnitCostChange={(value) =>
                                            setRows((prev) =>
                                              prev.map((r) =>
                                                r.key === row.key
                                                  ? { ...r, unitStr: value }
                                                  : r,
                                              ),
                                            )
                                          }
                                          onEnterCost={() =>
                                            focusNsdField(row.key, "cost")
                                          }
                                          onEnterNext={() =>
                                            focusNextEmptyQty(row.key)
                                          }
                                          disabled={busy}
                                          isReady={isReady}
                                        />
                                      </td>
                                      <td
                                        className={cn(
                                          nsdTableCell,
                                          nsdEntryLaneCell,
                                          "p-0 align-middle",
                                        )}
                                      >
                                        <SupplyCostCell
                                          compact
                                          quiet
                                          value={row.unitStr}
                                          onChange={(value) =>
                                            setRows((prev) =>
                                              prev.map((r) =>
                                                r.key === row.key
                                                  ? { ...r, unitStr: value }
                                                  : r,
                                              ),
                                            )
                                          }
                                          onEnterNext={() =>
                                            focusNsdField(row.key, "total")
                                          }
                                          disabled={busy}
                                          referenceCost={referenceCost}
                                          packMode={rowPack(row)}
                                          unitEach={unitCost}
                                        />
                                      </td>
                                      <td
                                        className={cn(
                                          nsdTableCell,
                                          nsdEntryLaneCell,
                                          "p-0 align-middle",
                                        )}
                                      >
                                        <SupplyLineTotalCell
                                          compact
                                          quiet
                                          total={p?.amountMoney ?? null}
                                          qty={pack ? entryQty : qty}
                                          unitCost={pack ? packPrice : unitCost}
                                          isReady={isReady}
                                          disabled={busy}
                                          onUnitCostChange={(value) =>
                                            setRows((prev) =>
                                              prev.map((r) =>
                                                r.key === row.key
                                                  ? { ...r, unitStr: value }
                                                  : r,
                                              ),
                                            )
                                          }
                                          onEnterNext={() =>
                                            focusNsdField(row.key, "retail")
                                          }
                                        />
                                      </td>
                                      <td
                                        className={cn(
                                          nsdTableCell,
                                          "p-0 align-middle",
                                        )}
                                      >
                                        <SupplyShelfPriceCell
                                          compact
                                          quiet
                                          value={row.sellPriceStr}
                                          onChange={(value) =>
                                            setRows((prev) =>
                                              prev.map((r) =>
                                                r.key === row.key
                                                  ? {
                                                      ...r,
                                                      sellPriceStr: value,
                                                      sellPriceTouched: true,
                                                    }
                                                  : r,
                                              ),
                                            )
                                          }
                                          onEnterNext={() =>
                                            showExpiry
                                              ? focusNsdField(row.key, "expiry")
                                              : focusNextEmptyQty(row.key)
                                          }
                                          disabled={busy || !iid}
                                          canSetSellPrice={canSetSellPrice}
                                          hint={hint}
                                          unitStr={
                                            marginCost != null
                                              ? String(marginCost)
                                              : row.unitStr
                                          }
                                          sellUnitLabel={sellUnitLabel}
                                          sellPriceTouched={
                                            row.sellPriceTouched
                                          }
                                        />
                                      </td>
                                      <td
                                        className={cn(
                                          nsdTableCell,
                                          nsdReadoutCell,
                                          "px-2 py-1.5 text-right align-middle",
                                        )}
                                        title={
                                          belowCost
                                            ? "Sell is below cost"
                                            : marginLabel
                                              ? `Margin on cost: ${marginLabel}`
                                              : "Enter cost and sell to see margin"
                                        }
                                      >
                                        <span
                                          className={cn(
                                            "font-mono text-xs tabular-nums",
                                            belowCost
                                              ? "font-semibold text-red-700 dark:text-red-300"
                                              : marginLabel
                                                ? "text-primary"
                                                : "text-muted-foreground/45",
                                          )}
                                        >
                                          {belowCost
                                            ? (marginLabel ?? "Loss")
                                            : (marginLabel ?? "—")}
                                        </span>
                                      </td>
                                      {showExpiry ? (
                                        <td
                                          className={cn(
                                            nsdTableCell,
                                            "p-0 align-middle",
                                          )}
                                        >
                                          <input
                                            type="text"
                                            value={row.lot ?? ""}
                                            onChange={(e) => {
                                              const value = e.target.value;
                                              setRows((prev) =>
                                                prev.map((r) =>
                                                  r.key === row.key
                                                    ? { ...r, lot: value }
                                                    : r,
                                                ),
                                              );
                                            }}
                                            disabled={busy}
                                            maxLength={64}
                                            autoComplete="off"
                                            placeholder="Lot no."
                                            aria-label="Lot number"
                                            className="h-7 w-full border-0 border-b border-border/50 bg-transparent px-2 font-mono text-[12px] outline-none placeholder:font-sans placeholder:text-muted-foreground/60 focus-visible:bg-background"
                                          />
                                          <SupplyExpiryCell
                                            compact
                                            quiet
                                            label=""
                                            value={row.expiry}
                                            onChange={(value) =>
                                              setRows((prev) =>
                                                prev.map((r) =>
                                                  r.key === row.key
                                                    ? { ...r, expiry: value }
                                                    : r,
                                                ),
                                              )
                                            }
                                            disabled={busy}
                                            baseYmd={receivedYmd}
                                            onEnterNext={() =>
                                              focusNextEmptyQty(row.key)
                                            }
                                          />
                                        </td>
                                      ) : null}
                                      <td
                                        className={cn(
                                          nsdTableCell,
                                          "p-0 text-center align-middle",
                                        )}
                                      >
                                        <Button
                                          type="button"
                                          variant="ghost"
                                          size="icon"
                                          className="size-7 rounded-none text-destructive hover:bg-destructive/10"
                                          disabled={busy}
                                          aria-label="Remove row"
                                          onClick={() => removeRow(row.key)}
                                        >
                                          <Trash2 className="size-3.5" />
                                        </Button>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                            </div>
                          ) : null}
                        </>
                      )}
                    </>
                  )}
                </SupplyDrawerSection>
              </div>
            </div>

            <SupplyDrawerSummaryPanel
              className="hidden h-full min-h-0 lg:flex"
              supplierName={supplier?.name ?? null}
              branchName={selectedBranchName}
              lines={slipLines}
              lineStats={lineStats}
              estimatedProfit={estimatedProfit}
              extrasTotal={extrasTotal}
              canPost={canPost}
              currency={currency}
              onEditExtras={focusExtraCosts}
              onOpenLine={focusSlipLine}
            />
          </div>
          )}
        </form>
      </FormDrawer>

      <SupplyReceiptDrawer
        open={receiptDrawerOpen}
        onOpenChange={(next) => {
          setReceiptDrawerOpen(next);
          if (!next) setReceiptFocusExtras(false);
        }}
        busy={busy}
        supplier={supplier}
        onChangeSupplier={clearSupplier}
        branchId={branchId}
        branches={branches}
        branchesLoading={branchesLoading}
        branchLocked={branchLocked}
        selectedBranchName={selectedBranchName}
        onBranchChange={setBranchId}
        receivedAtLocal={receivedAtLocal}
        onReceivedAtChange={setReceivedAtLocal}
        docRef={docRef}
        onDocRefChange={setDocRef}
        notes={notes}
        onNotesChange={setNotes}
        extras={extras}
        onExtrasChange={setExtras}
        focusExtras={receiptFocusExtras}
      />

      <LinkSupplierProductModal
        open={addLineOpen}
        onOpenChange={(next) => {
          setAddLineOpen(next);
          if (!next) {
            setLinkModalSupplierId(null);
          }
        }}
        branchId={branchId}
        supplierId={linkModalSupplierId ?? supplier?.id ?? null}
        supplierName={supplier?.name ?? null}
        busy={busy}
        onLink={linkProductFromModal}
      />

      <QuickAddSupplierDialog
        open={quickSupplierName !== null}
        initialName={quickSupplierName ?? ""}
        layer="over-drawer"
        onOpenChange={(next) => {
          if (next) return;
          setQuickSupplierName(null);
          // Let the dialog finish closing before the drawer may close again.
          window.setTimeout(() => {
            quickSupplierOpenRef.current = false;
          }, 0);
        }}
        onCreated={(created) => selectSupplier(created)}
      />

      <CashierCreateProductModal
        open={createProductOpen}
        onOpenChange={setCreateProductOpen}
        brandTheme={brandTheme}
        currency={currency}
        branchId={branchId}
        itemTypes={itemTypes}
        preferredItemTypeId={itemTypeId || null}
        purpose="receive"
        onCreated={(item, unitPrice) => {
          void onProductCreatedForSupply(item, unitPrice);
        }}
      />
    </>
  );
}
