import { describe, expect, test } from "bun:test";

import { APP_ROUTES } from "@/lib/config";

import {
  buildFindEntries,
  parseRecentPages,
  pushRecentPage,
  RECENT_PAGES_LIMIT,
  recentPagesKey,
  searchFindEntries,
} from "./find";
import { NAV_SECTIONS } from "./sections";

// A retail shop's sidebar: the business-type sections (clinic, pharmacy, …) are filtered out by the
// shell before search ever sees them.
const VERTICAL_SECTIONS = ["supplier", "services", "restaurant", "front-desk", "pharmacy", "clinic"];
const RETAIL_SECTIONS = NAV_SECTIONS.filter((section) => !VERTICAL_SECTIONS.includes(section.id));
const entries = buildFindEntries(RETAIL_SECTIONS, [
  { label: "New supplier", href: `${APP_ROUTES.suppliers}?new=1`, hint: "Add who you buy from" },
  { label: "Support", hint: "Ask for help" },
]);
const first = (query: string) => searchFindEntries(entries, query)[0];

describe("buildFindEntries", () => {
  test("lists every sidebar page once, then actions that have an address", () => {
    const pages = entries.filter((entry) => entry.kind === "page");
    const hrefs = new Set(RETAIL_SECTIONS.flatMap((section) => section.items.map((item) => item.href)));
    expect(pages.length).toBe(hrefs.size);
    expect(entries.filter((entry) => entry.kind === "action").map((entry) => entry.label)).toEqual([
      "New supplier",
    ]);
  });

  test("only what it is given: a page the caller filtered out is never found", () => {
    const only = buildFindEntries([{ title: "Money", items: [{ href: APP_ROUTES.expenses, label: "Expenses & profit" }] }]);
    expect(searchFindEntries(only, "payroll")).toEqual([]);
  });
});

describe("searchFindEntries", () => {
  test("finds a page by the start of its name", () => {
    expect(first("tak")?.href).toBe(APP_ROUTES.paymentsDayLedger);
    expect(first("receipts")?.href).toBe(APP_ROUTES.salesTransactions);
  });

  test("old names still find the renamed page", () => {
    expect(first("ledger")?.href).toBe(APP_ROUTES.paymentsDayLedger);
    expect(first("users")?.href).toBe(APP_ROUTES.users);
    expect(first("analytics")?.href).toBe(APP_ROUTES.analytics);
    expect(first("config")?.href).toBe(APP_ROUTES.businessConfiguration);
  });

  test("everyday words find the page", () => {
    expect(first("mpesa")?.href).toBe(APP_ROUTES.paymentsSettings);
    expect(first("refund")?.href).toBe(APP_ROUTES.salesTransactions);
    expect(first("kra")?.href).toBeDefined();
  });

  test("every word must match", () => {
    expect(searchFindEntries(entries, "stock value").map((entry) => entry.href)[0]).toBe(
      APP_ROUTES.inventoryValuation,
    );
    expect(searchFindEntries(entries, "stock zzz")).toEqual([]);
  });

  test("an empty query finds nothing, and results are capped", () => {
    expect(searchFindEntries(entries, "   ")).toEqual([]);
    expect(searchFindEntries(entries, "s", 4).length).toBeLessThanOrEqual(4);
  });

  test("actions are searchable by name", () => {
    expect(first("new supp")?.kind).toBe("action");
  });
});

describe("recent pages", () => {
  test("most recent first, no repeats, capped", () => {
    let list: string[] = [];
    for (const href of ["/a", "/b", "/a", "/c", "/d", "/e", "/f"]) list = pushRecentPage(list, href);
    expect(list).toEqual(["/f", "/e", "/d", "/c", "/a"]);
    expect(list.length).toBe(RECENT_PAGES_LIMIT);
  });

  test("kept per business", () => {
    expect(recentPagesKey("biz-1")).not.toBe(recentPagesKey("biz-2"));
  });

  test("bad stored values read as empty", () => {
    expect(parseRecentPages(null)).toEqual([]);
    expect(parseRecentPages("not json")).toEqual([]);
    expect(parseRecentPages('{"a":1}')).toEqual([]);
    expect(parseRecentPages('["/x", 3, "/y"]')).toEqual(["/x", "/y"]);
  });
});
