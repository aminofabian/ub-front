"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Copy,
  Ellipsis,
  History,
  Link2,
  Loader2,
  MessageCircle,
  Package,
  PackagePlus,
  Plus,
  Printer,
  Search,
  Truck,
  Wallet,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { isMultiUnitPackSku, packSkuContentsLabel } from "@/lib/pack-sell-sku";

import { BarcodeScanner } from "@/components/barcode-scanner";
import { CashierCreateProductModal } from "@/components/cashier/cashier-create-product-modal";
import { CashierPrintPicker } from "@/components/order/cashier-print-picker";
import { useDashboard } from "@/components/dashboard-provider";
import { SupplierReceiveLinkModal } from "@/components/supplier-receive/supplier-receive-link-modal";
import {
  buildMarketplaceOrderText,
  buildWhatsAppOrderUrl,
} from "@/app/marketplace/_lib/marketplace-order-pdf";
import { AdvanceDepositDrawer } from "@/app/(dashboard)/supplies/_components/advance-deposit-drawer";
import { SupplyPackQtyModal } from "@/app/(dashboard)/supplies/_components/supply-pack-qty-modal";
import {
  INDIVIDUAL_ITEM_LABEL,
  formatPackMoneyInput,
  orderLinePackName,
  packagingLabel,
  packPriceFromEach,
} from "@/lib/pack-configuration";
import { formatSupplyMoney, supplyN } from "@/app/(dashboard)/supplies/_components/supplies-shared";
import { posBrandThemeStyle } from "@/lib/brand-theme";
import { getSessionTenantId } from "@/lib/auth";
import { Permission, hasPermission } from "@/lib/permissions";
import {
  clerkSupplierItemTypeIds,
  filterLinksByItemTypes,
} from "@/lib/clerk-supplier-scope";
import { canLinkSupplierProducts, canWriteSuppliers } from "@/lib/supplier-access";
import { QuickAddSupplierDialog } from "@/components/procurement/quick-add-supplier-dialog";
import { displaySupplierName } from "@/lib/supplier-display";
import { APP_ROUTES } from "@/lib/config";
import {
  addItemSupplierLink,
  fetchPathAPurchaseOrder,
  fetchSupplierContacts,
  fetchSupplierItemLinks,
  fetchSuppliers,
  postPathAPurchaseOrder,
  postPathAPurchaseOrderLine,
  postPathAPurchaseOrderNotify,
  postPathAPurchaseOrderCancel,
  postPathAPurchaseOrderSend,
  postPathAPurchaseOrderSendToSupplier,
  dispatchTillPrint,
  type ItemLinkPackOfferRecord,
  type PathAPurchaseOrderDetailRecord,
  type SupplierContactRecord,
  type SupplierItemLinkRecord,
  type SupplierRecord,
} from "@/lib/api";
import { describeTillSend } from "@/lib/till-remote-print";
import {
  readOrderCartDraft,
  writeOrderCartDraft,
  type OrderCartPackMeta,
  type OrderCartPackSelection,
  type OrderCartPriceMeta,
  type OrderCartQty,
  type OrderCartTotalMeta,
} from "@/lib/order-cart-storage";
import {
  encodeTenantCartTicket,
  matchOrderTicketToLinks,
  parseOrderTicket,
  parseOrderTicketFromInput,
  tenantOrderTicketPath,
} from "@/lib/order-ticket";
import { posTileThumbUrl } from "@/lib/pos-tile-thumb";
import { cn, formatMoney } from "@/lib/utils";
import { useOrderTemplate } from "@/hooks/use-order-template";

import { SupplierGuideDrawer } from "@/app/(dashboard)/suppliers/_components/SupplierGuideDrawer";
import { applyPoDetailToCart } from "@/app/(dashboard)/order/_lib/order-lifetime-stats";
import { fetchShopCatalogLinks } from "@/app/(dashboard)/order/_lib/shop-catalog-link";
import { OrderCatalogSetupPanel } from "./order-catalog-setup-panel";
import {
  OrderNotifyOptions,
  useOrderNotifyPrefs,
} from "./order-notify-options";
import { OrderPastOrdersDrawer } from "./order-past-orders-drawer";
import { OrderProductLedger } from "./order-product-ledger";
import { OrderProductShelf } from "./order-product-shelf";
import { OrderQtyField } from "./order-qty-field";
import {
  OrderSlipImportDialog,
  type SlipApplyResult,
} from "./order-slip-import-dialog";
import { OrderTemplatePicker } from "./order-template-picker";
import { type OrderParentOption } from "./order-parent-floater";
import {
  salesHair,
  salesSurface,
  salesToolBtnClass,
} from "@/components/sales/sales-surface";

const ORDER_CURRENCY = "KES";
const SLIP_LINE_FLOOR = "min-h-[14.5rem] flex-[1_0_14.5rem]";

type CartQty = OrderCartQty;

function cartItemIds(cart: CartQty): string[] {
  return Object.keys(cart).filter((id) => (cart[id] ?? 0) > 0);
}

function PackChoiceChip({
  active,
  onClick,
  children,
  title,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  title?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-pressed={active}
      className={cn(
        "inline-flex h-7 min-w-7 items-center justify-center rounded-none border px-2 text-[11px] font-medium transition",
        active
          ? "border-[var(--pos-primary,#0f766e)] bg-white text-[var(--pos-primary,#0f766e)]"
          : "border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white text-[var(--order-ink,#15231f)] hover:border-[color-mix(in_srgb,var(--order-ink,#15231f)_22%,transparent)]",
      )}
    >
      {children}
    </button>
  );
}

async function copyText(value: string, label: string) {
  try {
    await navigator.clipboard.writeText(value);
    toast.success(`${label} copied`);
  } catch {
    toast.error(`Could not copy ${label.toLowerCase()}`);
  }
}

function toNum(v: unknown): number {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    const n = Number.parseFloat(v);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

function unitCost(link: SupplierItemLinkRecord): number {
  const candidates = [
    link.lastCostPrice,
    link.defaultCostPrice,
    link.catalogBuyingPrice,
  ];
  for (const c of candidates) {
    const n = toNum(c);
    if (n > 0) return n;
  }
  return 0;
}

function linkPacks(link: SupplierItemLinkRecord): ItemLinkPackOfferRecord[] {
  return link.packs && link.packs.length > 0 ? link.packs : [];
}

/** Saved pack price, or the item's cost × how many the pack holds. */
function savedPackPrice(
  link: SupplierItemLinkRecord,
  option: ItemLinkPackOfferRecord,
): number | null {
  if (option.unitPrice != null && Number.isFinite(option.unitPrice)) {
    return option.unitPrice;
  }
  const each = unitCost(link);
  if (!(each > 0) || !(option.unitsPerPack > 1)) return null;
  return Math.round(each * option.unitsPerPack * 100) / 100;
}

/** Price for one pack (or one unit when not packed). */
function packUnitPrice(
  link: SupplierItemLinkRecord,
  pack: OrderCartPackSelection | null,
  priceOverride: number | null = null,
): number {
  if (priceOverride != null && priceOverride > 0) return priceOverride;
  if (pack && pack.size > 1) {
    if (pack.price != null && pack.price > 0) return pack.price;
    return unitCost(link);
  }
  return unitCost(link);
}

function lineTotal(
  link: SupplierItemLinkRecord,
  qty: number,
  pack: OrderCartPackSelection | null = null,
  priceOverride: number | null = null,
  totalOverride: number | null = null,
): number {
  if (totalOverride != null && totalOverride > 0) return totalOverride;
  return packUnitPrice(link, pack, priceOverride) * qty;
}

/**
 * Cash-style override for line / order totals.
 * `exact` leaves the computed amount alone; the rest snap to a step.
 */
type OrderRoundMode = "exact" | "2dp" | "1dp" | "whole";

const ORDER_ROUND_MODES: {
  id: OrderRoundMode;
  label: string;
  hint: string;
}[] = [
  { id: "exact", label: "as-is", hint: "Keep exact computed totals" },
  { id: "2dp", label: ".00", hint: "Nearest 2 decimal places" },
  { id: "1dp", label: ".0", hint: "Nearest 1 decimal place" },
  { id: "whole", label: "1", hint: "Nearest whole number" },
];

function roundToMode(amount: number, mode: OrderRoundMode): number {
  if (!Number.isFinite(amount) || mode === "exact") return amount;
  if (mode === "2dp") return Math.round(amount * 100) / 100;
  if (mode === "1dp") return Math.round(amount * 10) / 10;
  return Math.round(amount);
}

/** Snap target for a line — skip zeros so a tiny line never becomes blank. */
function snapAmount(
  amount: number,
  mode: Exclude<OrderRoundMode, "exact">,
): number | null {
  if (!(amount > 0)) return null;
  const snapped = roundToMode(amount, mode);
  return snapped > 0 ? snapped : null;
}

function amountsMatch(a: number, b: number): boolean {
  return Math.abs(a - b) < 0.0005;
}

/** Button label = the money you get, not an abstract precision code. */
function formatSnapTarget(
  amount: number,
  mode: Exclude<OrderRoundMode, "exact">,
): string {
  if (mode === "2dp") return amount.toFixed(2);
  if (mode === "1dp") return amount.toFixed(1);
  return String(Math.round(amount));
}

/** Show unit prices without dumping float noise into the field. */
function formatUnitPriceDisplay(price: number): string {
  if (!(price > 0)) return "";
  const rounded = Math.round(price * 10000) / 10000;
  if (rounded > 0) return String(rounded);
  return price.toFixed(6).replace(/\.?0+$/, "") || "0";
}

function PackEachField({
  packPrice,
  units,
  onPackPrice,
}: {
  packPrice: number;
  units: number;
  onPackPrice: (packPrice: number) => void;
}) {
  const each =
    units > 0 ? Math.round((packPrice / units) * 100) / 100 : null;
  const [draft, setDraft] = useState<string | null>(null);
  const shown =
    draft ?? (each != null && each > 0 ? formatPackMoneyInput(each) : "");
  return (
    <label className="inline-flex min-w-0 flex-col items-end gap-0.5">
      <span className="text-[10px] font-medium text-[color-mix(in_srgb,var(--order-ink,#15231f)_48%,transparent)]">
        Price per item
      </span>
      <input
        className="h-8 w-[4.75rem] max-w-full rounded-none border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white px-1.5 text-right font-mono text-[12px] font-semibold tabular-nums text-[var(--order-ink,#15231f)] outline-none focus:border-[var(--pos-primary,#0f766e)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--pos-primary,#0f766e)_18%,transparent)] max-xl:h-11 max-xl:w-[6rem] max-xl:rounded-lg max-xl:text-base"
        inputMode="decimal"
        aria-label="Price per item"
        value={shown}
        placeholder="0"
        onFocus={() => setDraft(shown)}
        onChange={(event) => {
          const raw = event.target.value.replace(",", ".");
          if (raw !== "" && !/^\d*\.?\d{0,4}$/.test(raw)) return;
          setDraft(raw);
          if (raw === "" || raw === "." || raw.endsWith(".")) return;
          const next = Number.parseFloat(raw);
          const pack = packPriceFromEach(next, units);
          if (pack != null) onPackPrice(pack);
        }}
        onBlur={() => setDraft(null)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            (event.target as HTMLInputElement).blur();
          }
        }}
      />
    </label>
  );
}

function formatLineTotalDisplay(amount: number): string {
  if (!(amount > 0)) return "";
  const rounded = Math.round(amount * 10000) / 10000;
  if (Number.isInteger(rounded)) return String(rounded);
  return String(rounded);
}

function roundModeTicketParam(
  mode: OrderRoundMode,
): "2" | "1" | "0" | null {
  if (mode === "2dp") return "2";
  if (mode === "1dp") return "1";
  if (mode === "whole") return "0";
  return null;
}

/** Stock units for a Path A PO line (packs × size when packed). */
function stockQtyOrdered(
  qty: number,
  pack: OrderCartPackSelection | null,
): number {
  if (pack && pack.size > 1) return qty * pack.size;
  return qty;
}

/** Unit cost for PO posting (each piece when packed). */
function stockUnitCost(
  link: SupplierItemLinkRecord,
  pack: OrderCartPackSelection | null,
  priceOverride: number | null = null,
): number {
  if (pack && pack.size > 1) {
    const packPrice = packUnitPrice(link, pack, priceOverride);
    return pack.size > 0
      ? Math.round((packPrice / pack.size) * 10000) / 10000
      : packPrice;
  }
  if (priceOverride != null && priceOverride > 0) return priceOverride;
  return unitCost(link);
}

function normalizeParentLabel(label: string): string {
  return label.trim().replace(/\s+/g, " ").toLowerCase();
}

function linkParentId(link: SupplierItemLinkRecord): string {
  const variantOf = link.variantOfItemId?.trim();
  if (variantOf) return variantOf;

  const parentName = link.parentItemName?.trim();
  if (parentName) return `name:${normalizeParentLabel(parentName)}`;

  const name = link.itemName?.trim() || "";
  const sep = name.indexOf(" · ");
  if (sep > 0) return `name:${normalizeParentLabel(name.slice(0, sep))}`;
  if (name) return `name:${normalizeParentLabel(name)}`;
  return link.itemId;
}

function linkParentLabel(link: SupplierItemLinkRecord): string {
  const parent = link.parentItemName?.trim();
  if (parent) return parent;
  const name = link.itemName?.trim() || link.sku?.trim() || "Product";
  const sep = name.indexOf(" · ");
  return sep > 0 ? name.slice(0, sep) : name;
}

