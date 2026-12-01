/**
 * Pack / shared-stock SKUs sell whole packs (tray, crate, …) and deduct from
 * the parent pool. They must never be marked weighed — kg × unitsPerSale
 * would book a spurious stock loss.
 */
export function isPackSellSku(
  row:
    | {
        packageVariant?: boolean | null;
        variantOfItemId?: string | null;
        packageUnitsPerSale?: number | string | null;
        packagingUnitQty?: number | string | null;
        isStocked?: boolean | null;
      }
    | null
    | undefined,
): boolean {
  if (!row) return false;
  if (row.packageVariant === true) return true;
  const parentId = row.variantOfItemId?.trim();
  if (!parentId) return false;
  const raw = row.packageUnitsPerSale ?? row.packagingUnitQty;
  const units = raw == null || raw === "" ? NaN : Number(raw);
  if (!Number.isFinite(units) || units <= 0) return false;
  if (row.isStocked === false) return true;
  return units > 1;
}

/**
 * Base units inside one pack SKU (30 for a tray of eggs), or null when the row
 * is not a pack SKU or its size is unknown.
 */
export function packSkuUnits(
  row: Parameters<typeof isPackSellSku>[0],
): number | null {
  if (!isPackSellSku(row)) return null;
  const raw = row?.packageUnitsPerSale ?? row?.packagingUnitQty;
  const units = raw == null || raw === "" ? NaN : Number(raw);
  return Number.isFinite(units) && units > 0 ? units : null;
}

/**
 * True when one of this SKU already holds several base units (a tray of 30).
 * Such a line must not get a buying pack on top — the server expands it once,
 * so "2 trays × 30" would land as 1,800. A one-unit Single, even when stored as
 * a package variant, is not one: buying singles by the tray is normal.
 * Unknown size on a package variant counts as several (safe side).
 */
export function isMultiUnitPackSku(
  row: Parameters<typeof isPackSellSku>[0],
): boolean {
  if (!isPackSellSku(row)) return false;
  const units = packSkuUnits(row);
  return units == null || units > 1;
}

/**
 * Plain-language contents of a pack SKU: "1 tray = 30 pcs". Used wherever a
 * quantity is typed or shown, so nobody has to guess whether a number means
 * packs or pieces. Null when the row is not a pack SKU.
 */
export function packSkuContentsLabel(
  row: Parameters<typeof isPackSellSku>[0] & {
    variantName?: string | null;
    packagingUnitName?: string | null;
  },
  baseUnitLabel?: string | null,
): string | null {
  if (!isMultiUnitPackSku(row)) return null;
  const packName =
    row?.packagingUnitName?.trim() || row?.variantName?.trim() || "pack";
  const units = packSkuUnits(row);
  if (units == null) return `Counted in ${packName.toLowerCase()}s`;
  const base = baseUnitLabel?.trim() || "pcs";
  const n = Number.isInteger(units) ? String(units) : units.toFixed(2);
  return `1 ${packName.toLowerCase()} = ${n} ${base}`;
}
