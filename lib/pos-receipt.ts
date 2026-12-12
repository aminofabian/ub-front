import type { SalePaymentResponseRecord, SaleRecord } from "@/lib/api";
import type { ReceiptPaybill, ReceiptTemplateId } from "@/lib/branch-receipt";
import type { CartSessionLine } from "@/lib/cart-session";

export type PosReceiptLine = {
  description: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
};

export type PosReceiptPayment = {
  method: string;
  label: string;
  amount: number;
  reference?: string | null;
};

export type PosReceiptSnapshot = {
  businessName: string;
  /** Tenant branding logo (Cloudinary URL). */
  logoUrl?: string | null;
  branchName: string;
  branchAddress?: string | null;
  branchPhone?: string | null;
  branchEmail?: string | null;
  branchWebsite?: string | null;
  /** M-Pesa till (Buy Goods) shown on the receipt. */
  tillNumber?: string | null;
  branchReceiptMessage?: string | null;
  servedByName?: string | null;
  saleId: string;
  /** Short sequential receipt number (1, 2, 3, ...); null for older sales. */
  receiptNo?: number | null;
  soldAt: string;
  currency: string;
  status: string;
  lines: PosReceiptLine[];
  payments: PosReceiptPayment[];
  grandTotal: number;
  /** Set when the sale included a cash tender (full cash or split). */
  cashReceived?: number | null;
  changeGiven?: number | null;
  /** Cash overpay parked on the customer wallet (instead of physical change). */
  walletCredited?: number | null;
  customerName?: string | null;
  /** Customer phone when known (for WhatsApp share). */
  customerPhone?: string | null;
  voided: boolean;
  template?: ReceiptTemplateId;
  tagline?: string | null;
  returnsNote?: string | null;
  receiptPrefix?: string | null;
  headerQr?: string | null;
  paybills?: ReceiptPaybill[];
  /** Tax contained in the total. Null when the sale had none. */
  taxTotal?: number | null;
  /** Single rate shared by the taxed lines, e.g. "16". */
  taxRateLabel?: string | null;
  orderNumber?: number | null;
  /** Set for a delivery bill that has not been paid. Print reprints this slip, not a sale. */
  unpaidBillBarcode?: string | null;
};

const PAYMENT_LABELS: Record<string, string> = {
  cash: "Cash",
  mpesa_manual: "M-Pesa",
  mpesa_stk: "M-Pesa",
  card: "Card",
  customer_credit: "Customer tab",
  customer_wallet: "Wallet",
  loyalty_redeem: "Loyalty",
  unpaid: "Unpaid",
};

export function paymentMethodLabel(method: string): string {
  const key = method.trim().toLowerCase();
  return PAYMENT_LABELS[key] ?? method.replace(/_/g, " ");
}

function roundMoney2(n: number): number {
  return Math.round(n * 100) / 100;
}

function toNumber(v: number | string): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

export function formatReceiptMoney(amount: number, currency: string): string {
  return `${amount.toFixed(2)} ${currency.trim() || ""}`.trim();
}

export function formatReceiptDate(isoOrDisplay: string): string {
  const d = new Date(isoOrDisplay);
  if (!Number.isNaN(d.getTime())) {
    return d.toLocaleString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  }
  return isoOrDisplay;
}

export type BuildPosReceiptInput = {
  businessName: string;
  logoUrl?: string | null;
  branchName: string;
  branchAddress?: string | null;
  branchPhone?: string | null;
  branchEmail?: string | null;
  branchWebsite?: string | null;
  /** M-Pesa till (Buy Goods) shown on the receipt. */
  tillNumber?: string | null;
  branchReceiptMessage?: string | null;
  servedByName?: string | null;
  currency: string;
  cartLines: CartSessionLine[];
  sale: SaleRecord;
  customerName?: string | null;
  customerPhone?: string | null;
  /** Notes the customer handed over (full cash, or the cash share of a split). */
  cashTendered?: number | null;
  clientSoldAt?: string;
  template?: ReceiptTemplateId;
  tagline?: string | null;
  returnsNote?: string | null;
  receiptPrefix?: string | null;
  headerQr?: string | null;
  paybills?: ReceiptPaybill[];
  orderNumber?: number | null;
  /** Delivery bill barcode (GI-*). The slip is unpaid until the bill is settled. */
  unpaidBillBarcode?: string | null;
};

