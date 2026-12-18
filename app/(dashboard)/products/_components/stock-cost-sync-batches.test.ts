import { describe, expect, test } from "bun:test";

import {
  chunkItemIds,
  mergeStockCostSyncRecords,
  uniqueItemIds,
} from "./stock-cost-sync-batches";

describe("stock cost sync batches", () => {
  test("drops blanks and duplicate ids while keeping order", () => {
    expect(uniqueItemIds([" a ", "", "b", "a", "  ", "c"])).toEqual([
      "a",
      "b",
      "c",
    ]);
  });

  test("splits a selection into batches of 500", () => {
    const ids = Array.from({ length: 1201 }, (_, index) => `item-${index}`);
    const chunks = chunkItemIds(ids);
    expect(chunks).toHaveLength(3);
    expect(chunks[0]).toHaveLength(500);
    expect(chunks[1]).toHaveLength(500);
    expect(chunks[2]).toHaveLength(201);
    expect(chunks[0]?.[0]).toBe("item-0");
    expect(chunks[2]?.[200]).toBe("item-1200");
  });

  test("a selection of 500 stays one batch", () => {
    const ids = Array.from({ length: 500 }, (_, index) => String(index));
    expect(chunkItemIds(ids)).toHaveLength(1);
  });

  test("sums counts and stock values across batches", () => {
    const merged = mergeStockCostSyncRecords([
      {
        matchedItems: 500,
        missingItems: 0,
        itemsRecosted: 400,
        itemsAlreadyInSync: 50,
        itemsWithoutBuyingPrice: 20,
        itemsWithoutStock: 30,
        batchesRecosted: 410,
        valueBefore: "1000.50",
        valueAfter: "1100.25",
      },
      {
        matchedItems: 10,
        missingItems: 1,
        itemsRecosted: 8,
        itemsAlreadyInSync: 1,
        itemsWithoutBuyingPrice: 0,
        itemsWithoutStock: 1,
        batchesRecosted: 9,
        valueBefore: 20.5,
        valueAfter: "19.75",
      },
    ]);
    expect(merged).toEqual({
      matchedItems: 510,
      missingItems: 1,
      itemsRecosted: 408,
      itemsAlreadyInSync: 51,
      itemsWithoutBuyingPrice: 20,
      itemsWithoutStock: 31,
      batchesRecosted: 419,
      valueBefore: "1021.00",
      valueAfter: "1120.00",
    });
  });

  test("an empty merge is a zero result", () => {
    expect(mergeStockCostSyncRecords([])).toMatchObject({
      itemsRecosted: 0,
      valueBefore: "0.00",
      valueAfter: "0.00",
    });
  });
});
