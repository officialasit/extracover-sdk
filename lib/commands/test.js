'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { runLua } = require('../lua.js');
const Fixture = require('../fixture.js');
const { SDK, say, die, flag, needsLua } = require('../cli/io.js');
const { LIMITS, readInside, utf8, readTraces, plainLua } = require('../cli/files.js');
const { TEST_TIMEOUT_MS, mockConfig } = require('../cli/mock.js');
const { GAME } = require('../parts/base.js');
const check = require('./check.js');

// a feature of heads alone, or of models on the pitch alone: none of its own code runs in the game
const noHooks = (r) => !(r.hooks || []).length && !(r.lines || []).length && !(r.alsoFiles || []).length;
const bare = (r) => (!noHooks(r) ? null : r.heads && r.file === GAME.heads ? 'heads' : r.models && r.file === GAME.grass ? 'models on the pitch' : null);

function test(...rest) {
  // --replay-only: no test files run; the traces and the lifecycle check run
  // the feature's own code only (the signing review runs it this way, never
  // a contributor's tests)
  const replayOnly = flag(rest, '--replay-only');
  if (rest.some((a) => a.startsWith('--')) || rest.length > 1) die('Usage: ec-feature test [folder] [--replay-only]');
  const dir = path.resolve(rest[0] || '.');
  const r = check(dir);
  if (r.uiOnly) { say('No Lua, so no tests to run: check has done everything.'); return r; }
  if (!r.lua) die(needsLua('run tests'));
  const testDir = path.join(dir, 'test');
  let names = [];
  try { if (fs.lstatSync(testDir).isDirectory()) names = fs.readdirSync(testDir).filter((f) => /^[A-Za-z0-9._-]+_test\.lua$/.test(f)).sort(); } catch { /* none */ }
  if (replayOnly) names = [];
  else if (!names.length && bare(r.recipe)) { say(`Only ${bare(r.recipe)} and no code, so no tests to run: check has done everything.`); return r; }
  else if (!names.length) die('No tests: add test/<something>_test.lua.');
  // Each test file: a plain file inside the folder, plain Lua text.
  let fixtures = false;
  if (!replayOnly) try {
    for (const n of names) plainLua(utf8(readInside(dir, `test/${n}`, LIMITS.test), `test/${n}`), `test/${n}`);
    const fx = readInside(dir, 'test/fixtures.lua', LIMITS.fixtures, { optional: true });
    // plain data only, as ec-feature fixture writes it: reading it runs nothing
    if (fx) { Fixture.checkFile(utf8(fx, 'test/fixtures.lua')); fixtures = true; }
  } catch (err) { die(`  - ${err.message}`); }
  // traces/*.trace (ec-feature trace): replayed after the tests, as plain data
  const traces = readTraces(dir, r.recipe.id);
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'ec-feature-'));
  try {
    // the lifecycle check runs every time: it runs the feature's own code only
    const cfg = mockConfig(r, work, { names: names.map((n) => path.join(testDir, n)), fixtures, traces, lifecycle: true });
    const run = runLua(r.lua, [path.join(SDK, 'mock', 'runner.lua'), cfg], { stdio: 'inherit', timeout: TEST_TIMEOUT_MS });
    if (run.error && run.error.code === 'ETIMEDOUT') die(`Tests stopped after ${TEST_TIMEOUT_MS / 1000} s: look for a loop that never ends.`);
    process.exitCode = run.status === 0 ? 0 : 1;
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
  return r;
}

module.exports = test;
