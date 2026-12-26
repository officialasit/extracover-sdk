'use strict';

// Rules for a feature's Lua source (docs/FORMAT.md → "Code rules"). Extra
// Cover runs a feature in a restricted environment where these names read as
// nil; the linter tells you before the game does. The environment catches
// mistakes; it is not what keeps players safe (the signing review is), so the
// linter also refuses the usual ways round it.

// The game loader's tables and functions, which hand out game module environments.
const LOADER_NAMES = ['LOADED', 'OLDLOADED', 'TEMP_LOADED', 'REGISTERED', 'import', 'register', 'importGameSpecific',
  'loadTemp', 'reloadPackages', 'reloadPackage', 'unloadPackage', 'addPackage', 'loadDataFile', 'registerOnReload',
  'createTempLoadedTable', 'destroyTempLoadedTable', 'hasTempLoadedTable', 'popTempClassesTable'];
const BLOCKED = ['io', 'os', 'ffi', 'debug', 'require', 'package', 'load', 'loadstring', 'loadfile', 'dofile',
  'getfenv', 'setfenv', '_G', '_ENV', 'getmetatable', 'jit', 'rawset', 'collectgarbage', 'newproxy', 'module',
  ...LOADER_NAMES,
  // Extra Cover's own records (the match in progress, running features): features never touch them
  '__ecFeatures', '__ecFeatureRuntime', '__ecFeatureWrites', '__ecFeatureDebug', '__ecLines'];
// Never a legitimate field either: x.io, x["os"], x._G are refused like the names.
// (load, require-free names such as register or import are ordinary method
// names on game objects, so only their global use is refused.)
const FIELD_BLOCKED = ['io', 'os', 'ffi', 'package', '_G', '_ENV', 'loadstring', 'loadfile', 'dofile', 'getfenv',
  'setfenv', 'rawset', 'collectgarbage', 'newproxy', 'require', 'getmetatable', 'loadPackage',
  'LOADED', 'OLDLOADED', 'TEMP_LOADED', 'REGISTERED', '__ecFeatures', '__ecFeatureRuntime', '__ecFeatureWrites', '__ecFeatureDebug', '__ecLines'];
// As fields, worth a look but sometimes a game's own (config.debug).
const FIELD_NOTED = ['debug', 'jit'];
const SOURCE_MAX = 1024 * 1024;

