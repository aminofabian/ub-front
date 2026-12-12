/**
 * Diagonal dotted "FORWARDED" stamped across a department-invoice raster.
 * Each letter is a grid of dots, repeated until the slip is covered.
 * The bytes are ESC/POS raster bands (GS v 0) so a thermal till can print them.
 */

/** 5×7 glyphs, one row per entry, bit 4 is the left column. */
const GLYPH: Record<string, number[]> = {
  " ": [0, 0, 0, 0, 0, 0, 0],
  "?": [0b01110, 0b10001, 0b00001, 0b00010, 0b00100, 0, 0b00100],
  ".": [0, 0, 0, 0, 0, 0b01100, 0b01100],
  "-": [0, 0, 0, 0b11111, 0, 0, 0],
  ":": [0, 0b01100, 0b01100, 0, 0b01100, 0b01100, 0],
  "/": [0b00001, 0b00010, 0b00010, 0b00100, 0b01000, 0b01000, 0b10000],
  ",": [0, 0, 0, 0, 0b01100, 0b01100, 0b01000],
  "=": [0, 0, 0b11111, 0, 0b11111, 0, 0],
  "0": [0b01110, 0b10001, 0b10011, 0b10101, 0b11001, 0b10001, 0b01110],
  "1": [0b00100, 0b01100, 0b00100, 0b00100, 0b00100, 0b00100, 0b01110],
  "2": [0b01110, 0b10001, 0b00001, 0b00010, 0b00100, 0b01000, 0b11111],
  "3": [0b11111, 0b00010, 0b00100, 0b00010, 0b00001, 0b10001, 0b01110],
  "4": [0b00010, 0b00110, 0b01010, 0b10010, 0b11111, 0b00010, 0b00010],
  "5": [0b11111, 0b10000, 0b11110, 0b00001, 0b00001, 0b10001, 0b01110],
  "6": [0b00110, 0b01000, 0b10000, 0b11110, 0b10001, 0b10001, 0b01110],
  "7": [0b11111, 0b00001, 0b00010, 0b00100, 0b01000, 0b01000, 0b01000],
  "8": [0b01110, 0b10001, 0b10001, 0b01110, 0b10001, 0b10001, 0b01110],
  "9": [0b01110, 0b10001, 0b10001, 0b01111, 0b00001, 0b00010, 0b01100],
  A: [0b01110, 0b10001, 0b10001, 0b11111, 0b10001, 0b10001, 0b10001],
  B: [0b11110, 0b10001, 0b10001, 0b11110, 0b10001, 0b10001, 0b11110],
  C: [0b01110, 0b10001, 0b10000, 0b10000, 0b10000, 0b10001, 0b01110],
  D: [0b11110, 0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b11110],
  E: [0b11111, 0b10000, 0b10000, 0b11110, 0b10000, 0b10000, 0b11111],
  F: [0b11111, 0b10000, 0b10000, 0b11110, 0b10000, 0b10000, 0b10000],
  G: [0b01110, 0b10001, 0b10000, 0b10111, 0b10001, 0b10001, 0b01110],
  H: [0b10001, 0b10001, 0b10001, 0b11111, 0b10001, 0b10001, 0b10001],
  I: [0b01110, 0b00100, 0b00100, 0b00100, 0b00100, 0b00100, 0b01110],
  J: [0b00111, 0b00010, 0b00010, 0b00010, 0b00010, 0b10010, 0b01100],
  K: [0b10001, 0b10010, 0b10100, 0b11000, 0b10100, 0b10010, 0b10001],
  L: [0b10000, 0b10000, 0b10000, 0b10000, 0b10000, 0b10000, 0b11111],
  M: [0b10001, 0b11011, 0b10101, 0b10101, 0b10001, 0b10001, 0b10001],
  N: [0b10001, 0b11001, 0b10101, 0b10011, 0b10001, 0b10001, 0b10001],
  O: [0b01110, 0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b01110],
  P: [0b11110, 0b10001, 0b10001, 0b11110, 0b10000, 0b10000, 0b10000],
  Q: [0b01110, 0b10001, 0b10001, 0b10001, 0b10101, 0b10010, 0b01101],
  R: [0b11110, 0b10001, 0b10001, 0b11110, 0b10100, 0b10010, 0b10001],
  S: [0b01111, 0b10000, 0b10000, 0b01110, 0b00001, 0b00001, 0b11110],
  T: [0b11111, 0b00100, 0b00100, 0b00100, 0b00100, 0b00100, 0b00100],
  U: [0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b01110],
  V: [0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b01010, 0b00100],
  W: [0b10001, 0b10001, 0b10001, 0b10101, 0b10101, 0b10101, 0b01010],
  X: [0b10001, 0b10001, 0b01010, 0b00100, 0b01010, 0b10001, 0b10001],
  Y: [0b10001, 0b10001, 0b01010, 0b00100, 0b00100, 0b00100, 0b00100],
  Z: [0b11111, 0b00001, 0b00010, 0b00100, 0b01000, 0b10000, 0b11111],
};

