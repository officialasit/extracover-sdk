'use strict';

// The live log view (ec-feature log, and dev after it hands the pack over):
// the feature's own log as the game writes it, with Extra Cover's lines about
// the feature merged in, coloured by what each line is.
//
//   feature log  %TEMP%\extracover-feature-<id>.log, "HH:MM:SS message" lines
//                written by Extra Cover's stub in the game (one .old kept)
//   app log      Extra Cover's own log (%APPDATA%\extra-cover\logs\main.log for
//                the dev app, %APPDATA%\Extra Cover\logs\main.log installed):
//                only lines naming the feature (installs, refusals, errors)
//
// Everything here only reads.

const fs = require('fs');
const path = require('path');
const Game = require('./game.js');

// What a feature log line is. The patterns are the stub's own messages
// (Extra Cover app/features/host.js); anything else is the feature's ctx.log.
function classify(line) {
  const m = /^(\d\d:\d\d:\d\d) (.*)$/.exec(line);
  const msg = m ? m[2] : line;
  if (/extracover-feature-[a-z0-9-]+:\d+:/.test(msg) || /\bstopped: one call ran past\b/.test(msg) || /^switched off\b/.test(msg)
    || /\bis not a function\b/.test(msg) || /\bis not as expected\b/.test(msg) || /^own sounds: the game played none\b/.test(msg)) return 'error';
  if (/^slow: /.test(msg) || /^overlay off after an error/.test(msg)) return 'warn';
  if (/^cost: /.test(msg)) return 'cost';
  return 'info';
}

// An app log line about this feature: it names the id as a word (a pack id
// is a-z, 0-9 and -, so "sdk-showcase" never matches "sdk-showcase-2").
function aboutFeature(line, id) {
  const esc = id.replace(/[-]/g, '\\-');
  return new RegExp(`(^|[^a-z0-9-])${esc}([^a-z0-9-]|$)`).test(line);
}

function appClass(line) {
  if (/\b(ERROR|FATAL)\b/.test(line)) return 'error';
  if (/\bWARN\b/.test(line) || /\brefus/i.test(line)) return 'warn';
  return 'app';
}

const COLORS = { error: '\x1b[31m', warn: '\x1b[33m', cost: '\x1b[2m', app: '\x1b[36m', gap: '\x1b[2m', info: '' };
const RESET = '\x1b[0m';

function useColor(stream = process.stdout, env = process.env) {
  return !!(stream && stream.isTTY) && !('NO_COLOR' in env) && env.TERM !== 'dumb';
}

// One line as printed. App lines are marked so the two logs stay apart.
// A log line is written by a feature, so its control characters (terminal
// escapes that could move the cursor, recolour or retitle the window) are
// shown as \u2400-style symbols, never sent to the terminal.
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g;
function render(kind, text, color) {
  const safe = String(text).replace(CONTROL, (c) => (c.charCodeAt(0) < 0x20 ? String.fromCharCode(0x2400 + c.charCodeAt(0)) : '\ufffd'));
  return color && COLORS[kind] ? `${COLORS[kind]}${safe}${RESET}` : safe;
}

// What a file gained since pos, as written (a file shorter than pos was
// rotated: read from the top). { text, pos }.
function gained(file, pos) {
  let size;
  try { size = fs.statSync(file).size; } catch { return { text: '', pos }; }
  if (size < pos) pos = 0;
  if (size === pos) return { text: '', pos };
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.alloc(Math.min(size - pos, 1 << 20));
    let n = fs.readSync(fd, buf, 0, buf.length, pos);
    // never cut a character in two: a UTF-8 sequence still being written is
    // left for the next read (lead byte found by stepping over continuations)
    let k = n;
    while (k > 0 && k > n - 4 && (buf[k - 1] & 0xc0) === 0x80) k--;
    if (k > 0) {
      const lead = buf[k - 1];
      const need = lead >= 0xf0 ? 4 : lead >= 0xe0 ? 3 : lead >= 0xc0 ? 2 : 1;
      if (n - (k - 1) < need) n = k - 1;
    }
    return { text: buf.subarray(0, n).toString('utf8'), pos: pos + n };
  } finally { fs.closeSync(fd); }
}

// Seconds of the day from "HH:MM:SS ..." (null when the line has no time).
function secondsOf(line) {
  const m = /^(\d\d):(\d\d):(\d\d) /.exec(line);
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : null;
}

