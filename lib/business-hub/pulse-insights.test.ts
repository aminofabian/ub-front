import { describe, expect, it } from "bun:test";

import {
  averageTicket,
  buildChartCaption,
  buildMoneyStory,
  buildPulseHeadline,
  chartWindowStats,
  inclusiveDayCount,
  marginPct,
  paymentTenderTotals,
  typicalRevenueThroughHour,
} from "./pulse-insights";

describe("chartWindowStats", () => {
  it("finds total, average, best day, and active days", () => {
    const stats = chartWindowStats([
      { day: "2026-07-12", value: 0, label: "12 Jul" },
      { day: "2026-07-13", value: 100, label: "13 Jul" },
      { day: "2026-07-14", value: 300, label: "14 Jul" },
    ]);
    expect(stats.total).toBe(400);
    expect(stats.average).toBeCloseTo(400 / 3);
    expect(stats.best?.day).toBe("2026-07-14");
    expect(stats.activeDays).toBe(2);
  });
});

describe("buildPulseHeadline", () => {
  it("explains an empty till", () => {
    expect(
      buildPulseHeadline({
        period: "today",
        revenue: 0,
        prevRevenue: 0,
        orders: 0,
        chartPoints: [],
        salesEmpty: true,
      }),
    ).toMatch(/Quiet/);
  });

  it("combines trend and order count", () => {
    const line = buildPulseHeadline({
      period: "today",
      revenue: 200,
      prevRevenue: 100,
      orders: 4,
      chartPoints: [
        { day: "2026-07-17", value: 50, label: "17 Jul" },
        { day: "2026-07-18", value: 200, label: "18 Jul" },
      ],
      salesEmpty: false,
    });
    expect(line).toContain("+100.0%");
    expect(line).toContain("4 sales");
  });
});

describe("buildChartCaption", () => {
  it("summarizes a live window", () => {
    const caption = buildChartCaption({
      period: "week",
      points: [
        { day: "2026-07-12", value: 100, label: "12 Jul" },
        { day: "2026-07-13", value: 0, label: "13 Jul" },
      ],
    });
    expect(caption).toContain("Window");
    expect(caption).toContain("best 12 Jul");
  });
});

describe("buildMoneyStory", () => {
  it("names the strongest finished day while today is still open", () => {
    expect(
      buildMoneyStory({
        openDay: true,
        bestLabel: "3 Dec",
        bestAmount: "Ksh 32,106",
        bestIsLatest: false,
      }),
    ).toBe(
      "Today's sales are still building. The strongest day in this window was 3 Dec, Ksh 32,106.",
    );
  });

  it("does not scold an open day that is already ahead", () => {
    expect(
      buildMoneyStory({
        openDay: true,
        bestLabel: "14 Dec",
        bestAmount: "Ksh 40,000",
        bestIsLatest: true,
      }),
    ).toMatch(/still building/);
  });

  it("names the strongest day once the window is closed", () => {
    expect(
      buildMoneyStory({
        openDay: false,
        bestLabel: "3 Dec",
        bestAmount: "Ksh 32,106",
        bestIsLatest: false,
      }),
    ).toBe("The strongest day in this window was 3 Dec, Ksh 32,106.");
  });
});

describe("typicalRevenueThroughHour", () => {
  it("averages takings through the current hour across finished days", () => {
    const typical = typicalRevenueThroughHour(
      [
        { hour: 8, revenue: 11000 },
        { hour: 9, revenue: 22000 },
        { hour: 10, revenue: 33000 },
        { hour: 11, revenue: 44000 },
        { hour: 15, revenue: 90000 },
      ],
      11,
      11,
    );
    expect(typical).toBeCloseTo((11000 + 22000 + 33000 + 44000) / 11);
  });

  it("returns null when nothing has been sold by that hour", () => {
    expect(
      typicalRevenueThroughHour([{ hour: 14, revenue: 5000 }], 5, 10),
    ).toBeNull();
    expect(inclusiveDayCount("2026-12-03", "2026-12-13")).toBe(11);
  });
});

describe("averageTicket / marginPct", () => {
  it("computes ticket and margin safely", () => {
    expect(averageTicket(1000, 4)).toBe(250);
    expect(averageTicket(1000, 0)).toBeNull();
    expect(marginPct(200, 50)).toBe(25);
    expect(marginPct(200, 50, "30")).toBe(30);
  });
});

describe("paymentTenderTotals", () => {
  it("sums cash, mpesa, and credit amounts and transaction counts", () => {
    expect(
      paymentTenderTotals([
        { method: "cash", totalAmount: 1200, transactionCount: 3 },
        { method: "mpesa_manual", totalAmount: 800, transactionCount: 2 },
        { method: "customer_credit", totalAmount: 500, transactionCount: 1 },
      ]),
    ).toEqual({
      cash: { amount: 1200, count: 3 },
      mpesa: { amount: 800, count: 2 },
      credit: { amount: 500, count: 1 },
    });
  });

  it("defaults counts to zero when the breakdown omits them", () => {
    expect(
      paymentTenderTotals([{ method: "cash", totalAmount: 1200 }]),
    ).toEqual({
      cash: { amount: 1200, count: 0 },
      mpesa: { amount: 0, count: 0 },
      credit: { amount: 0, count: 0 },
    });
  });
});
