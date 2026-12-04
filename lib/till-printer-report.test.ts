import { describe, expect, it } from "bun:test";

import {
  REPORT_REPEAT_MS,
  printerConnectionOf,
  printerReportKey,
  shouldSendPrinterReport,
} from "@/lib/till-printer-report";

const printed = {
  outcome: "printed" as const,
  connection: "system" as const,
  printerName: "XP-80",
};

describe("shouldSendPrinterReport", () => {
  it("sends the first report", () => {
    expect(shouldSendPrinterReport(null, printed, 1_000)).toBe(true);
  });

  it("skips the same state within the hour", () => {
    const last = { key: printerReportKey(printed), at: 1_000 };
    expect(shouldSendPrinterReport(last, printed, 1_000 + REPORT_REPEAT_MS - 1)).toBe(false);
  });

  it("repeats the same state after an hour", () => {
    const last = { key: printerReportKey(printed), at: 1_000 };
    expect(shouldSendPrinterReport(last, printed, 1_000 + REPORT_REPEAT_MS)).toBe(true);
  });

  it("sends at once when the outcome changes", () => {
    const last = { key: printerReportKey(printed), at: 1_000 };
    expect(
      shouldSendPrinterReport(last, { ...printed, outcome: "failed" }, 1_001),
    ).toBe(true);
  });

  it("sends at once when the printer changes", () => {
    const last = { key: printerReportKey(printed), at: 1_000 };
    expect(
      shouldSendPrinterReport(last, { ...printed, printerName: "EPSON TM-T20" }, 1_001),
    ).toBe(true);
  });

  it("sends at once when a network printer's port changes", () => {
    const net = { outcome: "printed" as const, connection: "network" as const, printerPort: 9100 };
    const last = { key: printerReportKey(net), at: 1_000 };
    expect(shouldSendPrinterReport(last, { ...net, printerPort: 9101 }, 1_001)).toBe(true);
    expect(shouldSendPrinterReport(last, net, 1_001)).toBe(false);
  });

  it("ignores a stray port when the printer is not on the network", () => {
    expect(printerReportKey({ ...printed, printerPort: 9100 })).toBe(printerReportKey(printed));
  });

  it("ignores a stray printer name when there is no printer", () => {
    expect(
      printerReportKey({ outcome: "no_printer", connection: "none", printerName: "x" }),
    ).toBe(printerReportKey({ outcome: "no_printer", connection: "none" }));
  });
});

describe("printerConnectionOf", () => {
  it("prefers the OS queue", () => {
    expect(printerConnectionOf({ cupsName: " XP-80 ", host: "192.168.1.50" })).toEqual({
      connection: "system",
      printerName: "XP-80",
      printerPort: null,
    });
  });

  it("reports a network printer's port without its address", () => {
    expect(printerConnectionOf({ host: "192.168.1.50", port: 9101 })).toEqual({
      connection: "network",
      printerName: null,
      printerPort: 9101,
    });
  });

  it("falls back to 9100 like the bridge client", () => {
    for (const port of [undefined, null, 0, -1, 70000, 91.5]) {
      expect(printerConnectionOf({ host: "10.0.0.2", port }).printerPort).toBe(9100);
    }
  });

  it("reports none when nothing is set", () => {
    expect(printerConnectionOf({})).toEqual({
      connection: "none",
      printerName: null,
      printerPort: null,
    });
  });
});
