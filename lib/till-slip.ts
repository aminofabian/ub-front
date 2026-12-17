/**
 * Purchase-order, goods-receipt, and clerk-invoice slips sent to one cashier till.
 * Bytes are built on the till so the desk never needs a local printer.
 */

import {
  buildGroceryInvoiceEscPos,
  groceryReceiptFromTillSlip,
} from "@/lib/grocery-invoice-receipt";

export type TillSlipKind = "order" | "receipt" | "invoice";

export type TillSlipLine = {
  name: string;
  qty: number;
  unitCost: number;
  lineTotal: number;
};

export type TillSlip = {
  reference: string;
  supplierName?: string | null;
  businessName?: string | null;
  branchName?: string | null;
  placedByName?: string | null;
  currency?: string | null;
  /** Walk-up name on a forwarded clerk invoice. */
  customerName?: string | null;
  /** Department on a forwarded clerk invoice. */
  departmentLabel?: string | null;
  lines: TillSlipLine[];
};

const CUT_TAIL = new Uint8Array([0x1b, 0x64, 0x08, 0x1d, 0x56, 0x01]);
const INIT = new Uint8Array([0x1b, 0x40]);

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
    if (cut <= 0) cut = width;
    out.push(rest.slice(0, cut).trimEnd());
    rest = rest.slice(cut).trimStart();
  }
  if (rest) out.push(rest);
  return out;
}

function asNumber(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

function formatQty(n: number): string {
  if (!Number.isFinite(n)) return "0";
  const rounded = Math.round(n * 1000) / 1000;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

export function buildTillSlipEscPos(
  slip: TillSlip,
  kind: TillSlipKind,
  widthMm = 80,
): Uint8Array {
  if (kind === "invoice") {
    return buildGroceryInvoiceEscPos(groceryReceiptFromTillSlip(slip), widthMm);
  }
  const w = escPosCharWidth(widthMm);
  const currency = strip(slip.currency || "KES") || "KES";
  const heading = kind === "receipt" ? "GOODS RECEIPT" : "PURCHASE ORDER";
  const out: string[] = [];

  const centre = (text: string) => {
    const t = strip(text);
    if (!t) return;
    for (const row of wrap(t, w)) out.push(center(row, w));
  };
  const rule = (char = "-") => out.push(repeat(char, w));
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

  centre(slip.businessName ?? "");
  centre(slip.branchName ?? "");
  rule("=");
  centre(heading);
  centre(slip.reference);
  centre(new Date().toLocaleString("en-KE"));
  if (slip.placedByName?.trim()) {
    centre(
      `${kind === "receipt" ? "Received by" : "Ordered by"} ${slip.placedByName.trim()}`,
    );
  }

  if (slip.supplierName?.trim()) {
    rule("-");
    centre("SUPPLIER");
    centre(slip.supplierName);
  }

  rule("-");
  row("ITEM / QTY x PRICE", "AMOUNT");

  let grand = 0;
  let units = 0;
  for (const line of slip.lines) {
    const name = strip(line.name) || "Item";
    for (const nameRow of wrap(name, w)) out.push(nameRow);
    const qty = asNumber(line.qty);
    const unitCost = asNumber(line.unitCost);
    const lineTotal = asNumber(line.lineTotal);
    grand += lineTotal;
    units += qty;
    row(`  ${formatQty(qty)} x ${unitCost.toFixed(2)}`, lineTotal.toFixed(2));
  }

  rule("-");
  row(
    "ITEMS",
    `${slip.lines.length} item${slip.lines.length === 1 ? "" : "s"}, ${formatQty(units)} units`,
  );
  row("TOTAL", `${currency} ${grand.toFixed(2)}`);
  rule("=");

  if (/\bdraft\b/i.test(strip(slip.reference || ""))) {
    centre("* DRAFT - NOT SENT *");
  }
  centre(kind === "receipt" ? "Received into stock" : "Place with supplier");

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

export function readStoredCashierIds(storageKey: string): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id): id is string => typeof id === "string" && id.trim().length > 0);
  } catch {
    return [];
  }
}

export function writeStoredCashierIds(storageKey: string, ids: string[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(ids));
  } catch {
    // private mode / quota
  }
}
