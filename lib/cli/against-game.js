'use strict';

// A feature against the player's own game files (game/, from ec-feature game
// pull): UI edits, hooks, line hooks, imports and tune values.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { findLua, runLua } = require('../lua.js');
const Ui = require('../ui.js');
const Stock = require('../stock.js');
const Game = require('../game.js');
const Lines = require('../lines.js');
const Screens = require('../screens.js');
const Parts = require('../parts/index.js');
const { SDK, InputError, say, die } = require('./io.js');
const { LIMITS, readInside, utf8, plainLua } = require('./files.js');

// UI edits against the game's own XAML, when EC_GAME_UI names a folder of it
// (noesis/workspace/ copied out of the game, e.g. by a HUD tool). Without it,
// the edits are checked for form only: Extra Cover checks them on install.
function checkUi(edits, dir, props = []) {
  for (const n of Ui.fontNotes(edits)) say(`Note: ${n}`);
  // EC_GAME_UI, else the game/xaml folder ec-feature game pull made
  const pulled = dir ? path.join(dir, 'game', 'xaml') : null;
  const root = process.env.EC_GAME_UI || (pulled && fs.existsSync(path.join(pulled, 'views')) ? pulled : null);
  if (!root) { say('Note: UI edits checked for form only. Run ec-feature game pull (or set EC_GAME_UI to a folder of the game\'s XAML) to check them against your game.'); return false; }
  const problems = [];
  for (const file of Ui.files(edits)) {
    let stock;
    try { stock = utf8(readInside(root, file, LIMITS.xaml), file); } catch (err) { problems.push(`${file}: ${err.message}`); continue; }
    try { Ui.wellFormed(Ui.apply(stock, edits, file)); } catch (err) { problems.push(err.message.startsWith(file) ? err.message : `${file} with your edits is not valid XAML: ${err.message}`); }
  }
  if (problems.length) { problems.forEach((p) => say(`  - ${p}`)); die(`${problems.length} UI problem(s) against ${root}.`); }
  say(`UI edits fit the game's XAML in ${root}.`);
  // bindings that name nothing on the screen's view model (needs game/lua too)
  const luaRoot = dir ? path.join(dir, 'game', 'lua') : null;
  if (luaRoot && fs.existsSync(luaRoot)) {
    try {
      const lua = Screens.scanLua(luaRoot);
      const ctxMap = Screens.contexts(lua, Screens.xamlIndex(root));
      for (const file of Ui.files(edits)) {
        const stock = utf8(readInside(root, file, LIMITS.xaml), file);
        for (const n of Screens.bindingNotes(lua, ctxMap, file, stock, Ui.apply(stock, edits, file), props)) say(`Note: ${n}`);
      }
    } catch (err) { if (!(err instanceof Screens.ScreensError)) throw err; }
  }
  return true;
}

