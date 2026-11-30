import { describe, expect, it } from "bun:test";

import { buildCvPdf, cvMonth } from "@/lib/cv-pdf";
import type { MyReference, WorkProfile } from "@/lib/work-record-api";

const profile: WorkProfile = {
  facts: {
    name: "Wanjiru Kamau",
    email: "wanjiru@example.test",
    phone: "254722000002",
    shopName: "Palmart",
    branchName: "Ruiru",
    roleName: "Cashier",
    title: null,
    startDate: "2025-03-14",
    stillWorking: true,
    shiftsWorked: 212,
  },
  headline: "Cashier, 2 years",
  summary: "Careful with cash. ".repeat(40),
  skills: ["M-Pesa", "Customer care"],
  experience: Array.from({ length: 10 }, (_, i) => ({
    role: `Attendant ${i}`,
    place: "Kamau Stores",
    from: "2023-01",
    to: "2024-06",
    notes: "Stocked shelves and ran the till on weekends. ".repeat(3),
  })),
  education: [{ course: "KCSE", school: "Ruiru High", year: "2022" }],
  updatedAt: null,
};

const ref = (over: Partial<MyReference>): MyReference => ({
  id: "r1",
  refereeUserId: "u1",
  refereeName: "Amina Owner",
  refereeTitle: "Owner",
  status: "written",
  requestNote: null,
  referenceText: "Honest and on time for every shift.",
  shareContact: true,
  refereePhone: "254711000001",
  refereeEmail: null,
  includeOnCv: true,
  requestedAt: "2026-11-01T00:00:00Z",
  respondedAt: null,
  ...over,
});

function text(doc: { output: (t: "arraybuffer") => ArrayBuffer }): string {
  return new TextDecoder("latin1").decode(doc.output("arraybuffer"));
}

describe("cvMonth", () => {
  it("formats year-month and full dates", () => {
    expect(cvMonth("2025-03-14")).toBe("Mar 2025");
    expect(cvMonth("2023-01")).toBe("Jan 2023");
    expect(cvMonth("Summer 2021")).toBe("Summer 2021");
  });
});

describe("buildCvPdf", () => {
  it("puts the Kiosk job first and only references marked for the CV", async () => {
    const { doc, fileName } = await buildCvPdf(profile, [
      ref({}),
      ref({ id: "r2", refereeName: "Hidden Person", includeOnCv: false }),
    ]);
    const out = text(doc);
    expect(fileName).toBe("wanjiru-kamau-cv.pdf");
    expect(out).toContain("Cashier, Palmart, Ruiru");
    expect(out).toContain("212 shifts worked");
    expect(out).toContain("Amina Owner");
    expect(out).toContain("0711 000 001");
    expect(out).not.toContain("Hidden Person");
    expect(doc.getNumberOfPages()).toBeGreaterThan(1);
  });

  it("leaves out the referee's contact unless they shared it", async () => {
    const { doc } = await buildCvPdf(profile, [ref({ shareContact: false, refereePhone: null })]);
    expect(text(doc)).not.toContain("0711 000 001");
  });
});
