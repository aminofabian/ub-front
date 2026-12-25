import { describe, expect, test } from "bun:test";

import {
  buildPharmacySortLenses,
  pharmacyFormGroup,
  pharmacySortGroup,
  pharmacyTreatmentGroup,
  type PharmacySortRecord,
} from "./pharmacy-sort";

const record = (
  id: string,
  name: string,
  genericName: string | null,
  dosageForm: string | null,
  dispensingClass: PharmacySortRecord["dispensingClass"] = "OTC",
): PharmacySortRecord => ({ id, name, genericName, dosageForm, dispensingClass });

describe("pharmacy sort — what it treats", () => {
  test("active ingredients split antibiotics into their families", () => {
    expect(pharmacyTreatmentGroup({ genericName: "Amoxicillin" }, "Antibiotics")).toBe("Penicillins");
    expect(pharmacyTreatmentGroup({ genericName: "Amoxicillin + Clavulanic acid" }, "Antibiotics")).toBe("Penicillins");
    expect(pharmacyTreatmentGroup({ genericName: "Cefalexin" }, "Antibiotics")).toBe("Cephalosporins");
    expect(pharmacyTreatmentGroup({ genericName: "Azithromycin" }, "Antibiotics")).toBe("Macrolides");
    expect(pharmacyTreatmentGroup({ genericName: "Ciprofloxacin" }, "Antibiotics")).toBe("Quinolones");
    expect(pharmacyTreatmentGroup({ genericName: "Doxycycline" }, "Antibiotics")).toBe("Tetracyclines");
    expect(pharmacyTreatmentGroup({ genericName: "Cotrimoxazole" }, "Antibiotics")).toBe("Sulfonamides");
    expect(pharmacyTreatmentGroup({ genericName: "Metronidazole" }, "Antibiotics")).toBe("Nitroimidazoles");
  });

  test("the counter category decides the family", () => {
    expect(pharmacyTreatmentGroup({ genericName: "Artemether / Lumefantrine" }, "Antimalarials")).toBe("Artemisinin combinations");
    expect(pharmacyTreatmentGroup({ genericName: "Omeprazole" }, "Gastro")).toBe("PPIs");
    expect(pharmacyTreatmentGroup({ genericName: "Cetirizine" }, "Allergy")).toBe("Antihistamines");
  });

  test("a generic that is not recorded stays ungrouped rather than guessed", () => {
    expect(pharmacyTreatmentGroup({ genericName: null }, "Antibiotics")).toBeNull();
    expect(pharmacyTreatmentGroup({ genericName: "Some new medicine" }, "Antibiotics")).toBeNull();
    expect(pharmacyTreatmentGroup({ genericName: "Amoxicillin" }, "Gastro")).toBeNull();
  });

  test("form comes from the dosage form, with a name fallback", () => {
    expect(pharmacyFormGroup({ dosageForm: "Capsule" })).toBe("Capsules");
    expect(pharmacyFormGroup({ dosageForm: null, name: "Cough Syrup 100ml" })).toBe("Syrups & suspensions");
    expect(pharmacyFormGroup({ dosageForm: "Injection" })).toBe("Injections");
    expect(pharmacyFormGroup({ dosageForm: null, name: "Gentle soap" })).toBeNull();
  });

  test("only lenses that really split this drawer are offered", () => {
    const antibiotics = [
      record("amox", "Amoxil 500", "Amoxicillin", "Capsule", "PRESCRIPTION_ONLY"),
      record("cef", "Cefalexin 500", "Cefalexin", "Capsule", "PRESCRIPTION_ONLY"),
      record("azi", "Zithromax 500", "Azithromycin", "Tablet", "PRESCRIPTION_ONLY"),
      record("para", "Paracetamol 500", "Paracetamol", "Tablet", "OTC"),
    ];
    const lenses = buildPharmacySortLenses(antibiotics, "Antibiotics");
    expect(lenses.map((lens) => lens.lens)).toEqual(["treats", "form", "class"]);
    expect(lenses[0].options.map((option) => option.key)).toEqual([
      "Penicillins",
      "Cephalosporins",
      "Macrolides",
      "Not grouped",
    ]);
    expect(lenses[1].options.map((option) => option.key)).toContain("Capsules");
    expect(lenses[2].options[0]).toEqual({
      key: "Prescription only",
      label: "Prescription only",
      count: 3,
    });
  });

  test("a flat shelf offers no fake sorter", () => {
    const tablets = [
      record("a", "A", "Paracetamol", "Tablet"),
      record("b", "B", "Paracetamol", "Tablet"),
    ];
    expect(buildPharmacySortLenses(tablets, "Pain & fever")).toEqual([]);
    expect(pharmacySortGroup("treats", { ...tablets[0], genericName: null }, "Pain & fever")).toBe("Not grouped");
  });
});
