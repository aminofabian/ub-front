import type { SupplierItemLinkRecord } from "@/lib/api";

/**
 * Reading a handwritten purchase list is a two-part job:
 *   1. transcribe what is written (AI photo reader or typed text);
 *   2. match it to the current supplier's catalogue (done here, deterministically).
 *
 * These helpers deliberately never send an order. The review UI uses them to
 * show uncertainty, reconcile the written totals, and build the normal cart.
 */

export type SlipSourceLine = {
  rawText: string;
  writtenName: string;
  quantity: number | null;
  unit?: string | null;
  lineTotal?: number | null;
  confidence?: number | null;
  note?: string | null;
};

export type PurchaseOrderSlipRead = {
  lines: SlipSourceLine[];
  handwrittenTotal?: number | null;
  provider?: string | null;
  model?: string | null;
};

export type SlipMatchState = "clear" | "ambiguous" | "unmatched" | "manual";

export type SlipMatchCandidate = {
  itemId: string;
  name: string;
  score: number;
  nameScore: number;
  priceScore: number | null;
};

export type SlipLineMatch = {
  state: Exclude<SlipMatchState, "manual">;
  bestId: string | null;
  candidates: SlipMatchCandidate[];
};

export type SlipReviewRow = {
  id: string;
  rawText: string;
  writtenName: string;
  quantity: number | null;
  unit: string | null;
  writtenTotal: number | null;
  confidence: number | null;
  note: string | null;
  productId: string | null;
  candidateIds: string[];
  matchState: SlipMatchState;
  /** Handwritten line total wins over catalogue price × quantity. */
  useWrittenTotal: boolean;
};

export type SlipSummary = {
  lineCount: number;
  readyCount: number;
  unresolvedProductCount: number;
  missingQuantityCount: number;
  duplicateProductIds: string[];
  catalogueTotal: number;
  appliedTotal: number;
  writtenTotal: number;
  expectedTotal: number | null;
  totalDifference: number;
  matchesWrittenTotal: boolean;
  adjustedLineCount: number;
};

export type SlipCartPayload = {
  cart: Record<string, number>;
  prices: Record<string, number>;
  totalOverrides: Record<string, number>;
  lineOrder: string[];
  skipped: number;
};

