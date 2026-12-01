import { describe, expect, it } from "vitest";

import {
  cashierItemPrimaryLabel,
  cashierItemTitleParts,
  isPosFamilyParent,
  isPosPackageSellRow,
  isPosSellableSku,
  mergePosItemStockFromDetail,
  posAvailablePackages,
  posCartLineSuffix,
  posPackQtyNoun,
  posStockUnitLabel,
  posPackageStockHeadline,
  posSearchItemDetailLine,
  stripPosCartSkuClutter,
} from "./cashier-item-display";
import type { ItemSummaryRecord } from "./api";
import { splitShelfPriceDisplay } from "./cashier-shelf-price";

const trayRow: ItemSummaryRecord = {
  id: "tray",
  name: "Eggs",
  sku: "BC-EGGS-TRAY",
  variantName: "Tray",
  variantOfItemId: "parent",
  stockQty: 30,
  baseStockQty: 120,
  packageUnitsPerSale: 30,
  packageVariant: true,
};

describe("pos package stock", () => {
  it("shows trays from base stock, not eggs per tray", () => {
    expect(posAvailablePackages(trayRow)).toBe(4);
    expect(posSearchItemDetailLine(trayRow)).toBe("Only 4 trays left");
  });

  it("uses short unit name for tray-of-N labels", () => {
    const trayOf30: ItemSummaryRecord = {
      ...trayRow,
      variantName: "Tray of 30",
      baseStockQty: 790,
      packageUnitsPerSale: 30,
    };
    expect(posAvailablePackages(trayOf30)).toBe(26);
    expect(posSearchItemDetailLine(trayOf30)).toBe("26 trays ready");
  });

  it("infers units when API omits packageUnitsPerSale", () => {
    const stale: ItemSummaryRecord = {
      ...trayRow,
      packageUnitsPerSale: undefined,
      packageVariant: undefined,
      stockQty: 4,
      baseStockQty: 120,
    };
    expect(isPosPackageSellRow(stale)).toBe(true);
    expect(posAvailablePackages(stale)).toBe(4);
  });

  it("does not treat single-unit shared stock as a package row", () => {
    const single: ItemSummaryRecord = {
      id: "single",
      name: "Eggs",
      sku: "BC-EGGS-EGG-SINGLE",
      variantName: "Egg Single",
      variantOfItemId: "parent",
      stockQty: 120,
      packageUnitsPerSale: 1,
    };
    expect(isPosPackageSellRow(single)).toBe(false);
    expect(posSearchItemDetailLine(single)).toBe("120 available · BC-EGGS-EGG-SINGLE");
  });

  it("merges detail packaging qty into list row", () => {
    const list: ItemSummaryRecord = {
      id: "tray",
      name: "Eggs",
      sku: "BC-EGGS-TRAY",
      variantName: "Tray",
      variantOfItemId: "parent",
      stockQty: 30,
    };
    const merged = mergePosItemStockFromDetail(list, {
      packageVariant: true,
      packagingUnitQty: 30,
      stockQty: 4,
      baseStockQty: 120,
    });
    expect(posAvailablePackages(merged)).toBe(4);
  });

  it("returns null cap when oversell is allowed and stock is zero", () => {
    const zeroRow: ItemSummaryRecord = {
      ...trayRow,
      baseStockQty: 0,
      stockQty: 0,
    };
    expect(posAvailablePackages(zeroRow)).toBe(0);
    expect(posAvailablePackages(zeroRow, true)).toBeNull();
    expect(posPackageStockHeadline(zeroRow, true)).toBe("0 on hand");
  });

  it("returns null cap when oversell is allowed but partial base stock is below one package", () => {
    // e.g. Whole Pack of 45 with only 20 sticks left → 0 whole packs, but sell allowed
    const partialRow: ItemSummaryRecord = {
      id: "pack",
      name: "Rhino Kubwa",
      sku: "RHINO-PACK",
      variantName: "Whole Pack 45 Sticks",
      variantOfItemId: "parent",
      packageVariant: true,
      packageUnitsPerSale: 45,
      baseStockQty: 20,
      stockQty: 0,
    };
    expect(posAvailablePackages(partialRow)).toBe(0);
    expect(posAvailablePackages(partialRow, true)).toBeNull();
    expect(posPackageStockHeadline(partialRow, true)).toBe("0 on hand");
  });
});

