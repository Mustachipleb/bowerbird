// PWA icon generator (TODO P4-1) — dependency-free, deterministic, committed.
//
// Renders the app mark (an origami bird on the emerald-800 brand colour,
// Tailwind `emerald-800` #065f46 on `stone-50` #fafaf9) to PNG via a tiny
// pure-Node encoder (node:zlib + CRC32), with 4x supersampling for clean
// edges. Re-run after changing the art:
//
//   node scripts/generate-icons.mjs
//
// The output lives in `public/icons/` and is committed — the build never
// regenerates it (icons are brand assets, not build artefacts).

import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const OUT_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "icons");

// --- PNG encoding (minimal, RGBA8) ------------------------------------------------

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (const byte of bytes) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function encodePng(width, height, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // colour type: RGBA
  // Filter byte 0 per scanline.
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// --- the mark ----------------------------------------------------------------------

const EMERALD = [6, 95, 70]; // #065f46 — Tailwind emerald-800 (the brand)
const WHITE = [255, 255, 255];

/** Point-in-polygon (ray casting) for the origami-bird polygons, 0..1 space. */
function insidePolygon(x, y, points) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// An abstract bird in flight: two swept wings + a small body — geometry only,
// no letterforms, reads at 192px and at 16px favicon size.
const WINGS = [
  [
    [0.5, 0.56],
    [0.88, 0.26],
    [0.72, 0.6],
  ],
  [
    [0.5, 0.56],
    [0.12, 0.26],
    [0.28, 0.6],
  ],
];
const BODY = [
  [0.5, 0.5],
  [0.62, 0.78],
  [0.5, 0.68],
  [0.38, 0.78],
];

/** Rounded-square coverage (SDF) — the tile background. */
function roundedSquare(x, y, radius) {
  const cx = 0.5;
  const cy = 0.5;
  const half = 0.5 - radius;
  const dx = Math.max(Math.abs(x - cx) - half, 0);
  const dy = Math.max(Math.abs(y - cy) - half, 0);
  return Math.hypot(dx, dy) <= radius;
}

/**
 * Render one icon. `inset` shrinks the art inside the tile (the maskable
 * variant needs a safe zone so Android's circular/squircle masks never clip
 * the bird).
 */
function render(size, { inset = 0, radius = 0.18 } = {}) {
  const scale = 1 - 2 * inset;
  const rgba = Buffer.alloc(size * size * 4);
  const ss = 4; // supersampling factor per axis
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const x = (px + (sx + 0.5) / ss) / size;
          const y = (py + (sy + 0.5) / ss) / size;
          // Map into the art space (inset shrinks the mark, keeping it
          // centred with a safe zone for maskable).
          const ax = inset + x * scale;
          const ay = inset + y * scale;
          if (!roundedSquare(ax, ay, radius)) continue;
          const bird =
            WINGS.some((wing) => insidePolygon(ax, ay, wing)) || insidePolygon(ax, ay, BODY);
          const colour = bird ? WHITE : EMERALD;
          r += colour[0];
          g += colour[1];
          b += colour[2];
          a += 1;
        }
      }
      const samples = ss * ss;
      const offset = (py * size + px) * 4;
      if (a === 0) {
        rgba[offset + 3] = 0; // transparent outside the tile
        continue;
      }
      rgba[offset] = Math.round(r / a);
      rgba[offset + 1] = Math.round(g / a);
      rgba[offset + 2] = Math.round(b / a);
      // Alpha = tile coverage (the antialiased edge of the rounded square).
      rgba[offset + 3] = Math.min(255, Math.round((a / samples) * 255));
    }
  }
  return encodePng(size, size, rgba);
}

mkdirSync(OUT_DIR, { recursive: true });
const targets = [
  ["icon-192.png", render(192)],
  ["icon-512.png", render(512)],
  // Maskable: the art sits inside the 80% safe zone so any mask keeps it whole.
  ["icon-maskable-512.png", render(512, { inset: 0.1 })],
];
for (const [name, bytes] of targets) {
  writeFileSync(join(OUT_DIR, name), bytes);
  process.stdout.write(`${name} (${bytes.length} bytes)\n`);
}