const PLACEHOLDER = 'sim/hud/example_hud.lua';
// hooks.json against game/lua (ec-feature game pull), as Extra Cover checks it
// at install: anchors as often as stated, each target defined once.
function checkHooks(r) {
  const root = path.join(r.dir, 'game', 'lua');
  // the file init --hooks starts from is not in any game
  if ([r.recipe, ...(r.recipe.alsoFiles || [])].some((p) => p.file === PLACEHOLDER)) say(`Note: hooks.json still names ${PLACEHOLDER}, the placeholder from ec-feature init --hooks. It is not in the game, so Extra Cover cannot install this: put your own game file and functions there (ec-feature docs hooks).`);
  if (!fs.existsSync(root)) { say('Note: hooks not checked against your game. Run ec-feature game pull to check them.'); return false; }
  const parts = [r.recipe, ...(r.recipe.alsoFiles || [])];
  const problems = [];
  const checked = [];
  let lineNo = 1;
  const placedSay = [];
  for (const part of parts) {
    const firstLine = lineNo;
    lineNo += (part.lines || []).length;
    let text;
    try { text = utf8(readInside(root, part.file, 8 * 1024 * 1024), part.file); }
    catch { if (part.hooks.length || part.anchors.length || part.lines) problems.push(`${part.file} is not in game/lua: pull it (ec-feature game pull --only ${part.file}), or check the path`); continue; }
    problems.push(...Stock.checkPart(part, text));
    checked.push(part.file);
    if (part.lines) problems.push(...checkLines(r, part, text, firstLine, placedSay));
  }
  // imports: what the module itself does (its name was checked already)
  for (const m of r.recipe.imports || []) {
    let text;
    try { text = utf8(readInside(root, `${m.split('.').join('/')}.lua`, 8 * 1024 * 1024), m); }
    catch { say(`Note: import ${m} not checked: it is not in game/lua (ec-feature game pull).`); continue; }
    const bad = Parts.byId('imports').checkText(m, text);
    if (bad) problems.push(bad);
  }
  // tune: each value's path against the game's data file (tunecheck.lua runs
  // the file in a stand-in game, as the signing review does)
  const tuned = [];
  for (const x of r.recipe.tune || []) {
    let file;
    // game/ may come with a feature folder that is not yours: the file is run
    // (in a stand-in game) only as plain Lua text, never as bytecode, which
    // LuaJIT runs unchecked (tunecheck.lua refuses it too)
    try { file = path.join(root, ...x.file.split('/')); plainLua(utf8(readInside(root, x.file, 8 * 1024 * 1024), x.file), x.file); }
    catch (err) {
      problems.push(err instanceof InputError && /plain Lua text|UTF-8/.test(err.message) ? `game/lua/${err.message}: pull your game's files again (ec-feature game pull)`
        : `${x.file} is not in game/lua: pull it (ec-feature game pull --only ${x.file}), or check the path`);
      continue;
    }
    const lua = findLua({ untrusted: [r.dir] });
    if (!lua) { say(`Note: tune values in ${x.file} not checked (LuaJIT not found).`); continue; }
    const entries = Object.entries(x.values);
    const list = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ec-feature-tune-')), 'paths.txt');
    try {
      fs.writeFileSync(list, entries.map(([k, v]) => `${k}\t${typeof v}`).join('\n') + '\n');
      const res = runLua(lua, [path.join(SDK, 'lib', 'tunecheck.lua'), file, list]);
      if (res.status !== 0) { problems.push(`${x.file}: the tune check could not run it (${(res.stderr || '').trim().slice(0, 160)})`); continue; }
      const out = (res.stdout || '').split(/\r?\n/).filter(Boolean);
      entries.forEach(([k], i) => {
        const s = out[i] || 'missing';
        if (s === 'missing') problems.push(`${x.file}: tune ${k} is not in the game's file`);
        else if (s.startsWith('type ')) problems.push(`${x.file}: tune ${k} is a ${s.slice(5)} in the game's file`);
        else if (s === 'unknown') say(`Note: ${x.file}: ${k} comes from the game's own code; check it in game.`);
      });
      tuned.push(x.file);
    } finally { fs.rmSync(path.dirname(list), { recursive: true, force: true }); }
  }
  if (problems.length) { problems.forEach((p) => say(`  - ${p}`)); die(`${problems.length} hook problem(s) against your game's files.`); }
  if (checked.length) say(`Hooks fit your game's files (${checked.join(', ')}).`);
  placedSay.forEach((l) => say(`  ${l}`));
  if (tuned.length) say(`Tuned values are in your game's files (${tuned.join(', ')}).`);
  return true;
}

