/**
 * How many tiles to show so a grid ends on a complete row.
 *
 * The till's best-seller shelf aims for about `target` tiles (24), but the number of
 * columns depends on the screen. Rather than cut a fixed 24 and leave a ragged last row,
 * pick whole rows: at least `minRows`, otherwise as many as lands nearest the target.
 *
 *   10 columns → 3 rows = 30      8 → 3 rows = 24      5 → 5 rows = 25
 *    4 columns → 6 rows = 24      3 → 8 rows = 24      2 → 12 rows = 24
 *
 * With fewer tiles than that available, the last incomplete row is dropped; with less than
 * one row's worth, everything is shown. `columns <= 0` means "not measured yet".
 */
export function fullRowsCount(
  columns: number,
  available: number,
  target = 24,
  minRows = 3,
): number {
  const have = Math.max(0, Math.floor(available));
  if (!Number.isFinite(columns) || columns <= 0) {
    return Math.min(have, target);
  }
  const cols = Math.floor(columns);
  const rows = Math.max(minRows, Math.round(target / cols));
  const want = rows * cols;
  if (have >= want) {
    return want;
  }
  const full = Math.floor(have / cols) * cols;
  return full > 0 ? full : have;
}

/** Enough best sellers to fill the widest shelf (10 columns × 3 rows) with room to spare. */
export const TOP_SELLER_POOL = 48;
