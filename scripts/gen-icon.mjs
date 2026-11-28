// Generates multi-size PNG-embedded Windows .ico for the clean Spectra S-monogram logo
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
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0;
    rgba.copy(raw, rowStart + 1, y * size * 4, (y + 1) * size * 4);
  }
  const idat = deflateSync(raw);
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

function distToSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy + 1e-9)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function renderLogoIcon(size) {
  const buf = Buffer.alloc(size * size * 4);
  const s = size;
  // Crisp geometric S ribbon path segments in normalized coords
  const segs = [
    [[0.70 * s, 0.24 * s], [0.34 * s, 0.24 * s]],
    [[0.34 * s, 0.24 * s], [0.24 * s, 0.36 * s]],
    [[0.24 * s, 0.36 * s], [0.34 * s, 0.49 * s]],
    [[0.34 * s, 0.49 * s], [0.66 * s, 0.51 * s]],
    [[0.66 * s, 0.51 * s], [0.76 * s, 0.64 * s]],
    [[0.76 * s, 0.64 * s], [0.66 * s, 0.76 * s]],
    [[0.66 * s, 0.76 * s], [0.30 * s, 0.76 * s]],
  ];

  const strokeR = Math.max(1.8, s * 0.088);

  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const idx = (y * s + x) * 4;
      const nx = Math.abs(x - s / 2) / (s / 2);
      const ny = Math.abs(y - s / 2) / (s / 2);
      const corner = Math.max(nx - 0.68, 0) ** 2 + Math.max(ny - 0.68, 0) ** 2;
      if (corner > 0.32 ** 2) {
        buf[idx + 3] = 0;
        continue;
      }

      // Deep dark slate rounded squircle background with subtle top-left rim
      let r = 16, g = 14, b = 24;
      if (corner > 0.27 ** 2) {
        r = 55; g = 45; b = 75;
      }

      let dMin = 999;
      for (const [[ax, ay], [bx, by]] of segs) {
        dMin = Math.min(dMin, distToSeg(x + 0.5, y + 0.5, ax, ay, bx, by));
      }

      if (dMin < strokeR) {
        const t = y / s;
        // Clean warm coral (#ff6b35) -> solar gold (#fbbf24)
        const sr = 255;
        const sg = Math.round(107 + t * 84);
        const sb = Math.round(53 - t * 17);
        const alpha = Math.max(0, Math.min(1, 1 - (dMin - strokeR * 0.72) / (strokeR * 0.28)));
        r = Math.round(r * (1 - alpha) + sr * alpha);
        g = Math.round(g * (1 - alpha) + sg * alpha);
        b = Math.round(b * (1 - alpha) + sb * alpha);
      }

      buf[idx] = r; buf[idx + 1] = g; buf[idx + 2] = b; buf[idx + 3] = 255;
    }
  }
  return encodePng(s, buf);
}

const sizes = [16, 32, 48, 256];
const pngs = sizes.map(renderLogoIcon);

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
  dir.writeUInt16LE(1, i * 16 + 4);
  dir.writeUInt16LE(32, i * 16 + 6);
  dir.writeUInt32LE(p.length, i * 16 + 8);
  dir.writeUInt32LE(offset, i * 16 + 12);
  offset += p.length;
}

writeFileSync('assets/spectra.ico', Buffer.concat([header, dir, ...pngs]));
console.log('Generated assets/spectra.ico');
