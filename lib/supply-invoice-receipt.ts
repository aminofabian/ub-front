/**
 * Supply-invoice receipt snapshot + client-side ESC/POS (cashier-matched layout).
 * Thermal bytes are built here because Path B sessions have no sale receipt API yet.
 */

export type SupplyInvoiceReceiptLine = {
  description: string;
  quantity: number;
  unitCost: number;
  lineTotal: number;
  sku?: string | null;
};

export type SupplyInvoiceReceiptExtra = {
  category: string;
  amount: number;
  description?: string | null;
};

export type SupplyPayMethod = {
  label: string;
  value: string;
};

export type SupplyInvoiceReceiptSnapshot = {
  businessName: string;
  logoUrl?: string | null;
  branchName: string;
  branchAddress?: string | null;
  branchPhone?: string | null;
  branchEmail?: string | null;
  branchWebsite?: string | null;
  tillNumber?: string | null;
  receivedByName?: string | null;
  sessionId: string;
  supplierName: string;
  supplierCode?: string | null;
  receivedAt: string;
  currency: string;
  lines: SupplyInvoiceReceiptLine[];
  extras: SupplyInvoiceReceiptExtra[];
  grandTotal: number;
  /** Settlement promise shown on the slip. */
  paymentTerms: string;
  /** How Palmart pays this supplier. Our own till is never printed. */
  payMethods: SupplyPayMethod[];
  /** Delay / disputes contact line. */
  contactNote: string;
  /** Public supplier portal URL (SMS + slip). */
  portalUrl?: string | null;
};

export type BuildSupplyInvoiceReceiptInput = {
  businessName: string;
  logoUrl?: string | null;
  branchName: string;
  branchAddress?: string | null;
  branchPhone?: string | null;
  branchEmail?: string | null;
  branchWebsite?: string | null;
  tillNumber?: string | null;
  receivedByName?: string | null;
  sessionId: string;
  supplierName: string;
  supplierCode?: string | null;
  currency: string;
  receivedAt?: string;
  lines: SupplyInvoiceReceiptLine[];
  extras?: SupplyInvoiceReceiptExtra[];
  portalUrl?: string | null;
  payoutPhone?: string | null;
  payoutTillNumber?: string | null;
  payoutPaybillNumber?: string | null;
  payoutPaybillAccount?: string | null;
  paymentMethodPreferred?: string | null;
  paymentDetails?: string | null;
};

const CUT_TAIL = new Uint8Array([0x1b, 0x64, 0x08, 0x1d, 0x56, 0x01]);
const INIT = new Uint8Array([0x1b, 0x40]);

function roundMoney2(n: number): number {
  return Math.round(n * 100) / 100;
}

function escPosCharWidth(widthMm: number): number {
  if (widthMm <= 50) return 28;
  if (widthMm <= 58) return 32;
  return 48;
}

function strip(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[^\x20-\x7E]/g, "")
    .trim();
}

function repeat(ch: string, n: number): string {
  return ch.repeat(Math.max(0, n));
}

function padLeft(text: string, width: number): string {
  if (text.length >= width) return text.slice(-width);
  return " ".repeat(width - text.length) + text;
}

function center(text: string, width: number): string {
  if (text.length >= width) return text.slice(0, width);
  const pad = width - text.length;
  const left = Math.floor(pad / 2);
  return " ".repeat(left) + text + " ".repeat(pad - left);
}

function wrap(text: string, width: number): string[] {
  const t = text.trim();
  if (!t) return [];
  if (t.length <= width) return [t];
  const out: string[] = [];
  let rest = t;
  while (rest.length > width) {
    let cut = rest.lastIndexOf(" ", width);
    if (cut <= 0) {
      const slash = rest.lastIndexOf("/", width);
      const hyphen = rest.lastIndexOf("-", width);
      cut = Math.max(slash, hyphen);
      if (cut > 0) cut += 1;
    }
    if (cut <= 0) cut = width;
    out.push(rest.slice(0, cut).trimEnd());
    rest = rest.slice(cut).trimStart();
  }
  if (rest) out.push(rest);
  return out;
}

function formatAmount(amount: number): string {
  return amount.toFixed(2);
}

function formatMoney(amount: number, currency: string): string {
  return `${currency} ${formatAmount(amount)}`.trim();
}

function formatQty(quantity: number): string {
  if (!Number.isFinite(quantity)) return "0";
  const rounded = Math.round(quantity * 1000) / 1000;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

function formatDisplayDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-KE");
}

/** Short settlement lines. The phone is printed once, with the pay details. */
export function buildSupplyPaymentTerms(phone: string | null | undefined): {
  paymentTerms: string;
  contactNote: string;
} {
  const tel = phone?.trim() || null;
  return {
    paymentTerms: "Usually paid within 48 hours",
    contactNote: tel ? "" : "Contact the branch.",
  };
}

