// Tiny Robot Coffee Buddy — deterministic PNG generator for the
// make.fun "Tiny Robot Coffee Buddy Art Jam" bounty (program/v1).
//
// Writes one square PNG (1024x1024, < 1 MiB) to
// $MAKEFUN_OUTPUT_DIR/entry.png (default /output/entry.png).
// Pure Node built-ins only: no network, no dependencies, no randomness —
// the same bytes come out of every run. The picture is drawn with a small
// hand-rolled rasterizer (gradient background, rounded rectangles, circles,
// ellipses, polygons, thick strokes) plus a from-scratch PNG encoder
// (zlib deflate + CRC32), so the program is fully self-contained.
//
// The subject: one tiny robot, big and centred, holding a big cup of
// coffee with both hands — warm coral body, cream belly, big sparkling
// eyes, rosy cheeks, a happy smile, a coffee-bean antenna, latte-heart
// coffee and curling steam. Clean dark-brown outlines keep the silhouette
// readable at game-icon size.

import * as fs from "node:fs";
import * as path from "node:path";
import * as zlib from "node:zlib";

const W = 1024;
const H = 1024;

type RGBA = [number, number, number, number];

const OUTLINE: RGBA = [74, 44, 26, 255]; // dark roast brown
const CORAL: RGBA = [255, 122, 89, 255];
const CORAL_DARK: RGBA = [232, 93, 61, 255];
const CREAM: RGBA = [255, 243, 220, 255];
const CUP_CREAM: RGBA = [255, 248, 236, 255];
const COFFEE: RGBA = [107, 62, 38, 255];
const LATTE: RGBA = [232, 176, 125, 255];
const PINK: RGBA = [255, 158, 138, 255];
const BEAN: RGBA = [94, 58, 32, 255];
const WHITE: RGBA = [255, 255, 255, 255];
const STEAM: RGBA = [255, 255, 255, 110];

const img = new Uint8ClampedArray(W * H * 4);

function px(x: number, y: number, c: RGBA): void {
  const xi = Math.round(x);
  const yi = Math.round(y);
  if (xi < 0 || yi < 0 || xi >= W || yi >= H) return;
  const i = (yi * W + xi) * 4;
  const a = c[3] / 255;
  if (a >= 1) {
    img[i] = c[0];
    img[i + 1] = c[1];
    img[i + 2] = c[2];
    img[i + 3] = 255;
    return;
  }
  img[i] = Math.round(c[0] * a + img[i] * (1 - a));
  img[i + 1] = Math.round(c[1] * a + img[i + 1] * (1 - a));
  img[i + 2] = Math.round(c[2] * a + img[i + 2] * (1 - a));
  img[i + 3] = 255;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function fillBackground(): void {
  for (let y = 0; y < H; y++) {
    const t = y / (H - 1);
    const r = Math.round(lerp(255, 255, t));
    const g = Math.round(lerp(239, 214, t));
    const b = Math.round(lerp(207, 163, t));
    for (let x = 0; x < W; x++) {
      // Warm radial glow behind the robot so the subject pops.
      const dx = x - 512;
      const dy = y - 470;
      const d = Math.sqrt(dx * dx + dy * dy);
      const glow = Math.max(0, 1 - d / 430);
      const gr = Math.round(lerp(r, 255, glow * 0.55));
      const gg = Math.round(lerp(g, 248, glow * 0.55));
      const gb = Math.round(lerp(b, 230, glow * 0.55));
      const i = (y * W + x) * 4;
      img[i] = gr;
      img[i + 1] = gg;
      img[i + 2] = gb;
      img[i + 3] = 255;
    }
  }
  // Faint polka dots for a cozy wallpaper feel.
  for (let gy = 64; gy < H; gy += 128) {
    for (let gx = 64 + ((gy / 128) % 2) * 64; gx < W; gx += 128) {
      fillCircle(gx, gy, 11, [255, 255, 255, 60]);
    }
  }
}

function fillCircle(cx: number, cy: number, r: number, c: RGBA): void {
  const r2 = r * r;
  for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
    for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy <= r2) px(x, y, c);
    }
  }
}

function fillEllipse(cx: number, cy: number, rx: number, ry: number, c: RGBA): void {
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
    for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      const dx = (x - cx) / rx;
      const dy = (y - cy) / ry;
      if (dx * dx + dy * dy <= 1) px(x, y, c);
    }
  }
}

