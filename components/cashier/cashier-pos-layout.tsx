"use client";

import dynamic from "next/dynamic";
import { preloadWhenIdle, WhenOpened } from "@/components/when-opened";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from "react";
import Image from "next/image";
import {
  AlertTriangle,
  ArrowRight,
  BookUser,
  Camera,
  ChevronLeft,
  ClipboardCheck,
  ClipboardList,
  DoorOpen,
  Loader2,
  LogOut,
  Minus,
  Package,
  Pill,
  Plus,
  PlusCircle,
  PackagePlus,
  Pencil,
  ScanLine,
  Info,
  Search,
  ShieldCheck,
  ShoppingCart,
  SlidersHorizontal,
  Stethoscope,
  Table2,
  Trash2,
  Truck,
  Users,
  UserRound,
  Wallet,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { useOptionalPosTillLock } from "@/components/auth/pos-till-lock";
import { CashierFirstSaleDrawer } from "@/components/cashier/cashier-first-sale-drawer";
import { CountUpMoney, formatMoneyAmount } from "@/components/cashier/count-up-money";
import { CashierShelfSkeleton } from "@/components/cashier/cashier-shelf-skeleton";
import { CART_QTY_PORTIONS } from "./cashier-qty-control";
import { KioskWave, KioskWaveLine } from "@/components/ui/kiosk-wave";
import { flyToCart } from "./pos-fly-to-cart";
import { CashierOrderConfirmDrawer } from "@/components/cashier/cashier-order-confirm-drawer";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";
import { PosBarcodeEditDialog } from "@/components/cashier/pos-barcode-edit-dialog";
import { useOptionalDashboard } from "@/components/dashboard-provider";
import { hasPermission, Permission } from "@/lib/permissions";
import { fetchItemById,
  fetchItems,
  itemListThumbnailUrl,
  uploadItemImageFile,
  type CategoryTreeNodeRecord,
  type ItemDetailRecord,
  type ItemSummaryRecord,
  type ItemTypeRecord,
} from "@/lib/api";
import { fetchPosShelfPrice, fetchPosShelfPrices } from "@/lib/pos-shelf-price";
import type { RestaurantTableRecord } from "@/lib/restaurant-api";
import type { CashierPosUiCopy } from "@/lib/cashier-pos-copy";
import {
  cashierItemPrimaryLabel,
  cashierItemTitleParts,
  isPosFamilyParent,
  isPosPackageSellRow,
  isPosSellableSku,
  posAvailablePackages,
} from "@/lib/cashier-item-display";
import {
  formatShelfPriceLabel,
  isHighValueShelfPrice,
  parseShelfAmount,
  shelfPriceToInputString,
  splitShelfPriceDisplay,
} from "@/lib/cashier-shelf-price";
import { posTileThumbUrl } from "@/lib/pos-tile-thumb";
import { CART_STALE_MS, CART_VERY_STALE_MS } from "@/lib/cart-session";
import { useMediaLg } from "@/hooks/use-media-lg";
import { useCashierTables } from "@/hooks/use-cashier-tables";
import { usePosBarcodeWedge } from "@/hooks/use-pos-barcode-wedge";
import { usePosEvents } from "@/hooks/use-pos-events";
import { type TopProductRecord } from "@/lib/top-products";
import { useFeatureFlag } from "@/components/providers/tenant-provider";
import { POS_CASHIER_CAPABILITY_FLAGS } from "@/lib/pos-cashier-capabilities";
import { PosFrequentChips } from "@/components/cashier/pos-frequent-chips";
import { PosSearchHitList } from "@/components/cashier/pos-search-hit-list";
import { PosVariantPicker } from "@/components/cashier/pos-variant-picker";
import {
  salesHair,
  salesInk,
  salesMute,
  salesToolBtnClass,
} from "@/components/sales/sales-surface";
import {
  TillMedicineLine,
  usePharmacyCartSummary,
  usePharmacyTill,
  useTillBlocked,
  useTillMedicine,
  useTillPatient,
} from "@/components/pharmacy/pharmacy-till";
import { pharmacyTillQuickPicks } from "@/lib/pharmacy-till";
import {
  buildPharmacySortLenses,
  pharmacySortGroup,
  type PharmacySortLens,
} from "@/lib/pharmacy-sort";
import type { CareTheme } from "@/lib/care-theme";
import {
  DispensaryCabinet,
  DispensaryDocket,
  pharmacyTherapeuticIcon,
} from "@/components/pharmacy/dispensary-docket";
import { PharmacySortBar } from "@/components/pharmacy/pharmacy-sort-bar";
import { ProductPlaceholderArt } from "@/components/products/product-placeholder-art";
import cartTabMotion from "@/components/cashier/cart-tab-motion.module.css";
import { fullRowsCount } from "@/lib/full-rows";
import { cn } from "@/lib/utils";
import {
  CashierProductModal,
  type CashierProductModalSubmit,
} from "./cashier-product-modal";
import {
  CashierCartDrawer,
  type CashierCartDrawerProps,
} from "./cashier-cart-drawer";
import { CashierCartSidePanel } from "./cashier-cart-side-panel";
import { CashierCounterStage } from "./cashier-counter-stage";
import { CashierReplenishFlow } from "./cashier-replenish-flow";
import { CashierTableDialog } from "./cashier-table-dialog";
import {
  CashierTableRail,
  tableRailRows,
  type CashierTableRailTab,
} from "./cashier-table-rail";
import {
  CashierCurrencySuffix,
  CashierDottedLeader,
} from "./cashier-currency-inline";
import {
  kioskPlaceholderWashClass,
} from "./kiosk-listing-styles";
import { AirtimeQuickAction } from "@/components/airtime/airtime-quick-action";
import type { AirtimeCartPayload } from "@/lib/airtime-cart-line";
import { BarcodeScanner } from "@/components/barcode-scanner";
import { buildCashierTools } from "./cashier-pos-tools";
import { CashierEditPriceModal } from "./cashier-edit-price-modal";
import {
  CASHIER_FOCUS_SELL_EVENT,
  CASHIER_OPEN_CART_EVENT,
  CASHIER_RUN_TOOL_EVENT,
  dispatchCashierCartSummary,
  dispatchCashierTools,
  type CashierMobileToolId,
} from "@/lib/cashier-mobile-events";

// Loaded the first time each is opened (see WhenOpened), and fetched quietly once the
// till is idle so that first open is instant. Keeps them out of the first download.
const loadCashierCreateProductModal = () => import("./cashier-create-product-modal").then((m) => m.CashierCreateProductModal);
const loadCashierSuppliersModal = () => import("./cashier-suppliers-modal").then((m) => m.CashierSuppliersModal);
const loadCashierReceiveTillDrawer = () => import("./cashier-receive-till-drawer").then((m) => m.CashierReceiveTillDrawer);
const loadCashierCreditTabsModal = () => import("./cashier-credit-tabs-modal").then((m) => m.CashierCreditTabsModal);
const loadOrderPadDrawer = () => import("@/components/order-pad/order-pad-drawer").then((m) => m.OrderPadDrawer);
const loadTenantOrderDrawer = () => import("@/components/order/tenant-order-drawer").then((m) => m.TenantOrderDrawer);
const CashierCreateProductModal = dynamic(loadCashierCreateProductModal, { ssr: false });
const CashierSuppliersModal = dynamic(loadCashierSuppliersModal, { ssr: false });
const CashierReceiveTillDrawer = dynamic(loadCashierReceiveTillDrawer, { ssr: false });
const CashierCreditTabsModal = dynamic(loadCashierCreditTabsModal, { ssr: false });
const OrderPadDrawer = dynamic(loadOrderPadDrawer, { ssr: false });
const TenantOrderDrawer = dynamic(loadTenantOrderDrawer, { ssr: false });
const LAZY_DIALOGS_CASHIERPOSLAYOUT = [loadCashierCreateProductModal, loadCashierSuppliersModal, loadCashierReceiveTillDrawer, loadCashierCreditTabsModal, loadOrderPadDrawer, loadTenantOrderDrawer];

const POS_TOOL_CHIP = salesToolBtnClass;

/**
 * Till toolbar: quiet ink actions on the ivory ground, no chip borders. The icon carries the till colour,
 * a hover wash shows the target; groups are split by a hairline, not by boxes.
 */
const POS_QUIET_TOOL_CLASS = cn(
  "pos-press pos-tool inline-flex h-8 items-center gap-1.5 rounded-[2px] border border-transparent px-2 text-[12px] font-medium text-muted-foreground",
  "hover:bg-[rgba(18,26,22,0.05)] hover:text-foreground",
  "focus-visible:outline-none focus-visible:border-[var(--pos-primary,#1d4b3b)]",
  "dark:hover:bg-white/5",
);

const POS_PRIMARY_CHIP_CLASS = POS_QUIET_TOOL_CLASS;

const POS_SECONDARY_CHIP_CLASS = POS_QUIET_TOOL_CLASS;

const POS_SHIFT_CHIP_CLASS = POS_QUIET_TOOL_CLASS;

/** Micro label: counts, roles, section kickers inside the shelf. */
const POS_MICRO_LABEL = cn(
  "text-[9px] font-semibold uppercase tracking-[0.14em] text-muted-foreground",
);

const KIOSK_TILE_SHELL = cn(
  "group relative flex h-full flex-col overflow-hidden border border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_8%,transparent)] bg-[color-mix(in_srgb,var(--card)_94%,#f7f3eb)] text-left transition-[border-color,background-color] duration-150",
  "hover:border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_18%,transparent)] hover:bg-card",
  "focus:outline-none focus-visible:border-[color-mix(in_srgb,var(--pos-primary)_40%,transparent)]",
  "active:bg-[color-mix(in_srgb,var(--pos-paper,#f1ece3)_40%,var(--card))]",
  "dark:border-border/40 dark:bg-card",
);

/**
 * The one line a chemist reads before touching the shelf: is this a prescription sale, is
 * anyone attached to it, and will payment need the pharmacist. A front-shop sale stays quiet.
 */
function PharmacyCounterStrip({
  patient,
  rx,
  otc,
  needs,
  blocked,
  mayDispense,
  online,
  onOpenDesk,
}: {
  patient: { name: string; phone?: string | null; allergies?: string | null } | null;
  rx: number;
  otc: number;
  needs: number;
  blocked: number;
  mayDispense: boolean;
  online: boolean;
  onOpenDesk?: () => void;
}) {
  const quiet = "text-[11px] leading-snug text-muted-foreground";
  return (
    <div
      role="group"
      aria-label="Dispensary status"
      className={cn(
        "flex flex-wrap items-center gap-x-4 gap-y-1 border-b px-3 py-1.5",
        salesHair,
        "bg-[color-mix(in_srgb,var(--pos-paper,#f1ece3)_55%,transparent)] dark:bg-background/60",
      )}
    >
      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#1D4B3B] dark:text-emerald-300">
        <Pill className="size-3.5 shrink-0" strokeWidth={1.75} aria-hidden />
        {rx > 0
          ? `${rx} prescription line${rx === 1 ? "" : "s"}`
          : otc > 0
            ? "Front shop sale"
            : "No medicine yet"}
      </span>
      {rx > 0 && otc > 0 ? (
        <span className={cn(quiet, "tabular-nums")}>{otc} over the counter</span>
      ) : null}
      <span className={cn(quiet, "inline-flex min-w-0 items-center gap-1")}>
        <UserRound className="size-3.5 shrink-0" strokeWidth={1.75} aria-hidden />
        {patient ? (
          <>
            <span className="truncate font-medium text-foreground">{patient.name}</span>
            {patient.phone ? <span className="truncate">· {patient.phone}</span> : null}
            {patient.allergies?.trim() ? (
              <span
                className="inline-flex shrink-0 items-center gap-0.5 font-semibold text-rose-700 dark:text-rose-300"
                title={`Allergy on record: ${patient.allergies.trim()}`}
              >
                <AlertTriangle className="size-3" aria-hidden />
                Allergy
              </span>
            ) : null}
          </>
        ) : (
          "No patient yet"
        )}
      </span>
      {blocked > 0 ? (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700 dark:text-rose-300">
          {blocked === 1 ? "One medicine cannot be sold" : `${blocked} medicines cannot be sold`}
        </span>
      ) : needs > 0 ? (
        <span className={cn(quiet, "inline-flex items-center gap-1")}>
          <ShieldCheck className="size-3.5 shrink-0" strokeWidth={1.75} aria-hidden />
          {mayDispense ? "Record the dispensing at payment" : "Pharmacist approval at payment"}
        </span>
      ) : null}
      {onOpenDesk ? (
        <button
          type="button"
          onClick={onOpenDesk}
          disabled={!online}
          title={online ? "Open the counter book" : "Go online to open the counter book"}
          className={cn(
            "ml-auto inline-flex h-9 shrink-0 items-center gap-1.5 border border-[#1D4B3B]/25 px-2.5 text-[11px] font-semibold text-[#1D4B3B] transition-colors sm:h-7 sm:px-2",
            "hover:border-[#1D4B3B]/50 hover:bg-[#1D4B3B]/5 disabled:opacity-40 disabled:hover:border-[#1D4B3B]/25 disabled:hover:bg-transparent",
            "focus-visible:outline-none focus-visible:border-[#1D4B3B]",
            "dark:border-emerald-300/30 dark:text-emerald-300 dark:hover:border-emerald-300/60 dark:hover:bg-emerald-300/10",
          )}
        >
          <BookUser className="size-3.5 shrink-0" strokeWidth={1.75} aria-hidden />
          Counter book
        </button>
      ) : null}
    </div>
  );
}

/** Match HID wedge MIN_CODE_LEN — skip plain name searches like "milk". */
function looksLikeScannedCode(raw: string): boolean {
  const t = raw.trim();
  if (t.length < 4) return false;
  if (/^GI-/i.test(t)) return true;
  const compact = t.replace(/[\s-]/g, "");
  if (/^\d{4,}$/.test(compact)) return true;
  // Compact alphanumeric / SKU codes must include a digit.
  return (
    !/\s/.test(t) &&
    /\d/.test(t) &&
    /^[A-Za-z0-9._/-]+$/.test(t)
  );
}

export type CashierPosShiftLinksProps = {
  branchId: string;
  branchSelected: boolean;
  hasOpenShift: boolean;
  shiftLoading: boolean;
  canOpenShift: boolean;
  canCloseShift: boolean;
  canDrawout: boolean;
  /** Open shift / drawout / close flows in-place (no redirect to Shifts). */
  onShortcut: (
    action: "new-drawout" | "open-shift" | "close-shift" | "open-drawer",
  ) => void;
};

export type CashierPosLayoutProps = {
  /** Page heading (default: Point of sale). */
  pageTitle?: string;
  /** Health format, when this till should wear the care theme. */
  careTheme?: CareTheme | null;
  /** Changes after a successful auto-print; closes checkout for the next sale. */
  checkoutCompletedKey?: number;
  /** Controlled pay / checkout drawer (till listen + layout share one source of truth). */
  checkoutDrawerOpen: boolean;
  onCheckoutDrawerOpenChange: (open: boolean) => void;
  /** When true, lifts fixed cart controls above the dashboard mobile bottom nav. */
  embeddedInDashboard?: boolean;
  /** Hosted inside the full-screen shell drawer — no shell chrome of its own. */
  inDrawer?: boolean;
  /** Brand CSS variables on the layout root (POS primary colors). */
  brandTheme?: CSSProperties;
  /**
   * Shelf is the picture till. Counter is the three-column till: products,
   * sizes, and the sale. Tables is the shelf with the open sales as a column of
   * bar tables down the left (from `xl`; narrower screens keep the strip).
   */
  presentation?: "shelf" | "counter" | "tables";
  /** Compact pending-invoice / draft controls (ledger header). */
  toolbarExtras?: ReactNode;
  online: boolean;
  /** Extra offline hint (e.g. draft mirror pending sync). */
  offlineBanner?: string | null;
  /** Cloud cashier: till bridge + CUPS printer readiness. */
  tillPrinterStatus?: React.ReactNode;
  currency: string;
  uiCopy: CashierPosUiCopy;
  activeBranchName: string;
  branchesLoading: boolean;
  branchSelected: boolean;
  /** Used to resolve branch-scoped shelf prices in the add-item modal. */
  branchId: string;
  /** Scopes local frequent-item cache pruning when pricing returns "Item not found". */
  businessId?: string | null;
  onStalePosItem?: (itemId: string) => void;
  /** Brand CSS variables for portaled dialogs (must be set on each modal root). */
  dialogBrandTheme: CSSProperties;
  /** Pharmacy: open the counter book (people, refills and bookings). */
  onOpenPharmacyDesk?: () => void;

  search: string;
  setSearch: (v: string) => void;
  hits: ItemSummaryRecord[];
  searchBanner: string | null;
  topProducts: TopProductRecord[];
  topProductsLoading?: boolean;
  topProductsTitle?: string;
  topProductsSubtitle?: string;
  /** When true, the top sellers panel is shown even while loading or empty. */
  alwaysShowTopProducts?: boolean;
  addLine: (
    item: ItemSummaryRecord,
    qty?: number,
    unitPrice?: string,
  ) => boolean;
  onAddAirtimeToCart?: (payload: AirtimeCartPayload) => boolean;

  canBrowseCategories: boolean;
  categoryRoots: CategoryTreeNodeRecord[];
  visibleCategoryTiles: CategoryTreeNodeRecord[];
  categoryBrowseStack: CategoryTreeNodeRecord[];
  setCategoryBrowseStack: React.Dispatch<
    React.SetStateAction<CategoryTreeNodeRecord[]>
  >;
  applySubtreeFilter: (id: string, label: string) => void;
  clearCategoryFilter: () => void;
  categoryFilterId: string | null;
  categoryFilterLabel: string | null;
  categoryTreeBusy: boolean;
  categoryBrowseParentId: string | null;
  /** When true, aisle filter stays active after add-to-cart. */
  keepAisleFilter?: boolean;
  onKeepAisleFilterChange?: (keep: boolean) => void;
  /** When set, catalog hits (search / aisle / type-only browse) are limited to this item type. */
  typeFilterId: string | null;
  typeFilterLabel: string | null;
  /** Optional local clear action. If omitted, the type badge is read-only (e.g., driven by the global header). */
  clearTypeFilter?: () => void;
  /** Shift / drawer shortcuts (cashier); opens modals in-place via {@link CashierPosShiftLinksProps.onShortcut}. */
  posShiftLinks: CashierPosShiftLinksProps | null;

  /** Multi-cart tab strip data. The tables till renders these as its table rail. */
  cartTabs: CashierTableRailTab[];
  activeCartId: string;
  canCreateCart: boolean;
  onCreateCart: () => void;
  onSwitchCart: (id: string) => void;
  onRemoveCart: (id: string) => void;
  /** The shop seats people (a restaurant or bar): the tables till lists its floor tables. */
  tableService?: boolean;
  /** `restaurant.menu.manage`: may add a table, rename it or give it a picture. */
  canManageTables?: boolean;
  /** Open (or find) the bill for a floor table. */
  onOpenTable?: (table: { id: string; name: string }) => void;
  /** When true, cart quantity is not capped by on-hand stock. */
  allowNegativeStock?: boolean;
  /** Override shelf unit prices (permission or admin flag). */
  allowPriceEdit?: boolean;
  /** Cashiers may type an M-Pesa transaction code. Off until the shop enables it. */
  allowMpesaCode?: boolean;
  /**
   * Admins with pricing.sell_price.set may also write the shelf price
   * when editing a cart line from POS.
   */
  canPersistShelfPrice?: boolean;
  /** Quick-create products from POS. */
  allowCreateProduct?: boolean;
  /** Write off stock from the till — a spoils slip beside the sale. */
  allowRecordSpoils?: boolean;
  /** Open the till's spoils slip (owned by the workspace above the layout). */
  onOpenSpoils?: () => void;
  /**
   * Owners/admins may upload product photos from shelf tiles when the
   * business setting is enabled.
   */
  allowAddPhoto?: boolean;
  /** Optimistic thumbnail update after a successful POS photo upload. */
  onProductPhotoUploaded?: (itemId: string, imageUrl: string) => void;
  /** Create suppliers from POS (cashier modal). */
  allowCreateSupplier?: boolean;
  /** Link catalog products to suppliers from POS. */
  allowLinkSupplierProducts?: boolean;
  /** Receive / post Path B supplies from POS. */
  allowReceiveSupply?: boolean;
  /** View / propose credit tab clearances from POS. */
  allowCreditTabs?: boolean;
  /** Open the shared shopping-list order pad. */
  allowOrderPad?: boolean;
  /** Allow adding / removing lines on the shared order pad. */
  canWriteOrderPad?: boolean;
  /** Path A supplier Order drawer (place PO + WhatsApp). */
  allowSupplierOrder?: boolean;
  /** Cashier automatic supplier ordering (draft from supplier history and stock). */
  allowSupplierAutoOrder?: boolean;
  /** Confirm Path A purchase orders from the till. */
  allowOrderConfirm?: boolean;
  /** One-tap Clear sale beside Checkout / Pay (tenant setting). */
  allowClearSale?: boolean;
  /**
   * When set, Clear / Clear sale voids every open till tab (admin override).
   * Default off so unfinished sales stay accountable.
   */
  allowClearAllSales?: boolean;
  /** Open carts that still have lines (for clear-all affordances). */
  clearableSaleCount?: number;
  /** Offer the airtime chip — the panel hides itself if airtime is switched off. */
  allowAirtime?: boolean;
  /** Mark cart lines as sold by weight (permission or admin flag). */
  allowWeighedToggle?: boolean;
  weighedToggleBusyItemId?: string | null;
  onToggleWeighed?: (lineKey: string) => void;
  itemTypes?: ItemTypeRecord[];
  preferredItemTypeId?: string | null;

  cart: Pick<
    CashierCartDrawerProps,
    | "lines"
    | "grandTotal"
    | "payableTotal"
    | "removeLine"
    | "updateLine"
    | "payMethod"
    | "setPayMethod"
    | "kioskPayAvailable"
    | "kioskPayHint"
    | "stkRails"
    | "stkRailsError"
    | "stkConfigId"
    | "setStkConfigId"
    | "mpesaRef"
    | "setMpesaRef"
    | "splitPay"
    | "setSplitPay"
    | "cashSplitStr"
    | "setCashSplitStr"
    | "mpesaSplitStr"
    | "setMpesaSplitStr"
    | "splitMpesaRef"
    | "setSplitMpesaRef"
    | "walletSplitStr"
    | "setWalletSplitStr"
    | "tabSplitStr"
    | "setTabSplitStr"
    | "cashTenderStr"
    | "setCashTenderStr"
    | "creditChangeToWallet"
    | "setCreditChangeToWallet"
    | "canLookupCustomers"
    | "canManageCustomers"
    | "canCreateRemoteBill"
    | "billLabel"
    | "setBillLabel"
    | "billPhone"
    | "setBillPhone"
    | "customerPhoneQuery"
    | "setCustomerPhoneQuery"
    | "customerHits"
    | "customerNoPhoneMatch"
    | "customerRegisterName"
    | "setCustomerRegisterName"
    | "customerRegisterPhone"
    | "setCustomerRegisterPhone"
    | "customerSearchBusy"
    | "customerRegisterBusy"
    | "phoneVerificationSent"
    | "phoneVerificationCode"
    | "setPhoneVerificationCode"
    | "phoneVerificationChannel"
    | "phoneVerificationCooldownUntil"
    | "requirePhoneVerificationForNewTabCustomers"
    | "allowSearchCustomersByName"
    | "captureCustomerForCashAndMpesa"
    | "customerNameOnReceipt"
    | "onSearchCustomers"
    | "onSendPhoneVerification"
    | "onRegisterCustomer"
    | "selectedCustomer"
    | "setSelectedCustomer"
    | "onComplete"
    | "canCompleteSale"
    | "loading"
    | "outboxCount"
    | "outboxBusy"
    | "onRetryOutbox"
    | "error"
    | "notice"
    | "canVoid"
    | "lastSale"
    | "lastReceipt"
    | "lastSaleCustomerName"
    | "stkAreaCode"
    | "setStkAreaCode"
    | "stkPhone"
    | "setStkPhone"
    | "stkPushStatus"
    | "stkPushError"
    | "stkLockedAmount"
    | "onStkPush"
    | "onCancelInFlightMpesa"
    | "voidNotes"
    | "setVoidNotes"
    | "onVoidLastSale"
    | "voidLoading"
    | "onDownloadReceiptPdf"
    | "receiptLoading"
    | "onStartNewSale"
    | "onReadyForNextSale"
    | "onClearSale"
    | "onOpenShift"
    | "stockOverrideError"
    | "onOverrideStock"
    | "onEnableOutOfStockSales"
    | "phoneVerificationOverrideError"
    | "canOverridePhoneVerification"
    | "onOverridePhoneVerification"
    | "receiptPrinter"
    | "whatsappReceiptEnabled"
  >;
};

/** Only the leading movers carry a rank chip — a ranked list of 24 is noise. */
const TOP_SELLER_RANK_LIMIT = 3;

function tileShelfLine(
  online: boolean,
  prices: Record<string, string>,
  id: string,
  copy: Pick<CashierPosUiCopy, "tileShelfLoading" | "tileShelfEmpty">,
): string {
  if (!online) return copy.tileShelfEmpty;
  if (!(id in prices)) return copy.tileShelfLoading;
  return prices[id] ? prices[id] : copy.tileShelfEmpty;
}

/** Shelf price under the title — supporting, never overlaid on the photo. */
function KioskTileShelfPrice({
  shelfLine,
  compact = false,
}: {
  shelfLine: string;
  compact?: boolean;
}) {
  const { amount, code } = splitShelfPriceDisplay(shelfLine);
  if (!amount) {
    if (!shelfLine.trim()) return null;
    return (
      <p
        className={cn(
          "truncate tabular-nums text-muted-foreground",
          compact ? "text-[9px]" : "text-[10px]",
        )}
      >
        {shelfLine}
      </p>
    );
  }
  return (
    <p
      className={cn(
        "pos-tile-price inline-flex max-w-full items-baseline gap-1 truncate font-mono font-semibold tabular-nums tracking-[-0.02em] text-[var(--pos-ink,#1c1915)] dark:text-foreground",
        compact ? "text-[12px]" : "text-[13.5px]",
      )}
    >
      <span className="leading-none">{amount}</span>
      {code ? (
        <span className="font-sans text-[8px] font-semibold uppercase tracking-[0.14em] opacity-55">
          {code}
        </span>
      ) : null}
    </p>
  );
}

/** In-cart qty chip — cart glyph + count (not brand green / not a “rank”). */
function KioskTileCartQty({
  cartQty,
  justAdded,
}: {
  cartQty: number;
  justAdded: boolean;
}) {
  if (cartQty <= 0) return null;
  return (
    <span
      key={cartQty}
      className={cn(
        "pos-tile-qty-badge absolute right-1.5 top-1.5 z-[2] inline-flex h-5 items-center gap-0.5 px-1.5 text-[10px] font-semibold tabular-nums",
        "bg-[var(--pos-ink,#1c1915)] text-[#f7f3eb]",
        "dark:bg-neutral-950 dark:text-white",
        justAdded && "outline outline-1 outline-offset-1 outline-[var(--pos-primary)]",
      )}
      title={`${cartQty} in cart — tap to add another`}
    >
      <ShoppingCart className="size-2.5 shrink-0 opacity-90" aria-hidden />
      <span>{cartQty > 99 ? "99+" : cartQty}</span>
    </span>
  );
}

function tileStockTone(item: ItemSummaryRecord): "out" | "low" | null {
  if (isPosPackageSellRow(item)) {
    const pkgs = posAvailablePackages(item);
    if (pkgs == null) return null;
    if (pkgs <= 0) return "out";
    if (pkgs <= 3) return "low";
    return null;
  }
  const raw = item.stockQty;
  if (raw === undefined || raw === null || raw === "") return null;
  const n = typeof raw === "string" ? Number(raw) : raw;
  if (!Number.isFinite(n)) return null;
  if (n <= 0) return "out";
  if (n <= 5) return "low";
  return null;
}

function KioskTileStockCue({ tone }: { tone: "out" | "low" | null }) {
  if (!tone) return null;
  return (
    <span
      className={cn(
        "pointer-events-none absolute bottom-1.5 left-1.5 z-[2] px-1 py-px text-[8px] font-semibold uppercase tracking-wide",
        tone === "out"
          ? "bg-[var(--pos-ink,#1c1915)] text-[#f7f3eb]"
          : "bg-[color-mix(in_srgb,var(--pos-ink,#1c1915)_12%,transparent)] text-[var(--pos-ink,#1c1915)]",
      )}
    >
      {tone === "out" ? "Out" : "Low"}
    </span>
  );
}

/**
 * Phone shelf stepper — change a line's quantity without leaving the shelf, so
 * a repeat sale ("three more bread") never needs the cart drawer. It overlays
 * the tile media with its own pointer events; the tap-to-add frame underneath
 * still works everywhere else on the tile.
 */
function ShelfQtyStepper({
  qty,
  label,
  onStep,
}: {
  qty: number;
  label: string;
  onStep: (delta: number) => void;
}) {
  const removing = qty <= 1;
  const stepClass =
    "flex w-11 shrink-0 items-center justify-center transition-colors hover:bg-white/15 active:bg-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/70 sm:w-8";
  return (
    <div
      className={cn(
        "pointer-events-auto absolute inset-x-0 bottom-0 z-[3] flex h-11 items-stretch sm:h-8",
        "bg-[var(--pos-ink,#1c1915)] text-[#f7f3eb] dark:bg-neutral-950 dark:text-white",
      )}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        className={stepClass}
        aria-label={
          removing ? `Remove ${label} from the sale` : `One less ${label}`
        }
        title={removing ? "Remove line" : "One less"}
        onClick={(e) => {
          e.stopPropagation();
          onStep(-1);
        }}
      >
        {removing ? (
          <Trash2 className="size-4 sm:size-3.5" aria-hidden />
        ) : (
          <Minus className="size-4 sm:size-3.5" aria-hidden />
        )}
      </button>
      <span
        className="flex min-w-0 flex-1 items-center justify-center text-[13px] font-semibold leading-none tabular-nums sm:text-[11px]"
        aria-label={`${qty} in the sale`}
      >
        {qty}
      </span>
      <button
        type="button"
        className={stepClass}
        aria-label={`One more ${label}`}
        title="One more"
        onClick={(e) => {
          e.stopPropagation();
          onStep(1);
        }}
      >
        <Plus className="size-4 sm:size-3.5" aria-hidden />
      </button>
    </div>
  );
}

/**
 * Camera control only — the file input lives on CashierPosLayout so search
 * result remounts cannot kill an in-flight picker, and so we can blur the
 * focused search field before opening it (iOS/Safari swallows hidden
 * file-input clicks while a text field is focused).
 */
function KioskTileAddPhotoButton({
  itemName,
  compact,
  uploading,
  raised = false,
  onOpenPicker,
}: {
  itemName: string;
  compact: boolean;
  uploading: boolean;
  /** Lift above a shelf stepper parked on the media's bottom edge. */
  raised?: boolean;
  onOpenPicker: () => void;
}) {
  return (
    <button
      type="button"
      disabled={uploading}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onOpenPicker();
      }}
      onPointerDown={(e) => e.stopPropagation()}
      className={cn(
        "pointer-events-auto absolute z-[3] flex items-center justify-center rounded-none border border-white/50 bg-black/55 text-white shadow-sm backdrop-blur-[1px] transition-colors hover:bg-black/70 disabled:opacity-70",
        raised
          ? compact
            ? "right-0.5 bottom-9 size-6"
            : "right-1 bottom-10 size-7 sm:size-8"
          : compact
            ? "right-0.5 bottom-0.5 size-6"
            : "right-1 bottom-1 size-7 sm:size-8",
      )}
      aria-label={`Add photo for ${itemName}`}
      title="Add photo"
    >
      {uploading ? (
        <Loader2
          className={cn(compact ? "size-3" : "size-3.5", "animate-spin")}
        />
      ) : (
        <Camera className={cn(compact ? "size-3" : "size-3.5")} />
      )}
    </button>
  );
}