const WORD = "FORWARDED";
const CELL_W = 12;
const CELL_H = 18;

function glyphBit(ch: string, col: number, row: number): boolean {
  const rows = GLYPH[ch] ?? GLYPH["?"];
  if (!rows || row < 0 || row > 6 || col < 0 || col > 4) return false;
  return ((rows[row]! >> (4 - col)) & 1) === 1;
}

function mod(n: number, m: number): number {
  const r = n % m;
  return r < 0 ? r + m : r;
}

/**
 * True when this pixel is one of the dots in the diagonal FORWARDED stamp.
 * The stamp is tiled so every part of the slip is crossed by the word.
 */
export function isForwardedDot(x: number, y: number, width: number, height: number): boolean {
  if (x < 0 || y < 0 || x >= width || y >= height) return false;
  const angle = (-32 * Math.PI) / 180;
  const cos = Math.cos(-angle);
  const sin = Math.sin(-angle);
  const scale = Math.max(8, Math.round(width / 36));
  const dot = Math.max(4, Math.floor(scale / 2.5));
  const pitchX = 6 * scale;
  const pitchY = 8 * scale;
  const wordW = WORD.length * pitchX;
  const dx = x - (width - 1) / 2;
  const dy = y - (height - 1) / 2;
  const lx = dx * cos - dy * sin;
  const ly = dx * sin + dy * cos;
  const tx = mod(lx, wordW);
  const ty = mod(ly, pitchY);
  const letter = Math.floor(tx / pitchX);
  const gx = tx - letter * pitchX;
  const col = Math.floor(gx / scale);
  const row = Math.floor(ty / scale);
  if (!glyphBit(WORD[letter] ?? "?", col, row)) return false;
  const inset = (scale - dot) / 2;
  const ox = gx - col * scale;
  const oy = ty - row * scale;
  return ox >= inset && ox < inset + dot && oy >= inset && oy < inset + dot;
}

function paintGlyph(
  pixels: Uint8Array,
  width: number,
  height: number,
  ch: string,
  originX: number,
  originY: number,
): void {
  const scale = 2;
  for (let row = 0; row < 7; row++) {
    for (let col = 0; col < 5; col++) {
      if (!glyphBit(ch, col, row)) continue;
      const x0 = originX + col * scale;
      const y0 = originY + row * scale;
      for (let dy = 0; dy < scale; dy++) {
        const y = y0 + dy;
        if (y < 0 || y >= height) continue;
        for (let dx = 0; dx < scale; dx++) {
          const x = x0 + dx;
          if (x < 0 || x >= width) continue;
          pixels[y * width + x] = 1;
        }
      }
    }
  }
}

