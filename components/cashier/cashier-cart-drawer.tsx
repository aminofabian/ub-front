"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  Banknote,
  Check,
  ChevronDown,
  Gift,
  Search,
  Send,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Trash2,
  UserRound,
  Store,
  Wallet,
  X,
} from "lucide-react";

import { CountUpMoney, formatMoneyAmount } from "@/components/cashier/count-up-money";
import { Button } from "@/components/ui/button";
import { MpesaRailPicker } from "@/components/payments/mpesa-rail-picker";
import { MpesaTransactionCodeField } from "@/components/cashier/mpesa-transaction-code-field";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DashboardFeedback } from "@/components/dashboard-page-ui";
import {
  type CustomerRecord,
  type ItemSummaryRecord,
  type SalePaymentMethod,
  type SaleRecord,
} from "@/lib/api";
import {
  cashierItemPrimaryLabel,
  cashierItemTitleParts,
} from "@/lib/cashier-item-display";
import { isSellBelowCost } from "@/lib/margin-guard";
import { CashierCurrencySuffix } from "./cashier-currency-inline";
import { CashierStockOverrideAction } from "./cashier-stock-override-action";
import { PosSaleCompletePanel } from "./pos-sale-complete-panel";
import { TillLastBasketHint } from "@/components/cashier/till-last-basket-hint";
import {
  customerFindLooksLikeName,
  customerFindQueryKind,
  customerPhoneValidationMessage,
  isValidCustomerPhone,
  storedCustomerPhoneIssue,
} from "@/lib/customer-phone";
import {
  customerPrimaryPhone,
} from "@/components/credits/customer-phone-flag";
import { IS_DESKTOP } from "@/lib/runtime";
import { buildStkPhoneNumber, isStkPhoneValid } from "@/lib/stk-phone";
import type { LocalReceiptPrinterTarget } from "@/lib/desktop-print";
import type { PosReceiptSnapshot } from "@/lib/pos-receipt";
import { settleSplitTender, type SplitSettlement } from "@/lib/split-tender";
import {
  PharmacyTillCartStrip,
  TillMedicineLine,
  usePharmacyCartSummary,
  usePharmacyTill,
} from "@/components/pharmacy/pharmacy-till";
import { cn } from "@/lib/utils";

const fieldClass = (extra?: string) =>
  cn(
    "rounded-none border border-border/55 bg-background px-3 text-sm shadow-sm",
    "focus:outline-none focus-visible:border-[color-mix(in_srgb,var(--pos-primary)_45%,var(--border))] focus-visible:ring-2 focus-visible:ring-[color-mix(in_srgb,var(--pos-primary)_18%,transparent)]",
    extra,
  );

type CartLineLike = {
  key: string;
  itemId: string;
  label: string;
  quantity: string;
  unitPrice: string;
  item: ItemSummaryRecord;
  kind?: "airtime";
};

function payMethodNeedsCustomer(
  method: SalePaymentMethod | "remote_bill" | "kiosk_pay",
): boolean {
  return (
    method === "customer_credit" ||
    method === "customer_wallet" ||
    method === "loyalty_redeem"
  );
}

function isStkTender(
  method: SalePaymentMethod | "remote_bill" | "kiosk_pay",
): boolean {
  return method === "mpesa_manual" || method === "kiosk_pay";
}

function lineSubtotal(line: CartLineLike): number {
  const q = Number(line.quantity);
  const p = Number(line.unitPrice);
  if (!Number.isFinite(q) || !Number.isFinite(p) || q <= 0 || p < 0) return 0;
  return Math.round(q * p * 100) / 100;
}

const CASH_QUICK_AMOUNTS = [50, 100, 200, 500, 1000] as const;

export type CashierCartDrawerProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  online: boolean;
  currency: string;
  branchSelected: boolean;
  brandTheme: CSSProperties;

  lines: CartLineLike[];
  grandTotal: number;
  /** Amount to collect (equals the cart total). */
  payableTotal: number;
  removeLine: (key: string) => void;
  updateLine: (
    key: string,
    field: "quantity" | "unitPrice",
    value: string,
  ) => void;
  allowWeighedToggle?: boolean;
  weighedToggleBusyItemId?: string | null;
  onToggleWeighed?: (lineKey: string) => void;

  payMethod: SalePaymentMethod | "remote_bill" | "kiosk_pay";
  setPayMethod: (m: SalePaymentMethod | "remote_bill" | "kiosk_pay") => void;
  /** Show Kiosk Pay tender only when the merchant has activated Kiosk Pay. */
  kioskPayAvailable?: boolean;
  /** Optional setup hint when Kiosk Pay STK is not fully ready. */
  kioskPayHint?: string | null;
  /** Active STK / custody rails for the M-Pesa lane picker. */
  stkRails?: Array<{
    configId: string;
    gatewayType: string;
    label: string;
    displayName: string;
    isDefault: boolean;
  }>;
  /** Set when GET /rails failed — do not treat as “no lane configured”. */
  stkRailsError?: string | null;
  stkConfigId?: string | null;
  setStkConfigId?: (id: string) => void;
  mpesaRef: string;
  setMpesaRef: (s: string) => void;
  /** Shop setting. Off hides the transaction-code field. */
  allowMpesaCode?: boolean;
  splitPay: boolean;
  setSplitPay: (b: boolean) => void;
  cashSplitStr: string;
  setCashSplitStr: (s: string) => void;
  mpesaSplitStr: string;
  setMpesaSplitStr: (s: string) => void;
  splitMpesaRef: string;
  setSplitMpesaRef: (s: string) => void;
  walletSplitStr: string;
  setWalletSplitStr: (s: string) => void;
  tabSplitStr: string;
  setTabSplitStr: (s: string) => void;
  cashTenderStr: string;
  setCashTenderStr: (s: string) => void;
  creditChangeToWallet: boolean;
  setCreditChangeToWallet: (b: boolean) => void;

  canLookupCustomers: boolean;
  canManageCustomers: boolean;
  /** Create remote grocery invoices (Send bill). */
  canCreateRemoteBill?: boolean;
  /** Delivery bill: who the goods are for. Optional. */
  billLabel?: string;
  setBillLabel?: (s: string) => void;
  /** Delivery bill: phone to prompt. Optional. */
  billPhone?: string;
  setBillPhone?: (s: string) => void;
  customerPhoneQuery: string;
  setCustomerPhoneQuery: (s: string) => void;
  customerHits: CustomerRecord[];
  customerNoPhoneMatch: boolean;
  customerRegisterName: string;
  setCustomerRegisterName: (s: string) => void;
  customerRegisterPhone: string;
  setCustomerRegisterPhone: (s: string) => void;
  customerSearchBusy: boolean;
  customerRegisterBusy: boolean;
  phoneVerificationSent: boolean;
  phoneVerificationCode: string;
  setPhoneVerificationCode: (s: string) => void;
  phoneVerificationChannel: string;
  phoneVerificationCooldownUntil: number;
  /** When false, cashiers may register a new customer without OTP. */
  requirePhoneVerificationForNewTabCustomers?: boolean;
  /** When true, Tab Find accepts name or phone. */
  allowSearchCustomersByName?: boolean;
  /** When true, cash and M-Pesa sales show an optional add/select-customer step (tenant setting, off by default). */
  captureCustomerForCashAndMpesa?: boolean;
  /**
   * Branch receipt setting: keep the optional customer-name field visible on
   * cash / M-Pesa checkout so the name can print on the receipt.
   */
  customerNameOnReceipt?: boolean;
  onSearchCustomers: () => void;
  onSendPhoneVerification: () => void;
  onRegisterCustomer: () => void;
  selectedCustomer: CustomerRecord | null;
  setSelectedCustomer: (c: CustomerRecord | null) => void;

  onComplete: () => void;
  canCompleteSale: boolean;
  loading: boolean;

  outboxCount: number;
  outboxBusy: boolean;
  onRetryOutbox: () => void;

  error: string;
  notice: string;

  canVoid: boolean;
  lastSale: SaleRecord | null;
  lastReceipt: PosReceiptSnapshot | null;
  lastSaleCustomerName: string | null;

  stkAreaCode: string;
  setStkAreaCode: (s: string) => void;
  stkPhone: string;
  setStkPhone: (s: string) => void;
  stkPushStatus: string;
  stkPushError: string;
  /** Gateway-verified / locked M-Pesa amount (shown on confirm). */
  stkLockedAmount?: number | null;
  onStkPush: (phoneNumber: string) => void;
  /** Abandon in-flight STK / till listen. */
  onCancelInFlightMpesa?: () => void;
  voidNotes: string;
  setVoidNotes: (s: string) => void;
  onVoidLastSale: () => void;
  voidLoading: boolean;
  onDownloadReceiptPdf: () => void;
  receiptLoading: boolean;
  onStartNewSale: () => void;
  /**
   * After a completed sale: dismiss receipt UI and focus a blank tab without
   * wiping parked carts. Falls back to onStartNewSale when omitted.
   */
  onReadyForNextSale?: () => void;
  /** Abandon the in-progress cart (with confirm). */
  onClearSale?: () => void;
  /** Opens the Open-shift flow when a sale is blocked by a closed till. */
  onOpenShift?: () => void;
  /**
   * Admin-only: set when checkout failed because stock is short. Renders an
   * override prompt that retries the sale allowing negative stock.
   */
  stockOverrideError?: string | null;
  /** Admin-only: retry the blocked sale allowing stock to go negative. */
  onOverrideStock?: () => void;
  /** Turns on the shop setting, then completes this sale. */
  onEnableOutOfStockSales?: () => Promise<void> | void;
  /**
   * Admin-only: set when a tab registration was blocked on the phone code.
   * Renders an override prompt that registers the customer unverified.
   */
  phoneVerificationOverrideError?: string | null;
  /** Admin-only: register the tab customer without the phone code. */
  onOverridePhoneVerification?: () => void;
  /** Admin-only: whether this user may register a tab customer without the code. */
  canOverridePhoneVerification?: boolean;
  /** Show Clear sale in checkout (tenant setting). */
  allowClearSale?: boolean;
  /** Clear voids every open till tab (admin override). */
  allowClearAllSales?: boolean;
  clearableSaleCount?: number;
  /** Branch CUPS / network printer for raw ESC/POS + cut. */
  receiptPrinter?: LocalReceiptPrinterTarget | null;
  /** Branch setting: show WhatsApp digital receipt after sale. */
  whatsappReceiptEnabled?: boolean;
};