/** Tile chrome with a sibling pick-button so the camera is not nested in a <button>. */
type PosTileInfo = {
  sku?: string | null;
  barcode?: string | null;
  /** The row came without a barcode field (top-seller rows), so an empty one means "not asked yet", not "none". */
  barcodeUnknown?: boolean;
  category?: string | null;
  /** What the shelf says: price, whether it is on hand, etc. */
  shelf: string;
  weighed?: boolean;
  unitType?: string | null;
};

function nearestFraction(value: number): string | null {
  if (!Number.isFinite(value) || value <= 0 || value > 4) return null;
  let best: { label: string; distance: number } | null = null;
  for (const portion of CART_QTY_PORTIONS) {
    const distance = Math.abs(portion.value - value);
    if (!best || distance < best.distance) best = { label: portion.label, distance };
  }
  if (!best) return null;
  return best.distance / value <= 0.18 ? best.label : null;
}

function FractionArc({ value }: { value: number }) {
  const t = Math.min(1, Math.max(0, value));
  const x = (1 - t) ** 2 * 2 + 2 * (1 - t) * t * 20 + t ** 2 * 38;
  const y = (1 - t) ** 2 * 7 + 2 * (1 - t) * t * -1 + t ** 2 * 7;
  return (
    <svg aria-hidden viewBox="0 0 40 9" className="h-2 w-9 shrink-0 text-[var(--pos-primary,#1d4b3b)]">
      <path d="M2 7 Q 20 -1 38 7" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
      <circle cx={x} cy={y} r="2.1" fill="currentColor" />
    </svg>
  );
}

type PosQuickAdd = { qty: number; label: string; hint: string };

/** Units that mean "sold by measure" when a row has no weighed flag of its own. */
const POS_WEIGHT_UNITS = new Set(["kg", "g", "lb", "l", "ml"]);
const POS_QUICK_ADD: PosQuickAdd[] = [
  { qty: 1, label: "+1", hint: "one" },
  { qty: 10, label: "+10", hint: "ten" },
  { qty: 100, label: "+100", hint: "one hundred" },
];

/** Weighed goods are sold by fraction, not by whole-unit multiples. */
const POS_FRACTION_ADD: PosQuickAdd[] = [
  { qty: 0.25, label: "¼", hint: "a quarter" },
  { qty: 0.5, label: "½", hint: "half" },
  { qty: 0.75, label: "¾", hint: "three quarters" },
  { qty: 1, label: "1", hint: "one" },
];

/** A deterministic, theme-inked barcode from the product's own code. It is decorative: the digits stay readable. */
function PosBarcode({
  value,
  compact = false,
  label = null,
}: {
  value: string;
  compact?: boolean;
  /** "Barcode" or "SKU": which code is printed, so a SKU is not mistaken for something to scan. */
  label?: string | null;
}) {
  const bars = useMemo(() => {
    const seed = value.replace(/\s+/g, "") || "000000000000";
    return Array.from(seed)
      .slice(0, 28)
      .flatMap((char, index) => {
        const code = char.charCodeAt(0);
        return [
          { width: 1 + ((code + index) % 3), height: 64 + ((code * 7 + index * 11) % 34) },
          { width: 1 + ((code * 3 + index) % 2), height: 76 + ((code + index * 5) % 24) },
        ];
      });
  }, [value]);
  return (
    <div className="w-full rounded-[2px] border border-[rgba(28,25,21,0.22)] bg-white px-2 py-1 shadow-[0_4px_10px_-6px_rgba(20,24,22,0.35)]">
      <div
        role="img"
        aria-label={`${label ?? "Code"} ${value}`}
        className={cn("flex items-center justify-center gap-[1px] overflow-hidden", compact ? "h-5" : "h-6")}
      >
        {bars.map((bar, index) => (
          <span
            key={index}
            aria-hidden
            className="block shrink-0 bg-[var(--pos-ink,#1c1915)]"
            style={{ width: `${bar.width}px`, height: `${bar.height}%` }}
          />
        ))}
      </div>
      <p className={cn("truncate text-center font-mono font-semibold tracking-[0.12em] text-[var(--pos-ink,#1c1915)]", compact ? "mt-0 text-[8px]" : "mt-0.5 text-[9px]")}>
        {label === "SKU" ? <span className="mr-1 font-sans tracking-[0.08em] opacity-60">SKU</span> : null}
        {value}
      </p>
    </div>
  );
}

/**
 * Where the till colour meets the paper on the back of a tile: the storefront card's wave. Two curves out of phase,
 * a pale echo of the colour above the paper's edge. Plain SVG with inline-style fills (no color-mix, no mask), so it
 * paints the same on Chrome 109 / Windows 7 and Safari 15.
 */
function PosBackWave({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 200 40"
      preserveAspectRatio="none"
      className={cn("pointer-events-none absolute inset-x-0 bottom-[-1px] w-full", className)}
    >
      <path
        d="M0 18 C 28 4, 58 2, 88 14 S 152 34, 200 10 L200 40 L0 40 Z"
        fillOpacity={0.25}
        style={{ fill: "var(--pos-on-primary, #f4f1ea)" }}
      />
      <path
        d="M0 26 C 34 12, 66 14, 100 26 S 166 40, 200 22 L200 40 L0 40 Z"
        style={{ fill: "var(--pos-paper, #fcfaf5)" }}
      />
    </svg>
  );
}

