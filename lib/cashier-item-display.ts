import type { ItemSummaryRecord } from "@/lib/api";
import {
  CATALOG_FIX_NAME_LABEL,
  joinProductNameParts,
  looksLikeUuid,
  resolveCatalogItemName,
  resolveCatalogVariantListTitle,
  stripLeadingFamilyPrefix,
  withProductCode,
} from "@/lib/catalog-display";

/** Import / legacy rows sometimes store placeholder text instead of a real option label. */
const GENERIC_VARIANT_LABELS = new Set(["variant", "option", "variation", "default"]);

/**
 * Till lines must be real SKUs. Family/group parents (`isSellable: false` or
 * `groupLabelOnly`) are labels for sizes — they cannot be sold.
 */
export function isPosSellableSku(
  row: Pick<ItemSummaryRecord, "groupLabelOnly" | "isSellable">,
): boolean {
  if (row.groupLabelOnly === true) return false;
  if (row.isSellable === false) return false;
  return true;
}

/** Root family row: open the size picker instead of adding it to the cart. */
export function isPosFamilyParent(
  row: Pick<ItemSummaryRecord, "variantOfItemId" | "groupLabelOnly" | "isSellable">,
): boolean {
  if (row.variantOfItemId?.trim()) return false;
  return row.groupLabelOnly === true || row.isSellable === false;
}

export function isGenericVariantLabel(raw: string | undefined): boolean {
  const t = raw?.trim().toLowerCase();
  if (!t) {
    return true;
  }
  return GENERIC_VARIANT_LABELS.has(t);
}

/** Title for POS lists: parent name plus option label when this row is a variant SKU. */
export function cashierItemPrimaryLabel(row: ItemSummaryRecord): string {
  const { primary, option } = cashierItemTitleParts(row);
  return option ? joinProductNameParts(primary, option) : primary;
}

/**
 * Split POS title so UIs can truncate the product name while keeping size/variant
 * fully visible (avoids “Ameru Coated Peanu…” hiding the pack size).
 */
export function cashierItemTitleParts(row: ItemSummaryRecord): {
  primary: string;
  option: string | null;
} {
  const parentName = row.parentName?.trim();
  if (parentName && row.variantOfItemId?.trim()) {
    const variantTitle = resolveCatalogVariantListTitle(row, {
      parentInList: false,
      parentRow: { name: parentName },
    });
    if (variantTitle.family && variantTitle.option) {
      return { primary: variantTitle.family, option: variantTitle.option };
    }
    return { primary: variantTitle.combined, option: null };
  }

  const resolved = resolveCatalogItemName({
    name: row.name,
    sku: undefined,
    variantName: row.variantName,
  });
  if (resolved.needsNameFix) {
    const fallback =
      usablePosFallbackName(row) ??
      (resolved.label !== CATALOG_FIX_NAME_LABEL ? resolved.label : null);
    if (!fallback) {
      return { primary: CATALOG_FIX_NAME_LABEL, option: null };
    }
    const option = disambiguatorForPos(row);
    if (option && !fallback.toLowerCase().includes(option.toLowerCase())) {
      const cleaned = stripLeadingFamilyPrefix(option, fallback);
      if (
        cleaned &&
        !fallback.toLowerCase().includes(cleaned.toLowerCase())
      ) {
        return { primary: fallback, option: cleaned };
      }
    }
    return { primary: fallback, option: null };
  }
  let name = resolved.label;
  if (looksLikeWeakProductName(name)) {
    name = enrichWeakProductName(name, row);
  }
  const option = disambiguatorForPos(row);
  if (option && !name.toLowerCase().includes(option.toLowerCase())) {
    // "210" + option "1kg" still reads as a SKU — re-enrich with size attached.
    if (/^\d+$/.test(name.trim())) {
      const fixed = enrichWeakProductName(`${name} ${option}`, {
        ...row,
        size: row.size?.trim() || option,
      });
      const peeled = peelTrailingOption(fixed);
      return peeled ?? { primary: fixed, option: null };
    }
    const cleaned = stripLeadingFamilyPrefix(option, name);
    if (cleaned && !name.toLowerCase().includes(cleaned.toLowerCase())) {
      return { primary: name, option: cleaned };
    }
    return { primary: name, option: null };
  }
  // Prefer peeling a trailing " · size" off long catalog names so the unit stays visible.
  const peeled = peelTrailingOption(name);
  if (peeled) {
    return peeled;
  }
  if (/^\d+$/.test(name.trim())) {
    return { primary: enrichWeakProductName(name, row), option: null };
  }
  return { primary: name, option: null };
}