/** Portal link as printed: no scheme, no trailing slash. */
export function formatSupplyPortalLabel(url: string): string {
  return url.trim().replace(/^https?:\/\//i, "").replace(/\/$/, "");
}

export function buildSupplyInvoiceReceiptSnapshot(
  input: BuildSupplyInvoiceReceiptInput,
): SupplyInvoiceReceiptSnapshot {
  const lines = input.lines.map((line) => {
    const qty = line.quantity > 0 ? line.quantity : 1;
    const unit = line.unitCost >= 0 ? line.unitCost : 0;
    return {
      description: line.description.trim() || "Item",
      quantity: qty,
      unitCost: unit,
      lineTotal: roundMoney2(line.lineTotal >= 0 ? line.lineTotal : qty * unit),
      sku: line.sku?.trim() || null,
    };
  });
  const extras = (input.extras ?? [])
    .map((e) => ({
      category: e.category.trim().toLowerCase() || "other",
      amount: roundMoney2(e.amount >= 0 ? e.amount : 0),
      description: e.description?.trim() || null,
    }))
    .filter((e) => e.amount > 0);
  const linesTotal = roundMoney2(
    lines.reduce((sum, l) => sum + l.lineTotal, 0),
  );
  const extrasTotal = roundMoney2(
    extras.reduce((sum, e) => sum + e.amount, 0),
  );
  const grandTotal = roundMoney2(linesTotal + extrasTotal);
  const phone = input.branchPhone?.trim() || null;
  const terms = buildSupplyPaymentTerms(phone);
  const receivedAt = input.receivedAt?.trim() || new Date().toISOString();

  return {
    businessName: input.businessName.trim() || "Store",
    logoUrl: input.logoUrl?.trim() || null,
    branchName: input.branchName.trim(),
    branchAddress: input.branchAddress?.trim() || null,
    branchPhone: phone,
    branchEmail: input.branchEmail?.trim() || null,
    branchWebsite: input.branchWebsite?.trim() || null,
    tillNumber: input.tillNumber?.trim() || null,
    receivedByName: input.receivedByName?.trim() || null,
    sessionId: input.sessionId.trim(),
    supplierName: input.supplierName.trim() || "Supplier",
    supplierCode: input.supplierCode?.trim() || null,
    receivedAt,
    currency: input.currency.trim().toUpperCase() || "KES",
    lines,
    extras,
    grandTotal,
    paymentTerms: terms.paymentTerms,
    contactNote: terms.contactNote,
    portalUrl: input.portalUrl?.trim() || null,
    payMethods: buildSupplierPayMethods(input),
  };
}

/**
 * Build ESC/POS bytes for the till print bridge (same INIT / feed / cut as sale receipts).
 */
export function buildSupplyInvoiceEscPos(
  snapshot: SupplyInvoiceReceiptSnapshot,
  widthMm = 80,
): Uint8Array {
  const w = escPosCharWidth(widthMm);
  const out: string[] = [];
  const currency = strip(snapshot.currency);
  const invoiceRef = strip(snapshot.sessionId).slice(0, 8).toUpperCase();

  const rule = (ch = "-") => out.push(repeat(ch, w));
  const centred = (text: string) => {
    const t = strip(text);
    if (!t) return;
    for (const row of wrap(t, w)) out.push(center(row, w));
  };
  const row = (left: string, right: string) => {
    const l = strip(left);
    const r = strip(right);
    if (l.length + r.length + 1 > w) {
      for (const part of wrap(l, w)) out.push(part);
      out.push(padLeft(r, w));
      return;
    }
    out.push(l + " ".repeat(w - l.length - r.length) + r);
  };

  centred(snapshot.businessName);
  if (snapshot.branchName.trim()) centred(snapshot.branchName);
  rule("=");
  centred("SUPPLY INVOICE");
  centred(`#${invoiceRef}`);
  centred(formatDisplayDate(snapshot.receivedAt));
  if (snapshot.receivedByName) centred(`Received by ${snapshot.receivedByName}`);

  rule("-");
  centred("SUPPLIER");
  centred(snapshot.supplierName);
  if (snapshot.supplierCode) centred(snapshot.supplierCode);

  rule("-");
  row("ITEM / QTY x PRICE", "AMOUNT");

  let units = 0;
  for (const line of snapshot.lines) {
    for (const nameRow of wrap(strip(line.description), w)) out.push(nameRow);
    if (line.sku) {
      for (const skuRow of wrap(strip(line.sku), Math.max(1, w - 2))) {
        out.push(`  ${skuRow}`);
      }
    }
    units += line.quantity;
    row(
      `  ${formatQty(line.quantity)} x ${formatAmount(line.unitCost)}`,
      formatAmount(line.lineTotal),
    );
  }

  for (const extra of snapshot.extras) {
    const category =
      extra.category.charAt(0).toUpperCase() + extra.category.slice(1);
    const label = extra.description ? `${category}: ${extra.description}` : category;
    row(label, formatAmount(extra.amount));
  }

  rule("-");
  const itemCount = snapshot.lines.length;
  row(
    "ITEMS",
    `${itemCount} item${itemCount === 1 ? "" : "s"}, ${formatQty(units)} units`,
  );
  row("TOTAL", `${currency} ${formatAmount(snapshot.grandTotal)}`);
  rule("=");
  centred(snapshot.paymentTerms);
  centred("Received in good order.");

  const portal = snapshot.portalUrl?.trim()
    ? formatSupplyPortalLabel(snapshot.portalUrl)
    : "";
  const payLines = [
    ...snapshot.payMethods.map((method) => `${method.label} ${method.value}`),
    snapshot.payMethods.length === 0 ? "Payment details not on file" : "",
    portal,
    !portal && snapshot.branchWebsite?.trim()
      ? formatSupplyPortalLabel(snapshot.branchWebsite)
      : "",
  ].filter(Boolean);
  if (payLines.length > 0) {
    rule("-");
    for (const line of payLines) centred(line);
  }

  const encoder = new TextEncoder();
  const bodyParts = out.map((line) => encoder.encode(`${line}\n`));
  let bodyLen = 0;
  for (const p of bodyParts) bodyLen += p.length;

  const bytes = new Uint8Array(INIT.length + bodyLen + CUT_TAIL.length);
  let offset = 0;
  bytes.set(INIT, offset);
  offset += INIT.length;
  for (const p of bodyParts) {
    bytes.set(p, offset);
    offset += p.length;
  }
  bytes.set(CUT_TAIL, offset);
  return bytes;
}

export function formatSupplyInvoiceDate(iso: string): string {
  return formatDisplayDate(iso);
}

/** "18 Dec 2026 · 11:07 AM", Nairobi time. */
export function formatSupplyInvoiceStamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Nairobi",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).formatToParts(d);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";
  const hour = part("hour") === "0" || part("hour") === "00" ? "12" : part("hour");
  const period = part("dayPeriod").toUpperCase();
  return `${part("day")} ${part("month")} ${part("year")} · ${hour}:${part("minute")} ${period}`;
}