export function buildPosReceiptSnapshot(input: BuildPosReceiptInput): PosReceiptSnapshot {
  const { sale, cartLines, cashTendered } = input;
  const grandTotal = roundMoney2(toNumber(sale.grandTotal));
  const voided =
    sale.voidedAt != null && String(sale.voidedAt).length > 0;

  const lines: PosReceiptLine[] = cartLines.map((line) => {
    const q = toNumber(line.quantity);
    const p = toNumber(line.unitPrice);
    const qty = q > 0 ? q : 1;
    const unit = p >= 0 ? p : 0;
    return {
      description: line.label.trim() || "Item",
      quantity: qty,
      unitPrice: unit,
      lineTotal: roundMoney2(qty * unit),
    };
  });

  if (lines.length === 0 && sale.items?.length) {
    const byLineIndex = new Map<
      number,
      { description: string; quantity: number; unitPrice: number; lineTotal: number }
    >();
    for (const item of sale.items) {
      const qty = toNumber(item.quantity);
      const unit = toNumber(item.unitPrice);
      const lineTotal = roundMoney2(toNumber(item.lineTotal));
      const idx = Number.isFinite(item.lineIndex) ? item.lineIndex : byLineIndex.size;
      const existing = byLineIndex.get(idx);
      if (existing) {
        existing.quantity = roundMoney2(existing.quantity + (qty > 0 ? qty : 0));
        existing.lineTotal = roundMoney2(existing.lineTotal + lineTotal);
        continue;
      }
      byLineIndex.set(idx, {
        description:
          item.displayName?.trim() || item.lineLabel?.trim() || "Item",
        quantity: qty > 0 ? qty : 1,
        unitPrice: unit,
        lineTotal: lineTotal > 0 ? lineTotal : roundMoney2((qty > 0 ? qty : 1) * unit),
      });
    }
    for (const row of byLineIndex.values()) {
      lines.push(row);
    }
  }

  const payments: PosReceiptPayment[] = (sale.payments ?? []).map(
    (p: SalePaymentResponseRecord) => ({
      method: p.method,
      label: paymentMethodLabel(p.method),
      amount: roundMoney2(toNumber(p.amount)),
      reference: p.reference,
    }),
  );

  const cashPaid = roundMoney2(
    payments
      .filter((p) => p.method.trim().toLowerCase() === "cash")
      .reduce((acc, p) => acc + p.amount, 0),
  );
  const isFullCash =
    payments.length === 1 && payments[0]?.method.trim().toLowerCase() === "cash";

  let cashReceived: number | null = null;
  let changeGiven: number | null = null;
  let walletCredited: number | null = null;
  const persistedCash = sale.cashReceived != null ? toNumber(sale.cashReceived) : null;
  const paymentSum = roundMoney2(
    payments.reduce((acc, p) => acc + p.amount, 0),
  );
  const overpay = roundMoney2(paymentSum - grandTotal);
  if (overpay > 0.001 && sale.customerId) {
    walletCredited = overpay;
  }
  if (isFullCash && walletCredited != null) {
    cashReceived = roundMoney2(payments[0]?.amount ?? 0);
  } else if (walletCredited == null && cashPaid > 0.001) {
    const tender =
      persistedCash != null && persistedCash + 0.001 >= cashPaid
        ? persistedCash
        : cashTendered != null && cashTendered + 0.001 >= cashPaid
          ? cashTendered
          : null;
    if (tender != null) {
      cashReceived = roundMoney2(tender);
      changeGiven = roundMoney2(tender - cashPaid);
    }
  }

  const servedBy =
    input.servedByName?.trim() ||
    sale.soldByName?.trim() ||
    null;

  return {
    businessName: input.businessName.trim() || "Store",
    logoUrl: input.logoUrl?.trim() || null,
    branchName: input.branchName.trim(),
    branchAddress: input.branchAddress?.trim() || null,
    branchPhone: input.branchPhone?.trim() || null,
    branchEmail: input.branchEmail?.trim() || null,
    branchWebsite: input.branchWebsite?.trim() || null,
    tillNumber: input.tillNumber?.trim() || null,
    branchReceiptMessage: input.branchReceiptMessage?.trim() || null,
    servedByName: servedBy,
    saleId: sale.id,
    receiptNo: sale.receiptNo ?? null,
    soldAt: input.clientSoldAt ?? new Date().toISOString(),
    currency: input.currency.trim().toUpperCase() || "KES",
    status: sale.status,
    lines,
    payments,
    grandTotal,
    cashReceived,
    changeGiven,
    walletCredited,
    customerName: input.customerName ?? null,
    customerPhone: input.customerPhone?.trim() || null,
    voided,
    template: input.template === "slip" ? "slip" : "standard",
    tagline: input.tagline?.trim() || null,
    returnsNote: input.returnsNote?.trim() || null,
    receiptPrefix: input.receiptPrefix?.trim() || null,
    headerQr: input.headerQr?.trim() || null,
    paybills: input.paybills ?? [],
    taxTotal: taxTotalOf(sale),
    taxRateLabel: taxRateLabelOf(sale),
    orderNumber:
      input.orderNumber != null && Number.isFinite(input.orderNumber)
        ? Math.trunc(input.orderNumber)
        : null,
    unpaidBillBarcode: input.unpaidBillBarcode?.trim() || null,
  };
}