function PayMethodChip({
  active,
  disabled,
  onClick,
  icon,
  label,
  hint,
}: {
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  /** Short second line — what this tender actually does. */
  hint?: string;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      title={hint ? `${label} — ${hint}` : label}
      aria-pressed={active}
      data-active={active ? "true" : "false"}
      className={cn(
        "pay-method-chip relative inline-flex min-h-[3.4rem] w-full items-center justify-center gap-1.5 rounded-[4px] border px-2 py-1.5 text-center transition-all duration-150",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--pos-primary)] focus-visible:ring-offset-1",
        "disabled:cursor-not-allowed disabled:opacity-40",
        active
          ? "border-transparent text-[var(--pos-primary-ink)] shadow-sm"
          : "border-border/45 bg-background/90 text-foreground hover:-translate-y-px hover:border-border hover:bg-card",
      )}
      style={
        active
          ? {
              backgroundColor: "var(--pos-primary)",
              boxShadow:
                "0 6px 18px -10px color-mix(in srgb, var(--pos-primary) 50%, transparent)",
            }
          : undefined
      }
    >
      <span
        className={cn(
          "pay-method-icon relative inline-flex size-6 shrink-0 items-center justify-center rounded-[3px]",
          active
            ? "bg-[color-mix(in_srgb,var(--pos-primary-ink)_14%,transparent)]"
            : "bg-muted/55 text-muted-foreground",
        )}
      >
        {icon}
        {active ? (
          <span className="pay-method-check absolute -right-1 -top-1 flex size-3 items-center justify-center rounded-full bg-[var(--pos-primary-ink)] text-[var(--pos-primary)]">
            <Check className="size-2" strokeWidth={3.5} aria-hidden />
          </span>
        ) : null}
      </span>
      <span className="min-w-0 text-left">
        <span className="block truncate text-[12px] font-semibold leading-none tracking-tight">
          {label}
        </span>
        {hint ? (
          <span
            className={cn(
              "mt-0.5 block truncate text-[9px] font-medium leading-tight",
              active
                ? "text-[color-mix(in_srgb,var(--pos-primary-ink)_72%,transparent)]"
                : "text-muted-foreground",
            )}
          >
            {hint}
          </span>
        ) : null}
      </span>
    </button>
  );
}

function splitCheckoutLine(
  settled: SplitSettlement,
  customerName: string | null,
  currency: string,
): { text: string; tone: "ok" | "short" | "over" } {
  if (settled.change > 0.001) {
    return {
      text: `Give back ${settled.change.toFixed(2)} ${currency}`,
      tone: "ok",
    };
  }
  if (settled.overBy > 0.001) {
    return {
      text: `Over by ${settled.overBy.toFixed(2)} ${currency}`,
      tone: "over",
    };
  }
  if (settled.tab > 0.001 && customerName) {
    return {
      text: `${settled.tab.toFixed(2)} ${currency} to ${customerName}'s tab`,
      tone: "ok",
    };
  }
  if (settled.tab > 0.001 && !customerName) {
    return {
      text: `Find a customer to put ${settled.tab.toFixed(2)} ${currency} on tab`,
      tone: "short",
    };
  }
  if (settled.tab <= 0.001 && settled.wallet > 0) {
    const take = (settled.cashApplied + settled.mpesa).toFixed(2);
    return {
      text: `Wallet ${settled.wallet.toFixed(2)} · collect ${take} ${currency}`,
      tone: "ok",
    };
  }
  if (settled.tab <= 0.001) {
    return { text: "Split covers the total", tone: "ok" };
  }
  return {
    text: `Still need ${settled.tab.toFixed(2)} ${currency}`,
    tone: "short",
  };
}

function SplitCheckoutStatus({
  settled,
  customerName,
  currency,
}: {
  settled: SplitSettlement;
  customerName: string | null;
  currency: string;
}) {
  const line = splitCheckoutLine(settled, customerName, currency);
  return (
    <p
      className={cn(
        "text-[12px] font-medium",
        line.tone === "over"
          ? "text-destructive"
          : line.tone === "ok"
            ? "text-emerald-700 dark:text-emerald-300"
            : "text-muted-foreground",
      )}
    >
      {line.text}
    </p>
  );
}