function usablePosFallbackName(row: ItemSummaryRecord): string | null {
  const brand = row.brand?.trim();
  const size = row.size?.trim();
  const variant = row.variantName?.trim();
  if (brand && (size || (variant && !isGenericVariantLabel(variant)))) {
    return [brand, size].filter(Boolean).join(" ");
  }
  if (brand) return brand;
  if (variant && !isGenericVariantLabel(variant) && !looksLikeUuid(variant)) {
    return variant;
  }
  if (size) return size;
  return humanizeSkuCategory(row.sku);
}

/** e.g. "Omo Hand Washing Powder · 1kg" → primary + option for two-line tiles. */
function peelTrailingOption(
  name: string,
): { primary: string; option: string } | null {
  const m = name.match(
    /^(.+?)\s*[·•|-]\s*(\d+(?:\.\d+)?\s*(?:kg|g|ml|l|pcs?)|small|medium|large|single|tray(?:\s+of\s+\d+)?|dozen)\s*$/i,
  );
  if (!m?.[1] || !m[2]) return null;
  return { primary: m[1].trim(), option: m[2].trim() };
}

/** True when the catalog name is a promo code, bare number, or similarly unusable alone. */
export function looksLikeWeakProductName(name: string): boolean {
  const t = name.trim();
  if (!t) return true;
  if (/^\d+$/.test(t)) return true;
  if (/^\d+\s*for\s*\d+/i.test(t)) return true;
  if (/^[a-z0-9]{1,3}$/i.test(t)) return true;
  // "210 1kg" / "210 · 1kg" — numeric code + size only (SKU leaked into name).
  if (
    /^\d+\s+[·•-]?\s*\d+(?:\.\d+)?\s*(?:kg|g|ml|l|pcs?)\s*$/i.test(t) ||
    /^\d+\s*[·•]\s*\d+(?:\.\d+)?\s*(?:kg|g|ml|l|pcs?)?\s*$/i.test(t)
  ) {
    return true;
  }
  return false;
}

function enrichWeakProductName(name: string, row: ItemSummaryRecord): string {
  const brand = row.brand?.trim();
  const size = row.size?.trim();
  const category = row.categoryName?.trim();
  const skuHint = humanizeSkuCategory(row.sku);
  const family =
    skuHint ||
    brand ||
    (category && !/^(uncategorized|general|other|misc)$/i.test(category)
      ? category
      : null);
  const trimmed = name.trim();
  const numericPlusSize =
    trimmed.match(
      /^(\d+)\s+[·•-]?\s*(\d+(?:\.\d+)?\s*(?:kg|g|ml|l|pcs?))\s*$/i,
    ) ??
    trimmed.match(
      /^(\d+)\s*[·•]\s*(\d+(?:\.\d+)?\s*(?:kg|g|ml|l|pcs?)?)\s*$/i,
    );
  if (family && numericPlusSize?.[1] && numericPlusSize[2]) {
    return `${family} ${numericPlusSize[1]} ${numericPlusSize[2].trim()}`;
  }
  if (family && /^\d+$/.test(trimmed)) {
    const unit = size || humanizeSkuSuffix(row.sku);
    return unit ? `${family} ${trimmed} ${unit}` : `${family} ${trimmed}`;
  }
  if (brand && size) {
    return `${brand} ${size}`;
  }
  if (family && /^\d+\s*for\s*\d+/i.test(trimmed)) {
    return `${family} ${trimmed}`;
  }
  if (family) {
    return family;
  }
  // Last resort: never leave cashiers with a bare code + size as the title.
  if (/^\d+$/.test(trimmed)) {
    const unit = size || humanizeSkuSuffix(row.sku);
    return unit ? `Item ${trimmed} ${unit}` : `Item ${trimmed}`;
  }
  if (numericPlusSize?.[1] && numericPlusSize[2]) {
    return `Item ${numericPlusSize[1]} ${numericPlusSize[2].trim()}`;
  }
  return name;
}

