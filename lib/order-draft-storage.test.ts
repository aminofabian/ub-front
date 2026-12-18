import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import {
  clearOrderCartForSupplier,
  readOrderCartDraft,
  writeOrderCartDraft,
} from "./order-cart-storage";
import {
  clearOrderSlipReviewDraft,
  readOrderSlipReviewDraft,
  writeOrderSlipReviewDraft,
} from "./order-slip-review-storage";

const originalWindow = (globalThis as { window?: unknown }).window;

function memoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  };
}

beforeEach(() => {
  (globalThis as { window?: unknown }).window = { localStorage: memoryStorage() };
});

afterEach(() => {
  if (originalWindow === undefined) delete (globalThis as { window?: unknown }).window;
  else (globalThis as { window?: unknown }).window = originalWindow;
});

describe("order cart draft persistence", () => {
  test("keeps reconciled totals separate from unit prices and drops them with the cart", () => {
    writeOrderCartDraft({
      businessId: "biz-1",
      branchId: "branch-1",
      selectedSupplierId: "supplier-1",
      cartsBySupplier: { "supplier-1": { garlic: 14, spinach: 45, old: 2 } },
      pricesBySupplier: { "supplier-1": { garlic: 14.6429, spinach: 3.3333 } },
      totalsBySupplier: { "supplier-1": { garlic: 205, spinach: 150, stale: 99 } },
    });
    const draft = readOrderCartDraft("biz-1", "branch-1");
    expect(draft?.pricesBySupplier?.["supplier-1"].garlic).toBe(14.6429);
    expect(draft?.totalsBySupplier?.["supplier-1"]).toEqual({ garlic: 205, spinach: 150 });
    expect(draft?.cartsBySupplier["supplier-1"].garlic).toBe(14);

    clearOrderCartForSupplier({
      businessId: "biz-1",
      branchId: "branch-1",
      supplierId: "supplier-1",
    });
    const cleared = readOrderCartDraft("biz-1", "branch-1");
    expect(cleared?.totalsBySupplier).toEqual({});
  });
});

describe("handwritten-slip review persistence", () => {
  test("round-trips checked rows scoped to the supplier and branch", () => {
    const rows = [{
      id: "slip-line-1",
      rawText: "Spinach 150 45 bun",
      writtenName: "Spinach",
      quantity: 45,
      unit: "bunch",
      writtenTotal: 150,
      confidence: 0.99,
      note: null,
      productId: "spinach",
      candidateIds: ["spinach"],
      matchState: "manual" as const,
      useWrittenTotal: true,
    }];
    writeOrderSlipReviewDraft({
      businessId: "biz-1",
      branchId: "branch-1",
      supplierId: "supplier-1",
      rows,
      handwrittenTotal: 2465,
      text: "Spinach 150 45 bun",
      source: "text",
    });
    expect(readOrderSlipReviewDraft("biz-1", "branch-1", "supplier-1")?.rows).toEqual(rows);
    expect(readOrderSlipReviewDraft("biz-1", "branch-1", "supplier-2")).toBeNull();
    clearOrderSlipReviewDraft("biz-1", "branch-1", "supplier-1");
    expect(readOrderSlipReviewDraft("biz-1", "branch-1", "supplier-1")).toBeNull();
  });
});