function fillRoundedRect(x: number, y: number, w: number, h: number, r: number, c: RGBA): void {
  const r2 = r * r;
  for (let yy = Math.floor(y); yy <= Math.ceil(y + h); yy++) {
    for (let xx = Math.floor(x); xx <= Math.ceil(x + w); xx++) {
      const cx = Math.min(Math.max(xx, x + r), x + w - r);
      const cy = Math.min(Math.max(yy, y + r), y + h - r);
      const dx = xx - cx;
      const dy = yy - cy;
      if (dx * dx + dy * dy <= r2) px(xx, yy, c);
    }
  }
}

function fillPolygon(points: Array<[number, number]>, c: RGBA): void {
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [, y] of points) {
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  for (let y = Math.floor(minY); y <= Math.ceil(maxY); y++) {
    const xs: number[] = [];
    for (let i = 0; i < points.length; i++) {
      const [x1, y1] = points[i];
      const [x2, y2] = points[(i + 1) % points.length];
      if ((y1 <= y && y2 > y) || (y2 <= y && y1 > y)) {
        xs.push(x1 + ((y - y1) / (y2 - y1)) * (x2 - x1));
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      for (let x = Math.ceil(xs[k]); x <= Math.floor(xs[k + 1]); x++) px(x, y, c);
    }
  }
}

function strokeLine(x1: number, y1: number, x2: number, y2: number, w: number, c: RGBA): void {
  const len = Math.hypot(x2 - x1, y2 - y1);
  const steps = Math.max(1, Math.ceil(len / 2));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    fillCircle(lerp(x1, x2, t), lerp(y1, y2, t), w / 2, c);
  }
}

function strokeArc(cx: number, cy: number, r: number, a0: number, a1: number, w: number, c: RGBA): void {
  const steps = Math.max(8, Math.ceil(((a1 - a0) * r) / 2));
  for (let i = 0; i <= steps; i++) {
    const a = a0 + ((a1 - a0) * i) / steps;
    fillCircle(cx + Math.cos(a) * r, cy + Math.sin(a) * r, w / 2, c);
  }
}

function drawHeart(cx: number, cy: number, s: number, c: RGBA): void {
  // Two lobes plus a downward triangle.
  fillCircle(cx - s * 0.45, cy - s * 0.25, s * 0.55, c);
  fillCircle(cx + s * 0.45, cy - s * 0.25, s * 0.55, c);
  fillPolygon(
    [
      [cx - s * 0.95, cy - s * 0.05],
      [cx + s * 0.95, cy - s * 0.05],
      [cx, cy + s * 1.05],
    ],
    c,
  );
}

function drawCoffeeBean(cx: number, cy: number, rx: number, ry: number, rot: number): void {
  // Bean body, then a curved centre crease.
  fillEllipse(cx, cy, rx, ry, OUTLINE);
  fillEllipse(cx, cy, rx - 7, ry - 7, BEAN);
  strokeArc(cx, cy, ry * 0.45, Math.PI * 0.15, Math.PI * 0.85, 7, [214, 164, 110, 255]);
  void rot;
}

function drawSparkle(cx: number, cy: number, s: number, c: RGBA): void {
  fillPolygon(
    [
      [cx, cy - s],
      [cx + s * 0.28, cy - s * 0.28],
      [cx + s, cy],
      [cx + s * 0.28, cy + s * 0.28],
      [cx, cy + s],
      [cx - s * 0.28, cy + s * 0.28],
      [cx - s, cy],
      [cx - s * 0.28, cy - s * 0.28],
    ],
    c,
  );
}

