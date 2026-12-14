'use strict';

// A feature's Lua source from its src/ folder (docs/rules/FEATURES.md →
// "Several source files"). The SDK keeps an identical copy (lib/bundle.js):
// what a contributor tests and what the signing service compiles must be the
// same text, so tools/feature-sdk-compat-test.js holds the two equal.
//
// src/feature.lua is the feature. Other src/<name>.lua files are modules it
// (or another module) loads with use("<name>"): each runs once, the first
// time it is used, and use returns what it returned. With feature.lua alone
// the source is that file, byte for byte.
//
// The text, with modules:
//   local __ecModules, __ecLoaded = {}, {}
//   local function use(name) ... end
//   __ecModules["helpers"] = function(...)
//   <src/helpers.lua>
//   end
//   ...                                   (modules sorted by name)
//   <src/feature.lua>
// `map` says which lines came from which file, for messages.
//
// Every file must compile on its own before it is joined (chunks() lists
// them; the caller checks each with LuaJIT): a complete chunk closes every
// block, string and comment it opens, so no module can reach outside its
// wrapper and make the joined program read differently from the files the
// reviewer reads one by one.

const NAME_RE = /^[a-z][a-z0-9_]{0,31}$/;
const LIMITS = Object.freeze({ modules: 32, bytes: 1024 * 1024 });
const HEADER = [
  'local __ecModules, __ecLoaded = {}, {}',
  'local function use(name)',
  '\tlocal v = __ecLoaded[name]',
  '\tif v == false then error("use: src/" .. tostring(name) .. ".lua uses itself (through another module)", 2) end',
  '\tif v ~= nil then return v end',
  '\tlocal f = __ecModules[name]',
  '\tif f == nil then error("use: there is no src/" .. tostring(name) .. ".lua", 2) end',
  '\t__ecLoaded[name] = false',
  '\tv = f(name)',
  '\tif v == nil then v = true end',
  '\t__ecLoaded[name] = v',
  '\treturn v',
  'end',
];

class BundleError extends Error {}

// files: { 'src/feature.lua': Buffer|string, 'src/<name>.lua': ..., other paths ignored }
// → { source, map: [{ file, from, to }] }, or throws BundleError.
function bundle(files) {
  const text = (v) => (Buffer.isBuffer(v) ? v.toString('utf8') : String(v));
  const src = Object.keys(files).filter((k) => k.startsWith('src/'));
  for (const k of src) {
    const m = /^src\/([^/]+)\.lua$/.exec(k);
    if (!m || !(m[1] === 'feature' || NAME_RE.test(m[1]))) throw new BundleError(`${k}: src/ holds feature.lua and modules named a-z, 0-9 and _ (each name.lua), nothing else`);
  }
  if (!files['src/feature.lua']) throw new BundleError('src/feature.lua is missing');
  const names = src.map((k) => k.slice(4, -4)).filter((n) => n !== 'feature').sort();
  if (names.length > LIMITS.modules) throw new BundleError(`src/: at most ${LIMITS.modules} modules besides feature.lua`);
  for (const k of src) {
    const t = text(files[k]);
    if (t.includes('\u001b') || t.includes('\u0000') || /^﻿?#/.test(t)) throw new BundleError(`${k} is not plain Lua text`);
  }
  let total = 0;
  for (const k of src) total += Buffer.isBuffer(files[k]) ? files[k].length : Buffer.byteLength(String(files[k]), 'utf8');
  // a rough early stop for huge input; the exact check is on the built source below
  if (total > LIMITS.bytes * 2) throw new BundleError(`the feature's Lua is larger than ${LIMITS.bytes} bytes in all`);
  const main = text(files['src/feature.lua']);
  if (!names.length) return { source: main, map: [{ file: 'src/feature.lua', from: 1, to: lineCount(main) }] };

  const out = [...HEADER];
  const map = [];
  // one line at a time: push(...lines) overflows the stack on a long file
  const add = (lines) => { for (const l of lines) out.push(l); };
  for (const n of names) {
    const body = trimNl(text(files[`src/${n}.lua`]).replace(/\r\n/g, '\n'));
    out.push(`__ecModules["${n}"] = function(...)`);
    const from = out.length + 1;
    add(body.split('\n'));
    map.push({ file: `src/${n}.lua`, from, to: out.length });
    out.push('end');
  }
  const from = out.length + 1;
  const mainLines = trimNl(main.replace(/\r\n/g, '\n')).split('\n');
  add(mainLines);
  map.push({ file: 'src/feature.lua', from, to: out.length });
  const source = out.join('\n') + '\n';
  if (Buffer.byteLength(source, 'utf8') > LIMITS.bytes) throw new BundleError(`the feature's Lua is larger than ${LIMITS.bytes} bytes in all`);
  return { source, map };
}

// The files to compile one by one before bundle(): [{ file, text }], src/ only.
function chunks(files) {
  return Object.keys(files).filter((k) => /^src\/[^/]+\.lua$/.test(k)).sort()
    .map((k) => ({ file: k, text: Buffer.isBuffer(files[k]) ? files[k].toString('utf8') : String(files[k]) }));
}

function lineCount(s) { return trimNl(s).split('\n').length; }
// s without its trailing newlines (a loop: /\n*$/ takes quadratic time on a
// long run of them)
function trimNl(s) { let e = s.length; while (e > 0 && s.charCodeAt(e - 1) === 10) e--; return s.slice(0, e); }

// A line of the bundled source → "src/<file>.lua:<line>" (or the bundle's own line).
function where(map, line) {
  for (const m of map) if (line >= m.from && line <= m.to) return `${m.file}:${line - m.from + 1}`;
  return `line ${line}`;
}

module.exports = { bundle, chunks, where, BundleError, NAME_RE, LIMITS, HEADER };
