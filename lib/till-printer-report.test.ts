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
    });
  });

  it("reports a network printer without its address", () => {
    expect(printerConnectionOf({ host: "192.168.1.50" })).toEqual({
      connection: "network",
      printerName: null,
    });
  });

  it("reports none when nothing is set", () => {
    expect(printerConnectionOf({})).toEqual({ connection: "none", printerName: null });
  });
});
