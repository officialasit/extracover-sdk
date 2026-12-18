'use strict';

// Traces: what reached a feature in the game, and what it answered.
//
// Extra Cover writes one while developer mode is on, for a feature you built
// yourself (never a signed one), to %TEMP%\extracover-feature-<id>.trace: a
// fresh file each session, the last one kept as .old. `ec-feature trace`
// copies it into the feature's traces/ folder, and `ec-feature test` replays
// every trace there through the mock runner: the same calls, in order, and
// a failure for each answer or error that differs.
//
// The file, line by line:
//   { trace = 1, id = "<id>", version = "<version>" }                the header
//   { seq = 1, t = 0.12, call = "setup", args = { { ...settings }, n = 1 } }
//   { seq = 2, t = 3.40, call = "prefix", name = "<event>", args = { ..., n = 2 }, answer = { "skip", 1, n = 2 } }
//   { seq = 3, ..., call = "event", ..., error = "feature.lua:12: ..." }
//   -- a note (the trace is full, more calls this match were not recorded)
// Every record is plain Lua data, exactly as ctx.debug.inspect writes values
// (lib/inspect.js): checked by grammar here (lib/fixture.js luaData), so
// reading one runs nothing.

const { luaData } = require('./fixture.js');

const MAX_FILE = 8 * 1024 * 1024;   // a session's trace is at most 4 MB
const MAX_TRACES = 20;              // traces/ files replayed by test
const HEADER = /^\{ trace = 1, id = "([a-z0-9][a-z0-9-]{1,39})", version = "([0-9A-Za-z.+-]{1,40})" \}$/;
const RECORD = /^\{ seq = (\d{1,7}), t = \d{1,9}(?:\.\d{1,3})?, call = "([A-Za-z]{1,12})"/;
const CALLS = new Set(['setup', 'reset', 'event', 'gameEvent', 'moment', 'input', 'release', 'prefix', 'postfix', 'hold', 'line']);
const NOTE = /^-- [\x20-\x7e]{0,200}$/;
// what inspect writes where it cut a value short (a function or the game's
// own object, written as nil, is normal and not counted)
const CUT = /--\[\[(?:cut|deeper, not shown|\d+ more|more, not counted)/;
const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}\.trace$/;

class TraceError extends Error {}

// A trace's text: { id, version, records: [line], notes: [line], cut, calls }.
// Throws TraceError for anything Extra Cover did not write.
function parse(text) {
  const lines = String(text).replace(/^﻿/, '').split(/\r?\n/);
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  if (!lines.length) throw new TraceError('the trace is empty');
  const h = HEADER.exec(lines[0]);
  if (!h) throw new TraceError('this is not a trace Extra Cover wrote (its first line is not the header)');
  const records = [], notes = [];
  const calls = {};
  let last = 0, cut = 0;
  for (let i = 1; i < lines.length; i++) {
    const l = lines[i];
    if (NOTE.test(l)) { notes.push(l); continue; }
    const m = RECORD.exec(l);
    if (!m || !CALLS.has(m[2])) throw new TraceError(`line ${i + 1} is not a record Extra Cover writes`);
    const seq = Number(m[1]);
    if (seq <= last) throw new TraceError(`line ${i + 1}: the records are out of order`);
    last = seq;
    if (!luaData(l)) throw new TraceError(`line ${i + 1} is not plain data`);
    if (CUT.test(l)) cut += 1;
    calls[m[2]] = (calls[m[2]] || 0) + 1;
    records.push(l);
  }
  return { id: h[1], version: h[2], header: lines[0], records, notes, cut, calls };
}

// The trace as one Lua chunk for the mock runner: return { header, record, ... }.
function toLua(t) {
  return `return {\n${[t.header, ...t.records].join(',\n')}\n}\n`;
}

// "event 12, prefix 3" for a summary line.
const summary = (calls) => Object.entries(calls).filter(([k]) => k !== 'setup').map(([k, v]) => `${k} ${v}`).join(', ');

module.exports = { parse, toLua, summary, TraceError, MAX_FILE, MAX_TRACES, NAME, CALLS };
