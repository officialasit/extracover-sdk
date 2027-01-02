'use strict';

// A head's shape file (.head): how far each point of one of the game's heads
// moves to make another face, and the same for its hair or beard (.hair). It
// holds no game content: only a number for what it was made from, one for the
// layout it was made for, and the movements, in steps of 0.01 mm. The SDK's
// head command writes it and Extra Cover reads it.
// Extra Cover keeps an identical copy.

const START = 16, STEP = 1e-5;   // metres
// most: the furthest a point may move, in metres
const kind = (magic, most, points, what, command) => Object.freeze({ magic: Buffer.from(magic, 'latin1'), most, points, bytes: START + points * 6, what, command });
const HEAD = kind('ECH1', 0.1, 20000, 'a head\'s shape', 'ec-feature head shape'), HAIR = kind('ECW1', 0.15, 120000, 'the shape of hair', 'ec-feature head hair');
const { most: MOST, bytes: BYTES } = HEAD;

class HeadError extends Error {}
const fail = (text) => { throw new HeadError(text); };
const isHeadName = (name) => /\.head$/.test(String(name));
const isHairName = (name) => /\.hair$/.test(String(name));

/** The order its movements are in: by place on the picture (uv: a whole number a point), then in space. */
const order = (uv, pos) => uv.map((_, i) => i).sort((a, b) => uv[a] - uv[b] || pos[a][0] - pos[b][0] || pos[a][1] - pos[b][1] || pos[a][2] - pos[b][2]);

function hash(bytes) { let h = 0x811c9dc5; for (const b of bytes) h = Math.imul(h ^ b, 0x01000193) >>> 0; return h; }
/** A number for where the points are on the picture. */
const layout = (uv) => hash(new Uint8Array(Uint32Array.from(uv).sort().buffer));
/** A number for a head's name. */
const idOf = (name) => hash(Buffer.from(name.toLowerCase(), 'latin1'));
/** The same for hair or a beard: which head's (or hairstyle's), which part of it, and whether it is what shows under a cap. */
const hairId = (like, part, cap = false) => idOf(`${like} ${part}${cap ? ' cap' : ''}`);
/** A number for where the points of hair are on the picture, in the order its movements are in: the game's own. */
const strands = (uv) => hash(new Uint8Array(Uint32Array.from(uv).buffer));

/** A .head file → { like, layout, moves: [[x, y, z]] in metres }. Throws HeadError with a reason. */
function read(buf, { magic, most, points, what, command } = HEAD) {
  if (!Buffer.isBuffer(buf) || buf.length < START || !buf.subarray(0, 4).equals(magic)) fail(`not ${what}: make it with ${command}`);
  const count = buf.readUInt32LE(12), moves = [];
  if (count < 1 || count > points || buf.length !== START + count * 6) fail('damaged: its length does not match');
  for (let i = 0; i < count; i++) moves.push([0, 2, 4].map((k) => buf.readInt16LE(START + i * 6 + k) * STEP));
  if (moves.some((m) => Math.hypot(...m) > most + STEP)) fail(`a point moves more than ${most * 100} cm`);
  return { like: buf.readUInt32LE(4), layout: buf.readUInt32LE(8), moves };
}

/** A head's picture: square, 256 to 2048 pixels a side, a power of two, as the game's are. */
function picture({ width, height }) {
  if (width !== height || ![256, 512, 1024, 2048].includes(width)) fail(`${width} × ${height}: a head's picture is 256, 512, 1024 or 2048 pixels a side, square`);
}

function write({ like, layout: made, moves }, { magic, most, points } = HEAD) {
  if (moves.length > points) fail(`over ${points} points`);
  const buf = Buffer.alloc(START + moves.length * 6);
  magic.copy(buf);
  [like, made, moves.length].forEach((v, i) => buf.writeUInt32LE(v, 4 + i * 4));
  moves.forEach((m, i) => {
    if (Math.hypot(...m) > most) fail(`a point moves more than ${most * 100} cm`);
    m.forEach((v, k) => buf.writeInt16LE(Math.round(v / STEP), START + i * 6 + k * 2));
  });
  return buf;
}

module.exports = { HeadError, HEAD, HAIR, BYTES, STEP, MOST, isHeadName, isHairName, idOf, hairId, order, layout, strands, read, picture, write };