/**
 * Short differentiator for cashiers: variant, size, package, or a humanized SKU
 * suffix — never the full internal SKU string.
 */
export function disambiguatorForPos(row: ItemSummaryRecord): string | null {
  const option = row.variantName?.trim();
  if (option && !isGenericVariantLabel(option) && !looksLikeUuid(option)) {
    if (isPosPackageSellRow(row)) {
      const units = posPackageUnitsPerSale(row);
      if (units != null && units > 1 && !/\d/.test(option)) {
        return `${option} of ${units}`;
      }
    }
    return option;
  }
  const size = row.size?.trim();
  if (size && !looksLikeUuid(size)) {
    return size;
  }
  if (isPosPackageSellRow(row)) {
    const units = posPackageUnitsPerSale(row);
    const pack = posPackageShortName(row);
    if (units != null && units > 1) {
      return `${pack} of ${units}`;
    }
    if (pack && pack !== "pack") {
      return pack;
    }
  }
  return humanizeSkuSuffix(row.sku);
}

/** Last SKU segment when it looks like a size/variant (500ML, 1KG, SMALL). */
export function humanizeSkuSuffix(sku: string | undefined): string | null {
  const s = sku?.trim();
  if (!s || isInternalPosSku(s)) {
    return null;
  }
  const parts = s.split(/[-_]/).filter(Boolean);
  if (parts.length < 2) {
    return null;
  }
  const last = parts[parts.length - 1]!;
  const sizeMatch = last.match(/^(\d+(?:\.\d+)?)(ML|L|G|KG|PCS?)$/i);
  if (sizeMatch) {
    const amount = sizeMatch[1];
    const unit = sizeMatch[2].toLowerCase();
    return `${amount}${unit}`;
  }
  if (/^(SMALL|MEDIUM|LARGE|SINGLE|TRAY|DOZEN)$/i.test(last)) {
    return last.charAt(0).toUpperCase() + last.slice(1).toLowerCase();
  }
  return null;
}

/** First SKU token when it looks like a product family (TOMATO, FLOURS). */
function humanizeSkuCategory(sku: string | undefined): string | null {
  const s = sku?.trim();
  if (!s || isInternalPosSku(s)) {
    return null;
  }
  const first = s.split(/[-_]/)[0]?.trim();
  if (!first || first.length < 3 || /^\d+$/.test(first)) {
    return null;
  }
  const known: Record<string, string> = {
    TOMATO: "Tomatoes",
    TOMATOES: "Tomatoes",
    FLOURS: "Flour",
    FLOUR: "Flour",
    EGGS: "Eggs",
    EGG: "Eggs",
    BREAD: "Bread",
    MILK: "Milk",
  };
  const upper = first.toUpperCase();
  if (known[upper]) {
    return known[upper];
  }
  if (upper.length <= 8 && /[AEIOU]/.test(upper) && !/^\d/.test(upper)) {
    return upper.charAt(0) + upper.slice(1).toLowerCase();
  }
  // Multi-token first segment like BATHSOAP / SOAP210 — title-case when alphabetic.
  if (/^[A-Z]{4,}$/i.test(first) && /[AEIOU]/i.test(first)) {
    return first.charAt(0).toUpperCase() + first.slice(1).toLowerCase();
  }
  return null;
}

/**
 * Supplier catalog / admin pickers: always distinguish variant SKUs — parent plus option label,
 * or parent plus SKU when `variantName` is absent or a placeholder (legacy/import rows).
 */
