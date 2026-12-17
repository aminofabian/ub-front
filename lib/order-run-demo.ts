import type {
  RestockAcceptResponse,
  RestockCreatedPoRecord,
  RestockRunRecord,
  RestockSuggestionRecord,
} from "@/lib/api";
import { orderRunTodayIso } from "@/lib/order-run";

/**
 * Preview stock for /dev/order-run.
 *
 * Invented shop data — not a real tenant, supplier or purchase order. The
 * shape is identical to a nightly restock digest, so the preview exercises the
 * same grouping, confirmation and "drafted" states as the live page.
 */

const DEMO_RUN_ID = "demo-order-run-17-dec";

type DemoItem = {
  itemName: string;
  sku: string;
  onHand: number;
  suggestedQty: number;
  unitCost: number | null;
  reasonCode: string;
  confidence: RestockSuggestionRecord["confidence"];
  evidence: string;
  packSize?: number | null;
  inbound?: number;
};

type DemoSupplier = {
  key: string;
  name: string;
  itemType: string;
  aisleCode: string;
  aisleName: string;
  leadTimeDays: number;
  items: DemoItem[];
};

const DEMO_SUPPLIERS: DemoSupplier[] = [
  {
    key: "gikomba",
    name: "Gikomba Growers",
    itemType: "Fresh produce",
    aisleCode: "A1",
    aisleName: "Fresh table",
    leadTimeDays: 1,
    items: [
      {
        itemName: "Tomatoes 1 kg",
        sku: "TOM-1KG",
        onHand: 0,
        suggestedQty: 36,
        unitCost: 58,
        reasonCode: "STOCKOUT_RECOVERY",
        confidence: "high",
        evidence: "Empty since yesterday · 21 sold in the last 7 days",
      },
      {
        itemName: "Sukuma wiki, bunch",
        sku: "SUK-BUNCH",
        onHand: 0,
        suggestedQty: 40,
        unitCost: 20,
        reasonCode: "WILL_STOCK_OUT",
        confidence: "high",
        evidence: "Zero on the shelf; leafy greens move fastest here",
      },
      {
        itemName: "Onions 1 kg",
        sku: "ONI-1KG",
        onHand: 4,
        suggestedQty: 24,
        unitCost: 72,
        reasonCode: "BELOW_MIN",
        confidence: "high",
        evidence: "4 on shelf against a reorder level of 12",
      },
      {
        itemName: "Potatoes 1 kg",
        sku: "POT-1KG",
        onHand: 8,
        suggestedQty: 20,
        unitCost: 85,
        reasonCode: "BELOW_MIN",
        confidence: "medium",
        evidence: "8 on shelf against a reorder level of 14",
      },
    ],
  },
  {
    key: "amani",
    name: "Amani Dairy Co-op",
    itemType: "Dairy & eggs",
    aisleCode: "C2",
    aisleName: "Cold shelf",
    leadTimeDays: 1,
    items: [
      {
        itemName: "Fresh milk 500 ml",
        sku: "MILK-500",
        onHand: 0,
        suggestedQty: 48,
        unitCost: 55,
        reasonCode: "STOCKOUT_RECOVERY",
        confidence: "high",
        evidence: "Out now · 31 sold in the last 7 days",
      },
      {
        itemName: "Yoghurt 500 ml",
        sku: "YOG-500",
        onHand: 5,
        suggestedQty: 24,
        unitCost: 95,
        reasonCode: "BELOW_MIN",
        confidence: "medium",
        evidence: "5 on shelf against a reorder level of 10",
      },
      {
        itemName: "Butter 250 g",
        sku: "BUT-250",
        onHand: 2,
        suggestedQty: 12,
        unitCost: 270,
        reasonCode: "BELOW_MIN",
        confidence: "medium",
        evidence: "2 on shelf against a reorder level of 6",
      },
    ],
  },
  {
    key: "rift",
    name: "Rift Valley Millers",
    itemType: "Dry goods",
    aisleCode: "D1",
    aisleName: "Dry store",
    leadTimeDays: 2,
    items: [
      {
        itemName: "Maize flour 2 kg",
        sku: "MAI-2KG",
        onHand: 0,
        suggestedQty: 36,
        unitCost: 185,
        reasonCode: "STOCKOUT_RECOVERY",
        confidence: "high",
        evidence: "Out now · daily staple, 26 sold in the last 7 days",
      },
      {
        itemName: "Wheat flour 2 kg",
        sku: "WHE-2KG",
        onHand: 6,
        suggestedQty: 24,
        unitCost: 190,
        reasonCode: "BELOW_MIN",
        confidence: "high",
        evidence: "6 on shelf against a reorder level of 12",
      },
      {
        itemName: "Rice 2 kg",
        sku: "RIC-2KG",
        onHand: 11,
        suggestedQty: 18,
        unitCost: 280,
        reasonCode: "BELOW_MIN",
        confidence: "medium",
        evidence: "11 on shelf against a reorder level of 18",
      },
      {
        itemName: "Ugali meal 2 kg",
        sku: "UGA-2KG",
        onHand: 0,
        suggestedQty: 24,
        unitCost: 165,
        reasonCode: "WILL_STOCK_OUT",
        confidence: "medium",
        evidence: "Zero on the shelf; moves with maize flour",
      },
    ],
  },
  {
    key: "umoja",
    name: "Umoja Home & Hardware",
    itemType: "Household",
    aisleCode: "H3",
    aisleName: "Household aisle",
    leadTimeDays: 3,
    items: [
      {
        itemName: "Cooking oil 1 L",
        sku: "OIL-1L",
        onHand: 0,
        suggestedQty: 24,
        unitCost: 295,
        reasonCode: "FAST_MOVER",
        confidence: "high",
        evidence: "Out now · 17 sold in the last 7 days",
      },
      {
        itemName: "Bar soap 800 g",
        sku: "SOA-800",
        onHand: 6,
        suggestedQty: 36,
        unitCost: 85,
        reasonCode: "BELOW_MIN",
        confidence: "medium",
        evidence: "6 on shelf against a reorder level of 18",
      },
      {
        itemName: "Tissue 10-pack",
        sku: "TIS-10",
        onHand: 2,
        suggestedQty: 18,
        unitCost: 160,
        reasonCode: "BELOW_MIN",
        confidence: "medium",
        evidence: "2 on shelf against a reorder level of 8",
      },
    ],
  },
  {
    key: "tana",
    name: "Tana Fresh Produce",
    itemType: "Fresh produce",
    aisleCode: "A2",
    aisleName: "Fresh table",
    leadTimeDays: 1,
    items: [
      {
        itemName: "Mangoes 1 kg",
        sku: "MAN-1KG",
        onHand: 0,
        suggestedQty: 30,
        unitCost: 95,
        reasonCode: "STOCKOUT_RECOVERY",
        confidence: "medium",
        evidence: "Out now · seasonal fruit, 14 sold in the last 7 days",
      },
      {
        itemName: "Avocado, each",
        sku: "AVC-EA",
        onHand: 3,
        suggestedQty: 24,
        unitCost: 40,
        reasonCode: "BELOW_MIN",
        confidence: "high",
        evidence: "3 on shelf against a reorder level of 12",
      },
      {
        itemName: "Bananas 1 kg",
        sku: "BAN-1KG",
        onHand: 9,
        suggestedQty: 36,
        unitCost: 32,
        reasonCode: "WILL_STOCK_OUT",
        confidence: "low",
        evidence: "9 on shelf; 17 sold in the last 7 days",
      },
    ],
  },
];