function taxTotalOf(sale: SaleRecord): number | null {
  if (sale.taxTotal == null) return null;
  const n = roundMoney2(toNumber(sale.taxTotal));
  return n > 0 ? n : null;
}

function taxRateLabelOf(sale: SaleRecord): string | null {
  const rates = new Set<string>();
  for (const item of sale.items ?? []) {
    const n = Number(item.taxRatePercent);
    if (!Number.isFinite(n) || n <= 0) continue;
    rates.add(String(n));
  }
  if (rates.size !== 1) return null;
  const n = Number([...rates][0]);
  if (!Number.isFinite(n)) return null;
  return Number.isInteger(n) ? String(n) : String(n);
}

/** Grouped amount for the slip, e.g. 1,548.00. No currency code. */
export function formatSlipAmount(amount: number): string {
  return amount.toLocaleString("en-KE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatSlipReceiptNo(
  receiptNo: number | null | undefined,
  prefix: string | null | undefined,
  saleId: string,
): string {
  const lead = prefix?.trim() ?? "";
  if (receiptNo == null || !Number.isFinite(receiptNo)) {
    return `${lead}${saleId.slice(0, 8).toUpperCase()}`;
  }
  const n = Math.trunc(receiptNo);
  const body = lead ? String(n).padStart(6, "0") : String(n);
  return `${lead}${body}`;
}

/**
 * `8 Dec 2026, 8:26 AM` in Nairobi. Day first, no seconds — `12/8/2026` reads
 * as either 12 August or 8 December. Text that is not a date is returned as given.
 */
export function formatSlipWhen(isoOrDisplay: string): string {
  const d = new Date(isoOrDisplay);
  if (Number.isNaN(d.getTime())) return isoOrDisplay;
  const formatted = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Nairobi",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(d);
  return formatted.replace(/\s*(am|pm)\s*$/i, (mark) =>
    /pm/i.test(mark) ? " PM" : " AM",
  );
}

/** A matching subtotal only repeats the total. */
export function slipShowsSubtotal(subtotal: number, grandTotal: number): boolean {
  return Math.round(subtotal * 100) !== Math.round(grandTotal * 100);
}

/** Cash came back as change, or the extra was kept on the customer's wallet. */
export function slipShowsTender(receipt: {
  cashReceived?: number | null;
  changeGiven?: number | null;
  walletCredited?: number | null;
}): boolean {
  if (receipt.cashReceived == null || !Number.isFinite(receipt.cashReceived)) {
    return false;
  }
  if (receipt.walletCredited != null && receipt.walletCredited > 0.001) {
    return true;
  }
  return receipt.changeGiven != null && Math.abs(receipt.changeGiven) > 0.001;
}

/** The slip's mark: an explicit QR code wins; otherwise a storefront logo
 * replaces the receipt-number QR. */
export function slipShowsLogo(receipt: PosReceiptSnapshot): boolean {
  if (receipt.template !== "slip") return false;
  if (receipt.headerQr?.trim()) return false;
  return Boolean(receipt.logoUrl?.trim());
}

export function slipQrText(receipt: PosReceiptSnapshot): string | null {
  if (receipt.template !== "slip") return null;
  const custom = receipt.headerQr?.trim();
  if (custom) return custom;
  if (slipShowsLogo(receipt)) return null;
  return `Receipt ${formatSlipReceiptNo(receipt.receiptNo, receipt.receiptPrefix, receipt.saleId)}`;
}
