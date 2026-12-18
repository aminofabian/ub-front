/**
 * Designed 80 mm supply invoice as an ESC/POS raster.
 * Text mode cannot set the large amount, the rules, or the item table
 * in invoice-redesign/previous-owing/thermal-80mm-example.html.
 */

import { rasterToEscPos } from "@/lib/receipt-watermark";
import {
  formatSupplyInvoiceDue,
  formatSupplyInvoiceStamp,
  formatSupplyPhone,
  formatSupplyPortalLabel,
  splitSupplyAmount,
  type SupplyInvoiceReceiptSnapshot,
} from "@/lib/supply-invoice-receipt";

const CUT_TAIL = new Uint8Array([0x1b, 0x64, 0x08, 0x1d, 0x56, 0x01]);
const INIT = new Uint8Array([0x1b, 0x40]);
const ALIGN_LEFT = new Uint8Array([0x1b, 0x61, 0x00]);

function paperDots(widthMm: number): { px: number; mm: number } {
  if (widthMm <= 58) return { px: 384, mm: 58 };
  return { px: 576, mm: 80 };
}

function qtyLabel(quantity: number): string {
  if (!Number.isFinite(quantity)) return "0";
  const rounded = Math.round(quantity * 1000) / 1000;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

function face(weight: number, sizePx: number, condensed = false): string {
  const family = condensed
    ? '"Arial Narrow", "Avenir Next Condensed", "Helvetica Neue", Arial, sans-serif'
    : '"Avenir Next", "Helvetica Neue", Arial, sans-serif';
  return `${weight} ${Math.max(8, sizePx)}px ${family}`;
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  value: string,
  maxWidth: number,
): string[] {
  const words = value.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width <= maxWidth || !line) {
      line = next;
      continue;
    }
    lines.push(line);
    line = word;
  }
  if (line) lines.push(line);
  return lines;
}

