/**
 * Purchase order PDF for a supplier replenishment order (jsPDF, loaded on demand).
 *
 * Carries the business details, the supplier details, the product lines with
 * quantities, unit prices (where a price is known) and the order total.
 */

export type SupplierOrderPdfLine = {
  name: string;
  sku?: string | null;
  qty: number;
  unitPrice?: number | null;
  lineTotal: number;
};

export type SupplierOrderPdfInput = {
  businessName: string;
  businessPhone?: string | null;
  businessEmail?: string | null;
  businessAddress?: string | null;
  branchName?: string | null;
  supplierName: string;
  supplierPhone?: string | null;
  supplierContactName?: string | null;
  poNumber: string;
  orderDate?: string | null;
  status?: string | null;
  currency?: string | null;
  notes?: string | null;
  lines: SupplierOrderPdfLine[];
  total: number;
};

const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN = 16;
const CONTENT_W = PAGE_W - MARGIN * 2;

const INK: [number, number, number] = [22, 32, 43];
const MUTED: [number, number, number] = [100, 116, 139];
const LINE: [number, number, number] = [219, 227, 236];
const ACCENT: [number, number, number] = [29, 75, 59];
const TINT: [number, number, number] = [242, 246, 242];

function money(value: number, currency: string): string {
  const code = (currency || "KES").toUpperCase();
  try {
    return new Intl.NumberFormat("en-KE", {
      style: "currency",
      currency: code,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value);
  } catch {
    return `${code} ${value.toFixed(2)}`;
  }
}

function qtyText(value: number): string {
  return Number.isInteger(value)
    ? String(value)
    : value.toFixed(4).replace(/0+$/, "").replace(/\.$/, "");
}

function dateText(value: string | null | undefined): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-KE", {
    timeZone: "Africa/Nairobi",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function clean(value: string | null | undefined): string {
  return (value ?? "").trim();
}

export function supplierOrderPdfFilename(poNumber: string, supplierName: string): string {
  const ref = poNumber.replace(/[^a-z0-9]+/gi, "-").replace(/^-+|-+$/g, "") || "order";
  const name = supplierName
    .replace(/[^a-z0-9]+/gi, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase()
    .slice(0, 40);
  return `purchase-order-${ref}${name ? `-${name}` : ""}.pdf`.toLowerCase();
}

/**
 * Build the A4 purchase order PDF. Callers usually download or share the
 * returned Blob (see the review drawer).
 */
export async function buildSupplierOrderPdf(
  input: SupplierOrderPdfInput,
): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const currency = input.currency || "KES";
  let y = MARGIN + 2;

  const text = (
    value: string,
    x: number,
    atY: number,
    opts?: { size?: number; bold?: boolean; color?: [number, number, number]; align?: "left" | "right" },
  ) => {
    doc.setFont("helvetica", opts?.bold ? "bold" : "normal");
    doc.setFontSize(opts?.size ?? 9);
    doc.setTextColor(...(opts?.color ?? INK));
    doc.text(value, x, atY, opts?.align ? { align: opts.align } : undefined);
  };

  // ── Business details + document identity ────────────────────────────────
  text(input.businessName || "Kiosk", MARGIN, y + 4, { size: 15, bold: true });
  y += 10;
  const businessDetails = [
    input.branchName ? clean(input.branchName) : "",
    clean(input.businessAddress),
    clean(input.businessPhone),
    clean(input.businessEmail),
  ].filter(Boolean);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...MUTED);
  for (const detail of businessDetails) {
    const wrapped = doc.splitTextToSize(detail, 100) as string[];
    for (const line of wrapped.slice(0, 3)) {
      doc.text(line, MARGIN, y);
      y += 4;
    }
  }

  text("PURCHASE ORDER", PAGE_W - MARGIN, MARGIN + 5, {
    size: 13,
    bold: true,
    color: ACCENT,
    align: "right",
  });
  text(`No. ${input.poNumber}`, PAGE_W - MARGIN, MARGIN + 11, {
    size: 9,
    bold: true,
    align: "right",
  });
  const date = dateText(input.orderDate);
  if (date) {
    text(date, PAGE_W - MARGIN, MARGIN + 16.5, {
      size: 8.5,
      color: MUTED,
      align: "right",
    });
  }
  const status = (input.status || "draft").toLowerCase();
  text(
    status === "draft" ? "DRAFT — not sent" : status.toUpperCase(),
    PAGE_W - MARGIN,
    MARGIN + 22,
    { size: 8.5, bold: true, color: status === "draft" ? [161, 98, 7] : ACCENT, align: "right" },
  );

  y = Math.max(y, MARGIN + 30) + 2;
  doc.setDrawColor(...ACCENT);
  doc.setLineWidth(0.8);
  doc.line(MARGIN, y, PAGE_W - MARGIN, y);
  y += 8;

  // ── Supplier block ───────────────────────────────────────────────────────
  doc.setFillColor(...TINT);
  doc.rect(MARGIN, y - 4, CONTENT_W, 20, "F");
  text("SUPPLIER", MARGIN + 3, y + 1, { size: 7, bold: true, color: MUTED });
  text(input.supplierName || "Supplier", MARGIN + 3, y + 7, { size: 11, bold: true });
  const supplierLine = [
    clean(input.supplierContactName),
    clean(input.supplierPhone),
  ]
    .filter(Boolean)
    .join(" · ");
  if (supplierLine) {
    text(supplierLine, MARGIN + 3, y + 12, { size: 8.5, color: MUTED });
  }
  y += 24;

  // ── Table ────────────────────────────────────────────────────────────────
  const colQty = PAGE_W - MARGIN - 62;
  const colUnit = PAGE_W - MARGIN - 32;
  const colTotal = PAGE_W - MARGIN;
  const nameWidth = colQty - MARGIN - 14;

  const header = () => {
    text("PRODUCT", MARGIN, y, { size: 7.5, bold: true, color: MUTED });
    text("QTY", colQty, y, { size: 7.5, bold: true, color: MUTED, align: "right" });
    text("UNIT PRICE", colUnit, y, { size: 7.5, bold: true, color: MUTED, align: "right" });
    text("LINE TOTAL", colTotal, y, { size: 7.5, bold: true, color: MUTED, align: "right" });
    doc.setDrawColor(...LINE);
    doc.setLineWidth(0.3);
    doc.line(MARGIN, y + 2, PAGE_W - MARGIN, y + 2);
    y += 7;
  };

  header();

  for (const line of input.lines) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    const nameLines = doc.splitTextToSize(line.name || "Product", nameWidth) as string[];
    const skuLines = line.sku ? [line.sku] : [];
    const rowHeight = Math.max(8, nameLines.length * 4.2 + skuLines.length * 3.6 + 3);
    if (y + rowHeight > PAGE_H - 52) {
      doc.addPage();
      y = MARGIN + 4;
      header();
    }
    let nameCursor = y;
    for (const nameLine of nameLines) {
      text(nameLine, MARGIN, nameCursor, { size: 8.5, bold: true });
      nameCursor += 4.2;
    }
    if (line.sku) {
      text(line.sku, MARGIN, nameCursor, { size: 7, color: MUTED });
    }
    const priceKnown = line.unitPrice != null && line.unitPrice > 0;
    text(qtyText(line.qty), colQty, y, { size: 8.5, align: "right" });
    text(priceKnown ? money(line.unitPrice as number, currency) : "—", colUnit, y, {
      size: 8.5,
      align: "right",
      color: priceKnown ? INK : MUTED,
    });
    text(priceKnown ? money(line.lineTotal, currency) : "—", colTotal, y, {
      size: 8.5,
      align: "right",
    });
    y += rowHeight;
    doc.setDrawColor(...LINE);
    doc.setLineWidth(0.2);
    doc.line(MARGIN, y - 2, PAGE_W - MARGIN, y - 2);
  }

  // ── Total ────────────────────────────────────────────────────────────────
  if (y > PAGE_H - 55) {
    doc.addPage();
    y = MARGIN + 6;
  }
  y += 6;
  const totalBoxW = 74;
  const totalX = PAGE_W - MARGIN - totalBoxW;
  doc.setFillColor(...ACCENT);
  doc.rect(totalX, y, totalBoxW, 12, "F");
  text("ORDER TOTAL", totalX + 4, y + 7.6, { size: 8, bold: true, color: [255, 255, 255] });
  text(money(input.total, currency), PAGE_W - MARGIN - 4, y + 7.8, {
    size: 11,
    bold: true,
    color: [255, 255, 255],
    align: "right",
  });
  y += 20;

  if (input.notes) {
    text("NOTES", MARGIN, y, { size: 7.5, bold: true, color: MUTED });
    y += 4.5;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(...INK);
    const notes = doc.splitTextToSize(clean(input.notes), CONTENT_W) as string[];
    for (const noteLine of notes.slice(0, 6)) {
      doc.text(noteLine, MARGIN, y);
      y += 4;
    }
  }

  if (input.lines.some((line) => !(line.unitPrice != null && line.unitPrice > 0))) {
    text(
      "— means no unit price is recorded for that product; the total does not include it.",
      MARGIN,
      PAGE_H - 22,
      { size: 7.5, color: MUTED },
    );
  }
  text(
    `${input.businessName || "Kiosk"} · Purchase order ${input.poNumber}`,
    MARGIN,
    PAGE_H - 14,
    { size: 7.5, color: MUTED },
  );
  text("Generated by Kiosk", PAGE_W - MARGIN, PAGE_H - 14, {
    size: 7.5,
    color: MUTED,
    align: "right",
  });

  return doc.output("blob");
}