function toFinite(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string") {
    const parsed = Number.parseFloat(value.replace(/[^0-9.\-]/g, ""));
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function supplierLinkUnitCost(link: SupplierItemLinkRecord): number {
  for (const raw of [
    link.lastCostPrice,
    link.defaultCostPrice,
    link.catalogBuyingPrice,
  ]) {
    const value = toFinite(raw);
    if (value != null && value > 0) return value;
  }
  return 0;
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

function cleanText(value: unknown): string {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
}

function asPositiveNumber(value: unknown): number | null {
  const n = toFinite(value);
  return n != null && n > 0 ? n : null;
}

function asNonNegativeNumber(value: unknown): number | null {
  const n = toFinite(value);
  return n != null && n >= 0 ? n : null;
}

function normalizeWords(value: string): string[] {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function tokens(value: string): string[] {
  const ignored = new Set(["wiki", "fresh", "the", "and"]);
  return normalizeWords(value).filter((token) => !ignored.has(token));
}

function tokenEquivalent(a: string, b: string): boolean {
  if (a === b) return true;
  if (a.replace(/\s+/g, "") === b.replace(/\s+/g, "")) return true;
  const shorter = a.length <= b.length ? a : b;
  const longer = a.length > b.length ? a : b;
  return shorter.length >= 4 && longer.startsWith(shorter);
}

function nameScore(query: string, link: SupplierItemLinkRecord): number {
  const queryTokens = tokens(query);
  if (queryTokens.length === 0) return 0;
  const candidateText = [
    link.itemName,
    link.parentItemName,
    link.variantName,
  ]
    .filter(Boolean)
    .join(" ");
  const candidateTokens = tokens(candidateText || link.sku || "");
  if (candidateTokens.length === 0) return 0;
  const covered = queryTokens.filter((q) =>
    candidateTokens.some((c) => tokenEquivalent(q, c)),
  ).length;
  const coverage = covered / queryTokens.length;
  const compactQuery = normalizeWords(query).join("");
  const compactName = normalizeWords(link.itemName || "").join("");
  if (compactQuery && compactQuery === compactName) return 1;
  if (compactQuery.length >= 4 && compactName.startsWith(compactQuery)) return 1;
  // Prefer a candidate with fewer unrelated words when coverage ties.
  const unmatchedCandidateTokens = candidateTokens.filter(
    (c) => !queryTokens.some((q) => tokenEquivalent(q, c)),
  ).length;
  return Math.max(0, Math.min(1, coverage - Math.min(0.04, unmatchedCandidateTokens * 0.01)));
}

function priceScore(
  line: Pick<SlipSourceLine, "quantity" | "lineTotal">,
  link: SupplierItemLinkRecord,
): number | null {
  const qty = asPositiveNumber(line.quantity);
  const total = asPositiveNumber(line.lineTotal);
  const ownPrice = supplierLinkUnitCost(link);
  if (qty == null || total == null || !(ownPrice > 0)) return null;
  const implied = total / qty;
  if (!(implied > 0)) return null;
  const relativeGap = Math.abs(implied - ownPrice) / Math.max(implied, ownPrice);
  return Math.max(0, 1 - relativeGap);
}

/** Rank the current supplier's variants for one written row. */
export function matchSlipLine(
  line: Pick<SlipSourceLine, "writtenName" | "quantity" | "lineTotal">,
  links: SupplierItemLinkRecord[],
): SlipLineMatch {
  const scored = links
    .map((link): SlipMatchCandidate => {
      const ns = nameScore(line.writtenName, link);
      const ps = priceScore(line, link);
      const score = ps == null ? ns : ns * 0.75 + ps * 0.25;
      return {
        itemId: link.itemId,
        name: link.itemName?.trim() || link.sku?.trim() || "Product",
        score: Math.round(score * 10000) / 10000,
        nameScore: Math.round(ns * 10000) / 10000,
        priceScore: ps == null ? null : Math.round(ps * 10000) / 10000,
      };
    })
    .filter((candidate) => candidate.nameScore >= 0.45)
    .sort(
      (a, b) =>
        b.score - a.score ||
        (b.priceScore ?? -1) - (a.priceScore ?? -1) ||
        a.name.localeCompare(b.name),
    );
  const candidates = scored.slice(0, 4);
  const best = candidates[0];
  if (!best || best.nameScore < 0.6) {
    return { state: "unmatched", bestId: null, candidates };
  }
  const second = candidates[1];
  const clearlyBest = !second || best.score - second.score >= 0.08;
  if (!clearlyBest) {
    return { state: "ambiguous", bestId: null, candidates };
  }
  return { state: "clear", bestId: best.itemId, candidates };
}

export function buildSlipReviewRows(
  scan: Pick<PurchaseOrderSlipRead, "lines">,
  links: SupplierItemLinkRecord[],
): SlipReviewRow[] {
  return scan.lines.map((line, index) => {
    const writtenName = cleanText(line.writtenName) || cleanText(line.rawText);
    const prompt = {
      writtenName,
      quantity: asPositiveNumber(line.quantity),
      lineTotal: asNonNegativeNumber(line.lineTotal),
    };
    const match = matchSlipLine(prompt, links);
    const writtenTotal = prompt.lineTotal != null && prompt.lineTotal > 0
      ? prompt.lineTotal
      : null;
    const confidence = toFinite(line.confidence);
    const lowConfidence = confidence != null && confidence < 0.7;
    const needsLook =
      lowConfidence && (match.state === "clear" || match.state === "ambiguous");
    return {
      id: `slip-line-${index + 1}`,
      rawText: cleanText(line.rawText) || writtenName,
      writtenName,
      quantity: prompt.quantity,
      unit: cleanText(line.unit) || null,
      writtenTotal,
      confidence,
      note: cleanText(line.note) || null,
      productId: match.state === "clear" && !lowConfidence ? match.bestId : null,
      candidateIds: match.candidates.map((candidate) => candidate.itemId),
      matchState: needsLook ? "ambiguous" : match.state,
      useWrittenTotal: writtenTotal != null,
    };
  });
}

/** Normalise the model/text payload before handing it to the review state. */
export function normaliseSlipRead(input: unknown): PurchaseOrderSlipRead {
  const record = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const rawLines = Array.isArray(record.lines) ? record.lines.slice(0, 100) : [];
  const lines: SlipSourceLine[] = rawLines.flatMap((entry) => {
    if (!entry || typeof entry !== "object") return [];
    const row = entry as Record<string, unknown>;
    const writtenName = cleanText(row.writtenName ?? row.name);
    const rawText = cleanText(row.rawText);
    if (!writtenName && !rawText) return [];
    const confidence = toFinite(row.confidence);
    return [{
      rawText: rawText || writtenName,
      writtenName: writtenName || rawText,
      quantity: asPositiveNumber(row.quantity ?? row.qty),
      unit: cleanText(row.unit) || null,
      lineTotal: asNonNegativeNumber(row.lineTotal ?? row.amount),
      confidence: confidence == null ? null : Math.max(0, Math.min(1, confidence)),
      note: cleanText(row.note) || null,
    }];
  });
  return {
    lines,
    handwrittenTotal: asNonNegativeNumber(record.handwrittenTotal ?? record.handwritten_total),
    provider: cleanText(record.provider) || null,
    model: cleanText(record.model) || null,
  };
}

const UNIT_WORDS: Record<string, string> = {
  bunch: "bunch",
  bunches: "bunch",
  bun: "bunch",
  buns: "bunch",
  pc: "pcs",
  pcs: "pcs",
  piece: "pcs",
  pieces: "pcs",
  pack: "pack",
  packs: "pack",
  pkt: "pack",
  pkts: "pack",
  packet: "pack",
  packets: "pack",
  kg: "kg",
  kgs: "kg",
  g: "g",
  gram: "g",
  grams: "g",
  l: "l",
  litre: "l",
  litres: "l",
  liter: "l",
  liters: "l",
  doz: "dozen",
  dozen: "dozen",
  carton: "carton",
  cartons: "carton",
  tray: "tray",
  trays: "tray",
  bag: "bag",
  bags: "bag",
  sack: "sack",
  sacks: "sack",
  box: "box",
  boxes: "box",
  crate: "crate",
  crates: "crate",
  bottle: "bottle",
  bottles: "bottle",
  tin: "tin",
  tins: "tin",
  roll: "roll",
  rolls: "roll",
  bar: "bar",
  bars: "bar",
};

const UNIT_PATTERN =
  /\b(\d+(?:\.\d+)?)\s*(bunch(?:es)?|buns?|pieces?|pcs?|packets?|pkts?|packs?|kgs?|grams?|litres?|liters?|dozen|doz|cartons?|trays?|bags?|sacks?|boxes?|crates?|bottles?|tins?|rolls?|bars?|g|l)\b/i;

function normaliseUnit(unit: string): string {
  return UNIT_WORDS[unit.toLowerCase()] ?? unit.toLowerCase();
}

function stripTrailingSeparators(value: string): string {
  return value.replace(/[\s\-–—,:;|]+$/g, "").trim();
}

/**
 * Parse a typed/copied list such as:
 *   Spinach 45 bun 150
 *   Hoho 100 10 pcs
 *   Tomatoes 3 for 20 — 12 pcs — 80
 *   Total 2,465
 *
 * The handwritten "amount then quantity" order and the common "quantity then
 * amount" order both work when a unit word follows the quantity. Ambiguous
 * unstructured numbers are left blank for the person to correct.
 */
export function parseSlipText(input: string): PurchaseOrderSlipRead {
  const lines: SlipSourceLine[] = [];
  let handwrittenTotal: number | null = null;
  const rows = input.replace(/\r/g, "").split("\n").slice(0, 250);
  for (const original of rows) {
    if (lines.length >= 100) break;
    let raw = original.trim().slice(0, 1000);
    if (!raw) continue;
    raw = raw.replace(/^[-*•]\s*/, "").replace(/^\d+[.)]\s+/, "");
    if (!raw) continue;
    const totalMatch = raw.match(
      /^(?:grand\s+|jumla\s+)?(?:total|sum)\b[\s:=\-–—]*(?:ksh\.?\s*)?(\d[\d,]*(?:\.\d+)?)/i,
    );
    if (totalMatch) {
      handwrittenTotal = Number.parseFloat(totalMatch[1].replace(/,/g, ""));
      continue;
    }
    if (!/[a-z]/i.test(raw)) continue;

    let working = raw
      .replace(/\b(?:ksh|kes|shillings?)\b\.?/gi, " ")
      .replace(/,(?=\d{3}\b)/g, "")
      .replace(/[|,]/g, " ")
      .replace(/[–—]/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    let quantity: number | null = null;
    let unit: string | null = null;
    let writtenTotal: number | null = null;
    const unitMatch = working.match(UNIT_PATTERN);
    if (unitMatch) {
      quantity = Number.parseFloat(unitMatch[1]);
      unit = normaliseUnit(unitMatch[2]);
      working = (
        working.slice(0, unitMatch.index) +
        " " +
        working.slice((unitMatch.index ?? 0) + unitMatch[0].length)
      ).replace(/\s+/g, " ").trim();
    }

    const nums = [...working.matchAll(/\b\d+(?:\.\d+)?\b/g)];
    if (unitMatch) {
      const last = nums.at(-1);
      if (last?.index != null) {
        const n = Number.parseFloat(last[0]);
        if (n > 0) writtenTotal = n;
        working =
          working.slice(0, last.index) + working.slice(last.index + last[0].length);
      }
    } else if (nums.length >= 2) {
      const a = nums[nums.length - 2];
      const b = nums[nums.length - 1];
      if (a?.index != null && b?.index != null) {
        const av = Number.parseFloat(a[0]);
        const bv = Number.parseFloat(b[0]);
        // "Spinach 150 45" is amount-then-qty; "Spinach 45 150" is qty-then-amount.
        if (av >= bv) {
          writtenTotal = av > 0 ? av : null;
          quantity = bv > 0 ? bv : null;
        } else {
          quantity = av > 0 ? av : null;
          writtenTotal = bv > 0 ? bv : null;
        }
        working =
          working.slice(0, a.index) +
          working.slice(a.index + a[0].length, b.index) +
          working.slice(b.index + b[0].length);
      }
    } else if (nums.length === 1) {
      const only = nums[0];
      const value = Number.parseFloat(only[0]);
      quantity = value > 0 ? value : null;
      if (only.index != null) {
        working = working.slice(0, only.index) + working.slice(only.index + only[0].length);
      }
    }

    let writtenName = working
      .replace(/\(\s*\d+(?:\.\d+)?\s*[-–—]\s*\d+(?:\.\d+)?\s*\)/g, " ")
      .replace(/\s+\d+(?:\.\d+)?\s*[-–—]+\s*$/, " ")
      .replace(/\s+/g, " ");
    writtenName = stripTrailingSeparators(writtenName);
    writtenName = writtenName.replace(/^[-–—]\s*/, "").trim();
    if (!writtenName) continue;
    if (quantity != null && !(quantity > 0)) quantity = null;
    if (writtenTotal != null && !(writtenTotal > 0)) writtenTotal = null;
    lines.push({
      rawText: raw,
      writtenName,
      quantity,
      unit,
      lineTotal: writtenTotal,
      confidence: 1,
      note: null,
    });
  }
  return {
    lines,
    handwrittenTotal,
    provider: "typed-list",
    model: null,
  };
}

function linkMap(links: SupplierItemLinkRecord[]): Map<string, SupplierItemLinkRecord> {
  return new Map(links.map((link) => [link.itemId, link]));
}

export function computeSlipSummary(
  rows: SlipReviewRow[],
  links: SupplierItemLinkRecord[],
  expectedTotal?: number | null,
): SlipSummary {
  const byId = linkMap(links);
  const seen = new Map<string, number>();
  let readyCount = 0;
  let unresolvedProductCount = 0;
  let missingQuantityCount = 0;
  let catalogueTotal = 0;
  let appliedTotal = 0;
  let writtenTotal = 0;
  let adjustedLineCount = 0;

  for (const row of rows) {
    const qty = asPositiveNumber(row.quantity);
    if (row.writtenTotal != null && row.writtenTotal > 0) {
      writtenTotal += row.writtenTotal;
    }
    if (qty == null) missingQuantityCount += 1;
    const link = row.productId ? byId.get(row.productId) : undefined;
    if (!link) {
      unresolvedProductCount += 1;
      continue;
    }
    if (qty == null) continue;
    seen.set(link.itemId, (seen.get(link.itemId) ?? 0) + 1);
    const exactCatalogue = supplierLinkUnitCost(link) * qty;
    const catalogue = roundMoney(exactCatalogue);
    const useWritten = row.useWrittenTotal && row.writtenTotal != null && row.writtenTotal > 0;
    const applied = useWritten ? roundMoney(row.writtenTotal as number) : catalogue;
    // Ignore half-cent display rounding from unit costs such as 6.6667.
    if (Math.abs(applied - exactCatalogue) > 0.01) adjustedLineCount += 1;
    catalogueTotal += catalogue;
    appliedTotal += applied;
    readyCount += 1;
  }
  const duplicateProductIds = [...seen.entries()]
    .filter(([, count]) => count > 1)
    .map(([itemId]) => itemId);
  const expected = expectedTotal != null && expectedTotal > 0
    ? roundMoney(expectedTotal)
    : writtenTotal > 0
      ? roundMoney(writtenTotal)
      : null;
  const totalDifference = expected == null ? 0 : roundMoney(appliedTotal - expected);
  return {
    lineCount: rows.length,
    readyCount,
    unresolvedProductCount,
    missingQuantityCount,
    duplicateProductIds,
    catalogueTotal: roundMoney(catalogueTotal),
    appliedTotal: roundMoney(appliedTotal),
    writtenTotal: roundMoney(writtenTotal),
    expectedTotal: expected,
    totalDifference,
    matchesWrittenTotal: expected != null && Math.abs(totalDifference) < 0.005,
    adjustedLineCount,
  };
}

export function reviewRowsAreReady(summary: SlipSummary): boolean {
  return summary.lineCount > 0
    && summary.unresolvedProductCount === 0
    && summary.missingQuantityCount === 0
    && summary.duplicateProductIds.length === 0;
}

export function buildSlipCartPayload(
  rows: SlipReviewRow[],
  links: SupplierItemLinkRecord[],
): SlipCartPayload {
  const byId = linkMap(links);
  const cart: Record<string, number> = {};
  const prices: Record<string, number> = {};
  const totalOverrides: Record<string, number> = {};
  const lineOrder: string[] = [];
  let skipped = 0;
  for (const row of rows) {
    const qty = asPositiveNumber(row.quantity);
    const link = row.productId ? byId.get(row.productId) : undefined;
    if (!link || qty == null || cart[link.itemId] != null) {
      skipped += 1;
      continue;
    }
    cart[link.itemId] = qty;
    lineOrder.push(link.itemId);
    if (row.useWrittenTotal && row.writtenTotal != null && row.writtenTotal > 0) {
      const total = roundMoney(row.writtenTotal);
      totalOverrides[link.itemId] = total;
      prices[link.itemId] = Math.round((total / qty) * 10000) / 10000;
    }
  }
  return { cart, prices, totalOverrides, lineOrder, skipped };
}
