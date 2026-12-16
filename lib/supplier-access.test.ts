import { describe, expect, it } from "bun:test";

import type { BusinessRecord, MeResponse } from "@/lib/api";
import {
  canGenerateSupplierOrders,
  canLinkSupplierProducts,
  canWriteSuppliers,
} from "@/lib/supplier-access";

function me(roleKey: string, permissions: string[] = []): MeResponse {
  return {
    role: { key: roleKey },
    permissions,
  } as MeResponse;
}

function business(suppliers: {
  allowSupplierWriteForStockManager?: boolean;
  allowSupplierWriteForCashier?: boolean;
  allowLinkProductsForStockManager?: boolean;
  allowLinkProductsForCashier?: boolean;
  allowSupplierOrderGenerationForCashier?: boolean;
}): BusinessRecord {
  return {
    name: "Shop",
    inventory: { suppliers },
  };
}

describe("canWriteSuppliers", () => {
  it("allows role permission without toggles", () => {
    expect(
      canWriteSuppliers(me("cashier", ["suppliers.write"]), business({})),
    ).toBe(true);
  });

  it("allows stock manager when toggle enabled", () => {
    expect(
      canWriteSuppliers(
        me("stock_manager"),
        business({ allowSupplierWriteForStockManager: true }),
      ),
    ).toBe(true);
  });

  it("denies stock manager when toggle off", () => {
    expect(canWriteSuppliers(me("stock_manager"), business({}))).toBe(false);
  });

  it("allows cashier when toggle enabled", () => {
    expect(
      canWriteSuppliers(
        me("cashier"),
        business({ allowSupplierWriteForCashier: true }),
      ),
    ).toBe(true);
  });
});

describe("canGenerateSupplierOrders", () => {
  it("allows the purchase-order write permission without any toggle", () => {
    expect(
      canGenerateSupplierOrders(
        me("manager", ["purchasing.path_a.write"]),
        business({}),
      ),
    ).toBe(true);
  });

  it("denies a cashier when the toggle is off", () => {
    expect(canGenerateSupplierOrders(me("cashier"), business({}))).toBe(false);
  });

  it("allows a cashier when the owner enabled the toggle", () => {
    expect(
      canGenerateSupplierOrders(
        me("cashier"),
        business({ allowSupplierOrderGenerationForCashier: true }),
      ),
    ).toBe(true);
  });

  it("also covers butcher cashiers", () => {
    expect(
      canGenerateSupplierOrders(
        me("butcher_cashier"),
        business({ allowSupplierOrderGenerationForCashier: true }),
      ),
    ).toBe(true);
  });

  it("does not hand the feature to other floor roles", () => {
    expect(
      canGenerateSupplierOrders(
        me("stock_manager"),
        business({ allowSupplierOrderGenerationForCashier: true }),
      ),
    ).toBe(false);
  });
});

describe("canLinkSupplierProducts", () => {
  it("allows link when stock manager toggle enabled", () => {
    expect(
      canLinkSupplierProducts(
        me("stock_manager"),
        business({ allowLinkProductsForStockManager: true }),
      ),
    ).toBe(true);
  });

  it("treats butcher_cashier like cashier", () => {
    expect(
      canLinkSupplierProducts(
        me("butcher_cashier"),
        business({ allowLinkProductsForCashier: true }),
      ),
    ).toBe(true);
  });
});
