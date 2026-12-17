import { describe, expect, test } from "bun:test";

import {
  formatOrderQty,
  packSizeOf,
  packUnitName,
  packsIn,
  pluralUnitName,
  qtyFromPacks,
} from "./digest-format";

describe("restock digest packs", () => {
  test("only a pack that holds more than one single is a pack", () => {
    expect(packSizeOf({ packSize: 12 })).toBe(12);
    expect(packSizeOf({ packSize: "24" })).toBe(24);
    expect(packSizeOf({ packSize: null })).toBe(0);
    expect(packSizeOf({ packSize: 1 })).toBe(0);
    expect(packSizeOf({ packSize: 0 })).toBe(0);
    expect(packSizeOf({ packSize: 0.5 })).toBe(0);
    expect(packSizeOf({})).toBe(0);
  });

  test("packs and singles convert without floating-point fuzz", () => {
    expect(qtyFromPacks(2, 12)).toBe(24);
    expect(qtyFromPacks(1.5, 12)).toBe(18);
    expect(qtyFromPacks(0.3, 12)).toBe(3.6);
    expect(packsIn(48, 12)).toBe(4);
    expect(packsIn(18, 12)).toBe(1.5);
    expect(packsIn(3.6, 12)).toBe(0.3);
    expect(qtyFromPacks(7, 0)).toBe(7);
    expect(packsIn(7, 0)).toBe(7);
  });

  test("the shop's pack word is pluralised simply, with a safe fallback", () => {
    expect(packUnitName(" crate ")).toBe("crate");
    expect(packUnitName("")).toBe("pack");
    expect(packUnitName(null)).toBe("pack");
    expect(pluralUnitName("crate")).toBe("crates");
    expect(pluralUnitName("box")).toBe("boxes");
    expect(pluralUnitName("tray")).toBe("trays");
    expect(pluralUnitName("bale")).toBe("bales");
    expect(pluralUnitName("pack")).toBe("packs");
  });

  test("quantities read in the pack the supplier sells", () => {
    expect(formatOrderQty(24, 12, "crate")).toBe("2 crates");
    expect(formatOrderQty(12, 12, "crate")).toBe("1 crate");
    expect(formatOrderQty(18, 12, "crate")).toBe("1.5 crates");
    expect(formatOrderQty(24, 12, "tray")).toBe("2 trays");
    expect(formatOrderQty(24, 12, null)).toBe("2 packs");
    expect(formatOrderQty(10, 0, "crate")).toBe("10 singles");
    expect(formatOrderQty(1, 0, "crate")).toBe("1 single");
  });
});
