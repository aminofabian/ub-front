import { describe, expect, test } from "bun:test";

import {
  PHARMACY_BRAND_GENERICS,
  PHARMACY_CATALOG_CATEGORIES,
  PHARMACY_CATEGORY_STARTER_KITS,
  categoryNameToSlug,
  filterSuggestedDepartments,
  keysForSuggestedGroups,
  matchPharmacyGeneric,
  suggestPharmacyCategory,
  suggestedCategoriesForStoreTypes,
  suggestedTenantCategoryId,
} from "./category-suggestions";

describe("suggestedCategoriesForStoreTypes", () => {
  test("offers a chemist the dispensary tree, not the grocery aisles", () => {
    const set = suggestedCategoriesForStoreTypes(["pharmacy"]);

    expect(set.departments).toBe(PHARMACY_CATALOG_CATEGORIES);
    expect(set.kits).toBe(PHARMACY_CATEGORY_STARTER_KITS);
    expect(Object.keys(set.departments)).toContain("Antibiotics");
    expect(Object.keys(set.departments)).not.toContain("Beverages");
  });

  test("keeps the grocery aisles for a mini-mart", () => {
    const set = suggestedCategoriesForStoreTypes(["mini-mart"]);

    expect(Object.keys(set.departments)).toContain("Beverages");
    expect(Object.keys(set.departments)).not.toContain("Antibiotics");
  });

  test("treats a shop that is also a chemist as a chemist", () => {
    const set = suggestedCategoriesForStoreTypes(["mini-mart", "pharmacy"]);

    expect(Object.keys(set.departments)).toContain("Antibiotics");
  });
});

describe("pharmacy category tree", () => {
  test("every starter-kit group exists in the tree", () => {
    for (const kit of PHARMACY_CATEGORY_STARTER_KITS) {
      for (const group of kit.groups) {
        expect(PHARMACY_CATALOG_CATEGORIES[group], group).toBeDefined();
      }
    }
  });

  test("keeps the counter categories chemists group stock by", () => {
    for (const name of [
      "Allergy",
      "Analgesics",
      "Antibiotics",
      "Antimalarials",
      "Cardiovascular",
      "Diabetes",
      "Family planning",
      "First aid",
      "Gastro",
      "Paediatrics",
      "Respiratory",
      "Vaccines",
    ]) {
      expect(PHARMACY_CATALOG_CATEGORIES[name], name).toBeDefined();
    }
  });

  test("builds pick keys for a department and its children", () => {
    const keys = keysForSuggestedGroups(["Antibiotics"], PHARMACY_CATALOG_CATEGORIES);

    expect(keys).toContain("top:Antibiotics");
    expect(keys).toContain("sub:Antibiotics\u001fPenicillins");
  });
});

describe("filterSuggestedDepartments", () => {
  test("drops categories the shop already has", () => {
    const rows = filterSuggestedDepartments(
      new Set(["antibiotics", "penicillins"]),
      PHARMACY_CATALOG_CATEGORIES,
    );

    const antibiotics = rows.find(([parent]) => parent === "Antibiotics");
    expect(antibiotics?.[1]).not.toContain("Penicillins");
    expect(rows.some(([parent]) => parent === "Antibiotics")).toBe(true);
  });
});

describe("categoryNameToSlug", () => {
  test("matches the slug the catalog API derives from the name", () => {
    expect(categoryNameToSlug("Cough & cold")).toBe("cough-cold");
    expect(categoryNameToSlug("Pain & fever")).toBe("pain-fever");
    expect(categoryNameToSlug("  Vitamins & supplements  ")).toBe(
      "vitamins-supplements",
    );
  });
});