/** "Sat 20 Dec, 12:28 PM" — the usual moment, not a second full timestamp. */
export function formatSupplyInvoiceDue(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const due = new Date(d.getTime() + 48 * 60 * 60 * 1000);
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Nairobi",
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).formatToParts(due);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";
  const hour = part("hour") === "0" || part("hour") === "00" ? "12" : part("hour");
  const period = part("dayPeriod").toUpperCase();
  return `${part("weekday")} ${part("day")} ${part("month")}, ${hour}:${part("minute")} ${period}`;
}

/** +254113277767 → +254 113 277 767. Other numbers stay as written. */
export function formatSupplyPhone(raw: string): string {
  const compact = raw.trim().replace(/[\s-]/g, "");
  const digits = compact.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("254")) {
    return `+254 ${digits.slice(3, 6)} ${digits.slice(6, 9)} ${digits.slice(9)}`;
  }
  if (digits.length === 10 && digits.startsWith("0")) {
    return `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`;
  }
  return raw.trim();
}

/** Destinations saved on the supplier. The shop's own till is not one of them. */
export function buildSupplierPayMethods(input: {
  payoutPhone?: string | null;
  payoutTillNumber?: string | null;
  payoutPaybillNumber?: string | null;
  payoutPaybillAccount?: string | null;
  paymentMethodPreferred?: string | null;
  paymentDetails?: string | null;
}): SupplyPayMethod[] {
  const methods: SupplyPayMethod[] = [];
  const seen = new Set<string>();
  const add = (label: string, value: string | null | undefined) => {
    const trimmed = value?.trim();
    if (!trimmed) return;
    const key = `${label}\n${trimmed}`.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    methods.push({ label, value: trimmed });
  };

  const phone = input.payoutPhone?.trim();
  if (phone) add("M-Pesa", formatSupplyPhone(phone));
  add("Till", input.payoutTillNumber);
  const paybill = input.payoutPaybillNumber?.trim();
  const account = input.payoutPaybillAccount?.trim();
  if (paybill) add("Paybill", account ? `${paybill} · ${account}` : paybill);

  const preferred = input.paymentMethodPreferred?.trim();
  const details = input.paymentDetails?.trim();
  if (preferred && details && details !== preferred) add(preferred, details);
  else if (preferred) add("Pay by", preferred);
  else if (details) add("Pay by", details);

  return methods;
}

export function splitSupplyAmount(amount: number): { whole: string; decimal: string } {
  const [whole, decimal] = amount.toFixed(2).split(".");
  const grouped =
    Number(whole) >= 1000 ? Number(whole).toLocaleString("en-KE") : whole;
  return { whole: grouped ?? "0", decimal: `.${decimal ?? "00"}` };
}

export function formatSupplyInvoiceMoney(
  amount: number,
  currency: string,
): string {
  return formatMoney(amount, currency.trim().toUpperCase() || "KES");
}
