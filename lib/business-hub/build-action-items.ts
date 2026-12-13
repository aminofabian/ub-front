import { APP_ROUTES } from "@/lib/config";
import type { ActionItem } from "@/components/business-hub/action-items-strip";
import type {
  BatchDashboardResponse,
  InventoryExpiryPipelineResponse,
  OwnerDashboardResponse,
} from "@/lib/api";

import { fmtCount, fmtKes, toNum } from "./formatters";

export type BuildActionItemsInput = {
  openShifts: number;
  lowStockCount: number;
  batchDashboard: BatchDashboardResponse | null;
  expiryPipeline: InventoryExpiryPipelineResponse | null;
  storefrontEnabled: boolean | undefined;
  openWebOrders: number;
  payablesOpen: number;
  canViewShifts: boolean;
  canViewSupplyBatches: boolean;
  canManageBusinessSettings: boolean;
  canViewApAging: boolean;
  canViewStorefrontOrders: boolean;
  /** Customers who say they paid a tab, waiting for someone to confirm (credits/payment-claims). */
  paymentClaimsWaiting?: number;
  canReviewPaymentClaims?: boolean;
  /** Lines of today's daily audit not yet reviewed, for the header branch. */
  countLinesToReview?: number;
  canApproveStockTake?: boolean;
};

export function expiringBatchCount(
  batchDashboard: BatchDashboardResponse | null,
  expiryPipeline: InventoryExpiryPipelineResponse | null,
): number {
  const fromDashboard = batchDashboard?.expiringBatches?.length ?? 0;
  const buckets = expiryPipeline?.buckets ?? {};
  const due7d = buckets.due_7d?.batchCount ?? 0;
  const expired = buckets.expired?.batchCount ?? 0;
  return Math.max(fromDashboard, due7d + expired);
}

export function isHubSalesEmpty(
  revenue: number,
  orders: number | null,
  chartRevenue: number[],
): boolean {
  if (revenue > 0) return false;
  if ((orders ?? 0) > 0) return false;
  return chartRevenue.every((value) => value <= 0);
}

export function buildActionItems(input: BuildActionItemsInput): ActionItem[] {
  const items: ActionItem[] = [];
  const expiringCount = expiringBatchCount(
    input.batchDashboard,
    input.expiryPipeline,
  );

  if (input.canViewShifts && input.openShifts > 0) {
    items.push({
      id: "open-shifts",
      label: input.openShifts === 1 ? "Open shift" : "Open shifts",
      figure: fmtCount(input.openShifts),
      href: APP_ROUTES.shifts,
      tone: "warning",
    });
  }

  if (input.canViewSupplyBatches && input.lowStockCount > 0) {
    items.push({
      id: "low-stock",
      label: "Low stock",
      figure: fmtCount(input.lowStockCount),
      href: APP_ROUTES.inventoryRestock,
      tone: "warning",
    });
  }

  if (input.canViewSupplyBatches && expiringCount > 0) {
    items.push({
      id: "expiring",
      label: "Expiring",
      figure: fmtCount(expiringCount),
      href: APP_ROUTES.inventorySupplyBatches,
      tone: "warning",
    });
  }

  if (input.canManageBusinessSettings && input.storefrontEnabled === false) {
    items.push({
      id: "storefront-off",
      label: "Store off",
      href: APP_ROUTES.businessSettings,
      tone: "info",
    });
  }

  if (input.canViewStorefrontOrders && input.openWebOrders > 0) {
    items.push({
      id: "web-orders",
      label: input.openWebOrders === 1 ? "Web order" : "Web orders",
      figure: fmtCount(input.openWebOrders),
      href: APP_ROUTES.storefrontWebOrders,
      tone: "warning",
    });
  }

  const claims = input.paymentClaimsWaiting ?? 0;
  if (input.canReviewPaymentClaims && claims > 0) {
    items.push({
      id: "payment-claims",
      label: "They paid",
      figure: fmtCount(claims),
      href: APP_ROUTES.creditsPaymentClaims,
      tone: "warning",
    });
  }

  const toReview = input.countLinesToReview ?? 0;
  if (input.canApproveStockTake && toReview > 0) {
    items.push({
      id: "count-review",
      label: toReview === 1 ? "Count" : "Counts",
      figure: fmtCount(toReview),
      href: APP_ROUTES.inventoryStockTakeDailyAuditReview,
      tone: "info",
    });
  }

  const payables = toNum(input.payablesOpen);
  if (input.canViewApAging && payables > 0) {
    items.push({
      id: "payables",
      label: "Payables",
      figure: fmtKes(payables),
      href: APP_ROUTES.purchasingApAging,
      tone: "info",
    });
  }

  return items;
}

export function payablesTotalOpen(
  ownerSummary: OwnerDashboardResponse | null,
): number {
  return toNum(ownerSummary?.payablesAging?.totalOpen);
}
