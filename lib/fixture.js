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

// Data only: outside strings and comments, no `function` (so reading the
// file runs nothing) and nothing but what lib/inspect.js writes.
function dataOnly(text) {
  let rest = '';
  for (let i = 0; i < text.length;) {
    const c = text[i];
    if (c === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== '"') j += text[j] === '\\' ? 2 : 1;
      if (j >= text.length) return false;
      rest += ' 0 ';
      i = j + 1;
    } else if (text.startsWith('--[[', i)) {
      const j = text.indexOf(']]', i + 4);
      if (j < 0) return false;
      rest += ' ';
      i = j + 2;
    } else { rest += c; i += 1; }
  }
  if (/[^\sA-Za-z0-9_{}[\]=,.\-+/]/.test(rest)) return false;
  return !/\b(function|while|repeat|for|goto|local|return|do|end|if)\b/.test(rest);
}

// The entries of a test/fixtures.lua this command wrote: Map label -> text.
// Anything else (a file you wrote yourself) is refused rather than replaced.
function readExisting(text) {
  const entries = new Map();
  if (text == null) return entries;
  const lines = String(text).replace(/\r\n/g, '\n').split('\n');
  if (!lines[0].startsWith(HEAD)) throw new FixtureError('test/fixtures.lua was not written by ec-feature fixture: move it away (or rename it) and run this again.');
  for (const l of lines) {
    const m = /^\t\["([A-Za-z0-9_.-]{1,40})"\] = (.*),$/.exec(l);
    if (m) entries.set(m[1], m[2]);
  }
  return entries;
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

module.exports = { parseLog, dataOnly, readExisting, render, FixtureError, HEAD, LABEL };
