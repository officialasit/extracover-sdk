'use strict';

// Rules for a feature's Lua source (docs/FORMAT.md → "Code rules"). Extra
// Cover runs a feature in a restricted environment where these names read as
// nil; the linter tells you before the game does.

const BLOCKED = ['io', 'os', 'ffi', 'debug', 'require', 'package', 'load', 'loadstring', 'loadfile', 'dofile',
  'getfenv', 'setfenv', '_G', 'rawset', 'collectgarbage', 'newproxy', 'module',
  // Extra Cover's own records (the match in progress, running features): features never touch them
  '__ecFeatures', '__ecFeatureRuntime'];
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

// Returns problems: [{ line, text }].
function lint(src) {
  const problems = [];
  if (typeof src !== 'string' || !src.length) return [{ line: 1, text: 'the source is empty' }];
  if (Buffer.byteLength(src, 'utf8') > SOURCE_MAX) problems.push({ line: 1, text: 'the source is over 1 MB' });
  if (/^﻿?#/.test(src)) problems.push({ line: 1, text: 'no "#" first line (Extra Cover refuses it)' });
  if (src.includes('\u001b')) problems.push({ line: 1, text: 'no byte 27 (ESC) in the source; write "\\27" in a string instead' });
  if (src.includes('\u0000')) problems.push({ line: 1, text: 'no NUL bytes in the source' });
  const code = codeOnly(src);
  const lines = code.split('\n');
  // A name used as a global: not a field (a.os, a:os), but `..os` (string
  // concatenation) is the global again.
  const re = new RegExp(`(^|[^.:\\w]|\\.\\.)(${BLOCKED.join('|')})\\b`, 'g');
  lines.forEach((l, n) => {
    for (const m of l.matchAll(re)) problems.push({ line: n + 1, text: `"${m[2]}" is not available to features (use ctx.log to log)` });
  });
  if (!/\breturn\b/.test(code)) problems.push({ line: lines.length, text: 'the feature must return its module table (return M)' });
  return problems;
}

module.exports = { lint, BLOCKED, codeOnly };
