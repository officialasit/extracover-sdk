'use strict';

const path = require('path');
const { neverCalled } = require('../lint.js');
const { luaVersion, GAME_LUAJIT } = require('../lua.js');
const Ui = require('../ui.js');
const { tiers } = require('../tiers.js');
const { VERSION, out, JsonStop, InputError, say, die, flag, positional } = require('../cli/io.js');
const { inspect } = require('../cli/feature.js');
const { checkUi, checkHooks, staleGame } = require('../cli/against-game.js');
const { libChanged } = require('../cli/library.js');

// Old names a feature uses (docs/COMPATIBILITY.md, "Names"): nothing to fix, the new ones read better.
function sayOlder(r) { if (r.older.length) { say('Older names, which still work:'); r.older.forEach((n) => say(`  - ${n}`)); } }

// How proven the capabilities a feature uses are (docs/COMPATIBILITY.md):
// experimental ones are named, so they get tried in the game before publishing.
function sayTiers(r) {
  const t = tiers(r.recipe, r.source);
  if (t.experimental.length) say(`Experimental, not yet seen in a real match: ${t.experimental.join(', ')}. Try that part in your own game in developer mode before you publish, and say so in your submission (docs/COMPATIBILITY.md).`);
}

function check(...args) {
  const json = flag(args, '--json');
  const [folder = '.'] = positional(args, 1, 'Usage: ec-feature check [folder] [--json]');
  if (json) return checkJson(folder);
  const r = inspect(path.resolve(folder));
  if (r.problems.length) { r.problems.forEach((p) => say(`  - ${p}`)); die(`${r.problems.length} problem(s).`); }
  // against the game's files first: "OK" only once nothing is left to report
  if (r.uiOnly) {
    r.gameChecked = checkUi(r.recipe.ui, r.dir, r.recipe.props);
    sayOlder(r);
    if (r.notes.length) { say('For the signing review (allowed, but read closely):'); r.notes.forEach((n) => say(`  - ${n}`)); }
    sayTiers(r);
    say(`OK: ${r.recipe.id} ${r.recipe.version}, made only of UI edits: ${r.recipe.ui.length} in ${Ui.files(r.recipe.ui).join(', ')} (no Lua)`);
    return r;
  }
  const parts = [r.recipe, ...(r.recipe.alsoFiles || [])];
  const uiChecked = r.recipe.ui ? checkUi(r.recipe.ui, r.dir, r.recipe.props) : true;
  r.gameChecked = checkHooks(r) && uiChecked;
  staleGame(r.dir);
  say(`OK: ${r.recipe.id} ${r.recipe.version}, ${parts.map((p) => `${p.hooks.length} hook(s)${p.lines ? ` and ${p.lines.length} line hook(s)` : ''} in ${p.file}`).join(', ')}${r.recipe.events ? `, ${r.recipe.events.length} game event(s)` : ''}${r.recipe.ui ? `, ${r.recipe.ui.length} UI edit(s)` : ''}${r.lua ? '' : ' (LuaJIT not found: compile not checked)'}`);
  // ctx.debug.inspect is newer than ctx.debug: on an older Extra Cover it is nil
  if (r.recipe.debug && /\.inspect\s*\(/.test(r.source) && !/\bif\b[^\n]*\.inspect\s+then\b/.test(r.source)) say('Note: ctx.debug.inspect is nil on an Extra Cover older than inspect, and calling nil is an error there. Call it as: if ctx.debug.inspect then ctx.debug.inspect(value, "label") end');
  if (r.manifest.author === 'Your name') say('Note: feature.json still has "Your name" as the author: players see it. Put your name there before you share it.');
  const main = r.map.find((m) => m.file === 'src/feature.lua');
  for (const n of neverCalled(r.source.split('\n').slice(main.from - 1, main.to).join('\n'), r.recipe)) say(`Note: src/feature.lua: ${n.name} never runs in the game: nothing asks for it. It needs ${n.by}. (Tests call it anyway.)`);
  for (const n of libChanged(r.dir)) say(`Note: src/${n}.lua is not the SDK's library ${n} (you changed it, or the SDK has a newer one). ec-feature add ${n} replaces it with the library's.`);
  sayOlder(r);
  if (r.notes.length) { say('For the signing review (allowed, but read closely):'); r.notes.forEach((n) => say(`  - ${n}`)); }
  sayTiers(r);
  if (r.lua) {
    const v = luaVersion(r.lua);
    if (!v.game) say(`Note: checked with ${v.line}. Extra Cover compiles with ${GAME_LUAJIT}, which refuses newer syntax (bit operators like & and |, continue, !=). Avoid it, or check with ${GAME_LUAJIT}.`);
  }
  return r;
}

// check --json: one object on stdout, for editors and scripts. problems and
// notes carry file and line when the message names them.
function checkJson(folder) {
  out.lines = [];
  let r = null, stopped = null;
  // whatever stops the check, one JSON object is still printed
  let unexpected = null, lines;
  try { r = check(folder); } catch (err) {
    stopped = err.message;
    if (!(err instanceof JsonStop) && !(err instanceof InputError)) unexpected = err;
  } finally {
    lines = out.lines;
    out.lines = null;
  }
  const where = (text) => {
    const m = /^((?:src|data|test)\/[^:\s]+|[\w./-]+\.(?:json|lua|xaml)):(\d+):\s*([\s\S]*)$/.exec(text);
    return m ? { file: m[1], line: Number(m[2]), message: m[3] } : { message: text };
  };
  const problems = lines.filter((l) => /^\s+- /.test(l) && stopped).map((l) => where(l.replace(/^\s+- /, '')));
  // nothing listed (an unreadable file, an unexpected error): the reason is the problem
  if (stopped && !problems.length) problems.push(where(unexpected ? `ec-feature stopped: ${stopped}` : stopped));
  const notes = lines.filter((l) => /^\s*Note: /.test(l)).map((l) => where(l.replace(/^\s*Note: /, '')));
  const review = r && r.notes ? r.notes.map(where) : [];
  process.stdout.write(`${JSON.stringify({
    ok: !stopped, tool: 'ec-feature', version: VERSION,
    feature: r ? { id: r.recipe.id, version: r.recipe.version } : null,
    checkedAgainstGame: Boolean(r && r.gameChecked),
    problems, notes, review, tiers: r && r.recipe ? tiers(r.recipe, r.source) : null, summary: stopped || lines.filter((l) => /^OK: /.test(l)).pop() || '', lines,
  }, null, 2)}\n`);
  process.exitCode = stopped ? 1 : 0;
  return r;
}

module.exports = check;
