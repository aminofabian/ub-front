/**
 * Purchase order PDF for a supplier replenishment order (jsPDF, loaded on demand).
 *
 * The document shares the invoice language: warm paper, one butter-yellow total
 * block, condensed display numbers, and quiet rules. It carries the business and
 * supplier details, product lines with quantities and prices where known, the
 * order total, and the draft status prominently.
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
  /** Who pressed Generate order. Shown when the page passes it through. */
  placedByName?: string | null;
  poNumber: string;
  orderDate?: string | null;
  status?: string | null;
  currency?: string | null;
  notes?: string | null;
  lines: SupplierOrderPdfLine[];
  total: number;
};

type Rgb = [number, number, number];
type PdfDoc = import("jspdf").jsPDF;

const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN = 16;
const RIGHT = PAGE_W - MARGIN;
const CONTENT_W = RIGHT - MARGIN;
const TOP = 14;
const CONTENT_BOTTOM = PAGE_H - 25;
const FOOTER_Y = PAGE_H - 14;
const PT_TO_MM = 25.4 / 72;

/** Palette shared with the invoice artwork: paper, ink, butter, one quiet rule. */
const PAPER: Rgb = [255, 252, 244];
const INK: Rgb = [25, 21, 15];
const MUTED: Rgb = [108, 98, 82];
const RULE: Rgb = [216, 208, 189];
const SOFT_RULE: Rgb = [233, 227, 212];
const BUTTER: Rgb = [245, 198, 60];
const BUTTER_INK: Rgb = [78, 58, 5];

const BODY = "helvetica";
const DISPLAY = "BarlowCondensed";
const DISPLAY_FILE = "BarlowCondensed-900.ttf";

function clean(value: string | null | undefined): string {
  return (value ?? "").trim();
}

function qtyText(value: number): string {
  if (!Number.isFinite(value)) return "0";
  return Number.isInteger(value)
    ? String(value)
    : value.toFixed(4).replace(/0+$/, "").replace(/\.$/, "");
}

