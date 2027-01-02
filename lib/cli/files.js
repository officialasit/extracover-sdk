'use strict';

// Reading a feature folder. It may come from someone else, so everything read
// from it is treated as a stranger's: plain files only (no links or junctions
// leading out of the folder), sizes checked before reading, Lua as text only
// (never bytecode).

const fs = require('fs');
const path = require('path');
const Bundle = require('../bundle.js');
const Trace = require('../trace.js');
const Wav = require('../wav.js');
const Glb = require('../glb.js');
const Head = require('../head-shape.js');
const Png = require('../png.js');
const Parts = require('../parts/index.js');
const { InputError, die } = require('./io.js');

const LIMITS = { json: 64 * 1024, ui: 1024 * 1024, source: 1024 * 1024, test: 1024 * 1024, cover: 768 * 1024, xaml: 4 * 1024 * 1024, data: 1024 * 1024, fixtures: 4 * 1024 * 1024 };

// A file inside `dir`, read safely: it must be a plain file whose real
// location is inside the folder, no larger than `max`. Returns a Buffer, or
// null when it does not exist (and `optional`).
function readInside(dir, rel, max, { optional = false } = {}) {
  const file = path.join(dir, ...rel.split('/'));
  let st;
  try { st = fs.lstatSync(file); } catch { if (optional) return null; throw new InputError(`${rel} is missing`); }
  if (st.isSymbolicLink() || !st.isFile()) throw new InputError(`${rel} must be a plain file, not a link or folder`);
  const real = fs.realpathSync(file), root = fs.realpathSync(dir);
  if (!real.toLowerCase().startsWith(root.toLowerCase() + path.sep)) throw new InputError(`${rel} leads outside the feature folder`);
  if (st.size > max) throw new InputError(`${rel} is larger than ${Math.round(max / 1024)} KB`);
  return fs.readFileSync(file);
}

// UTF-8 text, refusing invalid bytes (so what is checked is what is packed).
function utf8(buf, rel) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); }
  catch { throw new InputError(`${rel} is not valid UTF-8 text`); }
}

// The feature's traces/*.trace, checked: [{ name, trace }]. Dies on one that
// is not a trace of this feature as Extra Cover writes them.
function readTraces(dir, id) {
  const tdir = path.join(dir, 'traces');
  let names = [];
  try {
    const st = fs.lstatSync(tdir);
    if (st.isSymbolicLink() || !st.isDirectory()) die('traces must be a plain folder, not a link.');
    names = fs.readdirSync(tdir).filter((n) => n.toLowerCase().endsWith('.trace')).sort();
  } catch (err) { if (err.code !== 'ENOENT') throw err; }
  const bad = names.find((n) => !Trace.NAME.test(n));
  if (bad) die(`traces/${bad}: a trace's name is letters, digits, . _ and - (up to 64), ending .trace.`);
  if (names.length > Trace.MAX_TRACES) die(`traces/ has ${names.length} traces: keep at most ${Trace.MAX_TRACES}.`);
  return names.map((name) => {
    let trace;
    try { trace = Trace.parse(utf8(readInside(dir, `traces/${name}`, Trace.MAX_FILE), `traces/${name}`)); }
    catch (err) { die(`traces/${name}: ${err.message}`); }
    if (trace.id !== id) die(`traces/${name} is a trace of ${trace.id}, not of ${id}.`);
    return { name, trace };
  });
}

function readJson(dir, rel, { max = LIMITS.json, optional = false } = {}) {
  try {
    const buf = readInside(dir, rel, max, { optional });
    if (!buf) return {};
    const value = JSON.parse(utf8(buf, rel).replace(/^﻿/, ''));
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return { error: `${rel} must be a JSON object` };
    return { value };
  } catch (err) {
    return { error: err instanceof InputError ? err.message : `${rel} is not valid JSON: ${err.message}` };
  }
}

// Lua as text only: Lua reads a chunk starting with byte 27 (even after a
// "#" first line) as compiled bytecode, which it runs unchecked.
function plainLua(text, rel) {
  if (text.includes('\u001b') || text.includes('\u0000') || /^﻿?#/.test(text)) {
    throw new InputError(`${rel} must be plain Lua text (no byte 27, no NUL, no "#" first line)`);
  }
  return text;
}

// A folder's plain files (never a link or a subfolder: those are problems).
function folderFiles(dir, sub) {
  const at = path.join(dir, sub);
  let st;
  try { st = fs.lstatSync(at); } catch { return []; }
  if (st.isSymbolicLink() || !st.isDirectory()) throw new InputError(`${sub} must be a plain folder, not a link`);
  const out = [];
  for (const e of fs.readdirSync(at, { withFileTypes: true })) {
    if (!e.isFile()) throw new InputError(`${sub}/${e.name}: ${sub}/ holds plain files only (no folders or links)`);
    out.push(e.name);
  }
  return out.sort();
}

// src/feature.lua and its modules (src/<name>.lua, loaded with use("name")),
// joined as Extra Cover's signing service joins them (lib/bundle.js).
function readSource(dir) {
  const files = {};
  for (const name of folderFiles(dir, 'src')) {
    const rel = `src/${name}`;
    files[rel] = plainLua(utf8(readInside(dir, rel, LIMITS.source), rel), rel);
  }
  if (!files['src/feature.lua']) throw new InputError('src/feature.lua is missing');
  const b = Bundle.bundle(files);
  return { ...b, chunks: Bundle.chunks(files), modules: Object.keys(files).filter((k) => k !== 'src/feature.lua').sort() };
}

// data/: files the pack brings (ctx.data), as bytes.
function readData(dir) {
  const out = {};
  for (const name of folderFiles(dir, 'data')) out[name] = readInside(dir, `data/${name}`, /\.wav$/i.test(name) ? Wav.SOUND.inBytes : Glb.isGlbName(name) ? Glb.MODEL.bytes : Head.isHeadName(name) ? Head.BYTES : Head.isHairName(name) ? Head.HAIR.bytes : Png.isPngName(name) ? Math.max(Parts.LIMITS.textureBytes, Parts.LIMITS.headBytes) : LIMITS.data);
  return out;
}

module.exports = { LIMITS, readInside, utf8, readTraces, readJson, plainLua, readSource, readData };
