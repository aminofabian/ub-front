import { describe, expect, test } from "bun:test";

import {
  formatHistoryRange,
  historyDayMark,
  historyWindow,
  isIsoInWindow,
  orderHistoryDate,
  supplyHistoryDate,
} from "./buying-history";

/** Monday 7 December 2026, 10:00 in Nairobi (UTC+3). */
const MONDAY = new Date("2026-12-07T07:00:00Z");
/** Sunday 13 December 2026, 18:00 in Nairobi. */
const SUNDAY = new Date("2026-12-13T15:00:00Z");

describe("historyWindow", () => {
  test("today is that Nairobi day", () => {
    expect(historyWindow("today", MONDAY)).toEqual({
      from: "2026-12-07",
      to: "2026-12-07",
    });
  });

  test("yesterday is the previous Nairobi day", () => {
    expect(historyWindow("yesterday", MONDAY)).toEqual({
      from: "2026-12-06",
      to: "2026-12-06",
    });
  });

  test("last 3 days includes today", () => {
    expect(historyWindow("last3", MONDAY)).toEqual({
      from: "2026-12-05",
      to: "2026-12-07",
    });
  });

  test("this week starts Monday and stops today", () => {
    expect(historyWindow("week", MONDAY)).toEqual({
      from: "2026-12-07",
      to: "2026-12-07",
    });
    expect(historyWindow("week", SUNDAY)).toEqual({
      from: "2026-12-07",
      to: "2026-12-13",
    });
  });

  test("last 7 days is a rolling week through today", () => {
    expect(historyWindow("last7", SUNDAY)).toEqual({
      from: "2026-12-07",
      to: "2026-12-13",
    });
  });

  test("this month starts on the first", () => {
    expect(historyWindow("month", SUNDAY)).toEqual({
      from: "2026-12-01",
      to: "2026-12-13",
    });
  });
});

describe("dates", () => {
  test("an order just after midnight Nairobi is that day, not the UTC day", () => {
    expect(orderHistoryDate("2026-12-06T22:30:00Z")).toBe("2026-12-07");
  });

  test("a supply keeps its invoice date ahead of when it was typed in", () => {
    expect(
      supplyHistoryDate({
        invoiceDate: "2026-12-06",
        createdAt: "2026-12-07T08:00:00Z",
      }),
    ).toBe("2026-12-06");
  });

  test("a supply with no invoice date uses the Nairobi day it was recorded", () => {
    expect(
      supplyHistoryDate({
        invoiceDate: null,
        createdAt: "2026-12-06T22:30:00Z",
      }),
    ).toBe("2026-12-07");
  });

  test("the window is inclusive", () => {
    const window = historyWindow("last3", MONDAY);
    expect(isIsoInWindow("2026-12-05", window)).toBe(true);
    expect(isIsoInWindow("2026-12-07", window)).toBe(true);
    expect(isIsoInWindow("2026-12-04", window)).toBe(false);
  });
});

describe("historyDayMark", () => {
  test("7 December 2026 is a Monday", () => {
    expect(historyDayMark("2026-12-07")).toEqual({
      weekday: "Mon",
      day: "7",
    });
  });
});

describe("formatHistoryRange", () => {
  test("a single day names the weekday", () => {
    expect(
      formatHistoryRange({ from: "2026-12-07", to: "2026-12-07" }),
    ).toMatch(/7/);
    expect(
      formatHistoryRange({ from: "2026-12-07", to: "2026-12-07" }),
    ).toMatch(/2026/);
  });

  test("a span inside one month does not repeat the month", () => {
    expect(
      formatHistoryRange({ from: "2026-12-07", to: "2026-12-13" }),
    ).toMatch(/^7–/);
  });
});
