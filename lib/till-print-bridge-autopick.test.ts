import { describe, expect, test } from "bun:test";

import { autoPickReceiptPrinter } from "./till-print-bridge";

const p = (name: string, likelyThermal: boolean, isDefault = false) => ({
  name,
  uri: "",
  isDefault,
  likelyThermal,
});

describe("autoPickReceiptPrinter", () => {
  test("takes the only receipt printer", () => {
    expect(
      autoPickReceiptPrinter({ printers: [p("HP_LaserJet", false, true), p("Xprinter_80", true)] }),
    ).toBe("Xprinter_80");
  });

  test("never falls back to the default office printer", () => {
    expect(autoPickReceiptPrinter({ printers: [p("HP_LaserJet", false, true)] })).toBeNull();
  });

  test("asks when two receipt printers are plugged in", () => {
    expect(
      autoPickReceiptPrinter({ printers: [p("Xprinter_80", true), p("EPSON_TM_T20", true)] }),
    ).toBeNull();
  });

  test("nothing found", () => {
    expect(autoPickReceiptPrinter({ printers: [] })).toBeNull();
    expect(autoPickReceiptPrinter(null)).toBeNull();
  });
});
