/** How close the list end must be before another page is requested. */
export const STOCK_PAGE_NEAR_PX = 640;

/**
 * Whether the items API still has a page after `page` (0-based).
 * Trusts `totalElements` when the server sent a total. `last` is only a
 * fallback for responses that omit the total — a wrong `last: true` used to
 * stop the stock list after the first screen.
 */
export function stockPageHasMore(input: {
  page: number;
  pageSize: number;
  totalElements: number;
  contentLength: number;
  last: boolean;
}): boolean {
  const pageSize = input.pageSize > 0 ? input.pageSize : 1;
  if (input.totalElements > 0) {
    return input.totalElements > (input.page + 1) * pageSize;
  }
  return !input.last && input.contentLength > 0;
}

/**
 * Finger travel before a swipe on the stock sheet picks an axis.
 * Shorter moves stay taps, so a row still opens the editor.
 */
export const STOCK_SHEET_PAN_SLOP_PX = 8;

/**
 * Horizontal wins only when it is clearly the larger travel. A vertical
 * finger on the sheet has to scroll the page; the sheet itself only pans
 * sideways.
 */
export function lockSheetPanAxis(
  dx: number,
  dy: number,
  slop = STOCK_SHEET_PAN_SLOP_PX,
): "x" | "y" | null {
  if (Math.abs(dx) < slop && Math.abs(dy) < slop) return null;
  return Math.abs(dy) >= Math.abs(dx) ? "y" : "x";
}

/** True when the sentinel is inside the scrollport, or within `margin` px below it. */
export function sentinelIsNearEnd(
  sentinelTop: number,
  rootBottom: number,
  margin = STOCK_PAGE_NEAR_PX,
): boolean {
  return sentinelTop <= rootBottom + margin;
}
