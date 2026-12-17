import { describe, expect, test } from "bun:test";
import { effectiveSupplierUnitCost } from "./_utils";

describe("margin cost precedence", () => {
  test("the canonical catalog buying price wins over a supplier link's old default", () => {
    expect(
      effectiveSupplierUnitCost(
        { defaultCostPrice: 80, lastCostPrice: 75 },
        100,
      ),
    ).toBe(100);
  });

  test("a supplier link is only a fallback when there is no catalog cost", () => {
    expect(
      effectiveSupplierUnitCost({ defaultCostPrice: 80, lastCostPrice: 75 }, null),
    ).toBe(80);
    expect(effectiveSupplierUnitCost({ lastCostPrice: 75 }, undefined)).toBe(
      75,
    );
    expect(effectiveSupplierUnitCost({ defaultCostPrice: 80 }, 0)).toBe(0);
  });

  test("no cost returns null", () => {
    expect(effectiveSupplierUnitCost(null, null)).toBeNull();
    expect(effectiveSupplierUnitCost({}, null)).toBeNull();
  });
});
