// PWA icon generator (TODO P4-1, character pass P6-1) — dependency-free,
// deterministic, committed.
//
// Renders the app mark — a bowerbird placing collected objects in its
// arrangement, the brand colophon of docs/design.md §3.4 — to PNG via a
// tiny pure-Node encoder (node:zlib + CRC32), with 4x supersampling for
// clean edges. The icon is the bolder sibling of the hairline web mark:
// solid ink silhouette on the warm-paper tile with the arrangement in clay,
// so it still reads at 16px where hairlines would vanish. Colours match the
// manifest (theme #9c4221 clay, background #fbf8f2 paper; design.md §3.1).
// Re-run after changing the art:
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

const PAPER = [251, 248, 242]; // #fbf8f2 — warm paper (manifest background)
const INK = [42, 33, 27]; // #2a211b — warm ink (the bird)
const CLAY = [156, 66, 33]; // #9c4221 — terracotta (the arrangement)

/**
 * The mark in a 64×64 design space (the same space as the hairline web
 * mark in motifs.tsx), as a paint list evaluated in order — later entries
 * paint over earlier ones (the eye is paper over the ink head). Solid
 * shapes only: the icon is the bolder sibling of the hairline art.
 */
const ART = [
  // the arrangement: a twig arc with berries (clay)
  { kind: "twig", points: [[6, 56], [15, 51.5], [26, 54]], w: 1.6, colour: CLAY },
  { kind: "circle", cx: 10, cy: 50, r: 1.7, colour: CLAY },
  { kind: "circle", cx: 16, cy: 48, r: 1.7, colour: CLAY },
  { kind: "circle", cx: 22, cy: 49.5, r: 1.7, colour: CLAY },
  // the bird: body, bent neck/head, tail wedge, beak, legs (ink)
  { kind: "ellipse", cx: 45, cy: 41, rx: 8.5, ry: 7.75, colour: INK },
  { kind: "circle", cx: 37, cy: 41, r: 5, colour: INK },
  { kind: "polygon", points: [[51, 34], [61.5, 18.5], [63.5, 23.5], [54, 37]], colour: INK },
  { kind: "polygon", points: [[33.5, 42.5], [26.5, 48.5], [33.5, 47.5]], colour: INK },
  { kind: "twig", points: [[42, 48], [41, 56]], w: 1.4, colour: INK },
  { kind: "twig", points: [[48, 48], [49, 56]], w: 1.4, colour: INK },
  // the eye: paper over the ink head
  { kind: "circle", cx: 35.8, cy: 40, r: 1.0, colour: PAPER },
];

/** Point-in-polygon (ray casting), 64-space. */
function insidePolygon(x, y, points) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Distance from (x,y) to the segment a→b. */
function distToSegment(x, y, [ax, ay], [bx, by]) {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  const t = lenSq === 0 ? 0 : Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / lenSq));
  return Math.hypot(x - (ax + t * dx), y - (ay + t * dy));
}

/** Does primitive `p` cover point (x,y) in the 64-space? */
function covers(p, x, y) {
  switch (p.kind) {
    case "circle":
      return Math.hypot(x - p.cx, y - p.cy) <= p.r;
    case "ellipse":
      return ((x - p.cx) / p.rx) ** 2 + ((y - p.cy) / p.ry) ** 2 <= 1;
    case "polygon":
      return insidePolygon(x, y, p.points);
    case "twig":
      return p.points.some((seg, i) => i > 0 && distToSegment(x, y, p.points[i - 1], seg) <= p.w / 2);
    default:
      return false;
  }
}

/** Rounded-square coverage (SDF) — the tile background. */
function roundedSquare(x, y, radius) {
  const half = 0.5 - radius;
  const dx = Math.max(Math.abs(x - 0.5) - half, 0);
  const dy = Math.max(Math.abs(y - 0.5) - half, 0);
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
          // Map into the 64-unit art space (inset shrinks the mark, keeping
          // it centred with a safe zone for maskable).
          const ax = (inset + x * scale) * 64;
          const ay = (inset + y * scale) * 64;
          if (!roundedSquare(x, y, radius)) continue;
          let colour = PAPER; // the tile
          for (const primitive of ART) {
            if (covers(primitive, ax, ay)) colour = primitive.colour;
          }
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