function buildSuggestion(
  runId: string,
  supplier: DemoSupplier,
  item: DemoItem,
  index: number,
  createdAt: string,
): RestockSuggestionRecord {
  return {
    id: `demo-${supplier.key}-${index}`,
    runId,
    itemId: `demo-item-${supplier.key}-${index}`,
    itemName: item.itemName,
    variantName: null,
    itemSku: item.sku,
    thumbnailUrl: null,
    itemTypeId: `demo-type-${supplier.key}`,
    itemTypeName: supplier.itemType,
    aisleId: `demo-aisle-${supplier.key}`,
    aisleCode: supplier.aisleCode,
    aisleName: supplier.aisleName,
    supplierId: `demo-supplier-${supplier.key}`,
    supplierName: supplier.name,
    target: "po",
    onHand: item.onHand,
    inbound: item.inbound ?? 0,
    reorderLevel: Math.max(1, Math.round(item.suggestedQty / 2)),
    par: item.onHand + item.suggestedQty,
    suggestedQty: item.suggestedQty,
    acceptedQty: null,
    unitCost: item.unitCost,
    packSize: item.packSize ?? null,
    leadTimeDays: supplier.leadTimeDays,
    reasonCode: item.reasonCode,
    evidence: item.evidence,
    confidence: item.confidence,
    status: "pending",
    snoozeUntil: null,
    purchaseOrderId: null,
    orderPadItemId: null,
    createdAt,
    identifiedDueQty: null,
    identifiedExplain: null,
  };
}

