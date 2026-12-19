import { describe, expect, it } from "vitest";

import type { BusinessRecord, MeResponse } from "@/lib/api";
import {
  canRecordTillSpoils,
  cashierSpoilUnitCost,
  cashierSpoilsEnabled,
} from "@/lib/cashier-spoils";

const cashier: MeResponse = {
  role: { key: "cashier" },
  permissions: [],
};

const owner: MeResponse = {
  role: { key: "owner" },
  permissions: ["inventory.write"],
};

const viewer: MeResponse = {
  role: { key: "viewer" },
  permissions: ["inventory.read"],
};

const palmar: BusinessRecord = { name: "Palmart" };

describe("cashier spoils access", () => {
  it("defaults the cashier spoils slip on when the setting is unset", () => {
    expect(cashierSpoilsEnabled(palmar)).toBe(true);
    expect(canRecordTillSpoils(cashier, palmar)).toBe(true);
  });

  it("hides the slip from cashiers when the owner switch is off", () => {
    const business: BusinessRecord = {
      name: "Palmart",
      inventory: { stockLevels: { allowSpoilsForCashier: false } },
    };
    expect(cashierSpoilsEnabled(business)).toBe(false);
    expect(canRecordTillSpoils(cashier, business)).toBe(false);
  });

  it("lets a butcher cashier record spoils under the same switch", () => {
    const butcherCashier: MeResponse = {
      role: { key: "butcher_cashier" },
      permissions: [],
    };
    expect(canRecordTillSpoils(butcherCashier, palmar)).toBe(true);
    expect(
      canRecordTillSpoils(butcherCashier, {
        name: "Palmart",
        inventory: { stockLevels: { allowSpoilsForCashier: false } },
      }),
    ).toBe(false);
  });

  it("keeps the tool for inventory writers even when the cashier switch is off", () => {
    const business: BusinessRecord = {
      name: "Palmart",
      inventory: { stockLevels: { allowSpoilsForCashier: false } },
    };
    expect(canRecordTillSpoils(owner, business)).toBe(true);
    expect(canRecordTillSpoils(viewer, business)).toBe(false);
  });

  it("mirrors the grocery spoils switch for grocery roles on the till", () => {
    const clerk: MeResponse = {
      role: { key: "grocery_clerk" },
      permissions: [],
    };
    expect(canRecordTillSpoils(clerk, palmar)).toBe(true);
    expect(
      canRecordTillSpoils(clerk, {
        name: "Palmart",
        inventory: { stockLevels: { allowSpoilsForGroceryClerk: false } },
      }),
    ).toBe(false);
  });
});

describe("cashier spoil unit cost", () => {
  it("prefers the buying price", () => {
    expect(cashierSpoilUnitCost({ buyingPrice: 42, sellingPrice: 60 })).toBe(42);
  });

  it("falls back to the shelf price, then a token amount", () => {
    expect(cashierSpoilUnitCost({ buyingPrice: null, sellingPrice: 60 })).toBe(60);
    expect(cashierSpoilUnitCost({ buyingPrice: 0, sellingPrice: 0 })).toBe(0.01);
  });
});
