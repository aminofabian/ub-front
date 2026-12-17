import type {
  SupplyBatchItemSalesHistoryRecord,
  SupplyBatchItemSalesRecord,
  SupplyBatchSaleLineRecord,
  SupplyBatchSummaryRecord,
} from "@/lib/api";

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
    itemNames: ["Fresh Milk 500ml", "Fresh Milk 1L", "Yoghurt 500ml", "Butter 250g"],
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

/** Preview family/option metadata so the drawer can show parent + variant labels. */
export const DEMO_ITEM_VARIANTS: Record<
  string,
  { parentName: string; variantName: string }
> = {
  "Fresh Milk 500ml": { parentName: "Fresh Milk", variantName: "500ml" },
  "Fresh Milk 1L": { parentName: "Fresh Milk", variantName: "1L" },
  "Yoghurt 500ml": { parentName: "Yoghurt", variantName: "500ml" },
  "Butter 250g": { parentName: "Butter", variantName: "250g" },
};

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
      const soldQuantity = Math.max(0, initial - remaining);
      const batchNumber = `SB-${supplier.batchPrefix + index}`;
      const priceMarkup = 1.65 + (Number(batchNumber.slice(-2)) % 3) * 0.1;
      const totalRevenue = Math.round(soldQuantity * unitCost * priceMarkup);
      const itemName =
        supplier.itemNames[index % supplier.itemNames.length] ?? "Stock";

      return {
        id: `demo-${supplier.key}-${index}`,
        batchNumber,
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

function allocateWhole(total: number, weights: number[]): number[] {
  const rounded = Math.max(0, Math.round(total));
  if (weights.length === 0) return [];
  const weightTotal = weights.reduce((sum, weight) => sum + weight, 0);
  if (weightTotal <= 0) return weights.map(() => 0);
  const exact = weights.map((weight) => (rounded * weight) / weightTotal);
  const shares = exact.map((value) => Math.floor(value));
  let left = rounded - shares.reduce((sum, value) => sum + value, 0);
  const order = exact
    .map((value, index) => ({ index, fraction: value - Math.floor(value) }))
    .sort((a, b) => b.fraction - a.fraction || a.index - b.index);
  for (const entry of order) {
    if (left <= 0) break;
    shares[entry.index] = (shares[entry.index] ?? 0) + 1;
    left -= 1;
  }
  return shares;
}

function receiptTime(
  receivedAtMs: number,
  endMs: number,
  index: number,
  count: number,
): number {
  if (count <= 0) return receivedAtMs;
  const span = Math.max(1, endMs - receivedAtMs);
  return Math.round(receivedAtMs + (span * (index + 1)) / (count + 1));
}

/**
 * Preview-only item history for the batch drawer.
 *
 * The board summary only carries totals, so the sample item lines allocate
 * those totals across the batch's item names. Everything is derived from the
 * summary's own numbers: quantities, sold units, receipts and revenue add up
 * back to the batch, keeping the preview honest at a glance.
 */
export function buildSupplierPulseDemoItemSales(
  batch: SupplyBatchSummaryRecord,
  nowMs: number = Date.now(),
): SupplyBatchItemSalesHistoryRecord {
  const names =
    batch.itemNames && batch.itemNames.length > 0
      ? batch.itemNames.slice(0, Math.max(1, batch.itemCount))
      : [`Stock ${batch.batchNumber}`];
  const initial = Math.max(0, Math.round(Number(batch.totalInitialQuantity) || 0));
  const remaining = Math.max(
    0,
    Math.min(initial, Math.round(Number(batch.totalRemainingQuantity) || 0)),
  );
  const delivered = initial;
  const weights = names.map((_, index) => Math.max(1, names.length - index));
  const initialShares = allocateWhole(delivered, weights);
  const remainingShares = allocateWhole(remaining, weights);
  const soldShares = initialShares.map((value, index) =>
    Math.max(0, value - (remainingShares[index] ?? 0)),
  );
  const revenueShares = allocateWhole(
    Number(batch.totalRevenue) || 0,
    soldShares,
  );
  const receivedAtMs = Date.parse(batch.receivedAt);
  const closedAtMs = batch.closedAt ? Date.parse(batch.closedAt) : NaN;
  const endMs = Number.isFinite(closedAtMs) && closedAtMs > receivedAtMs
    ? closedAtMs
    : Math.max(receivedAtMs + 1, nowMs);
  const receiptBase =
    Number(batch.batchNumber.replace(/\D/g, "")) * 10 +
    (batch.batchNumber.length % 7) * 1000;
  const unitCost =
    delivered > 0
      ? Math.round((Number(batch.totalCost) / delivered) * 100) / 100
      : 0;
  const soldTotal = Math.max(0, delivered - remaining);
  const currentSellingPrice =
    soldTotal > 0
      ? Math.round((Number(batch.totalRevenue) / soldTotal) * 100) / 100
      : Math.round(unitCost * 1.65 * 100) / 100;

  const items: SupplyBatchItemSalesRecord[] = names.map((name, itemIndex) => {
    const sold = soldShares[itemIndex] ?? 0;
    const itemRevenue = revenueShares[itemIndex] ?? 0;
    const receiptCount =
      sold > 0
        ? Math.min(sold, Math.min(5, Math.max(2, Math.ceil(sold / 12))))
        : 0;
    const receiptWeights = Array.from(
      { length: receiptCount },
      (_, index) => receiptCount - index,
    );
    const receiptQuantities = allocateWhole(sold, receiptWeights);
    const receiptTotals = allocateWhole(itemRevenue, receiptQuantities);
    const sales: SupplyBatchSaleLineRecord[] = receiptQuantities.map(
      (receiptQuantity, receiptIndex) => {
        const lineTotal = receiptTotals[receiptIndex] ?? 0;
        return {
          saleItemId: `${batch.id}-line-${itemIndex}-sale-${receiptIndex}`,
          saleId: `${batch.id}-receipt-${itemIndex}-${receiptIndex}`,
          receiptNo: receiptBase + itemIndex * 10 + receiptIndex,
          soldAt: new Date(
            receiptTime(receivedAtMs, endMs, receiptIndex, receiptCount),
          ).toISOString(),
          quantity: receiptQuantity,
          unitPrice:
            receiptQuantity > 0
              ? Math.round((lineTotal / receiptQuantity) * 100) / 100
              : 0,
          lineTotal,
          saleStatus: "completed",
        };
      },
    );

    return {
      inventoryBatchId: `${batch.id}-item-${itemIndex}`,
      itemId: `${batch.id}-catalog-${itemIndex}`,
      itemName: name,
      itemSku: `DM-${batch.batchNumber.replace(/\D/g, "")}-${String(
        itemIndex + 1,
      ).padStart(2, "0")}`,
      parentName: DEMO_ITEM_VARIANTS[name]?.parentName ?? null,
      variantName: DEMO_ITEM_VARIANTS[name]?.variantName ?? null,
      batchNumber: `${batch.batchNumber}-${String(itemIndex + 1).padStart(
        2,
        "0",
      )}`,
      initialQuantity: initialShares[itemIndex] ?? 0,
      quantitySold: sold,
      quantityRemaining: remainingShares[itemIndex] ?? 0,
      quantityWasted: 0,
      unitCost,
      expiryDate: null,
      status: (remainingShares[itemIndex] ?? 0) > 0 ? "active" : "depleted",
      currentSellingPrice,
      revenue: itemRevenue,
      costOfGoods: Math.round(sold * unitCost * 100) / 100,
      grossProfit: itemRevenue - Math.round(sold * unitCost * 100) / 100,
      sales,
    };
  });

  return {
    supplyBatchId: batch.id,
    batchNumber: batch.batchNumber,
    items,
  };
}
