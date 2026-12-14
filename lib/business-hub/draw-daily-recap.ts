import type { DailyRecapModel } from "@/lib/business-hub/daily-recap";

const FOREST = "#0D3B2E";
const INK = "#F4F2EC";
const MINT = "#C6F6DC";
const BEST = "#E4B8A6";
const QUIET = "rgba(244,242,236,0.38)";
const ABOVE = "rgba(244,242,236,0.72)";

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrap(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines.length > 0 ? lines : [""];
}

/**
 * A forest card for WhatsApp: the sentence, today's figure, the bars, the best day.
 * Totals only.
 */
export function drawDailyRecap(model: DailyRecapModel): HTMLCanvasElement {
  const width = 1080;
  const pad = 72;
  const inner = width - pad * 2;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = 1400;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  ctx.fillStyle = FOREST;
  ctx.fillRect(0, 0, width, canvas.height);
  ctx.fillStyle = INK;
  ctx.textBaseline = "top";

  let y = pad;
  const shop = model.shopName.trim() || "Today";
  ctx.font = "500 28px system-ui, sans-serif";
  ctx.fillStyle = "rgba(244,242,236,0.78)";
  const dateBit = model.shopName.trim() ? `  ·  ${model.dateLabel}` : model.dateLabel;
  const shopWidth = ctx.measureText(shop).width;
  const dateWidth = ctx.measureText(dateBit).width;
  if (model.shopName.trim() && shopWidth + dateWidth > inner) {
    ctx.fillText(shop, pad, y);
    y += 36;
    ctx.fillText(model.dateLabel, pad, y);
  } else if (model.shopName.trim()) {
    ctx.fillText(shop, pad, y);
    ctx.fillText(dateBit, pad + shopWidth, y);
  } else {
    ctx.fillText(model.dateLabel, pad, y);
  }
  y += 52;

  ctx.font = "600 34px system-ui, sans-serif";
  ctx.fillStyle = INK;
  const storyLines = wrap(ctx, model.story, inner).slice(0, 4);
  for (const line of storyLines) {
    ctx.fillText(line, pad, y);
    y += 46;
  }
  y += 28;

  ctx.font = "600 92px system-ui, sans-serif";
  ctx.fillStyle = INK;
  const figure = model.amountLine.replace(/^Today so far:\s*/, "");
  ctx.fillText(figure, pad, y);
  y += 120;

  if (model.paceLine) {
    ctx.font = "600 30px system-ui, sans-serif";
    ctx.fillStyle = model.paceLine.startsWith("-") ? BEST : MINT;
    ctx.fillText(model.paceLine, pad, y);
    y += 52;
  }

  const chartTop = y + 24;
  const chartHeight = 280;
  const bars = model.bars;
  const max = Math.max(...bars.map((bar) => bar.value), 1);
  const gap = 10;
  const barWidth =
    bars.length > 0 ? (inner - gap * (bars.length - 1)) / bars.length : inner;
  const average =
    bars.length > 0
      ? bars.reduce((sum, bar) => sum + bar.value, 0) / bars.length
      : 0;

  bars.forEach((bar, index) => {
    const h = bar.value <= 0 ? 8 : Math.max(12, (bar.value / max) * chartHeight);
    const x = pad + index * (barWidth + gap);
    const top = chartTop + chartHeight - h;
    ctx.fillStyle = bar.isToday ? MINT : bar.isBest ? BEST : bar.value >= average && average > 0 ? ABOVE : QUIET;
    roundRect(ctx, x, top, barWidth, h, 4);
    ctx.fill();
  });

  if (average > 0 && max > 0) {
    const lineY = chartTop + chartHeight - (average / max) * chartHeight;
    ctx.save();
    ctx.strokeStyle = "rgba(244,242,236,0.7)";
    ctx.setLineDash([10, 8]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(pad, lineY);
    ctx.lineTo(width - pad, lineY);
    ctx.stroke();
    ctx.restore();
    ctx.font = "500 22px system-ui, sans-serif";
    ctx.fillStyle = "rgba(244,242,236,0.8)";
    ctx.fillText("avg", width - pad - 48, lineY - 30);
  }

  y = chartTop + chartHeight + 36;
  ctx.font = "600 32px system-ui, sans-serif";
  ctx.fillStyle = BEST;
  ctx.fillText(model.bestLine ?? "No strongest day yet", pad, y);
  y += 56;

  ctx.font = "500 26px system-ui, sans-serif";
  ctx.fillStyle = "rgba(244,242,236,0.78)";
  ctx.fillText(model.windowLine, pad, y);
  y += 38;
  ctx.fillText(model.averageLine, pad, y);
  y += 72;

  ctx.font = "500 22px system-ui, sans-serif";
  ctx.fillStyle = "rgba(244,242,236,0.72)";
  ctx.fillText("Kiosk", pad, y);

  const used = y + 48;
  const trimmed = document.createElement("canvas");
  trimmed.width = width;
  trimmed.height = Math.max(used, 900);
  const out = trimmed.getContext("2d");
  if (!out) return canvas;
  out.drawImage(canvas, 0, 0);
  return trimmed;
}

export function canvasToPngBlob(canvas: HTMLCanvasElement): Blob {
  const dataUrl = canvas.toDataURL("image/png");
  const [head, body] = dataUrl.split(",");
  const mime = /:(.*?);/.exec(head ?? "")?.[1] ?? "image/png";
  const binary = atob(body ?? "");
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}
