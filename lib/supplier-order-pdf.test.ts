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

  it("names who generated the order and makes a sent order read as sent", async () => {
    const blob = await buildSupplierOrderPdf({
      businessName: "Kiosk Test Shop",
      supplierName: "Main Supplier",
      placedByName: "Amina Wanjiku",
      poNumber: "PO-SENT1234",
      status: "sent",
      currency: "KES",
      lines: [{ name: "Sugar 1kg", qty: 2, unitPrice: 100, lineTotal: 200 }],
      total: 200,
    });
    const text = await blob.text();
    expect(text).toContain("Amina Wanjiku");
    expect(text).toContain("SENT");
    expect(text).not.toContain("DRAFT");
  });

  it("explains a line without a recorded price", async () => {
    const blob = await buildSupplierOrderPdf({
      businessName: "Kiosk Test Shop",
      supplierName: "Main Supplier",
      poNumber: "PO-NOPRICE",
      status: "draft",
      currency: "KES",
      lines: [{ name: "Unpriced flour", qty: 2, unitPrice: null, lineTotal: 0 }],
      total: 0,
    });
    const text = await blob.text();
    expect(text).toContain("Unpriced flour");
    expect(text).toContain("no unit price is recorded");
  });

  it("paginates a long order and repeats the purchase-order identity", async () => {
    const lines = Array.from({ length: 36 }, (_, index) => ({
      name: `Baking supply ${index + 1}`,
      sku: `BAKE-${String(index + 1).padStart(3, "0")}`,
      qty: 2,
      unitPrice: 100,
      lineTotal: 200,
    }));
    const blob = await buildSupplierOrderPdf({
      businessName: "Kiosk Test Shop",
      supplierName: "Main Supplier",
      placedByName: "Amina Wanjiku",
      poNumber: "PO-LONG1234",
      status: "sent",
      currency: "KES",
      lines,
      total: lines.length * 200,
    });
    const text = await blob.text();
    const pages = (text.match(/\/Type \/Page\b/g) ?? []).length;
    expect(pages).toBeGreaterThan(1);
    expect(text).toContain("Page 2 of");
    expect(text).toContain("Baking supply 36");
    expect(text).toContain("PURCHASE ORDER");
  });
});