export function TenantOrderWorkspace({
  initialTicket = null,
  initialSupplierId = null,
  initialMarketplaceSupplierId = null,
  initialRoundTo10 = false,
  initialEditPoId = null,
  initialReorderPoId = null,
  initialSlipOpen = false,
  embedded = false,
  onOpenConfirm,
}: {
  /** Shared order ticket from `/order?ticket=` or marketplace `?o=`. */
  initialTicket?: string | null;
  initialSupplierId?: string | null;
  initialMarketplaceSupplierId?: string | null;
  initialRoundTo10?: boolean;
  /** Draft purchase order to keep editing; the old draft is cancelled once the new one saves. */
  initialEditPoId?: string | null;
  /** Past purchase order to copy into a new one. */
  initialReorderPoId?: string | null;
  /** Open the handwritten-slip reader straight away (the `/order?slip=1` shortcut). */
  initialSlipOpen?: boolean;
  /** Fill parent (e.g. till / grocery drawer) instead of page viewport height. */
  embedded?: boolean;
  /** When set, Confirm opens this callback instead of navigating to receive. */
  onOpenConfirm?: () => void;
} = {}) {
  const { branchId, me, business, itemTypes, itemTypeId, branches } =
    useDashboard();
  const { effective: orderTemplate, setTemplate: setOrderTemplate } =
    useOrderTemplate();
  const brandTheme = useMemo(
    () => posBrandThemeStyle(business?.branding ?? null),
    [business?.branding],
  );
  const canLinkProducts = canLinkSupplierProducts(me, business);
  const canAddSupplier = canWriteSuppliers(me, business);
  const canCreateProduct = hasPermission(
    me?.permissions,
    Permission.CatalogItemsWrite,
  );
  const canDeposit = hasPermission(
    me?.permissions,
    Permission.PurchasingPaymentWrite,
  );
  const currency = business?.currency?.trim().toUpperCase() || ORDER_CURRENCY;
  const businessId = getSessionTenantId()?.trim() ?? "";
  /** Departments this person may order for — scopes suppliers and their catalogs. */
  const supplierItemTypeIds = useMemo(
    () => clerkSupplierItemTypeIds(me),
    [me],
  );
  const [suppliers, setSuppliers] = useState<SupplierRecord[]>([]);
  const [supplierId, setSupplierId] = useState<string | null>(
    initialSupplierId?.trim() || null,
  );
  const [links, setLinks] = useState<SupplierItemLinkRecord[]>([]);
  const [shopHits, setShopHits] = useState<SupplierItemLinkRecord[]>([]);
  const [keptShopLinks, setKeptShopLinks] = useState<SupplierItemLinkRecord[]>(
    [],
  );
  const [shopSearchBusy, setShopSearchBusy] = useState(false);
  const [contacts, setContacts] = useState<SupplierContactRecord[]>([]);
  const [loadingSuppliers, setLoadingSuppliers] = useState(true);
  const [loadingLinks, setLoadingLinks] = useState(false);
  const [filter, setFilter] = useState("");
  const [cart, setCart] = useState<CartQty>({});
  const [packByItemId, setPackByItemId] = useState<OrderCartPackMeta>({});
  const [priceByItemId, setPriceByItemId] = useState<OrderCartPriceMeta>({});
  const [priceDraftByItemId, setPriceDraftByItemId] = useState<
    Record<string, string>
  >({});
  const [totalDraftByItemId, setTotalDraftByItemId] = useState<
    Record<string, string>
  >({});
  /** Authoritative line totals after a cash snap / typed total (unit×qty can lose cents). */
  const [totalOverrideByItemId, setTotalOverrideByItemId] = useState<
    Record<string, number>
  >({});
  const [packSheetItemId, setPackSheetItemId] = useState<string | null>(null);
  const [placing, setPlacing] = useState(false);
  const [printCashierIds, setPrintCashierIds] = useState<string[]>([]);
  const [printingOrder, setPrintingOrder] = useState(false);
  const [whatsapping, setWhatsapping] = useState(false);
  const {
    prefs: notifyPrefs,
    setPrefs: setNotifyPrefs,
    adminReady,
  } = useOrderNotifyPrefs();
  const [depositOpen, setDepositOpen] = useState(false);
  const [depositSeed, setDepositSeed] = useState<{
    supplierId: string;
    amount: number;
    poNumber: string | null;
  } | null>(null);
  /** The order just saved: drives the "what happens next" panel on the slip. */
  const [placedOrder, setPlacedOrder] = useState<{
    poId: string;
    poNumber: string;
    supplierId: string;
    supplierName: string;
    total: number;
    draft: boolean;
  } | null>(null);
  /**
   * Draft being edited here. Set only once the order is confirmed to still be a
   * draft and every line loaded; its replacement then cancels it on save.
   */
  const [editingDraft, setEditingDraft] = useState<{
    poId: string;
    poNumber: string;
    supplierId: string;
  } | null>(null);
  /** Supplier whose catalogue is in `links` (null until the first load finishes). */
  const [linksSupplierId, setLinksSupplierId] = useState<string | null>(null);
  /** Bumped when an order is queued for the cart so the apply effect re-runs. */
  const [pendingPoTick, setPendingPoTick] = useState(0);
  const [quickSupplierOpen, setQuickSupplierOpen] = useState(false);
  const [supplierQuery, setSupplierQuery] = useState("");
  const [hydrated, setHydrated] = useState(false);
  const [parentFilterId, setParentFilterId] = useState<string | null>(null);
  const [inOrderOnly, setInOrderOnly] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [mobileOrderOpen, setMobileOrderOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [slipMoreOpen, setSlipMoreOpen] = useState(false);
  const [lineOrder, setLineOrder] = useState<string[]>([]);
  const [flashItemId, setFlashItemId] = useState<string | null>(null);
  const desktopSlipRef = useRef<HTMLDivElement>(null);
  const mobileSlipRef = useRef<HTMLDivElement>(null);
  const [supplierPickerOpen, setSupplierPickerOpen] = useState(false);
  /** Override line / order totals to a cash snap precision. */
  const [roundMode, setRoundMode] = useState<OrderRoundMode>("exact");
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState("");
  const [slipImportOpen, setSlipImportOpen] = useState(Boolean(initialSlipOpen));
  const [linkProductsOpen, setLinkProductsOpen] = useState(false);
  const [linkCatalogQuery, setLinkCatalogQuery] = useState("");
  const [createProductOpen, setCreateProductOpen] = useState(false);
  const [pastOrdersOpen, setPastOrdersOpen] = useState(false);
  const cartsBySupplierRef = useRef<Record<string, CartQty>>({});
  const packsBySupplierRef = useRef<Record<string, OrderCartPackMeta>>({});
  const pricesBySupplierRef = useRef<Record<string, OrderCartPriceMeta>>({});
  const totalsBySupplierRef = useRef<Record<string, OrderCartTotalMeta>>({});
  const supplierIdRef = useRef<string | null>(null);
  const ticketAppliedRef = useRef(false);
  const pendingTicketRef = useRef(parseOrderTicket(initialTicket));
  const pendingIsDraftEditRef = useRef(false);
  const pendingReorderPoRef = useRef<PathAPurchaseOrderDetailRecord | null>(
    null,
  );
  supplierIdRef.current = supplierId;

  const packSheetLink = packSheetItemId
    ? (links.find((l) => l.itemId === packSheetItemId) ?? null)
    : null;

  const persistDraft = (
    selectedSupplierId: string | null,
    nextCart: CartQty,
    nextPacks: OrderCartPackMeta,
    nextPrices: OrderCartPriceMeta,
    nextTotals: OrderCartTotalMeta,
  ) => {
    if (!businessId) return;
    const maps = { ...cartsBySupplierRef.current };
    const packMaps = { ...packsBySupplierRef.current };
    const priceMaps = { ...pricesBySupplierRef.current };
    const totalMaps = { ...totalsBySupplierRef.current };
    if (selectedSupplierId) {
      const clean = { ...nextCart };
      if (Object.keys(clean).length === 0) {
        delete maps[selectedSupplierId];
        delete packMaps[selectedSupplierId];
        delete priceMaps[selectedSupplierId];
        delete totalMaps[selectedSupplierId];
      } else {
        maps[selectedSupplierId] = clean;
        const pruned: OrderCartPackMeta = {};
        for (const [itemId, pack] of Object.entries(nextPacks)) {
          if (clean[itemId] != null) pruned[itemId] = pack;
        }
        if (Object.keys(pruned).length === 0)
          delete packMaps[selectedSupplierId];
        else packMaps[selectedSupplierId] = pruned;
        const prunedPrices: OrderCartPriceMeta = {};
        for (const [itemId, price] of Object.entries(nextPrices)) {
          if (clean[itemId] != null) prunedPrices[itemId] = price;
        }
        if (Object.keys(prunedPrices).length === 0) {
          delete priceMaps[selectedSupplierId];
        } else {
          priceMaps[selectedSupplierId] = prunedPrices;
        }
        const prunedTotals: OrderCartTotalMeta = {};
        for (const [itemId, total] of Object.entries(nextTotals)) {
          if (clean[itemId] != null && Number.isFinite(total)) {
            prunedTotals[itemId] = total;
          }
        }
        if (Object.keys(prunedTotals).length === 0) {
          delete totalMaps[selectedSupplierId];
        } else {
          totalMaps[selectedSupplierId] = prunedTotals;
        }
      }
    }
    cartsBySupplierRef.current = maps;
    packsBySupplierRef.current = packMaps;
    pricesBySupplierRef.current = priceMaps;
    totalsBySupplierRef.current = totalMaps;
    writeOrderCartDraft({
      businessId,
      branchId,
      selectedSupplierId,
      cartsBySupplier: maps,
      packsBySupplier: packMaps,
      pricesBySupplier: priceMaps,
      totalsBySupplier: totalMaps,
    });
  };

  const clearCart = useCallback(() => {
    setCart({});
    setPackByItemId({});
    setPriceByItemId({});
    setPriceDraftByItemId({});
    setTotalDraftByItemId({});
    setTotalOverrideByItemId({});
    setLineOrder([]);
    setFlashItemId(null);
  }, []);

  useEffect(() => {
    if (!businessId) {
      setHydrated(true);
      return;
    }
    const draft = readOrderCartDraft(businessId, branchId);
    if (draft) {
      cartsBySupplierRef.current = draft.cartsBySupplier;
      packsBySupplierRef.current = draft.packsBySupplier ?? {};
      pricesBySupplierRef.current = draft.pricesBySupplier ?? {};
      totalsBySupplierRef.current = draft.totalsBySupplier ?? {};
      const preferred =
        initialSupplierId?.trim() || draft.selectedSupplierId || null;
      if (preferred) {
        setSupplierId(preferred);
        // Shared tickets replace the draft cart for that supplier.
        if (pendingTicketRef.current.length > 0) {
          setCart({});
          setPackByItemId({});
          setPriceByItemId({});
          setTotalOverrideByItemId({});
          setLineOrder([]);
        } else {
          const nextCart = draft.cartsBySupplier[preferred] ?? {};
          setCart(nextCart);
          setPackByItemId(draft.packsBySupplier?.[preferred] ?? {});
          setPriceByItemId(draft.pricesBySupplier?.[preferred] ?? {});
          setTotalOverrideByItemId(draft.totalsBySupplier?.[preferred] ?? {});
          setLineOrder(cartItemIds(nextCart));
        }
      }
    } else {
      cartsBySupplierRef.current = {};
      packsBySupplierRef.current = {};
      pricesBySupplierRef.current = {};
      totalsBySupplierRef.current = {};
      if (!initialSupplierId?.trim()) {
        setCart({});
        setPackByItemId({});
        setPriceByItemId({});
        setTotalOverrideByItemId({});
      }
    }
    setHydrated(true);
  }, [businessId, branchId, initialSupplierId]);

  useEffect(() => {
    let cancelled = false;
    setLoadingSuppliers(true);
    void fetchSuppliers(
      supplierItemTypeIds !== undefined
        ? { itemTypeIds: supplierItemTypeIds }
        : undefined,
    )
      .then((rows) => {
        if (cancelled) return;
        const active = rows.filter(
          (s) => s.status?.toLowerCase() === "active" && !s.deletedAt,
        );
        setSuppliers(active);
        setSupplierId((current) => {
          if (current && active.some((s) => s.id === current)) return current;
          const fromMarketplace = initialMarketplaceSupplierId?.trim();
          if (fromMarketplace) {
            const linked = active.find(
              (s) => s.marketplaceSupplierId === fromMarketplace,
            );
            if (linked) return linked.id;
          }
          const fromSid = initialSupplierId?.trim();
          if (fromSid && active.some((s) => s.id === fromSid)) return fromSid;
          return active[0]?.id ?? null;
        });
        // Legacy `r=10` (nearest ten) — closest available snap is whole units.
        if (initialRoundTo10) setRoundMode("whole");
      })
      .catch((error) => {
        toast.error(
          error instanceof Error ? error.message : "Failed to load suppliers",
        );
      })
      .finally(() => {
        if (!cancelled) setLoadingSuppliers(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    initialMarketplaceSupplierId,
    initialRoundTo10,
    initialSupplierId,
    supplierItemTypeIds,
  ]);

  useEffect(() => {
    if (!supplierId) {
      setContacts([]);
      return;
    }
    let cancelled = false;
    void fetchSupplierContacts(supplierId)
      .then((rows) => {
        if (!cancelled) setContacts(rows);
      })
      .catch(() => {
        if (!cancelled) setContacts([]);
      });
    return () => {
      cancelled = true;
    };
  }, [supplierId]);

  const reloadSupplierLinks = useCallback(async () => {
    if (!supplierId) {
      setLinks([]);
      return;
    }
    setLoadingLinks(true);
    try {
      const rows = await fetchSupplierItemLinks(supplierId, {
        branchId: branchId || undefined,
      });
      setLinks(
        filterLinksByItemTypes(
          rows.filter((r) => r.active),
          supplierItemTypeIds,
        ),
      );
      setLinksSupplierId(supplierId);
    } catch (error) {
      setLinks([]);
      setLinksSupplierId(supplierId);
      toast.error(
        error instanceof Error ? error.message : "Failed to load products",
      );
    } finally {
      setLoadingLinks(false);
    }
  }, [supplierId, branchId, supplierItemTypeIds]);

  useEffect(() => {
    setShopHits([]);
    setKeptShopLinks([]);
    setShopSearchBusy(false);
  }, [supplierId]);

  useEffect(() => {
    const q = filter.trim();
    if (q.length < 2) {
      setShopHits([]);
      setShopSearchBusy(false);
      return;
    }
    let cancelled = false;
    setShopSearchBusy(true);
    const timer = window.setTimeout(() => {
      void fetchShopCatalogLinks(q)
        .then((rows) => {
          if (!cancelled) {
            setShopHits(filterLinksByItemTypes(rows, supplierItemTypeIds));
          }
        })
        .catch(() => {
          if (!cancelled) setShopHits([]);
        })
        .finally(() => {
          if (!cancelled) setShopSearchBusy(false);
        });
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [filter, supplierItemTypeIds]);

  const catalogPool = useMemo(() => {
    const seen = new Set(links.map((link) => link.itemId));
    const extra = [...keptShopLinks, ...shopHits].filter((link) => {
      if (seen.has(link.itemId)) return false;
      seen.add(link.itemId);
      return true;
    });
    return [...links, ...extra];
  }, [links, keptShopLinks, shopHits]);

  const openLinkCatalog = useCallback((seedQuery?: string) => {
    setLinkCatalogQuery(seedQuery?.trim() ?? "");
    setLinkProductsOpen(true);
  }, []);

  useEffect(() => {
    if (!supplierId) {
      setLinks([]);
      return;
    }
    setCart(cartsBySupplierRef.current[supplierId] ?? {});
    setPackByItemId(packsBySupplierRef.current[supplierId] ?? {});
    setPriceByItemId(pricesBySupplierRef.current[supplierId] ?? {});
    setTotalOverrideByItemId(totalsBySupplierRef.current[supplierId] ?? {});
    setPriceDraftByItemId({});
    setTotalDraftByItemId({});
    setLineOrder(cartItemIds(cartsBySupplierRef.current[supplierId] ?? {}));
    void reloadSupplierLinks();
  }, [supplierId, reloadSupplierLinks]);

  // Apply a shared order ticket once the supplier catalogue is ready.
  useEffect(() => {
    if (ticketAppliedRef.current) return;
    if (loadingLinks || links.length === 0) return;
    const pending = pendingTicketRef.current;
    if (pending.length === 0) {
      ticketAppliedRef.current = true;
      return;
    }
    const result = matchOrderTicketToLinks(pending, links);
    ticketAppliedRef.current = true;
    pendingTicketRef.current = [];
    if (result.matched === 0) {
      toast.error(
        "Could not match that shared order to this supplier’s catalogue",
      );
      return;
    }
    setCart(result.cart);
    setLineOrder(cartItemIds(result.cart));
    setPackByItemId(result.packs);
    setPriceByItemId(result.prices);
    setTotalOverrideByItemId({});
    setMobileOrderOpen(true);
    if (result.missed.length > 0) {
      toast.message(
        `Loaded ${result.matched} line${result.matched === 1 ? "" : "s"} · ${result.missed.length} unmatched`,
      );
    } else {
      toast.success(
        `Loaded shared order · ${result.matched} line${result.matched === 1 ? "" : "s"}`,
      );
    }
  }, [loadingLinks, links]);

  // Apply a queued order (reorder, copy or draft edit) once *that* supplier's
  // catalogue has loaded. Waits instead of matching against another supplier's links.
  useEffect(() => {
    const pending = pendingReorderPoRef.current;
    if (!pending || loadingLinks) return;
    if (pending.supplierId !== supplierId) return;
    if (linksSupplierId !== pending.supplierId) return;

    const { po, editDraft } = { po: pending, editDraft: pendingIsDraftEditRef.current };
    pendingReorderPoRef.current = null;
    pendingIsDraftEditRef.current = false;

    const result = applyPoDetailToCart(po, links);

    if (result.matched === 0) {
      toast.error(
        editDraft
          ? `Could not load ${po.poNumber}: none of its items are in this supplier’s catalogue now. The draft is unchanged.`
          : "Could not match that order to this supplier’s current catalog",
      );
      return;
    }

    setCart(result.cart);
    setLineOrder(cartItemIds(result.cart));
    setPackByItemId(result.packs);
    setPriceByItemId(result.prices);
    setTotalOverrideByItemId({});
    setMobileOrderOpen(true);

    if (editDraft && result.missed === 0) {
      setEditingDraft({
        poId: po.id,
        poNumber: po.poNumber,
        supplierId: po.supplierId,
      });
      toast.success(`Editing draft ${po.poNumber}`);
    } else if (editDraft) {
      // Some lines could not load: saving must not silently drop them by cancelling the original.
      toast.message(
        `${result.missed} item${result.missed === 1 ? "" : "s"} on ${po.poNumber} ${result.missed === 1 ? "is" : "are"} no longer in this supplier’s catalogue. Saving creates a new order and keeps ${po.poNumber}; cancel it yourself if you do not need it.`,
      );
    } else if (result.missed > 0) {
      toast.message(
        `Loaded ${result.matched} line${result.matched === 1 ? "" : "s"} · ${result.missed} unavailable now`,
      );
    } else {
      toast.success(
        `Loaded ${po.poNumber} · ${result.matched} line${result.matched === 1 ? "" : "s"}`,
      );
    }
  }, [loadingLinks, links, linksSupplierId, supplierId, pendingPoTick]);

  useEffect(() => {
    setParentFilterId(null);
    setInOrderOnly(false);
  }, [supplierId]);

  useEffect(() => {
    if (!hydrated || !businessId) return;
    persistDraft(
      supplierId,
      cart,
      packByItemId,
      priceByItemId,
      totalOverrideByItemId,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- persist cart/supplier/packs/prices/totals only
  }, [
    hydrated,
    businessId,
    branchId,
    supplierId,
    cart,
    packByItemId,
    priceByItemId,
    totalOverrideByItemId,
  ]);

  const selectSupplier = (nextId: string) => {
    const prev = supplierIdRef.current;
    if (prev && prev !== nextId) {
      const maps = { ...cartsBySupplierRef.current, [prev]: cart };
      cartsBySupplierRef.current = maps;
      const packMaps = { ...packsBySupplierRef.current, [prev]: packByItemId };
      packsBySupplierRef.current = packMaps;
      const priceMaps = {
        ...pricesBySupplierRef.current,
        [prev]: priceByItemId,
      };
      pricesBySupplierRef.current = priceMaps;
      totalsBySupplierRef.current = {
        ...totalsBySupplierRef.current,
        [prev]: totalOverrideByItemId,
      };
    }
    setSupplierId(nextId);
  };

  /** Queue a past order for the cart; the apply effect loads it once its supplier's catalogue is in. */
  const reorderFromPo = useCallback(
    async (poId: string, opts?: { editDraft?: boolean }) => {
      const po = await fetchPathAPurchaseOrder(poId);
      const editDraft = Boolean(opts?.editDraft) && po.status === "draft";
      if (opts?.editDraft && !editDraft) {
        toast.message(
          `${po.poNumber} has already been sent, so it opens as a new order. The original is not changed.`,
        );
      }
      pendingReorderPoRef.current = po;
      pendingIsDraftEditRef.current = editDraft;
      setEditingDraft(null);
      if (po.supplierId !== supplierId) {
        selectSupplier(po.supplierId);
      }
      setPendingPoTick((tick) => tick + 1);
    },
    // selectSupplier is a plain function recreated each render; it reads refs and the
    // cart maps listed here, so those are the real inputs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [supplierId, cart, packByItemId, priceByItemId],
  );

  const activeSupplier = suppliers.find((s) => s.id === supplierId) ?? null;
  const activeSupplierLabel = activeSupplier
    ? displaySupplierName({
        name: activeSupplier.name,
        code: activeSupplier.code,
      })
    : null;
  const supplierWalletCredit = supplyN(activeSupplier?.prepaymentBalance);

  const refreshSuppliers = useCallback(async () => {
    try {
      const rows = await fetchSuppliers(
        supplierItemTypeIds !== undefined
          ? { itemTypeIds: supplierItemTypeIds }
          : undefined,
      );
      setSuppliers(
        rows.filter(
          (s) =>
            (s.status ?? "").toLowerCase() !== "inactive" && !s.deletedAt,
        ),
      );
    } catch {
      /* keep existing list */
    }
  }, [supplierItemTypeIds]);
  // `/order/new?edit=` (draft) or `?reorder=` (copy): load that order once suppliers are in.
  const initialPoLoadedRef = useRef(false);
  useEffect(() => {
    const poId = (initialEditPoId || initialReorderPoId)?.trim();
    if (!poId || initialPoLoadedRef.current || suppliers.length === 0) return;
    initialPoLoadedRef.current = true;
    void reorderFromPo(poId, {
      editDraft: Boolean(initialEditPoId?.trim()),
    }).catch((error: unknown) => {
      toast.error(
        error instanceof Error ? error.message : "Could not load that order",
      );
    });
  }, [initialEditPoId, initialReorderPoId, suppliers.length, reorderFromPo]);

  const linkedItemIds = useMemo(
    () => new Set(links.map((link) => link.itemId)),
    [links],
  );

  const filteredSuppliers = useMemo(() => {
    const q = supplierQuery.trim().toLowerCase();
    if (!q) return suppliers;
    return suppliers.filter((s) => s.name.toLowerCase().includes(q));
  }, [suppliers, supplierQuery]);

  const parentOptions = useMemo((): OrderParentOption[] => {
    const map = new Map<
      string,
      {
        label: string;
        thumbnailUrl: string | null;
        itemCount: number;
        lowStockCount: number;
      }
    >();
    for (const link of links) {
      const id = linkParentId(link);
      const existing = map.get(id);
      const stock = toNum(link.currentStock);
      const reorder = toNum(link.reorderLevel);
      const low = reorder > 0 && stock <= reorder;
      const thumb =
        link.itemId === id
          ? link.thumbnailUrl?.trim() || null
          : link.thumbnailUrl?.trim() || null;
      if (!existing) {
        map.set(id, {
          label: linkParentLabel(link),
          thumbnailUrl: thumb,
          itemCount: 1,
          lowStockCount: low ? 1 : 0,
        });
        continue;
      }
      existing.itemCount += 1;
      if (low) existing.lowStockCount += 1;
      if (!existing.thumbnailUrl && thumb) existing.thumbnailUrl = thumb;
      if (link.itemId === id && link.thumbnailUrl?.trim()) {
        existing.thumbnailUrl = link.thumbnailUrl.trim();
      }
    }
    const families = [...map.entries()]
      .map(([id, row]) => ({ id, ...row }))
      .sort((a, b) => a.label.localeCompare(b.label));
    const total = links.length;
    const lowTotal = families.reduce((sum, f) => sum + f.lowStockCount, 0);
    return [
      {
        id: "all",
        label: "All products",
        thumbnailUrl: null,
        itemCount: total,
        lowStockCount: lowTotal,
      },
      ...families,
    ];
  }, [links]);

  const visibleLinks = useMemo(() => {
    const q = filter.trim().toLowerCase();
    let rows = catalogPool;
    if (parentFilterId && !q) {
      rows = rows.filter((r) => linkParentId(r) === parentFilterId);
    }
    if (inOrderOnly && !q) {
      rows = rows.filter((r) => (cart[r.itemId] ?? 0) > 0);
    }
    if (q) {
      rows = rows.filter((r) => {
        const hay = [
          r.itemName,
          r.sku,
          r.barcode,
          r.supplierSku,
          r.variantName,
          r.parentItemName,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return hay.includes(q);
      });
    }
    return [...rows].sort((a, b) => {
      const stockA = toNum(a.currentStock);
      const stockB = toNum(b.currentStock);
      const lowA = stockA <= toNum(a.reorderLevel || 0) ? 0 : 1;
      const lowB = stockB <= toNum(b.reorderLevel || 0) ? 0 : 1;
      if (lowA !== lowB) return lowA - lowB;
      return a.itemName.localeCompare(b.itemName);
    });
  }, [catalogPool, filter, parentFilterId, inOrderOnly, cart]);

  const cartLines = useMemo(() => {
    const lines = catalogPool
      .filter((l) => (cart[l.itemId] ?? 0) > 0)
      .map((l) => ({
        link: l,
        qty: cart[l.itemId] ?? 0,
        // A tray/crate SKU is already a pack: never stack a buying pack on it.
        pack: isMultiUnitPackSku(l) ? null : (packByItemId[l.itemId] ?? null),
        packOptionId: isMultiUnitPackSku(l)
          ? null
          : (packByItemId[l.itemId]?.packOptionId ?? null),
        priceOverride: priceByItemId[l.itemId] ?? null,
        totalOverride: totalOverrideByItemId[l.itemId] ?? null,
      }));
    const rank = new Map(lineOrder.map((id, i) => [id, i]));
    return lines.sort((a, b) => {
      const ia = rank.get(a.link.itemId);
      const ib = rank.get(b.link.itemId);
      if (ia == null && ib == null) return 0;
      if (ia == null) return 1;
      if (ib == null) return -1;
      return ia - ib;
    });
  }, [catalogPool, cart, packByItemId, priceByItemId, totalOverrideByItemId, lineOrder]);

  const cartUnits = cartLines.reduce((sum, line) => sum + line.qty, 0);
  const cartTotal = cartLines.reduce(
    (sum, line) =>
      sum +
      lineTotal(
        line.link,
        line.qty,
        line.pack,
        line.priceOverride,
        line.totalOverride,
      ),
    0,
  );

  const roundedTotal = roundToMode(cartTotal, roundMode);
  const effectiveTotal = roundedTotal;
  const roundingActive =
    roundMode !== "exact" && !amountsMatch(roundedTotal, cartTotal);
  const snapMode =
    roundMode === "exact" ? null : (roundMode as Exclude<OrderRoundMode, "exact">);

  const openDeposit = (opts?: {
    amount?: number;
    poNumber?: string | null;
    afterPlace?: boolean;
  }) => {
    if (!canDeposit || !supplierId) {
      toast.error(
        !canDeposit
          ? "You don’t have permission to record deposits"
          : "Pick a supplier first",
      );
      return;
    }
    setDepositSeed({
      supplierId,
      amount: opts?.amount ?? effectiveTotal,
      poNumber: opts?.poNumber ?? null,
    });
    setDepositOpen(true);
    if (opts?.afterPlace) setPlacedOrder(null);
  };

  const supplierPhone = useMemo(() => {
    const primary =
      contacts.find((c) => c.primaryContact)?.phone?.trim() ||
      contacts.find((c) => c.phone?.trim())?.phone?.trim() ||
      activeSupplier?.payoutPhone?.trim() ||
      null;
    return primary;
  }, [contacts, activeSupplier]);

  const orderTicketPath = useMemo(() => {
    if (!supplierId || cartLines.length === 0) return APP_ROUTES.order;
    return tenantOrderTicketPath({
      ticket: encodeTenantCartTicket(cartLines),
      supplierId,
      marketplaceSupplierId: activeSupplier?.marketplaceSupplierId,
      round: roundingActive ? roundModeTicketParam(roundMode) : null,
    });
  }, [
    activeSupplier?.marketplaceSupplierId,
    cartLines,
    roundMode,
    roundingActive,
    supplierId,
  ]);

  const orderTicketUrl = () => {
    const path = orderTicketPath;
    return typeof window === "undefined"
      ? path
      : `${window.location.origin}${path}`;
  };

  const whatsappLines = useMemo(
    () =>
      cartLines.map(({ link, qty, pack, priceOverride }) => ({
        name: orderLinePackName(
          link.itemName,
          pack ? { unit: pack.unit, units: pack.size } : null,
          linkPacks(link).length > 0,
        ),
        sku: link.sku,
        barcode: link.barcode,
        qty,
        unitPrice: packUnitPrice(link, pack, priceOverride) || null,
        currency: ORDER_CURRENCY,
      })),
    [cartLines],
  );

  const applyImportedTicket = (raw: string) => {
    const lines = parseOrderTicketFromInput(raw);
    if (lines.length === 0) {
      toast.error("That doesn’t look like a shareable order link");
      return;
    }
    if (links.length === 0) {
      pendingTicketRef.current = lines;
      ticketAppliedRef.current = false;
      toast.message(
        "Pick a supplier — we’ll load the ticket onto their catalogue",
      );
      setImportOpen(false);
      setImportText("");
      return;
    }
    const result = matchOrderTicketToLinks(lines, links);
    if (result.matched === 0) {
      toast.error("No products on this supplier matched that order");
      return;
    }
    setCart(result.cart);
    setLineOrder(cartItemIds(result.cart));
    setPackByItemId(result.packs);
    setPriceByItemId(result.prices);
    setTotalOverrideByItemId({});
    setImportOpen(false);
    setImportText("");
    setMobileOrderOpen(true);
    toast.success(
      `Imported ${result.matched} line${result.matched === 1 ? "" : "s"}${
        result.missed.length ? ` · ${result.missed.length} skipped` : ""
      }`,
    );
  };

  const applySlipReview = (result: SlipApplyResult) => {
    setCart(result.cart);
    setLineOrder(result.lineOrder);
    setPackByItemId({});
    setPriceByItemId(result.prices);
    setPriceDraftByItemId({});
    setTotalDraftByItemId({});
    setTotalOverrideByItemId(result.totalOverrides);
    setRoundMode("exact");
    setSlipImportOpen(false);
    setPlacedOrder(null);
    setMobileOrderOpen(true);
    const count = result.lineOrder.length;
    toast.success(
      `Loaded ${count} line${count === 1 ? "" : "s"} from the slip · ${formatMoney(
        result.summary.appliedTotal,
        currency,
      )}`,
      {
        description: "Check the order slip, then send when ready.",
      },
    );
  };

  const savePurchaseOrder = async (opts?: {
    /** Keep it as a draft: nothing goes to the supplier yet. */
    draft?: boolean;
  }): Promise<{
    id: string;
    poNumber: string;
  } | null> => {
    if (!supplierId || !activeSupplier) {
      toast.error("Pick a supplier first");
      return null;
    }
    if (!branchId.trim()) {
      toast.error("Select a branch before ordering");
      return null;
    }
    if (cartLines.length === 0) {
      toast.error("Add products to the order");
      return null;
    }

    const linesToPost = cartLines.map((line) => {
      const qtyOrdered = stockQtyOrdered(line.qty, line.pack);
      let unitEstimatedCost = stockUnitCost(
        line.link,
        line.pack,
        line.priceOverride,
      );
      // Prefer the snapped line total when unit×qty would lose cents.
      if (
        line.totalOverride != null &&
        line.totalOverride > 0 &&
        qtyOrdered > 0
      ) {
        unitEstimatedCost =
          Math.round((line.totalOverride / qtyOrdered) * 10000) / 10000;
      }
      return {
        itemId: line.link.itemId,
        qtyOrdered,
        unitEstimatedCost,
        // Order in base units, but keep how it was bought ("2 cartons × 24").
        ...(line.pack
          ? {
              purchaseUnit: line.pack.unit,
              purchaseQty: line.qty,
              unitsPerPurchaseUnit: line.pack.size,
              packPrice:
                line.totalOverride != null &&
                line.totalOverride > 0 &&
                line.qty > 0
                  ? Math.round((line.totalOverride / line.qty) * 100) / 100
                  : packUnitPrice(line.link, line.pack, line.priceOverride),
              packOptionId: line.pack.packOptionId ?? undefined,
            }
          : {}),
      };
    });
    if (roundingActive && linesToPost.length > 0) {
      const last = linesToPost[linesToPost.length - 1];
      const diff = Math.round((effectiveTotal - cartTotal) * 100) / 100;
      last.unitEstimatedCost =
        Math.round((last.unitEstimatedCost + diff / last.qtyOrdered) * 10000) /
        10000;
    }

    const po = await postPathAPurchaseOrder({
      supplierId,
      branchId: branchId.trim(),
      notes: "Created from Order",
    });
    for (const line of linesToPost) {
      // Send the packaging too, so receiving shows "2 cartons × 24", not a bare 48.
      await postPathAPurchaseOrderLine(po.id, line);
    }

    // Editing a draft: the new order now holds every line, so retire the old draft
    // before sending (a failed send then leaves one draft, not two). Only cancel it if
    // it is the same supplier's and still a draft — it may have been sent or received since.
    const replaced = editingDraft;
    if (replaced && replaced.poId !== po.id) {
      setEditingDraft(null);
      if (replaced.supplierId !== supplierId) {
        toast.message(
          `${replaced.poNumber} was for another supplier, so it was kept. Cancel it under Purchase orders if you no longer need it.`,
        );
      } else {
        try {
          const current = await fetchPathAPurchaseOrder(replaced.poId);
          if (current.status === "draft") {
            await postPathAPurchaseOrderCancel(replaced.poId);
          } else {
            toast.message(
              `${replaced.poNumber} was already sent, so it was not changed. Check Purchase orders for a duplicate.`,
            );
          }
        } catch {
          toast.message(
            `The earlier draft ${replaced.poNumber} could not be cancelled. Cancel it under Purchase orders.`,
          );
        }
      }
    }
    if (!opts?.draft) {
      try {
        if (activeSupplier?.marketplaceSupplierId?.trim()) {
          await postPathAPurchaseOrderSendToSupplier(po.id, { toast: false });
        } else {
          await postPathAPurchaseOrderSend(po.id);
        }
      } catch (error) {
        // Do not fall back to plain /send when the supplier is portal-linked —
        // that would hide the PO from their inbox (no sentToSupplierAt).
        // The order itself is saved as a draft; say so instead of implying nothing happened.
        clearCart();
        const reason =
          error instanceof Error ? error.message : "the supplier could not be reached";
        throw new Error(
          `${po.poNumber} was saved as a draft but not sent (${reason}). Open it under Purchase orders to send it.`,
        );
      }
    }

    clearCart();
    return { id: po.id, poNumber: po.poNumber };
  };

  const openWhatsAppOrder = async (opts?: {
    savedPoNumber?: string | null;
  }) => {
    if (whatsappLines.length === 0) {
      toast.error("Add products to the order");
      return false;
    }
    const filename = `order-${(activeSupplier?.name || "supplier")
      .replace(/\s+/g, "-")
      .toLowerCase()
      .slice(0, 40)}.pdf`;
    const ticketUrl = orderTicketUrl();
    const shortOrderUrl =
      typeof window === "undefined"
        ? APP_ROUTES.order
        : `${window.location.origin}${APP_ROUTES.order}${
            supplierId ? `?sid=${encodeURIComponent(supplierId)}` : ""
          }`;
    const wa = buildWhatsAppOrderUrl({
      phone: supplierPhone,
      supplierName: activeSupplier?.name || "Supplier",
      lines: whatsappLines,
      filename,
      catalogueUrl: shortOrderUrl,
      totalOverride: roundingActive ? effectiveTotal : undefined,
    });
    if (wa) {
      window.open(wa, "_blank", "noopener,noreferrer");
      toast.success(
        opts?.savedPoNumber
          ? `Order ${opts.savedPoNumber} saved — WhatsApp opened`
          : "WhatsApp opened with your order ticket",
      );
      return true;
    }

    // No supplier phone — share the ticket text so the receiver can open /order.
    const text = buildMarketplaceOrderText(whatsappLines, {
      supplierName: activeSupplier?.name || "Supplier",
      filename,
      catalogueUrl: ticketUrl,
      totalOverride: roundingActive ? effectiveTotal : undefined,
    });
    await copyText(text, "Order message");
    toast.message(
      "No supplier WhatsApp number — order message copied. Paste it to the person receiving.",
    );
    return false;
  };

  const buildOrderSlipLines = () => {
    const slipLines = cartLines.map((line) => {
      const total = lineTotal(
        line.link,
        line.qty,
        line.pack,
        line.priceOverride,
        line.totalOverride,
      );
      return {
        name: orderLinePackName(
          line.link.itemName || "Item",
          line.pack ? { unit: line.pack.unit, units: line.pack.size } : null,
          linkPacks(line.link).length > 0,
        ),
        qty: line.qty,
        unitCost: line.qty > 0 ? total / line.qty : 0,
        lineTotal: total,
      };
    });
    if (roundingActive && slipLines.length > 0) {
      const sum = slipLines.reduce((acc, line) => acc + line.lineTotal, 0);
      const diff = Math.round((effectiveTotal - sum) * 100) / 100;
      const last = slipLines[slipLines.length - 1];
      last.lineTotal = Math.round((last.lineTotal + diff) * 100) / 100;
      if (last.qty > 0) last.unitCost = last.lineTotal / last.qty;
    }
    return slipLines;
  };

  const printOrderNow = async () => {
    const printTo = printCashierIds[0]?.trim() || "";
    if (!printTo) {
      toast.error("Pick one cashier to print to");
      return;
    }
    const slipLines = buildOrderSlipLines();
    if (slipLines.length === 0) {
      toast.error("Add products to the order");
      return;
    }
    setPrintingOrder(true);
    try {
      const branchName =
        branches.find((branch) => branch.id === branchId)?.name ?? "";
      const sent = await dispatchTillPrint({
        kind: "order",
        branchId,
        targetUserIds: [printTo],
        slip: {
          reference: `DRAFT-${Date.now().toString().slice(-6)}`,
          supplierName: activeSupplier?.name || "Supplier",
          businessName: business?.name || "",
          branchName,
          placedByName: me?.name || "",
          currency: ORDER_CURRENCY,
          lines: slipLines,
        },
      });
      toast.success(describeTillSend("order", sent.tills ?? []));
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not send order to till",
      );
    } finally {
      setPrintingOrder(false);
    }
  };

  /**
   * Optional WhatsApp/SMS copy of the saved order to the admin and/or supplier.
   * Runs after the order is saved and never blocks or fails the save.
   */
  const sendOrderNotifications = async (
    purchaseOrderId: string,
    poNumber: string,
    supplierAlreadyWhatsApped: boolean,
  ) => {
    const toAdmin = notifyPrefs.admin && adminReady !== false;
    const toSupplier =
      notifyPrefs.supplier &&
      Boolean(supplierPhone) &&
      !supplierAlreadyWhatsApped;
    if (!toAdmin && !toSupplier) return;
    const supplierLabel = activeSupplier?.name || "Supplier";
    const toastId = toast.loading(`Sending ${poNumber}…`);
    try {
      const { deliveries } = await postPathAPurchaseOrderNotify(
        purchaseOrderId,
        {
          notifyAdmin: toAdmin,
          adminChannel: notifyPrefs.adminChannel,
          notifySupplier: toSupplier,
          supplierChannel: notifyPrefs.supplierChannel,
        },
        { toast: false },
      );
      const description = deliveries
        .map(
          (d) =>
            `${d.recipient === "admin" ? "Admin" : supplierLabel}: ${d.detail}`,
        )
        .join(" · ");
      if (deliveries.length > 0 && deliveries.every((d) => d.outcome === "sent")) {
        toast.success(`${poNumber} sent`, { id: toastId, description });
      } else {
        toast.warning(`${poNumber} saved — not every message went out`, {
          id: toastId,
          description,
        });
      }
    } catch {
      toast.warning(`${poNumber} was saved, but the messages could not be sent.`, {
        id: toastId,
      });
    }
  };

  const placeOrder = async (
    alsoWhatsApp = false,
    mode: "send" | "draft" = "send",
  ) => {
    const asDraft = mode === "draft";
    setPlacing(true);
    if (alsoWhatsApp) setWhatsapping(true);
    const printTo = printCashierIds[0]?.trim() || "";
    const slipLines = buildOrderSlipLines();
    try {
      const placedTotal = effectiveTotal;
      const placedSupplierId = supplierId;
      const placedSupplierName = activeSupplier?.name || "the supplier";
      const saved = await savePurchaseOrder({ draft: asDraft });
      if (!saved) return;
      const poNumber = saved.poNumber;
      if (printTo && slipLines.length > 0) {
        const branchName =
          branches.find((branch) => branch.id === branchId)?.name ?? "";
        try {
          const sent = await dispatchTillPrint({
            kind: "order",
            branchId,
            targetUserIds: [printTo],
            slip: {
              reference: poNumber,
              supplierName: activeSupplier?.name || "Supplier",
              businessName: business?.name || "",
              branchName,
              placedByName: me?.name || "",
              currency: ORDER_CURRENCY,
              lines: slipLines,
            },
          });
          toast.message(describeTillSend("order", sent.tills ?? []));
        } catch {
          toast.message(
            `${poNumber} was saved. The selected till did not get the print.`,
          );
        }
      }
      if (asDraft) {
        toast.success(
          `Draft ${poNumber} saved. Nothing was sent to ${placedSupplierName}.`,
        );
      } else if (alsoWhatsApp) {
        await openWhatsAppOrder({ savedPoNumber: poNumber });
      } else if (activeSupplier?.marketplaceSupplierId?.trim()) {
        toast.success(
          `Order ${poNumber} sent to ${activeSupplier.name}. They’ll see it in their portal.`,
        );
      } else {
        toast.success(`Order ${poNumber} sent to ${placedSupplierName}.`);
      }
      if (!asDraft) void sendOrderNotifications(saved.id, poNumber, alsoWhatsApp);
      setSlipMoreOpen(false);
      if (placedSupplierId) {
        setPlacedOrder({
          poId: saved.id,
          poNumber,
          supplierId: placedSupplierId,
          supplierName: placedSupplierName,
          total: placedTotal,
          draft: asDraft,
        });
      } else {
        setMobileOrderOpen(false);
      }
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not place order",
      );
    } finally {
      setPlacing(false);
      setWhatsapping(false);
    }
  };

  const whatsappOnly = async () => {
    setWhatsapping(true);
    try {
      await openWhatsAppOrder();
    } finally {
      setWhatsapping(false);
    }
  };

  const copyOrderTicket = async () => {
    if (cartLines.length === 0) {
      toast.error("Add products to the order");
      return;
    }
    await copyText(orderTicketUrl(), "Order ticket link");
  };

  const setQty = (itemId: string, qty: number) => {
    if (qty > 0) {
      const shop = shopHits.find((link) => link.itemId === itemId);
      if (shop && !links.some((link) => link.itemId === itemId)) {
        setKeptShopLinks((prev) =>
          prev.some((link) => link.itemId === itemId) ? prev : [...prev, shop],
        );
      }
    }
    setCart((prev) => {
      const next = { ...prev };
      if (qty <= 0) delete next[itemId];
      else next[itemId] = qty;
      return next;
    });
    // Qty change invalidates a snapped total — recompute from unit × qty.
    setTotalOverrideByItemId((prev) => {
      if (prev[itemId] == null) return prev;
      const next = { ...prev };
      delete next[itemId];
      return next;
    });
    if (qty <= 0) {
      setLineOrder((prev) => prev.filter((id) => id !== itemId));
      setFlashItemId((id) => (id === itemId ? null : id));
      setPackByItemId((prev) => {
        if (!prev[itemId]) return prev;
        const next = { ...prev };
        delete next[itemId];
        return next;
      });
      setPriceByItemId((prev) => {
        if (prev[itemId] == null) return prev;
        const next = { ...prev };
        delete next[itemId];
        return next;
      });
      setPriceDraftByItemId((prev) => {
        if (prev[itemId] == null) return prev;
        const next = { ...prev };
        delete next[itemId];
        return next;
      });
      setTotalDraftByItemId((prev) => {
        if (prev[itemId] == null) return prev;
        const next = { ...prev };
        delete next[itemId];
        return next;
      });
      return;
    }
    // Keep existing slip rows anchored so adjusting a quantity never reorders
    // the list under the user; only brand-new lines are appended.
    setLineOrder((prev) => (prev.includes(itemId) ? prev : [...prev, itemId]));
    setFlashItemId(itemId);
  };

  useEffect(() => {
    if (!flashItemId) return;
    const reduce =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const roots = [desktopSlipRef.current, mobileSlipRef.current];
    for (const root of roots) {
      if (!root || root.offsetParent === null) continue;
      const el = root.querySelector(
        `[data-slip-item="${flashItemId.replace(/["\\]/g, "")}"]`,
      );
      el?.scrollIntoView({
        block: "nearest",
        behavior: reduce ? "auto" : "smooth",
      });
    }
    const t = window.setTimeout(() => {
      setFlashItemId((id) => (id === flashItemId ? null : id));
    }, 1200);
    return () => window.clearTimeout(t);
  }, [flashItemId]);

  const applyLinePrice = (
    itemId: string,
    price: number,
    /** Keep full float when deriving unit from a snapped line total. */
    precision = 4,
  ) => {
    const nextPrice = Number.isFinite(price) ? Math.max(0, price) : 0;
    const factor = 10 ** Math.max(0, Math.min(10, precision));
    const stored =
      nextPrice <= 0 ? 0 : Math.round(nextPrice * factor) / factor;
    setPriceByItemId((prev) => {
      if (stored <= 0) {
        if (prev[itemId] == null) return prev;
        const next = { ...prev };
        delete next[itemId];
        return next;
      }
      return { ...prev, [itemId]: stored };
    });
    setPackByItemId((prev) => {
      const pack = prev[itemId];
      if (!pack || pack.size <= 1) return prev;
      return {
        ...prev,
        [itemId]: {
          ...pack,
          price: stored > 0 ? stored : null,
        },
      };
    });
  };

  const clearTotalOverride = (itemId: string) => {
    setTotalOverrideByItemId((prev) => {
      if (prev[itemId] == null) return prev;
      const next = { ...prev };
      delete next[itemId];
      return next;
    });
  };

  const setLinePrice = (itemId: string, price: number) => {
    applyLinePrice(itemId, price);
    clearTotalOverride(itemId);
    setTotalDraftByItemId((prev) => {
      if (prev[itemId] == null) return prev;
      const next = { ...prev };
      delete next[itemId];
      return next;
    });
  };

  const setLineTotal = (itemId: string, total: number, qty: number) => {
    if (!(qty > 0)) return;
    const snapped = Math.max(0, total);
    // Exact division — do not 4dp-round or 15 × 3.3333 quietly undoes a 50 snap.
    const unit = snapped / qty;
    applyLinePrice(itemId, unit, 8);
    setTotalOverrideByItemId((prev) => ({ ...prev, [itemId]: snapped }));
    setPriceDraftByItemId((prev) => {
      if (prev[itemId] == null) return prev;
      const next = { ...prev };
      delete next[itemId];
      return next;
    });
    setTotalDraftByItemId((prev) => {
      if (prev[itemId] == null) return prev;
      const next = { ...prev };
      delete next[itemId];
      return next;
    });
    setFlashItemId(itemId);
  };

  const snapLinesToMode = (mode: Exclude<OrderRoundMode, "exact">) => {
    let changed = 0;
    for (const { link, qty, pack, priceOverride, totalOverride } of cartLines) {
      const amount = lineTotal(
        link,
        qty,
        pack,
        priceOverride,
        totalOverride,
      );
      const snapped = snapAmount(amount, mode);
      if (snapped == null || amountsMatch(snapped, amount)) continue;
      setLineTotal(link.itemId, snapped, qty);
      changed += 1;
    }
    if (changed === 0) {
      toast.message("Every line is already on that snap");
      return;
    }
    toast.success(
      `Snapped ${changed} line${changed === 1 ? "" : "s"} to ${
        mode === "2dp" ? ".00" : mode === "1dp" ? ".0" : "whole"
      }`,
    );
  };

  const selectPack = useCallback(
    (itemId: string, packOptionId: string | null) => {
      setTotalOverrideByItemId((prev) => {
        if (prev[itemId] == null) return prev;
        const next = { ...prev };
        delete next[itemId];
        return next;
      });
      setPackByItemId((prev) => {
        const link = links.find((l) => l.itemId === itemId);
        if (!link || isMultiUnitPackSku(link)) return prev;
        if (packOptionId == null) {
          const next = { ...prev };
          delete next[itemId];
          return next;
        }
        const option = linkPacks(link).find((p) => p.id === packOptionId);
        if (!option) return prev;
        return {
          ...prev,
          [itemId]: {
            packOptionId: option.id,
            size: option.unitsPerPack,
            unit: option.packUnit || "pack",
            price: savedPackPrice(link, option),
          },
        };
      });
      if (packOptionId == null) {
        setPriceByItemId((prev) => {
          if (prev[itemId] == null) return prev;
          const next = { ...prev };
          delete next[itemId];
          return next;
        });
        return;
      }
      const link = links.find((l) => l.itemId === itemId);
      const option = link
        ? linkPacks(link).find((p) => p.id === packOptionId)
        : null;
      const seeded = link && option ? savedPackPrice(link, option) : null;
      if (seeded != null && seeded > 0) {
        setPriceByItemId((prev) => ({ ...prev, [itemId]: seeded }));
      }
    },
    [links],
  );

  const familyChips = parentOptions.filter((o) => o.id !== "all");
  const showFamilies = familyChips.length >= 2;
  const showShelfChips = showFamilies || inOrderOnly || cartLines.length > 0;

  const cartLinesPanel = (
    <>
      {cartLines.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
          <p
            className="text-[1.9rem] font-normal leading-[1.05] tracking-[-0.02em] text-[var(--op-ink)]"
            style={{
              fontFamily:
                'var(--font-cormorant), Georgia, "Times New Roman", serif',
            }}
          >
            Nothing on the slip.
          </p>
          <p className="max-w-[20rem] text-[12.5px] leading-[1.7] text-[var(--op-muted)]">
            Tap a product on the shelf to start this order. Each line says
            whether you are buying a pack or a single item.
          </p>
        </div>
      ) : (
        cartLines.map(({ link, qty, pack, priceOverride, totalOverride }) => {
          const packed = pack != null && pack.size > 1;
          const price = packUnitPrice(link, pack, priceOverride);
          const amount = lineTotal(
            link,
            qty,
            pack,
            priceOverride,
            totalOverride,
          );
          const packSkuHint = packSkuContentsLabel(link);
          const packs = packSkuHint ? [] : linkPacks(link);
          const lineSnapModes: {
            mode: Exclude<OrderRoundMode, "exact">;
            snapped: number;
            onSnap: boolean;
          }[] = [];
          const seenSnap = new Set<string>();
          for (const mode of ["2dp", "1dp", "whole"] as const) {
            const snapped = snapAmount(amount, mode);
            if (snapped == null) continue;
            const key = snapped.toFixed(4);
            if (seenSnap.has(key)) continue;
            seenSnap.add(key);
            lineSnapModes.push({
              mode,
              snapped,
              onSnap: amountsMatch(snapped, amount),
            });
          }
          const showLineSnaps =
            lineSnapModes.some((m) => !m.onSnap) || totalOverride != null;
          const thumb = posTileThumbUrl(link.itemName, link.thumbnailUrl);
          return (
            <div
              key={link.itemId}
              data-slip-item={link.itemId}
              className={cn(
                "min-w-0 space-y-1.5 overflow-x-hidden border-b border-[color-mix(in_srgb,var(--order-ink,#15231f)_8%,transparent)] px-3.5 py-3 last:border-b-0",
                flashItemId === link.itemId &&
                  "bg-white ring-1 ring-inset ring-[var(--pos-primary,#0f766e)]",
              )}
            >
              <div className="flex min-w-0 gap-2">
                <div className="relative size-11 shrink-0 overflow-hidden rounded-none border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white">
                  {thumb ? (
                    <span className="absolute left-1/2 top-1/2 h-3/4 w-3/4 -translate-x-1/2 -translate-y-1/2">
                      <Image
                        src={thumb}
                        alt=""
                        fill
                        sizes="44px"
                        className="object-contain"
                        unoptimized
                      />
                    </span>
                  ) : (
                    <span className="flex h-full w-full items-center justify-center">
                      <Package className="size-3.5 opacity-25" aria-hidden />
                    </span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-start gap-1.5">
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-[13px] font-medium leading-snug text-[var(--order-ink,#15231f)] max-xl:text-[15px]">
                        {link.itemName}
                      </p>
                      {packed || packs.length > 0 ? (
                        <p className="mt-0.5 text-[12px] font-medium leading-snug text-[var(--order-ink,#15231f)]">
                          {packed
                            ? packagingLabel(pack.unit, pack.size)
                            : INDIVIDUAL_ITEM_LABEL}
                        </p>
                      ) : packSkuHint ? (
                        <p className="mt-0.5 text-[12px] font-medium leading-snug text-[var(--order-ink,#15231f)]">
                          {packSkuHint}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex max-w-[52%] shrink-0 flex-wrap items-start justify-end gap-1">
                      {showLineSnaps && lineSnapModes.length > 0 ? (
                        <div
                          className="inline-flex max-w-full items-stretch overflow-hidden rounded-none border border-[var(--pos-primary,#0f766e)]"
                          role="group"
                          aria-label={`Round ${link.itemName} line total`}
                        >
                          {lineSnapModes.map(({ mode, snapped, onSnap }) => {
                            const label = formatSnapTarget(snapped, mode);
                            return (
                              <button
                                key={mode}
                                type="button"
                                disabled={onSnap}
                                onClick={() =>
                                  setLineTotal(link.itemId, snapped, qty)
                                }
                                className={cn(
                                  "inline-flex h-7 min-w-0 max-w-[4.25rem] flex-col max-xl:h-9 items-center justify-center px-1.5 leading-none transition-colors",
                                  lineSnapModes.length > 1 &&
                                    "border-r border-[var(--pos-primary,#0f766e)] last:border-r-0",
                                  onSnap
                                    ? "cursor-default bg-[var(--pos-primary,#0f766e)] text-white"
                                    : "bg-white text-[var(--pos-primary,#0f766e)] hover:bg-[color-mix(in_srgb,var(--pos-primary,#0f766e)_10%,transparent)] active:scale-[0.97]",
                                )}
                                aria-label={
                                  onSnap
                                    ? `${link.itemName} line total is ${label}`
                                    : `Round ${link.itemName} line total to ${label}`
                                }
                                aria-pressed={onSnap}
                                title={
                                  onSnap
                                    ? `Line total is ${label}`
                                    : `Round line total to ${label}`
                                }
                              >
                                <span className="truncate font-mono text-[10px] font-bold tabular-nums">
                                  {label}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => setQty(link.itemId, 0)}
                        className="flex size-7 shrink-0 items-center justify-center rounded-none border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white text-[color-mix(in_srgb,var(--order-ink,#15231f)_45%,transparent)] transition-colors hover:border-destructive/40 hover:bg-[color-mix(in_srgb,var(--destructive)_8%,transparent)] hover:text-destructive active:scale-[0.97] max-sm:size-9"
                        aria-label={`Remove ${link.itemName}`}
                        title="Remove from order"
                      >
                        <X className="size-3.5 max-sm:size-4" strokeWidth={2.25} aria-hidden />
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {packs.length > 0 ? (
                <div className="flex flex-wrap items-center gap-1">
                  <PackChoiceChip
                    active={!packed}
                    onClick={() => selectPack(link.itemId, null)}
                    title={INDIVIDUAL_ITEM_LABEL}
                  >
                    {INDIVIDUAL_ITEM_LABEL}
                  </PackChoiceChip>
                  {packs.map((option) => (
                    <PackChoiceChip
                      key={option.id}
                      active={packed && pack?.packOptionId === option.id}
                      onClick={() => selectPack(link.itemId, option.id)}
                      title={packagingLabel(option.packUnit, option.unitsPerPack)}
                    >
                      {packagingLabel(option.packUnit, option.unitsPerPack)}
                    </PackChoiceChip>
                  ))}
                  <PackChoiceChip
                    active={packed && !pack?.packOptionId}
                    onClick={() => setPackSheetItemId(link.itemId)}
                    title={
                      packed && !pack?.packOptionId
                        ? `Edit ${packagingLabel(pack.unit, pack.size)}`
                        : "Other size"
                    }
                  >
                    {packed && !pack?.packOptionId
                      ? packagingLabel(pack.unit, pack.size)
                      : "Other size"}
                  </PackChoiceChip>
                </div>
              ) : null}

              <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                <div
                  className={cn(
                    "inline-flex max-w-full items-center border",
                    packed
                      ? "border-[color-mix(in_srgb,var(--pos-primary,#0f766e)_35%,transparent)] bg-[color-mix(in_srgb,var(--pos-primary,#0f766e)_8%,transparent)]"
                      : "border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-[var(--order-shelf,#ffffff)]",
                  )}
                >
                  <button
                    type="button"
                    className="flex size-8 items-center justify-center text-[15px] text-[var(--order-ink,#15231f)]/70 max-xl:size-11 max-xl:text-[18px] transition-colors hover:bg-white hover:text-[var(--order-ink,#15231f)]"
                    onClick={() => setQty(link.itemId, qty - 1)}
                    aria-label="Decrease"
                  >
                    −
                  </button>
                  <OrderQtyField
                    qty={qty}
                    onSetQty={(next) => setQty(link.itemId, next)}
                    ariaLabel={`Quantity for ${link.itemName}`}
                    className="h-8 min-w-[3.5rem] w-[3.5rem] text-[13px] max-xl:h-11 max-xl:text-base"
                  />
                  <button
                    type="button"
                    className="flex size-8 items-center justify-center text-[15px] text-[var(--order-ink,#15231f)]/70 max-xl:size-11 max-xl:text-[18px] transition-colors hover:bg-white hover:text-[var(--order-ink,#15231f)]"
                    onClick={() => setQty(link.itemId, qty + 1)}
                    aria-label="Increase"
                  >
                    +
                  </button>
                  {packSkuHint ? null : (
                  <button
                    type="button"
                    className={cn(
                      "inline-flex size-8 shrink-0 items-center justify-center max-xl:size-11",
                      packed && !pack?.packOptionId
                        ? "bg-[var(--pos-primary,#0f766e)] text-white"
                        : "text-[color-mix(in_srgb,var(--order-ink,#15231f)_45%,transparent)] hover:bg-white hover:text-[var(--order-ink,#15231f)]",
                    )}
                    title={packed ? "Edit this pack" : "Set a pack"}
                    aria-pressed={packed}
                    onClick={() => setPackSheetItemId(link.itemId)}
                  >
                    <Package className="size-3.5" aria-hidden />
                  </button>
                  )}
                </div>
                <div className="flex min-w-0 flex-wrap items-center justify-end gap-1.5">
                  <label className="inline-flex min-w-0 flex-col items-end gap-0.5">
                    <span className="text-[10px] font-medium text-[color-mix(in_srgb,var(--order-ink,#15231f)_48%,transparent)]">
                      {packed ? "Pack price" : "Price per item"}
                    </span>
                    <input
                      className="h-8 w-[4.75rem] max-w-full rounded-none border max-xl:h-11 max-xl:w-[6rem] max-xl:rounded-lg max-xl:text-base border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white px-1.5 text-right font-mono text-[12px] font-semibold tabular-nums text-[var(--order-ink,#15231f)] outline-none focus:border-[var(--pos-primary,#0f766e)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--pos-primary,#0f766e)_18%,transparent)]"
                      inputMode="decimal"
                      aria-label={packed ? "Pack price" : "Price per item"}
                      value={
                        priceDraftByItemId[link.itemId] ??
                        formatUnitPriceDisplay(price)
                      }
                      placeholder="0"
                      onFocus={() => {
                        setPriceDraftByItemId((prev) => ({
                          ...prev,
                          [link.itemId]:
                            prev[link.itemId] ?? formatUnitPriceDisplay(price),
                        }));
                        setTotalDraftByItemId((prev) => {
                          if (prev[link.itemId] == null) return prev;
                          const next = { ...prev };
                          delete next[link.itemId];
                          return next;
                        });
                      }}
                      onChange={(e) => {
                        const raw = e.target.value.replace(",", ".");
                        if (raw !== "" && !/^\d*\.?\d{0,4}$/.test(raw)) {
                          return;
                        }
                        setPriceDraftByItemId((prev) => ({
                          ...prev,
                          [link.itemId]: raw,
                        }));
                        if (raw === "" || raw === "." || raw.endsWith(".")) {
                          return;
                        }
                        const n = Number.parseFloat(raw);
                        if (Number.isFinite(n)) {
                          setLinePrice(link.itemId, n);
                        }
                      }}
                      onBlur={(e) => {
                        const raw = e.target.value.replace(",", ".");
                        const n = Number.parseFloat(raw);
                        setPriceDraftByItemId((prev) => {
                          const next = { ...prev };
                          delete next[link.itemId];
                          return next;
                        });
                        if (Number.isFinite(n) && n > 0) {
                          setLinePrice(link.itemId, n);
                          return;
                        }
                        const fallback = unitCost(link);
                        if (fallback > 0) setLinePrice(link.itemId, fallback);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          (e.target as HTMLInputElement).blur();
                        }
                      }}
                    />
                  </label>
                  {packed ? (
                    <PackEachField
                      packPrice={price}
                      units={pack.size}
                      onPackPrice={(next) => setLinePrice(link.itemId, next)}
                    />
                  ) : null}
                  <label className="inline-flex min-w-0 flex-col items-end gap-0.5">
                    <span className="text-[10px] font-medium text-[color-mix(in_srgb,var(--order-ink,#15231f)_48%,transparent)]">
                      Line total
                    </span>
                    <input
                      className={cn(
                        "h-8 w-[4.75rem] max-w-full rounded-none border max-xl:h-11 max-xl:w-[6rem] max-xl:rounded-lg max-xl:text-base bg-white px-1.5 text-right font-mono text-[12px] font-semibold tabular-nums text-[var(--order-ink,#15231f)] outline-none focus:border-[var(--pos-primary,#0f766e)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--pos-primary,#0f766e)_18%,transparent)]",
                        totalOverride != null
                          ? "border-[var(--pos-primary,#0f766e)] bg-[color-mix(in_srgb,var(--pos-primary,#0f766e)_6%,white)]"
                          : "border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)]",
                      )}
                      inputMode="decimal"
                      aria-label="Line total"
                      value={
                        totalDraftByItemId[link.itemId] ??
                        formatLineTotalDisplay(amount)
                      }
                      placeholder="0"
                      onFocus={() => {
                        setTotalDraftByItemId((prev) => ({
                          ...prev,
                          [link.itemId]:
                            prev[link.itemId] ??
                            formatLineTotalDisplay(amount),
                        }));
                        setPriceDraftByItemId((prev) => {
                          if (prev[link.itemId] == null) return prev;
                          const next = { ...prev };
                          delete next[link.itemId];
                          return next;
                        });
                      }}
                      onChange={(e) => {
                        const raw = e.target.value.replace(",", ".");
                        if (raw !== "" && !/^\d*\.?\d{0,4}$/.test(raw)) {
                          return;
                        }
                        setTotalDraftByItemId((prev) => ({
                          ...prev,
                          [link.itemId]: raw,
                        }));
                        if (raw === "" || raw === "." || raw.endsWith(".")) {
                          return;
                        }
                        const n = Number.parseFloat(raw);
                        if (Number.isFinite(n) && qty > 0) {
                          setLineTotal(link.itemId, n, qty);
                        }
                      }}
                      onBlur={(e) => {
                        const raw = e.target.value.replace(",", ".");
                        const n = Number.parseFloat(raw);
                        setTotalDraftByItemId((prev) => {
                          const next = { ...prev };
                          delete next[link.itemId];
                          return next;
                        });
                        if (Number.isFinite(n) && n >= 0 && qty > 0) {
                          setLineTotal(link.itemId, n, qty);
                          return;
                        }
                        const fallback = unitCost(link);
                        if (fallback > 0) setLinePrice(link.itemId, fallback);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          (e.target as HTMLInputElement).blur();
                        }
                      }}
                    />
                  </label>
                </div>
              </div>
            </div>
          );
        })
      )}
    </>
  );

  const placeFooter = (
    <div className="max-h-[calc(100%-19rem)] min-w-0 shrink-0 overflow-x-hidden overflow-y-auto overscroll-contain border-t border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white px-3 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] [scrollbar-width:thin] sm:px-4 sm:py-4">
      {placedOrder ? (
        <div
          role="status"
          className="rounded-none border border-[var(--pos-primary,#0f766e)] bg-[color-mix(in_srgb,var(--pos-primary,#0f766e)_6%,white)] p-3.5"
        >
          <p className="flex items-center gap-2 font-heading text-[18px] font-semibold tracking-[-0.03em] text-[var(--order-ink,#15231f)] xl:text-[14px] xl:tracking-[-0.02em]">
            <span className="order-phone-pop flex size-7 shrink-0 items-center justify-center rounded-full bg-[var(--pos-primary,#0f766e)] text-white xl:hidden">
              <Check className="size-4" strokeWidth={2.5} aria-hidden />
            </span>
            {placedOrder.draft
              ? `Draft ${placedOrder.poNumber} saved · ${formatMoney(placedOrder.total, currency)}`
              : `Order ${placedOrder.poNumber} sent · ${formatMoney(placedOrder.total, currency)}`}
          </p>
          <p className="mt-1 text-[12px] leading-relaxed text-[color-mix(in_srgb,var(--order-ink,#15231f)_62%,transparent)]">
            {placedOrder.draft
              ? `Nothing has gone to ${placedOrder.supplierName} yet. Open it under Purchase orders when you are ready to send it.`
              : `Your stock has not changed yet. When ${placedOrder.supplierName} delivers, open Receive delivery and count what arrived. Stock goes up then.`}
          </p>
          {!embedded ? (
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Link
                href={`${APP_ROUTES.order}?po=${encodeURIComponent(placedOrder.poId)}`}
                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-none border border-[var(--pos-primary,#0f766e)] bg-white px-2 text-[13px] font-semibold text-[var(--pos-primary,#0f766e)]"
              >
                <ClipboardList className="size-4" aria-hidden />
                View order
              </Link>
              <button
                type="button"
                onClick={() => {
                  setPlacedOrder(null);
                  setMobileOrderOpen(false);
                }}
                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-none bg-[var(--pos-primary,#0f766e)] px-2 text-[13px] font-semibold text-white"
              >
                <Plus className="size-4" aria-hidden />
                New order
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setPlacedOrder(null);
                setMobileOrderOpen(false);
              }}
              className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-none bg-[var(--pos-primary,#0f766e)] text-[13px] font-semibold text-white"
            >
              Done
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              void copyText(
                `${placedOrder.draft ? "Draft" : "Order"} ${placedOrder.poNumber} · ${placedOrder.supplierName} · ${formatMoney(placedOrder.total, currency)}`,
                "Order summary",
              )
            }
            className="mt-2 inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-none border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white px-2 text-[12px] font-semibold text-[color-mix(in_srgb,var(--order-ink,#15231f)_72%,transparent)]"
          >
            <Copy className="size-3.5" aria-hidden />
            Copy summary
          </button>
          {canDeposit && !placedOrder.draft ? (
            <div className="mt-3 border-t border-[color-mix(in_srgb,var(--order-ink,#15231f)_10%,transparent)] pt-2.5">
              <p className="text-[11px] leading-relaxed text-[color-mix(in_srgb,var(--order-ink,#15231f)_58%,transparent)]">
                Already paid {placedOrder.supplierName} something up front?
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px]">
                <button
                  type="button"
                  onClick={() =>
                    openDeposit({
                      amount: placedOrder.total,
                      poNumber: placedOrder.poNumber,
                      afterPlace: true,
                    })
                  }
                  className="inline-flex min-h-9 items-center gap-1.5 font-semibold text-[var(--pos-primary,#0f766e)]"
                >
                  <Wallet className="size-4" aria-hidden />
                  Record a deposit
                </button>
                <button
                  type="button"
                  onClick={() =>
                    openDeposit({
                      amount: Math.round(placedOrder.total * 0.5 * 100) / 100,
                      poNumber: placedOrder.poNumber,
                      afterPlace: true,
                    })
                  }
                  className="inline-flex min-h-9 items-center font-semibold text-[color-mix(in_srgb,var(--order-ink,#15231f)_58%,transparent)] hover:text-[var(--order-ink,#15231f)]"
                >
                  Half · {formatMoney(placedOrder.total * 0.5, currency)}
                </button>
              </div>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="rounded-none border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white p-3.5">
          <div className="space-y-3">
            {cartLines.length > 0 ? (
            <div className="sticky top-0 z-[1] -mx-3.5 -mt-3.5 flex min-w-0 items-end justify-between gap-2 bg-white px-3.5 pb-2 pt-3.5">
              <p className="min-w-0 text-[11px] font-medium text-[color-mix(in_srgb,var(--order-ink,#15231f)_52%,transparent)]">
                {cartUnits} line{cartUnits === 1 ? "" : "s"}
              </p>
              <div className="min-w-0 max-w-[60%] text-right">
                <p className="truncate font-heading text-[20px] font-semibold leading-none tabular-nums tracking-[-0.03em] text-[var(--order-ink,#15231f)] sm:text-[22px]">
                  {formatMoney(effectiveTotal, currency)}
                </p>
                {roundingActive ? (
                  <p className="mt-1 truncate text-[10px] text-[color-mix(in_srgb,var(--order-ink,#15231f)_48%,transparent)]">
                    {effectiveTotal > cartTotal ? "up" : "down"} from{" "}
                    {formatMoney(cartTotal, currency)}
                  </p>
                ) : roundMode !== "exact" ? (
                  <p className="mt-1 truncate text-[10px] text-[color-mix(in_srgb,var(--order-ink,#15231f)_48%,transparent)]">
                    already on{" "}
                    {
                      ORDER_ROUND_MODES.find((m) => m.id === roundMode)
                        ?.label
                    }
                  </p>
                ) : null}
              </div>
            </div>
            ) : null}

            <div
              className={cn(
                "min-w-0 space-y-1.5",
                cartLines.length === 0 && "hidden",
                !slipMoreOpen && "hidden",
              )}
            >
              <div className="flex min-w-0 items-center justify-between gap-2">
                <p className="text-[11px] font-semibold tracking-[-0.02em] text-[color-mix(in_srgb,var(--order-ink,#121A16)_55%,transparent)]">
                  Cash snap
                </p>
                {snapMode ? (
                  <button
                    type="button"
                    onClick={() => snapLinesToMode(snapMode)}
                    className="shrink-0 text-[10px] font-semibold text-[var(--pos-primary,#0f766e)] transition-colors hover:text-[#0d6b63]"
                    title="Rewrite every line total to this precision"
                  >
                    Snap lines
                  </button>
                ) : null}
              </div>
              <div
                className="grid w-full min-w-0 grid-cols-4 overflow-hidden rounded-none border border-[color-mix(in_srgb,var(--order-ink,#15231f)_14%,transparent)] bg-[color-mix(in_srgb,var(--order-ink,#15231f)_3%,white)]"
                role="radiogroup"
                aria-label="Round order total"
              >
                {ORDER_ROUND_MODES.map((opt, index) => {
                  const active = roundMode === opt.id;
                  const preview =
                    opt.id === "exact"
                      ? cartTotal
                      : roundToMode(cartTotal, opt.id);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      title={`${opt.hint} → ${formatMoney(preview, currency)}`}
                      onClick={() => setRoundMode(opt.id)}
                      className={cn(
                        "min-w-0 px-1 py-1.5 text-center transition-colors",
                        index > 0 &&
                          "border-l border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)]",
                        active
                          ? "bg-[var(--pos-primary,#0f766e)] text-white"
                          : "text-[color-mix(in_srgb,var(--order-ink,#15231f)_62%,transparent)] hover:bg-white hover:text-[var(--order-ink,#15231f)]",
                      )}
                    >
                      <span className="block truncate font-mono text-[11px] font-bold tabular-nums leading-none">
                        {opt.label}
                      </span>
                      {active && roundingActive ? (
                        <span className="mt-0.5 block truncate text-[8px] font-semibold uppercase tracking-[0.08em] opacity-80">
                          {effectiveTotal > cartTotal ? "up" : "down"}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div
            className={cn(
              cartLines.length === 0 && "hidden",
              !slipMoreOpen && "hidden",
            )}
          >
          {canDeposit && activeSupplier ? (
            <div className="mt-3 flex items-center justify-between gap-2 border border-[color-mix(in_srgb,var(--order-ink,#15231f)_10%,transparent)] bg-[color-mix(in_srgb,var(--order-ink,#15231f)_3%,white)] px-2.5 py-2">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold tracking-[-0.02em] text-[color-mix(in_srgb,var(--order-ink,#121A16)_55%,transparent)]">
                  Supplier wallet
                </p>
                <p className="truncate text-[12px] font-semibold tabular-nums text-[var(--order-ink,#15231f)]">
                  {supplierWalletCredit > 0.009
                    ? formatSupplyMoney(supplierWalletCredit, currency)
                    : "No advance credit yet"}
                </p>
              </div>
              <button
                type="button"
                disabled={placing}
                onClick={() => openDeposit({ amount: effectiveTotal })}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-none border border-[var(--pos-primary,#0f766e)] px-2.5 text-[11px] font-semibold text-[var(--pos-primary,#0f766e)] transition hover:bg-[color-mix(in_srgb,var(--pos-primary,#0f766e)_8%,transparent)] disabled:opacity-40"
              >
                <Wallet className="size-3.5" aria-hidden />
                Deposit
              </button>
            </div>
          ) : null}

          <OrderNotifyOptions
            prefs={notifyPrefs}
            onChange={setNotifyPrefs}
            supplierName={activeSupplierLabel || "Supplier"}
            supplierPhone={supplierPhone}
            supplierPortalLinked={Boolean(
              activeSupplier?.marketplaceSupplierId?.trim(),
            )}
            adminReady={adminReady}
            disabled={placing}
          />

          <CashierPrintPicker
            mode="single"
            branchId={branchId}
            storageKey={`palmart:order-print-cashier:${branchId || "none"}`}
            onChange={setPrintCashierIds}
          />

          <button
            type="button"
            disabled={
              printingOrder ||
              placing ||
              cartLines.length === 0 ||
              printCashierIds.length === 0
            }
            onClick={() => void printOrderNow()}
            className="mt-2 inline-flex h-10 w-full items-center justify-center gap-2 rounded-none border border-[var(--pos-primary,#0f766e)] bg-white text-[13px] font-semibold text-[var(--pos-primary,#0f766e)] transition hover:bg-[color-mix(in_srgb,var(--pos-primary,#0f766e)_8%,transparent)] disabled:opacity-40"
          >
            {printingOrder ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden />
                Sending to till…
              </>
            ) : (
              <>
                <Printer className="size-4" aria-hidden />
                Print order now
              </>
            )}
          </button>
          </div>

          <div className="sticky bottom-0 z-[1] -mx-3.5 -mb-3.5 mt-3 bg-white px-3.5 pb-3.5 pt-2 xl:mt-4">
          <div className="grid grid-cols-2 gap-2 xl:block">
          <button
            type="button"
            disabled={placing || whatsapping || cartLines.length === 0}
            onClick={() => void placeOrder(true)}
            className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-[var(--pos-primary,#0f766e)] bg-white text-[14px] font-semibold text-[var(--pos-primary,#0f766e)] transition-transform active:scale-[0.98] disabled:opacity-40 xl:hidden"
          >
            {whatsapping ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : (
              <MessageCircle className="size-4" aria-hidden />
            )}
            Send + WhatsApp
          </button>
          <button
            type="button"
            disabled={placing || cartLines.length === 0}
            onClick={() => void placeOrder(false)}
            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--pos-primary,#1D4B3B)] text-[14px] font-semibold text-white transition hover:bg-[color-mix(in_srgb,var(--pos-primary,#1D4B3B)_88%,black)] active:scale-[0.98] disabled:opacity-40 xl:h-11 xl:rounded-none xl:text-[13px]"
          >
            {placing ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden />
                Saving…
              </>
            ) : (
              <>
                <Check className="size-4" aria-hidden />
                Send order
              </>
            )}
          </button>
          </div>
          <button
            type="button"
            disabled={placing || whatsapping || cartLines.length === 0}
            onClick={() => void placeOrder(false, "draft")}
            className="mt-2 flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-[color-mix(in_srgb,var(--order-ink,#15231f)_14%,transparent)] bg-white text-[13px] font-semibold text-[color-mix(in_srgb,var(--order-ink,#15231f)_78%,transparent)] transition-colors hover:text-[var(--order-ink,#15231f)] disabled:opacity-40 xl:min-h-9 xl:rounded-none xl:text-[12px]"
          >
            {editingDraft ? "Save changes as draft" : "Save as draft"}
          </button>
          <p className="mt-2 text-center text-[11px] leading-snug text-[color-mix(in_srgb,var(--order-ink,#15231f)_55%,transparent)]">
            Sending creates a purchase order. Stock goes up only when you
            receive the delivery.
          </p>
          <button
            type="button"
            aria-expanded={slipMoreOpen}
            onClick={() => setSlipMoreOpen((open) => !open)}
            className="mt-2 flex min-h-9 w-full items-center justify-center gap-1.5 text-[12px] font-semibold text-[color-mix(in_srgb,var(--order-ink,#15231f)_62%,transparent)] transition-colors hover:text-[var(--order-ink,#15231f)] xl:min-h-8"
          >
            {slipMoreOpen ? "Fewer options" : "Print, snap, deposit & more"}
            <ChevronDown
              className={cn(
                "size-4 transition-transform duration-200",
                slipMoreOpen && "rotate-180",
              )}
              aria-hidden
            />
          </button>
          </div>
        </div>
      )}

      {!placedOrder ? (
        <div className={cn(!slipMoreOpen && "hidden")}>
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-[11px] lg:gap-x-3 lg:gap-y-1">
        <button
          type="button"
          disabled={placing || whatsapping || cartLines.length === 0}
          onClick={() => void placeOrder(true)}
          className="max-xl:hidden inline-flex h-10 items-center justify-center gap-1.5 border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white px-3 text-[12px] font-semibold text-[color-mix(in_srgb,var(--order-ink,#15231f)_70%,transparent)] transition-colors hover:text-[var(--order-ink,#15231f)] disabled:opacity-40 lg:h-auto lg:border-0 lg:bg-transparent lg:px-0 lg:text-[11px] lg:text-[color-mix(in_srgb,var(--order-ink,#15231f)_58%,transparent)]"
        >
          Send + WhatsApp
        </button>
        <span
          className="hidden text-[color-mix(in_srgb,var(--order-ink,#15231f)_18%,transparent)] xl:inline"
          aria-hidden
        >
          ·
        </span>
        <button
          type="button"
          disabled={whatsapping || cartLines.length === 0}
          onClick={() => void whatsappOnly()}
          title="Opens WhatsApp with the list. No purchase order is saved."
          className="inline-flex h-10 items-center justify-center gap-1.5 border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white px-3 text-[12px] font-semibold text-[color-mix(in_srgb,var(--order-ink,#15231f)_70%,transparent)] transition-colors hover:text-[var(--order-ink,#15231f)] disabled:opacity-40 lg:h-auto lg:border-0 lg:bg-transparent lg:px-0 lg:text-[11px] lg:text-[color-mix(in_srgb,var(--order-ink,#15231f)_58%,transparent)]"
        >
          WhatsApp only (not saved)
        </button>
        <span
          className="hidden text-[color-mix(in_srgb,var(--order-ink,#15231f)_18%,transparent)] lg:inline"
          aria-hidden
        >
          ·
        </span>
        <button
          type="button"
          disabled={cartLines.length === 0}
          onClick={() => void copyOrderTicket()}
          className="inline-flex h-10 items-center justify-center gap-1.5 border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white px-3 text-[12px] font-semibold text-[color-mix(in_srgb,var(--order-ink,#15231f)_70%,transparent)] transition-colors hover:text-[var(--order-ink,#15231f)] disabled:opacity-40 lg:h-auto lg:border-0 lg:bg-transparent lg:px-0 lg:text-[11px] lg:text-[color-mix(in_srgb,var(--order-ink,#15231f)_58%,transparent)]"
        >
          Copy order link
        </button>
      </div>

      <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-[color-mix(in_srgb,var(--order-ink,#15231f)_6%,transparent)] pt-2.5 text-[10px] text-[color-mix(in_srgb,var(--order-ink,#15231f)_48%,transparent)]">
        <button
          type="button"
          onClick={() => setImportOpen((v) => !v)}
          className="font-medium underline decoration-[color-mix(in_srgb,var(--order-ink,#15231f)_20%,transparent)] underline-offset-2 transition-colors hover:text-[var(--order-ink,#15231f)]"
        >
          {importOpen ? "Hide import" : "Paste an order link"}
        </button>
        {supplierPhone ? (
          <span className="truncate font-mono tabular-nums">
            WA {supplierPhone}
          </span>
        ) : (
          <span>No phone on file</span>
        )}
      </div>

      {importOpen ? (
        <div className="mt-2 space-y-2 rounded-none border border-dashed border-[color-mix(in_srgb,var(--order-ink,#15231f)_14%,transparent)] bg-white p-2.5">
          <p className="text-[10px] leading-relaxed text-[color-mix(in_srgb,var(--order-ink,#15231f)_55%,transparent)]">
            Paste a marketplace `?o=` URL or an `/order?ticket=` link.
          </p>
          <textarea
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            rows={2}
            placeholder="https://…?o=… or /order?ticket=…"
            className="w-full resize-none rounded-none border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white px-2.5 py-2 text-[12px] outline-none focus-visible:ring-2 focus-visible:ring-[color-mix(in_srgb,var(--pos-primary,#0f766e)_20%,transparent)]"
          />
          <button
            type="button"
            onClick={() => applyImportedTicket(importText)}
            className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-none bg-[var(--pos-primary,#0f766e)] text-[11px] font-semibold text-white"
          >
            <Copy className="size-3.5" aria-hidden />
            Load into this order
          </button>
        </div>
      ) : null}
        </div>
      ) : null}
    </div>
  );

  return (
    <div
      className={cn(
        "relative flex w-full flex-col font-sans text-[var(--order-ink,#121A16)] selection:bg-[color-mix(in_srgb,var(--pos-primary,#1D4B3B)_18%,transparent)] selection:text-[var(--order-ink,#121A16)]",
        embedded
          ? "h-full min-h-0 flex-1 overflow-hidden border-0"
          : "max-lg:bg-[var(--op-bg,#F4F1EA)] lg:min-h-0 lg:flex-1 lg:overflow-hidden",
      )}
    >
      <div className="relative z-[1] flex shrink-0 items-center gap-2 px-3 pt-2 sm:hidden">
        <button
          type="button"
          onClick={() => {
            setSupplierPickerOpen(true);
            setSupplierQuery("");
          }}
          className="flex min-h-14 min-w-0 flex-1 items-center justify-between gap-3 rounded-[2px] border border-[var(--op-rule,rgba(18,26,22,0.10))] bg-[var(--op-surface,#FCFAF5)] px-3.5 py-2 text-left active:scale-[0.99]"
        >
          <span className="min-w-0">
            <span className="block text-[12px] font-medium text-[var(--op-muted,#556159)]">
              {activeSupplierLabel ? "Ordering from" : "Supplier"}
            </span>
            <span className="block truncate text-[17px] font-semibold leading-tight tracking-[-0.02em] text-[var(--op-ink,#121A16)]">
              {activeSupplierLabel ?? "Select supplier"}
            </span>
          </span>
          <ChevronDown
            className="size-5 shrink-0 text-[var(--op-muted,#556159)]"
            aria-hidden
          />
        </button>
        <button
          type="button"
          onClick={() => setToolsOpen(true)}
          className="flex size-14 shrink-0 items-center justify-center rounded-[2px] border border-[var(--op-rule,rgba(18,26,22,0.10))] bg-[var(--op-surface,#FCFAF5)] text-[var(--op-ink,#121A16)] active:scale-[0.97]"
          aria-label="Order tools"
        >
          <Ellipsis className="size-5" aria-hidden />
        </button>
      </div>

      <div className="relative z-[1] hidden shrink-0 items-center px-1 sm:flex sm:px-2 xl:hidden">
        <button
          type="button"
          onClick={() => {
            setSupplierPickerOpen(true);
            setSupplierQuery("");
          }}
          className={cn(
            "flex min-w-0 flex-1 items-center justify-between gap-2 rounded-none px-3 py-1.5 text-left transition-colors",
            "hover:bg-[color-mix(in_srgb,var(--order-ink,#15231f)_3%,transparent)] active:bg-black/[0.03]",
            !embedded && "xl:pointer-events-none",
          )}
        >
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-[var(--op-muted,#556159)]">
              {activeSupplierLabel ? "Ordering from" : "Who are you ordering from?"}
            </p>
            <p
              className="truncate text-[1.2rem] font-normal leading-tight tracking-[-0.02em] text-[var(--op-ink)]"
              style={{
                fontFamily:
                  'var(--font-cormorant), Georgia, "Times New Roman", serif',
              }}
            >
              {activeSupplierLabel ?? "Select supplier"}
            </p>
          </div>
          <span
            className={cn(
              "inline-flex shrink-0 items-center gap-1 text-[12px] font-semibold text-[var(--pos-primary,#1D4B3B)]",
              !embedded && "xl:hidden",
            )}
          >
            {activeSupplierLabel ? "Change" : "Choose"}
            <ChevronDown className="size-4" aria-hidden />
          </span>
        </button>
      </div>

      <div
        id="order-phone-awaiting"
        className="empty:hidden px-3 pt-2 lg:hidden"
      />

      <div
        className={cn(
          "relative z-[1] flex min-w-0 flex-col",
          !embedded && cn(salesSurface, "mx-2 overflow-hidden sm:mx-3"),
          embedded
            ? "min-h-0 flex-1 overflow-hidden"
            : "lg:min-h-0 lg:flex-1 lg:overflow-hidden",
          !embedded &&
            "xl:grid xl:grid-cols-[minmax(12rem,15rem)_minmax(0,1fr)_minmax(20rem,23rem)] xl:grid-rows-[minmax(0,1fr)]",
        )}
      >
        <aside
          className={cn(
            "min-h-0 min-w-0 flex-col overflow-hidden border-r border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white",
            embedded ? "hidden" : "hidden xl:flex",
          )}
        >
          <div className="flex items-center justify-between gap-2 border-b border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] px-3 py-2.5">
            <p
              className="text-[1.25rem] font-normal tracking-[-0.02em] text-[var(--op-ink)]"
              style={{
                fontFamily:
                  'var(--font-cormorant), Georgia, "Times New Roman", serif',
              }}
            >
              Suppliers
            </p>
            {canAddSupplier ? (
              <button
                type="button"
                onClick={() => setQuickSupplierOpen(true)}
                title="Add a supplier"
                className="inline-flex h-7 shrink-0 items-center gap-1 rounded-[2px] border border-[var(--op-rule,rgba(18,26,22,0.10))] bg-[var(--op-surface,#FCFAF5)] px-2 text-[11px] font-semibold text-[var(--pos-primary,#1D4B3B)] transition-colors hover:bg-[color-mix(in_srgb,var(--pos-primary,#1D4B3B)_7%,var(--op-surface,#FCFAF5))] active:scale-[0.98]"
              >
                <Plus className="size-3.5" aria-hidden />
                Add
              </button>
            ) : null}
          </div>
          <div
            className={cn(
              "relative border-b px-2 py-2",
              salesHair,
              "bg-[color-mix(in_srgb,var(--order-ink,#15231f)_2%,#f9fbfa)]",
            )}
          >
            <Search className="pointer-events-none absolute left-4 top-1/2 size-3.5 -translate-y-1/2 text-[color-mix(in_srgb,var(--order-ink,#15231f)_40%,transparent)]" />
            <input
              className="h-9 w-full rounded-xl bg-white pl-8 pr-2 text-[13px] ring-1 ring-black/[0.05] outline-none placeholder:text-[color-mix(in_srgb,var(--order-ink,#15231f)_38%,transparent)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--pos-primary,#0f766e)_40%,transparent)]"
              placeholder="Find supplier"
              value={supplierQuery}
              onChange={(e) => setSupplierQuery(e.target.value)}
            />
          </div>
          <nav className="min-h-0 flex-1 overflow-y-auto p-2 [scrollbar-width:thin]">
            {loadingSuppliers ? (
              <p className="flex items-center justify-center gap-2 px-2 py-10 text-[12px] text-[color-mix(in_srgb,var(--order-ink,#15231f)_50%,transparent)]">
                <Loader2 className="size-4 animate-spin" />
                Loading suppliers…
              </p>
            ) : suppliers.length === 0 ? (
              <div className="px-2 py-6 text-center">
                <p className="text-[13px] font-semibold text-[var(--order-ink,#15231f)]">
                  No suppliers yet
                </p>
                <p className="mt-1 text-[12px] leading-relaxed text-[color-mix(in_srgb,var(--order-ink,#15231f)_58%,transparent)]">
                  Add who you buy from first. Then you can pick their products
                  and send them an order.
                </p>
                {canAddSupplier ? (
                  <button
                    type="button"
                    onClick={() => setQuickSupplierOpen(true)}
                    className="mt-3 inline-flex min-h-9 items-center gap-1.5 rounded-[2px] bg-[var(--pos-primary,#1D4B3B)] px-3 text-[12px] font-semibold text-white"
                  >
                    <Plus className="size-3.5" aria-hidden />
                    Add your first supplier
                  </button>
                ) : (
                  <p className="mt-2 text-[11px] text-[color-mix(in_srgb,var(--order-ink,#15231f)_50%,transparent)]">
                    Ask an admin to add suppliers.
                  </p>
                )}
              </div>
            ) : filteredSuppliers.length === 0 ? (
              <p className="px-2 py-6 text-center text-[12px] text-[color-mix(in_srgb,var(--order-ink,#15231f)_55%,transparent)]">
                No supplier matches “{supplierQuery.trim()}”.
              </p>
            ) : (
              <ul className="space-y-1">
                {filteredSuppliers.map((s) => {
                  const active = supplierId === s.id;
                  return (
                    <li key={s.id}>
                      <button
                        type="button"
                        onClick={() => selectSupplier(s.id)}
                        className={cn(
                          "flex w-full items-center rounded-none border px-3 py-2.5 text-left text-[13px] transition-[border-color,color] duration-150",
                          active
                            ? "border-[var(--pos-primary,#0f766e)] bg-white font-semibold text-[var(--pos-primary,#0f766e)]"
                            : "border-transparent bg-white font-medium text-[color-mix(in_srgb,var(--order-ink,#15231f)_58%,transparent)] hover:border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] hover:text-[var(--order-ink,#15231f)]",
                        )}
                      >
                        <span className="truncate">
                          {displaySupplierName({ name: s.name, code: s.code })}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </nav>
        </aside>

        <div
          className={cn(
            "flex min-w-0 flex-col",
            embedded
              ? "min-h-0 flex-1 overflow-hidden"
              : "lg:min-h-0 lg:flex-1 lg:overflow-hidden",
          )}
        >
          <div
            className={cn(
              "hidden shrink-0 flex-wrap items-center gap-2 border-b px-3 py-1.5 sm:flex",
              salesHair,
              "bg-[color-mix(in_srgb,var(--order-ink,#15231f)_2%,#f9fbfa)]",
            )}
          >
            <p
              className="hidden max-w-[14rem] shrink-0 truncate text-[13px] font-semibold tracking-[-0.02em] text-[var(--op-ink,#121A16)] xl:block"
              title={activeSupplierLabel ?? "Select a supplier"}
            >
              {activeSupplierLabel ?? "Select a supplier"}
            </p>
            <button
              type="button"
              disabled={!activeSupplier || links.length === 0}
              onClick={() => setSlipImportOpen(true)}
              title={
                !activeSupplier || links.length === 0
                  ? "Pick a supplier with a catalogue first"
                  : "Read a handwritten order slip into this supplier’s order"
              }
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[2px] border border-[var(--pos-primary,#1D4B3B)] bg-white px-2.5 text-[12px] font-semibold text-[var(--pos-primary,#1D4B3B)] transition hover:bg-[color-mix(in_srgb,var(--pos-primary,#1D4B3B)_7%,white)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Camera className="size-3.5" aria-hidden />
              From slip
            </button>
            <OrderTemplatePicker
              value={orderTemplate}
              onChange={setOrderTemplate}
            />
            <div className="ml-auto flex flex-wrap items-center justify-end gap-1">
              {onOpenConfirm ? (
                <button
                  type="button"
                  onClick={onOpenConfirm}
                  title="Receive goods already ordered"
                  className={cn(salesToolBtnClass(), "h-9 px-2.5")}
                >
                  <ClipboardList className="size-3.5" aria-hidden />
                  Receive
                </button>
              ) : null}
              {supplierId && canLinkProducts ? (
                <button
                  type="button"
                  onClick={() => openLinkCatalog(filter)}
                  className={cn(salesToolBtnClass(true), "h-9 gap-1 px-2.5")}
                  title="Link products from your catalog"
                >
                  <Link2 className="size-3.5" aria-hidden />
                  Add products
                </button>
              ) : null}
              {activeSupplier && canCreateProduct ? (
                <button
                  type="button"
                  onClick={() => setCreateProductOpen(true)}
                  className={cn(salesToolBtnClass(), "h-9 gap-1 px-2.5")}
                  title="Create a new catalog product and link it to this supplier"
                >
                  <PackagePlus className="size-3.5" aria-hidden />
                  New product
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => setPastOrdersOpen(true)}
                className={cn(salesToolBtnClass(), "h-9 gap-1 px-2.5")}
                title="Reorder from a previous purchase order"
              >
                <History className="size-3.5" aria-hidden />
                Past orders
              </button>
              {!embedded ? (
                <SupplierGuideDrawer
                  trigger={
                    <button
                      type="button"
                      className={cn(salesToolBtnClass(), "h-9 gap-1 px-2.5")}
                      title="How buying works, step by step"
                    >
                      <BookOpen className="size-3.5" aria-hidden />
                      Guide
                    </button>
                  }
                />
              ) : null}
            </div>
          </div>
          <div
            className={cn(
              "shrink-0 border-b px-3 py-1.5",
              salesHair,
              "bg-[color-mix(in_srgb,var(--order-ink,#15231f)_2%,#f9fbfa)]",
            )}
          >
            <div className="relative min-w-0">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[var(--op-muted,#556159)]" />
              <input
                className="h-11 w-full rounded-[2px] border border-[color-mix(in_srgb,var(--order-ink,#121A16)_12%,transparent)] bg-[var(--op-surface,#FCFAF5)] pl-10 pr-12 text-base caret-[var(--pos-primary,#1D4B3B)] outline-none placeholder:text-[var(--op-muted,#556159)] focus:border-[var(--pos-primary,#1D4B3B)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--pos-primary,#1D4B3B)_22%,transparent)] sm:h-9 sm:pr-3 sm:text-[14px]"
                placeholder="Search the catalogue"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                enterKeyHint="search"
              />
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="absolute right-1 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center text-[var(--pos-primary,#1D4B3B)] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--pos-primary,#1D4B3B)] sm:hidden"
                aria-label="Scan a barcode"
              >
                <Camera className="size-5" aria-hidden />
              </button>
            </div>
          </div>

          {showShelfChips ? (
            <div className="shrink-0 px-3 pb-0.5 pt-0 sm:py-1">
              <div className="flex gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                <button
                  type="button"
                  onClick={() => {
                    setParentFilterId(null);
                    setInOrderOnly(false);
                  }}
                  className={cn(
                    "inline-flex min-h-11 shrink-0 items-center rounded-[2px] border px-3 py-2 text-[13px] font-semibold tracking-[-0.02em] transition-transform duration-150 active:scale-[0.98] sm:min-h-0 sm:px-2.5 sm:py-1 sm:text-[12px]",
                    !parentFilterId && !inOrderOnly
                      ? "border-[var(--pos-primary,#1D4B3B)] bg-[var(--pos-primary,#1D4B3B)] text-[var(--op-surface,#FCFAF5)]"
                      : "border-[color-mix(in_srgb,var(--order-ink,#121A16)_12%,transparent)] bg-[var(--op-surface,#FCFAF5)] text-[var(--op-muted,#556159)] hover:text-[var(--op-ink,#121A16)]",
                  )}
                >
                  All
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setInOrderOnly(true);
                    setParentFilterId(null);
                  }}
                  className={cn(
                    "inline-flex min-h-11 shrink-0 items-center rounded-[2px] border px-3 py-2 text-[13px] font-semibold tabular-nums tracking-[-0.02em] transition-transform duration-150 active:scale-[0.98] sm:min-h-0 sm:py-1.5 sm:text-[12px]",
                    inOrderOnly
                      ? "border-[var(--pos-primary,#1D4B3B)] bg-[var(--pos-primary,#1D4B3B)] text-[var(--op-surface,#FCFAF5)]"
                      : "border-[color-mix(in_srgb,var(--order-ink,#121A16)_12%,transparent)] bg-[var(--op-surface,#FCFAF5)] text-[var(--op-muted,#556159)] hover:text-[var(--op-ink,#121A16)]",
                  )}
                >
                  In order · {cartLines.length}
                </button>
                {familyChips.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setInOrderOnly(false);
                      setParentFilterId(
                        parentFilterId === opt.id ? null : opt.id,
                      );
                    }}
                    className={cn(
                      "inline-flex min-h-11 max-w-[11rem] shrink-0 items-center truncate rounded-[2px] border px-3 py-2 text-[13px] font-semibold tracking-[-0.02em] transition-transform duration-150 active:scale-[0.98] sm:min-h-0 sm:py-1.5 sm:text-[12px]",
                      parentFilterId === opt.id
                        ? "border-[var(--pos-primary,#1D4B3B)] bg-[var(--pos-primary,#1D4B3B)] text-[var(--op-surface,#FCFAF5)]"
                        : "border-[color-mix(in_srgb,var(--order-ink,#121A16)_12%,transparent)] bg-[var(--op-surface,#FCFAF5)] text-[var(--op-muted,#556159)] hover:text-[var(--op-ink,#121A16)]",
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <div
            className={cn(
              "min-h-0 flex-1 overscroll-contain px-3 pt-3 sm:px-4 sm:pt-4 [scrollbar-width:thin]",
              orderTemplate === "ledger"
                ? "flex flex-col overflow-hidden pb-28 xl:pb-4"
                : cn(
                    "pb-28 xl:pb-4",
                    embedded ? "overflow-y-auto" : "lg:overflow-y-auto",
                  ),
            )}
          >
            {!supplierId ? (
              <div className="flex h-full min-h-[14rem] flex-col items-center justify-center gap-3 border border-[color-mix(in_srgb,var(--order-ink,#121A16)_12%,transparent)] bg-[var(--op-surface,#FCFAF5)] px-6 text-center">
                <Package
                  className="size-8 text-[color-mix(in_srgb,var(--order-ink,#121A16)_28%,transparent)]"
                  strokeWidth={1.25}
                  aria-hidden
                />
                <div>
                  <p
                    className="text-[1.45rem] font-normal tracking-[-0.02em] text-[var(--op-ink,#121A16)]"
                    style={{
                      fontFamily:
                        'var(--font-cormorant), Georgia, "Times New Roman", serif',
                    }}
                  >
                    Choose a supplier
                  </p>
                  <p className="mt-1 text-[12px] text-[color-mix(in_srgb,var(--order-ink,#15231f)_55%,transparent)]">
                    {embedded
                      ? "Tap the supplier name above to open their shelf."
                      : "Pick who you order from to open their product shelf."}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSupplierPickerOpen(true);
                    setSupplierQuery("");
                  }}
                  className={cn(
                    "mt-1 inline-flex h-11 items-center gap-1.5 rounded-full bg-[#0f766e] px-4 text-[13px] font-semibold text-white transition-transform duration-150 active:scale-[0.98]",
                    !embedded && "xl:hidden",
                  )}
                >
                  Pick supplier
                  <ChevronDown className="size-3.5" aria-hidden />
                </button>
              </div>
            ) : loadingLinks ? (
              <p className="flex items-center justify-center gap-2 py-20 text-[13px] text-[color-mix(in_srgb,var(--order-ink,#15231f)_50%,transparent)]">
                <Loader2 className="size-4 animate-spin" />
                Loading shelf…
              </p>
            ) : visibleLinks.length === 0 ? (
              shopSearchBusy ? (
                <p className="flex items-center justify-center gap-2 py-20 text-[13px] text-[color-mix(in_srgb,var(--order-ink,#15231f)_50%,transparent)]">
                  <Loader2 className="size-4 animate-spin" />
                  Searching the catalogue…
                </p>
              ) : inOrderOnly ? (
                <p className="py-16 text-center text-[14px] text-[var(--op-muted,#556159)]">
                  Nothing in this order yet. Type a quantity on a product.
                </p>
              ) : parentFilterId && links.length > 0 ? (
                <p className="py-20 text-center text-[13px] text-[color-mix(in_srgb,var(--order-ink,#15231f)_50%,transparent)]">
                  Nothing in this family.
                </p>
              ) : (
                <OrderCatalogSetupPanel
                  supplierName={activeSupplierLabel ?? "this supplier"}
                  filterQuery={filter}
                  hasLinks={links.length > 0}
                  canLink={canLinkProducts}
                  canCreate={canCreateProduct}
                  onLink={openLinkCatalog}
                  onCreate={() => setCreateProductOpen(true)}
                />
              )
            ) : orderTemplate === "ledger" ? (
              <OrderProductLedger
                links={visibleLinks}
                cart={cart}
                packByItemId={packByItemId}
                priceByItemId={priceByItemId}
                totalByItemId={totalOverrideByItemId}
                onSetQty={setQty}
                onSetPrice={setLinePrice}
                onSetTotal={setLineTotal}
                currency={currency}
              />
            ) : (
              <OrderProductShelf
                links={visibleLinks}
                cart={cart}
                packByItemId={packByItemId}
                priceByItemId={priceByItemId}
                totalByItemId={totalOverrideByItemId}
                onSetQty={setQty}
                onSetPrice={setLinePrice}
                onSetTotal={setLineTotal}
                currency={currency}
              />
            )}
          </div>
        </div>

        <aside
          className={cn(
            "h-full min-h-0 min-w-0 flex-col overflow-hidden border-l border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white",
            embedded ? "hidden" : "hidden xl:flex",
          )}
        >
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white px-3 py-2">
            <div className="min-w-0">
              <p
                className="truncate text-[1.15rem] font-normal leading-none tracking-[-0.02em] text-[var(--op-ink)]"
                style={{
                  fontFamily:
                    'var(--font-cormorant), Georgia, "Times New Roman", serif',
                }}
              >
                Order slip
              </p>
              <p className="mt-1 truncate font-mono text-[13px] font-semibold tabular-nums text-[var(--pos-primary,#1D4B3B)]">
                {formatMoney(effectiveTotal, currency)}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {cartLines.length > 0 ? (
                <button
                  type="button"
                  onClick={clearCart}
                  className="shrink-0 px-1.5 py-1 text-[11px] font-semibold text-[color-mix(in_srgb,var(--order-ink,#15231f)_58%,transparent)] transition-colors hover:text-destructive"
                  aria-label="Clear order"
                >
                  Clear
                </button>
              ) : null}
              <span className="inline-flex h-7 min-w-7 items-center justify-center rounded-none border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white px-2 font-mono text-[11px] font-bold tabular-nums text-[var(--order-ink,#15231f)]">
                {cartUnits}
              </span>
            </div>
          </div>
          <div
            ref={desktopSlipRef}
            className={cn(
              SLIP_LINE_FLOOR,
              "min-w-0 overflow-x-hidden overflow-y-auto [scrollbar-width:thin]",
            )}
          >
            {cartLinesPanel}
          </div>
          {placeFooter}
        </aside>
      </div>

      <div
        className={cn(
          "z-30",
          embedded ? "mx-3 mb-2 shrink-0" : "fixed inset-x-0 px-3 xl:hidden",
          !embedded &&
            (mobileOrderOpen || toolsOpen || supplierPickerOpen || scannerOpen) &&
            "pointer-events-none invisible",
        )}
        style={
          embedded
            ? undefined
            : { bottom: "calc(var(--shell-bottom-inset) + 0.85rem)" }
        }
      >
        <button
          type="button"
          onClick={() => setMobileOrderOpen(true)}
          className={cn(
            "order-phone-rise flex w-full items-center justify-between gap-3 rounded-[2px] bg-[var(--pos-primary,#1D4B3B)] px-4 py-3 text-left text-[var(--op-surface,#FCFAF5)] shadow-[0_14px_32px_-20px_color-mix(in_srgb,var(--pos-primary,#1D4B3B)_70%,transparent)] active:scale-[0.99]",
            flashItemId && "ring-2 ring-[var(--op-surface,#FCFAF5)]/80",
          )}
        >
          <span className="min-w-0">
            <span className="block text-[13px] font-medium text-[var(--op-surface,#FCFAF5)]/80">
              {cartUnits.toLocaleString()} {cartUnits === 1 ? "item" : "items"}
            </span>
            <span
              key={cartUnits}
              className={cn(
                "block truncate text-[1.25rem] font-normal leading-tight tracking-[-0.02em] tabular-nums",
                cartUnits > 0 && "order-phone-pop",
              )}
              style={{
                fontFamily:
                  'var(--font-cormorant), Georgia, "Times New Roman", serif',
              }}
            >
              {formatMoney(effectiveTotal, currency)}
            </span>
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 text-[14px] font-semibold tracking-[-0.02em]">
            Review order
            <ChevronRight className="size-4" aria-hidden />
          </span>
        </button>
      </div>

      {toolsOpen ? (
        <div
          className={cn(
            "inset-0 z-50 flex flex-col sm:hidden",
            embedded ? "absolute" : "fixed",
          )}
        >
          <button
            type="button"
            className="min-h-0 flex-1 bg-[var(--order-ink,#15231f)]/40"
            aria-label="Close tools"
            onClick={() => setToolsOpen(false)}
          />
          <div className="order-phone-sheet rounded-t-[1.25rem] bg-white px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 shadow-[0_-16px_40px_-20px_rgba(21,35,31,0.45)]">
            <div
              className="mx-auto mb-2 h-1 w-10 rounded-full bg-[color-mix(in_srgb,var(--order-ink,#15231f)_16%,transparent)]"
              aria-hidden
            />
            <p className="px-1 pb-2 font-heading text-[18px] font-semibold tracking-[-0.03em]">
              Order tools
            </p>
            <div className="mb-2 grid grid-cols-2 gap-1.5">
              <button
                type="button"
                aria-pressed={orderTemplate === "shelf"}
                onClick={() => {
                  setOrderTemplate("shelf");
                  setToolsOpen(false);
                }}
                className={cn(
                  "flex min-h-12 items-center justify-center rounded-2xl px-3 text-[15px] font-semibold active:scale-[0.99]",
                  orderTemplate === "shelf"
                    ? "bg-[#0f766e] text-white"
                    : "bg-[#f4f7f6] text-[#15231f]",
                )}
              >
                Shelf
              </button>
              <button
                type="button"
                aria-pressed={orderTemplate === "ledger"}
                onClick={() => {
                  setOrderTemplate("ledger");
                  setToolsOpen(false);
                }}
                className={cn(
                  "flex min-h-12 items-center justify-center rounded-2xl px-3 text-[15px] font-semibold active:scale-[0.99]",
                  orderTemplate === "ledger"
                    ? "bg-[#0f766e] text-white"
                    : "bg-[#f4f7f6] text-[#15231f]",
                )}
              >
                Ledger
              </button>
            </div>
            <div className="grid gap-1.5">
              <button
                type="button"
                disabled={!activeSupplier || links.length === 0}
                onClick={() => {
                  setToolsOpen(false);
                  setSlipImportOpen(true);
                }}
                className="flex min-h-12 items-center gap-3 rounded-2xl bg-[var(--pos-primary,#1D4B3B)] px-3.5 text-left text-[15px] font-semibold text-white active:scale-[0.99] disabled:opacity-45"
              >
                <Camera className="size-4" aria-hidden />
                Order from a slip
              </button>
              {onOpenConfirm ? (
                <button
                  type="button"
                  onClick={() => {
                    setToolsOpen(false);
                    onOpenConfirm();
                  }}
                  className="flex min-h-12 items-center gap-3 rounded-2xl bg-[#f4f7f6] px-3.5 text-[15px] font-semibold text-[#15231f] active:scale-[0.99]"
                >
                  <ClipboardList className="size-4" aria-hidden />
                  Receive
                </button>
              ) : (
                <Link
                  href={APP_ROUTES.orderReceive}
                  onClick={() => setToolsOpen(false)}
                  className="flex min-h-12 items-center gap-3 rounded-2xl bg-[#f4f7f6] px-3.5 text-[15px] font-semibold text-[#15231f] active:scale-[0.99]"
                >
                  <ClipboardList className="size-4" aria-hidden />
                  Receive
                </Link>
              )}
              {activeSupplier && canCreateProduct ? (
                <button
                  type="button"
                  onClick={() => {
                    setToolsOpen(false);
                    setCreateProductOpen(true);
                  }}
                  className="flex min-h-12 items-center gap-3 rounded-2xl bg-[#f4f7f6] px-3.5 text-[15px] font-semibold text-[#15231f] active:scale-[0.99]"
                >
                  <PackagePlus className="size-4 text-[#0f766e]" aria-hidden />
                  Create product
                </button>
              ) : null}
              {activeSupplier && canLinkProducts ? (
                <button
                  type="button"
                  onClick={() => {
                    setToolsOpen(false);
                    openLinkCatalog(filter);
                  }}
                  className="flex min-h-12 items-center gap-3 rounded-2xl bg-[#f4f7f6] px-3.5 text-[15px] font-semibold text-[#15231f] active:scale-[0.99]"
                >
                  <Link2 className="size-4 text-[#0f766e]" aria-hidden />
                  Link products
                </button>
              ) : null}
              {canAddSupplier ? (
                <button
                  type="button"
                  onClick={() => {
                    setToolsOpen(false);
                    setQuickSupplierOpen(true);
                  }}
                  className="flex min-h-12 items-center gap-3 rounded-2xl bg-[#f4f7f6] px-3.5 text-[15px] font-semibold text-[#15231f] active:scale-[0.99]"
                >
                  <Truck className="size-4 text-[#0f766e]" aria-hidden />
                  Add supplier
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => {
                  setToolsOpen(false);
                  setPastOrdersOpen(true);
                }}
                className="flex min-h-12 items-center gap-3 rounded-2xl bg-[#f4f7f6] px-3.5 text-[15px] font-semibold text-[#15231f] active:scale-[0.99]"
              >
                <History className="size-4 text-[#0f766e]" aria-hidden />
                Past orders
              </button>
              <Link
                href={APP_ROUTES.purchasingAddSupplies}
                onClick={() => setToolsOpen(false)}
                className="flex min-h-12 items-center gap-3 rounded-2xl bg-[#f4f7f6] px-3.5 text-[15px] font-semibold text-[#15231f] active:scale-[0.99]"
              >
                <Package className="size-4 text-[#0f766e]" aria-hidden />
                Records
              </Link>
              <Link
                href={APP_ROUTES.suppliers}
                onClick={() => setToolsOpen(false)}
                className="flex min-h-12 items-center gap-3 rounded-2xl bg-[#f4f7f6] px-3.5 text-[15px] font-semibold text-[#15231f] active:scale-[0.99]"
              >
                <Truck className="size-4 text-[#0f766e]" aria-hidden />
                Suppliers
              </Link>
              {!embedded ? (
                <SupplierGuideDrawer
                  trigger={
                    <button
                      type="button"
                      onClick={() => setToolsOpen(false)}
                      className="flex min-h-12 w-full items-center gap-3 rounded-2xl bg-[#f4f7f6] px-3.5 text-[15px] font-semibold text-[#15231f] active:scale-[0.99]"
                    >
                      <BookOpen className="size-4 text-[#0f766e]" aria-hidden />
                      Guide
                    </button>
                  }
                />
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {supplierPickerOpen ? (
        <div
          className={cn(
            "inset-0 z-50 flex flex-col",
            embedded ? "absolute" : "fixed",
            !embedded && "xl:hidden",
          )}
        >
          <button
            type="button"
            className="min-h-0 flex-[0.2] bg-[var(--order-ink,#15231f)]/40"
            aria-label="Close suppliers"
            onClick={() => setSupplierPickerOpen(false)}
          />
          <div className="order-phone-sheet flex max-h-[80%] min-h-[50%] flex-col rounded-t-[1.25rem] bg-white shadow-[0_-16px_40px_-20px_rgba(21,35,31,0.45)]">
            <div
              className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-[color-mix(in_srgb,var(--order-ink,#15231f)_16%,transparent)]"
              aria-hidden
            />
            <div className="flex items-center justify-between border-b border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] px-3.5 py-3">
              <p className="font-heading text-[17px] font-semibold tracking-[-0.02em]">
                Suppliers
              </p>
              <button
                type="button"
                className="flex size-9 items-center justify-center text-[color-mix(in_srgb,var(--order-ink,#15231f)_45%,transparent)] active:scale-95"
                onClick={() => setSupplierPickerOpen(false)}
                aria-label="Close"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="relative border-b border-[color-mix(in_srgb,var(--order-ink,#15231f)_8%,transparent)]">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[color-mix(in_srgb,var(--order-ink,#15231f)_40%,transparent)]" />
              <input
                autoFocus
                className="h-12 w-full bg-transparent pl-11 pr-3 text-base caret-[#0f766e] outline-none placeholder:text-[#667085]"
                placeholder="Search suppliers"
                value={supplierQuery}
                onChange={(e) => setSupplierQuery(e.target.value)}
              />
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {filteredSuppliers.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    selectSupplier(s.id);
                    setSupplierPickerOpen(false);
                    setSupplierQuery("");
                  }}
                  className={cn(
                    "flex w-full px-3.5 py-3.5 text-left text-[14px] font-medium transition-colors active:scale-[0.99]",
                    supplierId === s.id
                      ? "bg-[color-mix(in_srgb,var(--pos-primary,#0f766e)_10%,transparent)] text-[var(--pos-primary,#0f766e)]"
                      : "hover:bg-[color-mix(in_srgb,var(--order-ink,#15231f)_3%,transparent)]",
                  )}
                >
                  {displaySupplierName({ name: s.name, code: s.code })}
                </button>
              ))}
            </div>
            {canAddSupplier ? (
              <div className="shrink-0 border-t border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] p-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
                <button
                  type="button"
                  onClick={() => {
                    setSupplierPickerOpen(false);
                    setQuickSupplierOpen(true);
                  }}
                  className="flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white px-3.5 text-[14px] font-semibold text-[#0f766e] active:scale-[0.99]"
                >
                  <Plus className="size-4" aria-hidden />
                  Add supplier
                </button>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {mobileOrderOpen ? (
        <div
          className={cn(
            "inset-0 z-50 flex flex-col",
            embedded ? "absolute" : "fixed",
            !embedded && "xl:hidden",
          )}
        >
          <button
            type="button"
            className="h-[12%] min-h-12 shrink-0 bg-[var(--order-ink,#15231f)]/40"
            aria-label="Dismiss order"
            onClick={() => setMobileOrderOpen(false)}
          />
          <div className="order-phone-sheet flex min-h-0 flex-1 flex-col overflow-hidden rounded-t-[1.25rem] bg-white shadow-[0_-16px_40px_-20px_rgba(21,35,31,0.45)]">
            <div
              className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-[color-mix(in_srgb,var(--order-ink,#15231f)_16%,transparent)]"
              aria-hidden
            />
            <div className="flex items-center justify-between gap-2 border-b border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] px-3.5 py-3">
              <p className="min-w-0 truncate font-heading text-[16px] font-semibold tracking-[-0.02em]">
                {activeSupplierLabel ?? "Supplier"}
              </p>
              <div className="flex shrink-0 items-center gap-1">
                {cartLines.length > 0 ? (
                  <button
                    type="button"
                    onClick={clearCart}
                    className="px-1.5 py-1 text-[11px] font-semibold text-[color-mix(in_srgb,var(--order-ink,#15231f)_58%,transparent)] transition-colors hover:text-destructive"
                    aria-label="Clear order"
                  >
                    Clear
                  </button>
                ) : null}
                <button
                  type="button"
                  className="flex size-9 items-center justify-center text-[color-mix(in_srgb,var(--order-ink,#15231f)_45%,transparent)] active:scale-95"
                  onClick={() => setMobileOrderOpen(false)}
                  aria-label="Close"
                >
                  <X className="size-4" />
                </button>
              </div>
            </div>
            <div
              ref={mobileSlipRef}
              className={cn(
                SLIP_LINE_FLOOR,
                "overflow-y-auto overscroll-contain",
              )}
            >
              {cartLinesPanel}
            </div>
            {placeFooter}
          </div>
        </div>
      ) : null}

      {scannerOpen ? (
        <BarcodeScanner
          onScan={(code) => {
            setScannerOpen(false);
            const trimmed = code.trim();
            if (!trimmed) return;
            const hit = links.find((link) => {
              const barcode = link.barcode?.trim();
              const sku = link.sku?.trim();
              return barcode === trimmed || sku === trimmed;
            });
            if (!hit) {
              setFilter(trimmed);
              toast.message("No exact match. Showing search results.");
              return;
            }
            setFilter("");
            setParentFilterId(null);
            setInOrderOnly(false);
            setQty(hit.itemId, (cart[hit.itemId] ?? 0) + 1);
          }}
          onClose={() => setScannerOpen(false)}
        />
      ) : null}

      <SupplyPackQtyModal
        open={packSheetLink != null}
        onOpenChange={(open) => {
          if (!open) setPackSheetItemId(null);
        }}
        defaults={
          packSheetLink
            ? {
                productLabel: packSheetLink.itemName,
                packSize:
                  packByItemId[packSheetLink.itemId]?.size ??
                  packSheetLink.packSize ??
                  null,
                packUnit:
                  packByItemId[packSheetLink.itemId]?.unit ??
                  packSheetLink.packUnit ??
                  "pack",
              }
            : null
        }
        initialUnitsPerPack={
          packSheetLink
            ? (packByItemId[packSheetLink.itemId]?.size ?? null)
            : null
        }
        initialPackPrice={
          packSheetLink
            ? (packByItemId[packSheetLink.itemId]?.price ?? null)
            : null
        }
        knownEachPrice={
          packSheetLink ? unitCost(packSheetLink) || null : null
        }
        currency={currency}
        savedOptions={packSheetLink ? linkPacks(packSheetLink) : null}
        onApply={(result) => {
          if (!packSheetLink) return;
          const itemId = packSheetLink.itemId;
          const each = unitCost(packSheetLink);
          const nextPrice =
            result.packPrice ??
            (each > 0
              ? Math.round(each * result.unitsPerPack * 100) / 100
              : null);
          setPackByItemId((prev) => ({
            ...prev,
            [itemId]: {
              packOptionId: result.packOptionId ?? null,
              size: result.unitsPerPack,
              unit: result.packUnit || "pack",
              price: nextPrice,
            },
          }));
          if (nextPrice != null && nextPrice > 0) {
            setPriceByItemId((prev) => ({ ...prev, [itemId]: nextPrice }));
          }
          if ((cart[itemId] ?? 0) <= 0) {
            setQty(itemId, result.packCount > 0 ? result.packCount : 1);
          }
          setPackSheetItemId(null);
        }}
      />

      {activeSupplier && canCreateProduct ? (
        <CashierCreateProductModal
          open={createProductOpen}
          onOpenChange={setCreateProductOpen}
          brandTheme={brandTheme}
          currency={currency}
          branchId={branchId}
          itemTypes={itemTypes}
          preferredItemTypeId={itemTypeId || null}
          purpose="receive"
          onCreated={(item) => {
            void (async () => {
              try {
                await addItemSupplierLink(item.id, {
                  supplierId: activeSupplier.id,
                  setPrimary: true,
                });
                toast.success(`Linked “${item.name}” → ${activeSupplier.name}`);
              } catch (error) {
                toast.error(
                  error instanceof Error
                    ? error.message
                    : "Product created but could not link to supplier",
                );
              }
              await reloadSupplierLinks();
              toast.message("Tap the product to add it to your order");
            })();
          }}
        />
      ) : null}

      {activeSupplier && canLinkProducts ? (
        <SupplierReceiveLinkModal
          open={linkProductsOpen}
          onOpenChange={setLinkProductsOpen}
          brandTheme={brandTheme}
          supplier={activeSupplier}
          linkedItemIds={linkedItemIds}
          initialQuery={linkCatalogQuery}
          onLinked={() => {
            void reloadSupplierLinks().then(() => {
              toast.message("Products linked — tap them to add to your order");
            });
          }}
        />
      ) : null}

      {slipImportOpen &&
      supplierId &&
      activeSupplier &&
      !loadingLinks &&
      linksSupplierId === supplierId &&
      links.length > 0 ? (
        <OrderSlipImportDialog
          businessId={businessId}
          branchId={branchId}
          supplierId={supplierId}
          supplierName={activeSupplierLabel ?? activeSupplier.name}
          links={links}
          currency={currency}
          hasExistingCart={cartLines.length > 0}
          onApply={applySlipReview}
          onClose={() => setSlipImportOpen(false)}
        />
      ) : null}

      <OrderPastOrdersDrawer
        open={pastOrdersOpen}
        onOpenChange={setPastOrdersOpen}
        supplierId={supplierId}
        supplierName={activeSupplierLabel ?? null}
        suppliers={suppliers}
        onReorder={async (poId) => reorderFromPo(poId)}
      />

      <QuickAddSupplierDialog
        open={quickSupplierOpen}
        onOpenChange={setQuickSupplierOpen}
        onCreated={(created) => {
          // Reload so the new supplier is in the list, then open their shelf.
          void refreshSuppliers().then(() => selectSupplier(created.id));
        }}
      />

      {canDeposit ? (
        <AdvanceDepositDrawer
          open={depositOpen}
          onOpenChange={(open) => {
            setDepositOpen(open);
            if (!open) setDepositSeed(null);
          }}
          onDeposited={() => {
            setPlacedOrder(null);
            void refreshSuppliers();
          }}
          currency={currency}
          initialSupplierId={depositSeed?.supplierId ?? supplierId}
          initialAmount={depositSeed?.amount ?? null}
          orderPoNumber={depositSeed?.poNumber ?? null}
          orderTotal={depositSeed?.amount ?? null}
        />
      ) : null}
    </div>
  );
}
