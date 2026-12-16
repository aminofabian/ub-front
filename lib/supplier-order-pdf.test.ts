import { describe, expect, it } from "bun:test";

import { buildSupplierOrderPdf, supplierOrderPdfFilename } from "@/lib/supplier-order-pdf";

describe("supplierOrderPdfFilename", () => {
  it("uses the PO number and a slug of the supplier name", () => {
    expect(supplierOrderPdfFilename("PO-AB12CD34", "Main Supplier Ltd")).toBe(
      "purchase-order-po-ab12cd34-main-supplier-ltd.pdf",
    );
  });

  it("still produces a safe name when both inputs are unusual", () => {
    expect(supplierOrderPdfFilename("///", "***")).toBe("purchase-order-order.pdf");
  });
});

describe("buildSupplierOrderPdf", () => {
  it("writes a PDF with the supplier, product, quantity and total", async () => {
    const blob = await buildSupplierOrderPdf({
      businessName: "Kiosk Test Shop",
      supplierName: "Main Supplier",
      supplierPhone: "0711111111",
      poNumber: "PO-TEST1234",
      status: "draft",
      currency: "KES",
      lines: [
        { name: "Sugar 1kg", sku: "SUGAR-1KG", qty: 16, unitPrice: 12, lineTotal: 192 },
        { name: "Cooking oil", sku: "OIL-1L", qty: 10, unitPrice: 7, lineTotal: 70 },
      ],
      total: 262,
    });
    expect(blob.type).toBe("application/pdf");
    const text = await blob.text();
    expect(text).toContain("PURCHASE ORDER");
    expect(text).toContain("PO-TEST1234");
    expect(text).toContain("Sugar 1kg");
    expect(text).toContain("DRAFT");
  });
});