export function itemCatalogDisplayTitle(row: ItemSummaryRecord): string {
  const resolved = resolveCatalogItemName(row);
  if (resolved.needsNameFix) {
    return CATALOG_FIX_NAME_LABEL;
  }
  const name = resolved.label;
  if (!row.variantOfItemId) {
    return name;
  }
  const option = row.variantName?.trim();
  if (option && !isGenericVariantLabel(option) && !looksLikeUuid(option)) {
    return joinProductNameParts(name, option);
  }
  const sku = row.sku?.trim();
  return sku && !looksLikeUuid(sku) ? withProductCode(name, sku) : name;
}

/** Barcode-mirror / import-placeholder SKUs — not shown on POS; prefer availability instead. */
export function isInternalPosSku(sku: string): boolean {
  const s = sku.trim();
  if (!s) {
    return true;
  }
  if (/^BC-\d{8,}$/i.test(s)) {
    return true;
  }
  if (
    /^IMP-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)
  ) {
    return true;
  }
  return false;
}

function toStockNumber(raw: number | string | null | undefined): number | null {
  if (raw === undefined || raw === null || raw === "") {
    return null;
  }
  const n = typeof raw === "string" ? Number(raw.trim()) : raw;
  return Number.isFinite(n) ? n : null;
}

function formatStockQty(raw: ItemSummaryRecord["stockQty"]): string | null {
  const n = toStockNumber(raw);
  if (n == null) {
    return null;
  }
  if (Number.isInteger(n) || Math.abs(n - Math.round(n)) < 1e-6) {
    return String(Math.round(n));
  }
  return (Math.round(n * 10000) / 10000).toString();
}

/** Package/bundle SKU that deducts stock from the parent in base units (tray, case, etc.). */
export function isPosPackageSellRow(row: ItemSummaryRecord): boolean {
  if (row.packageVariant) {
    return true;
  }
  const units = posPackageUnitsPerSale(row);
  return units != null && units > 1 && !!row.variantOfItemId;
}

/**
 * Base units per package sold. Prefer API {@link ItemSummaryRecord.packageUnitsPerSale};
 * infer from branch stock when list rows are stale (e.g. 120 base ÷ 4 trays → 30).
 */
export function posPackageUnitsPerSale(row: ItemSummaryRecord): number | null {
  const fromApi = toStockNumber(row.packageUnitsPerSale);
  if (fromApi != null && fromApi > 0) {
    return Math.round(fromApi);
  }
  const base = toStockNumber(row.baseStockQty);
  const pkgs = toStockNumber(row.stockQty);
  if (
    row.variantOfItemId &&
    base != null &&
    pkgs != null &&
    pkgs > 0 &&
    base >= pkgs
  ) {
    const ratio = base / pkgs;
    if (Math.abs(ratio - Math.round(ratio)) < 1e-6 && ratio >= 1) {
      return Math.round(ratio);
    }
  }
  return null;
}

/** Merge catalog list row with item detail for branch-accurate package stock in the POS modal. */
export function mergePosItemStockFromDetail(
  listRow: ItemSummaryRecord,
  detail: {
    packageVariant?: boolean;
    packagingUnitQty?: number | string | null;
    packageUnitsPerSale?: number | string | null;
    stockQty?: number | string | null;
    baseStockQty?: number | string | null;
  },
): ItemSummaryRecord {
  const units =
    toStockNumber(detail.packageUnitsPerSale) ??
    toStockNumber(detail.packagingUnitQty);
  return {
    ...listRow,
    packageVariant: detail.packageVariant ?? listRow.packageVariant,
    packageUnitsPerSale: listRow.packageUnitsPerSale ?? units ?? undefined,
    stockQty: detail.stockQty ?? listRow.stockQty,
    baseStockQty: detail.baseStockQty ?? listRow.baseStockQty,
  };
}

function posPackageLabel(row: ItemSummaryRecord): string {
  const name = row.variantName?.trim();
  if (name && !isGenericVariantLabel(name)) {
    return name;
  }
  return "package";
}

/** Short sellable unit for copy — "Tray of 30" → tray, "Half Tray" → half tray. */
export function posPackageShortName(row: ItemSummaryRecord): string {
  const name = row.variantName?.trim();
  if (!name || isGenericVariantLabel(name)) {
    return "pack";
  }
  const ofSplit = name.match(/^(.+?)\s+of\s+[\d.,]+/i);
  if (ofSplit?.[1]) {
    return ofSplit[1].trim().toLowerCase();
  }
  return name.toLowerCase();
}

