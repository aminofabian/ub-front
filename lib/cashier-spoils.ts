import type { BusinessRecord, ItemSummaryRecord, MeResponse } from "@/lib/api";
import { hasPermission, Permission } from "@/lib/permissions";

/**
 * The reasons a till can put on a spoils slip.
 *
 * Values are the backend's `WastageReason` keys, so reports can group a
 * write-off by what actually happened. Order goes from the everyday causes
 * (something went off, something broke) to the quieter ones.
 */
export const CASHIER_SPOIL_REASONS = [
  { value: "SPOILAGE", label: "Spoiled", hint: "Mouldy, stale or past its best" },
  { value: "BREAKAGE", label: "Damaged", hint: "Broken, crushed or torn" },
  { value: "EXPIRED", label: "Expired", hint: "Past its date" },
  { value: "THEFT", label: "Theft or missing", hint: "Gone from the shelf" },
  { value: "PERSONAL_USE", label: "Staff use", hint: "Taken by a staff member" },
  { value: "SAMPLE", label: "Sample", hint: "Given out or tried" },
  {
    value: "CUSTOMER_RETURN",
    label: "Customer return",
    hint: "Returned and can't be resold",
  },
  {
    value: "RECALLED",
    label: "Recalled",
    hint: "Withdrawn by the supplier or regulator",
  },
  {
    value: "QUARANTINE_DISPOSAL",
    label: "Quarantined",
    hint: "Destroyed after quarantine",
  },
  {
    value: "COUNTING_ERROR",
    label: "Counting error",
    hint: "A stock count was wrong",
  },
  { value: "OTHER", label: "Other", hint: "Anything else" },
] as const;

export type CashierSpoilReason = (typeof CASHIER_SPOIL_REASONS)[number];
export type CashierSpoilReasonValue = CashierSpoilReason["value"];

export const DEFAULT_CASHIER_SPOIL_REASON: CashierSpoilReasonValue = "SPOILAGE";

export function cashierSpoilReasonLabel(value: string): string {
  return (
    CASHIER_SPOIL_REASONS.find((reason) => reason.value === value)?.label ??
    "Other"
  );
}

/** Owner switch for the till's spoils slip. Absent means on (matches the backend). */
export function cashierSpoilsEnabled(
  business: BusinessRecord | null | undefined,
): boolean {
  return business?.inventory?.stockLevels?.allowSpoilsForCashier !== false;
}

/** Grocery's own spoils switch still governs grocery roles when they open the till. */
function grocerySpoilsEnabled(
  business: BusinessRecord | null | undefined,
): boolean {
  return business?.inventory?.stockLevels?.allowSpoilsForGroceryClerk !== false;
}

/**
 * Who sees the till's Record spoils tool.
 *
 * Mirrors the server's narrow till delegation: a role with inventory write
 * can always write stock off, while a cashier (or butcher cashier) only gets
 * the till slip when the owner leaves `allowSpoilsForCashier` on (the
 * evaluator's `inventory.wastage.write`, not full inventory write).
 */
export function canRecordTillSpoils(
  me: MeResponse | null | undefined,
  business: BusinessRecord | null | undefined,
): boolean {
  if (hasPermission(me?.permissions, Permission.InventoryWrite)) return true;
  const roleKey = me?.role?.key?.trim().toLowerCase() ?? "";
  if (roleKey === "cashier" || roleKey === "butcher_cashier") {
    return cashierSpoilsEnabled(business);
  }
  if (roleKey === "grocery_clerk" || roleKey === "grocery_manager") {
    return grocerySpoilsEnabled(business);
  }
  return false;
}

/**
 * Cost to take off the stock ledger for one written-off unit.
 *
 * Buying price is the reference cost on the item. If the shop never set one,
 * fall back to the shelf price (the same fallback the grocery spoils cart
 * uses), and finally to a token amount because the wastage endpoint needs a
 * positive unit cost to post the ledger entry.
 */
export function cashierSpoilUnitCost(
  item: Pick<ItemSummaryRecord, "buyingPrice" | "sellingPrice">,
): number {
  const buying = Number(item.buyingPrice);
  if (Number.isFinite(buying) && buying > 0) return buying;
  const selling = Number(item.sellingPrice);
  if (Number.isFinite(selling) && selling > 0) return selling;
  return 0.01;
}
