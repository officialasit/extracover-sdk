'use strict';

// A head's shape file (.head): how far each point of one of the game's heads
// moves to make another face. It holds no game content: only a number for
// the head's name, one for the layout it was made for, and the movements, in steps of
// 0.01 mm. The SDK's head command writes it and Extra Cover reads it.
// Extra Cover keeps an identical copy.

const MAGIC = Buffer.from('ECH1', 'latin1'), START = 16;
const STEP = 1e-5, MOST = 0.1, POINTS = 20000, BYTES = START + POINTS * 6;   // metres: a step, and the furthest a point may move

class HeadError extends Error {}
const fail = (text) => { throw new HeadError(text); };
const isHeadName = (name) => /\.head$/.test(String(name));

/** The order its movements are in: by place on the picture (uv: a whole number a point), then in space. */
const order = (uv, pos) => uv.map((_, i) => i).sort((a, b) => uv[a] - uv[b] || pos[a][0] - pos[b][0] || pos[a][1] - pos[b][1] || pos[a][2] - pos[b][2]);

function hash(bytes) { let h = 0x811c9dc5; for (const b of bytes) h = Math.imul(h ^ b, 0x01000193) >>> 0; return h; }
/** A number for where the points are on the picture. */
const layout = (uv) => hash(new Uint8Array(Uint32Array.from(uv).sort().buffer));
/** A number for a head's name. */
const idOf = (name) => hash(Buffer.from(name.toLowerCase(), 'latin1'));

/** A .head file → { like, layout, moves: [[x, y, z]] in metres }. Throws HeadError with a reason. */
function read(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < START || !buf.subarray(0, 4).equals(MAGIC)) fail('not a head\'s shape: make it with ec-feature head');
  const count = buf.readUInt32LE(12), moves = [];
  if (count < 1 || count > POINTS || buf.length !== START + count * 6) fail('damaged: its length does not match');
  for (let i = 0; i < count; i++) moves.push([0, 2, 4].map((k) => buf.readInt16LE(START + i * 6 + k) * STEP));
  if (moves.some((m) => Math.hypot(...m) > MOST + STEP)) fail(`a point moves more than ${MOST * 100} cm`);
  return { like: buf.readUInt32LE(4), layout: buf.readUInt32LE(8), moves };
}

/** A head's picture: square, 256 to 2048 pixels a side, a power of two, as the game's are. */
function picture({ width, height }) {
  if (width !== height || ![256, 512, 1024, 2048].includes(width)) fail(`${width} × ${height}: a head's picture is 256, 512, 1024 or 2048 pixels a side, square`);
}

function write({ like, layout: made, moves }) {
  const buf = Buffer.alloc(START + moves.length * 6);
  MAGIC.copy(buf);
  [like, made, moves.length].forEach((v, i) => buf.writeUInt32LE(v, 4 + i * 4));
  moves.forEach((m, i) => {
    if (Math.hypot(...m) > MOST) fail(`a point moves more than ${MOST * 100} cm`);
    m.forEach((v, k) => buf.writeInt16LE(Math.round(v / STEP), START + i * 6 + k * 2));
  });
  return buf;
}

module.exports = { HeadError, BYTES, STEP, MOST, isHeadName, idOf, order, layout, read, picture, write };