describe("cashier labels", () => {
  it("treats family parents as not sellable on the till", () => {
    expect(
      isPosSellableSku({ groupLabelOnly: true }),
    ).toBe(false);
    expect(
      isPosSellableSku({ isSellable: false }),
    ).toBe(false);
    expect(
      isPosFamilyParent({ id: "p", name: "Coke", sku: "C", isSellable: false }),
    ).toBe(true);
    expect(
      isPosFamilyParent({
        id: "v",
        name: "Coke",
        sku: "C-500",
        variantOfItemId: "p",
        isSellable: true,
      }),
    ).toBe(false);
    expect(isPosSellableSku({ isSellable: true })).toBe(true);
    expect(isPosSellableSku({})).toBe(true);
  });

  it("uses live parentName when variant row still has stale family copy", () => {
    expect(
      cashierItemPrimaryLabel({
        id: "v1",
        name: "Old Coca Cola",
        sku: "COKE-500",
        variantName: "500ml",
        variantOfItemId: "parent",
        parentName: "Coca Cola",
      }),
    ).toBe("Coca Cola 500ml");
  });

  it("disambiguates variants with size or package, not full SKU", () => {
    const tray: ItemSummaryRecord = {
      id: "1",
      name: "Eggs",
      sku: "EGGS-10001-TRAY",
      variantName: "Tray",
      variantOfItemId: "p",
      packageVariant: true,
      packageUnitsPerSale: 30,
    };
    const single: ItemSummaryRecord = {
      id: "2",
      name: "Eggs",
      sku: "EGGS-10002-SINGLE",
      variantName: "Single",
      variantOfItemId: "p",
    };
    expect(cashierItemPrimaryLabel(tray)).toBe("Eggs Tray of 30");
    expect(cashierItemPrimaryLabel(single)).toBe("Eggs Single");
  });

  it("enriches weak promo and numeric names from SKU family", () => {
    expect(
      cashierItemPrimaryLabel({
        id: "t",
        name: "3 for 20",
        sku: "TOMATO-10002-3-FOR-20",
      }),
    ).toBe("Tomatoes 3 for 20");
    expect(
      cashierItemPrimaryLabel({
        id: "f",
        name: "210",
        sku: "FLOURS-10001-1KG",
      }),
    ).toBe("Flour 210 1kg");
    expect(
      cashierItemPrimaryLabel({
        id: "f2",
        name: "210 1kg",
        sku: "FLOURS-10001-1KG",
      }),
    ).toBe("Flour 210 1kg");
    expect(
      cashierItemPrimaryLabel({
        id: "f3",
        name: "210",
        sku: "X-10001-1KG",
        size: "1kg",
        categoryName: "Soap",
      }),
    ).toBe("Soap 210 1kg");
    expect(
      cashierItemPrimaryLabel({
        id: "f4",
        name: "210",
        sku: "X-9",
        size: "1kg",
      }),
    ).toBe("Item 210 1kg");
  });

  it("never appends SKU to cart suffix", () => {
    const row: ItemSummaryRecord = {
      id: "m",
      name: "Milk",
      sku: "FRESHM-10001-500ML",
      stockQty: 12,
    };
    expect(posCartLineSuffix(row)).toBe("");
    expect(
      stripPosCartSkuClutter("Brookside Milk (FRESHM-10001-500ML)"),
    ).toBe("Brookside Milk");
  });

  it("keeps price badges to amount + currency only", () => {
    expect(splitShelfPriceDisplay("1 kg 435 KES")).toEqual({
      amount: "435",
      code: "KES",
    });
    expect(splitShelfPriceDisplay("1kg / 435 KES")).toEqual({
      amount: "435",
      code: "KES",
    });
    expect(splitShelfPriceDisplay("65 KES")).toEqual({
      amount: "65",
      code: "KES",
    });
    expect(splitShelfPriceDisplay("1kg / 435")).toEqual({
      amount: "435",
      code: null,
    });
  });

  it("splits title so size/variant can stay visible when name truncates", () => {
    expect(
      cashierItemTitleParts({
        id: "o",
        name: "Omo Hand Washing Powder",
        sku: "OMO-1KG",
        size: "1kg",
      }),
    ).toEqual({ primary: "Omo Hand Washing Powder", option: "1kg" });
    expect(
      cashierItemTitleParts({
        id: "e",
        name: "Eggs",
        sku: "EGGS-TRAY",
        variantName: "Tray",
        variantOfItemId: "p",
        packageVariant: true,
        packageUnitsPerSale: 30,
      }),
    ).toEqual({ primary: "Eggs", option: "Tray of 30" });
  });

  it("does not repeat the family name on two-line POS tiles", () => {
    expect(
      cashierItemTitleParts({
        id: "m",
        name: "molped 444",
        sku: "MOLPED-444",
        variantName: "molped 444",
        variantOfItemId: "parent",
        parentName: "molped",
      }),
    ).toEqual({ primary: "molped", option: "444" });
    expect(
      cashierItemPrimaryLabel({
        id: "m",
        name: "molped 444",
        sku: "MOLPED-444",
        variantName: "molped 444",
        variantOfItemId: "parent",
        parentName: "molped",
      }),
    ).toBe("molped 444");
  });

  it("keeps coded inventory names exact on POS tiles", () => {
    const row: ItemSummaryRecord = {
      id: "hook",
      name: "BL CVD-12",
      sku: "CVDBR-12",
      categoryName: "DRY HOOKS BR",
    };
    expect(cashierItemPrimaryLabel(row)).toBe("BL CVD-12");
    expect(cashierItemTitleParts(row)).toEqual({
      primary: "BL CVD-12",
      option: null,
    });
  });
});

describe("pack units on the till", () => {
  const tray: ItemSummaryRecord = {
    id: "t",
    name: "Eggs",
    sku: "EGG-T",
    variantName: "Tray",
    variantOfItemId: "eggs",
    packageVariant: true,
    packageUnitsPerSale: 30,
    baseStockQty: 780,
  };
  const single: ItemSummaryRecord = {
    id: "s",
    name: "Eggs",
    sku: "EGG-S",
    variantName: "Single",
    variantOfItemId: "eggs",
    packageVariant: true,
    packageUnitsPerSale: 1,
    baseStockQty: 120,
  };

  it("labels a cart line with what one pack holds, never stock left", () => {
    expect(posCartLineSuffix(tray)).toBe(" (30 pcs)");
    expect(posCartLineSuffix({ ...tray, variantName: "Tray of 30" })).toBe("");
    expect(posCartLineSuffix(single)).toBe("");
  });

  it("counts a one-unit Single in pieces, not packs", () => {
    expect(posStockUnitLabel(tray, 26)).toBe("trays");
    expect(posStockUnitLabel(single, 120)).toBe("pcs");
    expect(posPackQtyNoun(tray)).toBe("tray");
    expect(posPackQtyNoun(single)).toBeNull();
  });
});
