import type { SupplyBatchSummaryRecord } from "@/lib/api";

/**
 * Preview-only data for /dev/batch-pulse.
 *
 * These are invented suppliers, not real Kiosk tenants or supply partners.
 * The trajectories cover the whole board: a climb to sold out, a slip into red,
 * an erratic run with two early closures, and a steady decline.
 */

type DemoSeller = {
  key: string;
  name: string;
  itemNames: string[];
  /** Oldest → newest. */
  percentages: number[];
  /** Indexes (into percentages) that were closed before selling through. */
  closedIndexes?: number[];
  latestDaysAgo: number;
  cadenceDays: number;
  initialBase: number;
  batchPrefix: number;
  /** Preview-only lever: shrink recorded sales to show an underwater supplier. */
  revenueFactor?: number;
};

const DEMO_SUPPLIERS: DemoSeller[] = [
  {
    key: "gikomba",
    name: "Gikomba Growers",
    itemNames: ["Tomatoes", "Sukuma wiki", "Onions", "Potatoes"],
    percentages: [28, 36, 44, 52, 58, 65, 71, 79, 88, 97],
    latestDaysAgo: 1,
    cadenceDays: 6,
    initialBase: 240,
    batchPrefix: 4410,
  },
  {
    key: "tana",
    name: "Tana Fresh Produce",
    itemNames: ["Mangoes", "Avocado", "Pineapple", "Bananas"],
    percentages: [92, 88, 85, 80, 74, 66, 58, 52, 46, 37],
    latestDaysAgo: 0,
    cadenceDays: 5,
    initialBase: 180,
    batchPrefix: 4420,
    revenueFactor: 0.72,
  },
  {
    key: "rift",
    name: "Rift Valley Millers",
    itemNames: ["Maize flour", "Wheat flour", "Rice", "Ugali meal"],
    percentages: [84, 91, 100, 97, 88, 93, 100, 100, 95, 100],
    latestDaysAgo: 2,
    cadenceDays: 7,
    initialBase: 310,
    batchPrefix: 4430,
  },
  {
    key: "amani",
    name: "Amani Dairy Co-op",
    itemNames: ["Fresh milk", "Yoghurt", "Butter", "Cream"],
    percentages: [18, 24, 29, 34, 39, 43, 49, 54, 57, 62],
    latestDaysAgo: 0,
    cadenceDays: 4,
    initialBase: 160,
    batchPrefix: 4440,
  },
  {
    key: "umoja",
    name: "Umoja Home & Hardware",
    itemNames: ["Cooking oil", "Soap", "Tissue", "Matches"],
    percentages: [73, 58, 45, 88, 64, 49, 76, 81, 57, 43],
    closedIndexes: [2, 5],
    latestDaysAgo: 3,
    cadenceDays: 8,
    initialBase: 130,
    batchPrefix: 4450,
    revenueFactor: 0.76,
  },
  {
    key: "karagita",
    name: "Karagita Greengrocers",
    itemNames: ["Cabbage", "Carrots", "Peppers", "Dhania"],
    percentages: [72, 65, 60, 55, 50, 46, 42, 38, 34, 29],
    latestDaysAgo: 1,
    cadenceDays: 6,
    initialBase: 205,
    batchPrefix: 4460,
  },
  {
    key: "jabali",
    name: "Jabali Wholesale",
    itemNames: ["Sugar", "Salt", "Tea leaves", "Maize flour"],
    percentages: [56, 63, 70, 79, 86, 92, 89, 96, 100, 100],
    latestDaysAgo: 4,
    cadenceDays: 9,
    initialBase: 285,
    batchPrefix: 4470,
  },
];

const DAY_MS = 24 * 60 * 60 * 1000;

export function buildSupplierPulseDemoData(
  nowMs: number = Date.now(),
): SupplyBatchSummaryRecord[] {
  return DEMO_SUPPLIERS.flatMap((supplier, supplierIndex) =>
    supplier.percentages.map((percentage, index) => {
      const ageDays =
        supplier.latestDaysAgo +
        (supplier.percentages.length - 1 - index) * supplier.cadenceDays;
      const receivedAt = new Date(nowMs - ageDays * DAY_MS).toISOString();
      const initial = supplier.initialBase + ((index * 19 + supplierIndex * 31) % 60);
      const remaining = Math.max(
        0,
        Math.round((initial * (100 - percentage)) / 100),
      );
      const explicitlyClosed = supplier.closedIndexes?.includes(index) ?? false;
      const complete = percentage >= 100;
      const closed = complete || explicitlyClosed;
      const unitCost = 55 + supplierIndex * 11 + (index % 4) * 8;
      const totalCost = Math.round(initial * unitCost);
      const totalRevenue = Math.round(
        totalCost *
          (1.08 + percentage / 320 + supplierIndex * 0.012) *
          (supplier.revenueFactor ?? 1),
      );
      const itemName =
        supplier.itemNames[index % supplier.itemNames.length] ?? "Stock";

      return {
        id: `demo-${supplier.key}-${index}`,
        batchNumber: `SB-${supplier.batchPrefix + index}`,
        batchName: `${itemName} restock`,
        supplierId: `demo-supplier-${supplier.key}`,
        supplierName: supplier.name,
        branchId: "demo-branch-westlands",
        receivedAt,
        status: closed ? "closed" : "active",
        itemCount: supplier.itemNames.length,
        itemNames: supplier.itemNames,
        totalInitialQuantity: initial,
        totalRemainingQuantity: remaining,
        closedAt: closed
          ? new Date(
              Math.min(nowMs, Date.parse(receivedAt) + 14 * DAY_MS),
            ).toISOString()
          : null,
        closedBy: null,
        totalCost,
        totalRevenue,
        totalAssociatedCosts: 780 + index * 65 + supplierIndex * 140,
        soldPercentage: percentage,
      };
    }),
  );
}
