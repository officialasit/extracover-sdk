'use strict';

// ec-feature fixture: the values ctx.debug.inspect wrote to the feature's log
// in the game, as test/fixtures.lua, so tests run on what the game really
// gave the feature. Pure text work; the command checks the result with LuaJIT.
//
// Log lines (Extra Cover's stub, in developer mode):
//   HH:MM:SS inspect <label> = <text>
//   HH:MM:SS inspect <label> [i/n] <part>        a long text in n parts
// <text> is Lua for one value (lib/inspect.js), with no function in it.

const HEAD = '-- Written by ec-feature fixture from the feature\'s log';
const LABEL = /^[A-Za-z0-9_.-]{1,40}$/;

class FixtureError extends Error {}

// Every complete inspected value in the log text, in order: [{ label, text }].
// A value whose parts are not all there (the log stopped, or was rotated) is
// left out and counted in `broken`.
function parseLog(text) {
  const values = [];
  const open = new Map();
  let broken = 0;
  for (const raw of String(text).split(/\r?\n/)) {
    const m = /^(?:\d\d:\d\d:\d\d )?inspect ([A-Za-z0-9_.-]{1,40}) (?:= (.*)|\[(\d+)\/(\d+)\] (.*))$/.exec(raw);
    if (!m) continue;
    const label = m[1];
    if (m[2] !== undefined) { if (open.delete(label)) broken += 1; values.push({ label, text: m[2] }); continue; }
    const i = Number(m[3]), n = Number(m[4]);
    let o = open.get(label);
    if (i === 1) { if (o) broken += 1; o = { n, next: 1, parts: [] }; open.set(label, o); }
    if (!o || o.n !== n || o.next !== i) { if (o) { open.delete(label); broken += 1; } continue; }
    o.parts.push(m[5]);
    o.next += 1;
    if (i === n) { open.delete(label); values.push({ label, text: o.parts.join('') }); }
  }
  return { values, broken: broken + open.size };
}

// Data only, by grammar: exactly what lib/inspect.js writes and nothing
// else, so reading the file runs nothing. A value is nil, true, false, a
// number (digits, a fraction, an exponent; 0/0, 1/0, -1/0), a "string" of
// printable ASCII with only \ddd escapes, or a table { ... } of values, name =
// value or [string|number|true|false] = value, separated by commas. Notes are
// --[[ ... ]] (no other comment form). Parsed, not pattern-matched: a long
// bracket, a call, an operator or a keyword anywhere is refused.
const WORDS = new Set('and break do else elseif end false for function goto if in local nil not or repeat return then true until while'.split(' '));
function luaData(text, { maxDepth = 64 } = {}) {
  const src = String(text);
  let i = 0;
  const fail = () => { throw new FixtureError('not plain data'); };
  const space = () => {
    for (;;) {
      while (i < src.length && /[ \t\r\n]/.test(src[i])) i += 1;
      if (src.startsWith('--', i)) {
        if (!src.startsWith('--[[', i)) fail();
        const j = src.indexOf(']]', i + 4);
        if (j < 0) fail();
        i = j + 2;
      } else return;
    }
  };
  const number = () => {
    const m = /^-?(?:[01]\/0(?![\w.])|(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?(?![\w.]))/.exec(src.slice(i, i + 64));
    if (!m) return false;
    i += m[0].length;
    return true;
  };
  const string = () => {
    if (src[i] !== '"') return false;
    i += 1;
    for (;;) {
      if (i >= src.length) fail();
      const c = src[i];
      if (c === '"') { i += 1; return true; }
      if (c === '\\') { if (!/^\\\d\d\d/.test(src.slice(i, i + 4))) fail(); i += 4; continue; }
      const code = c.charCodeAt(0);
      if (code < 0x20 || code > 0x7e) fail();
      i += 1;
    }
  };
  const word = () => {
    const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i, i + 64));
    return m ? m[0] : null;
  };
  const expect = (c) => { space(); if (src[i] !== c) fail(); i += 1; };
  const value = (depth) => {
    space();
    if (depth > maxDepth) fail();
    const w = word();
    if (w === 'nil' || w === 'true' || w === 'false') { i += w.length; return; }
    if (w) fail();
    if (string() || number()) return;
    if (src[i] !== '{') fail();
    i += 1;
    space();
    if (src[i] === '}') { i += 1; return; }
    for (;;) {
      space();
      if (src[i] === '[') {
        i += 1;
        space();
        const k = word();
        if (k === 'true' || k === 'false') i += k.length;
        else if (!(string() || number())) fail();
        expect(']');
        expect('=');
        value(depth + 1);
      } else {
        const k = word();
        const save = i;
        if (k && !WORDS.has(k)) {
          i += k.length;
          space();
          if (src[i] === '=' && src[i + 1] !== '=') { i += 1; value(depth + 1); } else { i = save; value(depth + 1); }
        } else value(depth + 1);
      }
      space();
      // a separator may end the table, as Lua allows: inspect writes
      // { 1, 2, --[[5 more]] } past its limits
      if (src[i] === ',') { i += 1; space(); if (src[i] === '}') { i += 1; return; } continue; }
      if (src[i] === '}') { i += 1; return; }
      fail();
    }
  };
  try {
    value(0);
    space();
    return i === src.length;
  } catch (err) {
    if (err instanceof FixtureError) return false;
    throw err;
  }
}
const dataOnly = (text) => luaData(text);