describe("suggestPharmacyCategory", () => {
  test("reads the generic in brackets, not the brand", () => {
    expect(suggestPharmacyCategory("ABRICET-10 (CETIRIZINE) TABLETS 100'S")).toBe(
      "Allergy",
    );
    expect(suggestPharmacyCategory("ABHAYRAB 0.5ML VIAL (RABIES VACCINE)")).toBe(
      "Vaccines",
    );
  });

  test("recognises a generic written without brackets", () => {
    expect(suggestPharmacyCategory("AMOXICILLIN 500MG CAPSULES")).toBe(
      "Antibiotics",
    );
    expect(suggestPharmacyCategory("PARACETAMOL SYRUP 100ML")).toBe(
      "Pain & fever",
    );
  });

  test("answers with a counter that exists in the pharmacy tree", () => {
    for (const name of ["CETIRIZINE", "METFORMIN", "SALBUTAMOL", "ALBENDAZOLE"]) {
      const category = suggestPharmacyCategory(name);
      expect(category, name).not.toBeNull();
      expect(PHARMACY_CATALOG_CATEGORIES[category!], name).toBeDefined();
    }
  });

  test("does not guess a brand the map does not know", () => {
    expect(suggestPharmacyCategory("ACINET")).toBeNull();
  });

  test("resolves a brand the map knows", () => {
    expect(suggestPharmacyCategory("ZOFEN 50MG TABLETS")).toBe("Analgesics");
  });

  test("does not match a generic inside an unrelated word", () => {
    expect(suggestPharmacyCategory("ENVIRONMENT CLEANER")).toBeNull();
  });
});

describe("pharmacy brand map", () => {
  test("every generic resolves to a counter category", () => {
    for (const [brand, generic] of Object.entries(PHARMACY_BRAND_GENERICS)) {
      const match = matchPharmacyGeneric(generic);
      expect(match, `${brand} -> ${generic}`).not.toBeNull();
      expect(PHARMACY_CATALOG_CATEGORIES[match!.category], brand).toBeDefined();
    }
  });

  test("resolves a known brand when the name has no generic", () => {
    expect(suggestPharmacyCategory("LOFNAC GEL 30GM")).toBe("Analgesics");
    expect(suggestPharmacyCategory("AUGMENTIN 625MG TABS")).toBe("Antibiotics");
    expect(suggestPharmacyCategory("CANDID CREAM 20G")).toBe("Antifungals");
  });

  test("does not treat a form word as a brand", () => {
    expect(suggestPharmacyCategory("TABS 100MG")).toBeNull();
    expect(suggestPharmacyCategory("SYRUP 100ML")).toBeNull();
  });
});

describe("suggestedTenantCategoryId", () => {
  const shop = [
    { id: "cat-allergy", name: "Allergy", slug: "allergy" },
    { id: "cat-grocery", name: "Groceries", slug: "groceries" },
  ];

  test("uses the tenant category the global hint names", () => {
    expect(
      suggestedTenantCategoryId("ACINET 1.2G", "groceries", shop, false),
    ).toBe("cat-grocery");
  });

  test("falls back to the generic class for a chemist", () => {
    expect(
      suggestedTenantCategoryId(
        "ABRICET-10 (CETIRIZINE) TABLETS",
        "pharmaceuticals",
        shop,
        true,
      ),
    ).toBe("cat-allergy");
  });

  test("does not guess a class for a shop that is not a chemist", () => {
    expect(
      suggestedTenantCategoryId(
        "ABRICET-10 (CETIRIZINE) TABLETS",
        "pharmaceuticals",
        shop,
        false,
      ),
    ).toBeUndefined();
  });

  test("leaves a brand-only medicine for the bulk setter", () => {
    expect(
      suggestedTenantCategoryId("ACINET 1.2G", null, shop, true),
    ).toBeUndefined();
  });

  test("returns nothing when the tenant lacks that class", () => {
    expect(
      suggestedTenantCategoryId(
        "AMOXICILLIN 500MG",
        null,
        [{ id: "cat-grocery", name: "Groceries", slug: "groceries" }],
        true,
      ),
    ).toBeUndefined();
  });
});
