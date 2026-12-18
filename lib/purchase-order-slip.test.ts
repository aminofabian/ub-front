import { describe, expect, test } from "bun:test";

import type { SupplierItemLinkRecord } from "@/lib/api";

import {
  buildSlipCartPayload,
  buildSlipReviewRows,
  computeSlipSummary,
  matchSlipLine,
  normaliseSlipRead,
  parseSlipText,
  reviewRowsAreReady,
  type SlipReviewRow,
} from "./purchase-order-slip";

function link(
  itemId: string,
  itemName: string,
  cost: number,
  extra: Partial<SupplierItemLinkRecord> = {},
): SupplierItemLinkRecord {
  return {
    id: `link-${itemId}`,
    itemId,
    itemName,
    sku: `SKU-${itemId}`,
    primary: true,
    active: true,
    lastCostPrice: cost,
    ...extra,
  };
}

const LINKS: SupplierItemLinkRecord[] = [
  link("spinach", "Spinach 1 Bunch", 3.35),
  link("kales", "Kales (Sukuma) Single Bunch", 3.35),
  link("terere", "Terere", 4),
  link("managu", "Managu For 5", 4),
  link("cabbage", "Cabbage Whole", 70),
  link("purple", "Purple cabbage", 59.8),
  link("avocado-large", "Avocado Large", 30),
  link("avocado-medium", "Avocado Medium", 30),
  link("avocado-small", "Avocado Small", 20),
  link("hoho", "Green Capsicum(hoho) Large", 10),
  link("hoho-medium", "Green Capsicum(hoho) Medium", 6.6667),
  link("yellow", "Capsicum yellow (Hoho)", 30),
  link("red", "Red capsicum (Hoho)", 30),
  link("dhania", "Dhania Small", 6.6667),
  link("dhania-bunch", "Dhania Small Bunch", 3.125),
  link("garlic", "Garlic Large", 15),
  link("garlic-pink", "Garlic Pink", 10),
  link("garlic-small", "Garlic Small", 10),
  link("oranges", "Oranges Small", 6.667),
  link("apple", "Apple Green", 30),
  link("apple-pink", "Apple Pink", 25),
  link("butternut", "Butternut Medium", 50),
  link("carrots", "Carrots Small", 6.6667),
  link("mangoes", "Mangoes Small", 7.6923),
  link("mangoes-large", "Mangoes Large", 30),
  link("pawpaw", "Pawpaw Pc", 50),
  link("tomato", "Tomatoes 3 for 20", 5),
  link("matoke", "Green Bananas(MATOKE) 3-20", 10),
  link("ripe-320", "Ripe Banana 3-20", 15),
];

const SLIP_TEXT = [
  "Spinach 150 45 bun",
  "Sukuma 100 30 bun",
  "Terere 50 15 bunch",
  "Managu 50 15 bun",
  "Cabbage 280 4 pcs",
  "Avocado 300 10 pcs",
  "Hoho 10- 100 10 pcs",
  "3-20 80 12 pcs",
  "yellow 90 3 pcs",
  "Red 90 3 pcs",
  "Dhania 100 15 bun",
  "Garlic 205 14 pcs",
  "oranges 100 15 pcs",
  "Apple green 270 9 pcs",
  "Butternut (1-65) 200 3 pcs",
  "Carrots 100 15 pcs",
  "Small mangoes (1-10) 80 12 pcs",
  "paw paw (1-40) 120 3 pcs",
  "Total 2,465",
].join("\n");

