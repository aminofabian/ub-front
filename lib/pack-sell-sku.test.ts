import { describe, expect, it } from "vitest";

import {
  isMultiUnitPackSku,
  isPackSellSku,
  packSkuContentsLabel,
} from "./pack-sell-sku";

describe("isPackSellSku", () => {
  it("treats packageVariant as a pack", () => {
    expect(isPackSellSku({ packageVariant: true })).toBe(true);
  });

  it("treats unstocked child with units as a pack", () => {
    expect(
      isPackSellSku({
        variantOfItemId: "parent",
        packageUnitsPerSale: 30,
        isStocked: false,
      }),
    ).toBe(true);
  });

  it("treats multi-unit child as a pack even when stocked", () => {
    expect(
      isPackSellSku({
        variantOfItemId: "parent",
        packageUnitsPerSale: 30,
        isStocked: true,
      }),
    ).toBe(true);
  });

  it("does not treat a plain option variant as a pack", () => {
    expect(
      isPackSellSku({
        variantOfItemId: "parent",
        packageUnitsPerSale: 1,
        isStocked: true,
      }),
    ).toBe(false);
  });

  it("does not treat a standalone SKU as a pack", () => {
    expect(isPackSellSku({ packageVariant: false })).toBe(false);
  });
});

describe("packSkuContentsLabel", () => {
  it("spells out what one pack holds", () => {
    expect(
      packSkuContentsLabel({
        packageVariant: true,
        variantOfItemId: "eggs",
        variantName: "Tray",
        packageUnitsPerSale: 30,
      }),
    ).toBe("1 tray = 30 pcs");
  });

  it("is null for singles and plain products", () => {
    expect(
      packSkuContentsLabel({
        variantOfItemId: "eggs",
        variantName: "Single",
        packageUnitsPerSale: 1,
        isStocked: true,
      }),
    ).toBeNull();
    expect(packSkuContentsLabel({ packageVariant: false })).toBeNull();
  });

  it("still names the unit when the size is unknown", () => {
    expect(
      packSkuContentsLabel({ packageVariant: true, variantName: "Crate" }),
    ).toBe("Counted in crates");
  });
});

describe("isMultiUnitPackSku", () => {
  it("is true for a tray of 30 and for a pack of unknown size", () => {
    expect(
      isMultiUnitPackSku({ packageVariant: true, packageUnitsPerSale: 30 }),
    ).toBe(true);
    expect(isMultiUnitPackSku({ packageVariant: true })).toBe(true);
  });

  it("is false for a Single stored as a one-unit package variant", () => {
    expect(
      isMultiUnitPackSku({ packageVariant: true, packageUnitsPerSale: 1 }),
    ).toBe(false);
    expect(
      packSkuContentsLabel({
        packageVariant: true,
        variantName: "Single",
        packageUnitsPerSale: 1,
      }),
    ).toBeNull();
  });
});
