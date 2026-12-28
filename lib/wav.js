'use strict';

// A feature's own sounds (recipe `sounds`, ctx.sound.play of its own names):
// WAV files from its data/ folder, read here and written as the Wwise PCM
// .wem the game plays (RIFF/WAVE, the short 0x18-byte fmt with tag 0xFFFE and
// cbSize 6; a PCM .wem in a slot that was Vorbis was heard in game during the
// commentary work, and Pack Studio writes the same layout). Read by Extra
// Cover at install and by the SDK's check, never in the game.
//
// A stranger's file: every length is checked before it is used, and anything
// this does not plainly understand is refused with a reason the creator can
// act on. In: PCM 8/16/24/32-bit or 32-bit float, 1 or 2 channels, 8-96 kHz.
// Out: the slot's own shape (rate and channels), resampled linearly.
//
// The SDK keeps an identical copy (lib/wav.js); tools/feature-sdk-compat-test.js
// holds the two equal.

// together: one feature's sounds (more: with recipe `moreSounds`). A second is about 170 KB in the game.
const SOUND = Object.freeze({ seconds: 30, together: 60, more: 300, inBytes: 8 * 1024 * 1024, outBytes: 6 * 1024 * 1024 });

class WavError extends Error {}
const fail = (why) => { throw new WavError(why); };

function chunks(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12 || buf.toString('latin1', 0, 4) !== 'RIFF' || buf.toString('latin1', 8, 12) !== 'WAVE') fail('it is not a WAV file');
  const out = {};
  let at = 12;
  while (at + 8 <= buf.length) {
    const id = buf.toString('latin1', at, at + 4), len = buf.readUInt32LE(at + 4);
    if (at + 8 + len > buf.length) {
      if (id === 'data') { out.data = buf.subarray(at + 8); break; }   // a data size past the end (some editors): read what is there
      fail(`its ${id.replace(/[^\x20-\x7e]/g, '?')} section runs past the end of the file`);
    }
    if (!out[id]) out[id] = buf.subarray(at + 8, at + 8 + len);
    at += 8 + len + (len & 1);
  }
  return out;
}

// → { rate, channels, frames, samples: Float32Array (interleaved, -1..1) }
function decode(buf, limits = SOUND) {
  if (Buffer.isBuffer(buf) && buf.length > limits.inBytes) fail(`it is ${Math.round(buf.length / 1048576)} MB: at most ${limits.inBytes / 1048576} MB`);
  const c = chunks(buf);
  const fmt = c['fmt '];
  if (!fmt || fmt.length < 16) fail('it has no format section');
  let tag = fmt.readUInt16LE(0);
  const channels = fmt.readUInt16LE(2), rate = fmt.readUInt32LE(4), bits = fmt.readUInt16LE(14);
  // WAVE_FORMAT_EXTENSIBLE: the sub-format GUID's first word is the real tag
  if (tag === 0xFFFE) {
    if (fmt.length < 40) fail('it is a Wwise sound (.wem), not a WAV: export a plain WAV');
    tag = fmt.readUInt16LE(24);
  }
  if (tag !== 1 && tag !== 3) fail(tag === 0xFFFF ? 'it is a Wwise sound (.wem), not a WAV: export a plain WAV' : 'it is compressed: save it as an uncompressed (PCM) WAV');
  if (channels < 1 || channels > 2) fail(`it has ${channels} channels: save it as mono or stereo`);
  if (rate < 8000 || rate > 96000) fail(`its sample rate is ${rate} Hz: use 8,000 to 96,000`);
  if (tag === 1 && ![8, 16, 24, 32].includes(bits)) fail(`it is ${bits}-bit: save it as 16-bit`);
  if (tag === 3 && bits !== 32) fail('it is 64-bit float: save it as 16-bit');
  const data = c.data;
  if (!data || !data.length) fail('it has no sound in it');
  const bytes = bits / 8, frameBytes = bytes * channels;
  const frames = Math.floor(data.length / frameBytes);
  if (!frames) fail('it has no sound in it');
  if (frames / rate > limits.seconds) fail(`it is ${(frames / rate).toFixed(1)} s long: at most ${limits.seconds} s`);
  const samples = new Float32Array(frames * channels);
  for (let i = 0; i < frames * channels; i++) {
    const o = i * bytes;
    let v;
    if (tag === 3) v = data.readFloatLE(o);
    else if (bits === 8) v = (data[o] - 128) / 128;
    else if (bits === 16) v = data.readInt16LE(o) / 32768;
    else if (bits === 24) v = data.readIntLE(o, 3) / 8388608;
    else v = data.readInt32LE(o) / 2147483648;
    samples[i] = Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0;
  }
  return { rate, channels, frames, samples };
}

