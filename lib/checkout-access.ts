import type { BusinessRecord } from "@/lib/api";

/**
 * When true, the POS checkout drawer shows an optional "add/select customer"
 * step on cash and M-Pesa sales, so purchases build customer history.
 *
 * Default off — the admin must opt in under Checkout settings
 * (absent / false → disabled, mirroring {@link canSearchCustomersByName}).
 */
export function captureCustomerForCashAndMpesa(
  business: BusinessRecord | null | undefined,
): boolean {
  return Boolean(
    business?.inventory?.checkout?.captureCustomerForCashAndMpesa,
  );
}

/**
 * When true, till users can open the "Recent sales" panel (latest sales at
 * their branch, live). Default on — absent → enabled; the admin can switch it
 * off under Checkout settings. Users who can already read sales intelligence
 * (owners, managers) always can; the backend enforces the same rule.
 */
export function canSeeTillRecentSales(
  business: BusinessRecord | null | undefined,
  canReadSalesIntelligence = false,
): boolean {
  if (canReadSalesIntelligence) return true;
  return business?.inventory?.checkout?.allowCashierRecentSales !== false;
}
