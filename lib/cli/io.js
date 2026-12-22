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
const say = (m = '') => { if (out.lines) out.lines.push(String(m)); else process.stdout.write(`${m}\n`); };
const die = (m) => { if (out.lines) { out.lines.push(String(m)); throw new JsonStop(String(m)); } process.stderr.write(`${m}\n`); process.exit(1); };

// Something wrong with what the person gave us, said as it is.
class InputError extends Error {}

// Options are taken out of `rest`, so what is left is the command's own.
const flag = (rest, name) => { const i = rest.indexOf(name); if (i < 0) return false; rest.splice(i, 1); return true; };
const option = (rest, name) => { const i = rest.indexOf(name); if (i < 0) return null; const v = rest[i + 1]; rest.splice(i, 2); return v || null; };

module.exports = { SDK, VERSION, out, JsonStop, InputError, say, die, flag, option };