/**
 * Unit noun for a stock count on this row: "tray"/"trays" for a multi-unit pack,
 * "pc"/"pcs" for a one-unit Single (even when it is stored as a package variant —
 * calling 120 singles "120 packs" is what made owners think singles were packs).
 */
export function posStockUnitLabel(row: ItemSummaryRecord, count: number): string {
  const units = posPackageUnitsPerSale(row);
  if (isPosPackageSellRow(row) && (units == null || units > 1)) {
    return pluralPackageUnit(posPackageShortName(row), count);
  }
  return count === 1 ? "pc" : "pcs";
}

/**
 * Pack noun for qty/price labels ("tray"), only for a pack holding several units.
 * Null for singles and loose products, whose qty needs no unit spelled out.
 */
export function posPackQtyNoun(row: ItemSummaryRecord): string | null {
  if (!isPosPackageSellRow(row)) return null;
  const units = posPackageUnitsPerSale(row);
  if (units == null || units <= 1) return null;
  return posPackageShortName(row);
}

/** "tray" / "trays" for a count of a pack noun. */
export function posPluralPackNoun(noun: string, count: number): string {
  return pluralPackageUnit(noun, count);
}

function pluralPackageUnit(shortName: string, count: number): string {
  const unit = shortName.toLowerCase();
  if (count === 1) {
    return unit;
  }
  if (unit.endsWith("s") || unit.endsWith("x")) {
    return unit;
  }
  return `${unit}s`;
}

/**
 * One-line package availability for POS (modal, search, cart).
 * e.g. "26 trays ready", "Only 2 trays left", "Sold out".
 */
export function posPackageStockHeadline(
  row: ItemSummaryRecord,
  allowNegativeStock = false,
): string {
  const units = posPackageUnitsPerSale(row);
  const unit = units === 1 ? "pc" : posPackageShortName(row);
  if (units != null) {
    const base = toStockNumber(row.baseStockQty);
    const fromList = toStockNumber(row.stockQty);
    const stockBase = base ?? fromList;
    const wholePackages =
      base != null && base >= 0
        ? Math.floor(base / units)
        : fromList != null && fromList >= 0
          ? Math.floor(fromList)
          : null;
    // Zero whole packs (including partial base stock below one pack)
    if (
      (stockBase != null && stockBase <= 0) ||
      wholePackages === 0
    ) {
      return allowNegativeStock ? "0 on hand" : "Sold out";
    }
  }
  const avail = posAvailablePackages(row, allowNegativeStock);
  if (avail == null) {
    return "—";
  }
  if (avail === 1) {
    return `Last ${unit} left`;
  }
  if (avail <= 5) {
    return `Only ${avail} ${posStockUnitLabel(row, avail)} left`;
  }
  return `${avail} ${posStockUnitLabel(row, avail)} ready`;
}

function pluralPackageLabel(label: string, count: number): string {
  return pluralPackageUnit(
    label.toLowerCase().replace(/\s+of\s+[\d.,]+$/i, "").trim() || "pack",
    count,
  );
}

/**
 * Whole packages available at the branch. Uses base stock ÷ units per package when the API
 * provides {@link ItemSummaryRecord.baseStockQty}; otherwise falls back to {@link stockQty}.
 *
 * When {@link allowNegativeStock} is true and there are zero whole packages available
 * (including partial base stock that doesn't make a full pack), returns `null` so POS
 * does not cap quantity — cashiers may still sell.
 */
export function posAvailablePackages(
  row: ItemSummaryRecord,
  allowNegativeStock = false,
): number | null {
  if (!isPosPackageSellRow(row)) {
    return null;
  }
  const units = posPackageUnitsPerSale(row);
  if (units == null) {
    return null;
  }

  const uncappedIfOversellAllowed = (packages: number): number | null => {
    if (packages <= 0 && allowNegativeStock) {
      return null;
    }
    return packages;
  };

  const base = toStockNumber(row.baseStockQty);
  if (base != null && base >= 0) {
    return uncappedIfOversellAllowed(Math.floor(base / units));
  }
  const fromList = toStockNumber(row.stockQty);
  if (fromList != null && fromList >= 0) {
    return uncappedIfOversellAllowed(Math.floor(fromList));
  }
  return null;
}