export function buildOrderRunDemo(
  nowMs: number = Date.now(),
): RestockRunRecord {
  const runDate = orderRunTodayIso(nowMs);
  const generatedAt = new Date(nowMs - 2 * 60 * 60 * 1000).toISOString();
  const suggestions: RestockSuggestionRecord[] = [];

  for (const supplier of DEMO_SUPPLIERS) {
    supplier.items.forEach((item, index) => {
      suggestions.push(
        buildSuggestion(DEMO_RUN_ID, supplier, item, index, generatedAt),
      );
    });
  }

  // One product without a supplier link goes to the order pad instead.
  suggestions.push({
    id: "demo-pad-ginger",
    runId: DEMO_RUN_ID,
    itemId: "demo-item-ginger",
    itemName: "Loose ginger 500 g",
    variantName: null,
    itemSku: null,
    thumbnailUrl: null,
    itemTypeId: "demo-type-gikomba",
    itemTypeName: "Fresh produce",
    aisleId: "demo-aisle-gikomba",
    aisleCode: "A1",
    aisleName: "Fresh table",
    supplierId: null,
    supplierName: null,
    target: "pad",
    onHand: 0,
    inbound: 0,
    reorderLevel: 4,
    par: 10,
    suggestedQty: 10,
    acceptedQty: null,
    unitCost: null,
    packSize: null,
    leadTimeDays: null,
    reasonCode: "WILL_STOCK_OUT",
    evidence: "No supplier link yet; add it to the order pad",
    confidence: "low",
    status: "pending",
    snoozeUntil: null,
    purchaseOrderId: null,
    orderPadItemId: null,
    createdAt: generatedAt,
    identifiedDueQty: null,
    identifiedExplain: null,
  });

  const poLines = suggestions.filter((suggestion) => suggestion.target === "po");
  const estimatedTotal = suggestions.reduce((sum, suggestion) => {
    const cost = Number(suggestion.unitCost);
    return Number.isFinite(cost)
      ? sum + cost * Number(suggestion.suggestedQty)
      : sum;
  }, 0);

  return {
    id: DEMO_RUN_ID,
    businessId: "demo-business",
    branchId: "demo-branch-westlands",
    branchName: "Westlands",
    runDate,
    generatedAt,
    status: "notified",
    lineCount: suggestions.length,
    poLineCount: poLines.length,
    padLineCount: suggestions.length - poLines.length,
    estTotal: estimatedTotal,
    currency: "KES",
    trigger: "nightly",
    errorNote: null,
    suggestions,
  };
}

/**
 * Local stand-in for POST /inventory/restock/runs/{runId}/accept.
 * Drafts one fake PO per supplier and marks the chosen lines accepted.
 */
export function acceptOrderRunDemo(
  run: RestockRunRecord,
  lineIds: string[],
): RestockAcceptResponse {
  const chosen = new Set(lineIds);
  const eligible = run.suggestions.filter(
    (suggestion) =>
      suggestion.status === "pending" &&
      suggestion.target === "po" &&
      chosen.has(suggestion.id),
  );

  const supplierOrder: string[] = [];
  for (const suggestion of eligible) {
    const key = suggestion.supplierId ?? suggestion.supplierName ?? "supplier";
    if (!supplierOrder.includes(key)) supplierOrder.push(key);
  }

  const existingPoIds = new Set(
    run.suggestions
      .map((suggestion) => suggestion.purchaseOrderId)
      .filter((id): id is string => Boolean(id)),
  );
  const firstSequence = existingPoIds.size + 1;
  const stamp = run.runDate.replace(/-/g, "").slice(2);
  const purchaseOrders: RestockCreatedPoRecord[] = [];
  const poBySupplier = new Map<
    string,
    { purchaseOrderId: string; poNumber: string }
  >();

  supplierOrder.forEach((supplierKey, index) => {
    const sample = eligible.find(
      (suggestion) =>
        (suggestion.supplierId ?? suggestion.supplierName ?? "supplier") ===
        supplierKey,
    );
    if (!sample) return;
    const purchaseOrderId = `demo-po-${firstSequence + index}`;
    const poNumber = `PO-${stamp}-${String(firstSequence + index).padStart(2, "0")}`;
    poBySupplier.set(supplierKey, { purchaseOrderId, poNumber });
    purchaseOrders.push({
      purchaseOrderId,
      poNumber,
      supplierId: sample.supplierId ?? "",
      supplierName: sample.supplierName ?? "Supplier",
      lineCount: eligible.filter(
        (suggestion) =>
          (suggestion.supplierId ?? suggestion.supplierName ?? "supplier") ===
          supplierKey,
      ).length,
    });
  });

  const suggestions = run.suggestions.map((suggestion) => {
    if (!eligible.some((line) => line.id === suggestion.id)) {
      return suggestion;
    }
    const key = suggestion.supplierId ?? suggestion.supplierName ?? "supplier";
    const po = poBySupplier.get(key);
    if (!po) return suggestion;
    return {
      ...suggestion,
      status: "accepted" as const,
      acceptedQty: suggestion.suggestedQty,
      purchaseOrderId: po.purchaseOrderId,
    };
  });

  const anythingPending = suggestions.some(
    (suggestion) => suggestion.status === "pending",
  );

  return {
    run: {
      ...run,
      status: anythingPending ? "partially_accepted" : "accepted",
      suggestions,
    },
    purchaseOrders,
    padLinesCreated: 0,
    skippedLines: [],
  };
}
