// Generates multi-resolution PNG-embedded Windows .ico for Spectra Prism logo
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

function encodePng(size, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0;
    rgba.copy(raw, rowStart + 1, y * size * 4, (y + 1) * size * 4);
  }
  const idat = deflateSync(raw);
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

function pointInPoly(px, py, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    const intersect = (yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function distToSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy + 1e-9)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function renderSpectraIcon(size) {
  const buf = Buffer.alloc(size * size * 4);
  const s = size;
  const poly = [
    [0.50 * s, 0.12 * s],
    [0.86 * s, 0.37 * s],
    [0.72 * s, 0.84 * s],
    [0.28 * s, 0.84 * s],
    [0.14 * s, 0.37 * s],
  ];
  const center = [0.50 * s, 0.52 * s];
  const rad = 0.22 * s;

  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const idx = (y * s + x) * 4;
      // Rounded square obsidian background
      const nx = Math.abs(x - s / 2) / (s / 2);
      const ny = Math.abs(y - s / 2) / (s / 2);
      const corner = Math.max(nx - 0.65, 0) ** 2 + Math.max(ny - 0.65, 0) ** 2;
      if (corner > 0.35 ** 2) {
        buf[idx + 3] = 0;
        continue;
      }

      let r = 12, g = 10, b = 18, a = 255;

      // Subtle glow inside rounded tile
      const dCenter = Math.hypot(x - center[0], y - center[1]);
      if (dCenter < s * 0.45) {
        const k = 1 - dCenter / (s * 0.45);
        r += Math.round(k * 28);
        g += Math.round(k * 12);
        b += Math.round(k * 36);
      }

      // Prism interior tint
      if (pointInPoly(x + 0.5, y + 0.5, poly)) {
        const gradT = x / s;
        r = Math.round(40 + gradT * 32);
        g = Math.round(24 + (1 - gradT) * 14);
        b = Math.round(52 + gradT * 40);
      }

      // Prism outer neon edges + inner facet lines
      let minEdge = 999;
      for (let i = 0; i < poly.length; i++) {
        const [ax, ay] = poly[i];
        const [bx, by] = poly[(i + 1) % poly.length];
        minEdge = Math.min(minEdge, distToSeg(x + 0.5, y + 0.5, ax, ay, bx, by));
      }
      const facetD = Math.min(
        distToSeg(x + 0.5, y + 0.5, poly[0][0], poly[0][1], center[0], center[1]),
        distToSeg(x + 0.5, y + 0.5, poly[1][0], poly[1][1], center[0], center[1]),
        distToSeg(x + 0.5, y + 0.5, poly[4][0], poly[4][1], center[0], center[1]),
        distToSeg(x + 0.5, y + 0.5, poly[2][0], poly[2][1], center[0], center[1]),
        distToSeg(x + 0.5, y + 0.5, poly[3][0], poly[3][1], center[0], center[1])
      );

      const strokeW = Math.max(1.3, s * 0.055);
      if (minEdge < strokeW) {
        const t = x / s;
        // Solar Coral (#ff6b35) -> Gold (#fbbf24) -> Amethyst (#a855f7)
        const er = t < 0.5 ? 255 : Math.round(255 - (t - 0.5) * 2 * 87);
        const eg = t < 0.5 ? Math.round(107 + t * 2 * 84) : Math.round(191 - (t - 0.5) * 2 * 106);
        const eb = t < 0.5 ? Math.round(53 - t * 2 * 17) : Math.round(36 + (t - 0.5) * 2 * 211);
        const alpha = Math.max(0, Math.min(1, 1 - (minEdge - strokeW * 0.4) / (strokeW * 0.6)));
        r = Math.round(r * (1 - alpha) + er * alpha);
        g = Math.round(g * (1 - alpha) + eg * alpha);
        b = Math.round(b * (1 - alpha) + eb * alpha);
      } else if (facetD < Math.max(0.9, s * 0.028)) {
        r = Math.min(255, r + 95);
        g = Math.min(255, g + 60);
        b = Math.min(255, b + 110);
      }

      // Inner bright core diamond
      if (dCenter < rad * 0.36) {
        r = 255; g = 214; b = 120;
      }

      buf[idx] = r; buf[idx + 1] = g; buf[idx + 2] = b; buf[idx + 3] = a;
    }
  }
  return encodePng(s, buf);
}

const sizes = [16, 32, 48, 256];
const pngs = sizes.map(renderSpectraIcon);

const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(pngs.length, 4);

const dir = Buffer.alloc(16 * pngs.length);
let offset = 6 + dir.length;
for (let i = 0; i < pngs.length; i++) {
  const s = sizes[i];
  const p = pngs[i];
  dir[i * 16] = s === 256 ? 0 : s;
  dir[i * 16 + 1] = s === 256 ? 0 : s;
  dir[i * 16 + 2] = 0;
  dir[i * 16 + 3] = 0;
  dir.writeUInt16LE(1, i * 16 + 4);
  dir.writeUInt16LE(32, i * 16 + 6);
  dir.writeUInt32LE(p.length, i * 16 + 8);
  dir.writeUInt32LE(offset, i * 16 + 12);
  offset += p.length;
}

writeFileSync('assets/spectra.ico', Buffer.concat([header, dir, ...pngs]));
console.log('Generated assets/spectra.ico with sizes:', sizes.join(', '));