function PosTileFrame({
  onPick,
  onPickQuantity,
  onRemoveQuantity,
  cartQty = 0,
  ariaLabel,
  title,
  className,
  itemId,
  info,
  compact = false,
  children,
}: {
  onPick: (source?: HTMLElement | null) => void;
  /** Add a multiple from the back without leaving the card. */
  onPickQuantity?: (qty: number, source?: HTMLElement | null) => void;
  /** Remove a multiple from the back without leaving the card. */
  onRemoveQuantity?: (qty: number) => void;
  cartQty?: number;
  ariaLabel: string;
  title: string;
  className?: string;
  /** Catalogue item on the tile; a pharmacy till will not add a medicine it cannot sell. */
  itemId?: string;
  info?: PosTileInfo;
  compact?: boolean;
  children: ReactNode;
}) {
  const medicineBlocked = useTillBlocked(itemId);
  const medicine = useTillMedicine(itemId);
  const prescriptionBadge =
    medicine?.dispensingClass === "PRESCRIPTION_ONLY" || medicine?.dispensingClass === "CONTROLLED";
  const rootRef = useRef<HTMLDivElement>(null);
  const [flipped, setFlipped] = useState(false);
  const [mode, setMode] = useState<"add" | "remove" | "custom">("add");
  const [customAmount, setCustomAmount] = useState("");
  const [resolved, setResolved] = useState<{
    weighed: boolean;
    unitType: string | null;
    barcode: string | null;
  } | null>(null);
  const [metaChecked, setMetaChecked] = useState(false);
  const closeFlip = () => setFlipped(false);
  const needsBarcode = Boolean(info?.barcodeUnknown) && !info?.barcode?.trim();
  /**
   * Top-product rows lack the barcode, and older ones the weighed flag; the card asks the catalogue only when it is
   * turned over.
   */
  useEffect(() => {
    if (!flipped || !itemId || (info?.weighed != null && !needsBarcode) || resolved) return;
    let active = true;
    void fetchItemById(itemId, { toast: false })
      .then((detail) => {
        if (active) {
          setResolved({
            weighed: detail.isWeighed === true,
            unitType: detail.unitType ?? null,
            barcode: detail.barcode?.trim() || null,
          });
        }
      })
      .catch(() => {
        // Keep the whole-unit controls: the shelf still works without the extra lookup.
      })
      .finally(() => {
        if (active) setMetaChecked(true);
      });
    return () => {
      active = false;
    };
  }, [flipped, itemId, info?.weighed, needsBarcode, resolved]);
  // The barcode is what the cashier scans, so it leads; the SKU stands in only for a product that has none.
  // What the cashier saved from this card, if anything: it wins over the row and the lookup until the shelf reloads.
  const [savedBarcode, setSavedBarcode] = useState<string | null | undefined>(undefined);
  const [editingBarcode, setEditingBarcode] = useState(false);
  const dashboard = useOptionalDashboard();
  const canEditBarcode =
    Boolean(itemId) &&
    (hasPermission(dashboard?.me?.permissions, Permission.CatalogItemsWrite) ||
      hasPermission(dashboard?.me?.permissions, Permission.CatalogItemsBarcode));
  const barcodeValue =
    savedBarcode !== undefined ? savedBarcode : info?.barcode?.trim() || resolved?.barcode || null;
  const barcodePending =
    savedBarcode === undefined && !barcodeValue && needsBarcode && !metaChecked && Boolean(itemId);
  const codeValue = barcodeValue ?? (barcodePending ? null : info?.sku?.trim() || null);
  const unitType = resolved?.unitType ?? info?.unitType ?? null;
  // The product's own weighed flag decides. Only when a row carries no flag at all (older
  // top-product rows) is the unit used as a hint, and then only a unit of weight or volume:
  // "pcs", "bottle" or a "kg" left behind on a product that is no longer weighed must not
  // turn the tile into a scale.
  const weighedFlag = info?.weighed ?? resolved?.weighed;
  const weighed =
    weighedFlag != null
      ? weighedFlag === true
      : POS_WEIGHT_UNITS.has((unitType ?? "").trim().toLowerCase());
  const quickAdds = weighed ? POS_FRACTION_ADD : POS_QUICK_ADD;
  const metaPending = flipped && info?.weighed == null && !metaChecked && Boolean(itemId);
  const saleQty = weighed
    ? `${Number(cartQty.toFixed(3))}${unitType ? ` ${unitType}` : ""}`
    : String(Math.round(cartQty));
  const unitPrice = parseShelfAmount(info?.shelf ?? "");
  const customMoneyMode = weighed && unitPrice != null && unitPrice > 0;
  const customRaw = Number(customAmount.replace(",", "."));
  const customQty =
    Number.isFinite(customRaw) && customRaw > 0
      ? customMoneyMode
        ? customRaw / unitPrice
        : customRaw
      : null;
  const customFraction = customQty != null && weighed ? nearestFraction(customQty) : null;
  const customPreview =
    customQty == null
      ? customMoneyMode
        ? "Enter a shilling amount"
        : weighed
          ? `Enter ${unitType || "weight"}`
          : "Enter a quantity"
      : weighed
        ? `${Number(customQty.toFixed(3))}${unitType ? ` ${unitType}` : ""}${customFraction ? ` · ${customFraction}` : ""}`
        : `${Math.round(customQty)} ${customQty === 1 ? "unit" : "units"}`;
  const applyCustom = () => {
    if (customQty == null) return;
    if (onPickQuantity) {
      onPickQuantity(customQty, rootRef.current);
    } else {
      closeFlip();
      onPick(rootRef.current);
    }
  };
  return (
    <div
      ref={rootRef}
      data-in-sale={cartQty > 0 ? "true" : undefined}
      className={cn(
        KIOSK_TILE_SHELL,
        "pos-flip-wrap focus-within:border-[color-mix(in_srgb,var(--pos-primary)_40%,transparent)]",
        !flipped && !medicineBlocked && "pos-tile-press",
        medicineBlocked && "cursor-not-allowed",
        className,
      )}
      onClick={medicineBlocked ? undefined : flipped ? closeFlip : () => onPick(rootRef.current)}
    >
      <button
        type="button"
        className={cn("absolute inset-0 z-0", flipped && "pointer-events-none")}
        aria-label={medicineBlocked ? `${title} cannot be sold yet` : ariaLabel}
        title={title}
        disabled={medicineBlocked || flipped}
      />
      {prescriptionBadge ? (
        <span
          className="pointer-events-none absolute bottom-1.5 right-1.5 z-[2] rounded-[2px] bg-[#1D4B3B] px-1 py-px text-[8px] font-semibold uppercase tracking-wide text-[#F7F3EB] dark:bg-emerald-300 dark:text-emerald-950"
          aria-label="Prescription medicine"
          title="Prescription medicine"
        >
          Rx
        </span>
      ) : null}
      <div className="pointer-events-none relative z-[1] flex h-full min-h-0 flex-col">
        {children}
      </div>
      {info && !flipped ? (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            setMode("add");
            setFlipped(true);
          }}
          aria-label={flipped ? `Hide details for ${title}` : `Details and barcode for ${title}`}
          aria-expanded={flipped}
          title="Details & barcode"
          className="pos-tile-info absolute left-1 top-1 z-20 inline-flex size-6 items-center justify-center rounded-[2px] text-[var(--pos-primary,#1d4b3b)]"
        >
          <Info className="size-3.5" strokeWidth={1.75} aria-hidden />
        </button>
      ) : null}
      <KioskWave className="pos-tile-wave absolute inset-x-0 bottom-0 h-1.5 w-full" style={{ color: "var(--pos-primary, #1d4b3b)" }} />
      {info ? (
        <div className="pos-flip-back" data-open={flipped ? "true" : "false"} aria-hidden={!flipped}>
          <div className="flex h-full flex-col bg-[var(--pos-paper,#fcfaf5)]">
            {/* The till colour over the top of the back, ending in a wave the barcode sits on. */}
            <div
              className={cn(
                "relative shrink-0 overflow-hidden bg-[var(--pos-primary,#1d4b3b)] text-[var(--pos-on-primary,#f4f1ea)]",
                compact ? "pb-[1.1rem]" : "pb-[1.5rem]",
              )}
            >
              <svg
                aria-hidden
                viewBox="0 0 2 2"
                className="pointer-events-none absolute -right-[35%] -top-[120%] w-[85%]"
              >
                <circle cx="1" cy="1" r="1" fillOpacity={0.14} style={{ fill: "var(--pos-on-primary, #f4f1ea)" }} />
              </svg>
              <div className={cn("relative z-[1] flex items-center justify-between gap-2", compact ? "min-h-[2rem] px-2 py-1.5" : "min-h-[3rem] px-3 py-2")}>
              <div className="min-w-0">
                <p className={cn("font-semibold leading-snug", compact ? "line-clamp-1 text-[11px]" : "line-clamp-2 text-[12px]")}>{title}</p>
                {info.category && !compact ? <p className="mt-0.5 truncate text-[10px] opacity-80">{info.category}</p> : null}
              </div>
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  closeFlip();
                }}
                aria-label="Close product details"
                className="inline-flex size-6 shrink-0 items-center justify-center rounded-full border border-[var(--pos-on-primary,#f4f1ea)] bg-[rgba(255,255,255,0.12)] text-[var(--pos-on-primary,#f4f1ea)]"
              >
                <X className="size-3.5" aria-hidden />
              </button>
              </div>
              <PosBackWave className={compact ? "h-[1.1rem]" : "h-[1.5rem]"} />
            </div>
            {/* Pulled up so the barcode label rides on the wave, the way the product sits on its plate in the shop. */}
            <div className={cn("relative z-[1] flex min-h-0 flex-1 flex-col overflow-hidden pb-2", compact ? "-mt-[0.7rem] px-2" : "-mt-[0.95rem] px-3")}>
              {barcodePending ? (
                <div
                  aria-label="Looking up barcode"
                  className={cn(
                    "w-full animate-pulse rounded-[2px] border border-[rgba(28,25,21,0.22)] bg-white shadow-[0_4px_10px_-6px_rgba(20,24,22,0.35)]",
                    compact ? "h-[30px]" : "h-[38px]",
                  )}
                />
              ) : (
                canEditBarcode ? (
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      setEditingBarcode(true);
                    }}
                    aria-label={barcodeValue ? `Change barcode for ${title}` : `Add a barcode for ${title}`}
                    title={barcodeValue ? "Change barcode" : "Add barcode"}
                    className="group/code relative block w-full text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--pos-primary,#1d4b3b)]"
                  >
                    <PosBarcode compact={compact} value={codeValue ?? "No code"} label={barcodeValue ? "Barcode" : codeValue ? "SKU" : null} />
                    <span
                      aria-hidden
                      className={cn(
                        "absolute -right-1 -top-1.5 inline-flex items-center gap-0.5 rounded-full bg-[var(--pos-primary,#1d4b3b)] font-bold uppercase leading-none text-[var(--pos-on-primary,#f4f1ea)] shadow-sm ring-2 ring-[var(--pos-paper,#fcfaf5)] transition-transform group-hover/code:scale-105",
                        compact ? "px-1 py-[2px] text-[6.5px] tracking-[0.06em]" : "px-1.5 py-[3px] text-[7.5px] tracking-[0.08em]",
                      )}
                    >
                      {barcodeValue ? <Pencil className="size-2" /> : <Plus className="size-2" />}
                      {barcodeValue ? "Edit" : "Barcode"}
                    </span>
                  </button>
                ) : (
                  <PosBarcode compact={compact} value={codeValue ?? "No code"} label={barcodeValue ? "Barcode" : codeValue ? "SKU" : null} />
                )
              )}
              <div className="mt-auto w-full pt-1">
              <KioskWaveLine className="mb-1 h-[3px] w-full text-[var(--pos-primary,#1d4b3b)] opacity-20" />
              <div className="flex items-center justify-between gap-1">
                <div className="flex min-w-0 flex-col leading-none">
                  <span
                    className={cn(
                      "whitespace-nowrap font-semibold uppercase tracking-[0.1em] text-[var(--pos-muted,#6b6458)]",
                      compact ? "text-[7px]" : "text-[8.5px]",
                    )}
                  >
                    In sale
                  </span>
                  <span
                    key={cartQty}
                    className={cn(
                      "mt-0.5 max-w-[4.5rem] animate-pos-line-in truncate font-bold tabular-nums text-[var(--pos-primary,#1d4b3b)]",
                      compact ? "text-[11px]" : "text-[13px]",
                    )}
                  >
                    {saleQty}
                  </span>
                </div>
                <div
                  role="group"
                  aria-label="Quantity mode"
                  className="inline-flex shrink-0 border border-[var(--pos-primary,#1d4b3b)]"
                >
                  <button
                    type="button"
                    aria-label="Add quantities"
                    title="Add"
                    aria-pressed={mode === "add"}
                    onClick={(event) => {
                      event.stopPropagation();
                      setMode("add");
                    }}
                    className={cn(
                      "inline-flex items-center justify-center",
                      compact ? "h-[18px] w-[17px]" : "h-5 w-5",
                      mode === "add"
                        ? "bg-[var(--pos-primary,#1d4b3b)] text-[var(--pos-on-primary,#f4f1ea)]"
                        : "text-[var(--pos-primary,#1d4b3b)]",
                    )}
                  >
                    <Plus className="size-3" aria-hidden />
                  </button>
                  <button
                    type="button"
                    disabled={cartQty <= 0 || !onRemoveQuantity}
                    aria-label="Remove quantities"
                    title="Remove"
                    aria-pressed={mode === "remove"}
                    onClick={(event) => {
                      event.stopPropagation();
                      setMode("remove");
                    }}
                    className={cn(
                      "inline-flex items-center justify-center border-l border-[var(--pos-primary,#1d4b3b)] disabled:opacity-35",
                      compact ? "h-[18px] w-[17px]" : "h-5 w-5",
                      mode === "remove"
                        ? "bg-[var(--pos-primary,#1d4b3b)] text-[var(--pos-on-primary,#f4f1ea)]"
                        : "text-[var(--pos-primary,#1d4b3b)]",
                    )}
                  >
                    <Minus className="size-3" aria-hidden />
                  </button>
                  <button
                    type="button"
                    aria-label="Custom quantity"
                    title={customMoneyMode ? "Custom shilling amount" : "Custom quantity"}
                    aria-pressed={mode === "custom"}
                    onClick={(event) => {
                      event.stopPropagation();
                      setMode("custom");
                    }}
                    className={cn(
                      "inline-flex items-center justify-center border-l border-[var(--pos-primary,#1d4b3b)]",
                      compact ? "h-[18px] w-[17px]" : "h-5 w-5",
                      mode === "custom"
                        ? "bg-[var(--pos-primary,#1d4b3b)] text-[var(--pos-on-primary,#f4f1ea)]"
                        : "text-[var(--pos-primary,#1d4b3b)]",
                    )}
                  >
                    <SlidersHorizontal className="size-3" aria-hidden />
                  </button>
                </div>
              </div>
              {mode === "custom" ? (
                <div className="mt-1">
                  <div className="flex items-stretch gap-1">
                    <label
                      className="relative flex h-8 min-w-0 flex-1 items-center gap-1 border border-b-0 border-[var(--pos-primary,#1d4b3b)] bg-white px-1.5"
                      onClick={(event) => event.stopPropagation()}
                      onPointerDown={(event) => event.stopPropagation()}
                    >
                      <span className="shrink-0 text-[8px] font-bold uppercase tracking-[0.08em] text-[var(--pos-muted,#6b6458)]">
                        {customMoneyMode ? "KES" : "Qty"}
                      </span>
                      <input
                        type="text"
                        inputMode="decimal"
                        pattern="[0-9]*[.,]?[0-9]*"
                        autoComplete="off"
                        spellCheck={false}
                        value={customAmount}
                        onChange={(event) => {
                          setCustomAmount(
                            event.target.value.replace(/[^0-9.,]/g, "").replace(/,/g, "."),
                          );
                        }}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.preventDefault();
                            applyCustom();
                          }
                        }}
                        placeholder="0"
                        aria-label={
                          customMoneyMode
                            ? `Amount in shillings for ${title}`
                            : `Custom quantity for ${title}`
                        }
                        className="min-w-0 flex-1 bg-transparent text-[12px] font-bold tabular-nums text-[var(--pos-ink,#1c1915)] outline-none placeholder:text-[var(--pos-muted,#6b6458)]/60"
                      />
                      <KioskWaveLine
                        className="absolute inset-x-0 -bottom-[3px] h-[4px] text-[var(--pos-primary,#1d4b3b)]"
                      />
                    </label>
                    <button
                      type="button"
                      disabled={customQty == null || medicineBlocked}
                      onClick={(event) => {
                        event.stopPropagation();
                        applyCustom();
                      }}
                      className="flex h-8 w-9 shrink-0 items-center justify-center bg-[var(--pos-primary,#1d4b3b)] text-[9px] font-bold uppercase tracking-[0.04em] text-[var(--pos-on-primary,#f4f1ea)] disabled:opacity-40"
                    >
                      Add
                    </button>
                  </div>
                  <p
                    aria-live="polite"
                    className="mt-0.5 flex items-center gap-1 truncate text-[8.5px] font-semibold text-[var(--pos-muted,#6b6458)]"
                  >
                    {customFraction ? <FractionArc value={customQty ?? 0} /> : null}
                    <span className="truncate">{customPreview}</span>
                  </p>
                </div>
              ) : metaPending ? (
                <div
                  aria-busy
                  className={cn("mt-1 h-8 animate-pulse border border-dashed border-[var(--pos-primary,#1d4b3b)] opacity-40", compact ? "h-7" : "h-8")}
                />
              ) : (
                <div className={cn("mt-1 grid gap-1", weighed ? "grid-cols-4" : "grid-cols-3")}>
                  {quickAdds.map((add, index) => {
                    const removing = mode === "remove";
                    return (
                      <button
                        key={add.qty}
                        type="button"
                        disabled={medicineBlocked || (removing && cartQty <= 0)}
                        onClick={(event) => {
                          event.stopPropagation();
                          if (removing) {
                            onRemoveQuantity?.(add.qty);
                          } else if (onPickQuantity) {
                            onPickQuantity(add.qty, rootRef.current);
                          } else {
                            closeFlip();
                            onPick(rootRef.current);
                          }
                        }}
                        title={`${removing ? "Remove" : "Add"} ${add.hint}${unitType ? ` (${unitType})` : ""}`}
                        aria-label={`${removing ? "Remove" : "Add"} ${add.hint}${unitType ? ` ${unitType}` : ""} of ${title} ${removing ? "from" : "to"} the sale`}
                        className={cn(
                          "flex items-center justify-center font-bold tabular-nums transition-colors disabled:opacity-40",
                          compact ? "h-7 text-[10px]" : "h-8 text-[11px]",
                          removing
                            ? "border border-[var(--pos-primary,#1d4b3b)] text-[var(--pos-primary,#1d4b3b)] hover:bg-[var(--pos-primary,#1d4b3b)] hover:text-[var(--pos-on-primary,#f4f1ea)]"
                            : index === 0
                              ? "bg-[var(--pos-primary,#1d4b3b)] text-[var(--pos-on-primary,#f4f1ea)]"
                              : "border border-[var(--pos-primary,#1d4b3b)] text-[var(--pos-primary,#1d4b3b)] hover:bg-[var(--pos-primary,#1d4b3b)] hover:text-[var(--pos-on-primary,#f4f1ea)]",
                        )}
                      >
                        {removing ? `−${add.label.replace(/^\+/, "")}` : add.label}
                      </button>
                    );
                  })}
                </div>
              )}
              </div>
              <KioskWave
                className="absolute inset-x-0 bottom-0 h-1.5 w-full"
                style={{ color: "var(--pos-primary, #1d4b3b)" }}
              />
            </div>
          </div>
        </div>
      ) : null}
      {canEditBarcode && itemId ? (
        <PosBarcodeEditDialog
          open={editingBarcode}
          onOpenChange={setEditingBarcode}
          itemId={itemId}
          itemTitle={title}
          currentBarcode={barcodeValue}
          sku={info?.sku?.trim() || null}
          onSaved={(next) => {
            setSavedBarcode(next);
            toast.success(next ? `Barcode saved: ${next}` : "Barcode removed", { duration: 2500 });
          }}
        />
      ) : null}
    </div>
  );
}

function KioskTileMedia({
  title,
  thumb,
  cartQty,
  justAdded,
  stockTone,
  compact = false,
  phone = false,
  canAddPhoto = false,
  itemId,
  photoUploading = false,
  qtyStepper,
  onOpenPhotoPicker,
}: {
  title: string;
  thumb: string | null;
  cartQty: number;
  justAdded: boolean;
  stockTone: "out" | "low" | null;
  compact?: boolean;
  /** Phone shelf: slightly shorter media so 3 seller rows clear the fold. */
  phone?: boolean;
  canAddPhoto?: boolean;
  itemId?: string;
  photoUploading?: boolean;
  /** Replaces the in-cart qty badge: a stepper that edits this line in place. */
  qtyStepper?: ReactNode;
  onOpenPhotoPicker?: () => void;
}) {
  const pharmacy = usePharmacyTill().enabled;
  const medicine = useTillMedicine(itemId);
  const showPill = pharmacy && medicine != null;
  const showAddPhoto =
    canAddPhoto && Boolean(itemId) && Boolean(onOpenPhotoPicker);

  return (
    <div
      className={cn(
        "relative w-full shrink-0 border-b border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_8%,transparent)] bg-[color-mix(in_srgb,var(--pos-paper,#f1ece3)_55%,transparent)] dark:border-border/40 dark:from-muted/30 dark:to-muted/50",
        compact ? (phone ? "aspect-[5/4]" : "aspect-square") : "aspect-[4/3]",
      )}
    >
      {thumb ? (
        <Image
          src={thumb}
          alt=""
          fill
          sizes={
            compact
              ? "(max-width: 640px) 32vw, (max-width: 1024px) 20vw, 12vw"
              : "(max-width: 640px) 34vw, (max-width: 1024px) 18vw, 140px"
          }
          className={cn(
            "object-contain transition-transform duration-300 group-hover:scale-[1.04]",
            compact ? "p-0.5" : "p-1.5",
          )}
          unoptimized
        />
      ) : (
        <span
          className={cn(
            "flex h-full w-full flex-col items-center justify-center gap-1",
            pharmacy
              ? "bg-[#F2F7F4] dark:bg-emerald-950/20"
              : cn("bg-gradient-to-br", kioskPlaceholderWashClass(title)),
          )}
          aria-hidden
        >
          {pharmacy ? (
            <ProductPlaceholderArt
              isPharmacy={showPill}
              className={cn(
                "transition-transform duration-300 group-hover:scale-[1.04]",
                compact ? "size-6" : "size-9 sm:size-10",
              )}
            />
          ) : (
            <Package
              className={cn(
                "opacity-55",
                compact ? "size-5" : "size-7 sm:size-8",
              )}
              strokeWidth={1.5}
            />
          )}
        </span>
      )}
      {qtyStepper ?? (
        <KioskTileCartQty cartQty={cartQty} justAdded={justAdded} />
      )}
      <KioskTileStockCue tone={stockTone} />
      {showAddPhoto && !thumb ? (
        <KioskTileAddPhotoButton
          itemName={title}
          compact={compact}
          uploading={photoUploading}
          raised={qtyStepper != null}
          onOpenPicker={onOpenPhotoPicker!}
        />
      ) : null}
    </div>
  );
}

function KioskTileTitle({
  primary,
  option,
  fullTitle,
  shelfLine,
  rank = null,
  highValue = false,
  compact = false,
  itemId,
}: {
  primary: string;
  option: string | null;
  fullTitle: string;
  shelfLine: string;
  /** Catalogue item, so a pharmacy till can show its class and expiry under the price. */
  itemId?: string;
  /** 1-based place in a ranked shelf; only the leaders are badged. */
  rank?: number | null;
  highValue?: boolean;
  compact?: boolean;
}) {
  return (
    <div className="relative min-w-0 space-y-0.5">
      <p
        className={cn(
          "text-left leading-snug tracking-tight text-[var(--pos-ink,#1c1915)] dark:text-neutral-50",
          compact
            ? "line-clamp-2 text-[11px] font-semibold leading-tight sm:text-[12px]"
            : "line-clamp-3 text-[12px] font-semibold sm:text-[13px]",
        )}
      >
        {primary}
      </p>
      {option ? (
        <p
          className={cn(
            "text-left font-bold leading-snug text-[var(--pos-ink,#1c1915)] dark:text-neutral-100",
            compact
              ? "line-clamp-1 text-[10px] sm:text-[11px]"
              : "line-clamp-2 text-[11px] sm:text-[12px]",
          )}
        >
          {option}
        </p>
      ) : null}
      <div className="flex min-w-0 items-baseline justify-between gap-1">
        <span className="flex min-w-0 items-baseline gap-1">
          {rank != null ? (
            <span
              className={cn(
                "shrink-0 font-mono leading-none tabular-nums text-muted-foreground",
                compact ? "text-[9px]" : "text-[10px]",
              )}
              title={`Number ${rank} seller here`}
            >
              {String(rank).padStart(2, "0")}
            </span>
          ) : null}
          <KioskTileShelfPrice shelfLine={shelfLine} compact={compact} />
        </span>
        {highValue ? (
          <span
            className={cn(
              "shrink-0 font-semibold uppercase tracking-[0.06em] text-muted-foreground",
              compact ? "text-[8px]" : "text-[9px]",
            )}
            title="Confirm price — high-value item"
          >
            Confirm
          </span>
        ) : null}
      </div>
      <TillMedicineLine
        itemId={itemId}
        where="shelf"
        className={cn("mt-0 text-left", compact ? "line-clamp-1 text-[9px]" : "line-clamp-2 text-[10px]")}
      />
      {/* Hover/focus reveal for truncated near-duplicates. */}
      <span
        role="tooltip"
        className={cn(
          "pointer-events-none absolute bottom-[calc(100%+0.25rem)] left-0 z-20 hidden max-w-[14rem] bg-[var(--pos-ink,#1c1915)] px-2 py-1.5 text-left text-[11px] font-medium leading-snug text-[#f7f3eb]",
          "group-hover:block group-focus-visible:block",
        )}
      >
        {fullTitle}
        {shelfLine ? ` · ${shelfLine}` : ""}
      </span>
    </div>
  );
}

