import { describe, expect, it } from "bun:test";

import { buildRevenueTrend, type SalesTrendRow } from "@/lib/sales-trend";

function row(
  soldAt: string,
  lineTotal: number,
  status = "completed",
): SalesTrendRow {
  return { soldAt, lineTotal, status };
}

describe("buildRevenueTrend", () => {
  it("keeps the selected calendar days, including at the month ends", () => {
    const trend = buildRevenueTrend(
      [
        row("2026-09-16T09:59:00Z", 100),
        row("2026-09-26T14:07:00Z", 200),
        row("2026-09-26T14:10:00Z", 50),
      ],
      { hourly: false, from: "2026-09-01", to: "2026-09-30" },
    );

    expect(trend.labels).toHaveLength(30);
    expect(trend.labels[0]).toBe("09-01");
    expect(trend.labels[29]).toBe("09-30");
    expect(trend.values[15]).toBe(100);
    expect(trend.values[25]).toBe(250);
  });

  it("leaves refunded lines out of the daily total", () => {
    const trend = buildRevenueTrend(
      [
        row("2026-09-26T14:07:00Z", 200),
        row("2026-09-26T14:08:00Z", 999, "refunded"),
      ],
      { hourly: false, from: "2026-09-26", to: "2026-09-26" },
    );

    expect(trend.values).toEqual([200]);
  });

  it("buckets hourly sales on the shop clock and trims the empty edges", () => {
    const trend = buildRevenueTrend(
      [
        row("2026-09-26T09:00:00Z", 100),
        row("2026-09-26T11:00:00Z", 250),
      ],
      { hourly: true, from: "2026-09-26", to: "2026-09-26" },
    );

    expect(trend.labels[0]).toBe("11:00");
    expect(trend.labels).toContain("12:00");
    expect(trend.labels).toContain("14:00");
    expect(trend.values[trend.labels.indexOf("12:00")]).toBe(100);
    expect(trend.values[trend.labels.indexOf("14:00")]).toBe(250);
  });
});