function amountNumber(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return safe.toLocaleString("en-KE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function dateTimeText(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const datePart = date.toLocaleDateString("en-KE", {
    timeZone: "Africa/Nairobi",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  // A date-only string means a day, not midnight in Nairobi.
  if (!/[T ]\d{1,2}:\d{2}/.test(value)) return datePart;
  const timePart = date
    .toLocaleTimeString("en-KE", {
      timeZone: "Africa/Nairobi",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    })
    .toUpperCase()
    .replace(/\s+/g, " ");
  return `${datePart} · ${timePart}`;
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

function setDisplay(doc: PdfDoc, size: number, color: Rgb = INK): void {
  doc.setFont(DISPLAY, "normal");
  doc.setFontSize(size);
  doc.setTextColor(...color);
}

function setBody(
  doc: PdfDoc,
  size: number,
  opts?: { bold?: boolean; color?: Rgb },
): void {
  doc.setFont(BODY, opts?.bold ? "bold" : "normal");
  doc.setFontSize(size);
  doc.setTextColor(...(opts?.color ?? INK));
}

function fitDisplaySize(
  doc: PdfDoc,
  text: string,
  preferred: number,
  minimum: number,
  maxWidth: number,
): number {
  let size = preferred;
  doc.setFont(DISPLAY, "normal");
  doc.setFontSize(size);
  while (doc.getTextWidth(text) > maxWidth && size > minimum) {
    size -= 1;
    doc.setFontSize(size);
  }
  return size;
}

/**
 * Build the A4 purchase order PDF. Callers usually download or share the
 * returned Blob (see the review drawer).
 */
export async function buildSupplierOrderPdf(
  input: SupplierOrderPdfInput,
): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const { BARLOW_CONDENSED_900_BASE64 } = await import("./supplier-order-font");
  const doc = new jsPDF({ unit: "mm", format: "a4" });

  doc.addFileToVFS(DISPLAY_FILE, BARLOW_CONDENSED_900_BASE64);
  doc.addFont(DISPLAY_FILE, DISPLAY, "normal");

  const currency = (clean(input.currency) || "KES").toUpperCase();
  const businessName = clean(input.businessName) || "Kiosk";
  const supplierName = clean(input.supplierName) || "Supplier";
  const poNumber = clean(input.poNumber) || "Purchase order";
  const statusRaw = (clean(input.status) || "draft").toLowerCase();
  const isDraft = statusRaw === "draft";
  const statusWord = isDraft ? "DRAFT" : statusRaw.toUpperCase();
  const contactLine = [
    clean(input.supplierContactName),
    clean(input.supplierPhone),
  ]
    .filter(Boolean)
    .join(" · ");
  const orderedBy = clean(input.placedByName) || "—";
  const totalUnits = input.lines.reduce((total, line) => {
    const qty = Number(line.qty);
    return total + (Number.isFinite(qty) ? qty : 0);
  }, 0);
  const hasUnpricedLine = input.lines.some(
    (line) => !(line.unitPrice != null && Number(line.unitPrice) > 0),
  );

  const paintPage = () => {
    doc.setFillColor(...PAPER);
    doc.rect(0, 0, PAGE_W, PAGE_H, "F");
  };

  const addPage = () => {
    doc.addPage();
    paintPage();
  };

  paintPage();

  // ── Header: the buyer, its branch details, and the order identity ────────
  const wordmarkText = businessName;
  let wordmarkSize = fitDisplaySize(doc, wordmarkText, 31, 20, 112);
  let wordmarkLines: string[] = [wordmarkText];
  if (doc.getTextWidth(wordmarkText) > 112) {
    setDisplay(doc, 25);
    wordmarkLines = (doc.splitTextToSize(wordmarkText, 112) as string[]).slice(0, 2);
    wordmarkSize = 25;
  }
  setDisplay(doc, wordmarkSize);
  const wordmarkBase = TOP + (wordmarkSize >= 28 ? 9.4 : 8.5);
  for (const [index, line] of wordmarkLines.entries()) {
    doc.text(line, MARGIN, wordmarkBase + index * (wordmarkSize * PT_TO_MM * 0.9));
  }

  setBody(doc, 7.6, { bold: true });
  doc.text("PURCHASE ORDER", RIGHT, TOP + 4.6, { align: "right" });
  const poSize = fitDisplaySize(doc, poNumber, 18, 11, 58);
  setDisplay(doc, poSize);
  doc.text(poNumber, RIGHT, TOP + 13.5, { align: "right" });

  let detailsY = wordmarkBase + (wordmarkLines.length - 1) * (wordmarkSize * PT_TO_MM * 0.9) + 5.0;
  let detailsLastY = detailsY - 5.0;
  const detailRows = [
    [clean(input.branchName), clean(input.businessAddress)].filter(Boolean).join(" · "),
    [clean(input.businessPhone), clean(input.businessEmail)].filter(Boolean).join(" · "),
  ].filter(Boolean);
  if (detailRows.length) {
    setBody(doc, 7.7, { color: MUTED });
    for (const row of detailRows) {
      const wrapped = (doc.splitTextToSize(row, 110) as string[]).slice(0, 3);
      for (const line of wrapped) {
        doc.text(line, MARGIN, detailsY);
        detailsLastY = detailsY;
        detailsY += 3.5;
      }
    }
  }
  const heroTop = Math.max(detailsLastY, TOP + 13.5) + 4.8;

  // ── Total block ──────────────────────────────────────────────────────────
  const HERO_H = 45;
  const rightBlockW = 52;
  const dividerX = RIGHT - 6 - rightBlockW;
  const heroLeftX = MARGIN + 6;
  const heroRightX = dividerX + 5;
  doc.setFillColor(...BUTTER);
  doc.rect(MARGIN, heroTop, CONTENT_W, HERO_H, "F");

  setBody(doc, 7.5, { bold: true, color: BUTTER_INK });
  doc.text("ORDER TOTAL", heroLeftX, heroTop + 7);

  const amount = amountNumber(input.total);
  const [wholeText, centsText = "00"] = amount.split(".");
  const amountBaseline = heroTop + 36.2;
  const maxAmountWidth = dividerX - 5 - heroLeftX;
  let mainSize = 58;
  let centsSize = 24;
  let currencySize = 14;
  const measureAmount = () => {
    doc.setFont(BODY, "bold");
    doc.setFontSize(currencySize);
    const currencyW = doc.getTextWidth(currency);
    doc.setFont(DISPLAY, "normal");
    doc.setFontSize(mainSize);
    const wholeW = doc.getTextWidth(wholeText);
    doc.setFontSize(centsSize);
    const centsW = doc.getTextWidth(`.${centsText}`);
    return currencyW + 2.4 + wholeW + centsW;
  };
  while (measureAmount() > maxAmountWidth && mainSize > 30) {
    mainSize -= 1;
    centsSize = Math.max(12, Math.round(mainSize * 0.41));
    currencySize = Math.max(8, Math.round(mainSize * 0.23));
  }
  doc.setFont(BODY, "bold");
  doc.setFontSize(currencySize);
  doc.setTextColor(...INK);
  doc.text(currency, heroLeftX, amountBaseline);
  const amountX = heroLeftX + doc.getTextWidth(currency) + 2.4;
  setDisplay(doc, mainSize);
  doc.text(wholeText, amountX, amountBaseline);
  const centsX = amountX + doc.getTextWidth(wholeText);
  setDisplay(doc, centsSize);
  doc.text(`.${centsText}`, centsX, amountBaseline);

  doc.setDrawColor(...BUTTER_INK);
  doc.setLineWidth(0.2);
  doc.line(dividerX, heroTop + 6.5, dividerX, heroTop + HERO_H - 6.5);

  const unitsLabel = totalUnits === 1 ? "unit" : "units";
  const unitsText = qtyText(totalUnits);
  let unitsSize = 27;
  doc.setFont(DISPLAY, "normal");
  doc.setFontSize(unitsSize);
  while (doc.getTextWidth(unitsText) > rightBlockW - 16 && unitsSize > 16) {
    unitsSize -= 1;
    doc.setFontSize(unitsSize);
  }
  setDisplay(doc, unitsSize);
  doc.text(unitsText, heroRightX, heroTop + 14);
  const unitsWordX = heroRightX + doc.getTextWidth(unitsText) + 1.8;
  setBody(doc, 10.6, { bold: true });
  doc.text(unitsLabel, unitsWordX, heroTop + 14);
  setBody(doc, 8.4, { bold: true });
  doc.text(
    `${input.lines.length} ${input.lines.length === 1 ? "line" : "lines"}`,
    heroRightX,
    heroTop + 19.6,
  );

  setBody(doc, 7.2, { bold: true, color: BUTTER_INK });
  doc.text("STATUS", heroRightX, heroTop + 28.6);
  let statusSize = 19;
  doc.setFont(BODY, "bold");
  doc.setFontSize(statusSize);
  while (doc.getTextWidth(statusWord) > rightBlockW - 2 && statusSize > 11) {
    statusSize -= 1;
    doc.setFontSize(statusSize);
  }
  doc.setTextColor(...INK);
  doc.text(statusWord, heroRightX, heroTop + 37.2);
  if (isDraft) {
    setBody(doc, 7.8, { bold: true, color: BUTTER_INK });
    doc.text("NOT SENT", heroRightX, heroTop + 42.2);
  }

  const heroBottom = heroTop + HERO_H;

  // ── Order facts ──────────────────────────────────────────────────────────
  const metaLabelY = heroBottom + 8.4;
  const metaValueY = metaLabelY + 4.9;
  const SUPP_X = 68;
  const ORDERED_X = 146;
  const supplierWrapW = ORDERED_X - SUPP_X - 7;
  const orderedWrapW = RIGHT - ORDERED_X;
  let metaBottom = metaValueY;

  setBody(doc, 7.2, { bold: true, color: MUTED });
  doc.text("ISSUED", MARGIN, metaLabelY);
  doc.text("SUPPLIER", SUPP_X, metaLabelY);
  doc.text("ORDERED BY", ORDERED_X, metaLabelY);

  setBody(doc, 10.3, { bold: true });
  doc.text(dateTimeText(input.orderDate), MARGIN, metaValueY);

  setBody(doc, 10.3, { bold: true });
  const supplierLines = doc.splitTextToSize(supplierName, supplierWrapW) as string[];
  let supplierY = metaValueY;
  for (const line of supplierLines) {
    doc.text(line, SUPP_X, supplierY);
    supplierY += 4.4;
  }
  metaBottom = Math.max(metaBottom, supplierY - 4.4);
  if (contactLine) {
    setBody(doc, 8, { color: MUTED });
    const contactLines = doc.splitTextToSize(contactLine, supplierWrapW) as string[];
    supplierY += 0.4;
    for (const line of contactLines) {
      doc.text(line, SUPP_X, supplierY);
      supplierY += 3.4;
    }
    metaBottom = Math.max(metaBottom, supplierY - 3.4);
  }

  setBody(doc, 10.3, { bold: true });
  const orderedLines = doc.splitTextToSize(orderedBy, orderedWrapW) as string[];
  let orderedY = metaValueY;
  for (const line of orderedLines) {
    doc.text(line, ORDERED_X, orderedY);
    orderedY += 4.4;
  }
  metaBottom = Math.max(metaBottom, orderedY - 4.4);

  // ── Items ────────────────────────────────────────────────────────────────
  const itemsHeadingY = metaBottom + 11.8;
  setDisplay(doc, 23);
  doc.text("Order items", MARGIN, itemsHeadingY);
  setBody(doc, 8.2, { bold: true, color: MUTED });
  doc.text(`Prices in ${currency}`, RIGHT, itemsHeadingY, { align: "right" });

  const QTY_R = 134;
  const UNIT_R = 161;
  const TOTAL_R = RIGHT;
  const NAME_W = QTY_R - MARGIN - 13;
  const HEADER_SIZE = 7.2;

  const drawTableHead = (lineTop: number): number => {
    doc.setDrawColor(...INK);
    doc.setLineWidth(0.55);
    doc.line(MARGIN, lineTop, RIGHT, lineTop);
    const labelsY = lineTop + 4.35;
    setBody(doc, HEADER_SIZE, { bold: true, color: MUTED });
    doc.text("ITEM / SKU", MARGIN, labelsY);
    doc.text("QTY", QTY_R, labelsY, { align: "right" });
    doc.text(`UNIT · ${currency}`, UNIT_R, labelsY, { align: "right" });
    doc.text(`LINE TOTAL · ${currency}`, TOTAL_R, labelsY, { align: "right" });
    doc.setDrawColor(...INK);
    doc.setLineWidth(0.22);
    doc.line(MARGIN, labelsY + 2, RIGHT, labelsY + 2);
    return labelsY + 2;
  };

  const drawContinuationMasthead = () => {
    setDisplay(doc, 20);
    doc.text(businessName, MARGIN, TOP + 7.2);
    setBody(doc, 7.4, { bold: true });
    doc.text(
      `PURCHASE ORDER · ${poNumber}${isDraft ? " · DRAFT" : ""}`,
      RIGHT,
      TOP + 7.2,
      { align: "right" },
    );
    doc.setDrawColor(...RULE);
    doc.setLineWidth(0.25);
    doc.line(MARGIN, TOP + 10.4, RIGHT, TOP + 10.4);
  };

  const drawContinuationHeader = (): number => {
    drawContinuationMasthead();
    return drawTableHead(TOP + 15.8);
  };

  let rowTop = drawTableHead(itemsHeadingY + 2.6);
  const NAME_SIZE = 10.4;
  const SKU_SIZE = 6.8;
  const nameLineH = NAME_SIZE * PT_TO_MM * 1.13;
  const skuLineH = SKU_SIZE * PT_TO_MM * 1.25;
  const rowPadTop = 2.15;
  const rowPadBottom = 1.85;

  for (const [index, line] of input.lines.entries()) {
    const itemName = clean(line.name) || "Item";
    const itemSku = clean(line.sku);
    setBody(doc, NAME_SIZE, { bold: true });
    const nameLines = doc.splitTextToSize(itemName, NAME_W) as string[];
    let skuLines: string[] = [];
    if (itemSku) {
      doc.setFont("courier", "normal");
      doc.setFontSize(SKU_SIZE);
      skuLines = doc.splitTextToSize(itemSku, NAME_W) as string[];
    }
    const rowHeight =
      rowPadTop +
      nameLines.length * nameLineH +
      (skuLines.length ? 0.55 + skuLines.length * skuLineH : 0) +
      rowPadBottom;

    if (rowTop + rowHeight > CONTENT_BOTTOM) {
      addPage();
      rowTop = drawContinuationHeader();
    }

    setBody(doc, NAME_SIZE, { bold: true });
    let nameY = rowTop + rowPadTop + nameLineH * 0.82;
    for (const nameLine of nameLines) {
      doc.text(nameLine, MARGIN, nameY);
      nameY += nameLineH;
    }
    if (skuLines.length) {
      doc.setFont("courier", "normal");
      doc.setFontSize(SKU_SIZE);
      doc.setTextColor(...MUTED);
      let skuY = nameY - nameLineH + 3.9;
      for (const skuLine of skuLines) {
        doc.text(skuLine, MARGIN, skuY);
        skuY += skuLineH;
      }
    }

    const numberY = rowTop + rowPadTop + nameLineH * 0.82;
    const qty = Number(line.qty);
    setDisplay(doc, 15.5);
    doc.text(qtyText(Number.isFinite(qty) ? qty : 0), QTY_R, numberY, { align: "right" });

    const priceKnown = line.unitPrice != null && Number(line.unitPrice) > 0;
    setBody(doc, 9.6, { color: priceKnown ? INK : MUTED });
    doc.text(
      priceKnown ? amountNumber(Number(line.unitPrice)) : "—",
      UNIT_R,
      numberY,
      { align: "right" },
    );
    setDisplay(doc, 14.2);
    doc.setTextColor(...(priceKnown ? INK : MUTED));
    doc.text(
      priceKnown ? amountNumber(Number(line.lineTotal)) : "—",
      TOTAL_R,
      numberY,
      { align: "right" },
    );

    const borderColor = index === input.lines.length - 1 ? INK : SOFT_RULE;
    doc.setDrawColor(...borderColor);
    doc.setLineWidth(index === input.lines.length - 1 ? 0.55 : 0.22);
    rowTop += rowHeight;
    doc.line(MARGIN, rowTop, RIGHT, rowTop);
  }

  if (!input.lines.length) {
    setBody(doc, 9, { color: MUTED });
    doc.text("No items on this order.", MARGIN, rowTop + 7);
    rowTop += 12;
  }

  let y = rowTop + 5.5;

  const ensureSpace = (height: number) => {
    if (y + height > CONTENT_BOTTOM) {
      addPage();
      // A light continuation masthead: no heading and no table columns.
      drawContinuationMasthead();
      y = TOP + 19;
    }
  };

  const notes = clean(input.notes);
  if (notes) {
    setBody(doc, 9.1);
    const noteLines = doc.splitTextToSize(notes, 132) as string[];
    ensureSpace(10.5);
    setBody(doc, 7.2, { bold: true, color: MUTED });
    doc.text("NOTES", MARGIN, y + 2.2);
    y += 6.2;
    setBody(doc, 9.1);
    for (const [index, line] of noteLines.entries()) {
      if (index > 0 && y + 4.5 > CONTENT_BOTTOM) {
        addPage();
        drawContinuationMasthead();
        y = TOP + 19;
      }
      doc.text(line, MARGIN, y);
      y += 4.5;
    }
    y += 3.5;
  }

  if (hasUnpricedLine) {
    const warning =
      "— means no unit price is recorded for that product; the total does not include it.";
    setBody(doc, 7.7, { color: MUTED });
    const warningLines = doc.splitTextToSize(warning, CONTENT_W) as string[];
    ensureSpace(warningLines.length * 3.7 + 2);
    for (const line of warningLines) {
      doc.text(line, MARGIN, y);
      y += 3.7;
    }
  }

  // ── Page footer: identity on the left, provenance and page number right ──
  const pageCount = doc.getNumberOfPages();
  for (let page = 1; page <= pageCount; page += 1) {
    doc.setPage(page);
    doc.setDrawColor(...RULE);
    doc.setLineWidth(0.25);
    doc.line(MARGIN, FOOTER_Y - 4.2, RIGHT, FOOTER_Y - 4.2);
    setBody(doc, 7.1, { color: MUTED });
    doc.text(`${businessName} · Purchase order ${poNumber}`, MARGIN, FOOTER_Y);
    doc.text(
      `Generated by Kiosk · Page ${page} of ${pageCount}`,
      RIGHT,
      FOOTER_Y,
      { align: "right" },
    );
  }

  doc.setProperties({
    title: `${businessName} — Purchase order ${poNumber}`,
    subject: isDraft
      ? "Generated supplier purchase order (draft — not sent)"
      : `Generated supplier purchase order (${statusRaw})`,
    author: businessName,
    creator: "Kiosk",
  });

  return doc.output("blob");
}