function TopSellerTile({
  product,
  onPick,
  onPickQuantity,
  onRemoveQuantity,
  shelfLine,
  rank = null,
  highValue = false,
  cartQty,
  justAdded,
  compact = false,
  phone = false,
  canAddPhoto = false,
  photoUploading = false,
  qtyStepper,
  onOpenPhotoPicker,
}: {
  product: TopProductRecord;
  onPick: (source?: HTMLElement | null) => void;
  onPickQuantity?: (qty: number, source?: HTMLElement | null) => void;
  onRemoveQuantity?: (qty: number) => void;
  shelfLine: string;
  rank?: number | null;
  highValue?: boolean;
  cartQty: number;
  justAdded: boolean;
  compact?: boolean;
  phone?: boolean;
  canAddPhoto?: boolean;
  photoUploading?: boolean;
  qtyStepper?: ReactNode;
  onOpenPhotoPicker?: (itemId: string, itemName: string) => void;
}) {
  const itemLike: ItemSummaryRecord = {
    id: product.id,
    name: product.name,
    sku: product.sku ?? "",
    barcode: product.barcode,
    isWeighed: product.isWeighed,
    unitType: product.unitType ?? undefined,
    variantName: product.variantName ?? undefined,
    brand: product.brand ?? undefined,
    size: product.size ?? undefined,
    packageVariant: product.packageVariant,
    packageUnitsPerSale: product.packageUnitsPerSale ?? undefined,
    variantOfItemId: product.variantOfItemId ?? undefined,
    parentName: product.parentName ?? undefined,
    thumbnailUrl: product.thumbnailUrl ?? null,
    stockQty: product.stockQty ?? undefined,
  };
  const { primary, option } = cashierItemTitleParts(itemLike);
  const title = cashierItemPrimaryLabel(itemLike);
  const thumb = posTileThumbUrl(product.name, product.thumbnailUrl);
  const stockTone = tileStockTone(itemLike);
  return (
    <PosTileFrame
      onPick={onPick}
      onPickQuantity={onPickQuantity}
      onRemoveQuantity={onRemoveQuantity}
      cartQty={cartQty}
      compact={compact}
      itemId={product.id}
      title={title}
      info={{ sku: itemLike.sku, barcode: itemLike.barcode, barcodeUnknown: true, shelf: shelfLine, weighed: itemLike.isWeighed, unitType: itemLike.unitType }}
      ariaLabel={
        cartQty > 0
          ? `${title}, ${cartQty} in cart. Tap to add another. ${shelfLine}`
          : `Add ${title}, ${shelfLine}`
      }
      className={cn(
        cartQty > 0 &&
          "border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_16%,transparent)] bg-[color-mix(in_srgb,var(--pos-paper,#f1ece3)_45%,var(--card))]",
        stockTone === "out" && "opacity-70",
      )}
    >
      <KioskTileMedia
        title={title}
        thumb={thumb}
        cartQty={cartQty}
        justAdded={justAdded}
        stockTone={stockTone}
        compact={compact}
        phone={phone}
        canAddPhoto={canAddPhoto}
        itemId={product.id}
        photoUploading={photoUploading}
        qtyStepper={qtyStepper}
        onOpenPhotoPicker={
          onOpenPhotoPicker
            ? () => onOpenPhotoPicker(product.id, title)
            : undefined
        }
      />
      <div
        className={cn(
          "flex flex-1 flex-col justify-center",
          compact
            ? "min-h-[2.1rem] px-1 py-0.5"
            : "min-h-[4rem] px-2 pb-2 pt-1.5",
        )}
      >
        <KioskTileTitle
          primary={primary}
          option={option}
          fullTitle={title}
          shelfLine={shelfLine}
          rank={rank}
          highValue={highValue}
          compact={compact}
          itemId={product.id}
        />
      </div>
    </PosTileFrame>
  );
}

function SearchHitTile({
  item,
  onPick,
  onPickQuantity,
  onRemoveQuantity,
  shelfLine,
  highValue = false,
  showCategory,
  cartQty,
  justAdded,
  compact = false,
  phone = false,
  canAddPhoto = false,
  photoUploading = false,
  onOpenPhotoPicker,
}: {
  item: ItemSummaryRecord;
  onPick: (source?: HTMLElement | null) => void;
  onPickQuantity?: (qty: number, source?: HTMLElement | null) => void;
  onRemoveQuantity?: (qty: number) => void;
  shelfLine: string;
  highValue?: boolean;
  showCategory: boolean;
  cartQty: number;
  justAdded: boolean;
  compact?: boolean;
  phone?: boolean;
  canAddPhoto?: boolean;
  photoUploading?: boolean;
  onOpenPhotoPicker?: (itemId: string, itemName: string) => void;
}) {
  const thumb = posTileThumbUrl(item.name, itemListThumbnailUrl(item));
  const { primary, option } = cashierItemTitleParts(item);
  const title = cashierItemPrimaryLabel(item);
  const categoryLabel = item.categoryName?.trim() || "Menu";
  const stockTone = tileStockTone(item);
  return (
    <PosTileFrame
      onPick={onPick}
      onPickQuantity={onPickQuantity}
      onRemoveQuantity={onRemoveQuantity}
      cartQty={cartQty}
      compact={compact}
      itemId={item.id}
      title={title}
      info={{ sku: item.sku, barcode: item.barcode, category: item.categoryName, shelf: shelfLine, weighed: item.isWeighed, unitType: item.unitType }}
      ariaLabel={
        cartQty > 0
          ? `${title}, ${cartQty} in cart. Tap to add another. ${shelfLine}`
          : `Add ${title} to cart, ${shelfLine}`
      }
      className={cn(
        cartQty > 0 &&
          "border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_16%,transparent)] bg-[color-mix(in_srgb,var(--pos-paper,#f1ece3)_45%,var(--card))]",
        stockTone === "out" && "opacity-70",
      )}
    >
      <KioskTileMedia
        title={title}
        thumb={thumb}
        cartQty={cartQty}
        justAdded={justAdded}
        stockTone={stockTone}
        compact={compact}
        phone={phone}
        canAddPhoto={canAddPhoto}
        itemId={item.id}
        photoUploading={photoUploading}
        onOpenPhotoPicker={
          onOpenPhotoPicker
            ? () => onOpenPhotoPicker(item.id, title)
            : undefined
        }
      />
      <div
        className={cn(
          "flex flex-1 flex-col justify-center gap-1",
          compact
            ? "min-h-[2.1rem] px-1 py-0.5"
            : "min-h-[4rem] px-2 pb-2 pt-1.5",
          showCategory && (compact ? "min-h-[2.6rem]" : "min-h-[4.5rem]"),
        )}
      >
        <KioskTileTitle
          primary={primary}
          option={option}
          fullTitle={title}
          shelfLine={shelfLine}
          highValue={highValue}
          compact={compact}
          itemId={item.id}
        />
        {showCategory ? (
          <span className="max-w-full truncate text-[9px] font-medium uppercase tracking-wide text-muted-foreground">
            {categoryLabel}
          </span>
        ) : null}
      </div>
    </PosTileFrame>
  );
}

