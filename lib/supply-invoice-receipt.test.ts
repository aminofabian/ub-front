import { describe, expect, it } from "bun:test";

import {
  buildSupplyInvoiceEscPos,
  buildSupplyInvoiceReceiptSnapshot,
  buildSupplierPayMethods,
  buildSupplyPaymentTerms,
  formatSupplyPhone,
  splitSupplyAmount,
} from "@/lib/supply-invoice-receipt";

describe("supply invoice display", () => {
  it("groups the shillings and spaces a Kenyan phone", () => {
    expect(splitSupplyAmount(3985).whole).toBe("3,985");
    expect(splitSupplyAmount(3985).decimal).toBe(".00");
    expect(formatSupplyPhone("+254113277767")).toBe("+254 113 277 767");
  });

  it("lists the supplier's saved destinations and skips the shop till", () => {
    const methods = buildSupplierPayMethods({
      payoutPhone: "0712345678",
      payoutTillNumber: "888111",
      payoutPaybillNumber: "400200",
      payoutPaybillAccount: "BROADWAYS",
      paymentMethodPreferred: "Bank",
      paymentDetails: "KCB 123",
    });
    expect(methods.map((method) => method.label)).toEqual([
      "M-Pesa",
      "Till",
      "Paybill",
      "Bank",
    ]);
    expect(methods[2]?.value).toBe("400200 · BROADWAYS");
    expect(methods[3]?.value).toBe("KCB 123");
  });
});

describe("buildSupplyPaymentTerms", () => {
  it("states the due window once and leaves the phone to the pay block", () => {
    const terms = buildSupplyPaymentTerms("0712 345 678");
    expect(terms.paymentTerms).toBe("Usually paid within 48 hours");
    expect(terms.contactNote).toBe("");
  });

  it("points queries to the branch when no phone is printed", () => {
    const terms = buildSupplyPaymentTerms(null);
    expect(terms.contactNote).toBe("Contact the branch.");
  });
});

describe("buildSupplyInvoiceReceiptSnapshot", () => {
  it("totals lines and stamps settlement copy", () => {
    const snap = buildSupplyInvoiceReceiptSnapshot({
      businessName: "Palmart",
      branchName: "Westlands",
      branchPhone: "0700111222",
      sessionId: "abc-def-ghi",
      supplierName: "Jamro",
      currency: "kes",
      lines: [
        {
          description: "Beef",
          quantity: 2,
          unitCost: 500,
          lineTotal: 1000,
        },
        {
          description: "Chicken",
          quantity: 1,
          unitCost: 350.5,
          lineTotal: 350.5,
        },
      ],
    });
    expect(snap.grandTotal).toBe(1350.5);
    expect(snap.currency).toBe("KES");
    expect(snap.extras).toEqual([]);
    expect(snap.paymentTerms).toBe("Usually paid within 48 hours");
    expect(snap.contactNote).toBe("");
    expect(snap.branchPhone).toBe("0700111222");
  });

  it("adds extra costs into grand total", () => {
    const snap = buildSupplyInvoiceReceiptSnapshot({
      businessName: "Palmart",
      branchName: "Westlands",
      sessionId: "sess-2",
      supplierName: "Jamro",
      currency: "KES",
      lines: [
        {
          description: "Rice",
          quantity: 10,
          unitCost: 100,
          lineTotal: 1000,
        },
      ],
      extras: [
        { category: "transport", amount: 200, description: "Delivery" },
        { category: "interest", amount: 50 },
      ],
    });
    expect(snap.grandTotal).toBe(1250);
    expect(snap.extras).toHaveLength(2);
  });
});

describe("buildSupplyInvoiceEscPos", () => {
  it("emits INIT, invoice label, payment terms, and cut tail", () => {
    const snap = buildSupplyInvoiceReceiptSnapshot({
      businessName: "Palmart",
      branchName: "CBD",
      branchPhone: "0700",
      sessionId: "session-1",
      supplierName: "Acme Supplies",
      currency: "KES",
      lines: [
        {
          description: "Sugar 2kg",
          quantity: 3,
          unitCost: 200,
          lineTotal: 600,
          sku: "SUG-2",
        },
      ],
    });
    const bytes = buildSupplyInvoiceEscPos(snap, 80);
    expect(bytes[0]).toBe(0x1b);
    expect(bytes[1]).toBe(0x40);
    const text = new TextDecoder("ascii", { fatal: false }).decode(bytes);
    expect(text).toContain("SUPPLY INVOICE");
    expect(text).toContain("SUPPLIER");
    expect(text).toContain("Acme Supplies");
    expect(text).toContain("ITEM / QTY x PRICE");
    expect(text).toContain("3 x 200.00");
    expect(text).toContain("1 item, 3 units");
    expect(text).toContain("TOTAL");
    expect(text).toContain("KES 600.00");
    expect(text).toContain("Usually paid within 48 hours");
    expect(text).toContain("Received in good order.");
    expect(text).toContain("SUG-2");
    expect(text).not.toContain("Tel 0700");
    expect(text).toContain("Payment details not on file");
    expect(text).not.toContain("PAY WITHIN 48 HOURS");
    expect(text).not.toContain("Should there be any delay");
    expect(text).not.toContain("Track & notes");
    // Partial cut: GS V 1
    expect(bytes[bytes.length - 3]).toBe(0x1d);
    expect(bytes[bytes.length - 2]).toBe(0x56);
    expect(bytes[bytes.length - 1]).toBe(0x01);
  });
});
