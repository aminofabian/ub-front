import { describe, expect, it } from "bun:test";

import type { SaPrinterSummary } from "@/lib/super-admin-api";

import { printerStatusOf } from "./printer-status";

const NOW = Date.parse("2026-11-30T12:00:00Z");

function summary(patch: Partial<SaPrinterSummary>): SaPrinterSummary {
  return {
    businessId: "b1",
    tills: 0,
    printing: 0,
    failing: 0,
    configured: 0,
    noPrinter: 0,
    lastPrintedAt: null,
    desktopInstalls: 0,
    desktopWithPrinter: 0,
    ...patch,
  };
}

describe("printerStatusOf", () => {
  it("says so when nothing was reported", () => {
    expect(printerStatusOf(undefined, NOW)).toMatchObject({ label: "No reports", tone: "muted" });
  });

  it("shows when a till last printed", () => {
    const s = summary({ tills: 1, printing: 1, lastPrintedAt: "2026-11-28T12:00:00Z" });
    expect(printerStatusOf(s, NOW)).toMatchObject({ label: "Printing · 2d ago", tone: "ok" });
  });

  it("puts a failing till first", () => {
    expect(printerStatusOf(summary({ tills: 2, failing: 2 }), NOW)).toMatchObject({
      label: "Failing on 2 tills",
      tone: "attention",
    });
    expect(printerStatusOf(summary({ tills: 2, printing: 1, failing: 1 }), NOW)).toMatchObject({
      label: "Printing · 1 failing",
      tone: "attention",
    });
  });

  it("distinguishes set up from printing", () => {
    expect(printerStatusOf(summary({ tills: 1, configured: 1 }), NOW).label).toBe(
      "Set up, not printed yet",
    );
  });

  it("counts a desktop install with a printer", () => {
    expect(
      printerStatusOf(summary({ desktopInstalls: 1, desktopWithPrinter: 1 }), NOW).label,
    ).toBe("Desktop printer set");
  });

  it("says no printer when tills report none", () => {
    expect(printerStatusOf(summary({ tills: 1, noPrinter: 1 }), NOW)).toMatchObject({
      label: "No printer",
      tone: "muted",
    });
  });

  it("lists every count in the hover text", () => {
    const s = summary({ tills: 3, printing: 1, failing: 1, noPrinter: 1, desktopInstalls: 1 });
    expect(printerStatusOf(s, NOW).title).toBe(
      "3 web tills: 1 printing, 1 failing, 0 set up, 1 without a printer. 1 desktop install: 0 with a printer",
    );
  });
});
