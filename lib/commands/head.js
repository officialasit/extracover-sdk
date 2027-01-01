'use strict';

// A head's shape: how an edited copy of a head differs from the one Extra Cover
// saved (Settings → Troubleshooting → Save a player's head). Only the
// differences go in the feature, never the game's own head.

const fs = require('fs');
const path = require('path');
const Glb = require('../glb.js');
const Shape = require('../head-shape.js');
const { say, die, positional } = require('../cli/io.js');

const NEAR = 2e-4;   // two places on the picture this close are the same one: 3D tools round them

function open(file) {
  let buf;
  try {
    if (fs.statSync(file).size > Glb.MODEL.bytes) die(`${file}: over ${Glb.MODEL.bytes / 1048576} MB`);
    buf = fs.readFileSync(file);
  } catch (err) { die(`${file}: ${err.code === 'ENOENT' ? 'there is no such file' : err.message}`); }
  let model;
  try { model = Glb.read(buf); } catch (err) { if (err instanceof Glb.GlbError) die(`${file}: ${err.message}`); throw err; }
  const pos = [], uv = [];
  for (const p of model.parts) for (let i = 0; i < p.positions.length / 3; i++) { pos.push([...p.positions.subarray(i * 3, i * 3 + 3)]); uv.push([...p.uvs.subarray(i * 2, i * 2 + 2)]); }
  return { buf, pos, uv };
}
// what Extra Cover wrote about the head in the file it saved
function about({ buf }) {
  const doc = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString('utf8'));
  const x = doc.meshes && doc.meshes[0] && doc.meshes[0].extras;
  return x && typeof x.extraCoverHead === 'string' && Number.isInteger(x.layout) && x.layout >= 0 && x.layout <= 0xffffffff ? x : null;
}

/** Where each point of the saved head is in the edited one: { moves, lost }. */
function compare(was, now) {
  const near = (a, b) => Math.abs(a[0] - b[0]) <= NEAR && Math.abs(a[1] - b[1]) <= NEAR;
  // the same points in the same order: nothing to look for
  if (was.uv.length === now.uv.length && was.uv.every((u, i) => near(u, now.uv[i]))) return { moves: was.pos.map((p, i) => p.map((v, k) => now.pos[i][k] - v)), lost: 0 };
  const cell = (u) => u.map((v) => Math.floor(v / NEAR));
  // every point at one place on the picture, each position once: where the skin
  // meets itself, several are
  const index = ({ uv }) => { const m = new Map(); uv.forEach((u, i) => { const k = cell(u).join(); (m.get(k) || m.set(k, []).get(k)).push(i); }); return m; };
  const at = (side, cells, u) => {
    const [x, y] = cell(u), found = new Map();
    for (let a = x - 1; a <= x + 1; a++) for (let b = y - 1; b <= y + 1; b++) for (const j of cells.get(`${a},${b}`) || []) {
      if (near(u, side.uv[j])) found.set(side.pos[j].map((v) => v.toFixed(5)).join(), side.pos[j]);
    }
    return [...found.values()];
  };
  const middle = (points) => [0, 1, 2].map((k) => points.reduce((n, p) => n + p[k], 0) / points.length);
  const wasCells = index(was), nowCells = index(now);
  let lost = 0;
  const moves = was.pos.map((p, i) => {
    const there = at(now, nowCells, was.uv[i]);
    if (!there.length) { lost++; return [0, 0, 0]; }
    // the one that is where this point is among those that share its place
    const from = middle(at(was, wasCells, was.uv[i])), to = middle(there);
    const off = (q) => Math.hypot(...q.map((v, k) => (v - to[k]) - (p[k] - from[k])));
    const best = there.reduce((x, q) => (off(q) < off(x) ? q : x));
    return p.map((v, k) => best[k] - v);
  });
  return { moves, lost };
}

function head(sub, ...rest) {
  const usage = 'Usage: ec-feature head shape <saved.glb> <edited.glb> <data/name.head>\n  saved.glb: the head as Extra Cover saved it (developer mode, Save a player\'s head); edited.glb: your copy with another shape';
  if (sub !== 'shape') die(usage);
  const [saved, edited, out] = positional(rest, 3, usage);
  if (!saved || !edited || !out) die(usage);
  if (!Shape.isHeadName(out)) die(`${out}: a shape's file ends in .head`);
  const was = open(saved), now = open(edited), x = about(was);
  if (!x) die(`${saved} is not a head as Extra Cover saved it: give that file first, then your edited copy.`);
  const { moves, lost } = compare(was, now);
  if (lost) die(`${edited}: ${lost} of the head's ${moves.length} points are gone or have another UV. Move points only: do not delete, merge, remesh or change the UV map.`);
  const far = moves.map((m) => Math.hypot(...m)), most = Math.max(...far);
  if (most < Shape.STEP) die(`${edited} has the same shape as ${saved}.`);
  let buf;
  try { buf = Shape.write({ like: Shape.idOf(x.extraCoverHead), layout: x.layout, moves }); } catch (err) {
    if (err instanceof Shape.HeadError) die(`${edited}: ${err.message}. Keep the head where it was, at its own size (in metres).`);
    throw err;
  }
  fs.writeFileSync(out, buf);
  say(`${path.basename(out)}: ${far.filter((d) => d >= Shape.STEP).length} of ${moves.length} points moved, at most ${(most * 1000).toFixed(1)} mm.`);
  say(`In feature.json, heads: "like": ${JSON.stringify(x.extraCoverHead)}, "shape": ${JSON.stringify(path.basename(out))}.`);
}

module.exports = head;