// Extra Cover's log files, newest first: the dev app's and the installed one's.
function appLogs(env = process.env) {
  const roots = [env.APPDATA && path.join(env.APPDATA, 'extra-cover', 'logs'), env.APPDATA && path.join(env.APPDATA, 'Extra Cover', 'logs')].filter(Boolean);
  return roots.map((r) => path.join(r, 'main.log')).filter((f) => { try { return fs.statSync(f).isFile(); } catch { return false; } });
}

// The last `n` lines of a file (reading at most its last 1 MB).
function lastLines(file, n) {
  if (!n) return [];
  let size;
  try { size = fs.statSync(file).size; } catch { return []; }
  const len = Math.min(size, 1 << 20);
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.alloc(len);
    fs.readSync(fd, buf, 0, len, size - len);
    const lines = buf.toString('utf8').split(/\r?\n/).filter(Boolean);
    if (len < size) lines.shift(); // a cut first line
    return lines.slice(-n);
  } finally { fs.closeSync(fd); }
}

// A viewer: feed() it lines (from either log), and it prints them coloured,
// filtered and with a gap marker between sessions; summary() says what it saw.
function viewer({ id, say, color = false, grep = null, gapSeconds = 300 }) {
  const counts = { lines: 0, errors: 0, warnings: 0 };
  let lastCost = null, lastT = null;
  const want = (text) => !grep || text.toLowerCase().includes(grep.toLowerCase());
  return {
    feature(line) {
      if (!line.trim()) return;
      const kind = classify(line);
      if (kind === 'cost') lastCost = line;
      const t = secondsOf(line);
      if (t !== null && lastT !== null && (t - lastT > gapSeconds || t < lastT)) say(render('gap', `── ${line.slice(0, 5)} ──`, color));
      if (t !== null) lastT = t;
      if (!want(line)) return;
      counts.lines++;
      if (kind === 'error') counts.errors++;
      if (kind === 'warn') counts.warnings++;
      say(render(kind, line, color));
    },
    app(line) {
      if (!line.trim() || !aboutFeature(line, id)) return;
      const kind = appClass(line);
      const text = `[Extra Cover] ${line.replace(/^\d{4}-\d\d-\d\dT(\d\d:\d\d:\d\d)\.\d+Z\s+/, '$1Z ')}`;
      if (!want(text)) return;
      counts.lines++;
      if (kind === 'error') counts.errors++;
      if (kind === 'warn') counts.warnings++;
      say(render(kind, text, color));
    },
    summary() {
      const parts = [`${counts.lines} line(s)`, `${counts.errors} error(s)`, `${counts.warnings} warning(s)`];
      return `${parts.join(', ')}${lastCost ? `; last ${lastCost.replace(/^\d\d:\d\d:\d\d /, '')}` : ''}`;
    },
    counts,
  };
}

// Follow both logs until stopped: prints the last `lines` of the feature log
// first, then what each log gains. Returns stop(), which prints the summary.
function follow({ id, say, lines = 20, grep = null, app = true, color = false, env = process.env, intervalMs = 500 }) {
  const file = Game.logPath(id, env);
  if (!file) throw new Game.GameError('No TEMP folder: the game writes no feature log.');
  const v = viewer({ id, say, color, grep });
  const pos = {};
  const start = (f) => { try { pos[f] = fs.statSync(f).size; } catch { pos[f] = 0; } };
  for (const l of lastLines(file, lines)) v.feature(l);
  start(file);
  const appFiles = app ? appLogs(env) : [];
  for (const f of appFiles) start(f);
  const pending = { [file]: '' };
  const pump = (f, each) => {
    const t = gained(f, pos[f]);
    pos[f] = t.pos;
    if (!t.text) return;
    const text = (pending[f] || '') + t.text;
    const parts = text.split(/\r?\n/);
    pending[f] = parts.pop(); // after the last newline: a line not finished yet
    for (const l of parts) each(l);
  };
  const timer = setInterval(() => {
    pump(file, (l) => v.feature(l));
    for (const f of appFiles) pump(f, (l) => v.app(l));
  }, intervalMs);
  return {
    file, appFiles, viewer: v,
    poll() { pump(file, (l) => v.feature(l)); for (const f of appFiles) pump(f, (l) => v.app(l)); },
    stop() { clearInterval(timer); return v.summary(); },
  };
}

module.exports = { gained, classify, aboutFeature, appClass, render, useColor, secondsOf, appLogs, lastLines, viewer, follow };
