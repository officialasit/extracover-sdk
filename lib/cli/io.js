'use strict';

// What every command shares: where the SDK is, printing, stopping, and reading
// options from the command line.

const path = require('path');

const SDK = path.resolve(__dirname, '..', '..');
const VERSION = require('../../package.json').version;

// check --json collects what would be printed (out.lines) and turns a stop
// into a JsonStop, so one JSON object is all that is printed
const out = { lines: null };
class JsonStop extends Error {}
// A feature folder may be someone else's: a field name or a test's output could
// hold terminal escapes (they move the cursor, recolour or retitle the window),
// so control characters are shown as symbols and never sent.
const CONTROL = /[\u0000-\u0008\u000b-\u000c\u000e-\u001f\u007f-\u009f]/g;
const plain = (m) => String(m).replace(CONTROL, (c) => (c.charCodeAt(0) < 0x20 ? String.fromCharCode(0x2400 + c.charCodeAt(0)) : '\ufffd'));
const say = (m = '') => { if (out.lines) out.lines.push(String(m)); else process.stdout.write(`${plain(m)}\n`); };
// a line that brings colours of ours (the live log, which cleans what it shows itself)
const sayColoured = (m) => { process.stdout.write(`${m}\n`); };
const die = (m) => { if (out.lines) { out.lines.push(String(m)); throw new JsonStop(String(m)); } process.stderr.write(`${plain(m)}\n`); process.exit(1); };

// Something wrong with what the person gave us, said as it is.
class InputError extends Error {}

// Options are taken out of `rest`, so what is left is the command's own.
const flag = (rest, name) => { const i = rest.indexOf(name); if (i < 0) return false; rest.splice(i, 1); return true; };
const option = (rest, name) => {
  const i = rest.indexOf(name);
  if (i < 0) return null;
  const v = rest[i + 1];
  if (!v || v.startsWith('--')) die(`${name} needs a value after it.`);
  rest.splice(i, 2);
  return v;
};
// What is left once a command took its own options: names and folders, at most
// `max`. An option it does not know is a mistake to say, never to skip.
const positional = (rest, max, usage) => {
  const odd = rest.find((a) => a.startsWith('-') && a !== '-');
  if (odd !== undefined) die(`No option ${odd} here.\n${usage}`);
  if (rest.length > max) die(usage);
  return rest;
};

// Said wherever Lua is needed and there is none: where to get it, easiest first.
const DOWNLOAD = 'https://github.com/officialasit/extracover-sdk/releases';
const needsLua = (what) => `LuaJIT is needed to ${what}. The SDK's Windows download has it inside: ${DOWNLOAD}. Or put LuaJIT on PATH, or set EC_LUAJIT to its full path.`;

module.exports = { SDK, VERSION, out, JsonStop, InputError, say, sayColoured, die, flag, option, positional, DOWNLOAD, needsLua };