export function CashierPosLayout(props: CashierPosLayoutProps) {
  useEffect(() => preloadWhenIdle(LAZY_DIALOGS_CASHIERPOSLAYOUT), []);
  const {
    pageTitle = "Point of sale",
    careTheme,
    checkoutCompletedKey = 0,
    checkoutDrawerOpen,
    onCheckoutDrawerOpenChange,
    embeddedInDashboard = false,
    inDrawer = false,
    brandTheme,
    presentation = "shelf",
    toolbarExtras,
    online,
    offlineBanner,
    tillPrinterStatus,
    currency,
    uiCopy,
    activeBranchName,
    branchesLoading,
    branchSelected,
    branchId,
    businessId,
    onStalePosItem,
    dialogBrandTheme,
    onOpenPharmacyDesk,
    search,
    setSearch,
    hits,
    searchBanner,
    topProducts,
    topProductsLoading = false,
    topProductsTitle = "Top sellers",
    topProductsSubtitle = "Tap · ranked on this register",
    alwaysShowTopProducts = false,
    addLine,
    onAddAirtimeToCart,
    canBrowseCategories,
    categoryRoots,
    visibleCategoryTiles,
    categoryBrowseStack,
    setCategoryBrowseStack,
    applySubtreeFilter,
    clearCategoryFilter,
    categoryFilterId,
    categoryFilterLabel,
    categoryTreeBusy,
    categoryBrowseParentId,
    keepAisleFilter = false,
    onKeepAisleFilterChange,
    typeFilterId,
    typeFilterLabel,
    clearTypeFilter,
    posShiftLinks,
    cartTabs,
    activeCartId,
    canCreateCart,
    onCreateCart,
    onSwitchCart,
    onRemoveCart,
    tableService = false,
    canManageTables = false,
    onOpenTable,
    allowNegativeStock = false,
    allowPriceEdit = false,
    allowMpesaCode = false,
    canPersistShelfPrice = false,
    allowCreateProduct = false,
    allowRecordSpoils = false,
    onOpenSpoils,
    allowAddPhoto = false,
    onProductPhotoUploaded,
    allowCreateSupplier = false,
    allowLinkSupplierProducts = false,
    allowReceiveSupply = false,
    allowCreditTabs = false,
    allowOrderPad = false,
    canWriteOrderPad = false,
    allowSupplierOrder = false,
    allowSupplierAutoOrder = false,
    allowOrderConfirm = false,
    allowClearSale = true,
    allowClearAllSales = false,
    clearableSaleCount = 0,
    allowAirtime = false,
    allowWeighedToggle = false,
    weighedToggleBusyItemId = null,
    onToggleWeighed,
    itemTypes = [],
    preferredItemTypeId = null,
    cart,
  } = props;

  // Pharmacy is switched on by the provider the till already wraps around every shelf and row.
  const pharmacyStore = usePharmacyTill();
  const pharmacy = pharmacyStore.enabled;
  const clinicTheme = careTheme === "clinic";
  const pharmacyPatient = useTillPatient();
  const pharmacySummary = usePharmacyCartSummary(cart.lines.map((line) => line.itemId));
  const pharmacyQuickPickRoots =
    categoryRoots.length > 0 ? categoryRoots : visibleCategoryTiles;
  const pharmacyQuickPicks = useMemo(
    () => (pharmacy ? pharmacyTillQuickPicks(pharmacyQuickPickRoots) : []),
    [pharmacy, pharmacyQuickPickRoots],
  );

  // Quick drawers are also 1–8 for keyboard-led counters; Esc puts the open drawer back.
  // Typing in any field, or opening a menu or dialog, always keeps the keys for that surface.
  useEffect(() => {
    if (!pharmacy || !online) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.repeat ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey
      ) {
        return;
      }
      const target = event.target;
      if (
        target instanceof Element &&
        target.closest(
          'input, textarea, select, [contenteditable="true"], [role="dialog"], [role="menu"]',
        )
      ) {
        return;
      }
      if (event.key === "Escape") {
        if (categoryFilterId) {
          event.preventDefault();
          clearCategoryFilter();
        }
        return;
      }
      if (search.trim() || typeFilterId?.trim() || !/^[1-9]$/.test(event.key)) {
        return;
      }
      const node = pharmacyQuickPicks[Number(event.key) - 1];
      if (!node) return;
      event.preventDefault();
      if (categoryFilterId === node.id) {
        clearCategoryFilter();
        return;
      }
      setCategoryBrowseStack([]);
      applySubtreeFilter(node.id, node.name);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    pharmacy,
    online,
    categoryFilterId,
    clearCategoryFilter,
    applySubtreeFilter,
    setCategoryBrowseStack,
    search,
    typeFilterId,
    pharmacyQuickPicks,
  ]);

  const [pickedItem, setPickedItem] = useState<ItemSummaryRecord | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const setCheckoutDrawerOpen = useCallback(
    (open: boolean) => {
      onCheckoutDrawerOpenChange(open);
    },
    [onCheckoutDrawerOpenChange],
  );
  const drawerOpen = checkoutDrawerOpen;
  const [pulseCart, setPulseCart] = useState(false);
  const [viewportHeight, setViewportHeight] = useState(0);
  const activeSaleTabRef = useRef<HTMLDivElement>(null);
  const [showScanner, setShowScanner] = useState(false);
  const [justAddedId, setJustAddedId] = useState<string | null>(null);
  const [createProductOpen, setCreateProductOpen] = useState(false);
  const [suppliersOpen, setSuppliersOpen] = useState(false);
  const [receiveTillOpen, setReceiveTillOpen] = useState(false);
  const [receiveTillSupplier, setReceiveTillSupplier] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [creditTabsOpen, setCreditTabsOpen] = useState(false);
  const [orderPadOpen, setOrderPadOpen] = useState(false);
  const [supplierOrderOpen, setSupplierOrderOpen] = useState(false);
  const [orderConfirmOpen, setOrderConfirmOpen] = useState(false);
  const [editPriceKey, setEditPriceKey] = useState<string | null>(null);
  const allowManageSuppliers =
    allowCreateSupplier || allowLinkSupplierProducts || allowReceiveSupply;
  const [tileShelfPrices, setTileShelfPrices] = useState<
    Record<string, string>
  >({});
  const isLg = useMediaLg();
  // Density follows the viewport, not the host: the shell drawer on a phone is
  // a phone screen and gets the compact shelf the /cashier page uses.
  const compactShelf = !embeddedInDashboard || !isLg;
  const searchInputRef = useRef<HTMLInputElement>(null);
  const photoFileInputRef = useRef<HTMLInputElement>(null);
  const pendingPhotoRef = useRef<{ itemId: string; itemName: string } | null>(
    null,
  );
  const [photoUploadingId, setPhotoUploadingId] = useState<string | null>(null);

  const focusSearch = useCallback((select = false) => {
    const el = searchInputRef.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    if (select) {
      el.select();
    }
  }, []);

  const openProductPhotoPicker = useCallback((itemId: string, itemName: string) => {
    pendingPhotoRef.current = { itemId, itemName };
    // iOS/Safari (and some Android WebViews) ignore programmatic file-input
    // clicks while a text field — here, POS search — still has focus.
    searchInputRef.current?.blur();
    const active = document.activeElement;
    if (active instanceof HTMLElement && active !== photoFileInputRef.current) {
      active.blur();
    }
    photoFileInputRef.current?.click();
  }, []);

  const handleProductPhotoFile = useCallback(
    async (file: File | null | undefined) => {
      const pending = pendingPhotoRef.current;
      pendingPhotoRef.current = null;
      if (photoFileInputRef.current) photoFileInputRef.current.value = "";
      if (!file || !pending) return;
      const looksLikeImage =
        file.type.startsWith("image/") ||
        /\.(jpe?g|png|webp|gif|heic|heif|avif)$/i.test(file.name);
      if (!looksLikeImage) {
        toast.error("Choose a photo (JPG, PNG, or HEIC).");
        return;
      }
      setPhotoUploadingId(pending.itemId);
      try {
        const saved = await uploadItemImageFile(pending.itemId, file, {
          altText: pending.itemName,
          primary: true,
        });
        const url = saved.secureUrl?.trim();
        if (!url) {
          toast.error("Upload finished but no image URL was returned.");
          return;
        }
        onProductPhotoUploaded?.(pending.itemId, url);
        toast.success("Photo added");
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Could not upload photo");
      } finally {
        setPhotoUploadingId(null);
      }
    },
    [onProductPhotoUploaded],
  );

  const tillLock = useOptionalPosTillLock();
  const tillLocked = tillLock?.locked === true;

  const scanToCartEnabled = useFeatureFlag(
    POS_CASHIER_CAPABILITY_FLAGS.scanToCart,
  );
  const catalogHybrid = useFeatureFlag(
    POS_CASHIER_CAPABILITY_FLAGS.catalogHybrid,
  );

  const markAdded = useCallback(
    (itemId: string) => {
      setPulseCart(true);
      setJustAddedId(itemId);
      window.setTimeout(() => {
        setJustAddedId((cur) => (cur === itemId ? null : cur));
      }, 700);
      // Mobile: keep the shelf open so cashiers can keep tapping products;
      // cart lives in the bottom tab. Desktop: open the side panel flow.
      if (isLg) {
        window.requestAnimationFrame(() => focusSearch(true));
      }
    },
    [isLg, focusSearch],
  );

  // Guard against concurrent barcode resolves (wedge can fire faster than fetch).
  const barcodeResolveBusyRef = useRef(false);

  const applyBarcodeSearch = useCallback(
    (code: string) => {
      if (tillLocked) return;
      const trimmed = code.trim();
      if (!trimmed) return;

      // ── Special-code guard: delegate to existing handlers ──
      if (/^GI-/i.test(trimmed)) {
        setSearch(trimmed);
        window.requestAnimationFrame(() => focusSearch(true));
        return;
      }

      // ── Scan-to-cart: resolve barcode, auto-add on single match ──
      if (
        scanToCartEnabled &&
        online &&
        branchId &&
        !barcodeResolveBusyRef.current
      ) {
        barcodeResolveBusyRef.current = true;
        const bid = branchId.trim();
        void (async () => {
          let shouldFillSearch = false;
          try {
            const items = await fetchItems(undefined, {
              barcode: trimmed,
              catalogScope: "SKUS_ONLY",
              softAuth: true,
              branchId: bid,
            });
            const sellable = items.filter(isPosSellableSku);

            if (sellable.length === 1) {
              const item = sellable[0]!;
              // Try tile price cache first, then fetch shelf price
              const cachedLabel = tileShelfPrices[item.id] ?? "";
              const shelfLabel: string =
                cachedLabel ||
                (await fetchPosShelfPrice(item.id, bid, {
                  businessId,
                  onStaleItem: onStalePosItem,
                }).then((sp) => {
                  if (!sp) return "";
                  const label =
                    formatShelfPriceLabel(sp.price, currency) ?? "";
                  if (label) {
                    setTileShelfPrices((prev) => ({
                      ...prev,
                      [item.id]: label,
                    }));
                  }
                  return label;
                }));

              const shelfAmount = shelfLabel
                ? shelfPriceToInputString(
                    splitShelfPriceDisplay(shelfLabel).amount,
                  )
                : "";
              if (shelfAmount) {
                const added = addLine(item, 1, shelfAmount);
                if (added) {
                  markAdded(item.id);
                  return; // success — silent add, done
                }
                // addLine returned false (e.g. stock cap) — fill search
              } else {
                // No shelf price → open product modal for cashier to set price
                setPickedItem(item);
                setModalOpen(true);
                return;
              }
            } else if (sellable.length === 0) {
              toast.error("Barcode not found in catalog", { duration: 2500 });
            }
            // 0 or 2+ matches → fill search so cashier can pick
            shouldFillSearch = true;
          } catch {
            toast.error("Could not look up barcode", { duration: 2500 });
            shouldFillSearch = true;
          } finally {
            barcodeResolveBusyRef.current = false;
          }
          if (shouldFillSearch) {
            setSearch(trimmed);
            window.requestAnimationFrame(() => focusSearch(true));
          }
        })();
        return;
      }

      // ── Fallback: fill search (original behaviour) ──
      setSearch(trimmed);
      window.requestAnimationFrame(() => focusSearch(true));
    },
    [
      tillLocked,
      scanToCartEnabled,
      online,
      branchId,
      setSearch,
      focusSearch,
      addLine,
      tileShelfPrices,
      currency,
      businessId,
      onStalePosItem,
      markAdded,
    ],
  );

  usePosBarcodeWedge({
    enabled:
      !tillLocked &&
      !drawerOpen &&
      !modalOpen &&
      !showScanner &&
      !createProductOpen &&
      !suppliersOpen &&
      !receiveTillOpen &&
      !creditTabsOpen &&
      !orderPadOpen &&
      !supplierOrderOpen &&
      !orderConfirmOpen &&
      editPriceKey == null,
    onScan: applyBarcodeSearch,
    searchInputRef,
  });

  useEffect(() => {
    if (tillLocked) {
      return;
    }
    focusSearch();
  }, [focusSearch, tillLocked]);

  const hitIdsKey = useMemo(
    () =>
      [...hits]
        .map((h) => h.id)
        .sort()
        .join(","),
    [hits],
  );
  const topIdsKey = useMemo(
    () =>
      [...topProducts]
        .map((p) => p.id)
        .sort()
        .join(","),
    [topProducts],
  );

  const onStalePosItemRef = useRef(onStalePosItem);
  onStalePosItemRef.current = onStalePosItem;

  const cartQtyByItem = useMemo(() => {
    const map = new Map<string, number>();
    for (const line of cart.lines) {
      const q = Number(line.quantity);
      if (!Number.isFinite(q) || q <= 0) continue;
      map.set(line.itemId, (map.get(line.itemId) ?? 0) + q);
    }
    return map;
  }, [cart.lines]);

  /**
   * Item id → the one line a shelf tile may step. Airtime and weighed lines
   * stay in the cart drawer, where their units (credits, kg) have a keypad, and
   * an item split across two lines (its price was edited) keeps the plain qty
   * badge so one tap never changes the wrong line.
   */
  const shelfLineByItem = useMemo(() => {
    const map = new Map<string, CashierCartDrawerProps["lines"][number]>();
    const ambiguous = new Set<string>();
    for (const line of cart.lines) {
      if (line.kind === "airtime") continue;
      if (line.item?.isWeighed === true) continue;
      if (map.has(line.itemId)) {
        ambiguous.add(line.itemId);
        continue;
      }
      map.set(line.itemId, line);
    }
    for (const itemId of ambiguous) map.delete(itemId);
    return map;
  }, [cart.lines]);

  const shelfPeerAmounts = useMemo(() => {
    const amounts: number[] = [];
    for (const line of Object.values(tileShelfPrices)) {
      const n = parseShelfAmount(line);
      if (n != null && n > 0) amounts.push(n);
    }
    return amounts;
  }, [tileShelfPrices]);

  const isHighValueTile = useCallback(
    (shelfLine: string) => {
      const n = parseShelfAmount(shelfLine);
      if (n == null) return false;
      return isHighValueShelfPrice(n, shelfPeerAmounts);
    },
    [shelfPeerAmounts],
  );

  const sharedCategoryLabel = useMemo(() => {
    if (hits.length < 2) return null;
    const first = hits[0]?.categoryName?.trim() || "";
    if (!first) return null;
    return hits.every((h) => (h.categoryName?.trim() || "") === first)
      ? first
      : null;
  }, [hits]);

  const [sortLens, setSortLens] = useState<PharmacySortLens>("treats");
  const [sortValue, setSortValue] = useState<string | null>(null);

  // An open drawer's hits carry no ingredient or form. The till store already learns each
  // visible medicine for its line, so subscribe to that knowledge instead of asking again.
  useSyncExternalStore(
    pharmacyStore.subscribe,
    () =>
      hits
        .map((hit) => {
          const medicine = pharmacyStore.get(hit.id);
          return medicine
            ? `${medicine.genericName ?? ""}|${medicine.dosageForm ?? ""}|${medicine.dispensingClass}`
            : "";
        })
        .join(";"),
    () => "",
  );
  useEffect(() => {
    if (!pharmacy || !categoryFilterId) return;
    for (const hit of hits) pharmacyStore.request(hit.id);
  }, [pharmacy, categoryFilterId, hits, pharmacyStore]);

  const pharmacySortRecords = hits.map((hit) => {
    const medicine = pharmacyStore.get(hit.id);
    return {
      id: hit.id,
      name: hit.name,
      genericName: medicine?.genericName ?? null,
      dosageForm: medicine?.dosageForm ?? null,
      dispensingClass: medicine?.dispensingClass ?? null,
    };
  });
  const pharmacySortLenses = useMemo(
    () =>
      pharmacy && categoryFilterId && !search.trim()
        ? buildPharmacySortLenses(pharmacySortRecords, categoryFilterLabel)
        : [],
    [pharmacy, categoryFilterId, search, pharmacySortRecords, categoryFilterLabel],
  );
  const activePharmacySortLens =
    pharmacySortLenses.find((choice) => choice.lens === sortLens) ??
    pharmacySortLenses[0] ??
    null;
  const activePharmacySortValue =
    activePharmacySortLens &&
    sortValue &&
    activePharmacySortLens.options.some((option) => option.key === sortValue)
      ? sortValue
      : null;
  const pharmacySortKeyByItemId = useMemo(() => {
    const byId = new Map<string, string>();
    if (!activePharmacySortLens) return byId;
    for (const record of pharmacySortRecords) {
      byId.set(
        record.id,
        pharmacySortGroup(activePharmacySortLens.lens, record, categoryFilterLabel),
      );
    }
    return byId;
  }, [pharmacySortRecords, activePharmacySortLens, categoryFilterLabel]);
  const visibleHits = activePharmacySortValue
    ? hits.filter(
        (hit) => pharmacySortKeyByItemId.get(hit.id) === activePharmacySortValue,
      )
    : hits;

  useEffect(() => {
    setSortValue(null);
  }, [categoryFilterId]);

  const hasSearch =
    search.trim().length > 0 ||
    categoryFilterId != null ||
    Boolean(typeFilterId?.trim());
  const showCatalog = !hasSearch;

  const [variantPicker, setVariantPicker] = useState<
    | {
        parent: ItemSummaryRecord;
        /** Detail already fetched (chip parent check) so the picker skips its own fetch. */
        preloaded?: ItemDetailRecord;
      }
    | null
  >(null);
  /** Session cache of "is this item a group-label parent?" from chip lookups. */
  const parentCheckCache = useRef(new Map<string, boolean>());

  const handlePickItem = (
    item: ItemSummaryRecord,
    presetShelfLine?: string,
    qty = 1,
    source?: HTMLElement | null,
  ) => {
    if (isPosFamilyParent(item)) {
      // Family header — open the size picker instead of adding a non-sellable row.
      setVariantPicker({ parent: item });
      return;
    }
    if (!isPosSellableSku(item)) {
      toast.error("This product is not for sale. Choose a size or flavour.");
      return;
    }
    // A fraction can only post as a fraction when the line knows it is weighed. If the list row predates the
    // metadata, resolve it once before adding; otherwise addLine would round 0.25 up to 1.
    if (qty > 0 && Math.abs(qty - Math.round(qty)) > 0.0005 && item.isWeighed !== true && online && branchId?.trim()) {
      void fetchItemById(item.id, { branchId: branchId.trim(), toast: false })
        .then((detail) => {
          if (isPosFamilyParent(detail)) {
            setVariantPicker({
              parent: { ...item, isWeighed: detail.isWeighed, unitType: detail.unitType ?? undefined },
              preloaded: detail,
            });
            return;
          }
          handlePickItem(
            { ...item, isWeighed: detail.isWeighed, unitType: detail.unitType ?? undefined },
            presetShelfLine,
            qty,
            source,
          );
        })
        .catch(() => {
          toast.error("Could not check whether this item is sold by weight.");
        });
      return;
    }

    const shelfLine = presetShelfLine ?? tileShelfPrices[item.id];
    const shelfAmount = shelfLine
      ? shelfPriceToInputString(splitShelfPriceDisplay(shelfLine).amount)
      : "";
    const canQuickAdd =
      Boolean(shelfAmount) && online && !isPosPackageSellRow(item);
    if (canQuickAdd) {
      const added = addLine(item, qty, shelfAmount);
      if (added) {
        markAdded(item.id);
        flyToCart(source, cashierItemPrimaryLabel(item), item.id);
      }
      return;
    }
    setPickedItem(item);
    setModalOpen(true);
  };

  /**
   * Pick from a top-product chip/tile. Chips never carry `groupLabelOnly`
   * (`TopProductRecord` has no such field), so for rows without a variant
   * parent we lazily check the catalog once per session: a family parent
   * opens the size picker instead of adding a non-sellable family header.
   */
  const handleTopProductPick = (
    product: TopProductRecord,
    qty = 1,
    source?: HTMLElement | null,
  ) => {
    const item: ItemSummaryRecord = {
      id: product.id,
      name: product.name,
      sku: product.sku ?? "",
      isWeighed: product.isWeighed,
      unitType: product.unitType ?? undefined,
      thumbnailUrl: product.thumbnailUrl ?? null,
      variantName: product.variantName ?? undefined,
      brand: product.brand ?? undefined,
      size: product.size ?? undefined,
      packageVariant: product.packageVariant,
      packageUnitsPerSale: product.packageUnitsPerSale ?? undefined,
      variantOfItemId: product.variantOfItemId ?? undefined,
      parentName: product.parentName ?? undefined,
      stockQty: product.stockQty ?? undefined,
    };
    // A fractional tap on an older top-product row has no weighed flag yet. Ask the catalogue once, then add
    // the fraction with the item's real weighed metadata instead of letting the cart round it up to one.
    if (qty > 0 && Math.abs(qty - Math.round(qty)) > 0.0005 && product.isWeighed !== true && online && branchId?.trim()) {
      void fetchItemById(product.id, { branchId: branchId.trim(), toast: false })
        .then((detail) => {
          if (isPosFamilyParent(detail)) {
            setVariantPicker({
              parent: { ...item, isWeighed: detail.isWeighed, unitType: detail.unitType ?? undefined },
              preloaded: detail,
            });
            return;
          }
          handlePickItem(
            { ...item, isWeighed: detail.isWeighed, unitType: detail.unitType ?? undefined },
            undefined,
            qty,
            source,
          );
        })
        .catch(() => handlePickItem(item, undefined, qty, source));
      return;
    }

    // Known variant child — add it directly (matches tile behavior).
    if (product.variantOfItemId?.trim()) {
      handlePickItem(item, undefined, qty, source);
      return;
    }
    const cached = parentCheckCache.current.get(product.id);
    if (cached !== undefined) {
      if (cached) {
        setVariantPicker({ parent: item });
      } else {
        handlePickItem(item, undefined, qty, source);
      }
      return;
    }
    // Can't verify parent status without the catalog — keep today's behavior.
    if (!online || !branchId?.trim()) {
      handlePickItem(item, undefined, qty, source);
      return;
    }
    void fetchItemById(product.id, { branchId: branchId.trim(), toast: false })
      .then((detail) => {
        const isParent = isPosFamilyParent(detail);
        parentCheckCache.current.set(product.id, isParent);
        if (isParent) {
          setVariantPicker({ parent: item, preloaded: detail });
        } else {
          handlePickItem({ ...item, isSellable: detail.isSellable }, undefined, qty, source);
        }
      })
      .catch(() => {
        // Don't add a maybe-family parent to the cart when we couldn't verify.
        parentCheckCache.current.delete(product.id);
        toast.error("Could not load this product. Search for a size to sell.");
      });
  };

  const handleAddFromModal = (payload: CashierProductModalSubmit) => {
    const added = addLine(payload.item, payload.quantity, payload.unitPrice);
    setModalOpen(false);
    setPickedItem(null);
    if (added) {
      markAdded(payload.item.id);
    }
  };

  useEffect(() => {
    if (!pulseCart) return;
    const t = window.setTimeout(() => setPulseCart(false), 700);
    return () => window.clearTimeout(t);
  }, [pulseCart]);

  useEffect(() => {
    const measure = () => setViewportHeight(window.innerHeight);
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  useEffect(() => {
    const el = activeSaleTabRef.current;
    if (!el) return;
    const frame = window.requestAnimationFrame(() => {
      const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
      el.scrollIntoView({ block: "nearest", inline: "nearest", behavior: reduced ? "auto" : "smooth" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [activeCartId]);

  useEffect(() => {
    if (cart.error) {
      setCheckoutDrawerOpen(true);
    }
  }, [cart.error]);

  useEffect(() => {
    if (checkoutCompletedKey > 0) {
      setCheckoutDrawerOpen(false);
      window.requestAnimationFrame(() => focusSearch(true));
    }
  }, [checkoutCompletedKey, focusSearch]);

  useEffect(() => {
    if (!online) {
      setTileShelfPrices({});
      return;
    }
    const fromHits = hitIdsKey ? hitIdsKey.split(",") : [];
    const fromTop = topIdsKey ? topIdsKey.split(",") : [];
    const ids = Array.from(new Set([...fromHits, ...fromTop].filter(Boolean)));
    if (ids.length === 0) {
      setTileShelfPrices({});
      return;
    }

    // Instant labels from catalog list rows (no network) — batch overlay
    // below applies discount-aware final prices when the API responds.
    const seeded: Record<string, string> = {};
    for (const h of hits) {
      const label = formatShelfPriceLabel(
        h.sellingPrice ?? h.bundlePrice,
        currency,
      );
      if (label) seeded[h.id] = label;
    }
    if (Object.keys(seeded).length > 0) {
      setTileShelfPrices((prev) => ({ ...prev, ...seeded }));
    }

    let cancelled = false;
    const bid = branchId?.trim() || undefined;
    const shelfCtx = {
      businessId,
      onStaleItem: (itemId: string) => onStalePosItemRef.current?.(itemId),
    };
    void fetchPosShelfPrices(ids, bid, shelfCtx).then((byId) => {
      if (cancelled) return;
      setTileShelfPrices((prev) => {
        const next = { ...prev };
        for (const id of ids) {
          const r = byId[id];
          if (!r) continue;
          const label = formatShelfPriceLabel(r.price, currency);
          if (label) next[id] = label;
        }
        return next;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [
    online,
    branchId,
    businessId,
    currency,
    hitIdsKey,
    topIdsKey,
  ]);

  usePosEvents({
    onPriceChanged: (frame) => {
      const itemId = String(frame.data.itemId ?? "");
      if (!itemId || !online) return;
      const bid = branchId?.trim() || undefined;
      void fetchPosShelfPrice(itemId, bid, {
        businessId,
        onStaleItem: (id) => onStalePosItemRef.current?.(id),
      }).then((r) => {
        if (!r) return;
        const label = formatShelfPriceLabel(r.price, currency);
        setTileShelfPrices((prev) => ({
          ...prev,
          [itemId]: label ?? "",
        }));
      });
    },
  });

  // Publish cart badge + available tools to the cashier mobile bottom nav / More sheet.
  useEffect(() => {
    if (embeddedInDashboard) return;
    const active =
      cartTabs.find((t) => t.id === activeCartId) ?? cartTabs[0] ?? null;
    dispatchCashierCartSummary({
      itemCount: active?.itemCount ?? cart.lines.length,
      total: active?.grandTotal ?? cart.grandTotal,
      currency,
      label: active?.label ?? "Sale",
    });
  }, [
    embeddedInDashboard,
    cartTabs,
    activeCartId,
    cart.lines.length,
    cart.grandTotal,
    currency,
  ]);

  useEffect(() => {
    if (embeddedInDashboard || isLg) {
      dispatchCashierTools([]);
      return;
    }
    dispatchCashierTools(
      buildCashierTools({
        allowCreditTabs,
        allowAirtime,
        allowOrderPad,
        allowCreateProduct,
        allowRecordSpoils,
        allowManageSuppliers,
        allowSupplierOrder,
        allowOrderConfirm,
        posShiftLinks: posShiftLinks ?? null,
      }),
    );
    return () => dispatchCashierTools([]);
  }, [
    embeddedInDashboard,
    isLg,
    allowCreditTabs,
    allowAirtime,
    allowOrderPad,
    allowCreateProduct,
    allowRecordSpoils,
    allowManageSuppliers,
    allowSupplierOrder,
    allowOrderConfirm,
    posShiftLinks,
  ]);

  useEffect(() => {
    if (embeddedInDashboard) return;
    const onFocusSell = () => {
      setCheckoutDrawerOpen(false);
      focusSearch(true);
    };
    const onOpenCart = () => setCheckoutDrawerOpen(true);
    const onRunTool = (e: Event) => {
      const id = (e as CustomEvent<CashierMobileToolId>).detail;
      switch (id) {
        case "add-product":
          setCreateProductOpen(true);
          break;
        case "spoils":
          onOpenSpoils?.();
          break;
        case "suppliers":
          setSuppliersOpen(true);
          break;
        case "credit-tabs":
          setCreditTabsOpen(true);
          break;
        case "order-pad":
          setOrderPadOpen(true);
          break;
        case "supplier-order":
          setSupplierOrderOpen(true);
          break;
        case "order-confirm":
          setOrderConfirmOpen(true);
          break;
        case "airtime":
          window.dispatchEvent(new Event("ub:open-airtime"));
          break;
        case "drawout":
          posShiftLinks?.onShortcut("new-drawout");
          break;
        case "open-drawer":
          posShiftLinks?.onShortcut("open-drawer");
          break;
        case "open-shift":
          posShiftLinks?.onShortcut("open-shift");
          break;
        case "close-shift":
          posShiftLinks?.onShortcut("close-shift");
          break;
        default:
          break;
      }
    };
    window.addEventListener(CASHIER_FOCUS_SELL_EVENT, onFocusSell);
    window.addEventListener(CASHIER_OPEN_CART_EVENT, onOpenCart);
    window.addEventListener(CASHIER_RUN_TOOL_EVENT, onRunTool);
    return () => {
      window.removeEventListener(CASHIER_FOCUS_SELL_EVENT, onFocusSell);
      window.removeEventListener(CASHIER_OPEN_CART_EVENT, onOpenCart);
      window.removeEventListener(CASHIER_RUN_TOOL_EVENT, onRunTool);
    };
  }, [
    embeddedInDashboard,
    focusSearch,
    setCheckoutDrawerOpen,
    posShiftLinks,
    onOpenSpoils,
  ]);

  const mobilePhone = !isLg;
  /**
   * Bar till: the open sales become a column of tables beside the shelf. Below
   * `xl` the rail has no room, so the horizontal strip takes over again.
   */
  const tablesTill = presentation === "tables";
  /** The floor's tables: the wide column lists them, the phone picker opens them. */
  const tablesEnabled = tablesTill && tableService;
  const {
    tables: floorTables,
    unavailable: floorUnavailable,
    reload: reloadFloorTables,
  } = useCashierTables(branchId, tablesEnabled);
  const railTables =
    tablesEnabled && !floorUnavailable ? (floorTables ?? []) : undefined;
  const [tableDraft, setTableDraft] = useState<{
    table: RestaurantTableRecord | null;
  } | null>(null);
  const [tablesSheetOpen, setTablesSheetOpen] = useState(false);
  /** The table on screen, so the receipt rail can carry its name (or its lane). */
  const activeSaleTab = cartTabs.find((t) => t.id === activeCartId) ?? null;
  const activeTableNo = tablesTill
    ? (tableRailRows(cartTabs).find((r) => r.tab.id === activeCartId)?.no ?? null)
    : null;
  const saleHeading = activeSaleTab?.tableName?.trim()
    ? activeSaleTab.tableName.trim()
    : tablesTill && activeTableNo != null
      ? `Table ${String(activeTableNo).padStart(2, "0")}`
      : undefined;

  /** Open bills across the rail, for the phone's compact tables bar. */
  const openBillTabs = cartTabs.filter((t) => t.kind !== "empty");
  const openBillMoney = openBillTabs.reduce(
    (sum, t) => sum + (Number.isFinite(t.grandTotal) ? t.grandTotal : 0),
    0,
  );

  /**
   * The same column in two shapes: the wide rail beside the shelf, and the phone's
   * bottom sheet. One renderer, so the two can never disagree about a table.
   */
  const renderTableRail = (variant: "column" | "sheet") => (
    <CashierTableRail
      variant={variant}
      tabs={cartTabs}
      activeCartId={activeCartId}
      currency={currency}
      canCreateCart={canCreateCart}
      onCreateCart={onCreateCart}
      onSwitchCart={(id) => {
        onSwitchCart(id);
        if (variant === "sheet") setTablesSheetOpen(false);
      }}
      tables={railTables}
      tablesLoading={tablesEnabled && !floorUnavailable && floorTables === null}
      canManageTables={canManageTables}
      onOpenTable={(table) => {
        onOpenTable?.(table);
        if (variant === "sheet") setTablesSheetOpen(false);
      }}
      onNewTable={() => {
        setTablesSheetOpen(false);
        setTableDraft({ table: null });
      }}
      onEditTable={(table) => {
        setTablesSheetOpen(false);
        setTableDraft({ table });
      }}
    />
  );
  /** A 14-inch laptop is short in landscape; tighten the vertical rhythm while keeping every shelf row visible. */
  const tillFit = !mobilePhone && viewportHeight > 0 && viewportHeight < 980;
  const tileCompact = compactShelf && !mobilePhone;
  const topSellerGridClass = cn(
    "grid gap-1.5 sm:gap-2",
    mobilePhone
      ? "grid-cols-3 gap-x-1.5 gap-y-1 sm:grid-cols-4 sm:gap-2.5 md:grid-cols-5"
      : compactShelf
        ? "grid-cols-5 gap-1 sm:grid-cols-6 sm:gap-1.5 md:grid-cols-7 lg:grid-cols-8 xl:grid-cols-9 2xl:grid-cols-10"
        : "grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-2.5 md:grid-cols-4 lg:grid-cols-5",
  );

  // Best sellers end on a complete row: count the grid's real columns and show whole rows.
  const [topSellerColumns, setTopSellerColumns] = useState(0);
  const topSellerObserverRef = useRef<ResizeObserver | null>(null);
  const topSellerGridRef = useCallback((el: HTMLDivElement | null) => {
    topSellerObserverRef.current?.disconnect();
    topSellerObserverRef.current = null;
    if (!el) return;
    const measure = () => {
      const tracks = getComputedStyle(el)
        .gridTemplateColumns.split(" ")
        .filter(Boolean).length;
      setTopSellerColumns((prev) => (tracks > 0 && tracks !== prev ? tracks : prev));
    };
    measure();
    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(measure);
      observer.observe(el);
      topSellerObserverRef.current = observer;
    }
  }, []);
  const shownTopProducts = useMemo(
    () =>
      topProducts.slice(0, fullRowsCount(topSellerColumns, topProducts.length)),
    [topProducts, topSellerColumns],
  );
  const topProductsHeading = topProductsTitle.replace(
    "{n}",
    String(shownTopProducts.length || 24),
  );

  /**
   * Phone shelf: step a line's quantity straight from its tile. `updateLine`
   * clamps at 1, so the last tap down removes the line instead.
   */
  const onShelfStep = (
    line: CashierCartDrawerProps["lines"][number],
    delta: number,
  ) => {
    const current = Number(line.quantity);
    const base = Number.isFinite(current) && current > 0 ? current : 1;
    const next = Math.round(base + delta);
    if (next <= 0) {
      cart.removeLine(line.key);
      return;
    }
    cart.updateLine(line.key, "quantity", String(next));
  };

  /** Remove a multiple from the one shelf line for this item; the last unit removes the line. */
  const handleRemoveQuantity = (itemId: string, qty: number) => {
    // Weighted and price-edited lines are deliberately absent from shelfLineByItem; removal must still find them.
    const line = cart.lines.find((candidate) => candidate.itemId === itemId && candidate.kind !== "airtime");
    if (!line) return;
    const current = Number(line.quantity);
    const base = Number.isFinite(current) && current > 0 ? current : 0;
    const next = base - qty;
    if (next <= 0.0005) {
      cart.removeLine(line.key);
      return;
    }
    const text = line.item?.isWeighed
      ? String(Number(next.toFixed(3)))
      : String(Math.max(1, Math.round(next)));
    cart.updateLine(line.key, "quantity", text);
  };

  const shelfStepper = (itemId: string, label: string): ReactNode => {
    if (!mobilePhone) return null;
    const line = shelfLineByItem.get(itemId);
    if (!line) return null;
    const current = Number(line.quantity);
    return (
      <ShelfQtyStepper
        qty={Number.isFinite(current) && current > 0 ? Math.round(current) : 1}
        label={label}
        onStep={(delta) => onShelfStep(line, delta)}
      />
    );
  };

  // Dashboard page: float above the shell bottom nav. Drawer: pin to the
  // panel edge (absolute — see dock wrapper; fixed breaks under transforms).
  const cartDockBottomClass = inDrawer
    ? "bottom-[calc(env(safe-area-inset-bottom,0px)+0.5rem)]"
    : "bottom-[calc(4.25rem+env(safe-area-inset-bottom,0px))] sm:bottom-6";

  /** Phone: hide spare empty carts so the tab strip stays one thumb-row. */
  const phoneCartTabs = mobilePhone
    ? cartTabs.filter(
        (t) => t.id === activeCartId || t.kind !== "empty" || cartTabs.length <= 2,
      )
    : cartTabs;
  const showPhoneExtrasOnly =
    mobilePhone && phoneCartTabs.length <= 1 && Boolean(toolbarExtras || canCreateCart);

  return (
    <div
      className={cn(
        presentation === "counter"
          ? "premium-cashier flex h-full min-h-0 w-full max-w-none flex-1 flex-col overflow-hidden"
          : "premium-cashier mx-auto w-full max-w-[1920px]",
        presentation !== "counter" &&
          (embeddedInDashboard
            ? cn(
                "pos-market-paper max-w-none px-2 py-2 sm:px-3 sm:py-3 lg:pb-6 [--pos-paper:#f4f7f5] [--pos-paper-deep:#e8efeb]",
                // Drawer: flex column host — scroller + absolute dock. Page: scroll
                // with the dashboard main and keep bottom padding for the fixed dock.
                inDrawer
                  ? "relative flex min-h-0 flex-1 flex-col overflow-hidden pb-0"
                  : "pb-28",
              )
            : "flex h-full min-h-0 flex-1 flex-col overflow-hidden pb-0"),
      )}
      style={brandTheme}
    >
      {presentation === "counter" ? (
        <CashierCounterStage
          clearBottomNav={!embeddedInDashboard}
          pageTitle={pageTitle}
          activeBranchName={activeBranchName}
          branchesLoading={branchesLoading}
          online={online}
          offlineBanner={offlineBanner}
          tillPrinterStatus={tillPrinterStatus}
          toolbarExtras={toolbarExtras}
          currency={currency}
          search={search}
          setSearch={setSearch}
          searchInputRef={searchInputRef}
          searchBanner={searchBanner}
          scanToCartEnabled={scanToCartEnabled}
          onBarcode={applyBarcodeSearch}
          onOpenScanner={() => setShowScanner(true)}
          catalogHybrid={catalogHybrid}
          hits={hits}
          // The counter layout keeps its own fixed list.
          topProducts={topProducts.slice(0, 24)}
          topProductsLoading={topProductsLoading}
          topProductsTitle={topProductsTitle.replace("{n}", "24")}
          alwaysShowTopProducts={alwaysShowTopProducts}
          shelfLine={(id) => tileShelfLine(online, tileShelfPrices, id, uiCopy)}
          cartQtyByItem={cartQtyByItem}
          justAddedId={justAddedId}
          onSell={handlePickItem}
          canBrowseCategories={canBrowseCategories}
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
          onKeepAisleFilterChange={onKeepAisleFilterChange}
          typeFilterId={typeFilterId}
          typeFilterLabel={typeFilterLabel}
          clearTypeFilter={clearTypeFilter}
          allowAddPhoto={allowAddPhoto}
          photoUploadingId={photoUploadingId}
          onOpenPhotoPicker={allowAddPhoto ? openProductPhotoPicker : undefined}
          branchId={branchId}
          businessId={businessId}
          onStalePosItem={onStalePosItem}
          lines={cart.lines}
          grandTotal={cart.grandTotal}
          cartTabs={cartTabs}
          activeCartId={activeCartId}
          canCreateCart={canCreateCart}
          onCreateCart={onCreateCart}
          onSwitchCart={onSwitchCart}
          onRemoveCart={onRemoveCart}
          updateLine={cart.updateLine}
          removeLine={cart.removeLine}
          onCheckout={() => setCheckoutDrawerOpen(true)}
          checkoutLoading={cart.loading}
          branchSelected={branchSelected}
          orderError={cart.error}
          tillListening={cart.stkPushStatus === "awaiting_till"}
          allowPriceEdit={allowPriceEdit}
          onEditPrice={(key) => setEditPriceKey(key)}
          allowWeighedToggle={allowWeighedToggle}
          weighedToggleBusyItemId={weighedToggleBusyItemId}
          onToggleWeighed={onToggleWeighed}
          allowClearSale={allowClearSale}
          allowClearAllSales={allowClearAllSales}
          clearableSaleCount={clearableSaleCount}
          onClearSale={cart.onClearSale}
          allowCreateProduct={allowCreateProduct}
          onCreateProduct={() => setCreateProductOpen(true)}
          allowRecordSpoils={allowRecordSpoils}
          onOpenSpoils={onOpenSpoils}
          allowManageSuppliers={allowManageSuppliers}
          onOpenSuppliers={() => setSuppliersOpen(true)}
          allowCreditTabs={allowCreditTabs}
          onOpenCreditTabs={() => setCreditTabsOpen(true)}
          allowOrderPad={allowOrderPad}
          onOpenOrderPad={() => setOrderPadOpen(true)}
          allowSupplierOrder={allowSupplierOrder}
          onOpenSupplierOrder={() => setSupplierOrderOpen(true)}
          allowOrderConfirm={allowOrderConfirm}
          onOpenOrderConfirm={() => setOrderConfirmOpen(true)}
          allowAirtime={allowAirtime}
          onAddAirtimeToCart={onAddAirtimeToCart}
          posShiftLinks={posShiftLinks}
        />
      ) : (
      <>
      <div
        className={cn(
          "flex gap-3 lg:gap-4",
          embeddedInDashboard
            ? inDrawer
              ? "min-h-0 flex-1 items-stretch overflow-hidden"
              : "items-start"
            : "h-full min-h-0 flex-1 items-stretch overflow-hidden",
        )}
      >
        {tablesTill ? renderTableRail("column") : null}
        <div
          className={cn(
            "min-w-0 flex-1",
            mobilePhone
              ? "space-y-0"
              : tillFit
                ? "space-y-1"
                : compactShelf
                  ? "space-y-1.5"
                  : "space-y-3 sm:space-y-4",
            inDrawer &&
              "pos-scroll min-h-0 overflow-y-auto overscroll-y-contain pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] pr-0.5",
            !embeddedInDashboard &&
              // Clearance lives inside the scroller so the shelf scrolls under
              // the bottom nav instead of a dead band sitting above it.
              // overflow-x-hidden: the aisle strip's bleed margin must not raise a sideways scrollbar.
              "pos-scroll h-full min-h-0 overflow-x-hidden overflow-y-auto overscroll-y-contain pb-[calc(3.75rem+env(safe-area-inset-bottom,0px))] pr-0.5 lg:pb-1",
          )}
        >
      <section
        className={cn(
          "border-b bg-white/40 dark:border-border/40",
          salesHair,
          tillFit ? "pb-1" : compactShelf ? "pb-1.5" : "pb-3",
          mobilePhone && !offlineBanner && "hidden",
        )}
      >
        <div
          className={cn(
            "flex flex-wrap items-center justify-between gap-1.5",
            mobilePhone && "hidden",
          )}
        >
          <div className="min-w-0">
            {compactShelf ? (
              <div className="flex flex-wrap items-center gap-2">
                {pharmacy ? (
                  <Pill
                    className="size-4 shrink-0 text-[#1D4B3B] dark:text-emerald-300"
                    strokeWidth={1.75}
                    aria-hidden
                  />
                ) : clinicTheme ? (
                  <Stethoscope
                    className="size-4 shrink-0 text-[#1D4B3B] dark:text-emerald-300"
                    strokeWidth={1.75}
                    aria-hidden
                  />
                ) : null}
                <h2
                  className={cn(
                    "font-heading text-[0.95rem] font-semibold leading-none tracking-[-0.02em] dark:text-foreground",
                    salesInk,
                  )}
                >
                  {pageTitle}
                </h2>
                {branchesLoading ? (
                  <span className={cn("text-[11px]", salesMute)}>
                    Loading branches…
                  </span>
                ) : activeBranchName ? (
                  // The shell header already names the branch; inline the till's status instead.
                  tillPrinterStatus && !mobilePhone ? null : (
                    <span className={cn("truncate text-[11px]", salesMute)}>
                      {activeBranchName}
                    </span>
                  )
                ) : (
                  <span className="text-[11px] text-amber-800 dark:text-amber-200">
                    Pick a branch in the top nav
                  </span>
                )}
                {tillPrinterStatus && !mobilePhone ? (
                  <div className="pos-till-status-inline print:hidden">{tillPrinterStatus}</div>
                ) : null}
              </div>
            ) : (
              <>
                <h2
                  className={cn(
                    "flex items-center gap-2 font-heading text-xl font-semibold leading-none tracking-[-0.02em] dark:text-foreground sm:text-2xl",
                    salesInk,
                  )}
                >
                  {pharmacy || clinicTheme ? (
                    <span
                      className="inline-flex size-6 shrink-0 items-center justify-center border border-[#1D4B3B]/20 bg-[#F2F7F4] text-[#1D4B3B] dark:border-emerald-300/30 dark:bg-emerald-950/30 dark:text-emerald-300"
                      aria-hidden
                    >
                      {pharmacy ? (
                        <Pill className="size-3.5" strokeWidth={1.75} />
                      ) : (
                        <Stethoscope className="size-3.5" strokeWidth={1.75} />
                      )}
                    </span>
                  ) : null}
                  <span>{pageTitle}</span>
                  {pharmacy || clinicTheme ? null : (
                    <span
                      className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--pos-primary,#0f766e)] opacity-80"
                      aria-hidden
                    />
                  )}
                </h2>
                <p
                  className={cn(
                    "mt-1 text-[11px] leading-relaxed sm:text-xs",
                    salesMute,
                  )}
                >
                  {branchesLoading ? (
                    "Loading branches…"
                  ) : activeBranchName ? (
                    pharmacy ? (
                      <>
                        <span className="font-medium text-foreground">Front shop and prescriptions</span>
                        {" "}at{" "}
                        <span className="font-semibold text-foreground">
                          {activeBranchName}
                        </span>
                      </>
                    ) : clinicTheme ? (
                      <>
                        <span className="font-medium text-foreground">Visits and payments</span>
                        {" "}at{" "}
                        <span className="font-semibold text-foreground">
                          {activeBranchName}
                        </span>
                      </>
                    ) : (
                      <>
                        Selling at{" "}
                        <span className="font-semibold text-foreground">
                          {activeBranchName}
                        </span>
                      </>
                    )
                  ) : (
                    <span className="text-amber-800 dark:text-amber-200">
                      Pick a branch in the top nav to start.
                    </span>
                  )}
                </p>
              </>
            )}
          </div>
          <div className="hidden flex-wrap items-center gap-1.5 lg:flex">
            {allowCreateProduct ? (
              <button
                type="button"
                onClick={() => setCreateProductOpen(true)}
                className={POS_PRIMARY_CHIP_CLASS}
              >
                <PackagePlus className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                Add product
              </button>
            ) : null}
            {allowRecordSpoils ? (
              <button
                type="button"
                onClick={() => onOpenSpoils?.()}
                title="Write off spoiled, damaged or missing stock"
                className={POS_PRIMARY_CHIP_CLASS}
              >
                <Trash2 className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                Spoils
              </button>
            ) : null}
            {allowManageSuppliers ? (
              <button
                type="button"
                onClick={() => setSuppliersOpen(true)}
                className={POS_PRIMARY_CHIP_CLASS}
              >
                <Truck className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                Suppliers
              </button>
            ) : null}
            {allowCreditTabs ? (
              <button
                type="button"
                onClick={() => setCreditTabsOpen(true)}
                className={POS_PRIMARY_CHIP_CLASS}
              >
                <Users className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                Tabs
              </button>
            ) : null}
            {allowOrderPad ? (
              <button
                type="button"
                onClick={() => setOrderPadOpen(true)}
                className={POS_PRIMARY_CHIP_CLASS}
              >
                <ClipboardList className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                Order pad
              </button>
            ) : null}
            {allowSupplierOrder ? (
              <button
                type="button"
                onClick={() => setSupplierOrderOpen(true)}
                className={POS_PRIMARY_CHIP_CLASS}
              >
                <ShoppingCart className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                Order
              </button>
            ) : null}
            {allowOrderConfirm ? (
              <button
                type="button"
                onClick={() => setOrderConfirmOpen(true)}
                className={POS_PRIMARY_CHIP_CLASS}
              >
                <ClipboardCheck className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                Confirm
              </button>
            ) : null}
            {allowAirtime ? (
              <AirtimeQuickAction
                triggerClassName={POS_PRIMARY_CHIP_CLASS}
                currency={currency}
                channel="POS"
                onAddToCart={onAddAirtimeToCart}
                hideTrigger={mobilePhone}
              />
            ) : null}
            {!online ? (
              <span
                className={cn(
                  "rounded-full border border-dashed px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em]",
                  salesHair,
                  salesMute,
                )}
              >
                {uiCopy.offlinePill}
              </span>
            ) : null}
            {posShiftLinks?.branchSelected ? (
              <div
                className={cn(
                  "ml-1 flex shrink-0 flex-wrap items-center gap-1 border-l pl-2.5 dark:border-border/50",
                  salesHair,
                )}
              >
                {posShiftLinks.hasOpenShift ? (
                  <button
                    type="button"
                    onClick={() => posShiftLinks.onShortcut("open-drawer")}
                    className={POS_SECONDARY_CHIP_CLASS}
                  >
                    <DoorOpen className="size-3.5 shrink-0" aria-hidden />
                    Open drawer
                  </button>
                ) : null}
                {posShiftLinks.canDrawout && posShiftLinks.hasOpenShift ? (
                  <button
                    type="button"
                    onClick={() => posShiftLinks.onShortcut("new-drawout")}
                    className={POS_SECONDARY_CHIP_CLASS}
                  >
                    <Wallet className="size-3.5 shrink-0" aria-hidden />
                    Drawout
                  </button>
                ) : null}
                {posShiftLinks.canOpenShift && !posShiftLinks.hasOpenShift ? (
                  <button
                    type="button"
                    onClick={() => posShiftLinks.onShortcut("open-shift")}
                    className={POS_PRIMARY_CHIP_CLASS}
                  >
                    <PlusCircle className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                    Open shift
                  </button>
                ) : null}
                {posShiftLinks.canCloseShift && posShiftLinks.hasOpenShift ? (
                  <button
                    type="button"
                    onClick={() => posShiftLinks.onShortcut("close-shift")}
                    data-tone="end"
                    className={cn(POS_SHIFT_CHIP_CLASS, "hover:text-destructive")}
                  >
                    <LogOut className="size-3.5 shrink-0" aria-hidden />
                    Close shift
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
        {offlineBanner ? (
          <p className="mt-2 text-[10px] leading-snug text-amber-800 dark:text-amber-200">
            {offlineBanner}
          </p>
        ) : null}
        {tillPrinterStatus && !compactShelf ? (
          <div className={cn("print:hidden", mobilePhone && "hidden")}>{tillPrinterStatus}</div>
        ) : null}
      </section>

      {pharmacy && !mobilePhone ? (
        <DispensaryDocket
          patient={pharmacyPatient}
          rx={pharmacySummary.rx}
          otc={pharmacySummary.otc}
          needs={pharmacySummary.needs}
          blocked={pharmacySummary.blocked}
          mayDispense={pharmacySummary.mayDispense}
          online={online}
          onOpenDesk={onOpenPharmacyDesk}
          compact={compactShelf || tillFit}
        />
      ) : pharmacy ? (
        <PharmacyCounterStrip
          patient={pharmacyPatient}
          rx={pharmacySummary.rx}
          otc={pharmacySummary.otc}
          needs={pharmacySummary.needs}
          blocked={pharmacySummary.blocked}
          mayDispense={pharmacySummary.mayDispense}
          online={online}
          onOpenDesk={onOpenPharmacyDesk}
        />
      ) : null}

      {/* ── Sticky cart tabs + search ───────────────────────────── */}
      <div
        className={cn(
          "sticky z-20 -mx-1 space-y-0.5 sm:-mx-0",
          // Till PC: open sales sit beside the search on one row, so the shelf gets the height.
          !embeddedInDashboard && "lg:flex lg:items-center lg:gap-2 lg:space-y-0",
          // Drawer Sell has its own header — don't reserve dashboard chrome.
          inDrawer || !embeddedInDashboard ? "top-0" : "top-[3.5rem]",
        )}
      >
      {tablesTill ? (
        <div
          className={cn(
            "flex items-center gap-1.5 px-1 py-1 lg:shrink-0 xl:hidden",
            "bg-[color-mix(in_srgb,#f4f7f5_92%,transparent)]",
            "supports-[backdrop-filter]:bg-[color-mix(in_srgb,#f4f7f5_82%,transparent)] supports-[backdrop-filter]:backdrop-blur-sm",
            "border-b dark:border-border/40 dark:bg-background/85",
            salesHair,
          )}
        >
          <button
            type="button"
            onClick={() => setTablesSheetOpen(true)}
            aria-haspopup="dialog"
            aria-label="Open the tables"
            className={cn(
              POS_TOOL_CHIP(),
              "h-9 min-w-0 flex-1 justify-between gap-2 border px-2 text-xs",
            )}
          >
            <span className="flex min-w-0 items-center gap-1.5">
              <Table2 className="size-3.5 shrink-0" aria-hidden />
              <span className="truncate font-semibold">Tables</span>
              <span className="shrink-0 text-[10px] font-medium uppercase tracking-[0.08em] tabular-nums text-muted-foreground">
                {openBillTabs.length > 0
                  ? `${openBillTabs.length} open`
                  : "None open"}
              </span>
            </span>
            {openBillMoney > 0 ? (
              <span className="shrink-0 font-heading text-[13px] font-semibold tabular-nums">
                {formatMoneyAmount(openBillMoney)}
                <span className="ml-1 text-[9px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                  {currency}
                </span>
              </span>
            ) : null}
          </button>
          {toolbarExtras ? (
            <div className="ml-auto flex shrink-0 items-center gap-1">
              {toolbarExtras}
            </div>
          ) : null}
        </div>
      ) : cartTabs.length > 0 && !showPhoneExtrasOnly ? (
          <div
            role="tablist"
            aria-label="Open sales"
            className={cn(
              "pos-scroll flex items-center gap-1.5 overflow-x-auto px-1 py-1",
              "bg-[color-mix(in_srgb,#f4f7f5_92%,transparent)]",
              "supports-[backdrop-filter]:bg-[color-mix(in_srgb,#f4f7f5_82%,transparent)] supports-[backdrop-filter]:backdrop-blur-sm",
              "border-b dark:border-border/40 dark:bg-background/85",
              salesHair,
              !embeddedInDashboard &&
                "lg:order-2 lg:max-w-[50%] lg:shrink-0 lg:border-b-0 pos-tabs-inline lg:bg-transparent lg:px-0 lg:py-0.5 lg:backdrop-blur-none lg:supports-[backdrop-filter]:bg-transparent dark:lg:bg-transparent",
            )}
          >
            {([...phoneCartTabs] as typeof cartTabs)
              .sort((a, b) => {
                // Active tab first, then held (stale first), then open, empty last.
                const rank = (t: (typeof cartTabs)[number]) => {
                  if (t.id === activeCartId) return 0;
                  if (t.kind === "held") return 1;
                  if (t.kind === "open") return 2;
                  return 3;
                };
                const d = rank(a) - rank(b);
                if (d !== 0) return d;
                if (a.kind === "held" && b.kind === "held") {
                  return b.ageMs - a.ageMs;
                }
                return 0;
              })
              .map((tab) => {
              const isActive = tab.id === activeCartId;
              const hasItems = tab.itemCount > 0;
              const veryStale =
                tab.kind === "held" && tab.ageMs >= CART_VERY_STALE_MS;
              const stale =
                tab.kind === "held" && tab.ageMs >= CART_STALE_MS;
              const role = tab.mpesa === "paid"
                ? "Paid"
                : isActive
                ? "Current"
                : tab.kind === "held"
                  ? stale
                    ? "Stale"
                    : "Held"
                  : tab.kind === "empty"
                    ? "Spare"
                    : "Parked";
              const totalLabel = Number.isFinite(tab.grandTotal)
                ? tab.grandTotal.toLocaleString(undefined, {
                    maximumFractionDigits: 0,
                  })
                : "0";
              return (
                <div
                  key={tab.id}
                  ref={isActive ? activeSaleTabRef : undefined}
                  role="presentation"
                  data-active={isActive ? "true" : "false"}
                  data-cart-tab={tab.id}
                  className={cn(
                    "pos-market-ticket animate-pos-line-in group relative flex shrink-0 items-center gap-1.5 border px-2 py-1 text-xs font-medium transition-all duration-150",
                    tab.mpesa === "paid" && cartTabMotion.paid,
                    isActive
                      ? "pos-sale-tab-active border-[color-mix(in_srgb,var(--pos-primary)_35%,transparent)] bg-card text-foreground"
                      : veryStale || stale
                        ? "border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_12%,transparent)] bg-transparent text-foreground"
                        : tab.kind === "held"
                          ? "border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_10%,transparent)] bg-transparent text-foreground"
                          : tab.kind === "empty"
                            ? "border-dashed border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_10%,transparent)] bg-transparent text-muted-foreground"
                            : "border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_8%,transparent)] bg-transparent text-muted-foreground hover:text-foreground",
                  )}
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    aria-current={isActive ? "true" : undefined}
                    onClick={() => onSwitchCart(tab.id)}
                    className={cn(
                      "flex min-w-0 items-start text-left",
                      mobilePhone ? "flex-row items-center gap-1.5" : "flex-col gap-0.5",
                    )}
                    title={
                      (hasItems
                        ? `${role} ${tab.label} · ${tab.itemCount} items · ${totalLabel} ${currency}`
                        : `${role} · ${tab.label}`) +
                      (tab.mpesa === "listening"
                        ? " · listening for M-Pesa"
                        : tab.mpesa === "paid"
                          ? " · M-Pesa received"
                          : "")
                    }
                  >
                    <span className="flex items-center gap-1.5">
                      <span
                        className={cn(
                          "size-1.5 shrink-0 rounded-full",
                          tab.mpesa === "paid" && cartTabMotion.paidDot,
                          tab.mpesa === "listening" && cartTabMotion.listenDot,
                          isActive
                            ? "bg-[var(--pos-primary,#0f766e)]"
                            : veryStale || stale
                              ? "bg-rose-500"
                              : tab.kind === "held"
                                ? "bg-amber-500"
                                : hasItems
                                  ? "bg-muted-foreground/50"
                                  : "bg-muted-foreground/25",
                        )}
                        aria-hidden
                      />
                      <span
                        className={cn(
                          POS_MICRO_LABEL,
                          "shrink-0",
                          mobilePhone && "hidden",
                          (veryStale || stale) && "text-foreground/70",
                        )}
                      >
                        {role}
                      </span>
                      <span className="truncate font-semibold tabular-nums">
                        {tab.label}
                      </span>
                      {tab.syncStatus && tab.kind !== "empty" ? (
                        <span
                          className={cn(
                            "size-1.5 shrink-0 rounded-none",
                            tab.syncStatus === "idle"
                              ? "bg-emerald-500"
                              : tab.syncStatus === "syncing"
                                ? "bg-amber-500 ring-1 ring-amber-500/40"
                                : "bg-red-500",
                          )}
                          title={
                            tab.syncStatus === "idle"
                              ? "Synced"
                              : tab.syncStatus === "syncing"
                                ? "Syncing…"
                                : tab.syncStatus === "error"
                                  ? "Sync error"
                                  : "Conflict"
                          }
                          aria-label={`Sync status: ${tab.syncStatus}`}
                        />
                      ) : null}
                    </span>
                    {hasItems ? (
                      <span
                        key={`${tab.id}-${tab.itemCount}-${tab.grandTotal}`}
                        className={cn(
                          "animate-pos-scale-tick tabular-nums text-muted-foreground",
                          mobilePhone
                            ? "text-[10px]"
                            : "pl-3 text-[10px]",
                        )}
                      >
                        {mobilePhone
                          ? `${tab.itemCount} · ${totalLabel}`
                          : `${tab.itemCount} ${
                              tab.itemCount === 1 ? "item" : "items"
                            } · ${totalLabel} ${currency}`}
                      </span>
                    ) : null}
                  </button>
                  {cartTabs.length > 1 ? (
                    <button
                      type="button"
                      onClick={() => onRemoveCart(tab.id)}
                      className={cn(
                        "rounded p-0.5 text-muted-foreground/70 transition-all hover:bg-muted hover:text-foreground",
                        "focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--pos-primary)]",
                        isActive
                          ? "opacity-70 hover:opacity-100"
                          : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100 max-lg:opacity-100",
                      )}
                      aria-label={`Close ${tab.label}`}
                    >
                      <X className="size-3" />
                    </button>
                  ) : null}
                </div>
              );
            })}
            {canCreateCart ? (
              <button
                type="button"
                onClick={onCreateCart}
                className={cn(
                  POS_TOOL_CHIP(),
                  "border-dashed px-2 py-1 text-xs hover:border-[var(--pos-primary,#0f766e)]",
                )}
              >
                <PlusCircle className="size-3.5" />
                <span>New</span>
              </button>
            ) : null}
            {/* Printer setup is a till-PC concern — keep it off the phone sell strip. */}
            {mobilePhone && toolbarExtras ? (
              <div className="ml-auto flex shrink-0 items-center gap-1">
                {toolbarExtras}
              </div>
            ) : null}
          </div>
      ) : showPhoneExtrasOnly ? (
          <div
            className={cn(
              "flex items-center gap-1.5 px-1 py-1",
              "bg-[color-mix(in_srgb,#f4f7f5_92%,transparent)]",
              "border-b dark:border-border/40 dark:bg-background/85",
              salesHair,
            )}
          >
            {canCreateCart ? (
              <button
                type="button"
                onClick={onCreateCart}
                className={cn(
                  POS_TOOL_CHIP(),
                  "h-9 border-dashed px-2.5 text-xs",
                )}
              >
                <PlusCircle className="size-3.5" />
                New sale
              </button>
            ) : null}
            {toolbarExtras ? (
              <div className="ml-auto flex min-w-0 items-center gap-1 overflow-x-auto">
                {toolbarExtras}
              </div>
            ) : null}
          </div>
      ) : null}

        <section
          className={cn(
            "py-0.5",
            !embeddedInDashboard && "lg:min-w-0 lg:flex-1",
            "bg-[color-mix(in_srgb,#f4f7f5_94%,transparent)]",
            "supports-[backdrop-filter]:bg-[color-mix(in_srgb,#f4f7f5_84%,transparent)] supports-[backdrop-filter]:backdrop-blur-sm",
            "dark:bg-background/90",
          )}
        >
          <div
            className={cn(
              "group flex items-center gap-1.5 rounded-xl border bg-white pl-3 pr-1 shadow-[0_1px_2px_rgba(16,24,40,0.05)] ring-1 ring-black/[0.05] transition-colors",
              salesHair,
              "focus-within:border-[var(--pos-primary,#0f766e)] focus-within:ring-[var(--pos-primary,#0f766e)]/20",
              "dark:border-border/40 dark:bg-card/80",
            )}
          >
            <Search
              className={cn("size-5 shrink-0", salesMute)}
              aria-hidden
            />
            <input
              ref={searchInputRef}
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape" && search) {
                  e.preventDefault();
                  setSearch("");
                  return;
                }
                if (e.key !== "Enter") return;
                // HID scanners type into the focused search box and finish with
                // Enter. The wedge skips this input, so Enter must drive
                // scan-to-cart (or grocery invoice lookup) here.
                const q = e.currentTarget.value.trim();
                if (scanToCartEnabled && looksLikeScannedCode(q)) {
                  e.preventDefault();
                  applyBarcodeSearch(q);
                  return;
                }
                // Select so the next hardware scan replaces this code.
                window.requestAnimationFrame(() => focusSearch(true));
              }}
              placeholder={
                pharmacy
                  ? categoryFilterId
                    ? "Search this drawer…"
                    : "Search a medicine, generic, strength or scan…"
                  : categoryFilterId
                    ? "Search this aisle…"
                    : typeFilterId
                      ? "Search this type…"
                      : catalogHybrid
                        ? "Search product, SKU or barcode…"
                        : mobilePhone
                          ? "Search or scan…"
                          : "Search name, SKU, or scan barcode…"
              }
              className={cn(
                "min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted-foreground/55",
                mobilePhone
                  ? "h-11 text-[16px]"
                  : compactShelf
                    ? "h-9 text-sm"
                    : "h-12 text-[15px] sm:h-[3.25rem] sm:text-base",
              )}
              autoComplete="off"
              enterKeyHint="search"
              aria-label={pharmacy ? "Search medicines" : "Search products"}
            />
            {search ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setSearch("");
                  window.requestAnimationFrame(() => focusSearch());
                }}
                aria-label="Clear search"
                title="Clear search (Esc)"
                className="h-11 shrink-0 gap-1.5 px-2.5 text-xs font-semibold shadow-none sm:h-9"
              >
                <X className="size-4 shrink-0" aria-hidden />
                <span>Clear search</span>
              </Button>
            ) : null}
            <button
              type="button"
              onClick={() => setShowScanner(true)}
              className={cn(
                "flex shrink-0 items-center justify-center rounded-none text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground dark:text-muted-foreground",
                mobilePhone ? "size-11" : "size-11",
              )}
              aria-label="Scan barcode with phone camera"
              title="Scan barcode with camera"
            >
              <ScanLine className="size-5" />
            </button>
          </div>
          {searchBanner ? (
            <p className="mt-2 px-0.5 text-[11px] text-amber-800 dark:text-amber-200">
              {searchBanner}
            </p>
          ) : null}
          {categoryFilterId && mobilePhone ? (
            <div className="mt-1.5 flex items-center gap-2 px-0.5">
              <span className="min-w-0 truncate rounded-none bg-[color-mix(in_srgb,var(--pos-ink,#1c1915)_6%,transparent)] px-2 py-1 text-[11px] font-semibold text-foreground">
                {categoryFilterLabel ?? (pharmacy ? "Drawer" : "Aisle")}
              </span>
              <button
                type="button"
                onClick={clearCategoryFilter}
                className="shrink-0 text-[11px] font-semibold text-muted-foreground underline-offset-2 hover:underline"
              >
                Clear
              </button>
            </div>
          ) : null}
          {categoryFilterId && !mobilePhone ? (
            <div className="mt-2 flex flex-wrap items-center gap-2 px-0.5 text-xs">
              <span className="bg-[color-mix(in_srgb,var(--pos-ink,#1c1915)_5%,transparent)] px-2.5 py-0.5 font-medium text-foreground">
                {pharmacy ? "Drawer" : "Aisle"}: {categoryFilterLabel ?? categoryFilterId}
              </span>
              <button
                type="button"
                onClick={clearCategoryFilter}
                className="text-muted-foreground underline-offset-2 hover:underline"
              >
                {pharmacy ? "Clear drawer" : "Clear aisle"}
              </button>
              {onKeepAisleFilterChange ? (
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-muted-foreground">
                  <input
                    type="checkbox"
                    className="size-3.5 border-border accent-[var(--pos-primary)]"
                    checked={keepAisleFilter}
                    onChange={(e) => onKeepAisleFilterChange(e.target.checked)}
                  />
                  {pharmacy ? "Keep drawer after add" : "Keep aisle after add"}
                </label>
              ) : null}
            </div>
          ) : null}
          {typeFilterId ? (
            <div className="mt-2 flex flex-wrap items-center gap-2 px-0.5 text-xs">
              <span className="bg-muted px-2.5 py-0.5 font-medium text-foreground">
                Type: {typeFilterLabel ?? typeFilterId}
              </span>
              {clearTypeFilter ? (
                <button
                  type="button"
                  onClick={clearTypeFilter}
                  className="text-muted-foreground underline-offset-2 hover:underline"
                >
                  Clear type
                </button>
              ) : null}
            </div>
          ) : null}
        </section>

        {mobilePhone && canBrowseCategories ? (
          <div className="flex items-center gap-1 border-b border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_10%,transparent)] bg-[color-mix(in_srgb,var(--pos-paper,#f1ece3)_92%,transparent)] py-1 dark:border-border/40 dark:bg-background/90">
            {categoryBrowseStack.length > 0 ? (
              <button
                type="button"
                className="flex size-8 shrink-0 items-center justify-center border border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_12%,transparent)] text-foreground disabled:opacity-40"
                disabled={!online}
                aria-label={pharmacy ? "Back to previous drawer" : "Back to previous aisle"}
                onClick={() => setCategoryBrowseStack((s) => s.slice(0, -1))}
              >
                <ChevronLeft className="size-4" />
              </button>
            ) : null}
            <div className="pos-snap-row min-w-0 flex-1 overflow-x-auto">
              <div className="flex w-max gap-1">
                {categoryTreeBusy ? (
                  <span className="px-1 py-1.5 text-[11px] text-muted-foreground">
                    {pharmacy ? "Loading drawers…" : "Loading aisles…"}
                  </span>
                ) : visibleCategoryTiles.length === 0 ? (
                  <span className="px-1 py-1.5 text-[11px] text-muted-foreground">
                    {online
                      ? pharmacy ? "No drawers" : "No aisles"
                      : pharmacy ? "Go online for drawers" : "Go online for aisles"}
                  </span>
                ) : (
                  visibleCategoryTiles.map((node) => {
                    const kids = (node.children ?? []).filter((c) => c.active);
                    const drillable = kids.length > 0;
                    const active = categoryFilterId === node.id;
                    return (
                      <button
                        key={node.id}
                        type="button"
                        disabled={!online}
                        onClick={() => {
                          if (!online) return;
                          // Always load items for this aisle — phone sellers
                          // should see products on the first tap, not only
                          // after drilling to a leaf.
                          applySubtreeFilter(node.id, node.name);
                          if (drillable) {
                            setCategoryBrowseStack((s) => [...s, node]);
                          }
                        }}
                        className={cn(
                          "h-9 max-w-[9.5rem] shrink-0 truncate border px-2.5 text-[12px] font-semibold leading-none",
                          active
                            ? "border-[var(--pos-ink,#1c1915)] bg-card text-foreground"
                            : "border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_12%,transparent)] bg-transparent text-[var(--pos-ink,#1c1915)]",
                          "disabled:opacity-40",
                        )}
                      >
                        {node.name}
                      </button>
                    );
                  })
                )}
                {categoryBrowseParentId ? (
                  <button
                    type="button"
                    disabled={!online}
                    className="h-8 shrink-0 border border-dashed border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_18%,transparent)] px-2 text-[11px] font-semibold text-muted-foreground disabled:opacity-40"
                    onClick={() => {
                      const cur =
                        categoryBrowseStack[categoryBrowseStack.length - 1];
                      applySubtreeFilter(cur.id, cur.name);
                    }}
                  >
                    All here
                  </button>
                ) : null}
                {categoryFilterId ? (
                  <button
                    type="button"
                    className="h-8 shrink-0 border border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_12%,transparent)] px-2 text-[11px] font-semibold text-muted-foreground"
                    onClick={clearCategoryFilter}
                  >
                    Clear
                  </button>
                ) : null}
              </div>
            </div>
          </div>
        ) : null}
      </div>

      {pharmacy && !search.trim() && !typeFilterId?.trim() && pharmacyQuickPicks.length > 0 ? (
        <DispensaryCabinet
          nodes={pharmacyQuickPicks}
          online={online}
          compact={compactShelf || tillFit}
          activeId={categoryFilterId}
          activeLabel={categoryFilterLabel}
          onClear={categoryFilterId ? clearCategoryFilter : undefined}
          onPick={(id, label) => {
            if (categoryFilterId === id) {
              clearCategoryFilter();
              return;
            }
            setCategoryBrowseStack([]);
            applySubtreeFilter(id, label);
          }}
        />
      ) : null}

      {hasSearch ? (
          <section
            className={cn(
              "border-t border-dashed border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_10%,transparent)] dark:border-border/40",
              mobilePhone
                ? "space-y-1 pt-1"
                : compactShelf
                  ? "space-y-2 pt-2"
                  : "space-y-2.5 pt-3",
            )}
          >
            <div className="flex items-baseline justify-between gap-2">
              <h3
                className={cn(
                  "pos-market-section-label leading-none text-[var(--pos-ink,#1c1915)] dark:text-foreground",
                  compactShelf ? "text-[0.95rem]" : "text-lg sm:text-xl",
                )}
              >
                {categoryFilterId && !search.trim()
                  ? `${categoryFilterLabel ?? (pharmacy ? "Drawer" : "Aisle")} — ${
                      visibleHits.length === hits.length
                        ? `${hits.length} result${hits.length === 1 ? "" : "s"}`
                        : `${visibleHits.length} of ${hits.length} results`
                    }`
                  : sharedCategoryLabel
                    ? `${sharedCategoryLabel} — ${visibleHits.length} result${visibleHits.length === 1 ? "" : "s"}`
                    : search.trim()
                      ? pharmacy
                        ? "Medicine matches"
                        : "Search results"
                      : typeFilterId
                        ? "Type items"
                        : pharmacy
                          ? "Medicines and front shop"
                          : "Items"}
              </h3>
              {!categoryFilterId && !sharedCategoryLabel && hits.length > 0 ? (
                <span className={cn(POS_MICRO_LABEL, "shrink-0 tabular-nums")}>
                  {hits.length} match{hits.length === 1 ? "" : "es"}
                </span>
              ) : null}
            </div>
            {activePharmacySortLens ? (
              <PharmacySortBar
                lenses={pharmacySortLenses}
                lens={activePharmacySortLens.lens}
                value={activePharmacySortValue}
                total={hits.length}
                onLensChange={(lens) => {
                  setSortLens(lens);
                  setSortValue(null);
                }}
                onValueChange={setSortValue}
              />
            ) : null}
          {visibleHits.length === 0 ? (
            <div className="space-y-2">
              <p className="border border-dashed border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_14%,transparent)] bg-[color-mix(in_srgb,var(--card)_50%,transparent)] py-5 text-center text-xs text-muted-foreground sm:py-8">
                {activePharmacySortValue
                  ? "No medicines match this sort. Choose All to see the whole drawer."
                  : search.trim()
                  ? pharmacy
                    ? "No medicine matches that search. Try the generic name, or scan the pack."
                    : "No items match your search."
                  : categoryFilterId
                    ? pharmacy
                      ? "Nothing in this drawer."
                      : "No items in this aisle."
                    : typeFilterId
                      ? "No items for this type."
                      : pharmacy
                        ? "No medicines or front-shop items yet."
                        : "No items."}
              </p>
              {!search.trim() && !categoryFilterId && !typeFilterId ? (
                <CashierFirstSaleDrawer
                  trigger={
                    <button
                      type="button"
                      className="group flex min-h-11 w-full items-center justify-center gap-2 rounded-none border border-dashed border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_18%,transparent)] bg-[color-mix(in_srgb,var(--card)_60%,transparent)] px-3 py-2 text-center text-[13px] font-semibold text-[color-mix(in_srgb,var(--pos-ink,#1c1915)_55%,transparent)] transition hover:border-[color-mix(in_srgb,var(--pos-primary,#0f766e)_40%,transparent)] hover:text-[var(--pos-primary,#0f766e)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0 sm:text-xs"
                      title="How to take your first sale — summary + full guide"
                    >
                      How to take your first sale
                      <ArrowRight className="size-3.5 transition group-hover:translate-x-0.5" aria-hidden />
                    </button>
                  }
                />
              ) : null}
            </div>
          ) : catalogHybrid ? (
            <PosSearchHitList
              hits={visibleHits}
              shelfPrices={Object.fromEntries(
                visibleHits.map((item) => [
                  item.id,
                  tileShelfLine(online, tileShelfPrices, item.id, uiCopy),
                ]),
              )}
              cartQtyByItem={cartQtyByItem}
              justAddedId={justAddedId}
              currency={currency}
              sharedCategoryLabel={sharedCategoryLabel}
              onPick={handlePickItem}
            />
          ) : (
            <div
              className={cn(
                "grid gap-1.5 sm:gap-2",
                mobilePhone
                  ? "grid-cols-3 content-start gap-x-1.5 gap-y-1 sm:grid-cols-4 sm:gap-2.5 md:grid-cols-5"
                  : compactShelf
                    ? "grid-cols-5 gap-1 sm:grid-cols-6 sm:gap-1.5 md:grid-cols-7 lg:grid-cols-8 xl:grid-cols-9 2xl:grid-cols-10"
                    : "grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-2.5 md:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6",
              )}
            >
              {visibleHits.map((item) => {
                const shelfLine = tileShelfLine(
                  online,
                  tileShelfPrices,
                  item.id,
                  uiCopy,
                );
                return (
                <SearchHitTile
                  key={item.id}
                  item={item}
                  shelfLine={shelfLine}
                  highValue={isHighValueTile(shelfLine)}
                  showCategory={!sharedCategoryLabel}
                  cartQty={cartQtyByItem.get(item.id) ?? 0}
                  justAdded={justAddedId === item.id}
                  compact={tileCompact || mobilePhone}
                  phone={mobilePhone}
                  canAddPhoto={allowAddPhoto}
                  photoUploading={photoUploadingId === item.id}
                  onOpenPhotoPicker={
                    allowAddPhoto ? openProductPhotoPicker : undefined
                  }
                  onPick={(source) => handlePickItem(item, undefined, 1, source)}
                  onPickQuantity={(qty, source) => handlePickItem(item, undefined, qty, source)}
                  onRemoveQuantity={(qty) => handleRemoveQuantity(item.id, qty)}
                />
              );
              })}
            </div>
          )}
        </section>
      ) : null}

      {showCatalog && (alwaysShowTopProducts || topProducts.length > 0) ? (
        catalogHybrid ? (
          <PosFrequentChips
            products={topProducts.slice(0, 24)}
            loading={alwaysShowTopProducts && topProductsLoading}
            title="Frequently sold"
            subtitle="Tap to add · shelf prices"
            shelfPrices={tileShelfPrices}
            online={online}
            priceLoadingLabel={uiCopy.tileShelfLoading}
            priceEmptyLabel={uiCopy.tileShelfEmpty}
            cartQtyByItem={cartQtyByItem}
            justAddedId={justAddedId}
            onPick={handleTopProductPick}
          />
        ) : (
        <section
          aria-label="Top selling products"
          className={cn(
            "border-t border-dashed border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_10%,transparent)] dark:border-border/40",
            mobilePhone
              ? "space-y-1 pt-1"
              : compactShelf
                ? "space-y-2 pt-2"
                : "space-y-3 pt-3",
          )}
        >
          <div className="flex items-end justify-between gap-2">
            <div className="min-w-0">
              {compactShelf || mobilePhone ? (
                <h3
                  className={cn(
                    "pos-market-section-label leading-none text-[var(--pos-ink,#1c1915)] dark:text-foreground",
                    mobilePhone ? "text-[0.82rem]" : "text-[0.95rem]",
                  )}
                >
                  {topProductsHeading}
                </h3>
              ) : (
                <>
                  <h3 className="pos-market-section-label mt-0.5 text-lg leading-none text-[var(--pos-ink,#1c1915)] dark:text-foreground sm:text-xl">
                    {topProductsHeading}
                  </h3>
                  <p className="mt-1 truncate text-[11px] leading-tight text-muted-foreground">
                    Shelf prices · {topProductsSubtitle}
                  </p>
                </>
              )}
            </div>
          </div>
          {alwaysShowTopProducts && topProductsLoading ? (
            <CashierShelfSkeleton
              label="Loading top sellers"
              className={topSellerGridClass}
              count={mobilePhone ? 6 : 8}
              compact={tileCompact || mobilePhone}
              phone={mobilePhone}
            />
          ) : alwaysShowTopProducts && topProducts.length === 0 ? (
            <p className="border border-dashed border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_14%,transparent)] bg-[color-mix(in_srgb,var(--card)_50%,transparent)] py-5 text-center text-xs text-muted-foreground sm:py-8">
              No sales yet — top sellers will appear here after the first sale.
            </p>
          ) : (
            <div ref={topSellerGridRef} className={topSellerGridClass}>
              {shownTopProducts.map((p, index) => {
                const shelfLine = tileShelfLine(online, tileShelfPrices, p.id, uiCopy);
                return (
                <TopSellerTile
                  key={p.id}
                  product={p}
                  shelfLine={shelfLine}
                  rank={index < TOP_SELLER_RANK_LIMIT ? index + 1 : null}
                  highValue={isHighValueTile(shelfLine)}
                  cartQty={cartQtyByItem.get(p.id) ?? 0}
                  justAdded={justAddedId === p.id}
                  compact={tileCompact || mobilePhone}
                  phone={mobilePhone}
                  canAddPhoto={allowAddPhoto}
                  photoUploading={photoUploadingId === p.id}
                  qtyStepper={shelfStepper(p.id, p.name)}
                  onOpenPhotoPicker={
                    allowAddPhoto ? openProductPhotoPicker : undefined
                  }
                  onPick={(source) => handleTopProductPick(p, 1, source)}
                  onPickQuantity={(qty, source) => handleTopProductPick(p, qty, source)}
                  onRemoveQuantity={(qty) => handleRemoveQuantity(p.id, qty)}
                />
              );
              })}
            </div>
          )}
        </section>
        )
      ) : showCatalog && mobilePhone ? (
        <section className="space-y-3 px-1 pt-6 pb-4 text-center">
          <p className="text-[15px] font-semibold tracking-tight text-foreground">
            {pharmacy ? "Dispensary is ready" : "Ready to sell"}
          </p>
          <p className="mx-auto max-w-[16rem] text-[13px] leading-snug text-muted-foreground">
            {pharmacy
              ? "Search a medicine, scan a pack, or open a drawer above to fill the shelf."
              : "Search a product, scan a barcode, or tap an aisle above to fill the shelf."}
          </p>
          <button
            type="button"
            onClick={() => focusSearch()}
            className="mx-auto inline-flex h-11 items-center justify-center gap-2 border border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_14%,transparent)] bg-card px-4 text-[13px] font-semibold text-foreground"
          >
            <Search className="size-4" aria-hidden />
            Start typing
          </button>
        </section>
      ) : null}

      {showCatalog && canBrowseCategories && !mobilePhone ? (
        <section
          className={cn(
            "border-t border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_8%,transparent)] dark:border-border/40",
            tillFit ? "mt-1 space-y-1 pt-1" : compactShelf ? "mt-2 space-y-2 pt-2" : "mt-3 space-y-3 pt-3",
          )}
        >
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div className="min-w-0">
              {compactShelf ? (
                <h3 className="pos-market-section-label text-[0.95rem] leading-none text-[var(--pos-ink,#1c1915)] dark:text-foreground">
                  {pharmacy ? "All drawers" : "Browse aisles"}
                </h3>
              ) : (
                <>
                  <h3 className="pos-market-section-label mt-0.5 text-lg leading-none text-[var(--pos-ink,#1c1915)] dark:text-foreground sm:text-xl">
                    {pharmacy ? "All drawers" : "Browse aisles"}
                  </h3>
                  <p className="mt-1 text-[11px] leading-tight text-muted-foreground">
                    {pharmacy ? "By what it treats" : "A–Z"}
                  </p>
                </>
              )}
            </div>
            <div className="flex items-center gap-2">
              {categoryBrowseStack.length > 0 ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-8 gap-1 text-xs"
                  disabled={!online}
                  onClick={() => setCategoryBrowseStack((s) => s.slice(0, -1))}
                >
                  <ChevronLeft className="size-3.5" />
                  Back
                </Button>
              ) : null}
              {categoryBrowseParentId ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="h-8 text-xs"
                  disabled={!online}
                  onClick={() => {
                    const cur =
                      categoryBrowseStack[categoryBrowseStack.length - 1];
                    applySubtreeFilter(cur.id, cur.name);
                  }}
                >
                  {pharmacy ? "All in this drawer" : "Items here + subs"}
                </Button>
              ) : null}
            </div>
          </div>
          {!online ? (
            <p className="text-xs text-muted-foreground">
              {pharmacy ? "Go online to load the drawers." : "Go online to load the aisle tree."}
            </p>
          ) : categoryTreeBusy ? (
            <p className="text-xs text-muted-foreground">
              {pharmacy ? "Loading drawers…" : "Loading aisles…"}
            </p>
          ) : visibleCategoryTiles.length === 0 ? (
            <p className="border border-dashed border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_14%,transparent)] bg-[color-mix(in_srgb,var(--card)_50%,transparent)] py-8 text-center text-xs text-muted-foreground">
              {pharmacy ? "No active drawers." : "No active aisles."}
            </p>
          ) : (
            <div className="pos-snap-row -mx-1 overflow-x-auto px-1 pb-1 sm:-mx-1.5 sm:px-1.5">
              <div className={cn("flex", compactShelf ? "gap-2" : "gap-2.5 sm:gap-3")}>
                {visibleCategoryTiles.map((node, index) => {
                  const thumb = node.thumbnailUrl?.trim();
                  const kids = (node.children ?? []).filter((c) => c.active);
                  const drillable = kids.length > 0;
                  const countLabel = drillable
                    ? `${kids.length} sub${kids.length === 1 ? "" : "s"}`
                    : node.childCount > 0
                      ? `${node.childCount} item${node.childCount === 1 ? "" : "s"}`
                      : "";
                  const letter = node.name.trim().charAt(0).toUpperCase() || "?";
                  const prevLetter =
                    visibleCategoryTiles[index - 1]?.name
                      .trim()
                      .charAt(0)
                      .toUpperCase() || "";
                  const showLetter = letter !== prevLetter;
                  const CategoryGlyph = pharmacyTherapeuticIcon(node.name);
                  return (
                    <div key={node.id} className="flex shrink-0 items-stretch gap-1.5">
                      {showLetter ? (
                        <span
                          className="flex shrink-0 items-center self-center px-1 text-[10px] font-semibold tabular-nums text-muted-foreground"
                          aria-hidden
                        >
                          {letter}
                        </span>
                      ) : null}
                    <button
                      type="button"
                      disabled={!online}
                      className={cn(
                        "group relative shrink-0 overflow-hidden border border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_8%,transparent)] bg-card text-left transition-colors duration-150",
                        "hover:border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_16%,transparent)] disabled:opacity-50",
                        "focus-visible:outline-none focus-visible:border-[color-mix(in_srgb,var(--pos-primary)_35%,transparent)]",
                        "dark:border-border/40 dark:bg-card",
                        tillFit
                          ? "h-[4.5rem] w-[4.5rem]"
                          : compactShelf
                            ? "h-[5.25rem] w-[5.25rem]"
                            : "h-[6.5rem] w-[6.5rem]",
                      )}
                      onClick={() => {
                        if (!online) return;
                        if (drillable) {
                          setCategoryBrowseStack((s) => [...s, node]);
                          return;
                        }
                        applySubtreeFilter(node.id, node.name);
                      }}
                    >
                      <span
                        className={cn(
                          "absolute inset-0 flex items-center justify-center overflow-hidden",
                          !thumb &&
                            (pharmacy
                              ? "bg-[#F2F7F4] dark:bg-emerald-950/20"
                              : `bg-gradient-to-br ${kioskPlaceholderWashClass(node.name)}`),
                        )}
                      >
                        {thumb ? (
                          <Image
                            src={thumb}
                            alt=""
                            width={52}
                            height={48}
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                            unoptimized
                          />
                        ) : pharmacy ? (
                          <CategoryGlyph
                            className={cn(
                              "text-[#1D4B3B]/60 dark:text-emerald-300/70",
                              compactShelf ? "size-5" : "size-6",
                            )}
                            strokeWidth={1.75}
                            aria-hidden
                          />
                        ) : (
                          <Package
                            className={cn(
                              "opacity-50",
                              compactShelf ? "size-4" : "size-5",
                            )}
                            strokeWidth={1.5}
                            aria-hidden
                          />
                        )}
                      </span>
                      <span
                        className={cn(
                          "pointer-events-none absolute inset-0 bg-gradient-to-t to-transparent",
                          pharmacy
                            ? "from-[#1D4B3B]/90 via-[#1D4B3B]/25"
                            : "from-black/85 via-black/15",
                        )}
                        aria-hidden
                      />
                      <span
                        className={cn(
                          "absolute inset-x-0 bottom-0 z-10 flex flex-col px-1.5 pb-1.5 pt-5 text-white",
                          compactShelf ? "gap-px" : "gap-0.5",
                        )}
                      >
                        <span
                          className={cn(
                            "line-clamp-2 w-full font-semibold uppercase leading-[1.15] tracking-wide drop-shadow-sm",
                            compactShelf ? "text-[10px]" : "text-[11px]",
                          )}
                        >
                          {node.name}
                        </span>
                        {countLabel ? (
                          <span className="text-[9px] font-medium uppercase tracking-wide tabular-nums text-white/75 drop-shadow-sm">
                            {countLabel}
                          </span>
                        ) : null}
                      </span>
                    </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      ) : null}

        </div>

        <CashierCartSidePanel
          currency={currency}
          heading={saleHeading}
          lines={cart.lines}
          grandTotal={cart.grandTotal}
          pulse={pulseCart}
          loading={cart.loading}
          branchSelected={branchSelected}
          allowPriceEdit={allowPriceEdit}
          allowWeighedToggle={allowWeighedToggle}
          weighedToggleBusyItemId={weighedToggleBusyItemId}
          tillListening={cart.stkPushStatus === "awaiting_till"}
          removeLine={cart.removeLine}
          updateLine={cart.updateLine}
          onCheckout={() => setCheckoutDrawerOpen(true)}
          allowClearSale={allowClearSale}
          allowClearAllSales={allowClearAllSales}
          clearableSaleCount={clearableSaleCount}
          onClearSale={cart.onClearSale}
          onEditPrice={(key) => setEditPriceKey(key)}
          onToggleWeighed={onToggleWeighed}
          tender={{
            payMethod: cart.payMethod,
            setPayMethod: cart.setPayMethod,
            splitPay: cart.splitPay,
            setSplitPay: cart.setSplitPay,
            setCreditChangeToWallet: cart.setCreditChangeToWallet,
            canUseTab: cart.canLookupCustomers,
          }}
          className={cn(
            embeddedInDashboard
              ? inDrawer
                ? "sticky top-0 h-[calc(100dvh-4.5rem)]"
                : "sticky top-[3.75rem] h-[calc(100dvh-5.5rem)]"
              : "h-full max-h-full overflow-hidden",
            drawerOpen && "lg:invisible lg:pointer-events-none",
          )}
        />
      </div>

      {/* Dashboard embed keeps a cart dock; /cashier phone uses bottom-nav Cart. */}
      {embeddedInDashboard ? (
      <div
        className={cn(
          "z-30 lg:hidden",
          // Absolute inside the drawer panel — fixed is trapped by ancestor
          // transforms and floats mid-viewport on phones.
          inDrawer ? "absolute inset-x-3" : "fixed inset-x-3",
          cartDockBottomClass,
          !inDrawer &&
            "sm:inset-x-auto sm:right-6 sm:left-auto sm:w-[min(100%-3rem,22rem)]",
        )}
      >
        {(() => {
          const active =
            cartTabs.find((t) => t.id === activeCartId) ?? cartTabs[0];
          if (!active) return null;
          const hasItems = active.itemCount > 0;
          return (
            <button
              type="button"
              data-pos-cart-target
              onClick={() => setCheckoutDrawerOpen(true)}
              className={cn(
                "flex w-full items-center gap-3 px-4 py-3.5 transition-transform duration-200",
                "active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color-mix(in_srgb,var(--pos-primary)_40%,transparent)]",
                pulseCart &&
                  "ring-[3px] ring-[color-mix(in_srgb,var(--pos-primary)_35%,transparent)] ring-offset-2 ring-offset-[var(--pos-paper,#f1ece3)] dark:ring-offset-background",
              )}
              style={{
                backgroundColor: "var(--pos-primary)",
                color: "var(--pos-primary-ink)",
                boxShadow:
                  "0 8px 24px -10px color-mix(in srgb, var(--pos-primary) 55%, transparent)",
              }}
              aria-label={
                hasItems
                  ? `Checkout · ${active.itemCount} items · ${active.grandTotal.toFixed(2)} ${currency}`
                  : "Open cart"
              }
            >
              <span className="relative inline-flex size-10 shrink-0 items-center justify-center bg-[color-mix(in_srgb,var(--pos-primary-ink)_12%,transparent)]">
                <ShoppingCart className="size-5" />
                {hasItems ? (
                  <span
                    className="absolute -right-1 -top-1 inline-flex size-5 items-center justify-center text-[10px] font-bold shadow"
                    style={{
                      backgroundColor: "var(--pos-primary-ink)",
                      color: "var(--pos-primary)",
                    }}
                  >
                    {active.itemCount > 99 ? "99+" : active.itemCount}
                  </span>
                ) : null}
              </span>
              <span className="flex min-w-0 flex-1 flex-col items-stretch leading-none">
                <span className="truncate text-[10px] font-semibold uppercase tracking-[0.14em] opacity-80">
                  {hasItems ? "Checkout" : "Cart empty"}
                </span>
                {hasItems ? (
                  <span className="mt-1.5 flex items-end gap-1">
                    <CashierDottedLeader onPrimary />
                    <span className="inline-flex shrink-0 items-baseline gap-0.5 text-lg font-semibold tabular-nums">
                      <CountUpMoney value={active.grandTotal} />
                      <CashierCurrencySuffix code={currency} onPrimary />
                    </span>
                  </span>
                ) : (
                  <span className="mt-1.5 text-[12px] opacity-75">
                    {pharmacy
                      ? "Search or open a drawer, then tap here to pay"
                      : "Search or pick an aisle, then tap here to pay"}
                  </span>
                )}
              </span>
              <ArrowRight className="size-5 shrink-0 opacity-90" aria-hidden />
            </button>
          );
        })()}
      </div>
      ) : null}
      </>
      )}

      <input
        ref={photoFileInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        tabIndex={-1}
        className="sr-only"
        aria-hidden
        onChange={(e) => {
          void handleProductPhotoFile(e.target.files?.[0]);
        }}
      />

      <CashierProductModal
        item={pickedItem}
        open={modalOpen}
        currency={currency}
        uiCopy={uiCopy}
        branchId={branchId}
        businessId={businessId}
        onStaleItem={onStalePosItem}
        online={online}
        brandTheme={dialogBrandTheme}
        onOpenChange={(o) => {
          setModalOpen(o);
          if (!o) {
            setPickedItem(null);
            window.requestAnimationFrame(() => focusSearch(true));
          }
        }}
        onSubmit={handleAddFromModal}
        allowNegativeStock={allowNegativeStock}
        allowPriceEdit={allowPriceEdit}
      />

      <PosVariantPicker
        parent={variantPicker?.parent ?? null}
        preloaded={variantPicker?.preloaded ?? null}
        open={variantPicker !== null}
        onOpenChange={(o) => {
          if (!o) {
            setVariantPicker(null);
            window.requestAnimationFrame(() => focusSearch(true));
          }
        }}
        online={online}
        currency={currency}
        branchId={branchId}
        businessId={businessId}
        onStaleItem={onStalePosItem}
        brandTheme={dialogBrandTheme}
        cartQtyByItem={cartQtyByItem}
        justAddedId={justAddedId}
        onPick={handlePickItem}
      />

      <WhenOpened open={createProductOpen}>
        <CashierCreateProductModal
          open={createProductOpen}
          onOpenChange={(o) => {
            setCreateProductOpen(o);
            if (!o) window.requestAnimationFrame(() => focusSearch());
          }}
          brandTheme={dialogBrandTheme}
          currency={currency}
          branchId={branchId}
          itemTypes={itemTypes}
          preferredItemTypeId={preferredItemTypeId}
          canLinkSupplier={allowLinkSupplierProducts}
          onCreated={(item, unitPrice) => {
            const added = addLine(item, 1, unitPrice);
            if (added) markAdded(item.id);
          }}
        />
      </WhenOpened>

      <WhenOpened open={suppliersOpen}>
        <CashierSuppliersModal
          open={suppliersOpen}
          onOpenChange={(o) => {
            setSuppliersOpen(o);
            if (!o) window.requestAnimationFrame(() => focusSearch());
          }}
          brandTheme={dialogBrandTheme}
          canWrite={allowCreateSupplier}
          canLink={allowLinkSupplierProducts}
          canReceive={allowReceiveSupply}
          onReceiveSupply={(supplier) => {
            if (!supplier?.id) {
              toast.message("Pick a supplier first", {
                description: "Select a vendor, then Open till — you stay on cashier.",
              });
              return;
            }
            setSuppliersOpen(false);
            setReceiveTillSupplier({
              id: supplier.id,
              name: supplier.name,
            });
            setReceiveTillOpen(true);
          }}
        />
      </WhenOpened>

      <WhenOpened open={receiveTillOpen}>
        <CashierReceiveTillDrawer
          open={receiveTillOpen}
          onOpenChange={(o) => {
            setReceiveTillOpen(o);
            if (!o) {
              setReceiveTillSupplier(null);
              window.requestAnimationFrame(() => focusSearch());
            }
          }}
          supplierId={receiveTillSupplier?.id ?? null}
          supplierName={receiveTillSupplier?.name ?? null}
        />
      </WhenOpened>

      <WhenOpened open={creditTabsOpen}>
        <CashierCreditTabsModal
          open={creditTabsOpen}
          onOpenChange={(o) => {
            setCreditTabsOpen(o);
            if (!o) window.requestAnimationFrame(() => focusSearch());
          }}
          brandTheme={dialogBrandTheme}
          currency={currency}
          receiptPrinter={cart.receiptPrinter}
        />
      </WhenOpened>

      <WhenOpened open={orderPadOpen}>
        <OrderPadDrawer
          open={orderPadOpen}
          onOpenChange={(o) => {
            setOrderPadOpen(o);
            if (!o) window.requestAnimationFrame(() => focusSearch());
          }}
          branchId={branchId}
          canWrite={canWriteOrderPad}
        />
      </WhenOpened>

      <WhenOpened open={supplierOrderOpen}>
        {allowSupplierAutoOrder ? (
          <CashierReplenishFlow
            open={supplierOrderOpen}
            onOpenChange={(o) => {
              setSupplierOrderOpen(o);
              if (!o) window.requestAnimationFrame(() => focusSearch());
            }}
          />
        ) : (
          <TenantOrderDrawer
            open={supplierOrderOpen}
            onOpenChange={(o) => {
              setSupplierOrderOpen(o);
              if (!o) window.requestAnimationFrame(() => focusSearch());
            }}
            onOpenConfirm={
              allowOrderConfirm
                ? () => {
                    setSupplierOrderOpen(false);
                    setOrderConfirmOpen(true);
                  }
                : undefined
            }
          />
        )}
      </WhenOpened>

      <CashierOrderConfirmDrawer
        open={orderConfirmOpen}
        onOpenChange={(o) => {
          setOrderConfirmOpen(o);
          if (!o) window.requestAnimationFrame(() => focusSearch());
        }}
      />

      <CashierEditPriceModal
        open={editPriceKey != null}
        onOpenChange={(o) => {
          if (!o) {
            setEditPriceKey(null);
            window.requestAnimationFrame(() => focusSearch());
          }
        }}
        brandTheme={dialogBrandTheme}
        currency={currency}
        label={
          cart.lines.find((l) => l.key === editPriceKey)?.label ?? "Line price"
        }
        currentPrice={
          cart.lines.find((l) => l.key === editPriceKey)?.unitPrice ?? ""
        }
        costPrice={
          cart.lines.find((l) => l.key === editPriceKey)?.item.buyingPrice ??
          null
        }
        itemId={cart.lines.find((l) => l.key === editPriceKey)?.itemId ?? null}
        branchId={branchId}
        online={online}
        canUpdateCatalog={canPersistShelfPrice}
        onSave={(unitPrice) => {
          if (editPriceKey) {
            cart.updateLine(editPriceKey, "unitPrice", unitPrice);
          }
        }}
        onCatalogPriceSaved={(savedItemId, price) => {
          const label = formatShelfPriceLabel(price, currency);
          if (!label) return;
          setTileShelfPrices((prev) => ({
            ...prev,
            [savedItemId]: label,
          }));
        }}
      />

      <CashierTableDialog
        open={tableDraft != null}
        onOpenChange={(open) => {
          if (!open) setTableDraft(null);
        }}
        branchId={branchId}
        table={tableDraft?.table ?? null}
        brandTheme={dialogBrandTheme}
        onSaved={(saved, created) => {
          setTableDraft(null);
          reloadFloorTables();
          // A new table opens its bill at once: name it, then ring.
          if (created) onOpenTable?.({ id: saved.id, name: saved.name });
        }}
      />

      {tablesTill ? (
        <Dialog open={tablesSheetOpen} onOpenChange={setTablesSheetOpen}>
          <DialogContent
            side="bottom"
            sheetDrag
            showCloseButton={false}
            className="max-h-[85dvh] gap-0 overflow-hidden border-0 bg-transparent p-0 shadow-none"
          >
            <DialogTitle className="sr-only">Tables</DialogTitle>
            {renderTableRail("sheet")}
          </DialogContent>
        </Dialog>
      ) : null}

      <CashierCartDrawer
        open={drawerOpen}
        onOpenChange={(open) => {
          setCheckoutDrawerOpen(open);
          if (
            !open &&
            cart.lastSale != null &&
            cart.lastReceipt != null
          ) {
            // Dismiss receipt only — do not clear/wipe parked till tabs.
            (cart.onReadyForNextSale ?? cart.onStartNewSale)();
          }
          if (!open) {
            window.requestAnimationFrame(() => focusSearch(true));
          }
        }}
        online={online}
        currency={currency}
        branchSelected={branchSelected}
        brandTheme={dialogBrandTheme}
        allowWeighedToggle={allowWeighedToggle}
        weighedToggleBusyItemId={weighedToggleBusyItemId}
        onToggleWeighed={onToggleWeighed}
        allowClearSale={allowClearSale}
        allowClearAllSales={allowClearAllSales}
        clearableSaleCount={clearableSaleCount}
        allowMpesaCode={allowMpesaCode}
        {...cart}
      />

      {showScanner && (
        <BarcodeScanner
          onScan={(barcode) => {
            applyBarcodeSearch(barcode);
            setShowScanner(false);
          }}
          onClose={() => {
            setShowScanner(false);
            window.requestAnimationFrame(() => focusSearch());
          }}
        />
      )}
    </div>
  );
}
