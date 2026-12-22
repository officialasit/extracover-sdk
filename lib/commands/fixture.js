'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { findLua, runLua } = require('../lua.js');
const Game = require('../game.js');
const Fixture = require('../fixture.js');
const { say, die, flag, option, positional } = require('../cli/io.js');
const { LIMITS, readInside, utf8, readJson } = require('../cli/files.js');

// test/fixtures.lua from the values ctx.debug.inspect wrote to the
// feature's log in the game (developer mode): tests read fixtures["label"].
function fixture(...rest) {
  const all = flag(rest, '--all');
  const from = option(rest, '--from');
  const onlyOpt = option(rest, '--only');
  const dir = path.resolve(positional(rest, 1, 'Usage: ec-feature fixture [folder] [--all] [--only <labels>] [--from <log file>]')[0] || '.');
  if (!fs.existsSync(path.join(dir, 'feature.json'))) die(`${dir} has no feature.json: run this in your feature's folder.`);
  const f = readJson(dir, 'feature.json');
  if (f.error) die(f.error);
  const id = f.value.id;
  if (typeof id !== 'string' || !/^[a-z0-9][a-z0-9-]{1,39}$/.test(id)) die('feature.json has no valid id.');
  const only = onlyOpt ? onlyOpt.split(',').map((x) => x.trim()).filter(Boolean) : null;
  if (only && only.some((l) => !Fixture.LABEL.test(l))) die('--only takes labels (1-40 of letters, digits, _ . and -), separated by commas.');
  // the log as the game wrote it (the older .old first), or a copy you were sent
  const files = from ? [path.resolve(from)] : (() => { const l = Game.logPath(id); return l ? [`${l}.old`, l] : []; })();
  if (!files.length) die('No TEMP folder: the game writes no feature log here. Use --from <log file>.');
  // each file on its own: a value cut off at the end of .old never joins
  // parts in the current log
  const values = [];
  let broken = 0, found = 0;
  for (const file of files) {
    try {
      const st = fs.statSync(file);
      if (!st.isFile() || st.size > 8 * 1024 * 1024) die(`${file} is not a feature log.`);
      const p = Fixture.parseLog(fs.readFileSync(file, 'utf8'));
      values.push(...p.values);
      broken += p.broken;
      found += 1;
    } catch (err) { if (err.code !== 'ENOENT') throw err; }
  }
  if (!found) die(`No log at ${files[files.length - 1]}: play with the feature installed in developer mode first (ctx.debug.inspect writes only then).`);
  const good = values.filter((v) => Fixture.dataOnly(v.text));
  if (good.length < values.length) say(`Left out ${values.length - good.length} value(s) that are not plain data.`);
  if (broken) say(`Left out ${broken} value(s) whose parts are not all in the log (it stops at 2000 lines a session).`);
  if (!good.length) die('The log has no ctx.debug.inspect values. In the feature: ctx.debug.inspect(value, "label") (needs "debug": true in feature.json), then play in developer mode.');
  const testDir = path.join(dir, 'test');
  try { const st = fs.lstatSync(testDir); if (st.isSymbolicLink() || !st.isDirectory()) die('test must be a plain folder, not a link.'); }
  catch (err) { if (err.code === 'ENOENT') fs.mkdirSync(testDir); else throw err; }
  let existing;
  try {
    const old = readInside(dir, 'test/fixtures.lua', LIMITS.fixtures, { optional: true });
    existing = Fixture.readExisting(old ? utf8(old, 'test/fixtures.lua') : null);
  } catch (err) { die(err.message); }
  const r = Fixture.render(existing, good, { all, only });
  if (!r.updated.length) die(`None of ${only.join(', ')} is in the log.`);
  const lua = findLua({ untrusted: [dir] });
  if (lua) {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ec-fixture-'));
    try {
      const tmp = path.join(tmpDir, 'fixtures.lua');
      fs.writeFileSync(tmp, r.text);
      const res = runLua(lua, ['-e', 'local f, e = loadfile(os.getenv("EC_FIXTURES")) if not f then io.stderr:write(e) os.exit(1) end setfenv(f, {}) local ok, t = pcall(f) if not ok or type(t) ~= "table" then io.stderr:write(tostring(t)) os.exit(1) end'], { env: { EC_FIXTURES: tmp } });
      if (res.status !== 0) die(`The values do not read back as Lua: ${(res.stderr || '').trim()}`);
    } finally { fs.rmSync(tmpDir, { recursive: true, force: true }); }
  }
  const out = path.join(testDir, 'fixtures.lua');
  const tmp = path.join(testDir, `.ec-fixture-${process.pid}.tmp`);
  try {
    fs.writeFileSync(tmp, r.text, { flag: 'wx' });
    try { if (fs.lstatSync(out).isSymbolicLink()) fs.unlinkSync(out); } catch { /* not there */ }
    fs.renameSync(tmp, out);
  } catch (err) {
    try { fs.unlinkSync(tmp); } catch { /* never written */ }
    die(`Could not write ${out}: ${err.message}`);
  }
  say(`Wrote test/fixtures.lua: ${r.updated.join(', ')}${r.kept.length ? ` (kept ${r.kept.join(', ')})` : ''}.`);
  say('In a test: local batter = fixtures["batter"]');
}

module.exports = fixture;
