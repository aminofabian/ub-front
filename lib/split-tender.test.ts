import { describe, expect, it } from "vitest";

import { settleSplitTender } from "@/lib/split-tender";

describe("settleSplitTender", () => {
  it("gives back the notes that exceed the cash share", () => {
    const settled = settleSplitTender({
      total: 1000,
      wallet: 0,
      cash: 1000,
      mpesa: 400,
    });

    expect(settled.cashApplied).toBe(600);
    expect(settled.change).toBe(400);
    expect(settled.tab).toBe(0);
    expect(settled.overBy).toBe(0);
  });

  it("keeps an exact cash share as no change", () => {
    const settled = settleSplitTender({
      total: 850,
      wallet: 50,
      cash: 300,
      mpesa: 500,
    });

    expect(settled.cashApplied).toBe(300);
    expect(settled.change).toBe(0);
    expect(settled.tab).toBe(0);
  });

  it("leaves a short cash tender on the tab", () => {
    const settled = settleSplitTender({
      total: 1000,
      wallet: 0,
      cash: 200,
      mpesa: 400,
    });

    expect(settled.cashApplied).toBe(200);
    expect(settled.change).toBe(0);
    expect(settled.tab).toBe(400);
  });

  it("does not treat an M-Pesa overpay as cash change", () => {
    const settled = settleSplitTender({
      total: 1000,
      wallet: 200,
      cash: 500,
      mpesa: 900,
    });

    expect(settled.change).toBe(0);
    expect(settled.cashApplied).toBe(0);
    expect(settled.overBy).toBe(600);
  });

  it("does not call spare cash change when the bill is already covered", () => {
    const settled = settleSplitTender({
      total: 400,
      wallet: 0,
      cash: 200,
      mpesa: 400,
    });

    expect(settled.change).toBe(0);
    expect(settled.overBy).toBe(200);
  });

  it("keeps a typed tab share and the unpaid cash remainder on the tab", () => {
    const settled = settleSplitTender({
      total: 1000,
      wallet: 0,
      cash: 200,
      mpesa: 300,
      tab: 100,
    });

    expect(settled.cashApplied).toBe(200);
    expect(settled.mpesa).toBe(300);
    expect(settled.tab).toBe(500);
    expect(settled.change).toBe(0);
    expect(settled.overBy).toBe(0);
  });

  it("covers the bill with cash, M-Pesa, and a typed tab share", () => {
    const settled = settleSplitTender({
      total: 1000,
      wallet: 0,
      cash: 200,
      mpesa: 300,
      tab: 500,
    });

    expect(settled.cashApplied).toBe(200);
    expect(settled.tab).toBe(500);
    expect(settled.change).toBe(0);
    expect(settled.overBy).toBe(0);
  });

  it("does not treat a tab overpay as cash change", () => {
    const settled = settleSplitTender({
      total: 400,
      wallet: 0,
      cash: 0,
      mpesa: 100,
      tab: 400,
    });

    expect(settled.change).toBe(0);
    expect(settled.overBy).toBe(100);
    expect(settled.tab).toBe(400);
  });
});