/** Receipt text as a 1-bit picture. No watermark. */
export function renderReceiptRaster(
  lines: string[],
  charColumns: number,
): { width: number; height: number; pixels: Uint8Array } {
  const columns = Math.max(1, charColumns);
  const width = columns * CELL_W;
  const height = Math.max(CELL_H, lines.length * CELL_H + 8);
  const pixels = new Uint8Array(width * height);
  for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
    const line = (lines[lineIndex] ?? "").toUpperCase();
    const y = 2 + lineIndex * CELL_H;
    const count = Math.min(line.length, columns);
    for (let i = 0; i < count; i++) {
      const ch = line[i] ?? " ";
      paintGlyph(pixels, width, height, GLYPH[ch] ? ch : ch === " " ? " " : "?", i * CELL_W + 1, y);
    }
  }
  return { width, height, pixels };
}

/** Receipt text, then a dotted FORWARDED across the whole picture. */
export function renderForwardedReceiptRaster(
  lines: string[],
  charColumns: number,
): { width: number; height: number; pixels: Uint8Array } {
  const picture = renderReceiptRaster(lines, charColumns);
  stampForwardedDots(picture.pixels, picture.width, picture.height);
  return picture;
}

/** Dotted FORWARDED, repeated on a diagonal until the picture is covered. */
function stampForwardedDots(pixels: Uint8Array, width: number, height: number): void {
  const angle = (-32 * Math.PI) / 180;
  const cos = Math.cos(-angle);
  const sin = Math.sin(-angle);
  const scale = Math.max(8, Math.round(width / 36));
  const dot = Math.max(4, Math.floor(scale / 2.5));
  const pitchX = 6 * scale;
  const pitchY = 8 * scale;
  const wordW = WORD.length * pitchX;
  const inset = (scale - dot) / 2;
  const cx = (width - 1) / 2;
  const cy = (height - 1) / 2;
  for (let y = 0; y < height; y++) {
    const dy = y - cy;
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const dx = x - cx;
      const lx = dx * cos - dy * sin;
      const ly = dx * sin + dy * cos;
      const tx = mod(lx, wordW);
      const ty = mod(ly, pitchY);
      const letter = Math.floor(tx / pitchX);
      const gx = tx - letter * pitchX;
      const col = Math.floor(gx / scale);
      const glyphRow = Math.floor(ty / scale);
      if (!glyphBit(WORD[letter] ?? "?", col, glyphRow)) continue;
      const ox = gx - col * scale;
      const oy = ty - glyphRow * scale;
      if (ox >= inset && ox < inset + dot && oy >= inset && oy < inset + dot) {
        pixels[row + x] = 1;
      }
    }
  }
}

/** GS v 0 bands. One bit per dot, 1 = black, MSB on the left. */
export function rasterToEscPos(pixels: Uint8Array, width: number, height: number): Uint8Array {
  const bytesPerRow = Math.ceil(width / 8);
  const band = 96;
  const parts: Uint8Array[] = [];
  for (let y0 = 0; y0 < height; y0 += band) {
    const rows = Math.min(band, height - y0);
    const data = new Uint8Array(8 + bytesPerRow * rows);
    data[0] = 0x1d;
    data[1] = 0x76;
    data[2] = 0x30;
    data[3] = 0x00;
    data[4] = bytesPerRow & 0xff;
    data[5] = (bytesPerRow >> 8) & 0xff;
    data[6] = rows & 0xff;
    data[7] = (rows >> 8) & 0xff;
    let p = 8;
    for (let y = 0; y < rows; y++) {
      const src = (y0 + y) * width;
      for (let xb = 0; xb < bytesPerRow; xb++) {
        let byte = 0;
        for (let bit = 0; bit < 8; bit++) {
          const x = xb * 8 + bit;
          if (x < width && pixels[src + x]) byte |= 0x80 >> bit;
        }
        data[p++] = byte;
      }
    }
    parts.push(data);
  }
  const total = parts.reduce((n, part) => n + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}