export function CashierCartDrawer(props: CashierCartDrawerProps) {
  const {
    open,
    onOpenChange,
    online,
    currency,
    branchSelected,
    brandTheme,
    lines,
    grandTotal,
    payableTotal,
    removeLine,
    payMethod,
    setPayMethod,
    kioskPayAvailable = false,
    kioskPayHint = null,
    stkRails = [],
    stkRailsError = null,
    stkConfigId = null,
    setStkConfigId,
    mpesaRef,
    setMpesaRef,
    allowMpesaCode = false,
    setSplitPay,
    splitPay,
    cashSplitStr,
    setCashSplitStr,
    mpesaSplitStr,
    setMpesaSplitStr,
    splitMpesaRef,
    setSplitMpesaRef,
    walletSplitStr,
    setWalletSplitStr,
    tabSplitStr = "",
    setTabSplitStr = () => {},
    cashTenderStr,
    setCashTenderStr,
    creditChangeToWallet,
    setCreditChangeToWallet,
    canLookupCustomers,
    canManageCustomers,
    canCreateRemoteBill = false,
    billLabel = "",
    setBillLabel,
    billPhone = "",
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
    requirePhoneVerificationForNewTabCustomers = true,
    allowSearchCustomersByName = false,
    captureCustomerForCashAndMpesa = false,
    customerNameOnReceipt = false,
    onSearchCustomers,
    onSendPhoneVerification,
    onRegisterCustomer,
    selectedCustomer,
    setSelectedCustomer,
    onComplete,
    canCompleteSale,
    loading,
    outboxCount,
    outboxBusy,
    onRetryOutbox,
    error,
    notice,
    canVoid,
    lastSale,
    lastReceipt,
    stkAreaCode,
    setStkAreaCode,
    stkPhone,
    setStkPhone,
    stkPushStatus,
    stkPushError,
    stkLockedAmount = null,
    onStkPush,
    onCancelInFlightMpesa,
    voidNotes,
    setVoidNotes,
    onVoidLastSale,
    voidLoading,
    onDownloadReceiptPdf,
    receiptLoading,
    onStartNewSale,
    onReadyForNextSale,
    onClearSale,
    onOpenShift,
    stockOverrideError,
    onOverrideStock,
    onEnableOutOfStockSales,
    phoneVerificationOverrideError,
    canOverridePhoneVerification,
    onOverridePhoneVerification,
    allowClearSale = true,
    allowClearAllSales = false,
    clearableSaleCount = 0,
    receiptPrinter,
    whatsappReceiptEnabled = false,
  } = props;

  const pharmacy = usePharmacyTill().enabled;
  const pharmacySummary = usePharmacyCartSummary(lines.map((line) => line.itemId));
  const [linesOpen, setLinesOpen] = useState(false);
  const autoOpenedLines = useRef(false);
  const [optionalFinderOpen, setOptionalFinderOpen] = useState(false);
  const [desktop, setDesktop] = useState(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(min-width: 640px)").matches
      : false,
  );

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 640px)");
    const sync = () => setDesktop(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (autoOpenedLines.current || desktop || lines.length === 0) return;
    // On a phone the payment sheet is tall; opening the receipt gives it context instead of an empty panel.
    autoOpenedLines.current = true;
    setLinesOpen(true);
  }, [desktop, lines.length]);
  const saleComplete = lastSale != null && lastReceipt != null;

  const walletBalance = selectedCustomer
    ? Number(selectedCustomer.credit.walletBalance)
    : NaN;
  const walletAvail =
    Number.isFinite(walletBalance) && walletBalance > 0 ? walletBalance : 0;
  const walletSplitNum = Number(walletSplitStr.trim());
  const walletSplitApplied =
    Number.isFinite(walletSplitNum) && walletSplitNum > 0 ? walletSplitNum : 0;
  const walletOverAvail =
    splitPay &&
    walletSplitApplied > 0 &&
    (!selectedCustomer || walletSplitApplied > walletAvail + 0.001);
  const splitUsesWallet = splitPay && walletSplitApplied > 0;
  const tabSplitNum = Number(tabSplitStr.trim());
  const tabSplitApplied =
    Number.isFinite(tabSplitNum) && tabSplitNum > 0 ? tabSplitNum : 0;
  const splitWalletForSettle =
    splitPay && selectedCustomer && walletAvail > 0
      ? Math.min(walletSplitApplied, walletAvail)
      : 0;
  const splitSettlement = settleSplitTender({
    total: grandTotal,
    wallet: splitWalletForSettle,
    cash: Number(cashSplitStr.trim()) || 0,
    mpesa: Number(mpesaSplitStr.trim()) || 0,
    tab: tabSplitApplied,
  });
  const splitUsesTab = splitPay && splitSettlement.tab > 0.001;
  const customerNeeded =
    (!splitPay && payMethodNeedsCustomer(payMethod)) ||
    creditChangeToWallet ||
    splitUsesWallet ||
    splitUsesTab;
  const creditRegisterContext =
    payMethod === "customer_credit" || creditChangeToWallet || splitUsesTab;
  /** Optional customer capture on cash / M-Pesa (tenant and/or receipt setting). */
  const captureCustomerSimple =
    (captureCustomerForCashAndMpesa || customerNameOnReceipt) &&
    canLookupCustomers &&
    !splitPay &&
    !creditChangeToWallet &&
    (payMethod === "cash" ||
      payMethod === "mpesa_manual" ||
      payMethod === "kiosk_pay");
  const registerNeedsOtp =
    requirePhoneVerificationForNewTabCustomers && creditRegisterContext;
  const selectedPhone = selectedCustomer
    ? customerPrimaryPhone(selectedCustomer.phones)
    : null;
  const showCustomerPicker =
    (canLookupCustomers &&
      ((!splitPay && payMethodNeedsCustomer(payMethod)) ||
        creditChangeToWallet ||
        splitPay)) ||
    captureCustomerSimple;
  const optionalBusy =
    captureCustomerSimple &&
    (Boolean(selectedCustomer) ||
      customerPhoneQuery.trim().length > 0 ||
      customerHits.length > 0);
  const showCollapsedOptional =
    captureCustomerSimple && !optionalFinderOpen && !selectedCustomer;

  useEffect(() => {
    if (optionalBusy) setOptionalFinderOpen(true);
  }, [optionalBusy]);

  useEffect(() => {
    if (!captureCustomerSimple) setOptionalFinderOpen(false);
  }, [captureCustomerSimple]);

  const tenderNum = Number(cashTenderStr.trim());
  const cashChange =
    Number.isFinite(tenderNum) && tenderNum >= grandTotal
      ? (tenderNum - grandTotal).toFixed(2)
      : null;
  const splitChange = splitPay ? splitSettlement.change : 0;
  const cashReady =
    !splitPay &&
    payMethod === "cash" &&
    cashChange != null &&
    Number.isFinite(tenderNum);
  const changeDueAmount =
    cashReady && cashChange != null ? Number(cashChange) : 0;

  const cashTenderStrRef = useRef(cashTenderStr);
  cashTenderStrRef.current = cashTenderStr;
  const lastAutoTenderRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open || saleComplete) {
      lastAutoTenderRef.current = null;
      return;
    }
    if (splitPay || payMethod !== "cash") return;
    if (payableTotal <= 0) return;

    const next = payableTotal.toFixed(2);
    const current = cashTenderStrRef.current.trim();
    const lastAuto = lastAutoTenderRef.current;
    // Keep a cashier-typed tender (e.g. 200) — do not snap back to the bill.
    if (current !== "" && lastAuto != null && current !== lastAuto) {
      return;
    }
    lastAutoTenderRef.current = next;
    if (current !== next) {
      setCashTenderStr(next);
    }
    setCreditChangeToWallet(false);
  }, [
    open,
    saleComplete,
    splitPay,
    payMethod,
    payableTotal,
    setCashTenderStr,
    setCreditChangeToWallet,
  ]);

  // Keep wallet split within the selected customer's available balance.
  useEffect(() => {
    if (!open || saleComplete || !splitPay) return;
    if (!selectedCustomer) {
      if (walletSplitStr.trim()) {
        setWalletSplitStr("");
      }
      return;
    }
    const bal = Number(selectedCustomer.credit.walletBalance);
    const avail = Number.isFinite(bal) && bal > 0 ? bal : 0;
    const current = Number(walletSplitStr.trim());
    if (avail <= 0) {
      if (walletSplitStr.trim() && walletSplitStr.trim() !== "0") {
        setWalletSplitStr("");
      }
      const c = Number(cashSplitStr.trim()) || 0;
      const m = Number(mpesaSplitStr.trim()) || 0;
      const t = Number(tabSplitStr.trim()) || 0;
      if (c <= 0 && m <= 0 && t <= 0) {
        setCashSplitStr(grandTotal.toFixed(2));
      }
      return;
    }
    const maxApply = Math.min(avail, grandTotal);
    const tabPart = Number(tabSplitStr.trim()) || 0;
    if (!Number.isFinite(current) || current <= 0) {
      setWalletSplitStr(maxApply.toFixed(2));
      const rem = Math.round((grandTotal - maxApply - tabPart) * 100) / 100;
      const m = Number(mpesaSplitStr.trim());
      if (!Number.isFinite(m) || m <= 0) {
        setCashSplitStr(rem > 0 ? rem.toFixed(2) : "0");
      }
      return;
    }
    if (current > maxApply + 0.001) {
      setWalletSplitStr(maxApply.toFixed(2));
      const rem = Math.round((grandTotal - maxApply - tabPart) * 100) / 100;
      const m = Number(mpesaSplitStr.trim());
      if (!Number.isFinite(m) || m <= 0) {
        setCashSplitStr(rem > 0 ? rem.toFixed(2) : "0");
      }
    }
  }, [
    open,
    saleComplete,
    splitPay,
    selectedCustomer,
    grandTotal,
    walletSplitStr,
    cashSplitStr,
    mpesaSplitStr,
    tabSplitStr,
    setWalletSplitStr,
    setCashSplitStr,
  ]);

  useEffect(() => {
    if (open) setLinesOpen(false);
  }, [open]);

  const completeBlockedHint = (() => {
    if (loading || lines.length === 0 || !branchSelected || canCompleteSale) {
      return null;
    }
    if (splitPay) {
      if (walletOverAvail) {
        if (!selectedCustomer) {
          return "Find a customer before applying wallet.";
        }
        return `Wallet only has ${walletAvail.toFixed(2)} ${currency}.`;
      }
      if (splitUsesWallet && !selectedCustomer) {
        return "Find a customer to apply wallet.";
      }
      if (splitUsesTab && !selectedCustomer) {
        return "Find a customer to put part of this sale on tab.";
      }
      if (
        splitUsesTab &&
        selectedCustomer?.credit.creditSuspended
      ) {
        return "This customer's tab is suspended. Cover the full amount without tab.";
      }
      const nonCash =
        Math.round(
          (splitSettlement.wallet + splitSettlement.mpesa + tabSplitApplied) *
            100,
        ) / 100;
      if (nonCash > grandTotal + 0.001) {
        return "M-Pesa, wallet, and tab are more than the total.";
      }
      if (splitSettlement.overBy > 0.001) {
        return "The other amounts already cover the total.";
      }
      if (
        splitSettlement.change > 0.001 &&
        splitSettlement.mpesa <= 0 &&
        splitSettlement.wallet <= 0 &&
        tabSplitApplied <= 0 &&
        !selectedCustomer
      ) {
        return "Add M-Pesa, tab, or a customer, or take this payment as cash.";
      }
      return "Split amounts must add up to the total.";
    }
    if (payMethod === "cash") {
      if (creditChangeToWallet && !selectedCustomer) {
        return "Find a customer to credit change to wallet.";
      }
      return "Cash received is still short of the total.";
    }
    if (payMethod === "remote_bill") {
      if (!online) return "Sending a bill needs a connection.";
      if (billPhone.trim() && !isValidCustomerPhone(billPhone)) {
        return "That number can't take an M-Pesa prompt. Clear it, or enter a full phone.";
      }
      return "Finish payment details to complete.";
    }
    if (customerNeeded && !selectedCustomer) {
      return "Pick a customer to continue.";
    }
    if (payMethod === "customer_credit" && selectedCustomer) {
      if (selectedCustomer.credit.creditSuspended) {
        return "This tab is suspended. They cannot take more credit.";
      }
      return "Confirm a valid phone for tab credit.";
    }
    return "Finish payment details to complete.";
  })();

  const setCashFromPicker = (amount: number) => {
    setCashTenderStr(amount.toFixed(2));
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        side={desktop ? "right" : "bottom"}
        sheetDrag={!desktop}
        overlayClassName="bg-black/45 backdrop-blur-[3px] dark:bg-black/55"
        className={cn(
          "gap-0 border-border/40 p-0 shadow-2xl",
          "flex flex-col overflow-hidden bg-[color-mix(in_srgb,var(--background)_92%,var(--pos-primary)_3%)]",
          desktop
            ? "max-w-[min(100%,26rem)] sm:max-w-[26rem]"
            : "h-[min(96dvh,100%)] max-h-[96dvh] rounded-t-[1.25rem]",
        )}
        style={brandTheme}
        showCloseButton={desktop}
      >
        {saleComplete ? (
          <>
            <div className="shrink-0 border-b border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_10%,transparent)] px-4 py-3 print:hidden dark:border-border/40">
              <DialogHeader className="min-w-0 pr-8">
                <DialogTitle className="text-base font-semibold">
                  {lastReceipt.unpaidBillBarcode ? "Bill sent" : "Sale complete"}
                </DialogTitle>
                <DialogDescription className="sr-only">
                  {lastReceipt.unpaidBillBarcode
                    ? "Receipt for the unpaid bill"
                    : "Receipt and summary for the completed sale"}
                </DialogDescription>
              </DialogHeader>
            </div>
            <PosSaleCompletePanel
              sale={lastSale}
              receipt={lastReceipt}
              currency={currency}
              error={error}
              canVoid={canVoid}
              voidNotes={voidNotes}
              setVoidNotes={setVoidNotes}
              onVoidLastSale={onVoidLastSale}
              voidLoading={voidLoading}
              onDownloadReceiptPdf={onDownloadReceiptPdf}
              receiptLoading={receiptLoading}
              onStartNewSale={onReadyForNextSale ?? onStartNewSale}
              receiptPrinter={receiptPrinter}
              whatsappReceiptEnabled={whatsappReceiptEnabled}
            />
          </>
        ) : (
          <>
            <div
              className="relative shrink-0 border-b border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_10%,transparent)] px-3.5 py-2.5 dark:border-border/40"
              style={{
                background:
                  "linear-gradient(135deg, color-mix(in srgb, var(--pos-primary) 12%, transparent) 0%, transparent 65%)",
              }}
            >
              <DialogHeader className={cn("relative min-w-0", desktop && "pr-7")}>
                <div className="flex items-center gap-2">
                  <DialogTitle
                    className={
                      desktop
                        ? "text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground"
                        : "text-[1.5rem] font-normal tracking-[-0.02em] text-[var(--op-ink)]"
                    }
                    style={
                      desktop
                        ? undefined
                        : {
                            fontFamily:
                              'var(--font-cormorant), Georgia, "Times New Roman", serif',
                          }
                    }
                  >
                    {pharmacy ? "Dispense & pay" : "Checkout"}
                  </DialogTitle>
                  <span className="ml-auto flex shrink-0 items-center gap-0.5">
                  {lines.length > 0 ? (
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 rounded-none px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground"
                      onClick={() => setLinesOpen((v) => !v)}
                      aria-expanded={linesOpen}
                    >
                      <ShoppingBag className="size-3" aria-hidden />
                      {lines.length} item{lines.length === 1 ? "" : "s"}
                      <ChevronDown
                        className={cn(
                          "size-3 transition-transform duration-200",
                          linesOpen && "rotate-180",
                        )}
                        aria-hidden
                      />
                    </button>
                  ) : null}
                  {!desktop ? (
                    <DialogClose asChild>
                      <button
                        type="button"
                        className="flex size-9 shrink-0 items-center justify-center rounded-none text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                        aria-label="Close checkout"
                      >
                        <X className="size-4" aria-hidden />
                      </button>
                    </DialogClose>
                  ) : null}
                  </span>
                </div>
                <DialogDescription className="sr-only">
                  {pharmacy ? "Dispense this sale and take payment" : "Pay for this cart and complete the sale"}
                </DialogDescription>
              </DialogHeader>
              <div className="relative mt-1 flex items-end justify-between gap-3">
                <div className="flex min-w-0 items-baseline gap-1.5">
                  <span className="pos-market-section-label min-w-0 whitespace-nowrap text-[clamp(1.45rem,6.2vw,2.1rem)] leading-none tabular-nums">
                    <CountUpMoney value={grandTotal} duration={300} />
                  </span>
                  <CashierCurrencySuffix
                    code={currency}
                    className="!text-[11px] tracking-[0.12em] text-muted-foreground/70"
                  />
                </div>
                {splitPay && splitChange > 0 ? (
                  <p className="shrink-0 rounded-none bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:text-emerald-200">
                    Change {splitChange.toFixed(2)}
                  </p>
                ) : cashReady && changeDueAmount > 0 ? (
                  <p className="shrink-0 rounded-none bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:text-emerald-200">
                    {creditChangeToWallet
                      ? `+${cashChange} wallet`
                      : `Change ${cashChange}`}
                  </p>
                ) : cashReady ? (
                  <p className="inline-flex shrink-0 items-center gap-1 rounded-none bg-[color-mix(in_srgb,var(--pos-primary)_14%,transparent)] px-2 py-0.5 text-[10px] font-semibold text-[var(--pos-primary)]">
                    <Check className="size-3" strokeWidth={3} aria-hidden />
                    Exact
                  </p>
                ) : null}
              </div>
              <PharmacyTillCartStrip itemIds={lines.map((l) => l.itemId)} className="mt-2 border border-border/40 bg-background/80" />
              {linesOpen && lines.length > 0 ? (
                <ul className="pos-scroll mt-2 max-h-[min(34vh,16rem)] space-y-0.5 overflow-y-auto overscroll-contain rounded-none border border-border/40 bg-background/80 p-1 sm:max-h-28">
                  {lines.map((line) => {
                    const subtotal = lineSubtotal(line);
                    const full = cashierItemPrimaryLabel(line.item);
                    const { primary, option } = cashierItemTitleParts(line.item);
                    const belowCost = isSellBelowCost(
                      line.unitPrice,
                      line.item.buyingPrice,
                      { clearance: line.item.isClearance === true },
                    );
                    return (
                      <li
                        key={line.key}
                        className="animate-pos-line-in flex items-center gap-2 rounded-none px-2 py-1.5 text-[11px] transition-colors hover:bg-muted/45"
                      >
                        <span className="min-w-0 flex-1 truncate font-medium">
                          {primary}
                          {option ? (
                            <span className="text-muted-foreground"> · {option}</span>
                          ) : null}
                          {belowCost ? (
                            <span className="ml-1 font-semibold text-rose-700">
                              · Below cost
                            </span>
                          ) : null}
                          <TillMedicineLine itemId={line.itemId} where="cart" className="truncate font-normal" />
                        </span>
                        <span
                          className={cn(
                            "shrink-0 tabular-nums",
                            belowCost
                              ? "font-semibold text-rose-700"
                              : "text-muted-foreground",
                          )}
                        >
                          <CountUpMoney value={subtotal} />
                        </span>
                        <button
                          type="button"
                          className="flex size-8 shrink-0 items-center justify-center rounded-none text-muted-foreground hover:bg-muted hover:text-destructive sm:size-6"
                          aria-label={`Remove ${full}`}
                          onClick={() => removeLine(line.key)}
                        >
                          <Trash2 className="size-3" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </div>

            <div className="pos-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-3.5 py-2.5">
              <div className="space-y-2.5">
                <section className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                      Payment
                    </h3>
                    <label className="flex cursor-pointer items-center gap-1.5 text-[10px] text-muted-foreground">
                      <input
                        type="checkbox"
                        className="size-3 rounded border-border/60 accent-[var(--pos-primary)]"
                        checked={splitPay}
                        disabled={
                          payMethod === "loyalty_redeem" ||
                          payMethod === "remote_bill" ||
                          creditChangeToWallet
                        }
                        onChange={(e) => {
                          const next = e.target.checked;
                          if (
                            next &&
                            (payMethod === "loyalty_redeem" ||
                              payMethod === "remote_bill")
                          ) {
                            return;
                          }
                          if (next && payMethod === "customer_wallet") {
                            // Keep wallet as part of the split mix.
                          } else if (
                            next &&
                            payMethod === "customer_credit"
                          ) {
                            if (!tabSplitStr.trim() && grandTotal > 0) {
                              setTabSplitStr(grandTotal.toFixed(2));
                            }
                          } else if (next && payMethodNeedsCustomer(payMethod)) {
                            setPayMethod("cash");
                          }
                          if (next) {
                            setCreditChangeToWallet(false);
                          }
                          setSplitPay(next);
                        }}
                      />
                      Split
                    </label>
                  </div>

                  {!splitPay &&
                  stkPushStatus === "awaiting_till" &&
                  !isStkTender(payMethod) ? (
                    <p className="rounded-none border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-[11px] font-medium text-sky-900 dark:border-sky-900 dark:bg-sky-950/30 dark:text-sky-100">
                      Listening for M-Pesa till payment… Sale completes when paid.
                    </p>
                  ) : null}

                  {!splitPay ? (
                    <div className="grid grid-cols-3 gap-1.5">
                      <PayMethodChip
                        active={payMethod === "cash"}
                        onClick={() => setPayMethod("cash")}
                        icon={<Banknote className="size-3" aria-hidden />}
                        label="Cash"
                        hint="Handed over"
                      />
                      <PayMethodChip
                        active={payMethod === "mpesa_manual"}
                        onClick={() => setPayMethod("mpesa_manual")}
                        icon={<Smartphone className="size-3" aria-hidden />}
                        label="M-Pesa"
                        hint={
                          stkRailsError
                            ? "Couldn’t load lanes"
                            : stkRails.length > 1
                              ? "Pick lane below"
                              : stkRails[0]
                                ? stkRails[0].gatewayType === "CUSTODY_MPESA"
                                  ? "Till / paybill"
                                  : stkRails[0].gatewayType === "KOPOKOPO"
                                    ? "KopoKopo"
                                    : stkRails[0].gatewayType === "DARAJA"
                                      ? "Daraja"
                                      : "STK prompt"
                                : "Not set up"
                        }
                      />
                      {/* Kiosk Pay STK needs the cloud wallet — hide on offline desktop. */}
                      {!IS_DESKTOP && kioskPayAvailable ? (
                        <PayMethodChip
                          active={payMethod === "kiosk_pay"}
                          onClick={() => setPayMethod("kiosk_pay")}
                          icon={<Store className="size-3" aria-hidden />}
                          label="Kiosk Pay"
                          hint="To your wallet"
                        />
                      ) : null}
                      {canCreateRemoteBill ? (
                        <PayMethodChip
                          active={payMethod === "remote_bill"}
                          disabled={!online}
                          onClick={() => {
                            setSplitPay(false);
                            setCreditChangeToWallet(false);
                            setPayMethod("remote_bill");
                          }}
                          icon={<Send className="size-3" aria-hidden />}
                          label="Send bill"
                          hint={online ? "Unpaid sale" : "Needs a connection"}
                        />
                      ) : null}
                      {canLookupCustomers ? (
                        <PayMethodChip
                          active={payMethod === "customer_credit"}
                          disabled={Boolean(
                            selectedCustomer?.credit.creditSuspended,
                          )}
                          onClick={() => {
                            setSplitPay(false);
                            setCreditChangeToWallet(false);
                            setPayMethod("customer_credit");
                          }}
                          icon={<UserRound className="size-3" aria-hidden />}
                          label={
                            selectedCustomer?.credit.creditSuspended
                              ? "Tab suspended"
                              : "Tab"
                          }
                          hint="On account"
                        />
                      ) : null}
                      {canLookupCustomers ? (
                        <PayMethodChip
                          active={payMethod === "customer_wallet"}
                          disabled={!online}
                          onClick={() => {
                            setSplitPay(false);
                            setCreditChangeToWallet(false);
                            setPayMethod("customer_wallet");
                          }}
                          icon={<Wallet className="size-3" aria-hidden />}
                          label="Wallet"
                          hint="Customer balance"
                        />
                      ) : null}
                      {canLookupCustomers ? (
                        <PayMethodChip
                          active={payMethod === "loyalty_redeem"}
                          disabled={!online}
                          onClick={() => {
                            setSplitPay(false);
                            setCreditChangeToWallet(false);
                            setPayMethod("loyalty_redeem");
                          }}
                          icon={<Gift className="size-3" aria-hidden />}
                          label="Loyalty"
                          hint="Redeem points"
                        />
                      ) : null}
                    </div>
                  ) : null}

                  {!splitPay && payMethod === "remote_bill" ? (
                    <div className="space-y-2 border border-dashed border-[color-mix(in_srgb,var(--pos-primary)_45%,var(--border))] bg-[color-mix(in_srgb,var(--pos-primary)_6%,transparent)] p-2.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                          Delivery slip
                        </p>
                        <p className="text-[10px] text-muted-foreground">
                          Not a tab
                        </p>
                      </div>
                      <p className="text-[12px] leading-snug text-foreground">
                        The goods go out now. This stays an unpaid sale until
                        someone marks it cash, M-Pesa, or returned. The shift
                        cannot close while it is still out.
                      </p>
                      <input
                        className={fieldClass("h-9 w-full text-[13px]")}
                        value={billLabel}
                        onChange={(e) => setBillLabel?.(e.target.value)}
                        placeholder="Who it's for — name, gate, rider…"
                        aria-label="Who the bill is for"
                        maxLength={80}
                      />
                      <input
                        className={fieldClass("h-9 w-full text-[13px]")}
                        value={billPhone}
                        onChange={(e) => setBillPhone?.(e.target.value)}
                        inputMode="tel"
                        placeholder="Phone to prompt M-Pesa (optional)"
                        aria-label="Phone to prompt for this bill"
                      />
                      {billPhone.trim() && !isValidCustomerPhone(billPhone) ? (
                        <p className="text-[10px] text-destructive">
                          {customerPhoneValidationMessage(billPhone) ??
                            "Enter a valid phone, or leave it blank."}
                        </p>
                      ) : billPhone.trim() ? (
                        <p className="text-[10px] text-sky-800 dark:text-sky-200">
                          We&apos;ll listen on this number. You can still clear the
                          bill by hand.
                        </p>
                      ) : (
                        <p className="text-[10px] text-muted-foreground">
                          No number is fine. Clear the bill from Bills when the
                          goods are paid or come back.
                        </p>
                      )}
                      {canLookupCustomers ? (
                        <div className="space-y-1.5 border-t border-border/50 pt-2">
                          <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                            Link a saved customer
                          </p>
                          {selectedCustomer ? (
                            <div className="flex items-center justify-between gap-2 bg-background/80 px-2 py-1.5 text-[12px]">
                              <span className="min-w-0 truncate font-medium">
                                {selectedCustomer.name}
                              </span>
                              <button
                                type="button"
                                className="shrink-0 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
                                onClick={() => setSelectedCustomer(null)}
                              >
                                Unlink
                              </button>
                            </div>
                          ) : (
                            <>
                              <div className="flex items-center gap-1.5">
                                <input
                                  className={fieldClass("h-9 min-w-0 flex-1 text-[13px]")}
                                  value={customerPhoneQuery}
                                  onChange={(e) =>
                                    setCustomerPhoneQuery(e.target.value)
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                      e.preventDefault();
                                      onSearchCustomers();
                                    }
                                  }}
                                  placeholder="Find by name or phone"
                                  disabled={!online}
                                  aria-label="Find a customer to link to this bill"
                                />
                                <Button
                                  type="button"
                                  variant="secondary"
                                  className="h-9 shrink-0 rounded-none px-2.5 text-xs font-semibold"
                                  disabled={
                                    !online ||
                                    customerSearchBusy ||
                                    !customerPhoneQuery.trim()
                                  }
                                  onClick={onSearchCustomers}
                                >
                                  {customerSearchBusy ? "…" : "Find"}
                                </Button>
                              </div>
                              {customerHits.length > 0 ? (
                                <ul className="max-h-28 space-y-0.5 overflow-y-auto">
                                  {customerHits.map((c) => (
                                    <li key={c.id}>
                                      <button
                                        type="button"
                                        className="w-full px-2 py-1.5 text-left text-[12px] hover:bg-background/80"
                                        onClick={() => {
                                          setSelectedCustomer(c);
                                          if (!billLabel.trim()) {
                                            setBillLabel?.(c.name);
                                          }
                                          if (!billPhone.trim()) {
                                            const phone = customerPrimaryPhone(
                                              c.phones,
                                            );
                                            if (phone) setBillPhone?.(phone);
                                          }
                                        }}
                                      >
                                        <span className="font-medium">
                                          {c.name}
                                        </span>
                                        <span className="mt-0.5 block text-muted-foreground">
                                          {customerPrimaryPhone(c.phones) ||
                                            "No phone saved"}
                                        </span>
                                      </button>
                                    </li>
                                  ))}
                                </ul>
                              ) : null}
                            </>
                          )}
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  {showCustomerPicker && showCollapsedOptional ? (
                    <div className="space-y-1">
                      <button
                        type="button"
                        disabled={!online}
                        onClick={() => setOptionalFinderOpen(true)}
                        className="flex h-9 w-full items-center justify-between rounded-none border border-dashed border-border/70 bg-card/80 px-3 text-left text-[12px] font-medium text-muted-foreground hover:bg-muted/40 disabled:opacity-40"
                      >
                        <span>Link customer</span>
                        <span className="font-normal text-muted-foreground/70">
                          Optional
                        </span>
                      </button>
                      <p className="px-0.5 text-[10px] text-muted-foreground">
                        Walk-ins stay quick. Repeat sales build who-buys-what
                        history.
                      </p>
                    </div>
                  ) : null}

                  {showCustomerPicker && !showCollapsedOptional ? (
                    <div className="space-y-2 rounded-none border border-border/45 bg-card/80 p-2.5">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                        {creditChangeToWallet
                          ? "Credit change to"
                          : payMethod === "remote_bill"
                            ? "Send bill to"
                            : splitPay
                              ? "Customer"
                              : captureCustomerSimple
                                ? "Customer (optional)"
                                : "Customer"}
                      </p>
                      <div className="flex items-center gap-1.5">
                        <div className="relative min-w-0 flex-1">
                          <Search
                            className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground/70"
                            aria-hidden
                          />
                          <input
                            className={fieldClass(
                              "h-9 w-full pl-8 text-[13px]",
                            )}
                            value={customerPhoneQuery}
                            onChange={(e) =>
                              setCustomerPhoneQuery(e.target.value)
                            }
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                onSearchCustomers();
                              }
                            }}
                            placeholder={
                              allowSearchCustomersByName &&
                              (creditRegisterContext ||
                                captureCustomerSimple ||
                                payMethodNeedsCustomer(payMethod))
                                ? "Name or phone…"
                                : "Phone 2547… or 07…"
                            }
                            disabled={!online}
                            aria-label="Find customer by name or phone"
                          />
                        </div>
                        <Button
                          type="button"
                          variant="secondary"
                          className="h-9 shrink-0 rounded-none px-2.5 text-xs font-semibold"
                          disabled={
                            !online ||
                            customerSearchBusy ||
                            !customerPhoneQuery.trim() ||
                            ((payMethod === "customer_credit" ||
                              creditChangeToWallet) &&
                              !allowSearchCustomersByName &&
                              !isValidCustomerPhone(customerPhoneQuery))
                          }
                          onClick={onSearchCustomers}
                        >
                          {customerSearchBusy ? "…" : "Find"}
                        </Button>
                        {captureCustomerSimple && !selectedCustomer ? (
                          <button
                            type="button"
                            onClick={() => {
                              setCustomerPhoneQuery("");
                              setOptionalFinderOpen(false);
                            }}
                            className="h-9 shrink-0 px-1.5 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
                          >
                            Skip
                          </button>
                        ) : null}
                      </div>
                      {!selectedCustomer &&
                      !(
                        (payMethod === "customer_credit" ||
                          creditChangeToWallet) &&
                        !allowSearchCustomersByName &&
                        customerPhoneQuery.trim() &&
                        !isValidCustomerPhone(customerPhoneQuery)
                      ) ? (
                        <p className="text-[10px] text-muted-foreground">
                          {customerSearchBusy
                            ? "Searching…"
                            : customerFindQueryKind(customerPhoneQuery) ===
                                "phone"
                              ? "Matching phone…"
                              : customerFindQueryKind(customerPhoneQuery) ===
                                  "name"
                                ? "Matching name…"
                                : customerFindQueryKind(customerPhoneQuery) ===
                                    "mixed"
                                  ? "Matching name & phone…"
                                  : allowSearchCustomersByName
                                    ? "Type a name or phone — matches appear as you type"
                                    : "Enter a phone number"}
                        </p>
                      ) : null}
                      {(payMethod === "customer_credit" ||
                        creditChangeToWallet) &&
                      !allowSearchCustomersByName &&
                      customerPhoneQuery.trim() &&
                      !isValidCustomerPhone(customerPhoneQuery) ? (
                        <p className="text-[10px] text-destructive">
                          {customerPhoneValidationMessage(customerPhoneQuery) ??
                            "Enter a valid phone number."}
                        </p>
                      ) : null}
                      {customerHits.length > 0 && !selectedCustomer ? (
                        <ul className="max-h-28 space-y-0.5 overflow-y-auto">
                          {customerHits.map((c) => {
                            const hitPhone = customerPrimaryPhone(c.phones);
                            const phoneIssue = storedCustomerPhoneIssue(hitPhone);
                            return (
                              <li key={c.id}>
                                <button
                                  type="button"
                                  className={cn(
                                    "w-full rounded-none px-2 py-1.5 text-left text-[12px] transition-colors hover:bg-muted/50",
                                    phoneIssue && "ring-1 ring-destructive/40",
                                  )}
                                  onClick={() => setSelectedCustomer(c)}
                                >
                                  <span className="font-medium">{c.name}</span>
                                  <span
                                    className={cn(
                                      "mt-0.5 block",
                                      phoneIssue
                                        ? "text-destructive"
                                        : "text-muted-foreground",
                                    )}
                                  >
                                    {hitPhone}
                                  </span>
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      ) : null}
                      {((creditRegisterContext &&
                        (isValidCustomerPhone(customerPhoneQuery) ||
                          (allowSearchCustomersByName &&
                            customerFindLooksLikeName(customerPhoneQuery)))) ||
                        captureCustomerSimple) &&
                      customerNoPhoneMatch &&
                      !selectedCustomer &&
                      customerPhoneQuery.trim() ? (
                        <div className="space-y-2 rounded-none border border-[color-mix(in_srgb,var(--pos-primary)_25%,var(--border))] bg-[color-mix(in_srgb,var(--pos-primary)_6%,transparent)] p-2.5">
                          <p className="text-[11px] font-semibold text-foreground">
                            {captureCustomerSimple
                              ? "Add new customer"
                              : "Register for tab"}
                          </p>
                          {canManageCustomers ? (
                            <>
                              <input
                                className={fieldClass("h-9 w-full text-[13px]")}
                                value={customerRegisterName}
                                onChange={(e) =>
                                  setCustomerRegisterName(e.target.value)
                                }
                                placeholder="Full name"
                                disabled={
                                  !online ||
                                  customerRegisterBusy ||
                                  (registerNeedsOtp && phoneVerificationSent)
                                }
                              />
                              {captureCustomerSimple ||
                              !isValidCustomerPhone(customerPhoneQuery) ? (
                                <input
                                  className={fieldClass("h-9 w-full text-[13px]")}
                                  value={customerRegisterPhone}
                                  onChange={(e) =>
                                    setCustomerRegisterPhone(e.target.value)
                                  }
                                  inputMode="tel"
                                  placeholder={
                                    captureCustomerSimple
                                      ? "Phone (optional)"
                                      : "Phone 07…"
                                  }
                                  disabled={!online || customerRegisterBusy}
                                />
                              ) : null}
                              {customerRegisterPhone.trim().length > 0 &&
                              !isValidCustomerPhone(customerRegisterPhone) ? (
                                <p className="text-[10px] text-destructive">
                                  {customerPhoneValidationMessage(
                                    customerRegisterPhone,
                                  ) ?? "Enter a valid phone number."}
                                </p>
                              ) : null}
                              {registerNeedsOtp && phoneVerificationSent ? (
                                <input
                                  data-keep-text
                                  className={fieldClass(
                                    "h-10 w-full text-center text-lg font-semibold tracking-[0.3em]",
                                  )}
                                  value={phoneVerificationCode}
                                  onChange={(e) =>
                                    setPhoneVerificationCode(
                                      e.target.value.replace(/\D/g, "").slice(0, 4),
                                    )
                                  }
                                  inputMode="numeric"
                                  placeholder="••••"
                                  aria-label="4-digit verification code"
                                  disabled={!online || customerRegisterBusy}
                                />
                              ) : null}
                              <Button
                                type="button"
                                className="h-9 w-full rounded-none text-xs font-semibold"
                                disabled={
                                  !online ||
                                  customerRegisterBusy ||
                                  !customerRegisterName.trim() ||
                                  (registerNeedsOtp &&
                                    !isValidCustomerPhone(
                                      customerRegisterPhone.trim() ||
                                        customerPhoneQuery,
                                    )) ||
                                  (registerNeedsOtp &&
                                    phoneVerificationSent &&
                                    phoneVerificationCode.length !== 4) ||
                                  (registerNeedsOtp &&
                                    !phoneVerificationSent &&
                                    Date.now() <
                                      phoneVerificationCooldownUntil) ||
                                  (customerRegisterPhone.trim().length > 0 &&
                                    !isValidCustomerPhone(customerRegisterPhone))
                                }
                                onClick={
                                  registerNeedsOtp && !phoneVerificationSent
                                    ? onSendPhoneVerification
                                    : onRegisterCustomer
                                }
                              >
                                {customerRegisterBusy
                                  ? "Working…"
                                  : registerNeedsOtp && !phoneVerificationSent
                                    ? "Send code"
                                    : captureCustomerSimple
                                      ? "Add customer"
                                      : "Register"}
                              </Button>
                              {registerNeedsOtp &&
                              !phoneVerificationOverrideError &&
                              canOverridePhoneVerification &&
                              onOverridePhoneVerification ? (
                                <button
                                  type="button"
                                  disabled={
                                    !online ||
                                    customerRegisterBusy ||
                                    !customerRegisterName.trim()
                                  }
                                  onClick={onOverridePhoneVerification}
                                  className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-none bg-sky-500 px-2.5 text-[12px] font-bold text-white transition-colors hover:bg-sky-600 disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  <ShieldCheck className="size-4" aria-hidden />
                                  Manager: register without the code
                                </button>
                              ) : null}
                            </>
                          ) : (
                            <p className="text-[10px] text-muted-foreground">
                              No permission to register customers.
                            </p>
                          )}
                        </div>
                      ) : null}
                      {selectedCustomer ? (
                        <div className="rounded-none bg-muted/40 px-2.5 py-1.5 text-[12px]">
                          <div className="flex items-center justify-between gap-2">
                            <p className="min-w-0 truncate font-semibold">
                              {selectedCustomer.name}
                              {selectedPhone ? (
                                <span className="font-normal text-muted-foreground">
                                  {" "}
                                  · {selectedPhone}
                                </span>
                              ) : null}
                            </p>
                            {captureCustomerSimple ? (
                              <button
                                type="button"
                                onClick={() => setSelectedCustomer(null)}
                                className="shrink-0 text-[10px] font-semibold text-muted-foreground hover:text-foreground"
                              >
                                Clear
                              </button>
                            ) : null}
                          </div>
                          <TillLastBasketHint
                            customerId={selectedCustomer.id}
                            className="mt-0.5 truncate text-[11px] text-muted-foreground"
                          />
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  {!splitPay && payMethod === "cash" ? (
                    <div className="space-y-2 rounded-none border border-border/45 bg-card/80 p-2.5">
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          inputMode="decimal"
                          aria-label={`Amount received in ${currency}`}
                          data-keep-text
                          className={fieldClass(
                            "h-10 min-w-0 flex-1 text-right text-xl font-bold tabular-nums",
                          )}
                          value={cashTenderStr}
                          onChange={(e) => setCashTenderStr(e.target.value)}
                          placeholder="0.00"
                        />
                        <button
                          type="button"
                          className="shrink-0 rounded-none border border-border/50 bg-background px-2.5 py-2 text-[11px] font-semibold text-[var(--pos-primary)] hover:bg-[color-mix(in_srgb,var(--pos-primary)_8%,transparent)]"
                          onClick={() => {
                            const next = payableTotal.toFixed(2);
                            lastAutoTenderRef.current = next;
                            setCashTenderStr(next);
                          }}
                        >
                          Exact
                        </button>
                      </div>
                      <div className="flex gap-1 overflow-x-auto pb-0.5">
                        {CASH_QUICK_AMOUNTS.map((n) => (
                          <button
                            key={n}
                            type="button"
                            onClick={() => setCashFromPicker(n)}
                            className="shrink-0 rounded-none border border-border/50 bg-background px-2 py-1 text-[11px] font-semibold tabular-nums transition hover:border-[var(--pos-primary)] hover:text-[var(--pos-primary)]"
                          >
                            {n}
                          </button>
                        ))}
                      </div>
                      {!cashReady ? (
                        <p className="text-[11px] text-muted-foreground">
                          Enter amount received or tap Exact
                        </p>
                      ) : changeDueAmount > 0 ? (
                        <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                          {creditChangeToWallet
                            ? selectedCustomer &&
                                Number(selectedCustomer.credit?.balanceOwed) > 0
                              ? `Apply ${cashChange} to tab, rest to wallet`
                              : `Park ${cashChange} ${currency} on wallet`
                            : `Give back ${cashChange} ${currency}`}
                        </p>
                      ) : null}
                      {cashReady && changeDueAmount > 0 && canLookupCustomers ? (
                        <label
                          className={cn(
                            "flex cursor-pointer items-center gap-2 rounded-none border px-2.5 py-2 text-[11px]",
                            creditChangeToWallet
                              ? "border-[color-mix(in_srgb,var(--pos-primary)_35%,var(--border))] bg-[color-mix(in_srgb,var(--pos-primary)_7%,transparent)]"
                              : "border-border/50 bg-background",
                            !online && "cursor-not-allowed opacity-50",
                          )}
                        >
                          <input
                            type="checkbox"
                            className="size-3 rounded border-border/60 accent-[var(--pos-primary)]"
                            checked={creditChangeToWallet}
                            disabled={!online}
                            onChange={(e) => {
                              const next = e.target.checked;
                              setCreditChangeToWallet(next);
                              if (next) {
                                setSplitPay(false);
                              }
                            }}
                          />
                          <span className="font-medium">
                            Credit change to wallet
                          </span>
                        </label>
                      ) : null}
                    </div>
                  ) : null}

                  {!splitPay && isStkTender(payMethod) ? (
                    <div className="space-y-2 rounded-none border border-border/45 bg-card/80 p-2.5">
                      {stkPushStatus === "idle" ||
                      stkPushStatus === "failed" ||
                      stkPushStatus === "awaiting_till" ? (
                        <>
                          {stkPushStatus === "awaiting_till" &&
                          payMethod === "mpesa_manual" ? (
                            <p className="rounded-none border border-sky-200 bg-sky-50 px-3 py-2 text-[12px] font-medium text-sky-900 dark:border-sky-900 dark:bg-sky-950/30 dark:text-sky-100">
                              Listening for till payment… Customer can pay Buy
                              Goods now (or send an STK prompt below).
                            </p>
                          ) : null}
                          {payMethod === "kiosk_pay" ? (
                            <p className="text-[11px] text-muted-foreground">
                              {kioskPayHint?.trim()
                                ? kioskPayHint
                                : "Not shop till STK — settles to your Kiosk Pay wallet. Withdraw under Payments → Kiosk Pay."}
                            </p>
                          ) : null}
                          {payMethod === "mpesa_manual" ? (
                            stkRailsError ? (
                              <p className="border border-[#9a2e16]/35 bg-[color-mix(in_srgb,#9a2e16_5%,white)] px-3 py-2 text-[12px] text-[#9a2e16]">
                                {stkRailsError} Check the connection and open
                                checkout again.
                              </p>
                            ) : stkRails.length === 0 ? (
                              <p className="border border-[#9a2e16]/35 bg-[color-mix(in_srgb,#9a2e16_5%,white)] px-3 py-2 text-[12px] text-[#9a2e16]">
                                No M-Pesa lane set up. Add{" "}
                                <span className="font-semibold">
                                  Lipa Na M-Pesa till/paybill
                                </span>{" "}
                                or connect KopoKopo / Daraja under Payments →
                                Settings. You can still type the customer’s
                                M-Pesa code below to complete the sale.
                              </p>
                            ) : setStkConfigId ? (
                              <MpesaRailPicker
                                rails={stkRails}
                                selectedConfigId={stkConfigId}
                                onSelect={setStkConfigId}
                                compact
                              />
                            ) : null
                          ) : null}
                          {stkPushStatus === "failed" ? (
                            <p className="rounded-none border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200">
                              {stkPushError || "STK Push failed"}
                            </p>
                          ) : null}
                          <div className="grid grid-cols-[5rem_minmax(0,1fr)] gap-2">
                            <label className="flex flex-col gap-1 text-[11px] font-medium text-muted-foreground">
                              Code
                              <input
                                type="text"
                                inputMode="tel"
                                className={fieldClass("h-11 w-full tabular-nums")}
                                value={stkAreaCode}
                                onChange={(e) => setStkAreaCode(e.target.value)}
                                placeholder="+254"
                              />
                            </label>
                            <label className="flex flex-col gap-1 text-[11px] font-medium text-muted-foreground">
                              Phone
                              <input
                                type="tel"
                                inputMode="tel"
                                className={fieldClass("h-11 w-full tabular-nums")}
                                value={stkPhone}
                                onChange={(e) => setStkPhone(e.target.value)}
                                placeholder="712 345 678"
                              />
                            </label>
                          </div>
                          {stkPhone.trim() &&
                          !isStkPhoneValid(stkAreaCode, stkPhone) ? (
                            <p className="text-[11px] text-destructive">
                              Enter a valid Kenyan mobile number.
                            </p>
                          ) : null}
                          {(allowMpesaCode ||
                            stkRails.length === 0 ||
                            Boolean(stkRailsError)) &&
                          payMethod === "mpesa_manual" ? (
                            <MpesaTransactionCodeField
                              value={mpesaRef}
                              onChange={setMpesaRef}
                            />
                          ) : null}
                          <Button
                            type="button"
                            className="h-11 w-full rounded-none bg-emerald-600 text-sm font-semibold text-white hover:bg-emerald-700"
                            disabled={
                              !online ||
                              !isStkPhoneValid(stkAreaCode, stkPhone) ||
                              (payMethod === "mpesa_manual" &&
                                (stkRails.length === 0 || Boolean(stkRailsError)))
                            }
                            onClick={() =>
                              onStkPush(
                                buildStkPhoneNumber(stkAreaCode, stkPhone),
                              )
                            }
                          >
                            {stkPushStatus === "failed"
                              ? "Retry M-Pesa prompt"
                              : "Send M-Pesa prompt"}
                          </Button>
                        </>
                      ) : stkPushStatus === "sending" ? (
                        <div className="space-y-2">
                          <p className="rounded-none border border-sky-200 bg-sky-50 px-3 py-3 text-center text-[12px] font-medium text-sky-900 dark:border-sky-900 dark:bg-sky-950/30 dark:text-sky-100">
                            Sending M-Pesa prompt… (may take a few seconds if clearing a previous one)
                          </p>
                          {onCancelInFlightMpesa ? (
                            <Button
                              type="button"
                              variant="ghost"
                              className="h-10 w-full rounded-none text-sm font-semibold text-muted-foreground"
                              onClick={onCancelInFlightMpesa}
                            >
                              Cancel M-Pesa
                            </Button>
                          ) : null}
                        </div>
                      ) : stkPushStatus === "sent" ? (
                        <div className="space-y-2">
                          <p className="rounded-none border border-sky-200 bg-sky-50 px-3 py-3 text-center text-[12px] font-medium text-sky-900 dark:border-sky-900 dark:bg-sky-950/30 dark:text-sky-100">
                            Waiting on{" "}
                            <span className="font-mono font-semibold">
                              {buildStkPhoneNumber(stkAreaCode, stkPhone)}
                            </span>
                          </p>
                          <Button
                            type="button"
                            variant="outline"
                            className="h-10 w-full rounded-none text-sm font-semibold"
                            disabled={
                              !online || !isStkPhoneValid(stkAreaCode, stkPhone)
                            }
                            onClick={() =>
                              onStkPush(
                                buildStkPhoneNumber(stkAreaCode, stkPhone),
                              )
                            }
                          >
                            Send prompt again
                          </Button>
                          {allowMpesaCode && payMethod === "mpesa_manual" ? (
                            <MpesaTransactionCodeField
                              value={mpesaRef}
                              onChange={setMpesaRef}
                            />
                          ) : null}
                          {onCancelInFlightMpesa ? (
                            <Button
                              type="button"
                              variant="ghost"
                              className="h-10 w-full rounded-none text-sm font-semibold text-muted-foreground"
                              onClick={onCancelInFlightMpesa}
                            >
                              Cancel M-Pesa
                            </Button>
                          ) : null}
                        </div>
                      ) : stkPushStatus === "confirmed" ? (
                        <div
                          className="space-y-2"
                          role="status"
                          aria-live="polite"
                        >
                          <div className="flex gap-2 rounded-none border border-emerald-300 bg-emerald-50 px-3 py-2.5 dark:border-emerald-800 dark:bg-emerald-950/50">
                            <Check
                              className="mt-0.5 size-4 shrink-0 text-emerald-600"
                              strokeWidth={3}
                              aria-hidden
                            />
                            <div className="min-w-0 text-[12px] text-emerald-950 dark:text-emerald-50">
                              <p className="font-semibold">M-Pesa confirmed</p>
                              <p className="opacity-90">
                                {currency}{" "}
                                {(stkLockedAmount != null && stkLockedAmount > 0
                                  ? stkLockedAmount
                                  : grandTotal
                                ).toFixed(2)}{" "}
                                — completing sale…
                              </p>
                            </div>
                          </div>
                          {mpesaRef.trim() ? (
                            <p className="text-center text-[11px] text-muted-foreground">
                              Ref{" "}
                              <span className="font-mono font-semibold text-foreground">
                                {mpesaRef.trim()}
                              </span>
                            </p>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  {splitPay ? (
                    <div className="space-y-2 rounded-none border border-border/45 bg-card/80 p-2.5">
                      {canLookupCustomers ? (
                        <div className="space-y-1.5">
                          {!selectedCustomer ? (
                            <p className="text-[11px] text-muted-foreground">
                              Find the customer below to apply wallet credit.
                            </p>
                          ) : walletAvail <= 0 ? (
                            <p className="rounded-none bg-muted/50 px-2.5 py-1.5 text-[11px] text-muted-foreground">
                              No wallet balance — collect cash, M-Pesa, or put the rest on tab.
                            </p>
                          ) : (
                            <label className="space-y-1">
                              <span className="flex items-center justify-between gap-2 text-[11px] font-medium text-muted-foreground">
                                <span>Wallet ({currency})</span>
                                <span className="tabular-nums">
                                  avail {walletAvail.toFixed(2)}
                                </span>
                              </span>
                              <input
                                type="text"
                                inputMode="decimal"
                                className={fieldClass(
                                  "h-11 w-full text-right font-semibold tabular-nums",
                                )}
                                value={walletSplitStr}
                                disabled={!online}
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  if (raw.trim() === "" || raw.trim() === ".") {
                                    setWalletSplitStr(raw);
                                    return;
                                  }
                                  const w = Number(raw.trim());
                                  if (!Number.isFinite(w) || w < 0) {
                                    setWalletSplitStr(raw);
                                    return;
                                  }
                                  const capped = Math.min(
                                    w,
                                    walletAvail,
                                    grandTotal,
                                  );
                                  setWalletSplitStr(
                                    capped < w ? capped.toFixed(2) : raw,
                                  );
                                  const rem =
                                    Math.round(
                                      (grandTotal - capped - tabSplitApplied) *
                                        100,
                                    ) / 100;
                                  const m = Number(mpesaSplitStr.trim());
                                  if (!Number.isFinite(m) || m <= 0) {
                                    setCashSplitStr(
                                      rem > 0 ? rem.toFixed(2) : "0",
                                    );
                                  }
                                }}
                                onBlur={() => {
                                  const w = Number(walletSplitStr.trim());
                                  if (!Number.isFinite(w) || w <= 0) {
                                    setWalletSplitStr("");
                                    return;
                                  }
                                  const capped = Math.min(
                                    w,
                                    walletAvail,
                                    grandTotal,
                                  );
                                  setWalletSplitStr(
                                    capped > 0 ? capped.toFixed(2) : "",
                                  );
                                }}
                                placeholder="0.00"
                              />
                            </label>
                          )}
                        </div>
                      ) : null}
                      <div className="grid grid-cols-2 gap-2">
                        <label className="space-y-1">
                          <span className="text-[11px] font-medium text-muted-foreground">
                            Cash received ({currency})
                          </span>
                          <input
                            type="text"
                            inputMode="decimal"
                            aria-label={`Cash received in ${currency}`}
                            className={fieldClass(
                              "h-11 w-full text-right font-semibold tabular-nums",
                            )}
                            value={cashSplitStr}
                            onChange={(e) => setCashSplitStr(e.target.value)}
                          />
                        </label>
                        <label className="space-y-1">
                          <span className="text-[11px] font-medium text-muted-foreground">
                            M-Pesa ({currency})
                          </span>
                          <input
                            type="text"
                            inputMode="decimal"
                            className={fieldClass(
                              "h-11 w-full text-right font-semibold tabular-nums",
                            )}
                            value={mpesaSplitStr}
                            onChange={(e) => setMpesaSplitStr(e.target.value)}
                          />
                        </label>
                      </div>
                      {canLookupCustomers ? (
                        <label className="space-y-1">
                          <span className="text-[11px] font-medium text-muted-foreground">
                            Tab ({currency})
                          </span>
                          <input
                            type="text"
                            inputMode="decimal"
                            aria-label={`Tab amount in ${currency}`}
                            className={fieldClass(
                              "h-11 w-full text-right font-semibold tabular-nums",
                            )}
                            value={tabSplitStr}
                            disabled={Boolean(
                              selectedCustomer?.credit.creditSuspended,
                            )}
                            onChange={(e) => setTabSplitStr(e.target.value)}
                            placeholder="0.00"
                          />
                        </label>
                      ) : null}
                      <div className="flex gap-1 overflow-x-auto pb-0.5">
                        {CASH_QUICK_AMOUNTS.map((n) => (
                          <button
                            key={n}
                            type="button"
                            onClick={() => setCashSplitStr(n.toFixed(2))}
                            className="shrink-0 rounded-none border border-border/50 bg-background px-2 py-1 text-[11px] font-semibold tabular-nums transition hover:border-[var(--pos-primary)] hover:text-[var(--pos-primary)]"
                          >
                            {n}
                          </button>
                        ))}
                      </div>
                      {allowMpesaCode ? (
                        <MpesaTransactionCodeField
                          value={splitMpesaRef}
                          onChange={setSplitMpesaRef}
                        />
                      ) : null}
                      {walletOverAvail ? (
                        <p className="text-[12px] font-medium text-destructive">
                          {!selectedCustomer
                            ? "Find a customer before applying wallet"
                            : `Wallet only has ${walletAvail.toFixed(2)} ${currency}`}
                        </p>
                      ) : (
                        <SplitCheckoutStatus
                          settled={splitSettlement}
                          customerName={selectedCustomer?.name ?? null}
                          currency={currency}
                        />
                      )}
                    </div>
                  ) : null}
                </section>

                {lines.length === 0 ? (
                  <div className="flex flex-col items-center gap-2 py-10 text-center">
                    <p
                      className="text-[1.8rem] font-normal leading-[1.05] tracking-[-0.02em] text-[var(--op-ink)]"
                      style={{
                        fontFamily:
                          'var(--font-cormorant), Georgia, "Times New Roman", serif',
                      }}
                    >
                      {pharmacy ? "No medicine or front-shop item yet." : "Nothing in this sale."}
                    </p>
                    <p className="max-w-[18rem] text-[12px] leading-[1.7] text-[var(--op-muted)]">
                      {pharmacy
                        ? "Search a medicine, a generic name, or scan a pack to build the cart."
                        : "Tap a product or scan a barcode to build the cart."}
                    </p>
                  </div>
                ) : null}

                {outboxCount > 0 ? (
                  <p className="rounded-none border border-amber-200/60 bg-amber-50/80 px-3 py-2 text-[12px] text-amber-950 dark:border-amber-900/40 dark:bg-amber-950/25 dark:text-amber-100">
                    {outboxCount} sale(s) waiting to sync.{" "}
                    <button
                      type="button"
                      className="font-semibold underline-offset-2 hover:underline disabled:opacity-50"
                      disabled={outboxBusy || !online}
                      onClick={onRetryOutbox}
                    >
                      {outboxBusy ? "Syncing…" : "Retry"}
                    </button>
                  </p>
                ) : null}
                {notice ? (
                  <DashboardFeedback kind="success" text={notice} />
                ) : null}
                {stockOverrideError && onOverrideStock ? (
                  <CashierStockOverrideAction
                    message={stockOverrideError}
                    disabled={loading}
                    onSellThisSale={onOverrideStock}
                    onAllowForEverySale={onEnableOutOfStockSales}
                  />
                ) : phoneVerificationOverrideError &&
                  onOverridePhoneVerification &&
                  registerNeedsOtp ? (
                  <div className="rounded-none border border-sky-300/70 bg-gradient-to-br from-sky-50 to-sky-100/50 px-3 py-2.5 text-[11px] text-sky-950 dark:border-sky-900/50 dark:from-sky-950/40 dark:to-sky-900/20 dark:text-sky-100">
                    <div className="flex items-start gap-2">
                      <ShieldCheck
                        className="mt-0.5 size-4 shrink-0 text-sky-600 dark:text-sky-400"
                        aria-hidden
                      />
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold leading-snug">
                          Phone verification blocked — admin override
                        </p>
                        <p className="mt-0.5 leading-snug text-sky-900/85 dark:text-sky-100/80">
                          {phoneVerificationOverrideError}
                        </p>
                        <button
                          type="button"
                          onClick={onOverridePhoneVerification}
                          disabled={loading || customerRegisterBusy}
                          className="mt-2 inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-none bg-sky-500 px-2.5 text-[12px] font-bold text-white transition-colors hover:bg-sky-600 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <ShieldCheck className="size-4" aria-hidden />
                          Register on tab without the code
                        </button>
                        <p className="mt-1.5 text-[10px] leading-snug text-sky-900/70 dark:text-sky-100/60">
                          Registers this customer unverified and puts the sale on
                          their tab. The number stays flagged for follow-up.
                        </p>
                      </div>
                    </div>
                  </div>
                ) : error ? (
                  /open a shift/i.test(error) && onOpenShift ? (
                    <div className="flex items-center justify-between gap-2 rounded-none border border-destructive/35 bg-destructive/5 px-2.5 py-1.5 text-[11px] text-destructive">
                      <span className="min-w-0 flex-1 leading-snug">{error}</span>
                      <button
                        type="button"
                        onClick={onOpenShift}
                        className="shrink-0 font-semibold underline underline-offset-2"
                      >
                        Open shift →
                      </button>
                    </div>
                  ) : (
                    <DashboardFeedback kind="error" text={error} />
                  )
                ) : null}
              </div>
            </div>

            <div className="shrink-0 border-t border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_10%,transparent)] bg-background/95 px-3.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 backdrop-blur-md dark:border-border/40">
              {!branchSelected ? (
                <p className="mb-1.5 rounded-none border border-amber-200/50 bg-amber-50/90 px-2.5 py-1.5 text-[11px] text-amber-950 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-100">
                  Pick a branch in the top nav to check out.
                </p>
              ) : null}
              {completeBlockedHint ? (
                <p className="mb-1.5 rounded-none bg-muted/40 px-2.5 py-1.5 text-[11px] text-muted-foreground">
                  {completeBlockedHint}
                </p>
              ) : null}
              <div className="flex items-stretch gap-1.5">
                {allowClearSale &&
                onClearSale &&
                (lines.length > 0 ||
                  (allowClearAllSales && clearableSaleCount > 0)) ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="h-12 w-12 shrink-0 rounded-none border-destructive/35 p-0 text-destructive hover:bg-destructive/5 hover:text-destructive"
                    disabled={loading}
                    onClick={onClearSale}
                    aria-label={
                      allowClearAllSales && clearableSaleCount > 1
                        ? `Clear all ${clearableSaleCount} sales`
                        : "Clear sale"
                    }
                    title={
                      allowClearAllSales && clearableSaleCount > 1
                        ? `Clear all ${clearableSaleCount} sales`
                        : "Clear sale"
                    }
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </Button>
                ) : null}
                <Button
                  type="button"
                  className={cn(
                    "h-12 min-w-0 flex-1 rounded-none text-sm font-bold tracking-tight shadow-md transition-all duration-200 sm:rounded-none",
                    "disabled:opacity-35 disabled:shadow-none",
                    canCompleteSale && "hover:scale-[1.01] active:scale-[0.99]",
                  )}
                style={{
                  backgroundColor: "var(--pos-primary)",
                  color: "var(--pos-primary-ink)",
                  boxShadow: canCompleteSale
                    ? "0 14px 36px -14px color-mix(in srgb, var(--pos-primary) 65%, transparent)"
                    : undefined,
                }}
                disabled={
                  loading ||
                  lines.length === 0 ||
                  !branchSelected ||
                  !canCompleteSale
                }
                onClick={onComplete}
              >
                {loading
                  ? payMethod === "remote_bill"
                    ? "Sending…"
                    : "Recording…"
                  : payMethod === "remote_bill"
                    ? billPhone.trim() && isValidCustomerPhone(billPhone)
                      ? `Send bill · ${formatMoneyAmount(grandTotal)} ${currency.trim()} · prompt`
                      : `Send bill · ${formatMoneyAmount(grandTotal)} ${currency.trim()} unpaid`
                    : pharmacy && pharmacySummary.rx > 0
                      ? `Dispense · ${formatMoneyAmount(grandTotal)} ${currency.trim()}`
                      : `Complete · ${formatMoneyAmount(grandTotal)} ${currency.trim()}`}
              </Button>
              </div>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