describe("typed list parser", () => {
  test("reads both quantity-first and handwritten amount-first rows", () => {
    const parsed = parseSlipText("Spinach 45 bun 150\nHoho 100 10 pcs\nAvocado 10 pcs — 300");
    expect(parsed.lines).toHaveLength(3);
    expect(parsed.lines[0]).toMatchObject({
      writtenName: "Spinach",
      quantity: 45,
      unit: "bunch",
      lineTotal: 150,
    });
    expect(parsed.lines[1]).toMatchObject({
      writtenName: "Hoho",
      quantity: 10,
      unit: "pcs",
      lineTotal: 100,
    });
    expect(parsed.lines[2]).toMatchObject({
      writtenName: "Avocado",
      quantity: 10,
      unit: "pcs",
      lineTotal: 300,
    });
  });

  test("keeps numbers inside product names and captures the handwritten total", () => {
    const parsed = parseSlipText(
      "Tomatoes 3 for 20 12 pcs 80\n3-20 12 pcs 80\nTotal: Ksh 2,465",
    );
    expect(parsed.lines.map((row) => row.writtenName)).toEqual([
      "Tomatoes 3 for 20",
      "3-20",
    ]);
    expect(parsed.lines.every((row) => row.quantity === 12 && row.lineTotal === 80)).toBe(true);
    expect(parsed.handwrittenTotal).toBe(2465);
  });

  test("uses the relative size to read two numbers without a unit", () => {
    const parsed = parseSlipText("Spinach 150 45\nApples 45 150");
    expect(parsed.lines[0]).toMatchObject({ writtenName: "Spinach", quantity: 45, lineTotal: 150 });
    expect(parsed.lines[1]).toMatchObject({ writtenName: "Apples", quantity: 45, lineTotal: 150 });
  });

  test("keeps an incomplete row instead of guessing its amount", () => {
    const parsed = parseSlipText("Spinach 45 bun");
    expect(parsed.lines[0]).toMatchObject({
      writtenName: "Spinach",
      quantity: 45,
      unit: "bunch",
      lineTotal: null,
    });
  });

  test("parses the full handwritten transcription with the same total", () => {
    const parsed = parseSlipText(SLIP_TEXT);
    expect(parsed.lines).toHaveLength(18);
    expect(parsed.handwrittenTotal).toBe(2465);
    expect(parsed.lines.reduce((sum, row) => sum + (row.lineTotal ?? 0), 0)).toBe(2465);
    expect(parsed.lines.map((row) => row.writtenName)).toContain("Butternut");
    expect(parsed.lines.find((row) => row.writtenName === "3-20")?.quantity).toBe(12);
  });
});

describe("catalogue matching", () => {
  const match = (writtenName: string, quantity: number | null, lineTotal: number | null) =>
    matchSlipLine({ writtenName, quantity, lineTotal }, LINKS);

  test("uses shop names and the written price to identify variants", () => {
    expect(match("Sukuma", 30, 100).bestId).toBe("kales");
    expect(match("Hoho", 10, 100).bestId).toBe("hoho");
    expect(match("Dhania", 15, 100).bestId).toBe("dhania");
    expect(match("Small mangoes", 12, 80).bestId).toBe("mangoes");
    expect(match("paw paw", 3, 120).bestId).toBe("pawpaw");
  });

  test("asks for a size instead of choosing between equally priced avocados", () => {
    const result = match("Avocado", 10, 300);
    expect(result.state).toBe("ambiguous");
    expect(result.bestId).toBeNull();
    expect(result.candidates.slice(0, 2).map((c) => c.itemId).sort()).toEqual([
      "avocado-large",
      "avocado-medium",
    ]);
  });

  test("offers tomatoes and bananas for the ambiguous handwritten 3-20", () => {
    const result = match("3-20", 12, 80);
    expect(result.state).toBe("ambiguous");
    expect(result.bestId).toBeNull();
    expect(result.candidates.slice(0, 3).map((c) => c.itemId)).toContain("tomato");
    expect(result.candidates.slice(0, 3).map((c) => c.itemId)).toContain("matoke");
  });

  test("marks ungraded garlic and purple/whole cabbage as needing confirmation", () => {
    expect(match("Garlic", 14, 205).state).toBe("ambiguous");
    expect(match("Cabbage", 4, 280).state).toBe("ambiguous");
  });

  test("returns unmatched rather than forcing a weak match", () => {
    expect(match("Dragon fruit organic", 1, 50).state).toBe("unmatched");
  });

  test("does not auto-apply a clear name when the photo reading is low-confidence", () => {
    const rows = buildSlipReviewRows(
      {
        lines: [{
          rawText: "Spinach 150 45 bun",
          writtenName: "Spinach",
          quantity: 45,
          lineTotal: 150,
          confidence: 0.48,
        }],
      },
      LINKS,
    );
    expect(rows[0].candidateIds[0]).toBe("spinach");
    expect(rows[0].productId).toBeNull();
    expect(rows[0].matchState).toBe("ambiguous");
  });
});

