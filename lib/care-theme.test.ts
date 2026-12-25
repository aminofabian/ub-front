import { describe, expect, test } from "bun:test";

import { careThemeFor } from "./care-theme";

describe("care theme", () => {
  test("a pharmacy wears the care theme", () => {
    expect(careThemeFor({ profile: { storeTypes: ["pharmacy"] } })).toBe("pharmacy");
  });

  test("a clinic gets the care theme with clinic wording", () => {
    expect(careThemeFor({ profile: { storeTypes: ["clinic"] } })).toBe("clinic");
  });

  test("a chemist counter is the stronger identity on a pharmacy-clinic", () => {
    expect(careThemeFor({ profile: { storeTypes: ["clinic", "pharmacy"] } })).toBe("pharmacy");
  });

  test("every other shop keeps the ordinary theme", () => {
    expect(careThemeFor({ profile: { storeTypes: ["mini-mart"] } })).toBeNull();
    expect(careThemeFor(null)).toBeNull();
  });
});
