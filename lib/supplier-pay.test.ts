import { describe, expect, test } from "bun:test";

import type { OpenSupplierInvoiceRow } from "@/lib/api";

import { allocateOpenBalance } from "./supplier-pay";

function invoice(
  partial: Partial<OpenSupplierInvoiceRow> & Pick<OpenSupplierInvoiceRow, "id" | "openBalance">,
): OpenSupplierInvoiceRow {
  return {
    supplierId: "sup-a",
    invoiceNumber: partial.id,
    invoiceDate: "2026-01-01",
    dueDate: null,
    grandTotal: partial.openBalance,
    ...partial,
  };
}

describe("allocateOpenBalance", () => {
  test("pays the oldest due bill first, then spills", () => {
    const lines = allocateOpenBalance(
      [
        invoice({ id: "later", openBalance: 400, dueDate: "2026-02-01" }),
        invoice({ id: "sooner", openBalance: 250, dueDate: "2026-01-10" }),
        invoice({ id: "other", supplierId: "sup-b", openBalance: 900, dueDate: "2026-01-01" }),
      ],
      "sup-a",
      300,
    );
    expect(lines).toEqual([
      { supplierInvoiceId: "sooner", amount: 250 },
      { supplierInvoiceId: "later", amount: 50 },
    ]);
  });

  test("settles every open bill when the amount is the full balance", () => {
    const lines = allocateOpenBalance(
      [
        invoice({ id: "a", openBalance: 10.5, dueDate: "2026-03-01" }),
        invoice({ id: "b", openBalance: 2, dueDate: "2026-04-01" }),
      ],
      "sup-a",
      12.5,
    );
    expect(lines).toEqual([
      { supplierInvoiceId: "a", amount: 10.5 },
      { supplierInvoiceId: "b", amount: 2 },
    ]);
  });

  test("refuses more than the open balance", () => {
    expect(() =>
      allocateOpenBalance([invoice({ id: "a", openBalance: 40 })], "sup-a", 41),
    ).toThrow(/more than you owe/);
  });
});
