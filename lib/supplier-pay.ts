import type { OpenSupplierInvoiceRow } from "@/lib/api";

export type SupplierPaymentSlice = {
  supplierInvoiceId: string;
  amount: number;
};

function cents(value: number): number {
  return Math.round(value * 100);
}

/**
 * Apply a cash amount to one supplier's open bills, oldest due date first.
 * The amount cannot exceed what is still open, so this never creates an advance.
 */
export function allocateOpenBalance(
  invoices: readonly OpenSupplierInvoiceRow[],
  supplierId: string,
  amount: number,
): SupplierPaymentSlice[] {
  const target = cents(amount);
  if (!Number.isFinite(target) || target <= 0) {
    throw new Error("Enter an amount greater than zero.");
  }

  const mine = invoices
    .filter((invoice) => invoice.supplierId === supplierId)
    .filter((invoice) => cents(Number(invoice.openBalance)) > 0)
    .slice()
    .sort((a, b) => {
      const dueA = a.dueDate?.slice(0, 10) ?? "9999-12-31";
      const dueB = b.dueDate?.slice(0, 10) ?? "9999-12-31";
      if (dueA !== dueB) return dueA < dueB ? -1 : 1;
      const dateA = a.invoiceDate?.slice(0, 10) ?? "";
      const dateB = b.invoiceDate?.slice(0, 10) ?? "";
      if (dateA !== dateB) return dateA < dateB ? -1 : 1;
      return a.id < b.id ? -1 : 1;
    });

  let remaining = target;
  const lines: SupplierPaymentSlice[] = [];
  for (const invoice of mine) {
    if (remaining <= 0) break;
    const open = cents(Number(invoice.openBalance));
    const take = Math.min(open, remaining);
    lines.push({ supplierInvoiceId: invoice.id, amount: take / 100 });
    remaining -= take;
  }

  if (lines.length === 0) {
    throw new Error("Nothing is open to pay for this supplier.");
  }
  if (remaining > 0) {
    throw new Error("That is more than you owe this supplier.");
  }
  return lines;
}
