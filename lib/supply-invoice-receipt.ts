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
  return amount.toLocaleString("en-KE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatMoney(amount: number, currency: string): string {
  return `${currency} ${formatAmount(amount)}`.trim();
}

function formatQty(quantity: number): string {
  return Number.isInteger(quantity) ? String(quantity) : quantity.toFixed(2);
}

function formatDisplayDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Nairobi",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";
  const hour = part("hour") === "24" ? "00" : part("hour");
  return `${part("day")} ${part("month")} ${part("year")}, ${hour}:${part("minute")}`;
}

/** Short settlement lines. The phone is printed once, with the pay details. */
export function buildSupplyPaymentTerms(phone: string | null | undefined): {
  paymentTerms: string;
  contactNote: string;
} {
  const tel = phone?.trim() || null;
  return {
    paymentTerms: "Due within 48 hours",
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
    for (const row of wrap(strip(text), w)) out.push(center(row, w));
  };
  const field = (label: string, value: string) => {
    const l = strip(label);
    const v = strip(value);
    if (!v) return;
    if (l.length + v.length + 1 <= w) {
      out.push(l + " ".repeat(w - l.length - v.length) + v);
      return;
    }
    if (l) out.push(l.length > w ? l.slice(0, w) : l);
    for (const row of wrap(v, w)) out.push(row);
  };
  const pair = (left: string, right: string) => {
    const l = strip(left);
    const r = strip(right);
    if (!r) {
      for (const row of wrap(l, w)) out.push(row);
      return;
    }
    if (l.length + r.length + 1 > w) {
      for (const row of wrap(l, w)) out.push(row);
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
  rule();

  field("Supplier", snapshot.supplierName);
  if (snapshot.supplierCode) field("Code", snapshot.supplierCode);
  if (snapshot.receivedByName) field("Received by", snapshot.receivedByName);
  rule();

  snapshot.lines.forEach((line, index) => {
    if (index > 0) out.push("");
    for (const row of wrap(strip(line.description), w)) out.push(row);
    if (line.sku) {
      for (const row of wrap(strip(line.sku), w)) out.push(row);
    }
    pair(
      `${formatQty(line.quantity)} x ${formatAmount(line.unitCost)}`,
      formatAmount(line.lineTotal),
    );
  });

  if (snapshot.extras.length > 0) {
    out.push("");
    out.push("Extras");
    for (const extra of snapshot.extras) {
      const category =
        extra.category.charAt(0).toUpperCase() + extra.category.slice(1);
      const label = extra.description
        ? `${category}: ${extra.description}`
        : category;
      pair(label, formatAmount(extra.amount));
    }
  }

  rule("=");
  pair("AMOUNT DUE", `${currency} ${formatAmount(snapshot.grandTotal)}`);
  centred(snapshot.paymentTerms);
  rule();

  centred("Received in good order.");

  const portal = snapshot.portalUrl?.trim()
    ? formatSupplyPortalLabel(snapshot.portalUrl)
    : "";
  const hasPayBlock = Boolean(
    snapshot.tillNumber?.trim() ||
      snapshot.branchPhone?.trim() ||
      snapshot.branchEmail?.trim() ||
      snapshot.branchAddress?.trim() ||
      portal ||
      (!portal && snapshot.branchWebsite?.trim()) ||
      snapshot.contactNote.trim(),
  );
  if (hasPayBlock) out.push("");
  if (snapshot.tillNumber?.trim()) field("Till", snapshot.tillNumber);
  if (snapshot.branchPhone?.trim()) field("Tel", snapshot.branchPhone);
  if (snapshot.branchEmail?.trim()) field("Email", snapshot.branchEmail);
  if (snapshot.branchAddress?.trim()) {
    for (const row of wrap(strip(snapshot.branchAddress), w)) out.push(row);
  }
  if (portal) {
    out.push("Notes");
    for (const row of wrap(strip(portal), w)) out.push(row);
  } else if (snapshot.branchWebsite?.trim()) {
    field("Web", formatSupplyPortalLabel(snapshot.branchWebsite));
  }
  if (snapshot.contactNote.trim() && !snapshot.branchPhone?.trim()) {
    centred(snapshot.contactNote);
  }

  rule();
  centred("Thank you");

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

export function formatSupplyInvoiceMoney(
  amount: number,
  currency: string,
): string {
  return formatMoney(amount, currency.trim().toUpperCase() || "KES");
}
