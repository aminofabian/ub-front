import { describe, expect, test } from "bun:test";

import { presentSupplierName, supplierCategoryLabel } from "./supplier-roster";

describe("presentSupplierName", () => {
  test("title-cases an all-lowercase name", () => {
    expect(presentSupplierName("Agnes pishori").name).toBe("Agnes Pishori");
  });

  test("lifts a phone out of the name", () => {
    expect(presentSupplierName("Dorothy 0711437704(mount kenya)")).toEqual({
      name: "Dorothy (Mount Kenya)",
      embeddedPhone: "0711437704",
    });
  });

  test("leaves a name that is already cased", () => {
    expect(presentSupplierName("Cadbury Chocolate").name).toBe("Cadbury Chocolate");
  });
});

describe("supplierCategoryLabel", () => {
  test("hides the generic default", () => {
    expect(supplierCategoryLabel("distributor")).toBeNull();
  });

  test("shows a specific type", () => {
    expect(supplierCategoryLabel("eggs")).toBe("Eggs");
  });
});
