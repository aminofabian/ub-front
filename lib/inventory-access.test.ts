import { describe, expect, it } from "vitest";

import { APP_ROUTES } from "@/lib/config";
import {
  allowNegativeStockForSales,
  canOverrideOutOfStockSale,
  canEditStockLevels,
  canStockManagerSeeSystemStockDuringCount,
  canViewStockLevels,
  filterInventoryQuickLinksForUser,
  inventoryQuickLinksForUser,
  stockManagerActivityEnabled,
  stockManagerStockPageEnabled,
  type InventoryQuickLink,
} from "@/lib/inventory-access";
import type { BusinessRecord, MeResponse } from "@/lib/api";

const businessWithStockEdits: BusinessRecord = {
  name: "Test",
  inventory: {
    stockLevels: {
      allowStockEditForStockManager: true,
      allowStockEditForGroceryClerk: true,
    },
  },
};

const businessHideSystemStock: BusinessRecord = {
  name: "Test",
  inventory: {
    stocktake: {
      showSystemStockToStockManager: false,
    },
  },
};

const businessShowSystemStock: BusinessRecord = {
  name: "Test",
  inventory: {
    stocktake: {
      showSystemStockToStockManager: true,
    },
  },
};

describe("inventory-access", () => {
  it("grants stock manager edit when the business toggle is on", () => {
    const me: MeResponse = {
      role: { key: "stock_manager" },
      permissions: ["inventory.read"],
    };
    expect(canEditStockLevels(me, businessWithStockEdits)).toBe(true);
    expect(canViewStockLevels(me, businessWithStockEdits)).toBe(true);
  });

  it("allows stock manager edit when the toggle is unset (default on)", () => {
    const me: MeResponse = {
      role: { key: "stock_manager" },
      permissions: ["inventory.read"],
    };
    expect(canEditStockLevels(me, { name: "Test" })).toBe(true);
    expect(
      canEditStockLevels(me, {
        name: "Test",
        inventory: { stockLevels: { allowStockEditForStockManager: false } },
      }),
    ).toBe(false);
  });

  it("hides stock page for stock managers when the page toggle is off", () => {
    const me: MeResponse = {
      role: { key: "stock_manager" },
      permissions: ["inventory.read"],
    };
    const business: BusinessRecord = {
      name: "Test",
      inventory: {
        stockLevels: {
          allowStockPageForStockManager: false,
          allowStockEditForStockManager: true,
        },
      },
    };
    expect(canViewStockLevels(me, business)).toBe(false);
    expect(canEditStockLevels(me, business)).toBe(false);
  });

  it("treats unset activity and stock-page toggles as enabled", () => {
    const empty: BusinessRecord = { name: "Test" };
    expect(stockManagerActivityEnabled(empty)).toBe(true);
    expect(stockManagerStockPageEnabled(empty)).toBe(true);
  });

  it("allows selling when out of stock by default", () => {
    expect(allowNegativeStockForSales({ name: "Test" })).toBe(true);
    expect(
      allowNegativeStockForSales({
        name: "Test",
        inventory: { stockLevels: { allowNegativeStock: true } },
      }),
    ).toBe(true);
  });

  it("lets owners and admins sell one item that is out of stock", () => {
    expect(canOverrideOutOfStockSale("owner", [])).toBe(true);
    expect(canOverrideOutOfStockSale("Admin", undefined)).toBe(true);
    expect(canOverrideOutOfStockSale("cashier", [], "Administrator")).toBe(true);
    expect(canOverrideOutOfStockSale("manager", ["inventory.write"])).toBe(true);
    expect(canOverrideOutOfStockSale("cashier", ["business.manage_settings"])).toBe(
      true,
    );
    expect(canOverrideOutOfStockSale("cashier", ["sales.sell"])).toBe(false);
    expect(canOverrideOutOfStockSale("cashier", undefined)).toBe(false);
    expect(canOverrideOutOfStockSale("stock_manager", [])).toBe(false);
  });

  it("blocks selling when out of stock when the admin override is off", () => {
    expect(
      allowNegativeStockForSales({
        name: "Test",
        inventory: { stockLevels: { allowNegativeStock: false } },
      }),
    ).toBe(false);
  });

  it("grants grocery clerk read and edit when the business toggle is on", () => {
    const me: MeResponse = {
      role: { key: "grocery_clerk" },
      permissions: ["catalog.items.read"],
    };
    expect(canViewStockLevels(me, businessWithStockEdits)).toBe(true);
    expect(canEditStockLevels(me, businessWithStockEdits)).toBe(true);
  });

  it("grants grocery clerk stock access by default when the toggle is unset", () => {
    const me: MeResponse = {
      role: { key: "grocery_clerk" },
      permissions: [],
    };
    expect(canViewStockLevels(me, { name: "Test" })).toBe(true);
    expect(canEditStockLevels(me, { name: "Test" })).toBe(true);
  });

  it("hides grocery clerk stock access when the admin override is off", () => {
    const me: MeResponse = {
      role: { key: "grocery_clerk" },
      permissions: [],
    };
    const business: BusinessRecord = {
      name: "Test",
      inventory: {
        stockLevels: { allowStockEditForGroceryClerk: false },
      },
    };
    expect(canViewStockLevels(me, business)).toBe(false);
    expect(canEditStockLevels(me, business)).toBe(false);
  });

  it("hides irrelevant stock quick links for restricted roles", () => {
    const stockManager: MeResponse = {
      role: { key: "stock_manager" },
      permissions: ["inventory.read"],
    };
    const groceryClerk: MeResponse = {
      role: { key: "grocery_clerk" },
      permissions: [],
    };

    const managerLinks = inventoryQuickLinksForUser(stockManager).map(
      (link) => link.href,
    );
    expect(managerLinks).toEqual([
      APP_ROUTES.inventoryRestock,
      APP_ROUTES.inventoryMissingBarcodes,
      APP_ROUTES.inventoryStockTake,
      APP_ROUTES.inventorySupplyBatches,
      APP_ROUTES.inventoryValuation,
      APP_ROUTES.inventoryTransfers,
    ]);
    expect(managerLinks).not.toContain(APP_ROUTES.products);

    const clerkLinks = inventoryQuickLinksForUser(groceryClerk).map(
      (link) => link.href,
    );
    expect(clerkLinks).toEqual([
      APP_ROUTES.inventoryRestock,
      APP_ROUTES.inventoryStockTake,
    ]);
  });

  it("hides system stock for stock managers when the toggle is off even with approve", () => {
    const me: MeResponse = {
      role: { key: "stock_manager" },
      permissions: ["stocktake.run", "stocktake.approve"],
    };
    expect(canStockManagerSeeSystemStockDuringCount(me, businessHideSystemStock)).toBe(
      false,
    );
    expect(canStockManagerSeeSystemStockDuringCount(me, businessShowSystemStock)).toBe(
      true,
    );
  });

  it("still shows system stock to admins and other approve roles", () => {
    expect(
      canStockManagerSeeSystemStockDuringCount(
        { role: { key: "admin" }, permissions: [] },
        businessHideSystemStock,
      ),
    ).toBe(true);
    expect(
      canStockManagerSeeSystemStockDuringCount(
        { role: { key: "manager" }, permissions: ["stocktake.approve"] },
        businessHideSystemStock,
      ),
    ).toBe(true);
  });

  it("filters stock take quick links for stock managers", () => {
    const stockManager: MeResponse = {
      role: { key: "stock_manager" },
      permissions: ["inventory.read", "stocktake.approve"],
    };
    const icon = (() => null) as unknown as InventoryQuickLink["icon"];
    const filtered = filterInventoryQuickLinksForUser(stockManager, [
      {
        href: APP_ROUTES.inventoryStock,
        label: "Stock",
        desc: "On-hand",
        icon,
      },
      {
        href: APP_ROUTES.inventorySupplyBatches,
        label: "Supply batches",
        desc: "Cost layers",
        icon,
      },
      {
        href: `${APP_ROUTES.inventoryStockTake}?review=1`,
        label: "Reviews",
        desc: "Pending counts",
        icon,
      },
      {
        href: APP_ROUTES.products,
        label: "Products",
        desc: "What you sell",
        icon,
      },
    ]).map((link) => link.href);

    expect(filtered).toContain(APP_ROUTES.inventoryStock);
    expect(filtered).toContain(`${APP_ROUTES.inventoryStockTake}?review=1`);
    expect(filtered).toContain(APP_ROUTES.inventorySupplyBatches);
    expect(filtered).not.toContain(APP_ROUTES.products);
  });
});
