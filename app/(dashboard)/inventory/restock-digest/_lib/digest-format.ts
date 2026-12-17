import type { RestockSuggestionRecord } from "@/lib/api";

export const UNCATEGORISED_KEY = "uncategorised";
export const UNASSIGNED_AISLE_KEY = "__unset__";

export const REASON_LABELS: Record<string, string> = {
  BELOW_MIN: "Below min",
  WILL_STOCK_OUT: "Will stock out",
  FAST_MOVER: "Fast mover",
  STOCKOUT_RECOVERY: "Recovering stock-out",
};

export function formatQty(v: number | string | null | undefined): string {
  if (v == null || v === "") return "—";
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return String(v);
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100);
}

export function toNum(v: number | string | null | undefined): number {
  if (v == null || v === "") return 0;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}

/** A supplier pack only changes how quantity is typed when it holds 2+ singles. */
export function packSizeOf(s: {
  packSize?: number | string | null;
}): number {
  const n = toNum(s.packSize);
  return n > 1 ? n : 0;
}

/** The shop's own name for a pack (`crate`, `bale`, …), or a plain "pack". */
export function packUnitName(unit?: string | null): string {
  return (unit ?? "").trim() || "pack";
}

export function pluralUnitName(unit: string): string {
  const name = unit.trim() || "pack";
  if (/(s|x|z|ch|sh)$/i.test(name)) return `${name}es`;
  if (/[^aeiou]y$/i.test(name)) return `${name.slice(0, -1)}ies`;
  return `${name}s`;
}

/** Base singles → whole (or fractional) packs, without floating-point fuzz. */
export function packsIn(qty: number, packSize: number): number {
  if (!(packSize > 1)) return qty;
  return Math.round((qty / packSize) * 10000) / 10000;
}

/** Packs typed by a person → base singles, the unit the accept API stores. */
export function qtyFromPacks(packs: number, packSize: number): number {
  if (!(packSize > 1)) return packs;
  return Math.round(packs * packSize * 10000) / 10000;
}

/**
 * Quantity as an order sheet reads it: "2 crates" when a pack size is known,
 * otherwise "48 singles". `unitName` is the shop's name for the pack.
 */
export function formatOrderQty(
  qty: number,
  packSize: number,
  unitName?: string | null,
): string {
  if (packSize > 1) {
    const packs = packsIn(qty, packSize);
    const unit = packUnitName(unitName);
    return `${formatQty(packs)} ${packs === 1 ? unit : pluralUnitName(unit)}`;
  }
  return `${formatQty(qty)} ${qty === 1 ? "single" : "singles"}`;
}

export function formatMoney(
  value: number | string | null | undefined,
  currency = "KES",
): string {
  if (value == null || value === "") return "—";
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return String(value);
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency,
      maximumFractionDigits: 0,
    }).format(n);
  } catch {
    return `${currency} ${n.toLocaleString()}`;
  }
}

export function formatDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

export function slug(value: string): string {
  const s = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-)$/g, "");
  return s || "group";
}

export function deptKey(s: RestockSuggestionRecord): string {
  return s.itemTypeId?.trim() || UNCATEGORISED_KEY;
}

export function deptName(s: RestockSuggestionRecord): string {
  return s.itemTypeName?.trim() || "Uncategorised";
}

export function aisleKey(s: RestockSuggestionRecord): string {
  return s.aisleId?.trim() || UNASSIGNED_AISLE_KEY;
}

export function aisleName(s: RestockSuggestionRecord): string {
  return s.aisleName?.trim() || s.aisleCode?.trim() || "No shelf zone";
}

export function matchesAisleFilter(
  filter: string | null,
  s: RestockSuggestionRecord,
): boolean {
  if (!filter) return true;
  return aisleKey(s) === filter;
}

export function lineValue(
  s: RestockSuggestionRecord,
  qtyMap: Record<string, string>,
): number {
  const raw = (qtyMap[s.id] ?? "").trim();
  const qty = raw === "" ? toNum(s.suggestedQty) : Number(raw);
  if (!Number.isFinite(qty) || s.unitCost == null) return 0;
  return qty * toNum(s.unitCost);
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}