/** Optional fine print under quantity — size of one package in base units. */
export function posPackageQuantityHint(row: ItemSummaryRecord): string | null {
  const units = posPackageUnitsPerSale(row);
  if (units == null || units <= 1) {
    return null;
  }
  const unit = posPackageShortName(row);
  return `Each ${unit} · ${units} pcs`;
}

/** Redundant with {@link posPackageStockHeadline}; kept for callers that still read it. */
export function posPackageMaxQuantityHint(_row: ItemSummaryRecord): string | null {
  return null;
}

/** Human-facing SKU for POS subtitles only (hides internal patterns; hides when same as barcode). */
export function displaySkuForPos(row: ItemSummaryRecord): string | null {
  const sku = row.sku?.trim();
  if (!sku || isInternalPosSku(sku)) {
    return null;
  }
  const bc = row.barcode?.trim();
  if (bc && sku === bc) {
    return null;
  }
  return sku;
}

function posAvailabilitySubtitle(stockLabel: string | null, skuLabel: string | null): string {
  if (stockLabel != null) {
    const avail = `${stockLabel} available`;
    return skuLabel ? `${avail} · ${skuLabel}` : avail;
  }
  if (skuLabel) {
    return skuLabel;
  }
  return "—";
}

/**
 * POS search / cart / modal row: on-hand count as "{n} available", optional human SKU. Omits barcode and internal SKUs.
 * When the list was requested without `branchId`, stock is omitted from the API.
 */
export function posSearchItemDetailLine(
  row: ItemSummaryRecord,
  allowNegativeStock = false,
): string {
  if (!isPosPackageSellRow(row)) {
    return posAvailabilitySubtitle(formatStockQty(row.stockQty), displaySkuForPos(row));
  }
  return posPackageStockHeadline(row, allowNegativeStock);
}

/** Top seller tile — same rules; uses optional cached `stockQty` from last add. */
export function posTopProductSubtitle(p: {
  sku?: string;
  stockQty?: ItemSummaryRecord["stockQty"];
}): string {
  const stock = formatStockQty(p.stockQty);
  const skuRaw = p.sku?.trim();
  const sku =
    skuRaw && !isInternalPosSku(skuRaw) ? skuRaw : null;
  return posAvailabilitySubtitle(stock, sku);
}

/**
 * Extra text on a cart line title, which is also what the receipt prints: what one
 * pack holds ("(30 pcs)"). Never stock — "Eggs · Tray · 26 trays" read like 26 were
 * sold. Never SKUs. Empty when the name already states the size.
 */
export function posCartLineSuffix(item: ItemSummaryRecord): string {
  if (!isPosPackageSellRow(item)) return "";
  const units = posPackageUnitsPerSale(item);
  if (units == null || units <= 1) return "";
  const n = String(units);
  const named = `${item.variantName ?? ""} ${item.size ?? ""} ${item.name ?? ""}`;
  if (new RegExp(`(^|\\D)${n}(\\D|$)`).test(named)) return "";
  return ` (${n} pcs)`;
}

/** Strip legacy "(SKU…)" suffixes from cart labels saved before this change. */
export function stripPosCartSkuClutter(label: string): string {
  return label
    .replace(/\s*\((?:[A-Z0-9]+(?:-[A-Z0-9]+)+)\)\s*$/i, "")
    .replace(/\s*\(\d+\s+available\)\s*$/i, "")
    .trim();
}

/** Secondary line: SKU, and barcode when it differs (common for imported retail IDs). */
export function cashierItemDetailLine(row: ItemSummaryRecord): string {
  const sku = row.sku?.trim() || "";
  const bc = row.barcode?.trim() || "";
  if (!sku) {
    return bc || "no sku";
  }
  if (!bc || bc === sku) {
    return sku;
  }
  return `${sku} · ${bc}`;
}
