'use strict';

// What ec-feature dev and log do while the game runs: follow the feature's log,
// and send src/ to the game as it is saved.

const fs = require('fs');
const path = require('path');
const Game = require('../game.js');
const { say, sayColoured, die } = require('./io.js');
const { inspect } = require('./feature.js');

// Follow a feature's log until Ctrl+C, then say what was seen.
function liveLog(id, { lines = 20, grep = null, app = true } = {}) {
  const LogView = require('../logview.js');
  const file = Game.logPath(id);
  if (!file) die('No TEMP folder: the game writes no feature log.');
  const apps = app ? LogView.appLogs() : [];
  say(`Watching ${file}${apps.length ? ' and Extra Cover\'s log' : ''}${grep ? ` (lines with "${grep}")` : ''}. Ctrl+C to stop.`);
  if (!fs.existsSync(file)) say('(No log yet: it appears once the feature runs in a match.)');
  else { const Speed = require('../speed.js'), s = Speed.read(fs.readFileSync(file, 'utf8')); if (s) say(`Speed over ${s.minutes} min: ${Speed.say(s)}${s.slowest ? ` Slowest call ${s.slowest.ms} ms (${s.slowest.what}).` : ''}`); }
  const f = LogView.follow({ id, say: sayColoured, lines, grep, app, color: LogView.useColor() });
  process.once('SIGINT', () => { say(''); say(`Stopped: ${f.stop()}.`); process.exit(0); });
}

// Live reload: src/, bundled as the pack bundles it, written where Extra
// Cover's stub of an unsigned feature (developer mode) looks for a newer
// source: %APPDATA%\Extra Cover\feature-dev\<id>.lua. The game loads it within
// a second of the feature's next hook call and runs setup again. Only after
// the same checks as `check` (the stub runs it without Extra Cover's lint).
// Changes to feature.json or hooks.json need a build and Update in Extra Cover.
function devSourceFile(id) {
  if (!process.env.APPDATA) return null;
  return path.join(process.env.APPDATA, 'Extra Cover', 'feature-dev', `${id}.lua`);
}
function pushSource(dir, base) {
  let r;
  try { r = inspect(dir); } catch (err) { return { ok: false, why: err.message }; }
  if (r.problems.length) return { ok: false, why: `${r.problems.length} problem(s), not reloaded:\n${r.problems.map((p) => `  - ${p}`).join('\n')}` };
  if (r.uiOnly) return { ok: false, why: 'A feature made only of UI edits has no Lua to reload.' };
  if (base && r.recipe.id !== base.recipe.id) return { ok: false, why: `The id changed (${base.recipe.id} → ${r.recipe.id}): build and install it again.` };
  const file = devSourceFile(r.recipe.id);
  if (!file) return { ok: false, why: 'No APPDATA folder: live reload works on the Windows PC where the game runs.' };
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    try { if (fs.lstatSync(file).isSymbolicLink()) fs.unlinkSync(file); } catch { /* not there */ }
    fs.writeFileSync(tmp, r.source);
    fs.renameSync(tmp, file);
  } catch (err) {
    try { fs.unlinkSync(tmp); } catch { /* never written */ }
    return { ok: false, why: `Could not write ${file}: ${err.message}` };
  }
  const recipeChanged = base && JSON.stringify(base.recipe) !== JSON.stringify(r.recipe);
  return { ok: true, file, said: `Reloading: the game takes src/ at the feature's next call (developer mode, an unsigned build installed).${recipeChanged ? ' feature.json or hooks.json changed too: those need ec-feature dev again (Update in Extra Cover).' : ''}` };
}
function watchSource(dir, built) {
  if (!devSourceFile(built.recipe.id)) { say('Live reload: not on this computer (no APPDATA). Edits to src/ need ec-feature dev again.'); return; }
  say('Live reload: save a file in src/ and the game takes it at the feature\'s next call (--no-reload to switch off).');
  let timer = null;
  const run = () => {
    timer = null;
    const p = pushSource(dir, built);
    say(p.ok ? p.said : `Live reload: ${p.why}`);
  };
  try {
    const w = fs.watch(path.join(dir, 'src'), { persistent: true }, () => { if (timer) clearTimeout(timer); timer = setTimeout(run, 300); });
    // src/ removed or renamed while watched: say so and stop, never crash
    w.on('error', (err) => {
      if (timer) clearTimeout(timer);
      try { w.close(); } catch { /* closed */ }
      say(`Live reload: stopped watching src/ (${err.code || err.message}). Run ec-feature dev again.`);
    });
  } catch (err) { say(`Live reload: cannot watch src/ (${err.message}).`); }
}

module.exports = { liveLog, pushSource, watchSource };
