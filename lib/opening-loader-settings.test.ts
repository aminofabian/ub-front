import { describe, expect, it } from "bun:test";

import {
  OPENING_LOADER_FLAG,
  OPENING_LOADER_NAMED_FLAG,
  deepenHex,
  isOpeningLoaderEnabled,
  isOpeningLoaderNamed,
  openingAwningColor,
  openingSignName,
  openingStatusLine,
  shopMayBrandOpeningLoader,
  type OpeningSignBilling,
} from "@/lib/opening-loader-settings";

describe("isOpeningLoaderEnabled", () => {
  it("is on when the tenant has no settings yet", () => {
    expect(isOpeningLoaderEnabled(undefined)).toBe(true);
    expect(isOpeningLoaderEnabled(null)).toBe(true);
    expect(isOpeningLoaderEnabled({})).toBe(true);
  });

  it("stays on for unrelated flags", () => {
    expect(isOpeningLoaderEnabled({ "pos.cashier_drawout": false })).toBe(true);
  });

  it("is off only when the tenant switched it off", () => {
    expect(isOpeningLoaderEnabled({ [OPENING_LOADER_FLAG]: false })).toBe(false);
  });

  it("is on when the tenant switched it back on", () => {
    expect(isOpeningLoaderEnabled({ [OPENING_LOADER_FLAG]: true })).toBe(true);
  });
});

describe("isOpeningLoaderNamed", () => {
  it("is off until the shop asks for its own name", () => {
    expect(isOpeningLoaderNamed(undefined)).toBe(false);
    expect(isOpeningLoaderNamed({})).toBe(false);
    expect(isOpeningLoaderNamed({ [OPENING_LOADER_NAMED_FLAG]: true })).toBe(true);
  });
});

const paid: OpeningSignBilling = {
  status: "ACTIVE",
  tier: "starter",
  currentPeriodEnd: "2026-12-01T00:00:00Z",
  amountDueKes: 300,
  billingEnabled: true,
};

describe("shopMayBrandOpeningLoader", () => {
  it("lets a shop with a paid period change the sign", () => {
    expect(shopMayBrandOpeningLoader(paid)).toBe(true);
  });

  it("keeps the sign through grace", () => {
    expect(
      shopMayBrandOpeningLoader({ ...paid, status: "GRACE", currentPeriodEnd: null }),
    ).toBe(true);
  });

  it("refuses a shop that has not paid yet", () => {
    expect(shopMayBrandOpeningLoader({ ...paid, currentPeriodEnd: null })).toBe(false);
    expect(shopMayBrandOpeningLoader({ ...paid, status: "SUSPENDED" })).toBe(false);
    expect(shopMayBrandOpeningLoader({ ...paid, tier: "free", amountDueKes: 0 })).toBe(false);
    expect(shopMayBrandOpeningLoader(null)).toBe(false);
  });

  it("leaves the sign with the shop when billing is switched off", () => {
    expect(
      shopMayBrandOpeningLoader({
        ...paid,
        billingEnabled: false,
        currentPeriodEnd: null,
        amountDueKes: 0,
        tier: "free",
      }),
    ).toBe(true);
  });
});

describe("the words on the sign", () => {
  it("keeps a shop name and drops a blank one", () => {
    expect(openingSignName("  Palmart  ")).toBe("Palmart");
    expect(openingSignName("   ")).toBeNull();
  });

  it("says the shop's name when it fits on one line", () => {
    expect(openingStatusLine("Palmart")).toBe("Opening Palmart");
    expect(openingStatusLine("Mama Njeri General Provision Store")).toBe(
      "Opening the shop",
    );
    expect(openingStatusLine(null)).toBe("Opening the shop");
  });

  it("accepts a plain brand hex and darkens it for the frame", () => {
    expect(openingAwningColor("#1D4B3B")).toBe("#1D4B3B");
    expect(openingAwningColor("green")).toBeNull();
    expect(deepenHex("#ffffff")).toBe("#8c8c8c");
  });
});
