// Makes this example's sounds (data/*.wav), generated here so nothing in the
// pack comes from anywhere else. Run it again after changing a sound:
//   node examples/boundary-bells/make-sounds.js
// Write your own the same way, or record them; never use the game's sounds.
const fs = require('fs');
const path = require('path');

const RATE = 22050;
// mono 16-bit PCM WAV from samples in -1..1
function wav(samples) {
  const d = Buffer.alloc(samples.length * 2);
  samples.forEach((v, i) => d.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), i * 2));
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + d.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(RATE, 24); h.writeUInt32LE(RATE * 2, 28);
  h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(d.length, 40);
  return Buffer.concat([h, d]);
}
// notes: [[frequency Hz, start s, length s], ...], a bell-like tone each
function bells(notes, level) {
  const end = Math.max(...notes.map(([, s, l]) => s + l));
  const out = new Array(Math.round(RATE * end)).fill(0);
  for (const [f, s, l] of notes) {
    const from = Math.round(RATE * s), n = Math.round(RATE * l);
    for (let i = 0; i < n; i++) {
      const t = i / RATE, env = Math.min(1, i / (RATE * 0.005)) * Math.exp(-4 * i / n);
      out[from + i] += level * env * (Math.sin(2 * Math.PI * f * t) + 0.5 * Math.sin(2 * Math.PI * f * 2.76 * t) + 0.25 * Math.sin(2 * Math.PI * f * 5.4 * t)) / 1.75;
    }
  }
  return out;
}
// a short wooden "tock": a falling tone with a click
function tock(level) {
  const n = Math.round(RATE * 0.18), out = [];
  for (let i = 0; i < n; i++) {
    const t = i / RATE, env = Math.exp(-22 * t);
    const f = 900 - 500 * t / 0.18;
    out.push(level * env * (Math.sin(2 * Math.PI * f * t) + (i < 60 ? 0.6 * Math.sin(i * 1.7) : 0)));
  }
  return out;
}
const dir = path.join(__dirname, 'data');
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, 'boundary.wav'), wav(bells([[660, 0, 0.8], [880, 0.12, 0.8], [1320, 0.24, 1.2]], 0.45)));
fs.writeFileSync(path.join(dir, 'wicket.wav'), wav(bells([[523, 0, 0.7], [392, 0.18, 0.7], [262, 0.36, 1.1]], 0.45)));
fs.writeFileSync(path.join(dir, 'tock.wav'), wav(tock(0.55)));
console.log('wrote data/boundary.wav, data/wicket.wav, data/tock.wav');