// The entries of a test/fixtures.lua this command wrote: Map label -> text.
// Anything else (a file you wrote yourself) is refused rather than replaced.
function readExisting(text) {
  const entries = new Map();
  if (text == null) return entries;
  const lines = String(text).replace(/\r\n/g, '\n').split('\n');
  if (lines[0] !== `${HEAD}: values the game gave`) throw new FixtureError('test/fixtures.lua was not written by ec-feature fixture: move it away (or rename it) and run this again.');
  checkLines(lines, (label, value) => entries.set(label, value));
  return entries;
}

// Every line of a fixtures file as render writes it: comments, `return {`,
// entries whose values are plain data, `}`. Throws on anything else.
function checkLines(lines, each = () => {}) {
  let open = false, closed = false;
  for (const l of lines) {
    if (closed) { if (l.trim() !== '') throw new FixtureError('test/fixtures.lua: nothing may follow its closing }'); continue; }
    if (!open) {
      if (l === 'return {') open = true;
      else if (!(l.startsWith('-- ') || l === '')) throw new FixtureError('test/fixtures.lua: only comments before return {');
      continue;
    }
    if (l === '}') { closed = true; continue; }
    const m = /^\t\["([A-Za-z0-9_.-]{1,40})"\] = (.*),$/.exec(l);
    if (!m || !luaData(m[2])) throw new FixtureError(`test/fixtures.lua: a line that is not a plain value: ${l.slice(0, 60)}`);
    each(m[1], m[2]);
  }
  if (!closed) throw new FixtureError('test/fixtures.lua is not complete');
}
// The whole file, as `ec-feature test` checks it before tests read it.
function checkFile(text) {
  const lines = String(text).replace(/\r\n/g, '\n').split('\n');
  if (lines[0] !== `${HEAD}: values the game gave`) throw new FixtureError('test/fixtures.lua was not written by ec-feature fixture (run ec-feature fixture again, or remove it)');
  checkLines(lines);
}

// The new file's text. `values` from parseLog; with all, each label holds
// every distinct value seen, in order ({ first, second, ... }), else the last.
function render(existing, values, { all = false, only = null } = {}) {
  const fresh = new Map();
  for (const v of values) {
    if (only && !only.includes(v.label)) continue;
    if (!fresh.has(v.label)) fresh.set(v.label, []);
    const list = fresh.get(v.label);
    if (!list.includes(v.text)) list.push(v.text);
  }
  const out = new Map(existing);
  for (const [label, list] of fresh) out.set(label, all ? `{ ${list.join(', ')} }` : list[list.length - 1]);
  const labels = [...out.keys()].sort();
  const text = [
    `${HEAD}: values the game gave`,
    '-- the feature through ctx.debug.inspect. Tests read them as fixtures["label"].',
    '-- Run it again after playing to refresh them; labels not in the log are kept.',
    'return {',
    ...labels.map((l) => `\t["${l}"] = ${out.get(l)},`),
    '}',
    '',
  ].join('\n');
  return { text, updated: [...fresh.keys()].sort(), kept: labels.filter((l) => !fresh.has(l)) };
}

module.exports = { parseLog, luaData, dataOnly, readExisting, checkFile, render, FixtureError, HEAD, LABEL };