// Line hooks against the game's file, exactly as Extra Cover places them
// (lib/lines.js is Extra Cover's own file): each found once, its locals
// mapped, and the file with every snippet compiles and names no local that is
// not one where it sits. Problems as text; where each landed goes in `out`.
function checkLines(r, part, text, firstLine, out) {
  const problems = [];
  const entries = part.lines.map((l, i) => ({ key: `${r.recipe.id}#${firstLine + i}`, hook: l }));
  const placed = Lines.apply(text, entries);
  for (const p of placed.problems) problems.push(`${part.file}: ${p}`);
  for (const k of placed.dropped) out.push(`Note: line hook ${k.split('#')[1]} (optional) is not in your game's ${part.file}: Extra Cover will leave it out`);
  if (problems.length) return problems;
  for (const pl of placed.placed) {
    const n = Number(pl.key.split('#')[1]);
    const l = part.lines[n - firstLine];
    out.push(`line hook ${n} (${l.event}): ${l.side} line ${pl.line} of ${part.file}${l.target ? `, in ${l.target}` : ''}${l.locals.length ? `; ${l.locals.map((x, k) => (x === pl.names[k] ? x : `${x} is ${pl.names[k]} in your game`)).join(', ')}` : ''}`);
  }
  const lua = findLua({ untrusted: [r.dir] });
  if (!lua) { out.push(`Note: ${part.file} with your line hooks was not compiled (LuaJIT not found).`); return problems; }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ec-feature-lines-'));
  try {
    // compiled and listed, never run
    const listing = (name, t) => {
      const src = path.join(tmp, `${name}.lua`), lst = path.join(tmp, `${name}.txt`);
      fs.writeFileSync(src, t);
      const res = runLua(lua, ['-bl', src, lst]);
      // LuaJIT 2.1.0-beta3 exits 0 when -b fails (e.g. jit.bc missing), so
      // success is the listing on disk, not the exit code
      if (res.status === 0 && fs.existsSync(lst)) return { text: fs.readFileSync(lst, 'utf8') };
      return { error: ((res.stderr || '').trim().replace(/^.*?\.lua:/, 'line ') || 'no bytecode listing written').slice(0, 200) };
    };
    // compiled only, for a LuaJIT without its jit.* library (no -bl listing)
    const compiles = (name, t) => {
      const src = path.join(tmp, `${name}.lua`);
      fs.writeFileSync(src, t);
      const res = runLua(lua, ['-e', 'local f, e = loadfile(os.getenv("EC_FEATURE_SRC")) if not f then io.stderr:write(e) os.exit(1) end'], { env: { EC_FEATURE_SRC: src } });
      return res.status === 0 ? {} : { error: (res.stderr || '').trim().replace(/^.*?\.lua:/, 'line ').slice(0, 200) };
    };
    const stock = plainLua(text, `game/lua/${part.file}`);
    const a = listing('stock', stock);
    if (a.error && !compiles('stock-only', stock).error) {
      // the file compiles, but this LuaJIT cannot list bytecode: still prove
      // the line hooks compile, and say what was not checked
      out.push(`Note: this LuaJIT cannot list bytecode (${a.error}), so line hooks were compiled but their locals were not checked. Extra Cover checks them at install; a LuaJIT with its jit library checks them here.`);
      const c = compiles('lines-only', placed.text);
      if (c.error) problems.push(`${part.file} with your line hooks does not compile (${c.error}): a line hook is inside an expression that goes on to the next line, or after a return; hook another line`);
      return problems;
    }
    if (a.error) { out.push(`Note: ${part.file} could not be compiled here (${a.error}): line hooks not compiled.`); return problems; }
    const b = listing('lines', placed.text);
    if (b.error) problems.push(`${part.file} with your line hooks does not compile (${b.error}): a line hook is inside an expression that goes on to the next line, or after a return; hook another line`);
    else {
      const added = Lines.addedGlobals(a.text, b.text);
      if (added.length) problems.push(`${part.file}: a line hook names ${added.join(', ')}, which is not a local where the line hook sits`);
    }
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  return problems;
}

// game/ from an older game build: hooks and anchors may have moved.
function staleGame(dir) {
  const was = Game.pulledBuild(dir);
  if (!was) return;
  let now = null;
  try { const g = Game.findGame(); now = g ? Game.steamBuild(g) : null; } catch { /* no game here */ }
  if (now && now !== was) say(`Note: game/ is from game build ${was}; your game is build ${now}. Run ec-feature game pull again.`);
}

module.exports = { checkUi, checkHooks, staleGame };
