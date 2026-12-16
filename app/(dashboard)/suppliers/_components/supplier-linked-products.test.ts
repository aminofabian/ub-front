import { describe, expect, test } from "bun:test";

import type { CategoryRecord } from "@/lib/api";

import { categoryMatchingSupplier } from "./supplier-linked-products";

function category(partial: Partial<CategoryRecord> & Pick<CategoryRecord, "id" | "name">): CategoryRecord {
  return {
    slug: partial.name.toLowerCase(),
    position: 0,
    icon: null,
    parentId: null,
    active: true,
    imageKey: null,
    thumbnailUrl: null,
    linkedSuppliers: [],
    ...partial,
  };
}

describe("categoryMatchingSupplier", () => {
  test("matches the supplier category by name", () => {
    const eggs = category({ id: "eggs", name: "Eggs" });
    expect(categoryMatchingSupplier("eggs", [category({ id: "g", name: "Grocery" }), eggs])?.id).toBe(
      "eggs",
    );
  });

  test("prefers the top-level category when two share the name", () => {
    const child = category({ id: "child", name: "Eggs", parentId: "parent" });
    const root = category({ id: "root", name: "Eggs" });
    expect(categoryMatchingSupplier("Eggs", [child, root])?.id).toBe("root");
  });

  test("does not invent a match for a generic supplier type", () => {
    expect(categoryMatchingSupplier("distributor", [category({ id: "g", name: "Grocery" })])).toBeNull();
  });
});
