'use strict';

const fs = require('fs');
const path = require('path');
const Game = require('../game.js');
const Trace = require('../trace.js');
const { say, die, flag, option } = require('../cli/io.js');
const { utf8, readJson } = require('../cli/files.js');

// traces/<name>.trace from the trace Extra Cover wrote while you played
// in developer mode; ec-feature test replays every trace in traces/.
function trace(...rest) {
  const from = option(rest, '--from');
  const nameOpt = option(rest, '--name');
  const old = flag(rest, '--old');
  if (rest.some((a) => a.startsWith('--')) || rest.length > 1) die('Usage: ec-feature trace [folder] [--name <name>] [--old] [--from <file>]');
  const dir = path.resolve(rest[0] || '.');
  if (!fs.existsSync(path.join(dir, 'feature.json'))) die(`${dir} has no feature.json: run this in your feature's folder.`);
  const f = readJson(dir, 'feature.json');
  if (f.error) die(f.error);
  const id = f.value.id;
  if (typeof id !== 'string' || !/^[a-z0-9][a-z0-9-]{1,39}$/.test(id)) die('feature.json has no valid id.');
  if (nameOpt !== null && !/^[A-Za-z0-9][A-Za-z0-9._-]{0,57}$/.test(nameOpt)) die('--name is letters, digits, . _ and - (up to 58), starting with a letter or digit.');
  // the trace as the game wrote it (this session's, or with --old the one before), or a copy you were sent
  const log = Game.logPath(id);
  const src = from ? path.resolve(from) : log ? `${log.replace(/\.log$/, '.trace')}${old ? '.old' : ''}` : null;
  if (!src) die('No TEMP folder: the game writes no trace here. Use --from <trace file>.');
  let text;
  try {
    const st = fs.statSync(src);
    if (!st.isFile() || st.size > Trace.MAX_FILE) die(`${src} is not a trace.`);
    text = utf8(fs.readFileSync(src), src);
  } catch (err) {
    if (err.code === 'ENOENT') die(`No trace at ${src}. Build with ec-feature dev, install it in Extra Cover with developer mode on, and play: the game writes the trace as the feature is called.`);
    throw err;
  }
  let t;
  try { t = Trace.parse(text); } catch (err) { die(`${src}: ${err.message}`); }
  if (t.id !== id) die(`${src} is a trace of ${t.id}, not of ${id}.`);
  if (t.records.length <= 1) die('The trace has no calls past setup: play until the feature is called, then run this again.');
  const tdir = path.join(dir, 'traces');
  try { const st = fs.lstatSync(tdir); if (st.isSymbolicLink() || !st.isDirectory()) die('traces must be a plain folder, not a link.'); }
  catch (err) { if (err.code === 'ENOENT') fs.mkdirSync(tdir); else throw err; }
  const stamp = new Date();
  const pad = (x) => String(x).padStart(2, '0');
  const name = `${nameOpt || `${stamp.getFullYear()}-${pad(stamp.getMonth() + 1)}-${pad(stamp.getDate())}-${pad(stamp.getHours())}${pad(stamp.getMinutes())}${pad(stamp.getSeconds())}`}.trace`;
  const out = path.join(tdir, name);
  if (fs.existsSync(out)) die(`traces/${name} is there already: give another --name.`);
  const tmp = path.join(tdir, `.ec-trace-${process.pid}.tmp`);
  try {
    fs.writeFileSync(tmp, `${[t.header, ...t.records, ...t.notes].join('\n')}\n`, { flag: 'wx' });
    fs.renameSync(tmp, out);
  } catch (err) {
    try { fs.unlinkSync(tmp); } catch { /* never written */ }
    die(`Could not write ${out}: ${err.message}`);
  }
  say(`Wrote traces/${name}: ${t.records.length} calls (${Trace.summary(t.calls) || 'setup only'}) to version ${t.version}.`);
  if (t.notes.length) say(`Extra Cover noted: ${t.notes.map((n) => n.slice(3)).join('; ')}.`);
  if (t.cut) say(`${t.cut} call(s) had values too big for the trace, cut short: a replay that differs there may come from that, not your code.`);
  say('ec-feature test replays it: each answer and error must be as it was in the game.');
  return { name, trace: t };
}

module.exports = trace;
