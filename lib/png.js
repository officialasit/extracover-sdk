'use strict';

// PNG images a feature brings in data/ (ctx.data.image): decoded here, by
// Extra Cover at install (and by the SDK for check and test), never in the
// game. A stranger's file, so every length is checked before it is used, the
// inflate is bounded by the size the header promises, and anything this does
// not plainly understand is refused with a reason the creator can act on.
//
// Read: 8-bit greyscale, grey + alpha, RGB, RGBA and palette (1, 2, 4 or 8
// bits, with tRNS); not interlaced. Out: RGBA, 4 bytes a pixel, top row first.
//
// The SDK keeps an identical copy (lib/png.js); tools/feature-sdk-compat-test.js
// holds the two equal.

const zlib = require('zlib');

const IMAGE = Object.freeze({ side: 512, pixels: 512 * 512, allPixels: 2 * 512 * 512 });
// A picture that becomes a file of the game's own kind (recipe `textures`):
// allPixels is every one of a feature's, four bytes each in the game.
const TEXTURE = Object.freeze({ side: 1024, pixels: 1024 * 1024, allPixels: 16 * 1024 * 1024 });
// A player's head (recipe `heads`): as large as the game's own.
const HEAD = Object.freeze({ side: 2048, pixels: 2048 * 2048 });
const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const isPngName = (name) => /\.png$/i.test(String(name));

