"use client";

import dynamic from "next/dynamic";
import { preloadWhenIdle, WhenOpened } from "@/components/when-opened";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BookUser } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";

import {
  DashboardAccessDenied,
  DASHBOARD_SECTION_SURFACE,
} from "@/components/dashboard-page-ui";
import { useDashboard } from "@/components/dashboard-provider";
import {
  CashierBottomNav,
  CashierMobileChromeProvider,
} from "@/components/cashier/cashier-app-chrome";
import { showThemedConfirmToast } from "@/components/super-admin/themed-confirm-toast";
import { CASHIER_POS_UI_COPY } from "@/lib/cashier-pos-copy";
import { canRecordTillSpoils } from "@/lib/cashier-spoils";
import { APP_ROUTES } from "@/lib/config";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { usePosDraftEvents } from "@/hooks/use-pos-draft-events";
import { usePosEvents } from "@/hooks/use-pos-events";
import { useScopeChangeGuard } from "@/hooks/use-scope-change-guard";
import { useFeatureFlag } from "@/components/providers/tenant-provider";
import {
  fetchCategoryTree,
  fetchCurrentShift,
  fetchCustomerById,
  createCustomer,
  fetchCustomers,
  fetchItems,
  fetchPosStkPushStatus,
  fetchPosTopProducts,
  fetchMarginGuardSettings,
  fetchSaleReceiptPdf,
  postVoidSale,
  refreshAccessToken,
  sendCustomerPhoneVerification,
  setPosItemWeighed,
  tryPostSaleWithRetries,
  updateBusiness,
  verifyCustomerPhoneVerification,
  type CategoryTreeNodeRecord,
  type CustomerRecord,
  type ItemSummaryRecord,
  type PostSalePayload,
  type SalePaymentMethod,
  type SaleRecord,
  type ShiftRecord,
} from "@/lib/api";
import {
  isSellBelowCost,
  normalizeMarginGuardMode,
  type MarginGuardMode,
} from "@/lib/margin-guard";
import { isPackSellSku } from "@/lib/pack-sell-sku";
import { isAuthRecoveryUserMessage } from "@/lib/problem";
import { posBrandThemeStyle } from "@/lib/brand-theme";
import {
  readCachedItemsSearch,
  writeCachedItemsSearch,
} from "@/lib/catalog-search-cache";
import { nextIdempotencyKey } from "@/lib/idempotency-key";
import {
  buildStkPhoneNumber,
  customerPhoneMatchesStk,
  isStkPhoneValid,
  parseStkPhoneParts,
  stkPhoneLookupVariants,
} from "@/lib/stk-phone";
import { mpesaCodeForPayment } from "@/lib/mpesa-transaction-code";
import { hasPermission, Permission } from "@/lib/permissions";
import {
  OPEN_POS_SHIFT_EVENT,
  notifyPosGuidance,
  notifyPosGuidanceResolved,
} from "@/lib/pos-guidance";
import {
  completeSetup,
  pauseForSetup,
  registerSetupDelegate,
  setupGapFromShiftProbe,
  type SetupRequiredDetail,
  type SetupRequirement,
} from "@/lib/setup-requirements";
import { isShiftsDisabled } from "@/lib/shift-settings";
import { useTurnOffShifts } from "@/components/setup/use-turn-off-shifts";
import {
  ensureTillRegisteredForBranch,
  FIRST_SALE_ACTIVATE_PARAM,
  isFirstSaleActivateParam,
  stripFirstSaleActivateFromUrl,
} from "@/lib/first-sale-activate";
import {
  clearStaleShiftContinued,
  isOpenShiftStatus,
  isStaleShiftContinued,
  markStaleShiftContinued,
  resolveTillOpeningPrompt,
} from "@/lib/pos-till-shift-gate";
import {
  cashierMayRecordDrawout,
  POS_CASHIER_CAPABILITY_FLAGS,
  posClearAllSalesEnabled,
  posClearSaleEnabled,
} from "@/lib/pos-cashier-capabilities";
import {
  shouldListenOnPos,
  tillListenFromFlags,
} from "@/lib/till-listen-settings";
import { useFeatureFlags } from "@/components/providers/tenant-provider";
import {
  allowNegativeStockForSales,
  canOverrideOutOfStockSale,
} from "@/lib/inventory-access";
import {
  canGenerateSupplierOrders,
  canLinkSupplierProducts,
  canWriteSuppliers,
} from "@/lib/supplier-access";
import { canCashierClearTabs, canSearchCustomersByName, phoneVerificationRequiredForNewTab } from "@/lib/credit-tabs-access";
import {
  canSeeTillRecentSales,
  captureCustomerForCashAndMpesa,
} from "@/lib/checkout-access";
import {
  countPendingSales,
  enqueuePendingSale,
  flushSaleOutbox,
  isSaleOutboxSupported,
} from "@/lib/sale-outbox";
import {
  createGroceryInvoice,
  listGroceryInvoices,
  lookupGroceryInvoiceByBarcode,
  lockGroceryInvoice,
  payGroceryInvoice,
  unlockGroceryInvoice,
  GroceryApiError,
  toastCaughtGroceryError,
} from "@/lib/grocery-api";
import { parseDepartmentInvoiceNotes } from "@/lib/department-counter";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PharmacyTillProvider, usePharmacyTillStore } from "@/components/pharmacy/pharmacy-till";
import { isClinicBusiness, isPharmacyBusiness, hasTableServiceBusiness } from "@/lib/business-store-type";
import { careThemeFor } from "@/lib/care-theme";
import { fetchGenericHits, tillBlockedReason, tillMedicineBlocked, offlineDispensingCheck } from "@/lib/pharmacy-till";
import {
  OFFLINE_DISPENSING_MESSAGE,
  cartHasCounterOnlyItem,
  refreshCounterOnlyItemIds,
} from "@/lib/pharmacy-counter-only";
import {
  dispensingIsFixableAtTill,
  saleFingerprint,
  withoutPatientDetails,
  type DispensingHint,
  type DispensingRequiredDetail,
  type SaleDispensingPayload,
} from "@/lib/pharmacy-dispensing";
import {
  getTopProducts,
  recordSaleLines,
  type TopProductRecord,
} from "@/lib/top-products";
import {
  cashierItemPrimaryLabel,
  isPosSellableSku,
  posAvailablePackages,
  posCartLineSuffix,
} from "@/lib/cashier-item-display";
import {
  buildAirtimeCartLine,
  dispatchAirtimeForSale,
  isAirtimeCartLine,
  type AirtimeCartPayload,
} from "@/lib/airtime-cart-line";
import {
  cartsAfterCompletedSale,
  createEmptyCartSession,
  pickActiveCartId,
  resetCartSessionKeepingTab,
  resolveCartTargetForAdd,
  cartSessionLabel,
  cartSessionTableNumber,
  cartWithMpesaConfirmed,
  isCartAwaitingTill,
  isTillAwaitLapsed,
  cartSessionItemCount,
  cartSessionGrandTotal,
  cartSessionTabKind,
  cartSessionAgeMs,
  clearInFlightMpesaCartFields,
  MAX_CARTS,
  type CartSession,
} from "@/lib/cart-session";
import {
  customerFindLooksLikeName,
  customerPhoneValidationMessage,
  isValidCustomerPhone,
  normalizeCustomerPhone,
} from "@/lib/customer-phone";
import { toKenyanMsisdn254 } from "@/lib/kenyan-phone";
import { receiptPrintOptions, resolveReceiptWebsite } from "@/lib/branch-receipt";
import { settleSplitTender } from "@/lib/split-tender";
import { isApiReachable } from "@/lib/browser-network";
import { TOP_SELLER_POOL } from "@/lib/full-rows";
import { disintegrateCartTab } from "@/components/cashier/cart-tab-disintegrate";
import { CashDrawerOpenWatch } from "@/components/cashier/cash-drawer-open-watch";
import { kickCashDrawer, printGroceryInvoiceReceipt, printPosReceipt } from "@/lib/desktop-print";
import { groceryInvoiceReceiptFromResponse } from "@/lib/grocery-invoice-receipt";
import { cn } from "@/lib/utils";
import {
  buildPosReceiptSnapshot,
  type PosReceiptSnapshot,
} from "@/lib/pos-receipt";
import { customerPrimaryPhone } from "@/components/credits/customer-phone-flag";
import { CashierPosLayout } from "./cashier-pos-layout";
import { CashierLedgerLayout } from "./ledger/cashier-ledger-layout";
import { useOptionalPosTillLock } from "@/components/auth/pos-till-lock";
import { useCashierTemplate } from "@/hooks/use-cashier-template";
import {
  formatCartQtyValue,
  WEIGHTED_QTY_DECIMALS,
} from "./cashier-qty-control";
import { TillPrinterStatus } from "./till-printer-status";
import { TillRecentSalesButton } from "./till-recent-sales";
import { DesktopSyncPill } from "@/components/desktop/desktop-sync-pill";
import { CashierBillsButton, CashierBillsDrawer } from "./cashier-bills-drawer";
import { PendingInvoicesPanel } from "./pending-invoices-panel";
import { PendingSalesPanel } from "./pending-sales-panel";
import { WorkTallyPill } from "@/components/work-tally";
import { recordWork, unrecordWork } from "@/lib/work-tally";
import {
  POS_DRAFT_FLAGS,
  cancelPosDraft,
  fetchPosDraft,
  listPosDrafts,
  tryCompletePosDraftWithRetries,
} from "@/lib/pos-draft-api";
import {
  applyPosDraftToCart,
  mergeHydratedCartSessions,
  replayMirroredDraftsToServer,
  syncCartSessionToServer,
  unmatchedMirroredCartIds,
} from "@/lib/pos-draft-sync";
import {
  enqueuePendingDraftComplete,
  flushPendingDraftCompleteOutbox,
  isPosDraftStoreSupported,
  loadMirroredCarts,
  removeMirroredCart,
  saveMirroredCart,
  saveMirroredCarts,
} from "@/lib/pos-draft-store";

// Shift counts and the pharmacy dispensing check: loaded when first opened, and fetched
// quietly once the till is idle, so they stay out of the first download.
const loadShiftModals = () => import("@/components/shifts/shift-action-modals");
const OpenShiftModal = dynamic(() => loadShiftModals().then((m) => m.OpenShiftModal), {
  ssr: false,
});
const CloseShiftModal = dynamic(() => loadShiftModals().then((m) => m.CloseShiftModal), {
  ssr: false,
});
const DrawoutModal = dynamic(() => loadShiftModals().then((m) => m.DrawoutModal), {
  ssr: false,
});
const loadShiftHandover = () => import("@/components/shifts/shift-handover");
const HandoverShiftModal = dynamic(() => loadShiftHandover().then((m) => m.HandoverShiftModal), {
  ssr: false,
});
const IncomingHandoverGate = dynamic(
  () => loadShiftHandover().then((m) => m.IncomingHandoverGate),
  { ssr: false },
);
const loadDispensingDialog = () =>
  import("@/components/pharmacy/dispensing-dialog").then((m) => m.DispensingDialog);
const DispensingDialog = dynamic(loadDispensingDialog, { ssr: false });
const loadPharmacyDesk = () =>
  import("@/components/pharmacy/pharmacy-desk").then((m) => m.PharmacyDesk);
const PharmacyDesk = dynamic(loadPharmacyDesk, { ssr: false });
const loadCashierSpoilsDrawer = () =>
  import("@/components/cashier/cashier-spoils-drawer").then(
    (m) => m.CashierSpoilsDrawer,
  );
const CashierSpoilsDrawer = dynamic(loadCashierSpoilsDrawer, { ssr: false });

function payMethodNeedsCustomer(
  method: SalePaymentMethod | "remote_bill" | "kiosk_pay",
): boolean {
  return (
    method === "customer_credit" ||
    method === "customer_wallet" ||
    method === "loyalty_redeem"
  );
}

function customerTabSuspended(customer: CustomerRecord | null | undefined): boolean {
  return Boolean(customer?.credit.creditSuspended);
}

function isStkTender(
  method: SalePaymentMethod | "remote_bill" | "kiosk_pay",
): boolean {
  return method === "mpesa_manual" || method === "kiosk_pay";
}

/** Attach customer whenever selected — including optional M-Pesa / cash links. */
function saleCustomerIdPatch(
  selectedCustomer: CustomerRecord | null,
): { customerId: string } | Record<string, never> {
  const id = selectedCustomer?.id?.trim();
  return id ? { customerId: id } : {};
}

function roundMoney2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** KopoKopo / Safaricom STK charges whole shillings. */
function roundKesWhole(n: number): number {
  return Math.round(n);
}

/**
 * True only while an actual STK prompt is on the customer's phone.
 * "awaiting_till" is a passive Buy Goods listener — the cart must stay
 * editable (the listener re-registers with the new total on every edit).
 */
function isMpesaPromptInFlight(status: string): boolean {
  return status === "sending" || status === "sent";
}

/** Message for a blocked cart edit, or null when editing is allowed. */
function cartEditBlockedByMpesa(status: string): string | null {
  if (isMpesaPromptInFlight(status)) {
    return "An M-Pesa prompt is on the customer's phone. Cancel it to change the cart.";
  }
  if (status === "confirmed") {
    return "M-Pesa already received — the sale is completing.";
  }
  return null;
}

function parseQty(raw: string): number | null {
  const n = Number(raw.trim());
  if (!Number.isFinite(n) || n <= 0) {
    return null;
  }
  return n;
}

function parseMoney(raw: string): number | null {
  const n = Number(raw.trim());
  if (!Number.isFinite(n) || n < 0) {
    return null;
  }
  return roundMoney2(n);
}

/** Match cart lines for quantity merge (tolerate 3.9 vs 3.90). */
function sameCartUnitPrice(a: string, b: string): boolean {
  const left = parseMoney(a);
  const right = parseMoney(b);
  if (left != null && right != null) {
    return Math.abs(left - right) < 0.001;
  }
  return a.trim() === b.trim();
}

function isSaleVoided(sale: SaleRecord): boolean {
  const v = sale.voidedAt;
  return v != null && String(v).length > 0;
}

/** Fast path for USB wedge / GTIN / GI-* scans (skip the typing debounce). */
function looksLikePosBarcodeQuery(q: string): boolean {
  const t = q.trim();
  if (t.length < 4 || /\s/.test(t)) return false;
  if (t.startsWith("GI-")) return true;
  if (/^\d{8,18}$/.test(t)) return true;
  // Common retail / internal codes: no spaces, mostly alnum
  return /^[A-Za-z0-9._\-]{6,64}$/.test(t);
}

export type QuickSaleWorkspaceVariant = "admin" | "cashier";

type QuickSaleWorkspaceProps = {
  variant?: QuickSaleWorkspaceVariant;
  /** Rendered inside the full-screen shell drawer (no shell chrome of its own). */
  inShellDrawer?: boolean;
  /** Close the shell drawer — used by the Business bottom-nav tab. */
  onRequestClose?: () => void;
};

/** Survives React Strict Mode remounts (component refs reset). */
const posDraftHydrateLocks = new Set<string>();

/** What a checkout attempt carries besides the cart itself. */
type SaleCompletionOpts = {
  skipBranchConfirm?: boolean;
  skipBelowCostConfirm?: boolean;
  /** Admin override — allow this sale to drive stock negative. */
  allowOutOfStock?: boolean;
  /** Set-up steps this sale already went through (register the till, open a shift). */
  setupTried?: SetupRequirement[];
  /** Dispensing details collected by the dispensing dialog for gated medicines. */
  dispensing?: SaleDispensingPayload;
};

/**
 * Dispensing details are kept for the cart they were typed for, so a failed charge can be
 * retried without sending the cashier back to the pharmacist. The fingerprint makes sure the
 * cart has not changed since; the approval is only reused well inside its 15-minute life.
 */
type HeldDispensing = {
  cartId: string;
  fingerprint: string;
  at: number;
  dispensing: SaleDispensingPayload;
};

const DISPENSING_HOLD_MS = 30 * 60_000;
const APPROVAL_REUSE_MS = 10 * 60_000;

