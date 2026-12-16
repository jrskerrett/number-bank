// Generates PWA PNG icons with no dependencies (Node zlib only), so binary
// icons never need to be committed. Draws a 3x3 grid of digit tiles.
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'public', 'icons');
mkdirSync(outDir, { recursive: true });

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function encodePng(size, pixelAt) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    const row = y * (size * 4 + 1);
    raw[row] = 0; // filter: none
    for (let x = 0; x < size; x++) {
      const [r, g, b] = pixelAt(x / size, y / size);
      const i = row + 1 + x * 4;
      raw[i] = r; raw[i + 1] = g; raw[i + 2] = b; raw[i + 3] = 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const BG = [43, 108, 176];
const TILE_COLORS = [
  [255, 247, 232], [254, 215, 170], [187, 247, 208],
  [191, 219, 254], [255, 247, 232], [254, 215, 170],
  [187, 247, 208], [191, 219, 254], [255, 247, 232],
];
const DOT = [30, 58, 95];

function pixelAt(u, v) {
  const margin = 0.14, gap = 0.035;
  const cell = (1 - margin * 2 - gap * 2) / 3;
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const x0 = margin + col * (cell + gap);
      const y0 = margin + row * (cell + gap);
      if (u >= x0 && u < x0 + cell && v >= y0 && v < y0 + cell) {
        const cx = x0 + cell / 2, cy = y0 + cell / 2;
        const d = Math.hypot(u - cx, v - cy);
        return d < cell * 0.16 ? DOT : TILE_COLORS[row * 3 + col];
      }
    }
  }
  return BG;
}

for (const [name, size] of [['icon-192.png', 192], ['icon-512.png', 512], ['apple-touch-icon.png', 180]]) {
  writeFileSync(join(outDir, name), encodePng(size, pixelAt));
  console.log('wrote', name, size);
}
