// Makes this example's pictures and sound (data/), so nothing in the pack comes
// from anywhere else. Run it again after changing one:
//   node examples/this-over/make-data.js
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const dir = path.join(__dirname, 'data');
fs.mkdirSync(dir, { recursive: true });

// ---- pictures: 128 x 128, clear around a disc, smooth edges
const SIZE = 128;
function crc(b) { let c = ~0; for (const v of b) { c ^= v; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0); } return ~c >>> 0; }
function png(at) {
  const raw = Buffer.alloc((SIZE * 4 + 1) * SIZE);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) at(x + 0.5, y + 0.5).forEach((v, i) => { raw[y * (SIZE * 4 + 1) + 1 + x * 4 + i] = Math.round(v); });
  const chunk = (type, data) => { const body = Buffer.concat([Buffer.from(type, 'latin1'), data]), b = Buffer.alloc(body.length + 8); b.writeUInt32BE(data.length, 0); body.copy(b, 4); b.writeUInt32BE(crc(body), body.length + 4); return b; };
  const head = Buffer.alloc(13); head.writeUInt32BE(SIZE, 0); head.writeUInt32BE(SIZE, 4); head[8] = 8; head[9] = 6;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const within = (d) => Math.max(0, Math.min(1, 0.5 - d));      // 1 inside, 0 outside, smooth over a pixel
const dot = (px, py, r) => (x, y) => within(Math.hypot(x - px, y - py) - r);
const bar = (px, py, w, h) => (x, y) => within(Math.max(Math.abs(x - px) - w / 2, Math.abs(y - py) - h / 2));
function badge(colour, marks) {
  const disc = dot(64, 64, 60);
  return png((x, y) => { const m = Math.max(...marks.map((f) => f(x, y))); return [...colour.map((c) => c + (255 - c) * m), 255 * disc(x, y)]; });
}
const grid = (xs, ys, r) => xs.flatMap((x) => ys.map((y) => dot(x, y, r)));
fs.writeFileSync(path.join(dir, 'ball.png'), badge([58, 70, 92], [dot(64, 64, 10)]));
fs.writeFileSync(path.join(dir, 'four.png'), badge([24, 104, 214], grid([46, 82], [46, 82], 11)));
fs.writeFileSync(path.join(dir, 'six.png'), badge([20, 140, 90], grid([46, 82], [34, 64, 94], 11)));
fs.writeFileSync(path.join(dir, 'wicket.png'), badge([200, 44, 52], [...[44, 64, 84].map((x) => bar(x, 70, 8, 56)), bar(54, 37, 18, 6), bar(74, 37, 18, 6)]));

// ---- one bell: mono 16-bit WAV
const RATE = 22050, n = Math.round(RATE * 0.9), d = Buffer.alloc(n * 2);
for (let i = 0; i < n; i++) {
  const t = i / RATE, env = Math.min(1, t / 0.005) * Math.exp(-5 * t);
  d.writeInt16LE(Math.round(0.5 * env * (Math.sin(2 * Math.PI * 880 * t) + 0.4 * Math.sin(2 * Math.PI * 2429 * t)) / 1.4 * 32767), i * 2);
}
const h = Buffer.alloc(44);
h.write('RIFF', 0); h.writeUInt32LE(36 + d.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16);
h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(RATE, 24); h.writeUInt32LE(RATE * 2, 28);
h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(d.length, 40);
fs.writeFileSync(path.join(dir, 'bell.wav'), Buffer.concat([h, d]));