describe("review and reconciliation", () => {
  const scan = parseSlipText(SLIP_TEXT);
  let rows = buildSlipReviewRows(scan, LINKS);

  test("auto-matches clear rows and leaves ambiguous rows for confirmation", () => {
    expect(rows).toHaveLength(18);
    expect(rows.filter((row) => row.matchState === "ambiguous").map((row) => row.writtenName)).toEqual([
      "Cabbage",
      "Avocado",
      "3-20",
      "Garlic",
    ]);
    expect(rows.find((row) => row.writtenName === "Spinach")?.productId).toBe("spinach");
    expect(rows.find((row) => row.writtenName === "Cabbage")?.productId).toBeNull();
  });

  test("cannot apply while a row is ambiguous or unpriced", () => {
    const summary = computeSlipSummary(rows, LINKS, scan.handwrittenTotal);
    expect(summary.unresolvedProductCount).toBe(4);
    expect(summary.missingQuantityCount).toBe(0);
    expect(reviewRowsAreReady(summary)).toBe(false);
  });

  test("accepting the top suggested variant on ambiguous rows reaches Ksh 2,465", () => {
    rows = rows.map((row): SlipReviewRow => {
      if (row.productId || row.candidateIds.length === 0) return row;
      return {
        ...row,
        productId: row.candidateIds[0],
        matchState: "manual",
      };
    });
    expect(rows.find((row) => row.writtenName === "Avocado")?.productId).toBe("avocado-large");
    expect(rows.find((row) => row.writtenName === "Garlic")?.productId).toBe("garlic");
    expect(rows.find((row) => row.writtenName === "3-20")?.productId).toBe("tomato");

    const summary = computeSlipSummary(rows, LINKS, 2465);
    expect(reviewRowsAreReady(summary)).toBe(true);
    expect(summary.appliedTotal).toBe(2465);
    expect(summary.catalogueTotal).toBe(2463.57);
    expect(summary.adjustedLineCount).toBe(9);
    expect(summary.matchesWrittenTotal).toBe(true);

    const payload = buildSlipCartPayload(rows, LINKS);
    expect(Object.keys(payload.cart)).toHaveLength(18);
    expect(payload.cart.garlic).toBe(14);
    expect(payload.totalOverrides.garlic).toBe(205);
    expect(payload.prices.garlic).toBeCloseTo(14.6429, 4);
    expect(payload.totalOverrides.spinach).toBe(150);
    expect(payload.prices.spinach).toBeCloseTo(3.3333, 4);
    expect(payload.totalOverrides.pawpaw).toBe(120);
    expect(payload.prices.pawpaw).toBe(40);
    expect(payload.lineOrder).toHaveLength(18);
    expect(payload.skipped).toBe(0);
  });

  test("turning off a written total falls back to catalogue price and shows a difference", () => {
    const noOverride = rows.map((row) =>
      row.writtenName === "Spinach" ? { ...row, useWrittenTotal: false } : row,
    );
    const summary = computeSlipSummary(noOverride, LINKS, 2465);
    expect(summary.appliedTotal).toBeCloseTo(2465.75, 2);
    expect(summary.matchesWrittenTotal).toBe(false);
    expect(summary.totalDifference).toBeCloseTo(0.75, 2);
  });

  test("duplicate chosen products block apply instead of silently merging", () => {
    const duplicated = rows.map((row) =>
      row.writtenName === "Carrots" ? { ...row, productId: "spinach" } : row,
    );
    const summary = computeSlipSummary(duplicated, LINKS, 2465);
    expect(summary.duplicateProductIds).toEqual(["spinach"]);
    expect(reviewRowsAreReady(summary)).toBe(false);
  });
});

describe("photo response normalisation", () => {
  test("accepts numeric strings, clamps confidence and drops empty rows", () => {
    const parsed = normaliseSlipRead({
      lines: [
        null,
        { rawText: "Spinach 150 45 bun", name: "Spinach", quantity: "45", lineTotal: "150", confidence: 1.2 },
        { name: "", rawText: "" },
      ],
      handwrittenTotal: "2,465",
    });
    expect(parsed.lines).toHaveLength(1);
    expect(parsed.lines[0]).toMatchObject({ writtenName: "Spinach", quantity: 45, lineTotal: 150 });
    expect(parsed.lines[0].confidence).toBe(1);
  });
});
