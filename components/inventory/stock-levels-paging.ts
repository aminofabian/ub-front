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

/** True when the sentinel is inside the scrollport, or within `margin` px below it. */
export function sentinelIsNearEnd(
  sentinelTop: number,
  rootBottom: number,
  margin = STOCK_PAGE_NEAR_PX,
): boolean {
  return sentinelTop <= rootBottom + margin;
}