function drawRobot(): void {
  // Floor shadow.
  fillEllipse(512, 892, 305, 46, [74, 44, 26, 46]);

  // Ears (little round side bolts).
  fillCircle(296, 520, 34, OUTLINE);
  fillCircle(296, 520, 24, CORAL_DARK);
  fillCircle(728, 520, 34, OUTLINE);
  fillCircle(728, 520, 24, CORAL_DARK);

  // Antenna: stem + coffee-bean tip.
  strokeLine(512, 384, 512, 300, 18, OUTLINE);
  strokeLine(512, 384, 512, 300, 10, CORAL);
  fillEllipse(512, 268, 40, 48, OUTLINE);
  fillEllipse(512, 268, 32, 40, BEAN);
  strokeArc(512, 268, 20, Math.PI * 0.15, Math.PI * 0.85, 7, [214, 164, 110, 255]);

  // Body: outline pass, then coral fill.
  fillRoundedRect(290, 368, 444, 442, 102, OUTLINE);
  fillRoundedRect(302, 380, 420, 420, 90, CORAL);
  // Soft shading on the body's lower edge.
  fillRoundedRect(302, 700, 420, 100, 60, [232, 93, 61, 90]);

  // Cream belly panel with a little heart emblem (kept below the smile
  // so the whole mouth stays visible).
  fillRoundedRect(362, 600, 300, 200, 56, OUTLINE);
  fillRoundedRect(372, 610, 280, 180, 48, CREAM);
  drawHeart(512, 665, 26, PINK);

  // Eyes: big, white, sparkling.
  for (const ex of [432, 592]) {
    fillEllipse(ex, 478, 48, 60, OUTLINE);
    fillEllipse(ex, 478, 40, 52, WHITE);
    fillCircle(ex + 6, 490, 24, [51, 36, 26, 255]);
    fillCircle(ex + 14, 468, 10, WHITE);
    fillCircle(ex - 4, 500, 5, WHITE);
    // (No brow arcs: they read as little horns on the head's top edge,
    // and the big eyes already carry the expression.)
  }

  // Rosy cheeks, tiny nose, happy smile.
  fillEllipse(386, 548, 30, 18, [255, 158, 138, 220]);
  fillEllipse(638, 548, 30, 18, [255, 158, 138, 220]);
  fillCircle(512, 524, 9, OUTLINE);
  strokeArc(512, 542, 50, Math.PI * 0.15, Math.PI * 0.85, 12, OUTLINE);

  // Arms reaching forward to the cup (outline pass, then coral).
  strokeLine(332, 648, 402, 762, 52, OUTLINE);
  strokeLine(332, 648, 402, 762, 38, CORAL);
  strokeLine(692, 648, 622, 762, 52, OUTLINE);
  strokeLine(692, 648, 622, 762, 38, CORAL);

  // Coffee cup: saucer, body, handle, coffee with a latte heart.
  fillEllipse(512, 878, 178, 30, OUTLINE);
  fillEllipse(512, 876, 168, 24, CUP_CREAM);
  fillRoundedRect(380, 678, 264, 196, 46, OUTLINE);
  fillRoundedRect(392, 690, 240, 172, 36, CUP_CREAM);
  // Handle on the right.
  strokeArc(652, 776, 44, -Math.PI * 0.45, Math.PI * 0.55, 30, OUTLINE);
  strokeArc(652, 776, 44, -Math.PI * 0.45, Math.PI * 0.55, 18, CUP_CREAM);
  // Coffee surface + latte heart.
  fillEllipse(512, 712, 112, 26, COFFEE);
  drawHeart(512, 710, 17, LATTE);
  // Cup band: a coral stripe so the cup reads at icon size.
  fillRoundedRect(392, 790, 240, 26, 10, CORAL);

  // Hands gripping the cup sides (drawn last, on top of the cup edge).
  fillCircle(398, 776, 30, OUTLINE);
  fillCircle(398, 776, 21, CORAL);
  fillCircle(626, 776, 30, OUTLINE);
  fillCircle(626, 776, 21, CORAL);

  // Steam curls rising from the coffee — thin, faint and shifted outward
  // so they frame the smile instead of crossing it.
  for (const baseX of [452, 572]) {
    for (let y = 682; y >= 560; y -= 6) {
      const sway = Math.sin((682 - y) / 34) * 16;
      fillCircle(baseX + sway, y, 7, STEAM);
    }
  }

  // Floating decorations: hearts, beans, sparkles.
  drawHeart(178, 296, 30, [255, 120, 110, 235]);
  drawHeart(852, 262, 24, [255, 120, 110, 235]);
  drawHeart(846, 640, 20, [255, 158, 138, 220]);
  drawCoffeeBean(172, 716, 26, 34, 0.5);
  drawCoffeeBean(858, 716, 24, 32, -0.4);
  drawSparkle(238, 176, 20, [255, 214, 120, 255]);
  drawSparkle(796, 168, 24, [255, 214, 120, 255]);
  drawSparkle(896, 470, 16, [255, 255, 255, 220]);
  drawSparkle(128, 470, 16, [255, 255, 255, 220]);
}

// ---- Minimal PNG encoder (truecolour RGBA, filter 0 per row) ----

const CRC_TABLE: Uint32Array = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePng(): Buffer {
  const raw = Buffer.alloc(H * (1 + W * 4));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 4)] = 0; // filter: none
    Buffer.from(img.buffer, y * W * 4, W * 4).copy(raw, y * (1 + W * 4) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // colour type RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function main(): void {
  fillBackground();
  drawRobot();
  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, "entry.png");
  const png = encodePng();
  fs.writeFileSync(outPath, png);
  console.log(`wrote ${outPath} (${png.length} bytes, ${W}x${H})`);
}

main();
