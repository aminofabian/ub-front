import { describe, expect, it } from "bun:test";

import { normaliseSiteInput } from "@/lib/print-bridge-sites-api";

describe("normaliseSiteInput", () => {
  it("turns a bare domain or a full link into an https origin", () => {
    expect(normaliseSiteInput(" Duka.Example.co.ke ")).toEqual({ origin: "https://duka.example.co.ke" });
    expect(normaliseSiteInput("https://duka.example.co.ke/cashier?x=1")).toEqual({
      origin: "https://duka.example.co.ke",
    });
    expect(normaliseSiteInput("https://duka.example.co.ke:8443/")).toEqual({
      origin: "https://duka.example.co.ke:8443",
    });
  });

  it("refuses http, kiosk.ke, blanks and non-addresses", () => {
    for (const bad of ["", "   ", "http://duka.example.co.ke", "palmart.kiosk.ke", "kiosk.ke", "localhost", "not a site", "https://user:pw@duka.example.co.ke"]) {
      expect("error" in normaliseSiteInput(bad)).toBe(true);
    }
  });
});