// Comments and strings blanked (newlines kept), so names are found only in code.
function codeOnly(src) {
  let out = '', i = 0;
  const longClose = (at) => { const m = /^\[(=*)\[/.exec(src.slice(at)); return m ? { len: m[0].length, close: `]${m[1]}]` } : null; };
  const skipTo = (end) => { const j = src.indexOf(end, i); const stop = j < 0 ? src.length : j + end.length; out += src.slice(i, stop).replace(/[^\n]/g, ' '); i = stop; };
  while (i < src.length) {
    const c = src[i];
    if (c === '-' && src[i + 1] === '-') {
      const lb = longClose(i + 2);
      if (lb) { out += '  '; i += 2; skipTo(lb.close); }
      else skipTo('\n');
    } else if (c === '[' && longClose(i)) {
      skipTo(longClose(i).close);
    } else if (c === '"' || c === "'") {
      let j = i + 1;
      // A backslash escapes the next character; before a line break (\n, \r,
      // \r\n or \n\r) it continues the string on the next line, as Lua does.
      while (j < src.length && src[j] !== c && src[j] !== '\n' && src[j] !== '\r') {
        if (src[j] !== '\\') { j++; continue; }
        const a = src[j + 1], b = src[j + 2];
        j += ((a === '\r' && b === '\n') || (a === '\n' && b === '\r')) ? 3 : 2;
      }
      out += src.slice(i, j + 1).replace(/[^\n]/g, ' ');
      i = j + 1;
    } else { out += c; i++; }
  }
  return out;
}


// String keys of [ ] lookups, decoded the way Lua reads them (\ddd, \xXX,
// \u{...}, \z, the usual escapes) and long-bracket keys ([[...]]), with the
// line each starts on: so x["\105o"] or x[ [[io]] ] is still "io".
function literalKeys(src) {
  const out = [];
  const lineAt = (i) => src.slice(0, i).split('\n').length;
  const ESC = { a: '\x07', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v', '\\': '\\', '"': '"', "'": "'", '\n': '\n' };
  const decode = (s) => s.replace(/\\(z\s*|x[0-9a-fA-F]{2}|u\{[0-9a-fA-F]+\}|\d{1,3}|[\s\S])/g, (m, e) => {
    if (e[0] === 'z') return '';
    if (e[0] === 'x') return String.fromCharCode(parseInt(e.slice(1), 16));
    if (e[0] === 'u') return String.fromCodePoint(Math.min(parseInt(e.slice(2, -1), 16), 0x10ffff));
    if (/^\d/.test(e)) return String.fromCharCode(Number(e) & 255);
    return ESC[e] !== undefined ? ESC[e] : e;
  });
  for (const m of src.matchAll(/\[\s*(["'])((?:\\[\s\S]|(?!\1)[^\\\n])*)\1\s*\]/g)) out.push({ line: lineAt(m.index), value: decode(m[2]), escaped: m[2].includes('\\') });
  for (const m of src.matchAll(/\[\s*\[(=*)\[([\s\S]*?)\]\1\]\s*\]/g)) out.push({ line: lineAt(m.index), value: m[2].replace(/^\r?\n/, ''), escaped: true });
  return out;
}

// rawget(t, "os") reaches a blocked name through a plain string, as t.os
// would: the string keys of rawget calls, decoded like [ ] keys, with their line.
function rawgetKeys(src, code) {
  const out = [];
  const lineAt = (i) => src.slice(0, i).split('\n').length;
  for (const m of code.matchAll(/(?<![.:\w])rawget\s*\(/g)) {
    let i = m.index + m[0].length, depth = 0;
    for (; i < code.length; i++) {
      const c = code[i];
      if (c === '(' || c === '[' || c === '{') depth++;
      else if (c === ')' || c === ']' || c === '}') { if (!depth) break; depth--; }
      else if (c === ',' && !depth) break;
    }
    if (code[i] !== ',') continue;
    const rest = src.slice(i + 1);
    const q = /^\s*(["'])((?:\\[\s\S]|(?!\1)[^\\\n])*)\1/.exec(rest);
    const lb = q ? null : /^\s*\[(=*)\[([\s\S]*?)\]\1\]/.exec(rest);
    if (q) out.push({ line: lineAt(m.index), value: literalKeys(`[${q[1]}${q[2]}${q[1]}]`)[0].value });
    else if (lb) out.push({ line: lineAt(m.index), value: lb[2].replace(/^\r?\n/, '') });
  }
  return out;
}

// A name written as a key in a table constructor ({ debug = true },
// { a = 1, debug = 2 }) is a field of the new table, not the global, so it
// is judged like a field. `code` is codeOnly text; the name starts at `at`.
// True when a single `=` follows and `{` comes before it, or `,` / `;` with
// `{` the innermost bracket still open.
function constructorKey(code, at, len) {
  const eq = /[ \t\r\n]*=(?!=)/y;
  eq.lastIndex = at + len;
  if (!eq.test(code)) return false;
  let i = at - 1;
  while (i >= 0 && /\s/.test(code[i])) i--;
  if (code[i] === '{') return true;
  if (code[i] !== ',' && code[i] !== ';') return false;
  let depth = 0;
  for (let j = i - 1; j >= 0; j--) {
    const c = code[j];
    if (c === ')' || c === ']' || c === '}') depth++;
    else if (c === '(' || c === '[' || c === '{') { if (!depth) return c === '{'; depth--; }
  }
  return false;
}

// Table-constructor keys among `names`: [{ line, name }].
function constructorKeys(code, names) {
  const out = [];
  const re = new RegExp(`(?<![.:\\w])(${names.join('|')})\\b`, 'g');
  for (const m of code.matchAll(re)) if (constructorKey(code, m.index, m[1].length)) out.push({ line: code.slice(0, m.index).split('\n').length, name: m[1] });
  return out;
}

// Returns problems: [{ line, text }].
function lint(src) {
  const problems = [];
  if (typeof src !== 'string' || !src.length) return [{ line: 1, text: 'the source is empty' }];
  if (Buffer.byteLength(src, 'utf8') > SOURCE_MAX) problems.push({ line: 1, text: 'the source is over 1 MB' });
  if (/^﻿?#/.test(src)) problems.push({ line: 1, text: 'no "#" first line (Extra Cover refuses it)' });
  if (src.includes('\u001b')) problems.push({ line: 1, text: 'no byte 27 (ESC) in the source; write "\\27" in a string instead' });
  if (src.includes('\u0000')) problems.push({ line: 1, text: 'no NUL bytes in the source' });
  // Lua ends a line at a lone CR too, where an editor or a viewer may not: code
  // after one could sit unseen at the end of a comment line
  const cr = /\r(?!\n)/.exec(src);
  if (cr) problems.push({ line: src.slice(0, cr.index).split('\n').length, text: 'a lone CR as a line break: save the file with LF or CRLF line ends' });
  const code = codeOnly(src);
  const lines = code.split('\n');
  // A name used as a global: not a field (a.os, a:os), but `..os` (string
  // concatenation) is the global again.
  const re = new RegExp(`(^|[^.:\\w]|\\.\\.)(${BLOCKED.join('|')})\\b`, 'g');
  let off = 0;
  lines.forEach((l, n) => {
    for (const m of l.matchAll(re)) {
      // { debug = true }: a key of the feature's own table (judged below, as a field)
      if (m[1] !== '..' && constructorKey(code, off + m.index + m[1].length, m[2].length)) continue;
      problems.push({ line: n + 1, text: `"${m[2]}" is not available to features (use ctx.log to log)` });
    }
    off += l.length + 1;
  });
  for (const k of constructorKeys(code, FIELD_BLOCKED)) problems.push({ line: k.line, text: `"${k.name}" is not available to features, as a key either` });
  // ...and as a field or a [" "] key: through a game table they are the real ones.
  const field = new RegExp(`(?:(?<!\\.)\\.|:)\\s*(${FIELD_BLOCKED.join('|')})\\b`, 'g');
  for (const m of code.matchAll(field)) problems.push({ line: code.slice(0, m.index).split('\n').length, text: `"${m[1]}" is not available to features, as a field either` });
  const banned = new Set([...BLOCKED, ...FIELD_BLOCKED]);
  for (const k of literalKeys(src)) if (banned.has(k.value)) problems.push({ line: k.line, text: `"${k.value}" is not available to features, as a key either` });
  for (const k of rawgetKeys(src, code)) if (banned.has(k.value)) problems.push({ line: k.line, text: `"${k.value}" is not available to features, through rawget either` });
  if (!/\breturn\b/.test(code)) problems.push({ line: lines.length, text: 'the feature must return its module table (return M)' });
  return problems;
}

// Allowed, but the signing review reads them closely: names built at run time
// inside [ ], and debug / jit as fields. Returns [{ line, text }].
function notes(src) {
  const out = [];
  if (typeof src !== 'string') return out;
  const code = codeOnly(src);
  const lines = code.split('\n');
  for (const k of constructorKeys(code, FIELD_NOTED)) out.push({ line: k.line, text: `"${k.name} =" (a table key): the review checks this is not the ${k.name} library` });
  const built = /\[[^\]\n]*(\.\.|\bchar\s*\(|\breverse\s*\(|\bformat\s*\(|\bgsub\s*\(|\brep\s*\(|\bsub\s*\(|\bupper\s*\(|\blower\s*\()[^\]\n]*\]/g;
  const noted = new RegExp(`(?:(?<!\\.)\\.|:)\\s*(${FIELD_NOTED.join('|')})\\b`, 'g');
  for (const k of literalKeys(src)) if (k.escaped) out.push({ line: k.line, text: 'a key written with escapes or long brackets inside [ ]: the review checks what it can reach' });
  lines.forEach((l, n) => {
    for (const _ of l.matchAll(built)) out.push({ line: n + 1, text: 'a key built at run time inside [ ]: the review checks what it can reach' });
    for (const m of l.matchAll(noted)) out.push({ line: n + 1, text: `".${m[1]}": the review checks this is not the ${m[1]} library` });
  });
  return out;
}

// The functions Extra Cover calls on a module, and what asks for each. The test
// runner calls any of them, so one that nothing asks for passes its tests and
// then never runs in the game.
const hookCall = (call) => [(r) => [r, ...(r.alsoFiles || [])].some((p) => (p.hooks || []).some((h) => h.call === call)), `a hook with "call": "${call}" in hooks.json`];
const ASKED_BY = {
  update: hookCall('update'), onHook: hookCall('event'), prefix: hookCall('prefix'), postfix: hookCall('postfix'), hold: hookCall('hold'),
  line: [(r) => [r, ...(r.alsoFiles || [])].some((p) => (p.lines || []).length), 'a line hook in hooks.json'],
  onMoment: [(r) => (r.moments || []).length, '"moments" in hooks.json'],
  onGameEvent: [(r) => (r.events || []).length, '"events" in hooks.json'],
  onInput: [(r) => (r.input || []).length, '"input" in feature.json'],
  onInputRelease: [(r) => (r.input || []).length, '"input" in feature.json'],
  draw: [(r) => r.overlay, '"overlay": true in feature.json'],
  drawPage: [(r) => r.page, '"page": true in feature.json'],
};
// main: src/feature.lua. Only functions set by name on the table it returns,
// and not one its own code uses as well (a helper that happens to have the name).
function neverCalled(main, recipe) {
  const code = codeOnly(main), count = (re) => (code.match(re) || []).length, table = /\breturn\s+([A-Za-z_]\w*)\s*;?\s*$/.exec(code);
  if (!table) return [];
  return Object.entries(ASKED_BY).filter(([name, [asked]]) => {
    if (asked(recipe)) return false;
    const set = count(new RegExp(`\\bfunction\\s+${table[1]}\\s*[.:]\\s*${name}\\s*\\(|(?:^|[^\\w.:])${table[1]}\\s*\\.\\s*${name}\\s*=(?!=)`, 'g'));
    return set > 0 && count(new RegExp(`\\b${table[1]}\\s*[.:]\\s*${name}\\b`, 'g')) === set;
  }).map(([name, [, by]]) => ({ name, by }));
}

module.exports = { neverCalled, literalKeys, rawgetKeys, constructorKey, lint, notes, BLOCKED, FIELD_BLOCKED, FIELD_NOTED, LOADER_NAMES, codeOnly };
