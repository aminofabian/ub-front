import { describe, expect, it } from "bun:test";

import {
  buildGroceryInvoiceEscPos,
  groceryInvoiceSlipLines,
} from "@/lib/grocery-invoice-receipt";
import { isForwardedDot } from "@/lib/receipt-watermark";
import { buildTillSlipEscPos } from "@/lib/till-slip";

function textOf(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes);
}

describe("till slip", () => {
  const slip = {
    reference: "PO-1042",
    supplierName: "Mirema Greens",
    businessName: "Palmart",
    branchName: "Mirema",
    currency: "KES",
    lines: [{ name: "Tomatoes", qty: 3, unitCost: 80, lineTotal: 240 }],
  };

  it("heads an order slip as a purchase order", () => {
    const text = textOf(buildTillSlipEscPos(slip, "order"));
    expect(text).toContain("PURCHASE ORDER");
    expect(text).toContain("PO-1042");
    expect(text).toContain("Tomatoes");
    expect(text).not.toContain("GOODS RECEIPT");
  });

  it("heads a receipt slip as goods received", () => {
    const text = textOf(buildTillSlipEscPos(slip, "receipt"));
    expect(text).toContain("GOODS RECEIPT");
    expect(text).toContain("Received into stock");
  });

  it("prints a forwarded clerk invoice as a dotted department receipt", () => {
    const slip = {
      reference: "GI-100",
      businessName: "Palmart",
      branchName: "Mirema",
      placedByName: "Wanjiku",
      customerName: "Asha",
      departmentLabel: "Butchery",
      currency: "KES",
      lines: [{ name: "Tomatoes", qty: 2, unitCost: 50, lineTotal: 100 }],
    };
    const lines = groceryInvoiceSlipLines(
      {
        businessName: "Palmart",
        branchName: "Mirema",
        departmentLabel: "Butchery",
        createdByName: "Wanjiku",
        currency: "KES",
        customerName: "Asha",
        invoice: {
          id: "GI-100",
          barcodeCode: "GI-100",
          status: "pending_payment",
          branchId: "",
          subtotal: 100,
          grandTotal: 100,
          lines: [
            {
              id: "1",
              itemId: "1",
              itemName: "Tomatoes",
              lineIndex: 0,
              quantity: 2,
              unitName: "",
              unitPrice: 50,
              lineTotal: 100,
            },
          ],
          expiresAt: new Date(0).toISOString(),
          createdBy: "",
          createdByName: "Wanjiku",
          createdAt: new Date(0).toISOString(),
        },
      },
      80,
    );
    const text = lines.join("\n");
    expect(text).toContain("DEPARTMENT INVOICE");
    expect(text).toContain("GI-100");
    expect(text).toContain("Butchery");
    expect(text).toContain("Customer: Asha");
    expect(text).toContain("Pay at cashier");
    expect(text).not.toContain("UNPAID");

    const bytes = buildTillSlipEscPos(slip, "invoice");
    const printed = textOf(bytes);
    expect(printed).toContain("GI-100");
    expect(printed).not.toContain("PURCHASE ORDER");
    expect(printed).not.toContain("GOODS RECEIPT");
    expect(bytes.includes(0x1d) && bytes.includes(0x76)).toBe(true);

    const width = 240;
    const height = 160;
    let dots = 0;
    let longest = 0;
    const quadrants = [0, 0, 0, 0];
    for (let y = 0; y < height; y++) {
      let run = 0;
      for (let x = 0; x < width; x++) {
        if (!isForwardedDot(x, y, width, height)) {
          longest = Math.max(longest, run);
          run = 0;
          continue;
        }
        dots += 1;
        run += 1;
        quadrants[(x < width / 2 ? 0 : 1) + (y < height / 2 ? 0 : 2)] += 1;
      }
      longest = Math.max(longest, run);
    }
    expect(dots).toBeGreaterThan(40);
    expect(longest).toBeLessThanOrEqual(6);
    expect(quadrants.every((count) => count > 0)).toBe(true);
  });

  it("prints a cashier delivery bill as an unpaid slip with a barcode", () => {
    const snapshot = {
      kind: "bill" as const,
      businessName: "Palmart",
      branchName: "Mirema",
      createdByName: "Amina",
      currency: "KES",
      customerName: "Asha",
      customerPhone: "0712345678",
      invoice: {
        id: "inv-1",
        barcodeCode: "GI-100",
        status: "pending_payment" as const,
        branchId: "",
        subtotal: 100,
        grandTotal: 100,
        lines: [
          {
            id: "1",
            itemId: "1",
            itemName: "Tomatoes",
            lineIndex: 0,
            quantity: 2,
            unitName: "",
            unitPrice: 50,
            lineTotal: 100,
          },
        ],
        expiresAt: new Date(0).toISOString(),
        createdBy: "",
        createdByName: "Amina",
        createdAt: new Date(0).toISOString(),
      },
    };
    const text = groceryInvoiceSlipLines(snapshot, 80).join("\n");
    expect(text).toContain("BILL");
    expect(text).toContain("UNPAID");
    expect(text).toContain("GI-100");
    expect(text).toContain("0712345678");
    expect(text).toContain("Pay on delivery");
    expect(text).not.toContain("DEPARTMENT INVOICE");
    expect(text).not.toContain("Pay at cashier");
    expect(textOf(buildGroceryInvoiceEscPos(snapshot, 80))).toContain("GI-100");
  });

  it("prints when the API sends costs as strings", () => {
    const text = textOf(
      buildTillSlipEscPos(
        {
          ...slip,
          lines: [
            {
              name: "Tomatoes",
              qty: "3" as unknown as number,
              unitCost: "80" as unknown as number,
              lineTotal: "240" as unknown as number,
            },
          ],
        },
        "order",
      ),
    );
    expect(text).toContain("3 x 80.00");
    expect(text).toContain("240.00");
  });

  it("organizes an order slip with a supplier block, item facts, totals and a draft badge", () => {
    const text = textOf(
      buildTillSlipEscPos(
        {
          ...slip,
          reference: "PO-1042 · DRAFT",
          placedByName: "Jane",
          lines: [
            { name: "Tomatoes", qty: 3, unitCost: 80, lineTotal: 240 },
            { name: "Onions", qty: 2, unitCost: 50, lineTotal: 100 },
          ],
        },
        "order",
      ),
    );
    expect(text).toContain("SUPPLIER");
    expect(text).toContain("Mirema Greens");
    expect(text).toContain("Ordered by Jane");
    expect(text).toContain("ITEM / QTY x PRICE");
    expect(text).toContain("AMOUNT");
    expect(text).toContain("ITEMS");
    expect(text).toContain("2 items, 5 units");
    expect(text).toContain("TOTAL");
    expect(text).toContain("KES 340.00");
    expect(text).toContain("* DRAFT - NOT SENT *");
    expect(text).toContain("Place with supplier");
  });

  it("fits the organized order slip on 58mm paper", () => {
    const text = textOf(
      buildTillSlipEscPos(
        {
          ...slip,
          placedByName: "Jane",
          lines: [
            { name: "Tomatoes", qty: 3, unitCost: 80, lineTotal: 240 },
            { name: "Onions", qty: 2, unitCost: 50, lineTotal: 100 },
          ],
        },
        "order",
        58,
      ),
    );
    const rows = text
      .replace(/\u001b[@d][^\n]*/g, "")
      .split("\n")
      .filter(Boolean);
    expect(Math.max(...rows.map((row) => row.length))).toBeLessThanOrEqual(32);
    expect(text).toContain("TOTAL");
    expect(text).toContain("KES 340.00");
  });
});
