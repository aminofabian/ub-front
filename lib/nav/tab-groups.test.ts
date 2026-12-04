import { describe, expect, test } from "bun:test";

import { foldTabbedItems, resolveStripTabs, TAB_GROUPS, tabGroupMembers } from "./tab-groups";

const items = [
  { href: "/levels", label: "Stock levels" },
  { href: "/batches", label: "Count in batches", tabs: "counts" as const },
  { href: "/audit", label: "Daily audit", tabs: "counts" as const },
  { href: "/review", label: "Count review", tabs: "counts" as const },
  { href: "/out", label: "Out of stock", tabs: "restock" as const },
  { href: "/value", label: "Stock value" },
];

describe("foldTabbedItems", () => {
  test("a family becomes one entry named for the family, where its first page sat", () => {
    const folded = foldTabbedItems(items);
    expect(folded.map((item) => item.label)).toEqual([
      "Stock levels",
      TAB_GROUPS.counts.label,
      TAB_GROUPS.restock.label,
      "Stock value",
    ]);
    expect(folded[1]!.href).toBe("/batches");
    expect(folded[1]!.memberHrefs).toEqual(["/batches", "/audit", "/review"]);
  });

  test("when the usual first page is not open to this person, the entry points at the next one", () => {
    const folded = foldTabbedItems(items.filter((item) => item.href !== "/batches"));
    expect(folded[1]!.href).toBe("/audit");
    expect(folded[1]!.memberHrefs).toEqual(["/audit", "/review"]);
  });

  test("pages outside a family pass through untouched", () => {
    const plain = [{ href: "/a", label: "A" }];
    expect(foldTabbedItems(plain)).toEqual(plain);
  });
});

describe("tabGroupMembers", () => {
  test("lists a family's pages with their own names", () => {
    expect(tabGroupMembers(items, "counts").map((item) => item.label)).toEqual([
      "Count in batches",
      "Daily audit",
      "Count review",
    ]);
  });
});

describe("resolveStripTabs", () => {
  const sections = [
    { id: "inventory", title: "Stock", items },
    {
      id: "org",
      title: "Setup",
      items: [
        { href: "/business/settings", label: "Profile & plan" },
        { href: "/business/configuration", label: "How the shop runs" },
      ],
    },
    {
      id: "online",
      title: "Online shop",
      items: [
        { href: "/storefront/web-orders", label: "Online orders" },
        { href: "/business/settings?section=storefront", label: "Storefront" },
      ],
    },
  ];
  // Matches the shell: path, then every query pair in the href must be in the current search.
  const isActive = (pathname: string, href: string) => {
    const [hrefPath, hrefQuery = ""] = href.split("?");
    const [path, query = ""] = pathname.split("?");
    if (path !== hrefPath) return false;
    const live = new URLSearchParams(query);
    return [...new URLSearchParams(hrefQuery)].every(([k, v]) => live.get(k) === v);
  };

  test("a family page shows its family's tabs", () => {
    const strip = resolveStripTabs(sections, "/audit", isActive);
    expect(strip?.label).toBe(TAB_GROUPS.counts.label);
    expect(strip?.activeHref).toBe("/audit");
    expect(strip?.tabs.map((tab) => tab.href)).toEqual(["/batches", "/audit", "/review"]);
  });

  test("a Setup page shows the Setup section's pages", () => {
    const strip = resolveStripTabs(sections, "/business/configuration", isActive);
    expect(strip?.label).toBe("Setup");
    expect(strip?.activeHref).toBe("/business/configuration");
  });

  test("the storefront form is Online shop's, the plain Settings page is Setup's", () => {
    expect(resolveStripTabs(sections, "/business/settings?section=storefront", isActive)?.label).toBe("Online shop");
    expect(resolveStripTabs(sections, "/business/settings", isActive)?.label).toBe("Setup");
  });

  test("pages outside families and strip sections, and sub-pages, get no strip", () => {
    expect(resolveStripTabs(sections, "/levels", isActive)).toBeNull();
    expect(resolveStripTabs(sections, "/audit/history", isActive)).toBeNull();
  });
});
