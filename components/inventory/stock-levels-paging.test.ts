import { describe, expect, it } from "bun:test";

import { sentinelIsNearEnd, stockPageHasMore } from "./stock-levels-paging";

describe("stockPageHasMore", () => {
  it("loads the next page while the total is larger than what this page covers", () => {
    expect(
      stockPageHasMore({
        page: 0,
        pageSize: 50,
        totalElements: 120,
        contentLength: 50,
        last: true,
      }),
    ).toBe(true);
    expect(
      stockPageHasMore({
        page: 1,
        pageSize: 50,
        totalElements: 120,
        contentLength: 50,
        last: false,
      }),
    ).toBe(true);
  });

  it("stops on the page that covers the total", () => {
    expect(
      stockPageHasMore({
        page: 2,
        pageSize: 50,
        totalElements: 120,
        contentLength: 20,
        last: false,
      }),
    ).toBe(false);
    expect(
      stockPageHasMore({
        page: 1,
        pageSize: 50,
        totalElements: 100,
        contentLength: 50,
        last: false,
      }),
    ).toBe(false);
  });

  it("falls back to last when the total is missing", () => {
    expect(
      stockPageHasMore({
        page: 0,
        pageSize: 50,
        totalElements: 0,
        contentLength: 50,
        last: false,
      }),
    ).toBe(true);
    expect(
      stockPageHasMore({
        page: 0,
        pageSize: 50,
        totalElements: 0,
        contentLength: 50,
        last: true,
      }),
    ).toBe(false);
  });
});

describe("sentinelIsNearEnd", () => {
  it("is near when the sentinel is inside the scrollport or just below it", () => {
    expect(sentinelIsNearEnd(400, 800)).toBe(true);
    expect(sentinelIsNearEnd(800 + 640, 800)).toBe(true);
    expect(sentinelIsNearEnd(800 + 641, 800)).toBe(false);
  });
});
