import { describe, expect, test } from "bun:test";

import { fullRowsCount } from "./full-rows";

describe("fullRowsCount", () => {
  test("fills whole rows nearest 24, never fewer than three rows", () => {
    expect(fullRowsCount(10, 48)).toBe(30);
    expect(fullRowsCount(9, 48)).toBe(27);
    expect(fullRowsCount(8, 48)).toBe(24);
    expect(fullRowsCount(7, 48)).toBe(21);
    expect(fullRowsCount(6, 48)).toBe(24);
    expect(fullRowsCount(5, 48)).toBe(25);
    expect(fullRowsCount(4, 48)).toBe(24);
    expect(fullRowsCount(3, 48)).toBe(24);
    expect(fullRowsCount(2, 48)).toBe(24);
  });

  test("drops an incomplete last row when there are not enough tiles", () => {
    expect(fullRowsCount(10, 27)).toBe(20);
    expect(fullRowsCount(8, 23)).toBe(16);
    expect(fullRowsCount(5, 25)).toBe(25);
  });

  test("shows everything when there is less than one row", () => {
    expect(fullRowsCount(8, 5)).toBe(5);
    expect(fullRowsCount(8, 0)).toBe(0);
  });

  test("before the grid is measured, falls back to the target", () => {
    expect(fullRowsCount(0, 48)).toBe(24);
    expect(fullRowsCount(0, 10)).toBe(10);
  });
});