export function QuickSaleWorkspace({
  variant = "admin",
  inShellDrawer = false,
  onRequestClose,
}: QuickSaleWorkspaceProps) {
  useEffect(
    () =>
      preloadWhenIdle([
        loadShiftModals,
        loadDispensingDialog,
        loadPharmacyDesk,
        loadCashierSpoilsDrawer,
      ]),
    [],
  );
  const router = useRouter();
  const {
    me,
    business,
    branches,
    branchId,
    branchesLoading,
    itemTypes,
    itemTypeId: headerItemTypeId,
    refreshSession,
    canPathBWrite,
    canViewSuppliers,
  } = useDashboard();
  const { isLedger: tillWantsLedger, effective: tillTemplate } =
    useCashierTemplate(branchId);
  const isLedger = variant === "cashier" && tillWantsLedger;
  const cashierPresentation =
    variant === "cashier" && tillTemplate === "counter"
      ? "counter"
      : variant === "cashier" && tillTemplate === "tables"
        ? "tables"
        : "shelf";
  /** Shell Sell drawer uses the same till chrome as `/cashier` (bottom nav, shifts). */
  const useTillChrome = variant === "cashier" || inShellDrawer;
  const isCashier = variant === "cashier";
  const online = useOnlineStatus();
  const posDraftsEnabled = useFeatureFlag(POS_DRAFT_FLAGS.enabled);
  const posDraftsUi = useFeatureFlag(POS_DRAFT_FLAGS.uiVisible);
  const posDraftOfflineMirror = useFeatureFlag(POS_DRAFT_FLAGS.offlineMirror);
  const posDraftPersistence = posDraftsEnabled;
  // NOTE: pos_drafts.shadow_writes is deprecated — it no longer gates draft
  // persistence.  Set pos_drafts.enabled + pos_drafts.ui_visible instead.
  // Always mirror open carts to IndexedDB when available so session expiry /
  // remount does not wipe an in-progress till (Gap N). Offline *sale queue*
  // remains gated by pos_drafts.offline_mirror.
  const cartLocalMirror = isPosDraftStoreSupported();
  const posDraftSyncEnabled =
    posDraftPersistence || posDraftOfflineMirror || cartLocalMirror;
  const posDraftSyncTimers = useRef<
    Record<string, ReturnType<typeof setTimeout>>
  >({});
  const posDraftMirrorTimer = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const posDraftHydratedRef = useRef(false);
  /** UserId carts are allowed to mirror under; null while parking after switch. */
  const mirrorUserIdRef = useRef<string | null>(null);
  const cartScopeUserIdRef = useRef<string | null>(null);
  const resumeDraftHandledRef = useRef(false);
  const invoiceParamHandledRef = useRef(false);
  const firstSaleActivateHandledRef = useRef(false);
  const wasOfflineRef = useRef(false);
  const searchParams = useSearchParams();
  // Catalog search/browse is scoped to the header department. On the cashier
  // POS the header defaults to "All departments" so clerks can sell across every
  // department without changing scope first.
  const posItemTypeId = headerItemTypeId?.trim() || null;
  const canSell = hasPermission(me?.permissions, Permission.SalesSell);
  const canBrowseCategories = hasPermission(
    me?.permissions,
    Permission.CatalogItemsRead,
  );
  const canLookupCustomers = hasPermission(
    me?.permissions,
    Permission.CreditsCustomersRead,
  );
  const canManageCustomers = hasPermission(
    me?.permissions,
    Permission.CreditsCustomersWrite,
  );
  const canCreateRemoteBill = hasPermission(
    me?.permissions,
    Permission.GroceryInvoicesCreate,
  );
  const canVoid =
    hasPermission(me?.permissions, Permission.SalesVoidAny) ||
    hasPermission(me?.permissions, Permission.SalesVoidOwn);
  const allowNegativeStock = allowNegativeStockForSales(business);
  const roleKey = me?.role?.key?.trim().toLowerCase() ?? "";
  /**
   * Owners, admins, and managers can sell one out-of-stock line from checkout.
   * Cashiers cannot.
   */
  const tillOnlyRole =
    roleKey === "cashier" ||
    roleKey === "grocery_clerk" ||
    roleKey === "butcher_cashier" ||
    roleKey === "viewer";
  const canOverrideStock =
    !tillOnlyRole &&
    (roleKey.length === 0 ||
      canOverrideOutOfStockSale(roleKey, me?.permissions, me?.role?.name));
  /**
   * Admin override: a manager can register a tab customer without the 4-digit
   * phone code when the customer can't receive it. The backend accepts an
   * unverified customer; the number stays flagged unverified for follow-up.
   */
  const canOverridePhoneVerification = hasPermission(
    me?.permissions,
    Permission.CreditsCustomersWrite,
  );
  const featureFlags = useFeatureFlags();
  const tillListenSettings = useMemo(
    () => tillListenFromFlags(featureFlags),
    [featureFlags],
  );
  const [checkoutDrawerOpen, setCheckoutDrawerOpen] = useState(false);
  const [spoilsOpen, setSpoilsOpen] = useState(false);
  const priceEditFlagEnabled =
    featureFlags[POS_CASHIER_CAPABILITY_FLAGS.priceEdit] === true;
  const createProductFlagEnabled =
    featureFlags[POS_CASHIER_CAPABILITY_FLAGS.createProduct] === true;
  const weighedToggleFlagEnabled =
    featureFlags[POS_CASHIER_CAPABILITY_FLAGS.weighedToggle] !== false;
  const addPhotoFlagEnabled =
    featureFlags[POS_CASHIER_CAPABILITY_FLAGS.addPhoto] === true;
  const allowMpesaCode =
    featureFlags[POS_CASHIER_CAPABILITY_FLAGS.mpesaCode] === true;
  const allowPriceEdit =
    hasPermission(me?.permissions, Permission.PricingSellPriceSet) ||
    priceEditFlagEnabled;
  const canPersistShelfPrice = hasPermission(
    me?.permissions,
    Permission.PricingSellPriceSet,
  );
  const canApproveBelowCost = hasPermission(
    me?.permissions,
    Permission.PricingSellPriceSet,
  );
  const allowCreateProduct =
    hasPermission(me?.permissions, Permission.CatalogItemsWrite) ||
    createProductFlagEnabled;
  const allowWeighedToggle =
    hasPermission(me?.permissions, Permission.CatalogItemsWrite) ||
    weighedToggleFlagEnabled;
  const isOwnerOrAdmin = roleKey === "owner" || roleKey === "admin";
  /** Setting on + owner/admin with catalog write — not exposed to cashiers. */
  const allowAddPhoto =
    addPhotoFlagEnabled &&
    isOwnerOrAdmin &&
    hasPermission(me?.permissions, Permission.CatalogItemsWrite);
  const allowCreateSupplier =
    variant === "cashier" && canWriteSuppliers(me, business);
  const allowLinkSupplierProducts =
    variant === "cashier" && canLinkSupplierProducts(me, business);
  const allowReceiveSupply =
    variant === "cashier" && canPathBWrite && canViewSuppliers;
  const allowCreditTabs =
    variant === "cashier" && canCashierClearTabs(me, business);
  /** Shared shopping-list pad — cashiers / stock managers have order_pad.write. */
  const allowOrderPad =
    hasPermission(me?.permissions, Permission.OrderPadWrite) ||
    hasPermission(me?.permissions, Permission.OrderPadRead);
  const canWriteOrderPad = hasPermission(
    me?.permissions,
    Permission.OrderPadWrite,
  );
  /** Path A supplier Order drawer (PO + WhatsApp) — separate from the pad. */
  const allowSupplierOrderDesk =
    hasPermission(me?.permissions, Permission.PurchasingPathAWrite) &&
    featureFlags[POS_CASHIER_CAPABILITY_FLAGS.orderPad] !== false;
  /**
   * Cashiers without Path A purchasing write get the automatic reorder flow
   * (supplier history + stock → draft) when the owner enables it. They are
   * shown the same "Order" till tool, so the entry is where staff expect it.
   */
  const allowSupplierAutoOrder =
    variant === "cashier" &&
    canGenerateSupplierOrders(me, business) &&
    !hasPermission(me?.permissions, Permission.PurchasingPathAWrite);
  const allowSupplierOrder = allowSupplierOrderDesk || allowSupplierAutoOrder;
  const allowOrderConfirm =
    hasPermission(me?.permissions, Permission.PurchasingPathAWrite) &&
    featureFlags[POS_CASHIER_CAPABILITY_FLAGS.orderConfirm] !== false;
  const allowClearSale = posClearSaleEnabled(featureFlags);
  const allowClearAllSales =
    allowClearSale && posClearAllSalesEnabled(featureFlags);
  const allowAirtime = hasPermission(me?.permissions, Permission.AirtimeSell);
  const allowRecordSpoils =
    variant === "cashier" && canRecordTillSpoils(me, business);
  const requirePhoneVerification = phoneVerificationRequiredForNewTab(business);
  const allowSearchCustomersByName = canSearchCustomersByName(business);
  const captureCustomerAtCheckout = captureCustomerForCashAndMpesa(business);
  const showTillRecentSales =
    canSell &&
    canSeeTillRecentSales(
      business,
      hasPermission(me?.permissions, Permission.SalesIntelligenceRead),
    );

  const branchLockedRole =
    me?.role?.key?.trim().toLowerCase() === "stock_manager" ||
    me?.role?.key?.trim().toLowerCase() === "cashier" ||
    me?.role?.key?.trim().toLowerCase() === "grocery_clerk";

  const [topProducts, setTopProducts] = useState<TopProductRecord[]>([]);
  const [topProductsLoading, setTopProductsLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [hits, setHits] = useState<ItemSummaryRecord[]>([]);
  const [searchBanner, setSearchBanner] = useState<string | null>(null);
  const [categoryRoots, setCategoryRoots] = useState<CategoryTreeNodeRecord[]>(
    [],
  );
  const [categoryBrowseStack, setCategoryBrowseStack] = useState<
    CategoryTreeNodeRecord[]
  >([]);
  const [categoryFilterId, setCategoryFilterId] = useState<string | null>(null);
  const [categoryFilterLabel, setCategoryFilterLabel] = useState<string | null>(
    null,
  );
  const [categoryTreeBusy, setCategoryTreeBusy] = useState(false);
  /** When false (default), aisle browse clears after a successful add-to-cart. */
  const [keepAisleFilter, setKeepAisleFilter] = useState(false);

  // ── Multi-cart state ──────────────────────────────────────────────
  const [carts, setCarts] = useState<CartSession[]>(() => [
    createEmptyCartSession(),
  ]);
  const [activeCartId, setActiveCartId] = useState<string>(carts[0].id);
  const cartsRef = useRef(carts);
  const activeCartIdRef = useRef(activeCartId);
  cartsRef.current = carts;
  activeCartIdRef.current = activeCartId;

  // ── Page-level UI state (declared early because cart/draft callbacks reference them)
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  /**
   * Admin-only nudge in checkout: the last attempt was blocked because stock is
   * short, but this user may override and sell anyway. Derived (not stored) so
   * it clears itself the moment the error stops being a stock shortage.
   */
  const stockOverrideError =
    canOverrideStock && /out of stock/i.test(error) ? error : null;
  const [loading, setLoading] = useState(false);
  const [marginGuardMode, setMarginGuardMode] =
    useState<MarginGuardMode>("warn");
  const [voidLoading, setVoidLoading] = useState(false);
  const [receiptLoading, setReceiptLoading] = useState(false);
  const [kioskPayAvailable, setKioskPayAvailable] = useState(false);
  const [kioskPayHint, setKioskPayHint] = useState<string | null>(null);
  const [stkRails, setStkRails] = useState<
    Array<{
      configId: string;
      gatewayType: string;
      label: string;
      displayName: string;
      isDefault: boolean;
    }>
  >([]);
  /** Distinguishes “shop has no lane” from “rails request failed” (was wrongly shown as Not set up). */
  const [stkRailsError, setStkRailsError] = useState<string | null>(null);
  const [stkConfigId, setStkConfigId] = useState<string | null>(null);
  const [outboxCount, setOutboxCount] = useState(0);
  const [invoiceRefreshKey, setInvoiceRefreshKey] = useState(0);
  const [billsOpen, setBillsOpen] = useState(false);
  const [pendingSalesRefreshKey, setPendingSalesRefreshKey] = useState(0);
  /** When the active cart already has lines, ask merge vs new cart for GI-* loads. */
  const [invoicePlacementChoice, setInvoicePlacementChoice] = useState<{
    barcode: string;
    barcodeCode: string;
    lineCount: number;
    grandTotal: number;
  } | null>(null);
  /** Incremented after successful auto-print so the checkout drawer closes. */
  const [checkoutCompletedKey, setCheckoutCompletedKey] = useState(0);
  const [outboxBusy, setOutboxBusy] = useState(false);
  const [lastSale, setLastSale] = useState<SaleRecord | null>(null);
  const [lastReceipt, setLastReceipt] = useState<PosReceiptSnapshot | null>(
    null,
  );
  const [lastSaleCustomerName, setLastSaleCustomerName] = useState<
    string | null
  >(null);
  const [voidNotes, setVoidNotes] = useState("");

  const activeCart = useMemo(
    () =>
      carts.find((c) => c.id === activeCartId) ??
      carts.find((c) => c.lines.length === 0) ??
      carts[0] ??
      createEmptyCartSession(),
    [carts, activeCartId],
  );

  /** Repair stale tab selection after draft hydration or cart list changes. */
  useEffect(() => {
    setActiveCartId((current) => pickActiveCartId(carts, current));
  }, [carts]);

  useEffect(() => {
    if (!online || !business?.id) {
      setKioskPayAvailable(false);
      setKioskPayHint(null);
      setStkRails([]);
      setStkRailsError(null);
      setStkConfigId(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const { fetchKioskPayPosAvailability, fetchPosStkRails } = await import(
          "@/lib/api"
        );
        const [avail, railsResult] = await Promise.all([
          fetchKioskPayPosAvailability().catch(() => null),
          fetchPosStkRails()
            .then((rails) => ({ ok: true as const, rails }))
            .catch((err: unknown) => ({
              ok: false as const,
              message:
                err instanceof Error && err.message.trim()
                  ? err.message.trim()
                  : "Could not load M-Pesa lanes.",
            })),
        ]);
        if (cancelled) return;
        setKioskPayAvailable(Boolean(avail?.available));
        setKioskPayHint(
          typeof avail?.reason === "string" && avail.reason.trim()
            ? avail.reason.trim()
            : null,
        );
        if (!railsResult.ok) {
          setStkRailsError(railsResult.message);
          // Keep any previously loaded rails so a blip does not brick M-Pesa.
          return;
        }
        setStkRailsError(null);
        setStkRails(railsResult.rails);
        setStkConfigId((prev) => {
          if (prev && railsResult.rails.some((r) => r.configId === prev)) return prev;
          return (
            railsResult.rails.find((r) => r.isDefault)?.configId ??
            railsResult.rails[0]?.configId ??
            null
          );
        });
      } catch {
        if (cancelled) return;
        // Fail closed — do not offer Kiosk Pay when availability cannot be confirmed.
        setKioskPayAvailable(false);
        setKioskPayHint(null);
        setStkRailsError("Could not load M-Pesa lanes.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [online, business?.id]);

  // Drop a stale Kiosk Pay selection if the merchant has not activated it.
  useEffect(() => {
    if (kioskPayAvailable) return;
    setCarts((prev) => {
      let changed = false;
      const next = prev.map((cart) => {
        if (cart.payMethod !== "kiosk_pay") return cart;
        changed = true;
        return { ...cart, payMethod: "cash" as const };
      });
      return changed ? next : prev;
    });
  }, [kioskPayAvailable]);

  /** Update the active cart in-place within the carts array. */
  const updateActiveCart = useCallback(
    (patch: Partial<CartSession> | ((prev: CartSession) => CartSession)) => {
      setCarts((prev) =>
        prev.map((c) => {
          if (c.id !== activeCartId) return c;
          if (typeof patch === "function") return patch(c);
          return { ...c, ...patch };
        }),
      );
    },
    [activeCartId],
  );

  const updateCartById = useCallback(
    (
      cartId: string,
      patch: Partial<CartSession> | ((prev: CartSession) => CartSession),
    ) => {
      setCarts((prev) =>
        prev.map((c) => {
          if (c.id !== cartId) return c;
          if (typeof patch === "function") return patch(c);
          return { ...c, ...patch };
        }),
      );
    },
    [],
  );

  const schedulePosDraftSync = useCallback(
    (cartId: string, debounceMs = 300) => {
      if (!posDraftSyncEnabled) return;
      const bid = branchId.trim();
      const bizId = business?.id?.trim() ?? "";
      const uid = me?.id?.trim() ?? "";
      if (!bid) return;

      const pending = posDraftSyncTimers.current[cartId];
      if (pending) clearTimeout(pending);

      posDraftSyncTimers.current[cartId] = setTimeout(() => {
        void (async () => {
          let snapshot: CartSession | undefined;
          setCarts((prev) => {
            snapshot = prev.find((c) => c.id === cartId);
            if (
              !snapshot ||
              (snapshot.lines.length === 0 &&
                (snapshot.removedServerLineIds ?? []).length === 0)
            ) {
              return prev;
            }
            return prev.map((c) =>
              c.id === cartId ? { ...c, syncStatus: "syncing" as const } : c,
            );
          });
          if (
            !snapshot ||
            (snapshot.lines.length === 0 &&
              (snapshot.removedServerLineIds ?? []).length === 0)
          ) {
            return;
          }

          if (!online) {
            if (cartLocalMirror && bizId && uid) {
              await saveMirroredCart(bizId, bid, uid, snapshot);
              updateCartById(cartId, (prev) => ({
                ...prev,
                syncStatus: "idle",
              }));
            }
            return;
          }

          if (!posDraftPersistence) {
            if (cartLocalMirror && bizId && uid) {
              await saveMirroredCart(bizId, bid, uid, snapshot);
              updateCartById(cartId, (prev) => ({
                ...prev,
                syncStatus: "idle",
              }));
            }
            return;
          }

          const synced = await syncCartSessionToServer(snapshot, bid, {
            uiVisible: posDraftsUi || posDraftsEnabled,
          });
          const merged = {
            ...synced,
            id: snapshot.id,
            label: snapshot.label,
            createdAt: snapshot.createdAt,
            groceryInvoiceId: snapshot.groceryInvoiceId,
            groceryBarcode: snapshot.groceryBarcode,
            groceryInvoiceGrandTotal: snapshot.groceryInvoiceGrandTotal,
          };
          updateCartById(cartId, () => merged);
          if (cartLocalMirror && bizId && uid) {
            await saveMirroredCart(bizId, bid, uid, merged);
          }
        })();
      }, debounceMs);
    },
    [
      posDraftSyncEnabled,
      posDraftPersistence,
      cartLocalMirror,
      online,
      branchId,
      business?.id,
      me?.id,
      updateCartById,
      posDraftsUi,
      posDraftsEnabled,
    ],
  );

  useEffect(() => {
    posDraftHydratedRef.current = false;
    mirrorUserIdRef.current = null;
    const bid = branchId.trim();
    const uid = me?.id?.trim();
    const bizId = business?.id?.trim();
    if (bizId && bid && uid) {
      posDraftHydrateLocks.delete(`${bizId}:${bid}:${uid}`);
    }
  }, [branchId, business?.id, me?.id]);

  useEffect(() => {
    const bizId = business?.id?.trim() ?? "";
    if (!bizId) {
      setMarginGuardMode("warn");
      return;
    }
    let cancelled = false;
    void fetchMarginGuardSettings({ toast: false })
      .then((s) => {
        if (!cancelled) {
          setMarginGuardMode(normalizeMarginGuardMode(s.marginGuardMode));
        }
      })
      .catch(() => {
        if (!cancelled) setMarginGuardMode("warn");
      });
    return () => {
      cancelled = true;
    };
  }, [business?.id]);

  /**
   * Phase 2 park policy: when the signed-in cashier changes (switch unlock),
   * flush mirrors under the previous userId and clear in-memory carts so the
   * new session never inherits another seller's open cart.
   */
  useEffect(() => {
    const nextUid = me?.id?.trim() ?? "";
    const prevUid = cartScopeUserIdRef.current ?? "";
    if (prevUid && nextUid && prevUid !== nextUid) {
      if (posDraftMirrorTimer.current) {
        clearTimeout(posDraftMirrorTimer.current);
        posDraftMirrorTimer.current = null;
      }
      mirrorUserIdRef.current = null;
      posDraftHydratedRef.current = false;
      const bizId = business?.id?.trim();
      const bid = branchId.trim();
      const parked = cartsRef.current;
      if (
        cartLocalMirror &&
        bizId &&
        bid &&
        parked.some(
          (c) =>
            c.lines.length > 0 ||
            Boolean(c.draftId) ||
            (c.removedServerLineIds ?? []).length > 0,
        )
      ) {
        void saveMirroredCarts(bizId, bid, prevUid, parked);
      }
      const fresh = createEmptyCartSession();
      setCarts([fresh]);
      setActiveCartId(fresh.id);
    }
    cartScopeUserIdRef.current = nextUid || null;
  }, [me?.id, business?.id, branchId, cartLocalMirror]);

  /** Hydrate mirrored + server pending drafts on POS load. */
  useEffect(() => {
    if (!posDraftSyncEnabled) return;
    const bid = branchId.trim();
    const uid = me?.id?.trim();
    const bizId = business?.id?.trim();
    if (!bid || !uid || !bizId) return;
    const hydrateKey = `${bizId}:${bid}:${uid}`;
    if (posDraftHydratedRef.current || posDraftHydrateLocks.has(hydrateKey)) {
      return;
    }

    posDraftHydratedRef.current = true;
    posDraftHydrateLocks.add(hydrateKey);
    const uiOpts = { uiVisible: posDraftsUi || posDraftsEnabled };

    void (async () => {
      let localCarts: CartSession[] = [];
      if (cartLocalMirror) {
        localCarts = await loadMirroredCarts(bizId, bid, uid);
      }

      if (!online) {
        if (localCarts.length > 0) {
          const merged = mergeHydratedCartSessions(localCarts, [], uiOpts);
          setCarts(merged);
          setActiveCartId((current) => pickActiveCartId(merged, current));
        }
        mirrorUserIdRef.current = uid;
        return;
      }

      try {
        const fullDrafts =
          posDraftPersistence
            ? await (async () => {
                const res = await listPosDrafts({
                  branchId: bid,
                  status: "pending",
                  createdBy: uid,
                });
                const summaries = res.drafts ?? [];
                return summaries.length > 0
                  ? await Promise.all(
                      summaries
                        .slice(0, MAX_CARTS)
                        .map((d) => fetchPosDraft(d.id)),
                    )
                  : [];
              })()
            : [];

        if (localCarts.length > 0 || fullDrafts.length > 0) {
          // Drop local mirrors whose drafts are no longer pending (voided/paid).
          if (cartLocalMirror && posDraftPersistence) {
            const staleIds = unmatchedMirroredCartIds(localCarts, fullDrafts);
            await Promise.all(
              staleIds.map((cartId) =>
                removeMirroredCart(bizId, bid, uid, cartId),
              ),
            );
          }
          let merged = mergeHydratedCartSessions(localCarts, fullDrafts, {
            ...uiOpts,
            dropUnmatchedDrafts: posDraftPersistence,
          });
          if (
            posDraftPersistence &&
            localCarts.some((c) => c.lines.length > 0)
          ) {
            const replay = await replayMirroredDraftsToServer(
              merged,
              bid,
              uiOpts,
            );
            merged = merged.map(
              (c) => replay.carts.find((r) => r.id === c.id) ?? c,
            );
            if (replay.hadConflict) {
              setNotice(
                "Some sales could not sync — resolve conflicts before checkout.",
              );
            }
          }
          setCarts(merged);
          setActiveCartId((current) => pickActiveCartId(merged, current));
          if (cartLocalMirror) {
            await saveMirroredCarts(bizId, bid, uid, merged);
          }
        }
        mirrorUserIdRef.current = uid;
      } catch {
        if (localCarts.length > 0) {
          const merged = mergeHydratedCartSessions(localCarts, [], uiOpts);
          setCarts(merged);
          setActiveCartId((current) => pickActiveCartId(merged, current));
        }
        mirrorUserIdRef.current = uid;
      }
    })();
  }, [
    posDraftSyncEnabled,
    cartLocalMirror,
    posDraftPersistence,
    online,
    branchId,
    me?.id,
    business?.id,
    posDraftsUi,
    posDraftsEnabled,
  ]);

  useEffect(() => {
    if (!cartLocalMirror) return;
    const bizId = business?.id?.trim();
    const bid = branchId.trim();
    const uid = me?.id?.trim();
    if (!bizId || !bid || !uid) return;
    // Block saves until park/hydrate settles so switch-cashier cannot
    // attribute the previous seller's in-memory cart to the new userId.
    if (mirrorUserIdRef.current !== uid) return;

    if (posDraftMirrorTimer.current) {
      clearTimeout(posDraftMirrorTimer.current);
    }
    posDraftMirrorTimer.current = setTimeout(() => {
      if (mirrorUserIdRef.current !== uid) return;
      void saveMirroredCarts(bizId, bid, uid, carts);
    }, 500);

    return () => {
      if (posDraftMirrorTimer.current) {
        clearTimeout(posDraftMirrorTimer.current);
      }
    };
  }, [carts, cartLocalMirror, business?.id, branchId, me?.id]);

  // Derived helpers that mirror old flat state for the rest of the code
  const lines = activeCart.lines;

  // When each basket got its first product, for "served in 0:42" once it is paid. Per cart tab, so parking one
  // basket to serve another does not mix their times.
  const basketStartedAt = useRef(new Map<string, number>());
  useEffect(() => {
    const started = basketStartedAt.current;
    if (lines.length === 0) {
      started.delete(activeCart.id);
    } else if (!started.has(activeCart.id)) {
      started.set(activeCart.id, Date.now());
    }
  }, [activeCart.id, lines.length]);
  const payMethod = activeCart.payMethod;
  const mpesaRef = activeCart.mpesaRef;
  const customerPhoneQuery = activeCart.customerPhoneQuery;
  const customerHits = activeCart.customerHits;
  const customerNoPhoneMatch = activeCart.customerNoPhoneMatch;
  const customerRegisterName = activeCart.customerRegisterName;
  const customerRegisterPhone = activeCart.customerRegisterPhone;
  const selectedCustomer = activeCart.selectedCustomer;
  const splitPay = activeCart.splitPay;
  const cashSplitStr = activeCart.cashSplitStr;
  const mpesaSplitStr = activeCart.mpesaSplitStr;
  const splitMpesaRef = activeCart.splitMpesaRef;
  const walletSplitStr = activeCart.walletSplitStr ?? "";
  const tabSplitStr = activeCart.tabSplitStr ?? "";
  const cashTenderStr = activeCart.cashTenderStr;
  const creditChangeToWallet = activeCart.creditChangeToWallet ?? false;
  const stkPushStatus = activeCart.stkPushStatus;
  const stkPushError = activeCart.stkPushError;
  const stkPushCheckoutId = activeCart.stkPushCheckoutId;
  const stkLockedAmount = activeCart.stkLockedAmount ?? null;
  const stkAreaCode = activeCart.stkAreaCode;
  const stkPhone = activeCart.stkPhone;
  const billLabel = activeCart.billLabel ?? "";
  const billPhone = activeCart.billPhone ?? "";

  const cartScopeBranchIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (lines.length === 0) {
      cartScopeBranchIdRef.current = null;
      return;
    }
    if (!cartScopeBranchIdRef.current) {
      const bid = branchId.trim();
      if (bid) cartScopeBranchIdRef.current = bid;
    }
  }, [lines.length, branchId]);

  useScopeChangeGuard(
    "cashier-cart",
    lines.length > 0,
    "This cart has items that were added for the current branch.",
  );

  const [customerSearchBusy, setCustomerSearchBusy] = useState(false);
  const [customerRegisterBusy, setCustomerRegisterBusy] = useState(false);
  const [phoneVerificationSent, setPhoneVerificationSent] = useState(false);
  const [phoneVerificationCode, setPhoneVerificationCode] = useState("");
  const [phoneVerificationChannel, setPhoneVerificationChannel] = useState("");
  const [phoneVerificationCooldownUntil, setPhoneVerificationCooldownUntil] =
    useState(0);
  /** True when a tab registration was blocked on the phone code (admin may skip). */
  const [phoneVerificationBlocked, setPhoneVerificationBlocked] = useState(false);
  /**
   * Admin-only panel in checkout: a tab registration could not clear the phone
   * code, but a manager may register the customer unverified.
   */
  const phoneVerificationOverrideError =
    canOverridePhoneVerification && phoneVerificationBlocked ? error : null;
  const stkConfirmedToastKey = useRef<string | null>(null);
  const lastStkLinkedPhoneRef = useRef<string | null>(null);
  const stkPushCheckoutIdRef = useRef(stkPushCheckoutId);
  const stkPushStatusRef = useRef(stkPushStatus);
  const autoCompleteMpesaRef = useRef<string | null>(null);
  const tillAwaitKeyRef = useRef<string | null>(null);
  const tillListenDesiredRef = useRef<{ listen: boolean; key: string }>({
    listen: false,
    key: "",
  });
  stkPushCheckoutIdRef.current = stkPushCheckoutId;
  stkPushStatusRef.current = stkPushStatus;

  const resetPhoneVerification = useCallback(() => {
    setPhoneVerificationSent(false);
    setPhoneVerificationCode("");
    setPhoneVerificationChannel("");
    setPhoneVerificationCooldownUntil(0);
    setPhoneVerificationBlocked(false);
  }, []);

  const notifyStkPaymentConfirmed = useCallback((checkoutId: string) => {
    const key = checkoutId.trim();
    if (!key || stkConfirmedToastKey.current === key) {
      return;
    }
    stkConfirmedToastKey.current = key;
    toast.success("M-Pesa payment verified", {
      description: "Completing the sale automatically…",
      duration: 8_000,
    });
  }, []);

  const applyStkConfirmed = useCallback(
    (checkoutId: string, receipt: string, verifiedAmount?: number | null) => {
      notifyStkPaymentConfirmed(checkoutId);
      // Till/STK verify wins even if Cash (or another method) was still selected —
      // switch to an STK tender so auto-complete records the sale against the receipt.
      updateActiveCart((prev) =>
        cartWithMpesaConfirmed(prev, receipt, verifiedAmount),
      );
    },
    [notifyStkPaymentConfirmed, updateActiveCart],
  );

  /**
   * A tab in the background was paid at the till ("Listen on open tabs"). Mark that tab
   * paid and tell the cashier which one; the sale completes when they open it.
   */
  const settledBackgroundAwaitsRef = useRef<Set<string>>(new Set());
  const activeCartIdLiveRef = useRef(activeCartId);
  activeCartIdLiveRef.current = activeCartId;
  const applyBackgroundTillPaid = useCallback(
    (
      cartId: string,
      checkoutId: string,
      receipt: string,
      verifiedAmount?: number | null,
    ) => {
      const cart = cartsRef.current.find((c) => c.id === cartId);
      if (
        !cart ||
        cart.stkPushCheckoutId !== checkoutId ||
        !isCartAwaitingTill(cart) ||
        settledBackgroundAwaitsRef.current.has(checkoutId)
      ) {
        return;
      }
      settledBackgroundAwaitsRef.current.add(checkoutId);
      updateCartById(cartId, (prev) =>
        prev.stkPushCheckoutId === checkoutId
          ? cartWithMpesaConfirmed(prev, receipt, verifiedAmount)
          : prev,
      );
      toast.success(`M-Pesa received on ${cartSessionLabel(cart)}`, {
        description: "Open that tab to finish the sale.",
        duration: 20_000,
        action: {
          label: "Open tab",
          onClick: () => {
            // The tab may have been sold or closed while the toast was up.
            if (cartsRef.current.some((c) => c.id === cartId)) {
              setActiveCartId(cartId);
              setError("");
              setNotice("");
            }
          },
        },
      });
    },
    [updateCartById],
  );

  usePosEvents({
    onStkPaymentSettled: (frame) => {
      const data = frame.data as {
        checkoutRequestId?: string;
        success?: boolean;
        gatewayTransactionId?: string;
        contextType?: string;
        amount?: number | string;
      };
      if (!data?.success || data.contextType !== "POS_PAYMENT") {
        return;
      }
      const checkout = (data.checkoutRequestId ?? "").trim();
      const receipt = (data.gatewayTransactionId ?? "").trim();
      if (!checkout || !receipt) {
        return;
      }
      if (stkPushCheckoutIdRef.current !== checkout) {
        const tab = cartsRef.current.find(
          (c) => c.stkPushCheckoutId === checkout,
        );
        if (tab) {
          const tabAmt =
            data.amount != null && data.amount !== ""
              ? Number(data.amount)
              : null;
          applyBackgroundTillPaid(
            tab.id,
            checkout,
            receipt,
            tabAmt != null && Number.isFinite(tabAmt) ? tabAmt : null,
          );
        }
        return;
      }
      const status = stkPushStatusRef.current;
      if (
        status !== "sent" &&
        status !== "sending" &&
        status !== "awaiting_till"
      ) {
        return;
      }
      const rawAmt = data.amount;
      const verified =
        rawAmt != null && rawAmt !== "" ? Number(rawAmt) : null;
      applyStkConfirmed(
        checkout,
        receipt,
        verified != null && Number.isFinite(verified) ? verified : null,
      );
    },
  });

  const cancelInFlightMpesa = useCallback(
    (reason = "M-Pesa cancelled") => {
      const status = stkPushStatusRef.current;
      // Confirmed means money landed — keep receipt until the sale completes.
      if (status === "confirmed") {
        return;
      }
      if (status !== "sending" && status !== "sent" && status !== "awaiting_till") {
        return;
      }
      autoCompleteMpesaRef.current = null;
      stkConfirmedToastKey.current = null;
      tillAwaitKeyRef.current = null;
      updateActiveCart(clearInFlightMpesaCartFields(reason));
    },
    [updateActiveCart],
  );

  const setPayMethod = useCallback(
    (m: SalePaymentMethod | "remote_bill" | "kiosk_pay") => {
      // Abandon a pending STK prompt when the cashier switches tender.
      const status = stkPushStatusRef.current;
      if (status === "sending" || status === "sent") {
        autoCompleteMpesaRef.current = null;
        stkConfirmedToastKey.current = null;
        tillAwaitKeyRef.current = null;
        updateActiveCart({
          payMethod: m,
          ...clearInFlightMpesaCartFields("M-Pesa cancelled — switched tender"),
        });
        return;
      }
      updateActiveCart({ payMethod: m });
    },
    [updateActiveCart],
  );
  const setMpesaRef = useCallback(
    (s: string) => updateActiveCart({ mpesaRef: s }),
    [updateActiveCart],
  );
  const setBillLabel = useCallback(
    (s: string) => updateActiveCart({ billLabel: s }),
    [updateActiveCart],
  );
  const setBillPhone = useCallback(
    (s: string) => updateActiveCart({ billPhone: s }),
    [updateActiveCart],
  );
  const setCustomerPhoneQuery = useCallback(
    (s: string) => {
      resetPhoneVerification();
      updateActiveCart({
        customerPhoneQuery: s,
        customerNoPhoneMatch: false,
        customerRegisterName: "",
        customerRegisterPhone: "",
        selectedCustomer: null,
      });
    },
    [resetPhoneVerification, updateActiveCart],
  );
  const setCustomerRegisterName = useCallback(
    (s: string) => updateActiveCart({ customerRegisterName: s }),
    [updateActiveCart],
  );
  const setCustomerRegisterPhone = useCallback(
    (s: string) => updateActiveCart({ customerRegisterPhone: s }),
    [updateActiveCart],
  );
  const setCustomerHits = useCallback(
    (h: CustomerRecord[]) => updateActiveCart({ customerHits: h }),
    [updateActiveCart],
  );
  const setSelectedCustomer = useCallback(
    (c: CustomerRecord | null) => updateActiveCart({ selectedCustomer: c }),
    [updateActiveCart],
  );
  const setSplitPay = useCallback(
    (b: boolean) => {
      const status = stkPushStatusRef.current;
      if (b && (status === "sending" || status === "sent")) {
        autoCompleteMpesaRef.current = null;
        stkConfirmedToastKey.current = null;
        tillAwaitKeyRef.current = null;
        updateActiveCart({
          splitPay: true,
          ...clearInFlightMpesaCartFields(
            "M-Pesa cancelled — switched to split",
          ),
        });
        return;
      }
      updateActiveCart({ splitPay: b });
    },
    [updateActiveCart],
  );
  const setCashSplitStr = useCallback(
    (s: string) => updateActiveCart({ cashSplitStr: s }),
    [updateActiveCart],
  );
  const setMpesaSplitStr = useCallback(
    (s: string) => updateActiveCart({ mpesaSplitStr: s }),
    [updateActiveCart],
  );
  const setSplitMpesaRef = useCallback(
    (s: string) => updateActiveCart({ splitMpesaRef: s }),
    [updateActiveCart],
  );
  const setWalletSplitStr = useCallback(
    (s: string) => updateActiveCart({ walletSplitStr: s }),
    [updateActiveCart],
  );
  const setTabSplitStr = useCallback(
    (s: string) => updateActiveCart({ tabSplitStr: s }),
    [updateActiveCart],
  );
  const setCashTenderStr = useCallback(
    (s: string) => updateActiveCart({ cashTenderStr: s }),
    [updateActiveCart],
  );
  const setCreditChangeToWallet = useCallback(
    (b: boolean) => updateActiveCart({ creditChangeToWallet: b }),
    [updateActiveCart],
  );
  const setStkAreaCode = useCallback(
    (s: string) => updateActiveCart({ stkAreaCode: s }),
    [updateActiveCart],
  );
  const setStkPhone = useCallback(
    (s: string) => updateActiveCart({ stkPhone: s }),
    [updateActiveCart],
  );

  // ── Cart management ───────────────────────────────────────────────

  const createCart = useCallback(() => {
    setCarts((prev) => {
      if (prev.length >= MAX_CARTS) return prev;
      const fresh = createEmptyCartSession();
      setActiveCartId(fresh.id);
      return [...prev, fresh];
    });
  }, []);

  const switchCart = useCallback((id: string) => {
    setActiveCartId(id);
    setError("");
    setNotice("");
  }, []);

  /**
   * Open a table's bill from the bar till. A table that already has one is just
   * switched to. Otherwise the blank sale on screen becomes that table's (so the
   * next product tap lands on it); failing that, a spare or a new one takes it.
   */
  const openTable = useCallback((table: { id: string; name: string }) => {
    const now = cartsRef.current;
    const bound = now.find((c) => c.tableId === table.id);
    if (bound) {
      setActiveCartId(bound.id);
      setError("");
      setNotice("");
      return;
    }
    const isFree = (c: CartSession) => c.lines.length === 0 && !c.tableId;
    const onScreen = now.find((c) => c.id === activeCartIdRef.current);
    const target = onScreen && isFree(onScreen) ? onScreen : now.find(isFree);
    if (target) {
      setCarts((prev) =>
        prev.map((c) =>
          c.id === target.id
            ? {
                ...c,
                tableId: table.id,
                tableName: table.name,
                label: table.name,
              }
            : c,
        ),
      );
      setActiveCartId(target.id);
      setError("");
      setNotice("");
      return;
    }
    if (now.length >= MAX_CARTS) {
      toast.error(
        `${MAX_CARTS} bills are open. Settle or clear one to open ${table.name}.`,
      );
      return;
    }
    const fresh: CartSession = {
      ...createEmptyCartSession(),
      tableId: table.id,
      tableName: table.name,
      label: table.name,
    };
    setCarts((prev) => [...prev, fresh]);
    setActiveCartId(fresh.id);
    setError("");
    setNotice("");
  }, []);

  const removeCart = useCallback(
    (id: string) => {
      const cartToRemove = carts.find((c) => c.id === id);
      if (cartToRemove?.groceryInvoiceId && online) {
        void unlockGroceryInvoice(cartToRemove.groceryInvoiceId);
      }
      setCarts((prev) => {
        if (prev.length <= 1) return prev; // never remove last
        const filtered = prev.filter((c) => c.id !== id);
        if (id === activeCartId) {
          setActiveCartId(filtered[0].id);
        }
        return filtered;
      });
    },
    [activeCartId, carts, online],
  );

  /** Remove the cart used for a completed sale and focus a blank tab. */
  const clearCartAfterSale = useCallback(
    (cartIdToClear: string) => {
      // While its tab is still on screen: the sold tab turns to dust.
      disintegrateCartTab(cartIdToClear);
      const pendingSync = posDraftSyncTimers.current[cartIdToClear];
      if (pendingSync) {
        clearTimeout(pendingSync);
        delete posDraftSyncTimers.current[cartIdToClear];
      }
      const bizId = business?.id?.trim();
      const bid = branchId.trim();
      const uid = me?.id?.trim();
      if (cartLocalMirror && bizId && bid && uid) {
        void removeMirroredCart(bizId, bid, uid, cartIdToClear);
      }
      setCarts((prev) => {
        const { carts: next, activeCartId: focusId } = cartsAfterCompletedSale(
          prev,
          cartIdToClear,
        );
        setActiveCartId(focusId);
        return next;
      });
    },
    [cartLocalMirror, business?.id, branchId, me?.id],
  );

  /**
   * Fully drop a till tab that points at a voided/paid draft — memory, IndexedDB,
   * and any grocery invoice lock. Returns true when a matching tab was open here.
   */
  const purgeCartByDraftId = useCallback(
    (draftId: string): boolean => {
      const trimmed = draftId.trim();
      if (!trimmed) return false;
      const match = cartsRef.current.find((c) => c.draftId === trimmed);
      if (!match) return false;

      if (match.groceryInvoiceId && online) {
        void unlockGroceryInvoice(match.groceryInvoiceId).catch(() => {});
      }

      const bizId = business?.id?.trim();
      const bid = branchId.trim();
      const uid = me?.id?.trim();
      if (cartLocalMirror && bizId && bid && uid) {
        void removeMirroredCart(bizId, bid, uid, match.id);
      }

      setCarts((prev) => {
        const rest = prev.filter((c) => c.draftId !== trimmed);
        const next = rest.length === 0 ? [createEmptyCartSession()] : rest;
        setActiveCartId((current) =>
          prev.some((c) => c.id === current && c.draftId === trimmed)
            ? next[0].id
            : current,
        );
        return next;
      });
      setPendingSalesRefreshKey((k) => k + 1);
      return true;
    },
    [cartLocalMirror, business?.id, branchId, me?.id, online],
  );

  /** Drafts voided from this till's Pending panel — suppress duplicate realtime toasts. */
  const locallyVoidedDraftIdsRef = useRef(new Set<string>());

  const handleLocalDraftVoided = useCallback(
    (draftId: string) => {
      const trimmed = draftId.trim();
      if (!trimmed) return;
      locallyVoidedDraftIdsRef.current.add(trimmed);
      purgeCartByDraftId(trimmed);
      window.setTimeout(() => {
        locallyVoidedDraftIdsRef.current.delete(trimmed);
      }, 8_000);
    },
    [purgeCartByDraftId],
  );

  // Live void/pay from any till: wipe matching cashier tabs so cancelled sales vanish.
  usePosDraftEvents({
    onCancelled: (frame) => {
      if (frame.delivery === "poll") return;
      const eventBranch = String(frame.data?.branchId ?? "");
      const bid = branchId.trim();
      if (eventBranch && bid && eventBranch !== bid) return;

      const draftId = String(frame.data?.draftId ?? "");
      const ticket = frame.data?.ticketNumber;
      const local = locallyVoidedDraftIdsRef.current.has(draftId);
      const purged = purgeCartByDraftId(draftId);
      if (!purged) {
        setPendingSalesRefreshKey((k) => k + 1);
      }
      if (purged && !local) {
        toast.message(
          ticket != null && ticket !== ""
            ? `Sale #${ticket} voided`
            : "Sale voided",
          { description: "Removed from your open tabs — it will not return." },
        );
      }
    },
    onCompleted: (frame) => {
      if (frame.delivery === "poll") return;
      const eventBranch = String(frame.data?.branchId ?? "");
      const bid = branchId.trim();
      if (eventBranch && bid && eventBranch !== bid) return;

      const draftId = String(frame.data?.draftId ?? "");
      if (!purgeCartByDraftId(draftId)) {
        setPendingSalesRefreshKey((k) => k + 1);
      }
    },
  });

  /**
   * Drop a till tab that holds a voided/paid/expired grocery invoice.
   * Also best-effort cancels any linked POS draft so it does not linger in Pending.
   */
  const purgeCartByGroceryInvoiceId = useCallback(
    (invoiceId: string): boolean => {
      const trimmed = invoiceId.trim();
      if (!trimmed) return false;
      const match = cartsRef.current.find(
        (c) => c.groceryInvoiceId === trimmed,
      );
      if (!match) return false;

      if (match.draftId && online) {
        void cancelPosDraft(
          match.draftId,
          "Voided with grocery invoice",
        ).catch(() => {});
      }

      const bizId = business?.id?.trim();
      const bid = branchId.trim();
      const uid = me?.id?.trim();
      if (cartLocalMirror && bizId && bid && uid) {
        void removeMirroredCart(bizId, bid, uid, match.id);
      }

      setCarts((prev) => {
        const rest = prev.filter((c) => c.groceryInvoiceId !== trimmed);
        const next = rest.length === 0 ? [createEmptyCartSession()] : rest;
        setActiveCartId((current) =>
          prev.some((c) => c.id === current && c.groceryInvoiceId === trimmed)
            ? next[0].id
            : current,
        );
        return next;
      });
      setInvoiceRefreshKey((k) => k + 1);
      return true;
    },
    [cartLocalMirror, business?.id, branchId, me?.id, online],
  );

  const locallyVoidedInvoiceIdsRef = useRef(new Set<string>());

  const handleLocalInvoiceVoided = useCallback(
    (invoiceId: string) => {
      const trimmed = invoiceId.trim();
      if (!trimmed) return;
      locallyVoidedInvoiceIdsRef.current.add(trimmed);
      purgeCartByGroceryInvoiceId(trimmed);
      window.setTimeout(() => {
        locallyVoidedInvoiceIdsRef.current.delete(trimmed);
      }, 8_000);
    },
    [purgeCartByGroceryInvoiceId],
  );

  const openInvoiceIds = useMemo(
    () =>
      carts
        .map((c) => c.groceryInvoiceId)
        .filter((id): id is string => id != null && id.length > 0),
    [carts],
  );

  const openDraftIds = useMemo(
    () =>
      carts
        .map((c) => c.draftId)
        .filter((id): id is string => id != null && id.length > 0),
    [carts],
  );

  const resumePosDraft = useCallback(
    async (draftId: string) => {
      const trimmed = draftId.trim();
      if (!trimmed) return;

      const existing = carts.find((c) => c.draftId === trimmed);
      if (existing) {
        setActiveCartId(existing.id);
        if (existing.ticketNumber != null) {
          toast.info(`Sale #${existing.ticketNumber} is already open`);
        }
        return;
      }

      const occupiedTabs = carts.filter((c) => c.lines.length > 0).length;
      if (occupiedTabs >= MAX_CARTS) {
        toast.error(`Maximum ${MAX_CARTS} sales can be open at once`);
        return;
      }

      try {
        const draft = await fetchPosDraft(trimmed);
        if (draft.status !== "pending") {
          toast.error("This sale is no longer pending.");
          setPendingSalesRefreshKey((k) => k + 1);
          return;
        }

        const shell = createEmptyCartSession();
        const cart = applyPosDraftToCart(shell, draft, {
          uiVisible: posDraftsUi || posDraftsEnabled,
        });

        setCarts((prev) => {
          const nonEmpty = prev.filter((c) => c.lines.length > 0);
          const empty = prev.filter((c) => c.lines.length === 0);
          const next = [...nonEmpty, cart];
          const trailing =
            next.length < MAX_CARTS
              ? empty.length > 0
                ? [empty[0]]
                : [createEmptyCartSession()]
              : [];
          return [...next, ...trailing];
        });
        setActiveCartId(cart.id);
        setPendingSalesRefreshKey((k) => k + 1);
        toast.success(`Resumed sale #${draft.ticketNumber}`);
      } catch (e) {
        toast.error(
          e instanceof Error ? e.message : "Could not load pending sale",
        );
      }
    },
    [carts, posDraftsUi, posDraftsEnabled],
  );

  /** Deep link: /cashier?resumeDraft={id} */
  useEffect(() => {
    const draftId = searchParams.get("resumeDraft")?.trim();
    if (!draftId || resumeDraftHandledRef.current) return;
    if (!posDraftPersistence || !online || !branchId.trim()) return;
    resumeDraftHandledRef.current = true;
    void resumePosDraft(draftId);
  }, [searchParams, posDraftPersistence, online, branchId, resumePosDraft]);

  const dismissCompletedSaleUi = useCallback(() => {
    setLastSale(null);
    setLastReceipt(null);
    setVoidNotes("");
  }, []);

  /** Load a grocery invoice by GI-* barcode into the till. */
  const loadGroceryInvoiceByBarcode = useCallback(
    async (
      barcode: string,
      opts?: { placement?: "auto" | "merge" | "new" },
    ) => {
      const q = barcode.trim();
      if (!q || !q.startsWith("GI-") || !online) return;

      const bid = branchId?.trim();
      if (!bid) return;

      const placement = opts?.placement ?? "auto";

      try {
        const invoice = await lookupGroceryInvoiceByBarcode(q);

        if (invoice.status !== "pending_payment") {
          const labels: Record<string, string> = {
            paid: "already been paid",
            cancelled: "been cancelled",
            expired: "expired",
          };
          toast.error(
            `This invoice has ${labels[invoice.status] ?? invoice.status}.`,
            { duration: 5000 },
          );
          return;
        }

        // Already open in a tab — just focus it (skip re-lock).
        const currentCarts = cartsRef.current;
        const alreadyOpen = currentCarts.find(
          (c) =>
            c.groceryInvoiceId === invoice.id ||
            c.groceryBarcode === invoice.barcodeCode,
        );
        if (alreadyOpen) {
          dismissCompletedSaleUi();
          setActiveCartId(alreadyOpen.id);
          setSearch("");
          setHits([]);
          setInvoicePlacementChoice(null);
          toast.success(`Invoice ${invoice.barcodeCode} already open`, {
            duration: 3000,
          });
          return;
        }

        const activeId = activeCartIdRef.current;
        const active = currentCarts.find((c) => c.id === activeId);
        const activeHasItems = (active?.lines.length ?? 0) > 0;

        // Cart already has walk-up items — ask where to put the invoice.
        if (placement === "auto" && activeHasItems) {
          setInvoicePlacementChoice({
            barcode: q,
            barcodeCode: invoice.barcodeCode,
            lineCount: invoice.lines.length,
            grandTotal: Number(invoice.grandTotal) || 0,
          });
          setSearch("");
          setHits([]);
          return;
        }

        const effectivePlacement: "merge" | "new" =
          placement === "new"
            ? "new"
            : placement === "merge"
              ? "merge"
              : activeHasItems
                ? "new"
                : "merge";

        if (
          effectivePlacement === "merge" &&
          active?.groceryInvoiceId &&
          active.groceryInvoiceId !== invoice.id
        ) {
          toast.error(
            "This cart already has a different invoice. Open a new cart instead.",
            { duration: 5000 },
          );
          return;
        }

        try {
          await lockGroceryInvoice(invoice.id);
        } catch (e) {
          if (e instanceof GroceryApiError && e.status === 409) {
            toast.error(e.message, { duration: 6000 });
            return;
          }
          if (e instanceof GroceryApiError && e.silent) {
            return;
          }
          throw e;
        }

        dismissCompletedSaleUi();
        setNotice("");
        setError("");
        setInvoicePlacementChoice(null);

        let invoiceCustomer: CustomerRecord | null = null;
        if (invoice.customerId?.trim() && online && canLookupCustomers) {
          try {
            invoiceCustomer = await fetchCustomerById(invoice.customerId.trim());
          } catch {
            invoiceCustomer = null;
          }
        }
        const invoicePhone =
          invoiceCustomer?.phones?.find((p) => p.primary)?.phone?.trim() ||
          invoiceCustomer?.phones?.[0]?.phone?.trim() ||
          invoice.customerPhone?.trim() ||
          "";
        const {
          departmentLabel: invoiceDepartmentLabel,
          customerName: invoiceCustomerName,
        } = parseDepartmentInvoiceNotes(invoice.notes);

        const invoiceLines = invoice.lines.map((l) => {
          const rawQty = Number(l.quantity);
          const qty =
            Number.isFinite(rawQty) && rawQty > 0 ? rawQty : 1;
          // Prefer invoice quantity as posted; round only when nearly whole so
          // sale API accepts non-weighed lines without drifting the total.
          const nearlyWhole = Math.abs(qty - Math.round(qty)) < 0.001;
          const qtyStr = nearlyWhole
            ? String(Math.max(1, Math.round(qty)))
            : formatCartQtyValue(qty);
          return {
            key: crypto.randomUUID(),
            itemId: l.itemId,
            label: l.itemName,
            quantity: qtyStr,
            unitPrice: String(l.unitPrice),
            fromGroceryInvoice: true,
            item: {
              id: l.itemId,
              name: l.itemName,
              sku: "",
              thumbnailUrl: null,
              isWeighed: !nearlyWhole,
            } as ItemSummaryRecord,
          };
        });

        const applyInvoiceCustomer = (cart: CartSession) => {
          if (invoiceCustomer) {
            return {
              selectedCustomer: invoiceCustomer,
              customerPhoneQuery: invoicePhone || cart.customerPhoneQuery,
              customerHits: [invoiceCustomer],
              customerNoPhoneMatch: false,
              groceryDepartmentLabel: invoiceDepartmentLabel,
            };
          }
          if (invoicePhone || invoiceCustomerName) {
            return {
              customerPhoneQuery: invoicePhone || cart.customerPhoneQuery,
              customerRegisterName:
                invoiceCustomerName || cart.customerRegisterName,
              customerRegisterPhone:
                invoicePhone || cart.customerRegisterPhone,
              customerNoPhoneMatch: !invoiceCustomer && Boolean(invoiceCustomerName),
              groceryDepartmentLabel: invoiceDepartmentLabel,
            };
          }
          return {
            groceryDepartmentLabel: invoiceDepartmentLabel,
          };
        };

        if (effectivePlacement === "merge" && active) {
          setCarts((prev) =>
            prev.map((c) =>
              c.id === active.id
                ? {
                    ...c,
                    label: c.lines.length
                      ? c.label
                      : invoiceDepartmentLabel
                        ? `${invoiceDepartmentLabel} · ${invoice.barcodeCode}`
                        : invoice.barcodeCode,
                    lines: [...c.lines, ...invoiceLines],
                    groceryInvoiceId: invoice.id,
                    groceryBarcode: invoice.barcodeCode,
                    groceryInvoiceGrandTotal:
                      Number(invoice.grandTotal) || 0,
                    ...applyInvoiceCustomer(c),
                  }
                : c,
            ),
          );
          setActiveCartId(active.id);
        } else {
          if (currentCarts.length >= MAX_CARTS) {
            toast.error("Too many carts open. Clear one first.", {
              duration: 4000,
            });
            void unlockGroceryInvoice(invoice.id).catch(() => {});
            return;
          }
          const fresh = createEmptyCartSession();
          Object.assign(fresh, {
            label: invoiceDepartmentLabel
              ? `${invoiceDepartmentLabel} · ${invoice.barcodeCode}`
              : invoice.barcodeCode,
            lines: invoiceLines,
            groceryInvoiceId: invoice.id,
            groceryBarcode: invoice.barcodeCode,
            groceryInvoiceGrandTotal: Number(invoice.grandTotal) || 0,
            groceryDepartmentLabel: invoiceDepartmentLabel,
            selectedCustomer: invoiceCustomer,
            customerPhoneQuery: invoicePhone,
            customerHits: invoiceCustomer ? [invoiceCustomer] : [],
            customerNoPhoneMatch: !invoiceCustomer && Boolean(invoiceCustomerName),
            customerRegisterName: invoiceCustomerName || "",
            customerRegisterPhone: invoicePhone || "",
          });
          setCarts((prev) => [...prev, fresh]);
          setActiveCartId(fresh.id);
        }

        setSearch("");
        setHits([]);
        toast.success(
          effectivePlacement === "merge" && activeHasItems
            ? `Added ${invoice.barcodeCode} to this cart · ${invoice.lines.length} items`
            : [
                invoiceDepartmentLabel,
                `Invoice ${invoice.barcodeCode} loaded`,
                `${invoice.lines.length} items`,
              ]
                .filter(Boolean)
                .join(" · "),
          { duration: 4000 },
        );
      } catch (e) {
        toastCaughtGroceryError(e, "Failed to load invoice");
      }
    },
    [online, branchId, dismissCompletedSaleUi, canLookupCustomers],
  );

  /** Deep link: /cashier?invoice={barcode} */
  useEffect(() => {
    const barcode = searchParams.get("invoice")?.trim();
    if (!barcode) {
      // Reset the guard so a subsequent ?invoice= navigation in the same
      // session is still handled.
      invoiceParamHandledRef.current = false;
      return;
    }
    if (invoiceParamHandledRef.current) return;
    if (!online || !branchId.trim()) return;
    invoiceParamHandledRef.current = true;
    void loadGroceryInvoiceByBarcode(barcode);

    // Strip the query param so a reload does not re-trigger the load.
    const url = new URL(window.location.href);
    url.searchParams.delete("invoice");
    window.history.replaceState({}, "", url.toString());
  }, [searchParams, online, branchId, loadGroceryInvoiceByBarcode]);

  /** Refresh pending invoices + purge open tabs when an invoice is voided/paid. */
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail as
        | { type?: string; data?: Record<string, unknown> }
        | undefined;
      if (!detail?.type) return;
      if (
        [
          "created",
          "paid",
          "cancelled",
          "expired",
          "unlocked",
          "locked",
        ].includes(detail.type)
      ) {
        setInvoiceRefreshKey((k) => k + 1);
      }
      if (["paid", "cancelled", "expired"].includes(detail.type)) {
        const invoiceId = String(detail.data?.invoiceId ?? "");
        if (!invoiceId) return;
        const barcode =
          detail.data?.barcodeCode != null
            ? String(detail.data.barcodeCode)
            : "";
        const local = locallyVoidedInvoiceIdsRef.current.has(invoiceId);
        const purged = purgeCartByGroceryInvoiceId(invoiceId);
        if (purged && detail.type === "cancelled" && !local) {
          toast.message(
            barcode ? `Invoice ${barcode} voided` : "Invoice voided",
            {
              description: "Removed from your open tabs — it will not return.",
            },
          );
        }
      }
    };
    window.addEventListener("grocery-invoice-event", handler);
    return () => window.removeEventListener("grocery-invoice-event", handler);
  }, [purgeCartByGroceryInvoiceId]);

  const refreshOutbox = useCallback(async () => {
    if (!isSaleOutboxSupported()) {
      setOutboxCount(0);
      return;
    }
    try {
      setOutboxCount(await countPendingSales());
    } catch {
      setOutboxCount(0);
    }
  }, []);

  // Tab / wallet / loyalty / remote bill always Find by name or phone.
  // Cash / M-Pesa capture stays phone-first unless the admin toggle is on.
  const flexibleCustomerFind =
    payMethodNeedsCustomer(payMethod) ||
    creditChangeToWallet ||
    (captureCustomerAtCheckout && allowSearchCustomersByName);

  const customerSearchSeqRef = useRef(0);

  const onSearchCustomers = useCallback(
    async (opts?: { query?: string; quiet?: boolean }) => {
      const q = (opts?.query ?? customerPhoneQuery).trim();
      const quiet = Boolean(opts?.quiet);
      if (!q) {
        setCustomerHits([]);
        return;
      }
      const tabOrWalletLookup =
        payMethod === "customer_credit" || creditChangeToWallet;
      const useNameSearch = flexibleCustomerFind;
      if (tabOrWalletLookup && !useNameSearch) {
        const phoneErr = customerPhoneValidationMessage(q);
        if (phoneErr) {
          if (!quiet) {
            setError(phoneErr);
            setNotice("");
          }
          return;
        }
      }
      // Live search: don't hammer the API on every partial digit in phone-only mode.
      if (
        quiet &&
        !useNameSearch &&
        !isValidCustomerPhone(q) &&
        !customerFindLooksLikeName(q)
      ) {
        return;
      }
      if (
        quiet &&
        useNameSearch &&
        q.length < 2 &&
        !isValidCustomerPhone(q)
      ) {
        return;
      }
      if (!online) {
        if (!quiet) setError("Go online to search customers.");
        return;
      }
      // Capture flow: a non-phone query (a name) can't match the phone index —
      // skip the API call and go straight to the add-customer form, with the
      // typed text prefilled as the name.
      if (
        captureCustomerAtCheckout &&
        !tabOrWalletLookup &&
        payMethod !== "remote_bill" &&
        !payMethodNeedsCustomer(payMethod) &&
        !isValidCustomerPhone(q) &&
        !useNameSearch
      ) {
        setCustomerHits([]);
        updateActiveCart({
          customerNoPhoneMatch: true,
          customerRegisterName: q,
          customerRegisterPhone: "",
          selectedCustomer: null,
        });
        if (!quiet) setNotice("");
        return;
      }
      const seq = ++customerSearchSeqRef.current;
      setCustomerSearchBusy(true);
      if (!quiet) setError("");
      resetPhoneVerification();
      try {
        const rows = await fetchCustomers(q, { flexible: useNameSearch });
        if (seq !== customerSearchSeqRef.current) return;
        const qDigits = normalizeCustomerPhone(q);
        const exactPhoneHit =
          rows.length === 1 &&
          isValidCustomerPhone(q) &&
          normalizeCustomerPhone(
            customerPrimaryPhone(rows[0].phones) ?? "",
          ) === qDigits
            ? rows[0]
            : null;
        setCustomerHits(rows);
        updateActiveCart({
          customerNoPhoneMatch: rows.length === 0,
          customerRegisterName:
            rows.length === 0 && customerFindLooksLikeName(q) ? q : "",
          customerRegisterPhone:
            rows.length === 0 && isValidCustomerPhone(q) ? q : "",
          selectedCustomer: exactPhoneHit,
        });
        if (!quiet) setNotice("");
      } catch (e) {
        if (seq !== customerSearchSeqRef.current) return;
        setCustomerHits([]);
        updateActiveCart({
          customerNoPhoneMatch: false,
          customerRegisterName: "",
          customerRegisterPhone: "",
        });
        if (!quiet) {
          setError(e instanceof Error ? e.message : "Customer search failed.");
        }
      } finally {
        if (seq === customerSearchSeqRef.current) {
          setCustomerSearchBusy(false);
        }
      }
    },
    [
      customerPhoneQuery,
      online,
      payMethod,
      creditChangeToWallet,
      flexibleCustomerFind,
      captureCustomerAtCheckout,
      resetPhoneVerification,
      setCustomerHits,
      updateActiveCart,
    ],
  );

  // Live Find — same cadence as the credit-tabs modal (type → results).
  useEffect(() => {
    const q = customerPhoneQuery.trim();
    const pickerOpen =
      payMethodNeedsCustomer(payMethod) ||
      payMethod === "remote_bill" ||
      creditChangeToWallet ||
      captureCustomerAtCheckout;
    if (!pickerOpen) return;
    if (!q) {
      customerSearchSeqRef.current += 1;
      setCustomerHits([]);
      return;
    }
    if (selectedCustomer) return;
    const handle = window.setTimeout(() => {
      void onSearchCustomers({ query: q, quiet: true });
    }, 280);
    return () => window.clearTimeout(handle);
  }, [
    customerPhoneQuery,
    payMethod,
    creditChangeToWallet,
    captureCustomerAtCheckout,
    selectedCustomer,
    onSearchCustomers,
    setCustomerHits,
  ]);

  const onSendPhoneVerification = useCallback(async () => {
    const phone = (
      customerRegisterPhone.trim() ||
      (isValidCustomerPhone(customerPhoneQuery)
        ? customerPhoneQuery.trim()
        : "")
    );
    const name = customerRegisterName.trim();
    if (!phone) {
      setError("Enter a phone number first.");
      setNotice("");
      return;
    }
    const phoneErr = customerPhoneValidationMessage(phone);
    if (phoneErr) {
      setError(phoneErr);
      setNotice("");
      return;
    }
    if (!name) {
      setError("Enter the customer's name before sending a code.");
      setNotice("");
      return;
    }
    if (!online) {
      setError("Go online to send a verification code.");
      setNotice("");
      return;
    }
    if (!canManageCustomers) {
      setError("You do not have permission to register customers.");
      setNotice("");
      return;
    }
    if (Date.now() < phoneVerificationCooldownUntil) {
      setError("Wait a moment before requesting another code.");
      setNotice("");
      return;
    }
    setCustomerRegisterBusy(true);
    setError("");
    setPhoneVerificationBlocked(false);
    try {
      const sent = await sendCustomerPhoneVerification(phone);
      setPhoneVerificationSent(true);
      setPhoneVerificationCode("");
      setPhoneVerificationChannel(sent.channel);
      setPhoneVerificationCooldownUntil(Date.now() + 60_000);
      const channelLabel =
        sent.channel === "whatsapp+sms"
          ? "SMS and WhatsApp"
          : sent.channel === "whatsapp"
            ? "WhatsApp"
            : sent.channel === "sms"
              ? "SMS"
              : sent.channel;
      setNotice(
        `4-digit code sent via ${channelLabel} to ${sent.maskedHint}. Ask the customer to read it aloud.`,
      );
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not send verification code.",
      );
      setPhoneVerificationBlocked(true);
    } finally {
      setCustomerRegisterBusy(false);
    }
  }, [
    canManageCustomers,
    customerPhoneQuery,
    customerRegisterName,
    customerRegisterPhone,
    online,
    phoneVerificationCooldownUntil,
  ]);

  const onRegisterCustomer = useCallback(async (opts?: {
    skipPhoneVerification?: boolean;
  }) => {
    const name = customerRegisterName.trim();
    const code = phoneVerificationCode.trim();
    const skipPhoneVerification = opts?.skipPhoneVerification === true;
    // OTP stays reserved for credit / wallet registration; cash and M-Pesa
    // capture registers silently so the till is never blocked.
    const registerNeedsOtp =
      requirePhoneVerification &&
      (payMethod === "customer_credit" || creditChangeToWallet);
    const otpRequired = registerNeedsOtp && !skipPhoneVerification;
    // Capture flow may register a customer with a name only — phone optional.
    const captureRegister =
      !registerNeedsOtp &&
      !creditChangeToWallet &&
      payMethod !== "customer_credit";
    const phone = (
      customerRegisterPhone.trim() ||
      (isValidCustomerPhone(customerPhoneQuery) ? customerPhoneQuery.trim() : "")
    );
    if (!name) {
      setError("Enter the customer's name to register them.");
      setNotice("");
      return;
    }
    if (!captureRegister && !phone) {
      setError("Enter a phone number first.");
      setNotice("");
      return;
    }
    if (phone) {
      const phoneErr = customerPhoneValidationMessage(phone);
      if (phoneErr) {
        setError(phoneErr);
        setNotice("");
        return;
      }
    }
    if (otpRequired) {
      if (!phoneVerificationSent) {
        setError("Send a verification code first.");
        setPhoneVerificationBlocked(true);
        setNotice("");
        return;
      }
      if (!/^\d{4}$/.test(code)) {
        setError("Enter the 4-digit verification code.");
        setPhoneVerificationBlocked(true);
        setNotice("");
        return;
      }
    }
    if (!online) {
      setError("Go online to register a customer.");
      setNotice("");
      return;
    }
    if (!canManageCustomers) {
      setError("You do not have permission to register customers.");
      setNotice("");
      return;
    }
    setCustomerRegisterBusy(true);
    setError("");
    setPhoneVerificationBlocked(false);
    // Distinguish a failed code check (admin may skip) from a failed create.
    let verifyPhase = otpRequired;
    try {
      let phoneVerificationToken: string | undefined;
      if (otpRequired) {
        const verified = await verifyCustomerPhoneVerification(phone, code);
        phoneVerificationToken = verified.phoneVerificationToken;
      }
      verifyPhase = false;
      const created = await createCustomer({
        name,
        phones: phone ? [{ phone, primary: true }] : [],
        phoneVerificationToken,
      });
      setCustomerHits([created]);
      setSelectedCustomer(created);
      updateActiveCart({
        customerNoPhoneMatch: false,
        customerRegisterName: "",
        customerRegisterPhone: "",
      });
      resetPhoneVerification();
      const skippedNote = skipPhoneVerification
        ? " (code skipped — number unverified)"
        : "";
      setNotice(
        creditChangeToWallet
          ? `${created.name} registered — wallet ready (tab credit considered if they owe).${skippedNote}`
          : payMethod === "customer_credit"
            ? `${created.name} registered — tab ready for credit.${skippedNote}`
            : `${created.name} added — purchase history will be linked to them.${skippedNote}`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not register customer.");
      if (verifyPhase) {
        setPhoneVerificationBlocked(true);
      }
    } finally {
      setCustomerRegisterBusy(false);
    }
  }, [
    canManageCustomers,
    customerPhoneQuery,
    customerRegisterName,
    customerRegisterPhone,
    online,
    payMethod,
    phoneVerificationCode,
    phoneVerificationSent,
    requirePhoneVerification,
    resetPhoneVerification,
    setCustomerHits,
    setSelectedCustomer,
    updateActiveCart,
    creditChangeToWallet,
  ]);

  /**
   * Silent find-or-create by MSISDN only (name = phone). Never blocks STK UI.
   */
  const ensureCustomerForStkPhone = useCallback(
    async (phone254: string): Promise<CustomerRecord | null> => {
      if (!online || !canLookupCustomers) {
        return null;
      }
      const findMatch = async (): Promise<CustomerRecord | null> => {
        for (const variant of stkPhoneLookupVariants(phone254)) {
          const rows = await fetchCustomers(variant);
          if (rows.length === 0) continue;
          return (
            rows.find((c) =>
              c.phones.some((p) => customerPhoneMatchesStk(p.phone, phone254)),
            ) ??
            rows[0] ??
            null
          );
        }
        return null;
      };
      try {
        const existing = await findMatch();
        if (existing) {
          return existing;
        }
        if (!canManageCustomers) {
          return null;
        }
        try {
          return await createCustomer({
            name: phone254,
            phones: [{ phone: phone254, primary: true }],
          });
        } catch {
          // Concurrent create / already exists — re-lookup.
          return await findMatch();
        }
      } catch {
        return null;
      }
    },
    [canLookupCustomers, canManageCustomers, online],
  );

  const linkStkPhoneInBackground = useCallback(
    (phone254: string) => {
      if (lastStkLinkedPhoneRef.current === phone254) {
        return;
      }
      void ensureCustomerForStkPhone(phone254).then((customer) => {
        if (!customer) {
          return;
        }
        lastStkLinkedPhoneRef.current = phone254;
        updateActiveCart({ selectedCustomer: customer });
      });
    },
    [ensureCustomerForStkPhone, updateActiveCart],
  );

  const refreshTopProducts = useCallback(() => {
    const bid = branchId?.trim();
    // More than one screenful: the shelf shows whole rows, and how many fit depends on
    // the screen (see fullRowsCount).
    const limit = TOP_SELLER_POOL;
    if (!online || !bid) {
      setTopProducts(getTopProducts(business?.id ?? null, limit));
      setTopProductsLoading(false);
      return;
    }
    setTopProductsLoading(true);
    void fetchPosTopProducts(bid, {
      limit,
      itemTypeId: posItemTypeId ?? undefined,
    })
      .then((list) => {
        setTopProducts(
          list.map((row) => ({
            id: row.id,
            name: row.name,
            sku: row.sku ?? undefined,
            thumbnailUrl: row.thumbnailUrl ?? null,
            variantName: row.variantName ?? null,
            brand: row.brand ?? null,
            size: row.size ?? null,
            variantOfItemId: row.variantOfItemId ?? null,
            parentName: row.parentName ?? null,
            packageVariant: row.packageVariant === true,
            packageUnitsPerSale: row.packageUnitsPerSale ?? null,
            isWeighed: row.weighed ?? undefined,
            unitType: row.unitType ?? null,
            count: row.saleCount,
            qty: Number(row.totalQuantity) || 0,
            lastUsedAt: row.lastSoldAt ? Date.parse(row.lastSoldAt) : 0,
          })),
        );
      })
      .catch(() => {
        setTopProducts(getTopProducts(business?.id ?? null, limit));
      })
      .finally(() => {
        setTopProductsLoading(false);
      });
  }, [business?.id, branchId, online, posItemTypeId]);

  const handleStalePosItem = useCallback(
    (itemId: string) => {
      refreshTopProducts();
      setHits((prev) => prev.filter((h) => h.id !== itemId));
    },
    [refreshTopProducts],
  );

  useEffect(() => {
    if (!canSell) {
      return;
    }

    refreshTopProducts();
  }, [canSell, refreshTopProducts]);

  useEffect(() => {
    if (!canSell || !canBrowseCategories || !online) {
      return;
    }
    let cancelled = false;
    const spin = window.setTimeout(() => {
      if (!cancelled) {
        setCategoryTreeBusy(true);
      }
    }, 0);
    fetchCategoryTree()
      .then((tree) => {
        if (!cancelled) {
          setCategoryRoots(tree.filter((n) => n.active));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setCategoryRoots([]);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setCategoryTreeBusy(false);
        }
      });
    return () => {
      window.clearTimeout(spin);
      cancelled = true;
    };
  }, [canSell, canBrowseCategories, online]);

  useEffect(() => {
    if (!canSell) {
      return;
    }
    queueMicrotask(() => {
      void refreshOutbox();
    });
  }, [canSell, refreshOutbox]);

  useEffect(() => {
    if (!online) {
      wasOfflineRef.current = true;
      return;
    }
    if (!canSell) {
      return;
    }
    const reconnected = wasOfflineRef.current;
    wasOfflineRef.current = false;

    let cancelled = false;
    (async () => {
      // Refresh session before flushing outboxes so a dead access token does not
      // soft-fail every queued sale after reconnect.
      if (reconnected) {
        await refreshAccessToken();
        if (cancelled) {
          return;
        }
      }

      if (
        reconnected &&
        posDraftPersistence &&
        branchId.trim()
      ) {
        let snapshot: CartSession[] = [];
        setCarts((prev) => {
          snapshot = prev;
          return prev;
        });
        const replay = await replayMirroredDraftsToServer(
          snapshot,
          branchId.trim(),
          { uiVisible: posDraftsUi || posDraftsEnabled },
        );
        if (!cancelled) {
          setCarts((prev) =>
            prev.map((c) => replay.carts.find((r) => r.id === c.id) ?? c),
          );
          if (replay.hadConflict) {
            setNotice(
              "Some sales could not sync — resolve conflicts before checkout.",
            );
          }
          const bizId = business?.id?.trim();
          const uid = me?.id?.trim();
          if (cartLocalMirror && bizId && uid) {
            await saveMirroredCarts(bizId, branchId.trim(), uid, replay.carts);
          }
        }
      }

      const draftDrain = await flushPendingDraftCompleteOutbox();
      if (!cancelled && draftDrain.status === "blocked") {
        setError(`Queued draft checkout blocked: ${draftDrain.message}`);
        setNotice("");
      }

      const r = await flushSaleOutbox();
      if (cancelled) {
        return;
      }
      await refreshOutbox();
      if (r.status === "blocked") {
        setError(`Queued sale blocked: ${r.message}`);
        setNotice("");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    canSell,
    online,
    refreshOutbox,
    cartLocalMirror,
    posDraftPersistence,
    branchId,
    business?.id,
    me?.id,
    posDraftsUi,
    posDraftsEnabled,
  ]);

  useEffect(() => {
    const id = lastSale?.customerId?.trim();
    if (!id || !online || !canLookupCustomers) {
      queueMicrotask(() => setLastSaleCustomerName(null));
      return;
    }
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) {
        setLastSaleCustomerName(null);
      }
    });
    void fetchCustomerById(id)
      .then((c) => {
        if (!cancelled) {
          setLastSaleCustomerName(c.name);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLastSaleCustomerName(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [lastSale?.customerId, online, canLookupCustomers]);

  const genericSearchOn = isPharmacyBusiness(business);
  const careTheme = careThemeFor(business);
  const pharmacyDeskAllowed =
    genericSearchOn &&
    (hasPermission(me?.permissions, Permission.PharmacyRecordsRead) ||
      hasPermission(me?.permissions, Permission.PharmacyDispense) ||
      hasPermission(me?.permissions, Permission.PharmacyManage) ||
      (isClinicBusiness(business) &&
        (hasPermission(me?.permissions, Permission.ClinicReception) ||
          hasPermission(me?.permissions, Permission.ClinicConsult) ||
          hasPermission(me?.permissions, Permission.ClinicPerform) ||
          hasPermission(me?.permissions, Permission.ClinicManage))));
  const [pharmacyDeskOpen, setPharmacyDeskOpen] = useState(false);
  const tillStore = usePharmacyTillStore(genericSearchOn);
  // The patient belongs to the cart on screen; switching carts must not carry them over.
  useEffect(() => {
    if (!tillStore.enabled) return;
    tillStore.setActiveCart(activeCartId);
  }, [tillStore, activeCartId]);
  useEffect(() => {
    if (!tillStore.enabled) return;
    tillStore.retainCarts(carts.map((cart) => cart.id));
  }, [tillStore, carts]);
  useEffect(() => {
    if (!canSell) {
      return;
    }
    const q = search.trim();
    const cat = categoryFilterId?.trim();
    const typ = posItemTypeId ?? "";
    if (!q && !cat && !typ) {
      const t0 = window.setTimeout(() => {
        setHits([]);
        setSearchBanner(null);
      }, 0);
      return () => window.clearTimeout(t0);
    }
    const controller = new AbortController();
    const t = window.setTimeout(() => {
      if (!online) {
        if (!q && (cat || typ)) {
          setHits([]);
          setSearchBanner("Offline — aisle or type browsing needs network.");
          return;
        }
        const cached = readCachedItemsSearch(q);
        setHits((cached?.items ?? []).filter(isPosSellableSku));
        if (!cached) {
          setSearchBanner("Offline — no cached search for this query yet.");
        } else if (cached.stale) {
          setSearchBanner(
            "Offline — cached catalog results (may be outdated).",
          );
        } else {
          setSearchBanner("Offline — cached catalog results.");
        }
        return;
      }
      fetchItems(q || undefined, {
        catalogScope: "SKUS_ONLY",
        softAuth: true,
        signal: controller.signal,
        /** Keep the POS shelf page short — batch shelf prices still scale, but list payload shouldn't. */
        size: 48,
        ...(cat ? { categoryId: cat, includeCategoryDescendants: true } : {}),
        ...(typ ? { itemTypeId: typ } : {}),
        ...(branchId?.trim() ? { branchId: branchId.trim() } : {}),
      })
        .then((items) => {
          if (controller.signal.aborted) {
            return;
          }
          const sellable = items.filter(isPosSellableSku);
          setHits(sellable);
          if (q) {
            writeCachedItemsSearch(q, sellable);
          }
          setSearchBanner(null);
          // Pharmacy: also list the other brands of a medicine typed by its generic name.
          if (genericSearchOn && q && !looksLikePosBarcodeQuery(q)) {
            void fetchGenericHits(q, new Set(sellable.map((i) => i.id)), {
              branchId,
              signal: controller.signal,
            })
              .then((extra) => {
                const more = extra.filter(isPosSellableSku);
                if (controller.signal.aborted || more.length === 0) {
                  return;
                }
                setHits((prev) => [
                  ...prev,
                  ...more.filter((m) => !prev.some((p) => p.id === m.id)),
                ]);
              })
              .catch(() => undefined);
          }
        })
        .catch((err: unknown) => {
          if (
            controller.signal.aborted ||
            (err instanceof Error && err.name === "AbortError")
          ) {
            return;
          }
          if (!q) {
            setHits([]);
            setSearchBanner(
              cat
                ? "Could not load items for this aisle."
                : typ
                  ? "Could not load items for this type."
                  : "Could not load catalog.",
            );
            return;
          }
          const cached = readCachedItemsSearch(q);
          setHits((cached?.items ?? []).filter(isPosSellableSku));
          setSearchBanner(
            cached
              ? "Could not reach API — showing cached catalog results."
              : "Could not reach API and no cache for this search.",
          );
        });
    }, looksLikePosBarcodeQuery(q) ? 40 : 320);
    return () => {
      window.clearTimeout(t);
      controller.abort();
    };
  }, [canSell, search, online, categoryFilterId, branchId, posItemTypeId, genericSearchOn]);

  const visibleCategoryTiles = useMemo(() => {
    if (categoryBrowseStack.length === 0) {
      return categoryRoots;
    }
    const parent = categoryBrowseStack[categoryBrowseStack.length - 1];
    return (parent.children ?? []).filter((c) => c.active);
  }, [categoryRoots, categoryBrowseStack]);

  const applySubtreeFilter = useCallback((id: string, label: string) => {
    setCategoryFilterId(id);
    setCategoryFilterLabel(label);
  }, []);

  const clearCategoryFilter = useCallback(() => {
    setCategoryFilterId(null);
    setCategoryFilterLabel(null);
    setCategoryBrowseStack([]);
    setHits([]);
    setSearchBanner(null);
  }, []);

  const categoryBrowseParentId =
    categoryBrowseStack.length > 0
      ? categoryBrowseStack[categoryBrowseStack.length - 1].id
      : null;

  const typeFilterLabel = useMemo(() => {
    if (!posItemTypeId) return null;
    return itemTypes.find((t) => t.id === posItemTypeId)?.label ?? null;
  }, [posItemTypeId, itemTypes]);

  const grandTotal = useMemo(() => {
    let t = 0;
    for (const line of lines) {
      const q = parseQty(line.quantity);
      const p = parseMoney(line.unitPrice);
      if (q != null && p != null) {
        t += roundMoney2(q * p);
      }
    }
    return roundMoney2(t);
  }, [lines]);

  // Collect the cart total as-is. Do not round cash/STK to the nearest 10 —
  // a 165 bill stays 165, and tendering 200 gives 35 change.
  const payableTotal = grandTotal;

  const canCompleteSale = useMemo(() => {
    if (lines.length === 0 || grandTotal <= 0) {
      return false;
    }
    if (splitPay) {
      const w = parseMoney(walletSplitStr) ?? 0;
      const c = parseMoney(cashSplitStr) ?? 0;
      const m = parseMoney(mpesaSplitStr) ?? 0;
      const t = parseMoney(tabSplitStr) ?? 0;
      if (w <= 0 && c <= 0 && m <= 0 && t <= 0) return false;
      if (w > 0 && !selectedCustomer) return false;
      if (t > 0 && !selectedCustomer) return false;
      if (selectedCustomer && w > 0) {
        const bal = Number(selectedCustomer.credit.walletBalance);
        if (Number.isFinite(bal) && w > bal + 0.001) return false;
      }
      const settled = settleSplitTender({
        total: grandTotal,
        wallet: w,
        cash: c,
        mpesa: m,
        tab: t,
      });
      if (settled.overBy > 0.001) return false;
      const collected = roundMoney2(
        settled.wallet + settled.cashApplied + settled.mpesa,
      );
      // A short split, or a typed tab share, can finish on the customer's tab.
      if (selectedCustomer && settled.tab > 0.001) {
        if (customerTabSuspended(selectedCustomer)) return false;
        return collected > 0 || settled.tab + 0.001 >= grandTotal;
      }
      const positiveParts = [settled.wallet, settled.cashApplied, settled.mpesa].filter(
        (n) => n > 0,
      ).length;
      if (positiveParts < 1) return false;
      if (settled.wallet <= 0 && (settled.cashApplied <= 0 || settled.mpesa <= 0)) {
        // A single tender in split mode still needs a customer (the rest goes on tab).
        if (!selectedCustomer) return false;
      }
      return settled.tab <= 0.001;
    }
    if (payMethod === "cash") {
      const tender = parseMoney(cashTenderStr.trim());
      if (tender == null || tender < grandTotal) return false;
      if (creditChangeToWallet) {
        if (tender <= grandTotal) return false;
        if (!selectedCustomer) return false;
        if (!online) return false;
      }
      return true;
    }
    if (payMethod === "remote_bill") {
      if (!online || splitPay) return false;
      const phone = billPhone.trim();
      if (phone && !isValidCustomerPhone(phone)) return false;
      return true;
    }
    if (payMethodNeedsCustomer(payMethod)) {
      if (!selectedCustomer) {
        return false;
      }
      if (
        payMethod === "customer_credit" &&
        customerTabSuspended(selectedCustomer)
      ) {
        return false;
      }
      // Phone field is only required when registering a new tab customer (no selection yet).
      // Selected customers can complete even if the search box is empty/partial.
    }
    return true;
  }, [
    lines.length,
    grandTotal,
    splitPay,
    cashSplitStr,
    mpesaSplitStr,
    walletSplitStr,
    tabSplitStr,
    payMethod,
    cashTenderStr,
    creditChangeToWallet,
    selectedCustomer,
    customerPhoneQuery,
    billPhone,
    online,
  ]);

  const capCartQuantity = useCallback(
    (item: ItemSummaryRecord, qty: number) => {
      if (allowNegativeStock) return qty;
      const max = posAvailablePackages(item);
      if (max == null) return qty;
      return Math.min(max, qty);
    },
    [allowNegativeStock],
  );

  // ── Grocery invoice barcode intercept ─────────────────────────

  useEffect(() => {
    const q = search.trim();
    if (!q || !q.startsWith("GI-")) return;
    void loadGroceryInvoiceByBarcode(q);
  }, [search, loadGroceryInvoiceByBarcode]);

  const addLine = useCallback(
    (
      item: ItemSummaryRecord,
      qty: number = 1,
      unitPrice: string = "",
    ): boolean => {
      const inflight = cartsRef.current.find(
        (c) => c.id === activeCartIdRef.current,
      )?.stkPushStatus;
      const blockedMsg = cartEditBlockedByMpesa(inflight ?? "");
      if (blockedMsg) {
        toast.error(blockedMsg);
        return false;
      }
      if (!isPosSellableSku(item)) {
        toast.error("Choose a specific size or flavour — this is a product family.");
        return false;
      }
      // Pharmacy: a medicine with no class set never enters a sale. One the till has not looked
      // up yet (a fresh scan) is let in; the cart line flags it and the server refuses it at payment.
      const tillMedicine = tillStore.get(item.id);
      if (tillMedicine && tillMedicineBlocked(tillMedicine)) {
        toast.error(`${cashierItemPrimaryLabel(item)}: ${tillBlockedReason(tillMedicine)}`);
        return false;
      }
      const addQty = Number.isFinite(qty) && qty > 0 ? qty : 1;
      const weighed = item.isWeighed === true;
      const normalizedAdd = weighed ? addQty : Math.max(1, Math.round(addQty));
      const safeQty = capCartQuantity(item, normalizedAdd);
      if (safeQty <= 0) {
        toast.error("This item is out of stock at this branch.");
        return false;
      }
      const startingNewSale = lastSale != null;
      if (startingNewSale) {
        dismissCompletedSaleUi();
        setNotice("");
        setError("");
      }
      const priceKey = (unitPrice ?? "").trim();
      const label =
        `${cashierItemPrimaryLabel(item)}${posCartLineSuffix(item)}`.trim();
      const qtyStr = weighed
        ? formatCartQtyValue(safeQty)
        : String(Math.max(1, Math.round(safeQty)));
      const newLine = {
        key: crypto.randomUUID(),
        itemId: item.id,
        label,
        quantity: qtyStr,
        unitPrice: priceKey,
        item,
      };
      let targetCartId = activeCartId;
      let blockedByStock = false;
      let didAdd = false;
      setCarts((prev) => {
        const { carts: nextCarts, targetId } = resolveCartTargetForAdd(
          prev,
          activeCartId,
        );
        targetCartId = targetId;
        return nextCarts.map((cart) => {
          if (cart.id !== targetId) return cart;
          if (startingNewSale) {
            didAdd = true;
            return {
              ...resetCartSessionKeepingTab(cart),
              lines: [newLine],
            };
          }
          const existingIdx = cart.lines.findIndex(
            (l) =>
              l.itemId === item.id && sameCartUnitPrice(l.unitPrice, priceKey),
          );
          if (existingIdx >= 0) {
            const existing = cart.lines[existingIdx]!;
            const currentQty = Number(existing.quantity);
            const base = Number.isFinite(currentQty) && currentQty > 0 ? currentQty : 0;
            const nextRaw = base + normalizedAdd;
            const capped = capCartQuantity(item, nextRaw);
            if (capped <= base) {
              blockedByStock = true;
              return cart;
            }
            didAdd = true;
            const mergedQty = weighed
              ? formatCartQtyValue(capped)
              : String(Math.max(1, Math.round(capped)));
            return {
              ...cart,
              lines: cart.lines.map((l, i) =>
                i === existingIdx
                  ? {
                      ...l,
                      quantity: mergedQty,
                      unitPrice: priceKey || l.unitPrice,
                      label,
                      item,
                    }
                  : l,
              ),
            };
          }
          didAdd = true;
          return {
            ...cart,
            lines: [...cart.lines, newLine],
          };
        });
      });
      if (blockedByStock) {
        toast.error("Cannot add more — stock limit reached for this item.");
        return false;
      }
      if (!didAdd) {
        return false;
      }
      if (targetCartId !== activeCartId) {
        setActiveCartId(targetCartId);
      }
      // Keep a typed search (and its aisle/type scope) and the results it is
      // showing, so several matches can be rung from the same list. Clearing
      // the search is the cashier's explicit choice. Browsing without a query
      // keeps its after-add clear and the keep-aisle preference.
      if (!search.trim()) {
        if (!keepAisleFilter && categoryFilterId) {
          clearCategoryFilter();
        } else if (!categoryFilterId) {
          setHits([]);
        }
      }
      schedulePosDraftSync(targetCartId, 0);
      return true;
    },
    [
      capCartQuantity,
      lastSale,
      dismissCompletedSaleUi,
      schedulePosDraftSync,
      activeCartId,
      search,
      keepAisleFilter,
      categoryFilterId,
      clearCategoryFilter,
      tillStore,
    ],
  );

  const addAirtimeToCart = useCallback(
    (payload: AirtimeCartPayload): boolean => {
      const inflight = cartsRef.current.find(
        (c) => c.id === activeCartIdRef.current,
      )?.stkPushStatus;
      const blockedMsg = cartEditBlockedByMpesa(inflight ?? "");
      if (blockedMsg) {
        toast.error(blockedMsg);
        return false;
      }
      const startingNewSale = lastSale != null;
      if (startingNewSale) {
        dismissCompletedSaleUi();
        setNotice("");
        setError("");
      }
      const newLine = buildAirtimeCartLine(payload);
      let targetCartId = activeCartId;
      let didAdd = false;
      setCarts((prev) => {
        const { carts: nextCarts, targetId } = resolveCartTargetForAdd(
          prev,
          activeCartId,
        );
        targetCartId = targetId;
        return nextCarts.map((cart) => {
          if (cart.id !== targetId) return cart;
          if (startingNewSale) {
            didAdd = true;
            return {
              ...resetCartSessionKeepingTab(cart),
              lines: [newLine],
            };
          }
          didAdd = true;
          return {
            ...cart,
            lines: [...cart.lines, newLine],
          };
        });
      });
      if (!didAdd) return false;
      if (targetCartId !== activeCartId) {
        setActiveCartId(targetCartId);
      }
      schedulePosDraftSync(targetCartId, 0);
      toast.success(`${newLine.label} added to the sale`);
      return true;
    },
    [
      lastSale,
      dismissCompletedSaleUi,
      schedulePosDraftSync,
      activeCartId,
    ],
  );

  const removeLine = useCallback(
    (key: string) => {
      const blockedMsg = cartEditBlockedByMpesa(stkPushStatusRef.current);
      if (blockedMsg) {
        toast.error(blockedMsg);
        return;
      }
      const target = cartsRef.current
        .flatMap((c) => c.lines.map((l) => ({ cartId: c.id, line: l })))
        .find((x) => x.line.key === key);
      if (target?.line.fromGroceryInvoice) {
        toast.error(
          "Invoice lines can’t be removed here. Cancel the invoice at grocery, or add extra items only.",
        );
        return;
      }
      updateActiveCart((cart) => {
        const removed = cart.lines.find((l) => l.key === key);
        const nextRemoved = removed?.serverLineId
          ? Array.from(
              new Set([
                ...(cart.removedServerLineIds ?? []),
                removed.serverLineId,
              ]),
            )
          : (cart.removedServerLineIds ?? []);
        return {
          ...cart,
          lines: cart.lines.filter((l) => l.key !== key),
          removedServerLineIds: nextRemoved,
        };
      });
      schedulePosDraftSync(activeCartId, 300);
    },
    [updateActiveCart, schedulePosDraftSync, activeCartId],
  );

  const [weighedToggleBusyItemId, setWeighedToggleBusyItemId] = useState<
    string | null
  >(null);

  const toggleLineWeighed = useCallback(
    async (lineKey: string) => {
      if (!allowWeighedToggle || !online) {
        if (!online) toast.error("Go online to change weighted selling.");
        return;
      }
      let target: { itemId: string; next: boolean } | null = null;
      for (const cart of carts) {
        const line = cart.lines.find((l) => l.key === lineKey);
        if (line) {
          if (isAirtimeCartLine(line)) {
            toast.error("Airtime is not a weighed item.");
            return;
          }
          const next = line.item.isWeighed !== true;
          if (next && isPackSellSku(line.item)) {
            toast.error(
              "Pack products sell by the pack, not by weight. Use the base SKU or a separate weighed product.",
            );
            return;
          }
          target = {
            itemId: line.itemId,
            next,
          };
          break;
        }
      }
      if (!target) return;
      const { itemId, next } = target;
      setWeighedToggleBusyItemId(itemId);
      try {
        const updated = await setPosItemWeighed(itemId, next);
        setCarts((prev) =>
          prev.map((cart) => ({
            ...cart,
            lines: cart.lines.map((l) => {
              if (l.itemId !== itemId) return l;
              const qtyNum = Number(l.quantity);
              let quantity = l.quantity;
              if (!updated.isWeighed && Number.isFinite(qtyNum)) {
                quantity = String(Math.max(1, Math.round(qtyNum)));
              } else if (updated.isWeighed && Number.isFinite(qtyNum)) {
                quantity = formatCartQtyValue(qtyNum);
              }
              return {
                ...l,
                quantity,
                item: {
                  ...l.item,
                  isWeighed: updated.isWeighed,
                  ...(updated.unitType
                    ? { unitType: updated.unitType }
                    : {}),
                },
              };
            }),
          })),
        );
        setHits((prev) =>
          prev.map((h) =>
            h.id === itemId
              ? {
                  ...h,
                  isWeighed: updated.isWeighed,
                  ...(updated.unitType
                    ? { unitType: updated.unitType }
                    : {}),
                }
              : h,
          ),
        );
        toast.success(
          updated.isWeighed
            ? "Marked as weighted — enter qty in kg"
            : "Weighted selling cleared",
        );
      } catch (e) {
        toast.error(
          e instanceof Error ? e.message : "Could not update weighted setting",
        );
      } finally {
        setWeighedToggleBusyItemId(null);
      }
    },
    [allowWeighedToggle, online, carts],
  );

  const updateLine = useCallback(
    (key: string, field: "quantity" | "unitPrice", value: string) => {
      const blockedMsg = cartEditBlockedByMpesa(stkPushStatusRef.current);
      if (blockedMsg) {
        toast.error(blockedMsg);
        return;
      }
      const target = cartsRef.current
        .flatMap((c) => c.lines)
        .find((l) => l.key === key);
      if (target?.fromGroceryInvoice) {
        toast.error(
          "Invoice lines can’t be edited here. Add walk-up items separately if needed.",
        );
        return;
      }
      if (target && isAirtimeCartLine(target)) {
        toast.error("Remove this airtime line and add it again to change it.");
        return;
      }
      updateActiveCart((cart) => ({
        ...cart,
        lines: cart.lines.map((l) => {
          if (l.key !== key) return l;
          if (field !== "quantity" || !l.item) {
            return { ...l, [field]: value };
          }
          const n = Number(value);
          if (!Number.isFinite(n) || n < 0) {
            return { ...l, quantity: value };
          }
          const weighed = l.item.isWeighed === true;
          const normalized = weighed ? n : Math.max(1, Math.round(n));
          const capped = capCartQuantity(l.item, normalized);
          return {
            ...l,
            quantity: weighed
              ? formatCartQtyValue(capped)
              : String(Math.max(1, Math.round(capped))),
          };
        }),
      }));
    },
    [capCartQuantity, updateActiveCart],
  );

  const lastStkPrefillCustomerId = useRef<string | null>(null);
  useEffect(() => {
    if (!selectedCustomer) {
      lastStkPrefillCustomerId.current = null;
      return;
    }
    if (lastStkPrefillCustomerId.current === selectedCustomer.id) {
      return;
    }
    lastStkPrefillCustomerId.current = selectedCustomer.id;
    const raw = selectedCustomer.phones[0]?.phone?.trim();
    if (raw) {
      const { areaCode, local } = parseStkPhoneParts(raw);
      updateActiveCart({ stkAreaCode: areaCode, stkPhone: local });
    }
  }, [selectedCustomer, updateActiveCart]);

  const onStkPush = useCallback(
    async (phoneNumber: string) => {
      if (!online) {
        updateActiveCart({
          stkPushStatus: "failed",
          stkPushError: "Offline — cannot send STK Push",
          stkLockedAmount: null,
        });
        return;
      }
      // Link customer by phone in the background — never delays the prompt.
      linkStkPhoneInBackground(phoneNumber);
      stkConfirmedToastKey.current = null;
      const chargeAmount = roundKesWhole(payableTotal);
      updateActiveCart({
        stkPushStatus: "sending",
        stkPushError: "",
        stkPushCheckoutId: "",
        stkLockedAmount: chargeAmount,
      });
      try {
        const { nextIdempotencyKey } = await import("@/lib/idempotency-key");
        const useKioskPay = payMethod === "kiosk_pay";
        const api = await import("@/lib/api");
        const result = useKioskPay
          ? await api.initiateKioskPayPosStkPush(
              {
                phoneNumber,
                amount: chargeAmount,
                description: "Kiosk Pay POS sale",
              },
              nextIdempotencyKey(),
            )
          : await api.initiatePosStkPush(
              {
                phoneNumber,
                amount: chargeAmount,
                description: "POS sale",
                ...(stkConfigId ? { configId: stkConfigId } : {}),
              },
              nextIdempotencyKey(),
            );
        if (!result.accepted || !result.checkoutRequestId) {
          throw new Error(result.message || "STK Push declined");
        }
        updateActiveCart({
          stkPushStatus: "sent",
          stkPushCheckoutId: result.checkoutRequestId,
          // Don't show the KopoKopo checkout UUID as an M-Pesa ref — wait for the receipt.
          mpesaRef: "",
          stkPushError: "",
          stkLockedAmount: chargeAmount,
        });
      } catch (e) {
        updateActiveCart({
          stkPushStatus: "failed",
          stkPushError: e instanceof Error ? e.message : "STK Push failed",
          stkLockedAmount: null,
        });
      }
    },
    [online, payableTotal, linkStkPhoneInBackground, updateActiveCart, payMethod, stkConfigId],
  );

  useEffect(() => {
    if (
      (stkPushStatus !== "sent" && stkPushStatus !== "awaiting_till") ||
      !stkPushCheckoutId?.trim() ||
      !online
    ) {
      return;
    }
    let cancelled = false;
    const poll = async () => {
      try {
        const status = await fetchPosStkPushStatus(stkPushCheckoutId);
        if (cancelled) {
          return;
        }
        if (status.success) {
          const receipt = status.gatewayTransactionId?.trim();
          if (!receipt) {
            // Backend should only report success with an M-Pesa receipt; keep waiting.
            return;
          }
          const rawAmt = status.amount;
          const verified =
            rawAmt != null && rawAmt !== "" ? Number(rawAmt) : null;
          applyStkConfirmed(
            stkPushCheckoutId,
            receipt,
            verified != null && Number.isFinite(verified) ? verified : null,
          );
        } else if (status.failed) {
          if (isTillAwaitLapsed(stkPushCheckoutId, status.failureReason)) {
            // A newer await took over, or this one's window ran out (a tab that sat in
            // the background) — re-register instead of showing a failure, otherwise the
            // till silently stops listening for the payment.
            tillAwaitKeyRef.current = null;
            updateActiveCart({
              stkPushStatus: "idle",
              stkPushCheckoutId: "",
              stkPushError: "",
            });
            return;
          }
          updateActiveCart({
            stkPushStatus: "failed",
            stkPushError: status.failureReason ?? "M-Pesa payment failed",
            stkLockedAmount: null,
          });
        }
      } catch {
        /* keep polling */
      }
    };
    const interval = setInterval(() => void poll(), 4000);
    void poll();
    // Keep polling while the pay drawer / open-cart listen is active (matches backend buygoods window).
    const stop = setTimeout(() => {
      clearInterval(interval);
      if (cancelled) {
        return;
      }
      // Stop waiting forever so the UI does not stay stuck on "sent".
      // Checkout id is cleared so a late webhook cannot auto-complete this cart.
      updateActiveCart({
        ...clearInFlightMpesaCartFields(
          "Timed out waiting for M-Pesa",
        ),
      });
    }, 600_000);
    return () => {
      cancelled = true;
      clearInterval(interval);
      clearTimeout(stop);
    };
  }, [
    stkPushStatus,
    stkPushCheckoutId,
    online,
    updateActiveCart,
    applyStkConfirmed,
  ]);

  // Direct till pay: register buygoods await only when admin-configured surfaces are active.
  // Default = checkout/pay drawer. Optional = open cart tab, or M-Pesa tender selected.
  // In-flight POSTs still apply if the amount/phone is still desired after effect cleanup
  // (avoids lost listens from Strict Mode / rapid cart updates).
  const tillListenCheckout = tillListenSettings.checkout;
  const tillListenOpenCart = tillListenSettings.openCart;
  const tillListenMpesa = tillListenSettings.mpesaSelected;
  const [tillListenRetryTick, setTillListenRetryTick] = useState(0);
  useEffect(() => {
    const hasOpenCartTotal = lines.length > 0 && grandTotal > 0;
    const listen = shouldListenOnPos(
      {
        checkout: tillListenCheckout,
        openCart: tillListenOpenCart,
        mpesaSelected: tillListenMpesa,
        storefront: true,
      },
      {
        checkoutDrawerOpen,
        hasOpenCartTotal,
        mpesaSelected: !splitPay && payMethod === "mpesa_manual",
      },
    );
    const inStoreCheckout =
      online &&
      !splitPay &&
      payMethod !== "remote_bill" &&
      hasOpenCartTotal &&
      listen;

    const phone = isStkPhoneValid(stkAreaCode, stkPhone)
      ? buildStkPhoneNumber(stkAreaCode, stkPhone)
      : "";
    // Per tab: two tabs with the same total are two listens, not one.
    const awaitKey = inStoreCheckout
      ? `${roundKesWhole(payableTotal).toFixed(2)}|${phone}|${activeCartId}`
      : "";
    tillListenDesiredRef.current = {
      listen: inStoreCheckout,
      key: awaitKey,
    };

    if (!inStoreCheckout) {
      tillAwaitKeyRef.current = null;
      if (
        stkPushStatus === "awaiting_till" &&
        stkPushCheckoutId?.startsWith("till-await-")
      ) {
        updateActiveCart({
          stkPushStatus: "idle",
          stkPushCheckoutId: "",
          stkPushError: "",
          stkLockedAmount: null,
        });
      }
      return;
    }
    if (
      stkPushStatus === "sending" ||
      stkPushStatus === "confirmed" ||
      (stkPushStatus === "sent" &&
        !!stkPushCheckoutId &&
        !stkPushCheckoutId.startsWith("till-await-"))
    ) {
      return;
    }

    // Already listening for this amount/phone — do not re-POST.
    if (
      tillAwaitKeyRef.current === awaitKey &&
      stkPushStatus === "awaiting_till" &&
      stkPushCheckoutId?.startsWith("till-await-")
    ) {
      return;
    }

    // Soft-fail backoff marker (same key, not yet awaiting).
    if (
      tillAwaitKeyRef.current === awaitKey &&
      stkPushStatus !== "awaiting_till"
    ) {
      return;
    }

    const registeringCartId = activeCartId;
    const registeringAmount = roundKesWhole(payableTotal);
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const { nextIdempotencyKey } = await import("@/lib/idempotency-key");
          const { registerPosTillAwait } = await import("@/lib/api");
          const result = await registerPosTillAwait(
            {
              amount: roundKesWhole(payableTotal),
              phoneNumber: phone || null,
              // "Listen on open tabs": this tab gets its own await, so the tabs behind it
              // keep theirs. Tabs that were sold or removed are named by omission and
              // the server closes their awaits.
              ...(tillListenOpenCart
                ? {
                    slot: activeCartId,
                    liveSlots: [
                      activeCartId,
                      ...cartsRef.current
                        .filter(
                          (c) => c.id !== activeCartId && isCartAwaitingTill(c),
                        )
                        .map((c) => c.id),
                    ],
                  }
                : {}),
            },
            nextIdempotencyKey(),
          );
          const desired = tillListenDesiredRef.current;
          if (!desired.listen || desired.key !== awaitKey) {
            // The cashier moved to another tab before this answered. The server opened
            // the await for the tab that asked, so that tab must hold its id, or a
            // payment would settle an await no tab is watching.
            const checkoutId = result.checkoutRequestId;
            if (
              tillListenOpenCart &&
              result.accepted &&
              checkoutId &&
              activeCartIdLiveRef.current !== registeringCartId
            ) {
              updateCartById(registeringCartId, (prev) =>
                prev.stkPushStatus === "idle" ||
                prev.stkPushStatus === "awaiting_till"
                  ? {
                      ...prev,
                      stkPushStatus: "awaiting_till",
                      stkPushCheckoutId: checkoutId,
                      stkPushError: "",
                      stkLockedAmount: registeringAmount,
                    }
                  : prev,
              );
            }
            return;
          }
          if (!result.accepted || !result.checkoutRequestId) {
            tillAwaitKeyRef.current = awaitKey;
            window.setTimeout(() => {
              if (
                tillListenDesiredRef.current.key === awaitKey &&
                tillAwaitKeyRef.current === awaitKey
              ) {
                tillAwaitKeyRef.current = null;
                setTillListenRetryTick((n) => n + 1);
              }
            }, 15_000);
            return;
          }
          tillAwaitKeyRef.current = awaitKey;
          const acceptedCheckoutId = result.checkoutRequestId;
          // Never over a payment that was confirmed (or a prompt sent) while this was
          // in flight: that would wipe the receipt.
          updateActiveCart((prev) =>
            prev.stkPushStatus === "confirmed" ||
            prev.stkPushStatus === "sending" ||
            (prev.stkPushStatus === "sent" &&
              !prev.stkPushCheckoutId?.startsWith("till-await-"))
              ? prev
              : {
                  ...prev,
                  stkPushStatus: "awaiting_till",
                  stkPushCheckoutId: acceptedCheckoutId,
                  stkPushError: "",
                  mpesaRef: "",
                  stkLockedAmount: registeringAmount,
                },
          );
        } catch {
          /* STK path still available; webhook await is best-effort */
          tillAwaitKeyRef.current = awaitKey;
          window.setTimeout(() => {
            if (
              tillListenDesiredRef.current.key === awaitKey &&
              tillAwaitKeyRef.current === awaitKey
            ) {
              tillAwaitKeyRef.current = null;
              setTillListenRetryTick((n) => n + 1);
            }
          }, 8_000);
        }
      })();
    }, 400);
    return () => {
      window.clearTimeout(timer);
    };
  }, [
    online,
    splitPay,
    payMethod,
    lines.length,
    grandTotal,
    payableTotal,
    stkAreaCode,
    stkPhone,
    stkPushStatus,
    stkPushCheckoutId,
    updateActiveCart,
    tillListenCheckout,
    tillListenOpenCart,
    tillListenMpesa,
    checkoutDrawerOpen,
    tillListenRetryTick,
    activeCartId,
    updateCartById,
  ]);

  // "Listen on open tabs": tabs behind the active one keep their own await on the server.
  // Check on them here; the active tab is polled above. A background await that lapses is
  // simply dropped: the tab listens again the next time it is opened.
  // Not gated on the setting: if it is switched off mid-session, the awaits already open
  // behind the active tab can still be paid until the server closes them.
  const backgroundAwaitKeys = useMemo(
    () =>
      carts
        .filter((c) => c.id !== activeCartId && isCartAwaitingTill(c))
        .map((c) => `${c.id} ${c.stkPushCheckoutId}`)
        .join("|"),
    [carts, activeCartId],
  );
  useEffect(() => {
    if (!backgroundAwaitKeys || !online) {
      return;
    }
    const targets = backgroundAwaitKeys.split("|").map((pair) => {
      const [cartId, checkoutId] = pair.split(" ");
      return { cartId, checkoutId };
    });
    let cancelled = false;
    let busy = false;
    const poll = async () => {
      if (busy) {
        return;
      }
      busy = true;
      try {
        for (const { cartId, checkoutId } of targets) {
          if (cancelled) {
            return;
          }
          try {
            const status = await fetchPosStkPushStatus(checkoutId);
            if (cancelled) {
              return;
            }
            const receipt = status.gatewayTransactionId?.trim();
            if (status.success && receipt) {
              const paid =
                status.amount != null && status.amount !== ""
                  ? Number(status.amount)
                  : null;
              applyBackgroundTillPaid(
                cartId,
                checkoutId,
                receipt,
                paid != null && Number.isFinite(paid) ? paid : null,
              );
            } else if (status.failed) {
              updateCartById(cartId, (prev) =>
                prev.stkPushCheckoutId === checkoutId
                  ? {
                      ...prev,
                      stkPushStatus: "idle",
                      stkPushCheckoutId: "",
                      stkPushError: "",
                      stkLockedAmount: null,
                    }
                  : prev,
              );
            }
          } catch {
            /* keep polling */
          }
        }
      } finally {
        busy = false;
      }
    };
    const interval = setInterval(() => void poll(), 5000);
    void poll();
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [backgroundAwaitKeys, online, applyBackgroundTillPaid, updateCartById]);

  const onRetryOutbox = useCallback(async () => {
    if (!online) {
      setError("Go online to sync queued sales.");
      return;
    }
    setError("");
    setOutboxBusy(true);
    try {
      const r = await flushSaleOutbox();
      await refreshOutbox();
      if (r.status === "blocked") {
        setError(r.message);
      }
    } finally {
      setOutboxBusy(false);
    }
  }, [online, refreshOutbox]);

  const shiftsDisabled = isShiftsDisabled(featureFlags);
  // Pharmacy shops: keep the list of medicines that need the pharmacist, for offline refusals.
  const pharmacyBusinessId = isPharmacyBusiness(business) ? (business?.id ?? "") : "";
  useEffect(() => {
    if (!pharmacyBusinessId) return;
    void refreshCounterOnlyItemIds(pharmacyBusinessId);
    const onOnline = () => void refreshCounterOnlyItemIds(pharmacyBusinessId);
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [pharmacyBusinessId]);

  /** A sale waiting on the dispensing dialog; `opts` are replayed with the details added. */
  const [dispensingPrompt, setDispensingPrompt] = useState<{
    hint: DispensingHint;
    itemIds: string[];
    /** Quantity of each item in the sale, so a pharmacist approves the amount as well as the medicine. */
    quantities: Record<string, number>;
    /** Set when the till is offline: what it already knows about the medicines in the cart. */
    offlineCheck?: ReturnType<typeof offlineDispensingCheck>;
    /** What was typed on a previous attempt, to save re-entering it after a failed charge. */
    initial?: SaleDispensingPayload | null;
    opts: Omit<SaleCompletionOpts, "dispensing">;
  } | null>(null);
  /** Dispensing typed for a cart, kept across a failed charge until it is used or goes stale. */
  const heldDispensingRef = useRef<HeldDispensing | null>(null);
  /** Latest `onComplete`, so a sale paused for the open-shift dialog resumes with fresh state. */
  const onCompleteRef = useRef<((opts?: SaleCompletionOpts) => Promise<void>) | null>(null);

  const onComplete = useCallback(async (opts?: SaleCompletionOpts) => {
    const bid = branchId.trim();
    if (!bid) {
      setError("Choose a branch.");
      setNotice("");
      return;
    }
    const scopeBranch = cartScopeBranchIdRef.current;
    if (scopeBranch && scopeBranch !== bid && !opts?.skipBranchConfirm) {
      const scopeName =
        branches.find((b) => b.id === scopeBranch)?.name?.trim() ?? scopeBranch;
      const currentName =
        branches.find((b) => b.id === bid)?.name?.trim() ?? bid;
      showThemedConfirmToast({
        id: "cashier-complete-branch-mismatch",
        title: "Complete at current branch?",
        description: `This cart was started at ${scopeName} but the current branch is ${currentName}. Complete the sale at ${currentName} anyway?`,
        confirmLabel: "Complete anyway",
        confirmVariant: "default",
        onConfirm: () => {
          void onComplete({ skipBranchConfirm: true });
        },
      });
      return;
    }
    if (lines.length === 0) {
      setError("Add at least one line.");
      setNotice("");
      return;
    }
    const belowCostLines = lines.filter(
      (line) =>
        !isAirtimeCartLine(line) &&
        isSellBelowCost(line.unitPrice, line.item.buyingPrice, {
          clearance: line.item.isClearance === true,
        }),
    );
    if (belowCostLines.length > 0 && marginGuardMode !== "warn") {
      if (marginGuardMode === "hard") {
        setError(
          belowCostLines.length === 1
            ? "Selling below cost is blocked for this item. Raise the price or remove it."
            : `${belowCostLines.length} lines are below cost — selling below cost is blocked.`,
        );
        setNotice("");
        return;
      }
      // approve mode
      if (!canApproveBelowCost) {
        setError(
          "Below-cost sale needs manager approval (sell-price permission).",
        );
        setNotice("");
        return;
      }
      if (!opts?.skipBelowCostConfirm) {
        showThemedConfirmToast({
          id: "cashier-complete-below-cost",
          title: "Sell below cost?",
          description:
            belowCostLines.length === 1
              ? "1 line is priced below catalog cost. Confirm to complete this sale."
              : `${belowCostLines.length} lines are priced below catalog cost. Confirm to complete this sale.`,
          confirmLabel: "Approve & complete",
          confirmVariant: "default",
          onConfirm: () => {
            void onComplete({
              skipBranchConfirm: true,
              skipBelowCostConfirm: true,
            });
          },
        });
        return;
      }
    }
    const payloadLines: PostSalePayload["lines"] = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]!;
      const q = parseQty(line.quantity);
      const p = parseMoney(line.unitPrice);
      if (p == null || q == null) {
        setError("Each line needs a positive quantity and valid unit price.");
        setNotice("");
        return;
      }
      if (p < 0) {
        setError("Unit price cannot be negative.");
        setNotice("");
        return;
      }
      if (isAirtimeCartLine(line)) {
        const phone = (line.airtimePhone || line.item.sku || "").trim();
        if (!phone) {
          setError(`Line ${i + 1} (${line.label}): airtime is missing a phone number.`);
          setNotice("");
          return;
        }
        payloadLines.push({
          kind: "AIRTIME",
          quantity: 1,
          unitPrice: p,
          label: line.label,
          airtimePhone: phone,
          airtimeNetwork: line.airtimeNetwork || line.airtimeNetworkLabel,
        });
        continue;
      }
      const weighed = line.item?.isWeighed === true;
      if (!weighed && Math.abs(q - Math.round(q)) > 1e-9) {
        setError(
          `Line ${i + 1} (${line.label}): non-weighed items must have a whole-number quantity.`,
        );
        setNotice("");
        return;
      }
      const qtyOut = weighed
        ? Number(q.toFixed(WEIGHTED_QTY_DECIMALS))
        : Math.round(q);
      if (weighed && qtyOut <= 0) {
        setError(
          `Line ${i + 1} (${line.label}): weight must be at least 0.001 kg.`,
        );
        setNotice("");
        return;
      }
      payloadLines.push({
        itemId: line.itemId,
        quantity: qtyOut,
        unitPrice: p,
      });
    }
    // A failed charge keeps the dispensing details for this same cart, so the cashier does not
    // have to walk the pharmacist through it again. A changed cart, or a stale approval, falls
    // back to the dialog (which is prefilled from the same record).
    const fingerprint = saleFingerprint(payloadLines);
    const held = heldDispensingRef.current;
    const heldForCart =
      held && held.cartId === activeCartId && Date.now() - held.at < DISPENSING_HOLD_MS
        ? held
        : null;
    // What to fill the dialog with. A cart that has changed since still gets its prescriber
    // and patient back, but not the approval: that was for the old quantities.
    // A different patient linked at the cart means this is a different sale now. No cart
    // patient means the dialog itself may have linked one, so the held details still stand.
    const cartPatient = tillStore.patient();
    const patientUnchanged =
      !cartPatient || heldForCart?.dispensing.patientId === cartPatient.id;
    let initialForPrompt: SaleDispensingPayload | null = null;
    if (heldForCart) {
      initialForPrompt = { ...heldForCart.dispensing };
      if (
        heldForCart.fingerprint !== fingerprint ||
        !patientUnchanged ||
        Date.now() - heldForCart.at > APPROVAL_REUSE_MS
      ) {
        delete initialForPrompt.approvalId;
      }
    }
    // Only an unchanged cart can go straight back to the server without reopening the dialog.
    const heldForSale =
      heldForCart && heldForCart.fingerprint === fingerprint && patientUnchanged
        ? initialForPrompt
        : null;
    const saleOpts: SaleCompletionOpts | undefined = heldForSale
      ? { ...opts, dispensing: heldForSale }
      : opts;
    if (grandTotal <= 0) {
      setError("Grand total must be positive.");
      setNotice("");
      return;
    }

    // ── Remote / delivery bill: create grocery invoice + SMS + STK ──
    if (payMethod === "remote_bill") {
      if (lines.some(isAirtimeCartLine)) {
        setError("Airtime cannot go on a remote bill — complete it at the till with the sale.");
        setNotice("");
        return;
      }
      if (typeof navigator !== "undefined" && !isApiReachable()) {
        setError("Sending a remote bill requires an online connection.");
        setNotice("");
        return;
      }
      const phone = billPhone.trim();
      if (phone && !isValidCustomerPhone(phone)) {
        setError(
          customerPhoneValidationMessage(phone) ??
            "Enter a valid phone to prompt M-Pesa, or leave it blank.",
        );
        setNotice("");
        return;
      }
      if (activeCart.groceryInvoiceId) {
        setError("This cart is already a grocery invoice — pay it normally.");
        setNotice("");
        return;
      }
      setLoading(true);
      setError("");
      setNotice("");
      const soldCartId = activeCartId;
      try {
        const invoice = await createGroceryInvoice({
          branchId: bid,
          lines: payloadLines.flatMap((l) =>
            l.itemId
              ? [
                  {
                    itemId: l.itemId,
                    quantity: Number(l.quantity),
                    unitPrice: Number(l.unitPrice),
                  },
                ]
              : [],
          ),
          remote: true,
          notes:
            billLabel.trim() ||
            selectedCustomer?.name?.trim() ||
            undefined,
          customerPhone: phone || undefined,
          customerId: selectedCustomer?.id,
        });
        recordSaleLines(
          business?.id ?? null,
          lines.map((line) => ({
            item: line.item,
            qty: parseQty(line.quantity) ?? 1,
          })),
        );
        refreshTopProducts();
        const namedLines = (invoice.lines ?? []).map((line) => ({
          ...line,
          itemName:
            line.itemName?.trim() ||
            lines.find((row) => row.itemId === line.itemId)?.label?.trim() ||
            "Item",
        }));
        const slipLines =
          namedLines.length > 0
            ? namedLines
            : lines.map((line, index) => {
                const qty = Number(line.quantity) || 0;
                const unit = Number(line.unitPrice) || 0;
                return {
                  id: line.key,
                  itemId: line.itemId,
                  itemName: line.label?.trim() || "Item",
                  lineIndex: index,
                  quantity: qty,
                  unitName: "",
                  unitPrice: unit,
                  lineTotal: Math.round(qty * unit * 100) / 100,
                };
              });
        const customerName =
          invoice.notes?.trim() ||
          billLabel.trim() ||
          selectedCustomer?.name?.trim() ||
          null;
        const customerPhone = invoice.customerPhone?.trim() || phone || null;
        const receiptBranch = branches.find((b) => b.id === bid);
        const receiptCurrency = business?.currency?.trim() || "KES";
        const billGrand = Number(invoice.grandTotal) || grandTotal;
        const billSale: SaleRecord = {
          id: invoice.id,
          branchId: bid,
          shiftId: "",
          status: invoice.status,
          grandTotal: billGrand,
          refundedTotal: 0,
          journalEntryId: "",
          payments: [{ method: "unpaid", amount: billGrand, reference: null }],
          items: [],
          soldByName: me?.name?.trim() ?? null,
        };
        const billReceipt = buildPosReceiptSnapshot({
          businessName: business?.name?.trim() || "Store",
          logoUrl: business?.branding?.logoUrl ?? null,
          branchName: receiptBranch?.name?.trim() ?? "",
          branchAddress: receiptBranch?.address?.trim() || null,
          branchPhone: receiptBranch?.receipt?.phone ?? null,
          branchEmail: receiptBranch?.receipt?.email ?? null,
          branchWebsite: resolveReceiptWebsite(
            receiptBranch?.receipt?.website,
            business?.primaryDomain,
          ),
          tillNumber: receiptBranch?.receipt?.tillNumber ?? null,
          branchReceiptMessage: receiptBranch?.receipt?.footerNote ?? null,
          ...receiptPrintOptions(receiptBranch?.receipt),
          servedByName: me?.name?.trim() || invoice.createdByName?.trim() || null,
          currency: receiptCurrency,
          cartLines: lines,
          sale: billSale,
          customerName,
          customerPhone,
          clientSoldAt: invoice.createdAt,
          returnsNote: "Pay on delivery. Scan the barcode to settle.",
          unpaidBillBarcode: invoice.barcodeCode,
        });
        const billSlip = groceryInvoiceReceiptFromResponse({
          kind: "bill",
          businessName: business?.name?.trim() || "Store",
          branchName: receiptBranch?.name?.trim() || null,
          createdByName: me?.name?.trim() || invoice.createdByName,
          currency: receiptCurrency,
          customerName,
          customerPhone,
          invoice: { ...invoice, lines: slipLines },
        });
        clearCartAfterSale(soldCartId);
        setPendingSalesRefreshKey((k) => k + 1);
        setInvoiceRefreshKey((k) => k + 1);
        const printed = await printGroceryInvoiceReceipt(
          billSlip,
          undefined,
          {
            cupsName: receiptBranch?.receipt?.printerCupsName ?? null,
            branchId: bid,
          },
          { quiet: true },
        ).catch(() => false);
        const stkOk =
          String(invoice.lastStkStatus ?? "").toUpperCase() === "PENDING";
        const who = customerName || customerPhone || "no name";
        setNotice(
          stkOk
            ? `Bill ${invoice.barcodeCode} is out unpaid — listening on ${invoice.customerPhone}. Clear it from Bills when it pays.`
            : `Bill ${invoice.barcodeCode} is out unpaid for ${who}. The shift stays open until it is cash, M-Pesa, or returned.`,
        );
        if (printed) {
          dismissCompletedSaleUi();
          setCheckoutCompletedKey((key) => key + 1);
          setBillsOpen(true);
        } else {
          setLastSale(billSale);
          setLastReceipt(billReceipt);
          setLastSaleCustomerName(customerName);
        }
      } catch (e) {
        setError(
          e instanceof Error ? e.message : "Could not send remote bill.",
        );
      } finally {
        setLoading(false);
      }
      return;
    }

    const offlineEarly = !isApiReachable();
    const splitTabDue = splitPay
      ? settleSplitTender({
          total: grandTotal,
          wallet: parseMoney(walletSplitStr) ?? 0,
          cash: parseMoney(cashSplitStr) ?? 0,
          mpesa: parseMoney(mpesaSplitStr) ?? 0,
          tab: parseMoney(tabSplitStr) ?? 0,
        }).tab
      : 0;
    if (
      offlineEarly &&
      (payMethodNeedsCustomer(payMethod) ||
        creditChangeToWallet ||
        (splitPay &&
          ((parseMoney(walletSplitStr) ?? 0) > 0 || splitTabDue > 0.001)))
    ) {
      setError(
        "Store wallet, loyalty redemption, and customer tab require an online connection.",
      );
      setNotice("");
      return;
    }
    let linkedCustomer = selectedCustomer;
    if (
      (!splitPay && payMethodNeedsCustomer(payMethod)) ||
      creditChangeToWallet ||
      (splitPay &&
        ((parseMoney(walletSplitStr) ?? 0) > 0 || splitTabDue > 0.001))
    ) {
      // Prefer an already-selected customer; otherwise find-or-create from the phone field.
      if (
        !linkedCustomer &&
        (payMethod === "customer_credit" ||
          creditChangeToWallet ||
          (splitPay &&
            ((parseMoney(walletSplitStr) ?? 0) > 0 || splitTabDue > 0.001)))
      ) {
        const msisdn = toKenyanMsisdn254(customerPhoneQuery);
        if (msisdn && online) {
          const ensured = await ensureCustomerForStkPhone(msisdn);
          if (ensured) {
            linkedCustomer = ensured;
            updateActiveCart({ selectedCustomer: ensured });
          }
        }
      }

      if (
        !linkedCustomer &&
        (payMethod === "customer_credit" || creditChangeToWallet)
      ) {
        const phoneErr = customerPhoneValidationMessage(customerPhoneQuery);
        if (phoneErr) {
          setError(phoneErr);
          setNotice("");
          return;
        }
      }
      if (!linkedCustomer) {
        setError(
          creditChangeToWallet
            ? "Find and select a customer to credit change to their wallet."
            : "Find and select a customer for this payment type.",
        );
        setNotice("");
        return;
      }
      if (
        payMethod === "customer_credit" &&
        customerTabSuspended(linkedCustomer)
      ) {
        setError("This customer's tab is suspended. They cannot take more credit.");
        setNotice("");
        return;
      }
    }

    // M-Pesa: finish silent phone→customer link if background resolve is still pending.
    if (
      !splitPay &&
      isStkTender(payMethod) &&
      !linkedCustomer &&
      online &&
      isStkPhoneValid(stkAreaCode, stkPhone)
    ) {
      const phone254 = buildStkPhoneNumber(stkAreaCode, stkPhone);
      linkedCustomer = await ensureCustomerForStkPhone(phone254);
      if (linkedCustomer) {
        lastStkLinkedPhoneRef.current = phone254;
        updateActiveCart({ selectedCustomer: linkedCustomer });
      }
    }

    // Verified M-Pesa amount wins. Allow small under/over vs cart (±1) and treat
    // excess as change; only block when the cart is meaningfully higher than paid.
    let mpesaPaymentAmount: number | null = null;
    if (
      !splitPay &&
      isStkTender(payMethod) &&
      stkPushStatus === "confirmed" &&
      stkLockedAmount != null &&
      stkLockedAmount > 0
    ) {
      const paid = roundMoney2(stkLockedAmount);
      if (paid + 1 < grandTotal) {
        setError(
          `M-Pesa paid ${paid.toFixed(2)} but cart is ${grandTotal.toFixed(2)}. Remove items to match, or start a new sale.`,
        );
        setNotice("");
        return;
      }
      // Cover the cart when paid is within tolerance under; keep overpay when paid is higher.
      mpesaPaymentAmount = roundMoney2(Math.max(paid, grandTotal));
    }

    let cashTendered: number | null = null;
    if (!splitPay && payMethod === "cash") {
      const raw = cashTenderStr.trim();
      const tender = parseMoney(raw);
      if (tender == null) {
        setError("Enter the amount received from the customer.");
        setNotice("");
        return;
      }
      if (tender < grandTotal) {
        setError(
          `Amount received (${tender.toFixed(2)}) is less than the total (${grandTotal.toFixed(2)}).`,
        );
        setNotice("");
        return;
      }
      if (creditChangeToWallet && tender <= grandTotal) {
        setError("Credit to wallet needs change — receive more than the total.");
        setNotice("");
        return;
      }
      cashTendered = tender;
    }
    const splitSettlement = splitPay
      ? settleSplitTender({
          total: grandTotal,
          wallet: parseMoney(walletSplitStr) ?? 0,
          cash: parseMoney(cashSplitStr) ?? 0,
          mpesa: parseMoney(mpesaSplitStr) ?? 0,
          tab: parseMoney(tabSplitStr) ?? 0,
        })
      : null;
    if (splitPay && splitSettlement) {
      const w = splitSettlement.wallet;
      const collected = roundMoney2(
        splitSettlement.wallet +
          splitSettlement.cashApplied +
          splitSettlement.mpesa,
      );
      if (
        w <= 0 &&
        splitSettlement.cashTendered <= 0 &&
        splitSettlement.mpesa <= 0 &&
        splitSettlement.tab <= 0
      ) {
        setError("Enter at least one split amount.");
        setNotice("");
        return;
      }
      if (w > 0 && !linkedCustomer) {
        setError("Find and select a customer to apply wallet.");
        setNotice("");
        return;
      }
      if (w > 0 && linkedCustomer) {
        const bal = Number(linkedCustomer.credit.walletBalance);
        if (Number.isFinite(bal) && w > bal + 0.001) {
          setError(
            `Wallet amount (${w.toFixed(2)}) exceeds balance (${bal.toFixed(2)}).`,
          );
          setNotice("");
          return;
        }
      }
      const typedTab = parseMoney(tabSplitStr) ?? 0;
      const nonCash = roundMoney2(
        splitSettlement.wallet + splitSettlement.mpesa + typedTab,
      );
      if (nonCash > grandTotal + 0.001) {
        setError(
          `M-Pesa, wallet, and tab (${nonCash.toFixed(2)}) are more than the total (${grandTotal.toFixed(2)}).`,
        );
        setNotice("");
        return;
      }
      if (splitSettlement.overBy > 0.001) {
        setError(
          "Those amounts already cover the total. Take the extra cash back, or clear it.",
        );
        setNotice("");
        return;
      }
      if (splitSettlement.tab > 0.001 && !linkedCustomer) {
        setError(
          `Split amounts (${collected.toFixed(2)}) must equal cart total (${grandTotal.toFixed(2)}). Select a customer to charge the rest to their tab.`,
        );
        setNotice("");
        return;
      }
      if (
        splitSettlement.tab > 0.001 &&
        linkedCustomer &&
        customerTabSuspended(linkedCustomer)
      ) {
        setError(
          "This customer's tab is suspended. Cover the full amount without putting the rest on tab.",
        );
        setNotice("");
        return;
      }
      if (splitSettlement.change > 0.001) {
        cashTendered = splitSettlement.cashTendered;
      }
    }

    const payments: PostSalePayload["payments"] = [];
    if (splitPay && splitSettlement) {
      if (splitSettlement.wallet > 0) {
        payments.push({ method: "customer_wallet", amount: splitSettlement.wallet });
      }
      if (splitSettlement.cashApplied > 0) {
        payments.push({ method: "cash", amount: splitSettlement.cashApplied });
      }
      if (splitSettlement.mpesa > 0) {
        payments.push({
          method: "mpesa_manual",
          amount: splitSettlement.mpesa,
          reference: mpesaCodeForPayment(splitMpesaRef),
        });
      }
      if (splitSettlement.tab > 0.001 && linkedCustomer) {
        payments.push({ method: "customer_credit", amount: splitSettlement.tab });
      }
    } else if (
      creditChangeToWallet &&
      payMethod === "cash" &&
      cashTendered != null
    ) {
      payments.push({ method: "cash", amount: cashTendered });
    } else {
      const saleMethod: SalePaymentMethod = isStkTender(payMethod)
        ? "mpesa_manual"
        : (payMethod as SalePaymentMethod);
      payments.push({
        method: saleMethod,
        amount: mpesaPaymentAmount ?? payableTotal,
        reference: isStkTender(payMethod)
          ? mpesaCodeForPayment(mpesaRef, {
              verified: stkPushStatus === "confirmed",
            })
          : null,
      });
    }

    const idem = nextIdempotencyKey();
    const salePayload: PostSalePayload = {
      branchId: bid,
      ...saleCustomerIdPatch(linkedCustomer),
      lines: payloadLines,
      payments,
      clientSoldAt: new Date().toISOString(),
      // Only persist physical change when we are giving cash back (not wallet credit).
      ...(cashTendered != null && !creditChangeToWallet
        ? { cashReceived: cashTendered }
        : {}),
      // Admin override: force this sale through even when stock is short.
      ...(opts?.allowOutOfStock ? { allowOutOfStock: true } : {}),
      ...(saleOpts?.dispensing ? { dispensing: saleOpts.dispensing } : {}),
    };

    const linesSnapshot = lines.map((line) => ({
      item: line.item,
      qty: parseQty(line.quantity) ?? 1,
    }));
    const receiptCartLines = [...lines];
    const receiptCustomerName = linkedCustomer?.name?.trim() || null;
    const receiptCustomerPhone =
      customerPrimaryPhone(linkedCustomer?.phones) ||
      (isValidCustomerPhone(customerPhoneQuery)
        ? customerPhoneQuery.trim()
        : "") ||
      (isStkPhoneValid(stkAreaCode, stkPhone)
        ? buildStkPhoneNumber(stkAreaCode, stkPhone)
        : "") ||
      null;
    const receiptBranch = branches.find((b) => b.id === bid);
    const receiptBranchName = receiptBranch?.name?.trim() ?? "";
    const receiptCurrency = business?.currency?.trim() || "KES";
    const receiptBusinessName = business?.name?.trim() || "Store";
    const soldCartId = activeCartId;

    const recordTopSellers = (saleId?: string | null) => {
      recordSaleLines(
        business?.id ?? null,
        linesSnapshot.filter((row) => !row.item.id.startsWith("airtime:")),
      );
      refreshTopProducts();
      // Today's tally on this till, and the short note above the basket. Online or queued, it was sold here.
      const startedAt = basketStartedAt.current.get(soldCartId);
      basketStartedAt.current.delete(soldCartId);
      recordWork({
        desk: "till",
        businessId: business?.id ?? "",
        branchId: bid,
        key: idem,
        refId: saleId ?? null,
        amount: payableTotal,
        durationMs: startedAt != null ? Date.now() - startedAt : null,
      });
    };

    setError("");
    setNotice("");

    // Queueing is safe for a gated medicine only when the person at the till may dispense and
    // has already given the details; a PIN approval is short-lived and may not survive a replay.
    const mustNotQueueForDispensing = () =>
      !(saleOpts?.dispensing && !saleOpts.dispensing.approvalId) &&
      cartHasCounterOnlyItem(
        business?.id ?? null,
        payloadLines.map((l) => l.itemId?.trim() ?? "").filter((id) => id !== ""),
      );

    const offlineNow = !isApiReachable();
    if (offlineNow) {
      if (lines.some(isAirtimeCartLine)) {
        setError("Airtime needs a live connection so the wallet can fund the telco.");
        return;
      }
      if (activeCart.groceryInvoiceId) {
        setError("Grocery invoice payment requires a network connection.");
        return;
      }
      if (payMethodNeedsCustomer(payMethod)) {
        setError(
          "Store wallet, loyalty redemption, and customer tab sales cannot be queued offline.",
        );
        return;
      }
      if (!isSaleOutboxSupported()) {
        setError(
          "This browser cannot queue offline sales (IndexedDB unavailable).",
        );
        return;
      }
      // A medicine that needs the pharmacist cannot be queued: the server would refuse the
      // sale on replay, after the medicine has already left the shop.
      if (mustNotQueueForDispensing()) {
        // Someone who may dispense can still record the prescription offline: the till already
        // knows each medicine's class. A cashier cannot, because a pharmacist's PIN needs the server.
        const offlineCheck = saleOpts?.dispensing
          ? null
          : offlineDispensingCheck(
              lines
                .filter((l) => !!l.itemId)
                .map((l) => ({ itemId: l.itemId, name: l.label })),
              tillStore.get,
              tillStore.mayDispense(),
            );
        if (offlineCheck && !offlineCheck.blocked) {
          setError("");
          setDispensingPrompt({
            hint: "record",
            itemIds: offlineCheck.lines.map((l) => l.itemId),
            quantities: payloadLines.reduce<Record<string, number>>((acc, l) => {
              const id = l.itemId?.trim() ?? "";
              const q = Number(l.quantity);
              if (id !== "" && Number.isFinite(q) && q > 0) acc[id] = (acc[id] ?? 0) + q;
              return acc;
            }, {}),
            offlineCheck,
            initial: initialForPrompt,
            opts: opts ?? {},
          });
          return;
        }
        setError(OFFLINE_DISPENSING_MESSAGE);
        return;
      }
      setLoading(true);
      try {
        const completeBody = {
          payments,
          ...saleCustomerIdPatch(linkedCustomer),
          clientSoldAt: salePayload.clientSoldAt,
          expectedVersion: activeCart.version,
          ...(saleOpts?.dispensing ? { dispensing: saleOpts.dispensing } : {}),
        };

        const draftId = activeCart.draftId;
        const ticketNum = activeCart.ticketNumber;
        // Patient name and phone are never written to the offline queue.
        if (
          posDraftPersistence &&
          draftId &&
          posDraftOfflineMirror &&
          isPosDraftStoreSupported()
        ) {
          await enqueuePendingDraftComplete(idem, draftId, withoutPatientDetails(completeBody));
        } else {
          await enqueuePendingSale(idem, withoutPatientDetails(salePayload));
        }

        recordTopSellers();
        clearCartAfterSale(soldCartId);
        setVoidNotes("");
        if (payments.some((p) => p.method === "cash" && Number(p.amount) > 0)) {
          void kickCashDrawer(
            {
              cupsName: receiptBranch?.receipt?.printerCupsName ?? null,
              branchId: bid,
            },
            { reason: "CASH_SALE" },
          );
        }
        await refreshOutbox();
        setPendingSalesRefreshKey((k) => k + 1);
        setNotice(
          draftId && posDraftOfflineMirror
            ? `Offline: sale #${ticketNum ?? "…"} queued — it will finalize when you are back online with an open shift.`
            : `Offline: sale queued on this device with idempotency key ${idem.slice(0, 12)}… It will post when you are online with an open shift.`,
        );
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not queue sale.");
      } finally {
        setLoading(false);
      }
      return;
    }

    setLoading(true);
    // A missing shift or an unregistered till is something to fix on the spot, not a dead end:
    // explain it in a dialog, then pick this sale back up where it left off.
    const holdForSetup = (gap: SetupRequiredDetail) => {
      pauseForSetup(gap, {
        action: "completing the sale",
        tried: saleOpts?.setupTried,
        resume: (tried) =>
          void onCompleteRef.current?.({ ...saleOpts, setupTried: tried }),
        onBlocked: setError,
      });
    };
    // With shifts switched off the server opens a hidden one on the first sale, so there is
    // nothing to check or ask for here.
    if (!shiftsDisabled) {
      try {
        await fetchCurrentShift(bid, { toast: false });
      } catch (e) {
        setLoading(false);
        const gap = setupGapFromShiftProbe(e);
        if (gap) {
          setError("");
          holdForSetup(gap);
        } else {
          setError(e instanceof Error ? e.message : "No open shift.");
        }
        return;
      }
    }

    try {
      // ── Grocery invoice payment path ─────────────────────────────────
      if (activeCart.groceryInvoiceId) {
        if (lines.some(isAirtimeCartLine)) {
          setLoading(false);
          setError(
            "Airtime cannot ride on a grocery invoice. Complete the invoice first, then sell airtime on a new sale.",
          );
          return;
        }
        if (creditChangeToWallet) {
          setLoading(false);
          setError(
            "Grocery invoices cannot credit change to wallet — give cash change instead.",
          );
          return;
        }
        const walletPart = splitPay ? (parseMoney(walletSplitStr) ?? 0) : 0;
        if (walletPart > 0) {
          setLoading(false);
          setError(
            "Grocery invoices can only be paid with cash, M-Pesa, credit, or split (no wallet).",
          );
          return;
        }
        const allowedMethods = new Set([
          "cash",
          "mpesa_manual",
          "kiosk_pay",
          "customer_credit",
        ]);
        const isAllowedMethod = splitPay || allowedMethods.has(payMethod);
        if (!isAllowedMethod) {
          setLoading(false);
          setError(
            "Grocery invoices can only be paid with cash, M-Pesa, credit, or split.",
          );
          return;
        }

        const groceryPayMethod =
          payMethod === "customer_credit"
            ? ("customer_credit" as const)
            : isStkTender(payMethod)
              ? ("mpesa_manual" as const)
              : ("cash" as const);

        const hasInvoiceMarks = lines.some((l) => l.fromGroceryInvoice);
        // If draft sync stripped markers, sending every cart line as
        // additionalLines would double the invoice on the server.
        if (
          !hasInvoiceMarks &&
          lines.length > 0 &&
          typeof activeCart.groceryInvoiceGrandTotal === "number" &&
          grandTotal > roundMoney2(activeCart.groceryInvoiceGrandTotal) + 0.01
        ) {
          setLoading(false);
          setError(
            "This grocery invoice cart is out of sync. Close it and scan the GI barcode again before paying.",
          );
          return;
        }

        const additionalLines = (
          hasInvoiceMarks
            ? lines.filter((l) => !l.fromGroceryInvoice)
            : []
        )
          .map((l) => {
            const q = parseQty(l.quantity);
            const p = parseMoney(l.unitPrice);
            if (q == null || p == null) return null;
            const weighed = l.item?.isWeighed === true;
            return {
              itemId: l.itemId,
              quantity: weighed
                ? Number(q.toFixed(WEIGHTED_QTY_DECIMALS))
                : Math.round(q),
              unitPrice: p,
            };
          })
          .filter((l): l is NonNullable<typeof l> => l != null);

        // Server charges stored invoice lines + additionalLines only.
        // Cart UI total can drift (edited invoice lines, lost flags after sync).
        const additionalTotal = roundMoney2(
          additionalLines.reduce(
            (sum, l) => sum + roundMoney2(l.quantity * l.unitPrice),
            0,
          ),
        );
        const invoiceBase =
          typeof activeCart.groceryInvoiceGrandTotal === "number" &&
          Number.isFinite(activeCart.groceryInvoiceGrandTotal)
            ? roundMoney2(activeCart.groceryInvoiceGrandTotal)
            : roundMoney2(Math.max(0, grandTotal - additionalTotal));
        const groceryCoverTotal = roundMoney2(invoiceBase + additionalTotal);
        if (groceryCoverTotal <= 0) {
          setLoading(false);
          setError("Grocery invoice total must be positive.");
          return;
        }

        const groceryPayments: Array<{
          method: "cash" | "mpesa_manual" | "customer_credit";
          amount: number;
          reference?: string;
        }> = [];
        let groceryCashReceived: number | null = null;
        if (splitPay) {
          const settled = settleSplitTender({
            total: groceryCoverTotal,
            wallet: 0,
            cash: parseMoney(cashSplitStr) ?? 0,
            mpesa: parseMoney(mpesaSplitStr) ?? 0,
            tab: parseMoney(tabSplitStr) ?? 0,
          });
          const collected = roundMoney2(
            settled.cashApplied + settled.mpesa + settled.tab,
          );
          if (settled.overBy > 0.001) {
            setLoading(false);
            setError(
              `Split amounts (${collected.toFixed(2)}) must equal invoice total (${groceryCoverTotal.toFixed(2)}).`,
            );
            return;
          }
          if (settled.tab > 0.001 && !linkedCustomer) {
            setLoading(false);
            setError(
              `Split amounts must equal invoice total (${groceryCoverTotal.toFixed(2)}). Select a customer to charge the rest to their tab.`,
            );
            return;
          }
          if (
            settled.tab > 0.001 &&
            linkedCustomer &&
            customerTabSuspended(linkedCustomer)
          ) {
            setLoading(false);
            setError(
              "This customer's tab is suspended. Cover the full amount without putting the rest on tab.",
            );
            return;
          }
          if (settled.cashApplied > 0) {
            groceryPayments.push({ method: "cash", amount: settled.cashApplied });
          }
          if (settled.mpesa > 0) {
            groceryPayments.push({
              method: "mpesa_manual",
              amount: settled.mpesa,
              reference: mpesaCodeForPayment(splitMpesaRef) ?? undefined,
            });
          }
          if (settled.tab > 0.001 && linkedCustomer) {
            groceryPayments.push({
              method: "customer_credit",
              amount: settled.tab,
            });
          }
          if (settled.change > 0.001) {
            groceryCashReceived = settled.cashTendered;
            cashTendered = settled.cashTendered;
          }
        } else {
          groceryPayments.push({
            method: groceryPayMethod,
            amount: mpesaPaymentAmount ?? groceryCoverTotal,
            reference: isStkTender(payMethod)
              ? mpesaCodeForPayment(mpesaRef, {
                  verified: stkPushStatus === "confirmed",
                }) ?? undefined
              : undefined,
          });
          if (
            payMethod === "cash" &&
            cashTendered != null &&
            cashTendered + 0.001 >= groceryCoverTotal
          ) {
            groceryCashReceived = cashTendered;
          }
        }

        try {
          const result = await payGroceryInvoice(
            activeCart.groceryInvoiceId,
            {
              payments: groceryPayments,
              ...(linkedCustomer?.id
                ? { customerId: linkedCustomer.id }
                : {}),
              ...(groceryCashReceived != null
                ? { cashReceived: groceryCashReceived }
                : {}),
              ...(additionalLines.length > 0 ? { additionalLines } : {}),
            },
            idem,
          );

          const sale: SaleRecord = {
            id: result.saleId,
            branchId: bid,
            shiftId: "",
            status: result.status,
            grandTotal,
            refundedTotal: 0,
            journalEntryId: "",
            payments: groceryPayments.map((p) => ({
              method: p.method,
              amount: p.amount,
              reference: p.reference ?? null,
            })),
            items: [],
            soldByName: me?.name?.trim() ?? null,
          };

          setInvoiceRefreshKey((k) => k + 1);
          setPendingSalesRefreshKey((k) => k + 1);
          const completedReceipt = buildPosReceiptSnapshot({
            businessName: receiptBusinessName,
            logoUrl: business?.branding?.logoUrl ?? null,
            branchName: receiptBranchName,
            branchAddress: receiptBranch?.address?.trim() || null,
            branchPhone: receiptBranch?.receipt?.phone ?? null,
            branchEmail: receiptBranch?.receipt?.email ?? null,
            branchWebsite: resolveReceiptWebsite(
              receiptBranch?.receipt?.website,
              business?.primaryDomain,
            ),
            tillNumber: receiptBranch?.receipt?.tillNumber ?? null,
            branchReceiptMessage: receiptBranch?.receipt?.footerNote ?? null,
            ...receiptPrintOptions(receiptBranch?.receipt),
            servedByName: me?.name?.trim() || sale.soldByName?.trim() || null,
            currency: receiptCurrency,
            cartLines: receiptCartLines,
            sale,
            customerName: receiptCustomerName,
            customerPhone: receiptCustomerPhone,
            cashTendered,
            clientSoldAt: salePayload.clientSoldAt ?? undefined,
          });
          const printerTarget = {
            cupsName: receiptBranch?.receipt?.printerCupsName ?? null,
            branchId: bid,
          };
          const shouldKickDrawer = groceryPayments.some(
            (p) => p.method === "cash" && Number(p.amount) > 0,
          );
          const printed = await printPosReceipt(
            sale.id,
            undefined,
            printerTarget,
            completedReceipt.cashReceived != null
              ? {
                  received: completedReceipt.cashReceived,
                  change: completedReceipt.changeGiven ?? 0,
                }
              : null,
            { openDrawer: shouldKickDrawer, drawerReason: "CASH_SALE", quiet: true },
          ).catch(() => false);
          if (printed) {
            if (Boolean(receiptBranch?.receipt?.whatsappReceiptEnabled)) {
              setLastSale(sale);
              setLastReceipt(completedReceipt);
            } else {
              dismissCompletedSaleUi();
              setCheckoutCompletedKey((key) => key + 1);
            }
          } else {
            setLastSale(sale);
            setLastReceipt(completedReceipt);
          }
          setVoidNotes("");
          recordTopSellers(sale.id);
          clearCartAfterSale(soldCartId);
          setNotice(
            `Grocery invoice ${activeCart.groceryBarcode ?? ""} paid. Sale ${sale.id} recorded. Grand total ${grandTotal.toFixed(2)}${business?.currency?.trim() ? ` ${business.currency.trim()}` : ""}.`,
          );
          await refreshOutbox();
          const drain = await flushSaleOutbox();
          await refreshOutbox();
          if (drain.status === "blocked") {
            setError(`Earlier queued sale blocked: ${drain.message}`);
          }
          return;
        } catch (e) {
          setLoading(false);
          const msg =
            e instanceof GroceryApiError
              ? e.message
              : e instanceof Error
                ? e.message
                : "Payment failed";
          setError(msg);
          if (activeCart.groceryInvoiceId) {
            try {
              await unlockGroceryInvoice(activeCart.groceryInvoiceId);
            } catch {
              // ignore — lock expires automatically
            }
          }
          return;
        }
      }

      let draftId = activeCart.draftId;
      let draftVersion = activeCart.version;

      // Sync if drafts are enabled OR if this cart already has a server draft
      // (covers mid-day disable: admin turned the feature OFF but the cashier
      // still has an open synced cart — let them complete it).
      const hasExistingDraft = activeCart.draftId != null;
      if (posDraftPersistence || hasExistingDraft) {
        const pendingSync = posDraftSyncTimers.current[activeCartId];
        if (pendingSync) {
          clearTimeout(pendingSync);
          delete posDraftSyncTimers.current[activeCartId];
        }

        const synced = await syncCartSessionToServer(activeCart, bid, {
          uiVisible: posDraftsUi || posDraftsEnabled,
        });
        if (synced.syncStatus === "error") {
          setLoading(false);
          setError(
            synced.lastSyncError?.trim()
              ? `Could not sync sale: ${synced.lastSyncError}`
              : "Could not sync sale to the server. Try again.",
          );
          return;
        }
        draftId = synced.draftId;
        draftVersion = synced.version;
        updateCartById(activeCartId, (prev) => ({
          ...synced,
          id: prev.id,
          label: prev.label,
          createdAt: prev.createdAt,
        }));
      }

      const airtimeLines = payloadLines.filter((l) => l.kind === "AIRTIME");
      const completeBody = {
        payments,
        ...saleCustomerIdPatch(linkedCustomer),
        clientSoldAt: salePayload.clientSoldAt,
        expectedVersion: draftVersion,
        ...(airtimeLines.length > 0 ? { additionalLines: airtimeLines } : {}),
        ...(saleOpts?.dispensing ? { dispensing: saleOpts.dispensing } : {}),
      };

      let sale: SaleRecord | null = null;
      let failMsg = "Sale failed.";
      let failStatus = 0;
      let failSetup: SetupRequiredDetail | undefined;
      let failDispensing: DispensingRequiredDetail | undefined;

      // Use draft-complete path whenever we have a server draft ID,
      // even if pos_drafts.enabled was toggled OFF mid-day.
      if (draftId) {
        const draftResult = await tryCompletePosDraftWithRetries(
          draftId,
          completeBody,
          idem,
        );
        if (draftResult.ok) {
          sale = draftResult.sale;
        } else {
          failMsg = draftResult.message;
          failStatus = draftResult.status;
          failSetup = draftResult.setup;
          failDispensing = draftResult.dispensing;
        }
      } else {
        const postResult = await tryPostSaleWithRetries(salePayload, idem);
        if (postResult.ok) {
          sale = postResult.sale;
        } else {
          failMsg = postResult.message;
          failStatus = postResult.status;
          failSetup = postResult.setup;
          failDispensing = postResult.dispensing;
        }
      }

      if (sale) {
        // The details were used. The next cart starts clean.
        heldDispensingRef.current = null;
        setInvoiceRefreshKey((k) => k + 1);
        setPendingSalesRefreshKey((k) => k + 1);
        const completedReceipt = buildPosReceiptSnapshot({
          businessName: receiptBusinessName,
          logoUrl: business?.branding?.logoUrl ?? null,
          branchName: receiptBranchName,
          branchAddress: receiptBranch?.address?.trim() || null,
          branchPhone: receiptBranch?.receipt?.phone ?? null,
          branchEmail: receiptBranch?.receipt?.email ?? null,
          branchWebsite: resolveReceiptWebsite(
            receiptBranch?.receipt?.website,
            business?.primaryDomain,
          ),
          tillNumber: receiptBranch?.receipt?.tillNumber ?? null,
          branchReceiptMessage: receiptBranch?.receipt?.footerNote ?? null,
          ...receiptPrintOptions(receiptBranch?.receipt),
          servedByName: me?.name?.trim() || sale.soldByName?.trim() || null,
          currency: receiptCurrency,
          cartLines: receiptCartLines,
          sale,
          customerName: receiptCustomerName,
          customerPhone: receiptCustomerPhone,
          cashTendered,
          clientSoldAt: salePayload.clientSoldAt ?? undefined,
        });
        const printerTarget = {
          cupsName: receiptBranch?.receipt?.printerCupsName ?? null,
          branchId: bid,
        };
        const shouldKickDrawer = payments.some(
          (p) => p.method === "cash" && Number(p.amount) > 0,
        );
        const printed = await printPosReceipt(
          sale.id,
          undefined,
          printerTarget,
          completedReceipt.cashReceived != null
            ? {
                received: completedReceipt.cashReceived,
                change: completedReceipt.changeGiven ?? 0,
              }
            : null,
          { openDrawer: shouldKickDrawer, drawerReason: "CASH_SALE", quiet: true },
        ).catch(() => false);
        if (printed) {
          if (Boolean(receiptBranch?.receipt?.whatsappReceiptEnabled)) {
            setLastSale(sale);
            setLastReceipt(completedReceipt);
          } else {
            dismissCompletedSaleUi();
            setCheckoutCompletedKey((key) => key + 1);
          }
        } else {
          setLastSale(sale);
          setLastReceipt(completedReceipt);
        }
        setVoidNotes("");
        recordTopSellers(sale.id);
        const airtimeNote = await dispatchAirtimeForSale(sale.id, receiptCartLines);
        clearCartAfterSale(soldCartId);
        const ticketRef =
          activeCart.ticketNumber != null && activeCart.ticketNumber > 0
            ? `#${activeCart.ticketNumber}`
            : sale.id;
        setNotice(
          `Sale ${ticketRef} recorded. Grand total ${grandTotal.toFixed(2)}${business?.currency?.trim() ? ` ${business.currency.trim()}` : ""}.`,
        );
        if (airtimeNote) {
          setError(airtimeNote);
        }
        await refreshOutbox();
        const drain = await flushSaleOutbox();
        await refreshOutbox();
        if (drain.status === "blocked") {
          setError(`Earlier queued sale blocked: ${drain.message}`);
        }
        return;
      }

      // The server turned the sale away because something has to be set up first (the till
      // isn't registered, no shift is open). Nothing was recorded: explain, fix, then retry.
      if (failSetup) {
        holdForSetup(failSetup);
        return;
      }

      // A medicine in the cart needs a dispensing record or a pharmacist's approval. Nothing
      // was recorded: collect the details, then send the same sale again with them attached.
      if (failDispensing) {
        if (dispensingIsFixableAtTill(failDispensing.hint)) {
          setError("");
          setDispensingPrompt({
            hint: failDispensing.hint,
            itemIds: payloadLines
              .map((l) => l.itemId?.trim() ?? "")
              .filter((id) => id !== ""),
            quantities: payloadLines.reduce<Record<string, number>>((acc, l) => {
              const id = l.itemId?.trim() ?? "";
              const q = Number(l.quantity);
              if (id !== "" && Number.isFinite(q) && q > 0) acc[id] = (acc[id] ?? 0) + q;
              return acc;
            }, {}),
            initial: initialForPrompt,
            opts: opts ?? {},
          });
        } else {
          setError(failDispensing.message || failMsg);
        }
        return;
      }

      const msg = failMsg;
      if (
        payMethod === "customer_wallet" &&
        /wallet|insufficient|balance/i.test(msg)
      ) {
        setError("Wallet payment rejected: insufficient wallet balance.");
        return;
      }
      if (
        payMethod === "loyalty_redeem" &&
        /loyalty|points|redeem|cap/i.test(msg)
      ) {
        setError(
          "Loyalty redemption rejected: check points balance and redemption cap.",
        );
        return;
      }

      if (failStatus === 0 || failStatus >= 500) {
        if (lines.some(isAirtimeCartLine)) {
          setError(
            failMsg ||
              "Sale did not go through. Airtime cannot be queued — try checkout again while online.",
          );
          return;
        }
        if (!isSaleOutboxSupported()) {
          setError(failMsg);
          return;
        }
        if (mustNotQueueForDispensing()) {
          setError(OFFLINE_DISPENSING_MESSAGE);
          return;
        }
        try {
          await enqueuePendingSale(idem, withoutPatientDetails(salePayload));
          recordTopSellers();
          clearCartAfterSale(soldCartId);
          setVoidNotes("");
          await refreshOutbox();
          setNotice(
            "Server unreachable after retries; sale saved to this device. It will sync when the network and shift are available.",
          );
        } catch (e) {
          setError(e instanceof Error ? e.message : "Could not queue sale.");
        }
        return;
      }

      if (failStatus === 401 || isAuthRecoveryUserMessage(failMsg)) {
        return;
      }

      setError(failMsg);
    } finally {
      setLoading(false);
    }
  }, [
    branchId,
    lines,
    grandTotal,
    payableTotal,
    payMethod,
    mpesaRef,
    stkPushStatus,
    stkLockedAmount,
    splitPay,
    cashSplitStr,
    mpesaSplitStr,
    splitMpesaRef,
    walletSplitStr,
    tabSplitStr,
    cashTenderStr,
    creditChangeToWallet,
    selectedCustomer,
    business,
    branches,
    me,
    refreshOutbox,
    refreshTopProducts,
    clearCartAfterSale,
    activeCart,
    activeCartId,
    posDraftPersistence,
    posDraftsUi,
    posDraftsEnabled,
    posDraftOfflineMirror,
    updateCartById,
    customerPhoneQuery,
    billLabel,
    billPhone,
    online,
    stkAreaCode,
    stkPhone,
    ensureCustomerForStkPhone,
    updateActiveCart,
    dismissCompletedSaleUi,
    marginGuardMode,
    canApproveBelowCost,
    shiftsDisabled,
  ]);
  onCompleteRef.current = onComplete;

  // Auto-complete the sale once M-Pesa is gateway-verified (STK or till webhook).
  useEffect(() => {
    if (stkPushStatus !== "confirmed") {
      autoCompleteMpesaRef.current = null;
      return;
    }
    if (!isStkTender(payMethod) || splitPay) {
      return;
    }
    const ref = mpesaRef.trim();
    if (!ref || !canCompleteSale || loading) {
      return;
    }
    if (autoCompleteMpesaRef.current === ref) {
      return;
    }
    autoCompleteMpesaRef.current = ref;
    void onComplete({ skipBranchConfirm: true });
  }, [
    stkPushStatus,
    mpesaRef,
    payMethod,
    splitPay,
    canCompleteSale,
    loading,
    onComplete,
  ]);

  // If auto-complete failed (cart still open + error), unlock so it can retry.
  useEffect(() => {
    if (!error.trim() || stkPushStatus !== "confirmed") {
      return;
    }
    if (autoCompleteMpesaRef.current == null) {
      return;
    }
    const t = window.setTimeout(() => {
      autoCompleteMpesaRef.current = null;
    }, 1500);
    return () => window.clearTimeout(t);
  }, [error, stkPushStatus]);

  const onVoidLastSale = useCallback(async () => {
    if (!lastSale || lastReceipt?.unpaidBillBarcode || isSaleVoided(lastSale) || !canVoid) {
      return;
    }
    setError("");
    setVoidLoading(true);
    try {
      const updated = await postVoidSale(lastSale.id, {
        notes: voidNotes || null,
      });
      setLastSale(updated);
      setLastReceipt((prev) =>
        prev && prev.saleId === updated.id
          ? { ...prev, voided: true, status: updated.status }
          : prev,
      );
      // A voided sale comes back off today's tally on this till.
      unrecordWork({
        desk: "till",
        businessId: business?.id ?? "",
        branchId: branchId.trim(),
        refId: updated.id,
      });
      setVoidNotes("");
      setNotice(
        `Sale ${updated.id} voided. Same-shift reversal applied to stock, ledger, and drawer (cash).`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Void failed.");
    } finally {
      setVoidLoading(false);
    }
  }, [lastSale, lastReceipt, canVoid, voidNotes, business, branchId]);

  /**
   * Ready for the next customer after a completed sale (receipt "New sale" /
   * drawer dismiss). Never voids parked tabs — the sold cart was already
   * removed by clearCartAfterSale.
   */
  const onReadyForNextSale = useCallback(() => {
    dismissCompletedSaleUi();
    setNotice("");
    setError("");
    setCarts((prev) => {
      const empty = prev.find((c) => c.lines.length === 0);
      if (empty) {
        setActiveCartId(empty.id);
        return prev;
      }
      if (prev.length >= MAX_CARTS) {
        return prev;
      }
      const fresh = createEmptyCartSession();
      setActiveCartId(fresh.id);
      return [...prev, fresh];
    });
  }, [dismissCompletedSaleUi]);

  /** Abandon / clear the active till tab (Clear sale). */
  const onStartNewSale = useCallback(() => {
    const active = carts.find((c) => c.id === activeCartId) ?? carts[0];
    if (!active) return;

    cancelInFlightMpesa("Sale cleared");

    // Cancel server draft if one exists and the cart is not empty.
    if (
      active.draftId &&
      active.lines.length > 0 &&
      posDraftPersistence &&
      online
    ) {
      void cancelPosDraft(active.draftId, "Cleared from till").catch(() => {
        // Best-effort — draft may already be completed / cancelled.
      });
      setPendingSalesRefreshKey((k) => k + 1);
    }

    if (active?.groceryInvoiceId && online) {
      void unlockGroceryInvoice(active.groceryInvoiceId);
    }

    const bizId = business?.id?.trim();
    const bid = branchId.trim();
    const uid = me?.id?.trim();
    if (
      cartLocalMirror &&
      bizId &&
      bid &&
      uid &&
      active.lines.length > 0
    ) {
      void removeMirroredCart(bizId, bid, uid, active.id);
    }

    dismissCompletedSaleUi();
    setNotice("");
    setError("");
    setCarts((prev) => {
      const activeInPrev = prev.find((c) => c.id === activeCartId) ?? prev[0];
      if (!activeInPrev?.lines.length) {
        return prev;
      }
      if (prev.length === 1) {
        const fresh = createEmptyCartSession();
        setActiveCartId(fresh.id);
        return [fresh];
      }
      return prev.map((c) =>
        c.id === activeCartId ? resetCartSessionKeepingTab(c) : c,
      );
    });
  }, [
    activeCartId,
    branchId,
    business?.id,
    cancelInFlightMpesa,
    cartLocalMirror,
    carts,
    dismissCompletedSaleUi,
    me?.id,
    online,
    posDraftPersistence,
  ]);

  /**
   * Void every open till tab (and its pending draft) and leave a single empty
   * cart. Used when the admin opts into clear-all so cashiers need not void
   * unfinished sales one by one under Sales → Unfinished sales.
   */
  const onClearAllOpenSales = useCallback(() => {
    cancelInFlightMpesa("All sales cleared");

    const bizId = business?.id?.trim();
    const bid = branchId.trim();
    const uid = me?.id?.trim();
    let cancelledAnyDraft = false;

    for (const cart of carts) {
      if (
        cart.draftId &&
        cart.lines.length > 0 &&
        posDraftPersistence &&
        online
      ) {
        cancelledAnyDraft = true;
        void cancelPosDraft(cart.draftId, "Cleared all from till", {
          clearAll: true,
        }).catch(() => {
          // Best-effort — draft may already be completed / cancelled.
        });
      }
      if (cart.groceryInvoiceId && online) {
        void unlockGroceryInvoice(cart.groceryInvoiceId);
      }
      if (cartLocalMirror && bizId && bid && uid && cart.lines.length > 0) {
        void removeMirroredCart(bizId, bid, uid, cart.id);
      }
    }

    if (cancelledAnyDraft) {
      setPendingSalesRefreshKey((k) => k + 1);
    }

    dismissCompletedSaleUi();
    setNotice("");
    setError("");
    const fresh = createEmptyCartSession();
    setActiveCartId(fresh.id);
    setCarts([fresh]);
    setCheckoutDrawerOpen(false);
  }, [
    branchId,
    business?.id,
    cancelInFlightMpesa,
    cartLocalMirror,
    carts,
    dismissCompletedSaleUi,
    me?.id,
    online,
    posDraftPersistence,
  ]);

  const clearableSaleCount = useMemo(
    () => carts.filter((c) => c.lines.length > 0).length,
    [carts],
  );

  const onClearSale = useCallback(() => {
    if (allowClearAllSales) {
      if (clearableSaleCount === 0) {
        return;
      }
      const blockedMsg = cartEditBlockedByMpesa(stkPushStatusRef.current);
      showThemedConfirmToast({
        id: "clear-all-open-sales",
        title:
          clearableSaleCount === 1
            ? "Clear this open sale?"
            : `Clear all ${clearableSaleCount} open sales?`,
        description: blockedMsg
          ? "An M-Pesa prompt is on a customer's phone. Clearing will cancel it and void every open tab and unfinished sale on this till."
          : "Voids every open tab on this till (and their unfinished sales). This cannot be undone — use Sales → Unfinished sales if you need to void tickets one by one instead.",
        confirmLabel:
          clearableSaleCount === 1 ? "Clear sale" : "Clear all sales",
        confirmVariant: "destructive",
        onConfirm: () => {
          onClearAllOpenSales();
        },
      });
      return;
    }

    const active = carts.find((c) => c.id === activeCartId) ?? carts[0];
    if (!active?.lines.length) {
      return;
    }
    const ticket =
      active.ticketNumber != null && active.ticketNumber > 0
        ? `#${active.ticketNumber}`
        : null;
    const blockedMsg = cartEditBlockedByMpesa(stkPushStatusRef.current);
    if (blockedMsg) {
      showThemedConfirmToast({
        id: `clear-sale-mpesa-${active.id}`,
        title: ticket ? `Clear sale ${ticket}?` : "Clear this sale?",
        description:
          "An M-Pesa prompt is on the customer's phone. Clearing will cancel it and remove every line.",
        confirmLabel: "Clear sale",
        confirmVariant: "destructive",
        onConfirm: () => {
          onStartNewSale();
          setCheckoutDrawerOpen(false);
        },
      });
      return;
    }
    showThemedConfirmToast({
      id: `clear-sale-${active.id}`,
      title: ticket ? `Clear sale ${ticket}?` : "Clear this sale?",
      description: active.groceryInvoiceId
        ? "Removes every line and releases the grocery invoice lock on this till."
        : active.draftId
          ? "Voids this open sale branch-wide and starts a fresh cart."
          : "Removes every line from the till. This cannot be undone.",
      confirmLabel: "Clear sale",
      confirmVariant: "destructive",
      onConfirm: () => {
        onStartNewSale();
        setCheckoutDrawerOpen(false);
      },
    });
  }, [
    activeCartId,
    allowClearAllSales,
    carts,
    clearableSaleCount,
    onClearAllOpenSales,
    onStartNewSale,
  ]);

  const onDownloadReceiptPdf = useCallback(async () => {
    if (!lastSale || lastReceipt?.unpaidBillBarcode) {
      return;
    }
    setError("");
    setReceiptLoading(true);
    try {
      const blob = await fetchSaleReceiptPdf(lastSale.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `receipt-${lastSale.id}.pdf`;
      a.rel = "noopener";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not download receipt.");
    } finally {
      setReceiptLoading(false);
    }
  }, [lastSale, lastReceipt]);

  // A chemist's till is a dispensary: the heading, the shelf wording and the cart all say so.
  const heading = genericSearchOn
    ? "Dispensary"
    : careTheme === "clinic"
      ? "Clinic desk"
      : useTillChrome
        ? "Sell"
        : "Quick sale";
  const activeBranchName = useMemo(
    () => branches.find((b) => b.id === branchId)?.name ?? "",
    [branches, branchId],
  );

  const posDraftOfflineBanner = useMemo(() => {
    if (online) return null;
    if (!carts.some((c) => c.lines.length > 0)) return null;
    if (posDraftOfflineMirror) {
      return "Sale will sync when connection returns.";
    }
    if (cartLocalMirror) {
      return "Cart is saved on this device. Reconnect to complete the sale.";
    }
    return null;
  }, [online, posDraftOfflineMirror, cartLocalMirror, carts]);

  const canOpenShift = hasPermission(me?.permissions, Permission.ShiftsOpen);
  const canCloseShiftPerm = hasPermission(me?.permissions, Permission.ShiftsClose);
  const canReadShift = hasPermission(me?.permissions, Permission.ShiftsRead);
  // With shifts switched off there is nothing to open, close or count, so the till neither
  // polls for the open shift nor shows the shift shortcuts.
  const showPosShiftLinks =
    useTillChrome && !shiftsDisabled && (canOpenShift || canCloseShiftPerm);
  const shouldFetchOpenShift =
    useTillChrome &&
    !shiftsDisabled &&
    (canOpenShift || canCloseShiftPerm || canReadShift);

  const tillLock = useOptionalPosTillLock();
  const tillLocked = tillLock?.locked ?? false;
  const [branchOpenShift, setBranchOpenShift] = useState<ShiftRecord | null>(
    null,
  );
  const [branchShiftLoading, setBranchShiftLoading] = useState(useTillChrome);
  const [branchShiftSettled, setBranchShiftSettled] = useState(false);
  const [openShiftModal, setOpenShiftModal] = useState(false);
  const [closeShiftModal, setCloseShiftModal] = useState(false);
  const [openShiftGate, setOpenShiftGate] = useState(false);
  /** The count modal opened because a sale was blocked: lead with what a shift is. */
  const [openShiftExplain, setOpenShiftExplain] = useState(false);
  const [staleClosePrompt, setStaleClosePrompt] = useState(false);
  /** Hub / setup-progress deep link: allow empty opening float. */
  const [firstSaleFloatMode, setFirstSaleFloatMode] = useState(false);
  const [drawoutModal, setDrawoutModal] = useState(false);
  /** Handing this till to a colleague, who counts and confirms with their PIN. */
  const [handoverModal, setHandoverModal] = useState(false);
  const openingPromptSessionRef = useRef<string | null>(null);
  const branchOpenShiftRef = useRef<ShiftRecord | null>(null);
  branchOpenShiftRef.current = branchOpenShift;

  const canCloseThisShift = canCloseShiftPerm;
  const canDrawout =
    (canOpenShift || canCloseShiftPerm) &&
    cashierMayRecordDrawout(featureFlags, me?.role?.key, {
      userId: me?.id,
      access: business?.cashierDrawout,
    });

  const refetchBranchOpenShift = useCallback(() => {
    if (!branchId?.trim() || !online) {
      setBranchOpenShift(null);
      setBranchShiftLoading(false);
      setBranchShiftSettled(false);
      return;
    }
    const bid = branchId.trim();
    setBranchShiftLoading(true);
    setBranchShiftSettled(false);
    void fetchCurrentShift(bid, { toast: false })
      .then((s) => {
        const open = isOpenShiftStatus(s.status);
        setBranchOpenShift(open ? s : null);
        if (open) {
          notifyPosGuidanceResolved("open-shift");
        }
      })
      .catch(() => {
        setBranchOpenShift(null);
      })
      .finally(() => {
        setBranchShiftLoading(false);
        setBranchShiftSettled(true);
      });
  }, [branchId, online]);

  useEffect(() => {
    if (!shouldFetchOpenShift || !branchId?.trim()) {
      setBranchOpenShift(null);
      setBranchShiftLoading(false);
      setBranchShiftSettled(false);
      return;
    }
    if (!online) {
      setBranchShiftLoading(false);
      setBranchShiftSettled(false);
      return;
    }
    refetchBranchOpenShift();
  }, [shouldFetchOpenShift, branchId, online, refetchBranchOpenShift]);

  useEffect(() => {
    const onOpenShiftRequest = () => {
      if (branchOpenShiftRef.current) {
        return;
      }
      setError("");
      setStaleClosePrompt(false);
      setCloseShiftModal(false);
      setOpenShiftGate(true);
      setOpenShiftModal(true);
    };
    window.addEventListener(OPEN_POS_SHIFT_EVENT, onOpenShiftRequest);
    return () =>
      window.removeEventListener(OPEN_POS_SHIFT_EVENT, onOpenShiftRequest);
  }, []);

  // When the server (or another screen) says no shift is open, the shared "set this up first"
  // prompt hands the request to this screen's own count modal instead of drawing a second one.
  const { turnOff: turnOffShifts } = useTurnOffShifts();
  useEffect(() => {
    if (!useTillChrome || !canOpenShift) {
      return;
    }
    return registerSetupDelegate("shift", () => {
      // The server is the authority: if it says nothing is open, forget what this screen
      // last fetched, otherwise the "a live shift keeps the gate down" effect closes the modal.
      branchOpenShiftRef.current = null;
      setBranchOpenShift(null);
      setError("");
      setStaleClosePrompt(false);
      setCloseShiftModal(false);
      setOpenShiftExplain(true);
      setOpenShiftGate(true);
      setOpenShiftModal(true);
      return true;
    });
  }, [useTillChrome, canOpenShift]);

  /**
   * Deep link: /cashier?activate=first-sale
   * Register this browser as a till if needed, then open the shift gate
   * (empty float allowed) so stocked owners can ring a real first sale.
   */
  useEffect(() => {
    const activate = searchParams.get(FIRST_SALE_ACTIVATE_PARAM);
    if (!isFirstSaleActivateParam(activate)) {
      firstSaleActivateHandledRef.current = false;
      return;
    }
    if (firstSaleActivateHandledRef.current) {
      return;
    }
    if (
      !isCashier ||
      tillLocked ||
      !online ||
      branchShiftLoading ||
      !branchShiftSettled ||
      !branchId?.trim()
    ) {
      return;
    }

    firstSaleActivateHandledRef.current = true;
    const bid = branchId.trim();
    let cancelled = false;

    void (async () => {
      try {
        const tillResult = await ensureTillRegisteredForBranch(bid);
        if (cancelled) {
          return;
        }
        if (tillResult === "registered") {
          toast.success("This computer is now a till.");
        }

        if (branchOpenShiftRef.current) {
          setFirstSaleFloatMode(false);
          toast.success("Till is open — ring your first sale.");
          stripFirstSaleActivateFromUrl();
          return;
        }

        if (!canOpenShift) {
          toast.message(
            "Ask an owner or manager to open a shift on this till.",
          );
          stripFirstSaleActivateFromUrl();
          return;
        }

        setFirstSaleFloatMode(true);
        setError("");
        setStaleClosePrompt(false);
        setCloseShiftModal(false);
        setOpenShiftGate(true);
        setOpenShiftModal(true);
        stripFirstSaleActivateFromUrl();
      } catch (e) {
        if (cancelled) {
          return;
        }
        firstSaleActivateHandledRef.current = false;
        toast.error(
          e instanceof Error
            ? e.message
            : "Could not prepare the till. Try again.",
        );
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    searchParams,
    isCashier,
    tillLocked,
    online,
    branchShiftLoading,
    branchShiftSettled,
    branchId,
    canOpenShift,
  ]);

  // Shifts switched back on (Till settings): forget that this till was already asked, so the
  // opening count comes up once the shift check below settles. Not while the count is on
  // screen: that is a failed "turn shifts off" being put back, and the count is already there.
  const openShiftModalRef = useRef(openShiftModal);
  openShiftModalRef.current = openShiftModal;
  const prevShiftsDisabledRef = useRef(shiftsDisabled);
  useEffect(() => {
    const was = prevShiftsDisabledRef.current;
    prevShiftsDisabledRef.current = shiftsDisabled;
    if (was && !shiftsDisabled && !openShiftModalRef.current) {
      openingPromptSessionRef.current = null;
    }
  }, [shiftsDisabled]);

  useEffect(() => {
    if (!isCashier) {
      return;
    }
    if (tillLocked) {
      openingPromptSessionRef.current = null;
      setOpenShiftModal(false);
      setCloseShiftModal(false);
      setOpenShiftGate(false);
      setStaleClosePrompt(false);
      return;
    }
    if (
      !online ||
      branchShiftLoading ||
      !branchShiftSettled ||
      !branchId?.trim()
    ) {
      return;
    }

    // A live shift on this till must never keep the open-shift gate up.
    if (branchOpenShift && openShiftGate) {
      setOpenShiftModal(false);
      setOpenShiftGate(false);
    }

    const sessionKey = `unlocked:${branchId.trim()}:${branchOpenShift?.id ?? "none"}`;
    if (openingPromptSessionRef.current === sessionKey) {
      return;
    }
    openingPromptSessionRef.current = sessionKey;

    const businessId = business?.id?.trim() ?? "";
    const userId = me?.id?.trim() ?? "";
    const continued = new Set<string>();
    if (
      branchOpenShift &&
      isStaleShiftContinued(businessId, userId, branchOpenShift.id)
    ) {
      continued.add(branchOpenShift.id);
    }

    const prompt = resolveTillOpeningPrompt({
      ready: true,
      canOpenShift,
      canCloseShift: canCloseThisShift,
      openShift: branchOpenShift
        ? { id: branchOpenShift.id, openedAt: branchOpenShift.openedAt }
        : null,
      continuedShiftIds: continued,
      nowMs: Date.now(),
    });

    if (prompt === "open-shift") {
      setError("");
      setStaleClosePrompt(false);
      setCloseShiftModal(false);
      setOpenShiftGate(true);
      setOpenShiftModal(true);
      return;
    }
    if (prompt === "close-stale-shift") {
      setError("");
      setOpenShiftGate(false);
      setOpenShiftModal(false);
      setStaleClosePrompt(true);
      setCloseShiftModal(true);
      return;
    }
    if (openShiftGate) {
      setOpenShiftModal(false);
      setOpenShiftGate(false);
    }
  }, [
    isCashier,
    tillLocked,
    online,
    branchShiftLoading,
    branchShiftSettled,
    branchId,
    branchOpenShift,
    openShiftGate,
    canOpenShift,
    canCloseThisShift,
    business?.id,
    me?.id,
  ]);

  const dialogBrandTheme = useMemo(
    () => posBrandThemeStyle(business?.branding ?? null),
    [business?.branding],
  );

  /** Who is signed in: their own shift can be handed over even while bills are out. */
  const signedInUserId = me?.id ?? null;
  const onPosShiftShortcut = useCallback(
    (action: "new-drawout" | "open-shift" | "close-shift" | "open-drawer") => {
      setError("");
      if (action === "open-shift") {
        if (branchOpenShift) {
          return;
        }
        setStaleClosePrompt(false);
        setOpenShiftGate(false);
        setOpenShiftModal(true);
        return;
      }
      if (!branchOpenShift) {
        notifyPosGuidance("open-shift");
        setError("No open shift for this register.");
        return;
      }
      if (action === "open-drawer") {
        const printerBranch = branches.find((b) => b.id === branchId.trim());
        void kickCashDrawer(
          {
            cupsName: printerBranch?.receipt?.printerCupsName ?? null,
            branchId: branchId.trim() || null,
          },
          { reason: "UNKNOWN" },
        ).then((opened) => {
          if (opened) toast.success("Drawer opened. No sale.");
        });
        return;
      }
      if (action === "close-shift") {
        setOpenShiftGate(false);
        setStaleClosePrompt(false);
        const bid = branchId.trim();
        if (bid && isApiReachable()) {
          void listGroceryInvoices(bid, undefined, {
            remote: true,
            suppressToast: true,
          })
            .then((result) => {
              const openBills = (result.invoices ?? []).filter(
                (inv) =>
                  inv.status === "pending_payment" || inv.status === "expired",
              );
              if (openBills.length > 0 && roleKey !== "owner") {
                // Your own shift: open the count anyway. It lists the bills and keeps Close off,
                // but Hand over still works — the bills stay on this till for the next cashier.
                if (signedInUserId && branchOpenShift.openedBy === signedInUserId) {
                  setCloseShiftModal(true);
                  return;
                }
                setBillsOpen(true);
                setError(
                  openBills.length === 1
                    ? "1 bill on this till is still out. Mark it cash, M-Pesa, or returned before closing."
                    : `${openBills.length} bills on this till are still out. Mark each one cash, M-Pesa, or returned before closing.`,
                );
                return;
              }
              setCloseShiftModal(true);
            })
            .catch(() => {
              setCloseShiftModal(true);
            });
          return;
        }
        setCloseShiftModal(true);
      } else if (canDrawout) {
        setDrawoutModal(true);
      }
    },
    [branchId, branchOpenShift, branches, canDrawout, roleKey, signedInUserId],
  );

  const currency = business?.currency?.trim() ?? "";
  const branchSelected = Boolean(
    branchId && branches.some((b) => b.id === branchId),
  );
  const PosChrome = isLedger ? CashierLedgerLayout : CashierPosLayout;

  if (!canSell) {
    if (!isCashier) {
      return (
        <DashboardAccessDenied
          title={heading}
          description={
            <>
              You need <code className="text-xs">{Permission.SalesSell}</code>{" "}
              to record POS sales.
            </>
          }
          backHref={APP_ROUTES.business}
          backLabel="Business settings"
        />
      );
    }
    return (
      <div className="mx-auto w-full max-w-lg px-4 py-10 sm:px-6">
        <section className={DASHBOARD_SECTION_SURFACE}>
          <h2 className="text-xl font-semibold tracking-tight text-foreground">
            {heading}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            You need <code className="text-xs">{Permission.SalesSell}</code> to
            record POS sales.
          </p>
        </section>
      </div>
    );
  }

  const pharmacyDeskChip =
    pharmacyDeskAllowed && (isLedger || cashierPresentation === "counter") ? (
      <button
        type="button"
        onClick={() => setPharmacyDeskOpen(true)}
        disabled={!online}
        title={online ? "Open the counter book" : "Go online to open the counter book"}
        className="inline-flex h-8 shrink-0 items-center gap-1.5 border border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_12%,transparent)] px-2 text-[11px] font-semibold text-[#1D4B3B] transition-colors hover:border-[#1D4B3B]/40 disabled:opacity-40 dark:text-emerald-300"
      >
        <BookUser className="size-3.5 shrink-0" strokeWidth={1.75} aria-hidden />
        Counter book
      </button>
    ) : null;
  const pendingExtras = (
    <>
      {(posDraftsUi || posDraftsEnabled) && (
        <PendingSalesPanel
          onResumeDraft={(id) => void resumePosDraft(id)}
          onDraftVoided={handleLocalDraftVoided}
          openDraftIds={openDraftIds}
          refreshKey={pendingSalesRefreshKey}
        />
      )}
      <CashierBillsButton
        refreshKey={invoiceRefreshKey}
        onOpen={() => setBillsOpen(true)}
      />
      <PendingInvoicesPanel
        onLoadInvoice={(barcode, placement) =>
          void loadGroceryInvoiceByBarcode(
            barcode,
            placement ? { placement } : undefined,
          )
        }
        onInvoiceVoided={handleLocalInvoiceVoided}
        openInvoiceIds={openInvoiceIds}
        activeCartHasItems={activeCart.lines.length > 0}
        refreshKey={invoiceRefreshKey}
      />
    </>
  );

  const toolbarExtras = (
    <>
      {pendingExtras}
      {pharmacyDeskChip}
    </>
  );

  const workspaceBody = (
    <div
      className={cn(
        (isCashier || inShellDrawer) &&
          "flex h-full min-h-0 flex-1 flex-col overflow-hidden",
      )}
    >
      {dispensingPrompt ? (
        <DispensingDialog
          itemIds={dispensingPrompt.itemIds}
          quantities={dispensingPrompt.quantities}
          hint={dispensingPrompt.hint}
          offlineCheck={dispensingPrompt.offlineCheck ?? null}
          initial={dispensingPrompt.initial ?? null}
          onDismiss={() => setDispensingPrompt(null)}
          onConfirm={(dispensing) => {
            const held = dispensingPrompt;
            // Keep what was just typed for this cart. A charge that fails after this can be
            // retried without asking the pharmacist to approve the same medicines again.
            heldDispensingRef.current = {
              cartId: activeCartId,
              fingerprint: saleFingerprint(
                Object.entries(held.quantities).map(([itemId, quantity]) => ({ itemId, quantity })),
              ),
              at: Date.now(),
              dispensing,
            };
            setDispensingPrompt(null);
            void onCompleteRef.current?.({ ...held.opts, dispensing });
          }}
        />
      ) : null}
      <WhenOpened open={pharmacyDeskOpen}>
        <PharmacyDesk
          open={pharmacyDeskOpen}
          onOpenChange={setPharmacyDeskOpen}
          branchId={branchId}
          addLine={addLine}
        />
      </WhenOpened>
      {!isLedger && cashierPresentation !== "counter" ? (
        <div
          className={cn(
            "flex items-center justify-between px-1",
            isCashier || inShellDrawer ? "shrink-0 pb-0.5" : "pb-2",
            // Phone: Pending / Invoices live in the POS strip via toolbarExtras.
            "max-lg:hidden",
          )}
        >
          {!isCashier && !inShellDrawer ? (
            <span className="text-[10px] font-medium text-muted-foreground">
              {activeBranchName || "Point of sale"}
            </span>
          ) : (
            <span className="sr-only">{activeBranchName || "Point of sale"}</span>
          )}
          <div
            className={cn(
              "flex items-center gap-2",
              (isCashier || inShellDrawer) &&
                "ml-auto max-lg:max-w-full max-lg:gap-1 max-lg:overflow-x-auto",
            )}
          >
            {pendingExtras}
          </div>
        </div>
      ) : null}
      <PosChrome
        presentation={cashierPresentation}
        checkoutDrawerOpen={checkoutDrawerOpen}
        onCheckoutDrawerOpenChange={setCheckoutDrawerOpen}
        pageTitle={heading}
        careTheme={careTheme}
        embeddedInDashboard={!useTillChrome}
        inDrawer={false}
        checkoutCompletedKey={checkoutCompletedKey}
        onOpenPharmacyDesk={
          pharmacyDeskAllowed ? () => setPharmacyDeskOpen(true) : undefined
        }
        brandTheme={dialogBrandTheme}
        // Fold Pending / Invoices into the phone strip for every host.
        toolbarExtras={toolbarExtras}
        online={online}
        offlineBanner={posDraftOfflineBanner}
        currency={currency}
        uiCopy={CASHIER_POS_UI_COPY}
        activeBranchName={activeBranchName}
        branchesLoading={branchesLoading}
        branchSelected={branchSelected}
        branchId={branchId}
        businessId={business?.id ?? null}
        onStalePosItem={handleStalePosItem}
        dialogBrandTheme={dialogBrandTheme}
        search={search}
        setSearch={setSearch}
        hits={hits}
        searchBanner={searchBanner}
        // The shelf layout picks how many of the pool make whole rows and fills in {n};
        // the ledger layout keeps a fixed 24.
        topProducts={isLedger ? topProducts.slice(0, 24) : topProducts}
        topProductsLoading={topProductsLoading}
        topProductsTitle={
          genericSearchOn
            ? "Fast movers"
            : variant !== "cashier"
              ? "Best sellers"
              : isLedger
                ? "Top 24 best sellers"
                : "Top {n} best sellers"
        }
        topProductsSubtitle={
          genericSearchOn
            ? "Most dispensed at this branch · tap to add"
            : variant === "cashier"
              ? "Ranked by units sold at this branch"
              : "Tap to add · popular at this branch"
        }
        alwaysShowTopProducts
        addLine={addLine}
        onAddAirtimeToCart={addAirtimeToCart}
        canBrowseCategories={canBrowseCategories}
        categoryRoots={categoryRoots}
        visibleCategoryTiles={visibleCategoryTiles}
        categoryBrowseStack={categoryBrowseStack}
        setCategoryBrowseStack={setCategoryBrowseStack}
        applySubtreeFilter={applySubtreeFilter}
        clearCategoryFilter={clearCategoryFilter}
        categoryFilterId={categoryFilterId}
        categoryFilterLabel={categoryFilterLabel}
        categoryTreeBusy={categoryTreeBusy}
        categoryBrowseParentId={categoryBrowseParentId}
        keepAisleFilter={keepAisleFilter}
        onKeepAisleFilterChange={setKeepAisleFilter}
        typeFilterId={posItemTypeId}
        typeFilterLabel={typeFilterLabel}
        posShiftLinks={
          showPosShiftLinks
            ? {
                branchId: branchId ?? "",
                branchSelected,
                hasOpenShift: branchOpenShift != null,
                shiftLoading: branchShiftLoading,
                canOpenShift,
                canCloseShift: canCloseThisShift,
                canDrawout,
                onShortcut: onPosShiftShortcut,
              }
            : null
        }
        tillPrinterStatus={
          <>
            {isOwnerOrAdmin ? (
              <WorkTallyPill
                desk="till"
                businessId={business?.id}
                branchId={branchId}
                currency={business?.currency?.trim() || "KES"}
                anchorSelector="[data-pos-cart-target]"
              />
            ) : null}
            <DesktopSyncPill />
            {showTillRecentSales ? (
              <TillRecentSalesButton
                branchId={branchId}
                currency={business?.currency?.trim() || "KES"}
              />
            ) : null}
            <TillPrinterStatus
              compact
              cupsName={
                branches.find((b) => b.id === branchId.trim())?.receipt
                  ?.printerCupsName ?? null
              }
              branchId={branchId.trim() || null}
            />
          </>
        }
        cartTabs={carts.map((c) => ({
          grandTotal: cartSessionGrandTotal(c),
          id: c.id,
          label: cartSessionLabel(c),
          itemCount: cartSessionItemCount(c),
          kind: cartSessionTabKind(c),
          ageMs: cartSessionAgeMs(c),
          tableNo: cartSessionTableNumber(c),
          tableId: c.tableId ?? null,
          tableName: c.tableName ?? null,
          syncStatus: c.syncStatus,
          mpesa:
            c.stkPushStatus === "confirmed"
              ? ("paid" as const)
              : isCartAwaitingTill(c)
                ? ("listening" as const)
                : undefined,
        }))}
        activeCartId={activeCartId}
        canCreateCart={carts.length < MAX_CARTS}
        onCreateCart={createCart}
        onSwitchCart={switchCart}
        onRemoveCart={removeCart}
        onOpenTable={openTable}
        tableService={hasTableServiceBusiness(business)}
        canManageTables={
          hasPermission(me?.permissions, Permission.RestaurantMenuManage) ||
          hasPermission(me?.permissions, Permission.RestaurantOrdersWrite)
        }
        allowNegativeStock={allowNegativeStock}
        allowPriceEdit={allowPriceEdit}
        allowMpesaCode={allowMpesaCode}
        canPersistShelfPrice={canPersistShelfPrice}
        allowCreateProduct={allowCreateProduct}
        allowRecordSpoils={allowRecordSpoils}
        onOpenSpoils={() => setSpoilsOpen(true)}
        allowAddPhoto={allowAddPhoto}
        onProductPhotoUploaded={(itemId, imageUrl) => {
          setTopProducts((prev) =>
            prev.map((p) =>
              p.id === itemId ? { ...p, thumbnailUrl: imageUrl } : p,
            ),
          );
          setHits((prev) =>
            prev.map((h) =>
              h.id === itemId
                ? { ...h, thumbnailUrl: imageUrl, imageKey: imageUrl }
                : h,
            ),
          );
        }}
        allowCreateSupplier={allowCreateSupplier}
        allowLinkSupplierProducts={allowLinkSupplierProducts}
        allowReceiveSupply={allowReceiveSupply}
        allowCreditTabs={allowCreditTabs}
        allowOrderPad={allowOrderPad}
        canWriteOrderPad={canWriteOrderPad}
        allowSupplierOrder={allowSupplierOrder}
        allowSupplierAutoOrder={allowSupplierAutoOrder}
        allowOrderConfirm={allowOrderConfirm}
        allowClearSale={allowClearSale}
        allowClearAllSales={allowClearAllSales}
        clearableSaleCount={clearableSaleCount}
        allowAirtime={allowAirtime}
        allowWeighedToggle={allowWeighedToggle}
        weighedToggleBusyItemId={weighedToggleBusyItemId}
        onToggleWeighed={toggleLineWeighed}
        itemTypes={itemTypes}
        preferredItemTypeId={posItemTypeId}
        cart={{
          lines,
          grandTotal,
          removeLine,
          updateLine,
          payMethod,
          setPayMethod,
          kioskPayAvailable,
          kioskPayHint,
          stkRails,
          stkRailsError,
          stkConfigId,
          setStkConfigId,
          mpesaRef,
          setMpesaRef,
          splitPay,
          setSplitPay,
          cashSplitStr,
          setCashSplitStr,
          mpesaSplitStr,
          setMpesaSplitStr,
          splitMpesaRef,
          setSplitMpesaRef,
          walletSplitStr,
          setWalletSplitStr,
          tabSplitStr,
          setTabSplitStr,
          cashTenderStr,
          setCashTenderStr,
          payableTotal,
          creditChangeToWallet,
          setCreditChangeToWallet,
          stkAreaCode,
          setStkAreaCode,
          stkPhone,
          setStkPhone,
          stkPushStatus,
          stkPushError,
          stkLockedAmount,
          onStkPush,
          onCancelInFlightMpesa: () => cancelInFlightMpesa("M-Pesa cancelled"),
          canLookupCustomers,
          canManageCustomers,
          canCreateRemoteBill,
          billLabel,
          setBillLabel,
          billPhone,
          setBillPhone,
          customerPhoneQuery,
          setCustomerPhoneQuery,
          customerHits,
          customerNoPhoneMatch,
          customerRegisterName,
          setCustomerRegisterName,
          customerRegisterPhone,
          setCustomerRegisterPhone,
          customerSearchBusy,
          customerRegisterBusy,
          phoneVerificationSent,
          phoneVerificationCode,
          setPhoneVerificationCode,
          phoneVerificationChannel,
          phoneVerificationCooldownUntil,
          requirePhoneVerificationForNewTabCustomers: requirePhoneVerification,
          allowSearchCustomersByName: flexibleCustomerFind,
          captureCustomerForCashAndMpesa: captureCustomerAtCheckout,
          customerNameOnReceipt: Boolean(
            branches.find((b) => b.id === branchId.trim())?.receipt
              ?.customerNameOnReceipt,
          ),
          onSearchCustomers: () => void onSearchCustomers(),
          onSendPhoneVerification: () => void onSendPhoneVerification(),
          onRegisterCustomer: () => void onRegisterCustomer(),
          selectedCustomer,
          setSelectedCustomer,
          onComplete: () => void onComplete().catch(() => undefined),
          canCompleteSale,
          loading,
          outboxCount,
          outboxBusy,
          onRetryOutbox: () => void onRetryOutbox().catch(() => undefined),
          error,
          notice,
          canVoid,
          lastSale,
          lastReceipt,
          lastSaleCustomerName,
          voidNotes,
          setVoidNotes,
          onVoidLastSale: () => void onVoidLastSale().catch(() => undefined),
          voidLoading,
          onDownloadReceiptPdf: () =>
            void onDownloadReceiptPdf().catch(() => undefined),
          receiptLoading,
          onStartNewSale,
          onReadyForNextSale,
          onClearSale,
          onOpenShift: () => onPosShiftShortcut("open-shift"),
          stockOverrideError,
          onOverrideStock: () =>
            void onComplete({
              skipBranchConfirm: true,
              skipBelowCostConfirm: true,
              allowOutOfStock: true,
            }).catch(() => undefined),
          onEnableOutOfStockSales: async () => {
            try {
              await updateBusiness({
                inventory: { stockLevels: { allowNegativeStock: true } },
              });
              await refreshSession();
              toast.success("Selling when out of stock is on.");
              await onComplete({
                skipBranchConfirm: true,
                skipBelowCostConfirm: true,
                allowOutOfStock: true,
              });
            } catch (e) {
              toast.error(
                e instanceof Error ? e.message : "Could not turn that on.",
              );
            }
          },
          phoneVerificationOverrideError,
          canOverridePhoneVerification,
          onOverridePhoneVerification: () =>
            void onRegisterCustomer({ skipPhoneVerification: true }).catch(
              () => undefined,
            ),
          receiptPrinter: {
            cupsName:
              branches.find((b) => b.id === branchId.trim())?.receipt
                ?.printerCupsName ?? null,
            branchId: branchId.trim() || null,
          },
          whatsappReceiptEnabled: Boolean(
            branches.find((b) => b.id === branchId.trim())?.receipt
              ?.whatsappReceiptEnabled,
          ),
        }}
      />
      {allowRecordSpoils ? (
        <WhenOpened open={spoilsOpen}>
          <CashierSpoilsDrawer
            open={spoilsOpen}
            onOpenChange={setSpoilsOpen}
            branchId={branchId}
            currency={currency}
            online={online}
          />
        </WhenOpened>
      ) : null}
      {useTillChrome ? (
        <>
          <WhenOpened open={openShiftModal}>
            <OpenShiftModal
              open={openShiftModal}
              onClose={() => {
                setOpenShiftModal(false);
                setOpenShiftGate(false);
                setFirstSaleFloatMode(false);
                setOpenShiftExplain(false);
                // Closed without opening: let whatever was waiting on the shift stand down.
                completeSetup("shift", false);
              }}
              requireAction={openShiftGate}
              allowZeroFloat={firstSaleFloatMode}
              explain={openShiftExplain}
              onSkipShifts={
                turnOffShifts
                  ? async () => {
                      await turnOffShifts();
                      completeSetup("shift", true);
                    }
                  : undefined
              }
              branches={branches.filter((b) => b.active)}
              preferredBranchId={branchId?.trim() || null}
              lockBranchSelectionTo={
                branchLockedRole ? (me?.branchId ?? null) : null
              }
              onOpened={() => {
                const wasFirstSale = firstSaleFloatMode;
                setOpenShiftModal(false);
                setOpenShiftGate(false);
                setFirstSaleFloatMode(false);
                setNotice(
                  wasFirstSale
                    ? "Shift open — tap a product to take your first sale."
                    : "Shift opened successfully.",
                );
                if (wasFirstSale) {
                  toast.success("Shift open — tap a product to sell.");
                }
                notifyPosGuidanceResolved("open-shift");
                refetchBranchOpenShift();
              }}
            />
          </WhenOpened>
          <CashierBillsDrawer
            open={billsOpen}
            onOpenChange={setBillsOpen}
            refreshKey={invoiceRefreshKey}
            onSettled={() => setInvoiceRefreshKey((k) => k + 1)}
          />
          <WhenOpened open={handoverModal}>
            <HandoverShiftModal
              open={handoverModal}
              onClose={() => setHandoverModal(false)}
              shift={branchOpenShift}
              onRequested={(h) =>
                setNotice(`Handover sent. ${h.toUserName} signs in here to count and confirm.`)
              }
            />
          </WhenOpened>
          {useTillChrome && !shiftsDisabled && canOpenShift && online && branchShiftSettled ? (
            <IncomingHandoverGate
              branchId={branchId}
              enabled
              refreshKey={`${me?.id ?? ""}:${branchOpenShift?.id ?? "none"}`}
              onAccepted={() => {
                setNotice("You took over this till. Your shift is open.");
                refetchBranchOpenShift();
              }}
            />
          ) : null}
          <WhenOpened open={closeShiftModal}>
            <CloseShiftModal
              open={closeShiftModal}
              onClose={() => {
                setCloseShiftModal(false);
                setStaleClosePrompt(false);
              }}
              onSkipShifts={
                turnOffShifts
                  ? async () => {
                      await turnOffShifts();
                    }
                  : undefined
              }
              shift={branchOpenShift}
              onHandOver={
                branchOpenShift && me?.id && branchOpenShift.openedBy === me.id
                  ? () => {
                      setCloseShiftModal(false);
                      setStaleClosePrompt(false);
                      setHandoverModal(true);
                    }
                  : undefined
              }
              onContinue={
                staleClosePrompt
                  ? () => {
                      if (branchOpenShift) {
                        markStaleShiftContinued(
                          business?.id ?? "",
                          me?.id ?? "",
                          branchOpenShift.id,
                        );
                      }
                      setStaleClosePrompt(false);
                      setCloseShiftModal(false);
                      setNotice("Continuing the open shift.");
                    }
                  : undefined
              }
              onClosed={() => {
                if (branchOpenShift) {
                  clearStaleShiftContinued(
                    business?.id ?? "",
                    me?.id ?? "",
                    branchOpenShift.id,
                  );
                }
                // Closing the shift voids its unfinished sales server-side; wipe
                // local till tabs so abandoned carts do not linger on this register.
                cancelInFlightMpesa("Shift closed");
                const bizId = business?.id?.trim();
                const bid = branchId.trim();
                const uid = me?.id?.trim();
                if (cartLocalMirror && bizId && bid && uid) {
                  for (const cart of carts) {
                    if (cart.lines.length > 0) {
                      void removeMirroredCart(bizId, bid, uid, cart.id);
                    }
                  }
                }
                const fresh = createEmptyCartSession();
                setActiveCartId(fresh.id);
                setCarts([fresh]);
                setPendingSalesRefreshKey((k) => k + 1);
                setCheckoutDrawerOpen(false);
                setCloseShiftModal(false);
                setStaleClosePrompt(false);
                setNotice("Shift closed — unfinished sales on this shift were voided.");
                notifyPosGuidance("open-shift");
                refetchBranchOpenShift();
              }}
            />
          </WhenOpened>
          {branchOpenShift ? (
            <WhenOpened open={drawoutModal}>
              <DrawoutModal
                open={drawoutModal}
                onClose={() => setDrawoutModal(false)}
                shiftId={branchOpenShift.id}
                onCreated={() => {
                  setDrawoutModal(false);
                  setNotice(
                    "Drawout recorded. It is already deducted from the expected till.",
                  );
                  refetchBranchOpenShift();
                }}
              />
            </WhenOpened>
          ) : null}
        </>
      ) : null}
      <Dialog
        open={invoicePlacementChoice != null}
        onOpenChange={(open) => {
          if (!open) setInvoicePlacementChoice(null);
        }}
      >
        <DialogContent className="max-w-sm gap-4 p-5 sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Add forwarded invoice</DialogTitle>
            <DialogDescription>
              {invoicePlacementChoice
                ? `${invoicePlacementChoice.barcodeCode} · ${invoicePlacementChoice.lineCount} item${invoicePlacementChoice.lineCount === 1 ? "" : "s"} · ${currency} ${invoicePlacementChoice.grandTotal.toFixed(2)}. This cart already has items.`
                : "This cart already has items."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:flex-col sm:space-x-0">
            <button
              type="button"
              className="inline-flex w-full items-center justify-center gap-2 rounded-none bg-primary px-3 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
              onClick={() => {
                const choice = invoicePlacementChoice;
                if (!choice) return;
                void loadGroceryInvoiceByBarcode(choice.barcode, {
                  placement: "merge",
                });
              }}
            >
              Add to this cart
            </button>
            <button
              type="button"
              className="inline-flex w-full items-center justify-center gap-2 rounded-none border border-border bg-background px-3 py-2.5 text-sm font-semibold text-foreground hover:bg-muted"
              onClick={() => {
                const choice = invoicePlacementChoice;
                if (!choice) return;
                void loadGroceryInvoiceByBarcode(choice.barcode, {
                  placement: "new",
                });
              }}
            >
              Open in new cart
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );

  // Pharmacy shops: product rows and cart lines read medicine details from this provider.
  const tillBody = (
    <PharmacyTillProvider store={tillStore} branchId={branchId}>
      <CashDrawerOpenWatch
        branchId={branchId}
        shiftId={branchOpenShift?.id ?? null}
        printerName={branches.find((branch) => branch.id === branchId.trim())?.receipt?.printerCupsName}
      />
      {workspaceBody}
    </PharmacyTillProvider>
  );

  if (inShellDrawer) {
    const showBusinessLink =
      isOwnerOrAdmin ||
      hasPermission(me?.permissions, Permission.BusinessManageSettings);
    return (
      <CashierMobileChromeProvider>
        <div
          className="relative flex h-full min-h-0 flex-1 flex-col overflow-hidden pos-market-paper"
          style={dialogBrandTheme}
        >
          <div className="min-h-0 flex-1 overflow-hidden">{tillBody}</div>
          <CashierBottomNav
            adminHref={showBusinessLink ? APP_ROUTES.business : null}
            adminLabel="Today"
            onAdminNavigate={
              showBusinessLink
                ? () => {
                    onRequestClose?.();
                    router.push(APP_ROUTES.business);
                  }
                : undefined
            }
          />
        </div>
      </CashierMobileChromeProvider>
    );
  }

  return tillBody;
}