// Resampled (linear) to `rate`, made `channels` (mono doubled, or stereo averaged).
function shape(sound, rate, channels) {
  const outFrames = Math.max(1, Math.round(sound.frames * rate / sound.rate));
  const out = new Float32Array(outFrames * channels);
  const step = sound.rate / rate;
  for (let f = 0; f < outFrames; f++) {
    const pos = f * step, i0 = Math.min(sound.frames - 1, Math.floor(pos)), i1 = Math.min(sound.frames - 1, i0 + 1), t = pos - Math.floor(pos);
    for (let ch = 0; ch < channels; ch++) {
      const src = (i) => (sound.channels === 1 ? sound.samples[i]
        : channels === 1 ? (sound.samples[i * 2] + sound.samples[i * 2 + 1]) / 2 : sound.samples[i * 2 + Math.min(ch, 1)]);
      out[f * channels + ch] = src(i0) + (src(i1) - src(i0)) * t;
    }
  }
  return out;
}

// Wwise's packed channel configuration: count, type 1 (standard), speaker mask.
const channelConfig = (channels) => (channels === 1 ? (1 | (1 << 8) | (0x4 << 12)) : (2 | (1 << 8) | (0x3 << 12))) >>> 0;

// A WAV → the Wwise PCM .wem for a slot of `rate` Hz and `channels` channels.
function toWwisePcm(buf, { rate = 44100, channels = 2, limits = SOUND } = {}) {
  const sound = decode(buf, limits);
  const pcm = shape(sound, rate, channels);
  const dataBytes = pcm.length * 2;
  if (dataBytes > limits.outBytes) fail(`it would be ${Math.round(dataBytes / 1048576)} MB in the game: make it shorter`);
  const out = Buffer.alloc(12 + 8 + 0x18 + 8 + dataBytes);
  out.write('RIFF', 0, 'latin1'); out.writeUInt32LE(out.length - 8, 4); out.write('WAVE', 8, 'latin1');
  out.write('fmt ', 12, 'latin1'); out.writeUInt32LE(0x18, 16);
  out.writeUInt16LE(0xFFFE, 20); out.writeUInt16LE(channels, 22); out.writeUInt32LE(rate, 24);
  out.writeUInt32LE(rate * channels * 2, 28); out.writeUInt16LE(channels * 2, 32); out.writeUInt16LE(16, 34);
  out.writeUInt16LE(6, 36); out.writeUInt16LE(0, 38); out.writeUInt32LE(channelConfig(channels), 40);
  out.write('data', 44, 'latin1'); out.writeUInt32LE(dataBytes, 48);
  for (let i = 0; i < pcm.length; i++) {
    const v = Math.max(-1, Math.min(1, pcm[i]));
    out.writeInt16LE(Math.round(v < 0 ? v * 32768 : v * 32767), 52 + i * 2);
  }
  return { wem: out, seconds: sound.frames / sound.rate, peak: pcm.reduce((m, v) => Math.max(m, Math.abs(v)), 0) };
}

module.exports = { SOUND, WavError, decode, shape, toWwisePcm, channelConfig };