function paintSupplyInvoice(
  snapshot: SupplyInvoiceReceiptSnapshot,
  widthPx: number,
  paperMm: number,
): { width: number; height: number; pixels: Uint8Array } | null {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;

  const mm = (n: number) => (n * widthPx) / paperMm;
  const pt = (n: number) => mm(n * 0.352778);
  const pad = mm(4);
  const inner = widthPx - pad * 2;
  const invoiceRef = snapshot.sessionId.slice(0, 8).toUpperCase();
  const amount = splitSupplyAmount(snapshot.grandTotal);
  const units = snapshot.lines.reduce((sum, line) => sum + line.quantity, 0);
  const itemCount = snapshot.lines.length;
  const sharedPrice =
    snapshot.lines.length > 0 &&
    snapshot.lines.every(
      (line) => line.unitCost.toFixed(2) === snapshot.lines[0]?.unitCost.toFixed(2),
    )
      ? snapshot.lines[0]?.unitCost
      : null;
  const supplier = snapshot.supplierCode
    ? `${snapshot.supplierName} · ${snapshot.supplierCode}`
    : snapshot.supplierName;
  const portal = snapshot.portalUrl?.trim()
    ? formatSupplyPortalLabel(snapshot.portalUrl)
    : "";

  const layout = (draw: boolean): number => {
    ctx.fillStyle = "#000";
    ctx.textBaseline = "top";
    if (draw) {
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, widthPx, canvas.height);
      ctx.fillStyle = "#000";
    }

    const ink = (
      value: string,
      x: number,
      top: number,
      style: string,
      align: "left" | "right" = "left",
    ) => {
      ctx.font = style;
      const width = ctx.measureText(value).width;
      const left = align === "right" ? x - width : x;
      if (draw) ctx.fillText(value, left, top);
      return width;
    };
    const rule = (top: number, thickness: number) => {
      if (draw) ctx.fillRect(pad, top, inner, Math.max(1, thickness));
    };

    let y = pad;

    let wordSize = pt(20);
    ctx.font = face(900, wordSize, true);
    while (wordSize > pt(13) && ctx.measureText(snapshot.businessName).width > inner) {
      wordSize -= 1;
      ctx.font = face(900, wordSize, true);
    }
    for (const line of wrapText(ctx, snapshot.businessName, inner)) {
      ink(line, pad, y, face(900, wordSize, true));
      y += wordSize * 0.92;
    }
    if (snapshot.branchName.trim()) {
      y += mm(0.8);
      ink(snapshot.branchName, pad, y, face(700, pt(9)));
      y += pt(11);
    }

    y += mm(1.6);
    ink("SUPPLY INVOICE", pad, y + pt(2.5), face(800, pt(8)));
    ink(`#${invoiceRef}`, pad + inner, y, face(800, pt(12.5), true), "right");
    y += pt(14) + mm(2.4);

    rule(y, mm(0.7));
    y += mm(2.6);
    ink("AMOUNT DUE", pad, y, face(800, pt(8.5)));
    y += pt(11);
    const big = pt(amount.whole.length > 5 ? 36 : 46);
    const curTop = y + big * 0.55;
    const curWidth = ink(snapshot.currency, pad, curTop, face(800, pt(15)));
    ink(amount.whole, pad + curWidth + mm(2), y, face(900, big, true));
    ctx.font = face(900, big, true);
    const wholeWidth = ctx.measureText(amount.whole).width;
    ink(
      amount.decimal,
      pad + curWidth + mm(2) + wholeWidth,
      y + big * 0.52,
      face(800, pt(22), true),
    );
    y += big * 0.86 + mm(1.8);
    ink("Pay within 48 hours.", pad, y, face(800, pt(8.8)));
    y += pt(11);
    const due = formatSupplyInvoiceDue(snapshot.receivedAt);
    if (due) {
      ink(`Due ${due}`, pad, y, face(700, pt(8.8)));
      y += pt(11);
    }
    y += mm(1.2);
    rule(y, mm(0.3));
    y += mm(2.4);

    const count = `${qtyLabel(units)} units`;
    const countWidth = ink(count, pad, y, face(800, pt(14), true));
    ink(
      `  ·  ${itemCount} item${itemCount === 1 ? "" : "s"}`,
      pad + countWidth,
      y + pt(4.2),
      face(700, pt(8)),
    );
    y += pt(16) + mm(2);

    const meta: Array<[string, string]> = [
      ["Supplier", supplier],
      ["Issued", formatSupplyInvoiceStamp(snapshot.receivedAt)],
    ];
    if (snapshot.receivedByName) meta.push(["Received by", snapshot.receivedByName]);
    const labelCol = mm(28);
    for (const [label, value] of meta) {
      ink(label.toUpperCase(), pad, y + pt(1), face(800, pt(7.6)));
      ctx.font = face(700, pt(9.8));
      const valueLines = wrapText(ctx, value, inner - labelCol);
      for (const valueLine of valueLines) {
        ink(valueLine, pad + labelCol, y, face(700, pt(9.8)));
        y += pt(12);
      }
    }

    y += mm(2);
    ink("Received", pad, y, face(800, pt(18), true));
    if (sharedPrice != null) {
      ink(
        `KES ${sharedPrice.toFixed(2)} each`,
        pad + inner,
        y + pt(6),
        face(700, pt(8)),
        "right",
      );
    }
    y += pt(20);

    const totalCol = mm(22);
    const qtyCol = mm(14);
    rule(y, mm(0.45));
    y += mm(1.5);
    ink("ITEM / SKU", pad, y, face(800, pt(7.2)));
    ink("QTY", pad + inner - totalCol - mm(2), y, face(800, pt(7.2)), "right");
    ink("TOTAL · KES", pad + inner, y, face(800, pt(7.2)), "right");
    y += pt(9);
    rule(y, mm(0.25));
    y += mm(0.4);

    const nameWidth = inner - totalCol - qtyCol - mm(2);
    const rows = [
      ...snapshot.lines.map((line) => ({
        name: line.description,
        sku: line.sku?.trim() || "",
        each: sharedPrice == null ? `${line.unitCost.toFixed(2)} each` : "",
        qty: qtyLabel(line.quantity),
        total: line.lineTotal.toFixed(2),
      })),
      ...snapshot.extras.map((extra) => {
        const category = extra.category.charAt(0).toUpperCase() + extra.category.slice(1);
        return {
          name: extra.description ? `${category}: ${extra.description}` : category,
          sku: "",
          each: "",
          qty: "",
          total: extra.amount.toFixed(2),
        };
      }),
    ];

    rows.forEach((row, index) => {
      const top = y + mm(1.2);
      ctx.font = face(700, pt(11));
      const names = wrapText(ctx, row.name, nameWidth);
      let textBottom = top;
      names.forEach((nameLine, nameIndex) => {
        ink(nameLine, pad, top + nameIndex * pt(12.2), face(700, pt(11)));
        textBottom = top + nameIndex * pt(12.2) + pt(12);
      });
      if (row.sku) {
        ink(row.sku, pad, textBottom, face(600, pt(7), true));
        textBottom += pt(9);
      }
      if (row.each) {
        ink(row.each, pad, textBottom, face(600, pt(7), true));
        textBottom += pt(9);
      }
      const numTop = top + Math.max(0, (textBottom - top - pt(16)) / 2);
      if (row.qty) {
        ink(row.qty, pad + inner - totalCol - mm(2), numTop, face(800, pt(16), true), "right");
      }
      ink(row.total, pad + inner, numTop + pt(1), face(800, pt(15), true), "right");
      y = Math.max(textBottom, numTop + pt(18)) + mm(1);
      rule(y, index === rows.length - 1 ? mm(0.5) : mm(0.2));
      y += index === rows.length - 1 ? mm(0.5) : mm(0.2);
    });

    y += mm(3);
    rule(y, mm(0.7));
    y += mm(3);
    ink("Goods received in good order.", pad, y, face(700, pt(8.8)));
    y += pt(12);

    if (snapshot.tillNumber?.trim()) {
      y += mm(1.4);
      ink("PAY TO TILL", pad, y, face(800, pt(7.2)));
      y += pt(10);
      ink(snapshot.tillNumber.trim(), pad, y, face(800, pt(14), true));
      y += pt(16);
    }
    if (snapshot.branchPhone?.trim()) {
      y += mm(1.2);
      ink("PAYMENT QUERIES OR DELAYS", pad, y, face(800, pt(7.2)));
      y += pt(10);
      ink(formatSupplyPhone(snapshot.branchPhone), pad, y, face(800, pt(16), true));
      y += pt(18);
    } else if (snapshot.contactNote.trim()) {
      y += mm(1.2);
      ink(snapshot.contactNote.trim(), pad, y, face(700, pt(8.8)));
      y += pt(12);
    }
    if (portal) {
      y += mm(1.2);
      ink("TRACK & NOTES", pad, y, face(800, pt(7.2)));
      y += pt(10);
      ctx.font = face(700, pt(9.6));
      for (const urlLine of wrapText(ctx, portal, inner)) {
        const width = ink(urlLine, pad, y, face(700, pt(9.6)));
        if (draw) ctx.fillRect(pad, y + pt(10.4), width, Math.max(1, mm(0.25)));
        y += pt(13);
      }
    }

    return y + pad;
  };

  canvas.width = widthPx;
  canvas.height = 32;
  const height = Math.ceil(layout(false));
  canvas.width = widthPx;
  canvas.height = Math.max(1, height);
  layout(true);

  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const pixels = new Uint8Array(canvas.width * canvas.height);
  for (let i = 0; i < pixels.length; i++) {
    const offset = i * 4;
    const alpha = image.data[offset + 3] ?? 0;
    const luma =
      ((image.data[offset] ?? 255) +
        (image.data[offset + 1] ?? 255) +
        (image.data[offset + 2] ?? 255)) /
      3;
    if (alpha > 40 && luma < 188) pixels[i] = 1;
  }
  return { width: canvas.width, height: canvas.height, pixels };
}

/** Null when this runtime cannot draw (tests, the server). */
export function buildSupplyInvoiceRasterEscPos(
  snapshot: SupplyInvoiceReceiptSnapshot,
  widthMm = 80,
): Uint8Array | null {
  if (typeof document === "undefined") return null;
  const paper = paperDots(widthMm);
  const picture = paintSupplyInvoice(snapshot, paper.px, paper.mm);
  if (!picture) return null;
  const raster = rasterToEscPos(picture.pixels, picture.width, picture.height);
  const tail = new Uint8Array([0x0a, 0x0a]);
  const bytes = new Uint8Array(
    INIT.length + ALIGN_LEFT.length + raster.length + tail.length + CUT_TAIL.length,
  );
  let offset = 0;
  bytes.set(INIT, offset);
  offset += INIT.length;
  bytes.set(ALIGN_LEFT, offset);
  offset += ALIGN_LEFT.length;
  bytes.set(raster, offset);
  offset += raster.length;
  bytes.set(tail, offset);
  offset += tail.length;
  bytes.set(CUT_TAIL, offset);
  return bytes;
}