const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();
function crc32(buf, start, end) {
  let c = -1;
  for (let i = start; i < end; i++) c = CRC_TABLE[(c ^ buf[i]) & 255] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

class PngError extends Error {}
const fail = (why) => { throw new PngError(why); };

// → { width, height, rgba }. Throws PngError with a reason.
function decode(buf, limits = IMAGE) {
  if (!Buffer.isBuffer(buf) || buf.length < 8 + 25 || !buf.subarray(0, 8).equals(SIGNATURE)) fail('it is not a PNG file');
  let at = 8, ihdr = null, palette = null, trns = null, ended = false;
  const idat = [];
  while (at < buf.length) {
    if (at + 12 > buf.length) fail('it ends in the middle of a chunk');
    const len = buf.readUInt32BE(at);
    const type = buf.toString('latin1', at + 4, at + 8);
    if (len > 0x7fffffff || at + 12 + len > buf.length) fail('a chunk runs past the end of the file');
    if (crc32(buf, at + 4, at + 8 + len) !== buf.readUInt32BE(at + 8 + len)) fail(`its ${type.replace(/[^A-Za-z]/g, '?')} chunk is damaged (checksum)`);
    const data = buf.subarray(at + 8, at + 8 + len);
    at += 12 + len;
    if (!ihdr && type !== 'IHDR') fail('it does not start with a header');
    if (type === 'IHDR') {
      if (ihdr || len !== 13) fail('its header is not a PNG header');
      ihdr = { width: data.readUInt32BE(0), height: data.readUInt32BE(4), depth: data[8], colour: data[9], compression: data[10], filter: data[11], interlace: data[12] };
    } else if (type === 'PLTE') {
      if (len % 3 || len === 0 || len > 768) fail('its palette is not a palette');
      palette = Buffer.from(data);
    } else if (type === 'tRNS') {
      trns = Buffer.from(data);
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') {
      ended = true;
      break;
    } else if (!(type.charCodeAt(0) & 0x20)) {
      fail(`it has a ${type.replace(/[^A-Za-z]/g, '?')} chunk that must be understood (save it again as a plain PNG)`);
    }
  }
  if (!ihdr || !ended || !idat.length) fail('it is not a complete PNG (header, image data and end)');
  const { width, height, depth, colour, compression, filter, interlace } = ihdr;
  if (!width || !height) fail('it has no pixels');
  if (width > limits.side || height > limits.side || width * height > limits.pixels) fail(`it is ${width}x${height}: at most ${limits.side}x${limits.side} pixels`);
  if (compression !== 0 || filter !== 0) fail('it uses a compression this does not read');
  if (interlace !== 0) fail('it is interlaced: save it again without interlacing');
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colour];
  if (!channels) fail('its colour type is not one a PNG has');
  if (colour === 3 ? ![1, 2, 4, 8].includes(depth) : depth !== 8) fail(`it is ${depth}-bit: save it as an 8-bit PNG`);
  if (colour === 3 && !palette) fail('it has palette colours but no palette');
  const bitsPerPixel = channels * depth;
  const rowBytes = Math.ceil((width * bitsPerPixel) / 8);
  const expected = (rowBytes + 1) * height;
  let raw;
  try { raw = zlib.inflateSync(Buffer.concat(idat), { maxOutputLength: expected + 1 }); }
  catch { fail('its image data is damaged'); }
  if (raw.length !== expected) fail('its image data is not the size its header says');

  // Undo the row filters (PNG spec 9.2), in place in `cur`.
  const bpp = Math.max(1, bitsPerPixel >> 3);
  const out = Buffer.alloc(width * height * 4);
  let prev = Buffer.alloc(rowBytes);
  for (let y = 0; y < height; y++) {
    const base = y * (rowBytes + 1);
    const ft = raw[base];
    if (ft > 4) fail('a row of its image data is damaged');
    const cur = Buffer.from(raw.subarray(base + 1, base + 1 + rowBytes));
    for (let i = 0; i < rowBytes; i++) {
      const a = i >= bpp ? cur[i - bpp] : 0, b = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
      let add = 0;
      if (ft === 1) add = a;
      else if (ft === 2) add = b;
      else if (ft === 3) add = (a + b) >> 1;
      else if (ft === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); add = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      cur[i] = (cur[i] + add) & 255;
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      if (colour === 6) { cur.copy(out, o, x * 4, x * 4 + 4); continue; }
      if (colour === 2) {
        const r = cur[x * 3], g = cur[x * 3 + 1], bl = cur[x * 3 + 2];
        const clear = trns && trns.length >= 6 && trns.readUInt16BE(0) === r && trns.readUInt16BE(2) === g && trns.readUInt16BE(4) === bl;
        out[o] = r; out[o + 1] = g; out[o + 2] = bl; out[o + 3] = clear ? 0 : 255;
        continue;
      }
      if (colour === 0) {
        const v = cur[x];
        out[o] = out[o + 1] = out[o + 2] = v; out[o + 3] = trns && trns.length >= 2 && trns.readUInt16BE(0) === v ? 0 : 255;
        continue;
      }
      if (colour === 4) { out[o] = out[o + 1] = out[o + 2] = cur[x * 2]; out[o + 3] = cur[x * 2 + 1]; continue; }
      // palette
      const bit = x * depth;
      const idx = (cur[bit >> 3] >> (8 - depth - (bit & 7))) & ((1 << depth) - 1);
      if (idx * 3 + 2 >= palette.length) fail('a pixel names a colour its palette does not have');
      out[o] = palette[idx * 3]; out[o + 1] = palette[idx * 3 + 1]; out[o + 2] = palette[idx * 3 + 2];
      out[o + 3] = trns && idx < trns.length ? trns[idx] : 255;
    }
    prev = cur;
  }
  return { width, height, rgba: out };
}

// Every PNG among a feature's data files, decoded, with the total checked.
// → { name: { width, height, rgba } }. Throws PngError naming the file.
function decodeAll(data, limits = IMAGE) {
  const out = {};
  let pixels = 0;
  for (const name of Object.keys(data || {}).filter(isPngName).sort()) {
    let img;
    try { img = decode(data[name], limits); } catch (err) { throw new PngError(`data/${name}: ${err.message}`); }
    pixels += img.width * img.height;
    if (pixels > limits.allPixels) throw new PngError(`data/: its pictures have more than ${limits.allPixels} pixels in all`);
    out[name] = img;
  }
  return out;
}

module.exports = { IMAGE, TEXTURE, HEAD, PngError, isPngName, decode, decodeAll, crc32 };
