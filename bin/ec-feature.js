#!/usr/bin/env node
'use strict';

// ec-feature: build an Extra Cover feature on your own machine.
//   ec-feature init <id> [folder] [--from <example>]  start a feature from the template (it works as it is), or from an example
//   ec-feature add <module> [folder] copy a module of the SDK's library into src/ (--list)
//   ec-feature check [folder]       check feature.json, hooks.json, src/ and data/
//   ec-feature test  [folder] [--replay-only]  run test/*_test.lua against the mocks and replay traces/ (needs LuaJIT)
//   ec-feature build [folder]       make dist/<id>-<version>.c26pack (unsigned, developer mode)
//   ec-feature submit [folder]      test, then open a signing request (GitHub issue)
//   ec-feature listing [folder]     the text for the feature's GameBanana page
//   ec-feature game pull [folder] [--only <path,...>] [--lua-only|--xaml-only]
//                                   your game's Lua (decompiled) and XAML into game/, through Extra Cover
//   ec-feature dev [folder] [--no-open] [--no-watch] [--no-reload] [--push]
//                                   build, hand the pack to Extra Cover, show the feature's log
//   ec-feature log [folder | --id <id>] [--lines N] [--grep text] [--no-app]
//                                   follow the feature's log live, with Extra Cover's lines about it
//   ec-feature ui-diff <file> <stock.xaml> <edited.xaml> [folder]
//                                   write ui.json edits from your edited copy of a game XAML file
//   ec-feature screens [name] [folder] the game's screens, their view models and what they bind
//   ec-feature preview [folder]     what the feature draws, as a page and a PNG, without the game
//   ec-feature trace [folder] [--name <name>] [--old] [--from <file>]
//                                   save what reached the feature in the game; test replays it
//   ec-feature docs [page] [--path]  the SDK's docs: each page and where it is, or one page
//   ec-feature agents [folder]      add or refresh AGENTS.md and CLAUDE.md for coding agents
// No dependencies beyond Node 18+; `test` needs LuaJIT on PATH or in EC_LUAJIT.
//
// A feature folder may come from someone else, so everything read from it is
// treated as a stranger's: plain files only (no links or junctions leading
// out of the folder), sizes checked before reading, Lua as text only (never
// bytecode), and tests run in the same restricted environment as the feature.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { compose } = require('../lib/format.js');
const { lint, notes: lintNotes, codeOnly, neverCalled, BLOCKED } = require('../lib/lint.js');
const { zip } = require('../lib/zip.js');
const { findLua, findProgram, runLua, luaVersion, GAME_LUAJIT } = require('../lib/lua.js');
const Submit = require('../lib/submit.js');
const Ui = require('../lib/ui.js');
const Bundle = require('../lib/bundle.js');
const Game = require('../lib/game.js');
const Stock = require('../lib/stock.js');
const Lines = require('../lib/lines.js');
const Find = require('../lib/find.js');
const Screens = require('../lib/screens.js');
const Inspect = require('../lib/inspect.js');
const Fixture = require('../lib/fixture.js');
const Preview = require('../lib/preview.js');
const ScreenPreview = require('../lib/screen-preview.js');
const Trace = require('../lib/trace.js');
const Agents = require('../lib/agents.js');
const Listing = require('../lib/listing.js');
const Png = require('../lib/png.js');
const Wav = require('../lib/wav.js');
const { spawnSync } = require('child_process');

const SDK = path.resolve(__dirname, '..');
const VERSION = require('../package.json').version;
const Caps = require('../lib/capabilities.js');
const Parts = require('../lib/parts/index.js');
const { INFO: MOMENT_INFO } = require('../lib/moments.js');
// a type from the parts ("number", or the values it can be) for the mock runner
const momentType = (t) => (/^(?:string|number|boolean)$/.test(t) ? `{ type = "${t}" }` : `{ type = "${t[0] === '"' ? 'string' : 'number'}", values = { ${t.split('|').join(', ')} } }`);
const LIMITS = { json: 64 * 1024, ui: 1024 * 1024, source: 1024 * 1024, test: 1024 * 1024, cover: 768 * 1024, xaml: 4 * 1024 * 1024, data: 1024 * 1024, fixtures: 4 * 1024 * 1024 };
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const TEST_TIMEOUT_MS = 60 * 1000;

// check --json collects what would be printed (out.lines) and turns a stop
// into a JsonStop, so one JSON object is all that is printed
const out = { lines: null };
class JsonStop extends Error {}
// output piped into a program that stops reading (| head) ends quietly
process.stdout.on('error', (err) => { if (err.code === 'EPIPE') process.exit(0); throw err; });
const say = (m = '') => { if (out.lines) out.lines.push(String(m)); else process.stdout.write(`${m}\n`); };
const die = (m) => { if (out.lines) { out.lines.push(String(m)); throw new JsonStop(String(m)); } process.stderr.write(`${m}\n`); process.exit(1); };

class InputError extends Error {}

// A file inside `dir`, read safely: it must be a plain file whose real
// location is inside the folder, no larger than `max`. Returns a Buffer, or
// null when it does not exist (and `optional`).
function readInside(dir, rel, max, { optional = false } = {}) {
  const file = path.join(dir, ...rel.split('/'));
  let st;
  try { st = fs.lstatSync(file); } catch { if (optional) return null; throw new InputError(`${rel} is missing`); }
  if (st.isSymbolicLink() || !st.isFile()) throw new InputError(`${rel} must be a plain file, not a link or folder`);
  const real = fs.realpathSync(file), root = fs.realpathSync(dir);
  if (!real.toLowerCase().startsWith(root.toLowerCase() + path.sep)) throw new InputError(`${rel} leads outside the feature folder`);
  if (st.size > max) throw new InputError(`${rel} is larger than ${Math.round(max / 1024)} KB`);
  return fs.readFileSync(file);
}

// UTF-8 text, refusing invalid bytes (so what is checked is what is packed).
function utf8(buf, rel) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); }
  catch { throw new InputError(`${rel} is not valid UTF-8 text`); }
}

// The feature's traces/*.trace, checked: [{ name, trace }]. Dies on one that
// is not a trace of this feature as Extra Cover writes them.
function readTraces(dir, id) {
  const tdir = path.join(dir, 'traces');
  let names = [];
  try {
    const st = fs.lstatSync(tdir);
    if (st.isSymbolicLink() || !st.isDirectory()) die('traces must be a plain folder, not a link.');
    names = fs.readdirSync(tdir).filter((n) => n.toLowerCase().endsWith('.trace')).sort();
  } catch (err) { if (err.code !== 'ENOENT') throw err; }
  const bad = names.find((n) => !Trace.NAME.test(n));
  if (bad) die(`traces/${bad}: a trace's name is letters, digits, . _ and - (up to 64), ending .trace.`);
  if (names.length > Trace.MAX_TRACES) die(`traces/ has ${names.length} traces: keep at most ${Trace.MAX_TRACES}.`);
  return names.map((name) => {
    let trace;
    try { trace = Trace.parse(utf8(readInside(dir, `traces/${name}`, Trace.MAX_FILE), `traces/${name}`)); }
    catch (err) { die(`traces/${name}: ${err.message}`); }
    if (trace.id !== id) die(`traces/${name} is a trace of ${trace.id}, not of ${id}.`);
    return { name, trace };
  });
}

function readJson(dir, rel, { max = LIMITS.json, optional = false } = {}) {
  try {
    const buf = readInside(dir, rel, max, { optional });
    if (!buf) return {};
    const value = JSON.parse(utf8(buf, rel).replace(/^﻿/, ''));
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return { error: `${rel} must be a JSON object` };
    return { value };
  } catch (err) {
    return { error: err instanceof InputError ? err.message : `${rel} is not valid JSON: ${err.message}` };
  }
}

// Lua as text only: Lua reads a chunk starting with byte 27 (even after a
// "#" first line) as compiled bytecode, which it runs unchecked.
function plainLua(text, rel) {
  if (text.includes('\u001b') || text.includes('\u0000') || /^﻿?#/.test(text)) {
    throw new InputError(`${rel} must be plain Lua text (no byte 27, no NUL, no "#" first line)`);
  }
  return text;
}

// A folder's plain files (never a link or a subfolder: those are problems).
function folderFiles(dir, sub) {
  const at = path.join(dir, sub);
  let st;
  try { st = fs.lstatSync(at); } catch { return []; }
  if (st.isSymbolicLink() || !st.isDirectory()) throw new InputError(`${sub} must be a plain folder, not a link`);
  const out = [];
  for (const e of fs.readdirSync(at, { withFileTypes: true })) {
    if (!e.isFile()) throw new InputError(`${sub}/${e.name}: ${sub}/ holds plain files only (no folders or links)`);
    out.push(e.name);
  }
  return out.sort();
}

// src/feature.lua and its modules (src/<name>.lua, loaded with use("name")),
// joined as Extra Cover's signing service joins them (lib/bundle.js).
function readSource(dir) {
  const files = {};
  for (const name of folderFiles(dir, 'src')) {
    const rel = `src/${name}`;
    files[rel] = plainLua(utf8(readInside(dir, rel, LIMITS.source), rel), rel);
  }
  if (!files['src/feature.lua']) throw new InputError('src/feature.lua is missing');
  const b = Bundle.bundle(files);
  return { ...b, chunks: Bundle.chunks(files), modules: Object.keys(files).filter((k) => k !== 'src/feature.lua').sort() };
}

// data/: files the pack brings (ctx.data), as bytes.
function readData(dir) {
  const out = {};
  for (const name of folderFiles(dir, 'data')) out[name] = readInside(dir, `data/${name}`, /\.wav$/i.test(name) ? Wav.SOUND.inBytes : LIMITS.data);
  return out;
}

// Everything `check` looks at; problems as text.
function inspect(dir) {
  const problems = [];
  const feature = readJson(dir, 'feature.json');
  const ui = readJson(dir, 'ui.json', { max: LIMITS.ui, optional: true });
  // ui.json and no hooks.json: a feature made only of UI edits, with no Lua.
  const uiOnly = ui.value !== undefined && readInside(dir, 'hooks.json', LIMITS.json, { optional: true }) === null;
  const hooks = uiOnly ? { value: null } : readJson(dir, 'hooks.json');
  for (const j of [feature, hooks, ui]) if (j.error) problems.push(j.error);
  let data = {};
  try { data = readData(dir); } catch (err) { problems.push(err.message); }
  // PNGs in data/ are pictures (ctx.data.image): decoded as Extra Cover decodes them at install
  let images = {};
  try { images = Png.decodeAll(data); } catch (err) { problems.push(err.message); }
  const sizes = Object.fromEntries(Object.entries(data).map(([n, b]) => [n, b.length]));
  const { recipe, manifest, problems: formatProblems, renamed = [] } = compose(feature.value || {}, uiOnly ? null : hooks.value || {}, ui.value, sizes);
  if (feature.value && (uiOnly || hooks.value)) problems.push(...formatProblems);
  let source = null, map = null, modules = [], chunks = [];
  if (uiOnly) {
    if (readInside(dir, 'src/feature.lua', LIMITS.source, { optional: true }) !== null) problems.push('src/feature.lua is there but hooks.json is not: add hooks.json, or delete src/ for a feature made only of UI edits');
  } else {
    try { ({ source, map, modules, chunks } = readSource(dir)); }
    catch (err) { problems.push(err.message); }
  }
  // messages name the file and line the code came from, even with modules
  const at = (line) => (map ? Bundle.where(map, line) : `line ${line}`);
  if (source !== null) for (const p of lint(source)) problems.push(`${at(p.line)}: ${p.text}`);
  const reviewNotes = source !== null ? lintNotes(source).map((p) => `${at(p.line)}: ${p.text}`) : [];
  if (modules.length) reviewNotes.unshift(`source in ${modules.length + 1} files (src/feature.lua, ${modules.join(', ')}): every one is read in the review`);
  // old names: they work for good, and the new ones read better
  const code = source === null ? '' : codeOnly(source);
  const older = [...renamed, ...Object.entries(Parts.WERE.callbacks).filter(([, old]) => new RegExp(`[.:]${old}\\s*(=[^=]|\\()`).test(code)).map(([now, old]) => `${old} is now ${now}`), ...(/\bctx\s*\.\s*colour\b/.test(code) ? ['ctx.colour is now ctx.util.colour'] : [])];
  // what each part it uses asks of the review (parts/)
  reviewNotes.unshift(...Caps.notes(recipe));
  // own sounds: each WAV turned into the game's format as Extra Cover will at install
  let playing = 0;
  for (const [name, file] of Object.entries(recipe.sounds || {})) {
    try { const w = Wav.toWwisePcm(data[file], { rate: 44100, channels: 2 }); playing += w.seconds; if (w.peak > 0.99) reviewNotes.push(`sounds: ${name} touches full scale: it may be loud beside the game's own sounds`); }
    catch (err) { problems.push(`data/${file}: cannot be used as a sound: ${err.message}`); }
  }
  if (playing > Wav.SOUND.together) problems.push(`sounds: ${Math.round(playing)} s together: at most ${Wav.SOUND.together} s for one feature`);
  let cover = null;
  try {
    cover = readInside(dir, 'cover.png', LIMITS.cover, { optional: true });
    if (cover && !cover.subarray(0, 8).equals(PNG)) throw new InputError('cover.png is not a PNG picture');
  } catch (err) { problems.push(err.message); cover = null; }
  const lua = uiOnly ? null : findLua({ untrusted: [dir] });
  // Compiled only when everything else is clean: a file with byte 27 never
  // reaches LuaJIT's loader.
  if (source !== null && lua && !problems.length) {
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'ec-check-'));
    try {
      const compiles = (file) => runLua(lua, ['-e', 'local f, e = loadfile(os.getenv("EC_FEATURE_SRC")) if not f then io.stderr:write(e) os.exit(1) end'],
        { env: { EC_FEATURE_SRC: file } });
      // with modules, every file compiles on its own first (as signing checks):
      // a file that is not a complete chunk could reach outside its wrapper
      if (modules.length) {
        for (const [i, c] of chunks.entries()) {
          const one = path.join(work, `chunk-${i}.lua`);
          fs.writeFileSync(one, c.text);
          const r1 = compiles(one);
          if (r1.status !== 0) problems.push(`${c.file} does not compile on its own: ${(r1.stderr || 'timed out').trim().replace(/^.*chunk-\d+\.lua:/, 'line ')}`);
        }
      }
      const file = path.join(work, 'feature.lua');
      fs.writeFileSync(file, source);
      const r = problems.length ? { status: 0 } : compiles(file);
      if (r.status !== 0) {
        const msg = (r.stderr || 'timed out').trim();
        const m = /feature\.lua:(\d+):\s*(.*)$/s.exec(msg);
        const loc = m ? at(Number(m[1])) : '';
        const lm = /^(.*):(\d+)$/.exec(loc);
        problems.push(lm ? `${lm[1]} does not compile: line ${lm[2]}: ${m[2]}` : `src/feature.lua does not compile: ${msg}`);
      }
    } finally { fs.rmSync(work, { recursive: true, force: true }); }
  }
  return { dir, problems, older, notes: reviewNotes, recipe, manifest, source, map, modules, data, images, cover, lua, uiOnly };
}

function luaValue(v) {
  if (typeof v === 'string') return luaString(v);
  if (typeof v === 'number') return String(v);
  return v ? 'true' : 'false';
}
// A Lua string literal for any text: quotes, backslashes and control characters escaped.
const luaString = (s) => `"${String(s).replace(/[\\"\u0000-\u001f\u007f]/g, (c) => `\\${String(c.charCodeAt(0)).padStart(3, '0')}`)}"`;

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
      const res = runLua(lua, [path.join(__dirname, '..', 'lib', 'tunecheck.lua'), file, list]);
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

// The SDK's library (library/*.lua): reviewed modules a feature copies into
// its own src/ with `add`. A copy starts with LIB_HEAD, which is how `add`
// knows it may update it and `check` knows to compare it with the library.
const LIB = path.join(SDK, 'library');
const LIB_HEAD = '-- ec-feature library: ';
const libNames = () => fs.readdirSync(LIB).filter((f) => /^[a-z][a-z0-9_]{0,31}\.lua$/.test(f)).map((f) => f.slice(0, -4)).sort();
const libText = (name) => fs.readFileSync(path.join(LIB, `${name}.lua`), 'utf8').replace(/\r\n/g, '\n');
const libHeader = (name) => `${LIB_HEAD}${name} (SDK ${VERSION}). Update it with: ec-feature add ${name}\n`;
// What a library module says it is: the first sentence of its opening
// comment, after "name: ".
const libAbout = (name) => {
  const lead = [];
  for (const l of libText(name).split('\n')) { const m = /^--\s?(.*)$/.exec(l); if (!m || !m[1].trim()) break; lead.push(m[1].trim()); }
  const text = lead.join(' ').replace(/^[a-z0-9_]+:\s*/, '');
  const end = text.search(/[.:](\s|$)/);
  return end < 0 ? text : text.slice(0, end);
};
// src/ copies of library modules that differ from the SDK's: [name].
function libChanged(dir) {
  const out = [];
  for (const name of libNames()) {
    let text;
    try { text = utf8(readInside(dir, `src/${name}.lua`, 1024 * 1024, { optional: true }) || Buffer.alloc(0), `src/${name}.lua`).replace(/\r\n/g, '\n'); } catch { continue; }
    if (!text.startsWith(LIB_HEAD)) continue;
    if (text.slice(text.indexOf('\n') + 1) !== libText(name)) out.push(name);
  }
  return out;
}

const flag = (rest, name) => { const i = rest.indexOf(name); if (i < 0) return false; rest.splice(i, 1); return true; };

// Follow a feature's log until Ctrl+C, then say what was seen.
function liveLog(id, { lines = 20, grep = null, app = true } = {}) {
  const LogView = require('../lib/logview.js');
  const file = Game.logPath(id);
  if (!file) die('No TEMP folder: the game writes no feature log.');
  const apps = app ? LogView.appLogs() : [];
  say(`Watching ${file}${apps.length ? ' and Extra Cover\'s log' : ''}${grep ? ` (lines with "${grep}")` : ''}. Ctrl+C to stop.`);
  if (!fs.existsSync(file)) say('(No log yet: it appears once the feature runs in a match.)');
  else { const Speed = require('../lib/speed.js'), s = Speed.read(fs.readFileSync(file, 'utf8')); if (s) say(`Speed over ${s.minutes} min: ${Speed.say(s)}${s.slowest ? ` Slowest call ${s.slowest.ms} ms (${s.slowest.what}).` : ''}`); }
  const f = LogView.follow({ id, say, lines, grep, app, color: LogView.useColor() });
  process.once('SIGINT', () => { say(''); say(`Stopped: ${f.stop()}.`); process.exit(0); });
}
const option = (rest, name) => { const i = rest.indexOf(name); if (i < 0) return null; const v = rest[i + 1]; rest.splice(i, 2); return v || null; };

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

// The mock runner's config for a feature (test and preview): the source as
// Extra Cover compiles it, its recipe, and the test or scene files to run
// (absolute paths). Written into `work`; returns the config file.
function mockConfig(r, work, { names = [], fixtures = false, traces = [], preview = null, lifecycle = false } = {}) {
  const cfg = path.join(work, 'config.lua');
  // the source as Extra Cover compiles it (with its modules), and a map back to src/
  const inspectFile = path.join(work, 'inspect.lua');
  fs.writeFileSync(inspectFile, Inspect.SOURCE);
  const featureFile = path.join(work, 'feature.lua');
  fs.writeFileSync(featureFile, r.source);
  fs.writeFileSync(cfg, [
    'return {',
    `  feature = ${luaString(featureFile)},`,
    `  map = { ${(r.map || []).map((m) => `{ file = ${luaString(m.file)}, from = ${m.from}, to = ${m.to} }`).join(', ')} },`,
    // its own sounds are in the game's sound bank, not in ctx.data
    `  data = { ${Object.keys(r.data || {}).filter((n) => !Object.values(r.recipe.sounds || {}).includes(n)).sort().map((n) => `[${luaString(n)}] = ${luaString(path.join(r.dir, 'data', n))}`).join(', ')} },`,
    // decoded pictures, as raw RGBA files in the work folder
    `  images = { ${Object.keys(r.images || {}).sort().map((n, i) => { const raw = path.join(work, `image-${i}.rgba`); fs.writeFileSync(raw, r.images[n].rgba); return `[${luaString(n)}] = { ${r.images[n].width}, ${r.images[n].height}, ${luaString(raw)} }`; }).join(', ')} },`,
    // the parts it uses: a flag each, and the stand-ins that have a file of their own (mock/parts/)
    ...Parts.FIELDS.filter((p) => p.flag).map((p) => `  ${p.field} = ${r.recipe[p.field] === true},`),
    `  parts = { ${Parts.usedBy(r.recipe).map((p) => ({ p, file: path.join(SDK, 'mock', 'parts', `${p.id}.lua`) })).filter((x) => fs.existsSync(x.file)).map(({ p, file }) => `{ file = ${luaString(file)}, limits = { ${Object.entries(p.limits || {}).map(([k, v]) => `${k} = ${Array.isArray(v) ? `{ ${v.map(luaString).join(', ')} }` : v}`).join(', ')} } }`).join(', ')} },`,
    `  writes = { ${(r.recipe.writes || []).map((w) => luaString(w)).join(', ')} },`,
    `  id = ${luaString(r.recipe.id)}, version = ${luaString(r.recipe.version)},`,
    `  settings = { ${Object.entries(r.recipe.settings || {}).map(([k, v]) => `${k} = ${luaValue(v)}`).join(', ')} },`,
    `  were = { ${Object.entries(Parts.WERE.callbacks).map(([now, old]) => `${now} = ${luaString(old)}`).join(', ')} },`,
    `  blocked = { ${BLOCKED.map((b) => luaString(b)).join(', ')} },`,
    `  input = { ${(r.recipe.input || []).map((k) => luaString(k)).join(', ')} },`,
    `  textSizes = { ${Object.keys(Parts.byId('overlay').TEXT_SIZES).map((k) => `${k} = true`).join(', ')} },`,
    `  moments = { ${(r.recipe.moments || []).map((k) => luaString(k)).join(', ')} },`,
    `  momentInfo = { ${(r.recipe.moments || []).map((m) => `${m} = { ${Object.entries(MOMENT_INFO[m] || {}).map(([k, [type]]) => `${k} = ${momentType(type)}`).join(', ')} }`).join(', ')} },`,
    `  menu = ${r.recipe.menu ? 'true' : 'false'},`,
    `  imagesWanted = ${r.recipe.overlayImages ? 'true' : 'false'},`,
    // the controls, as Extra Cover checks a live change (f.setSettings)
    `  controls = { ${Object.entries(r.recipe.controls || {}).map(([k, c]) => `${k} = { kind = ${luaString(typeof (r.recipe.settings || {})[k] === 'number' ? 'number' : typeof (r.recipe.settings || {})[k] === 'boolean' ? 'toggle' : c.type || 'choice')}${c.min !== undefined ? `, min = ${luaValue(c.min)}, max = ${luaValue(c.max)}` : ''}${c.choices ? `, choices = { ${c.choices.map((v) => luaString(v)).join(', ')} }` : ''}${c.maxLength ? `, maxLength = ${c.maxLength}` : ''} }`).join(', ')} },`,
    `  ownSounds = { ${Object.keys(r.recipe.sounds || {}).map((n) => `${n} = true`).join(', ')} },`,
    // line hooks by event: whether one of them may answer "return"
    `  lines = { ${[...[r.recipe, ...(r.recipe.alsoFiles || [])].flatMap((p) => p.lines || []).reduce((m, l) => m.set(l.event, m.get(l.event) || l.canReturn === true), new Map())].map(([e, c]) => `[${luaString(e)}] = ${c}`).join(', ')} },`,
    // how each hook calls the feature, for f.match: where it runs, whether it resets first
    `  runsIn = ${luaString(r.recipe.runsIn || 'offline')},`,
    `  hooks = { ${[r.recipe, ...(r.recipe.alsoFiles || [])].flatMap((p) => [...(p.hooks || []), ...(p.lines || []).map((l) => ({ ...l, call: 'line' }))]).map((h) => `{ call = ${luaString(h.call)}, event = ${h.event ? luaString(h.event) : 'nil'}, anywhere = ${h.runsIn === 'anywhere'}, reset = ${h.reset === true}, optional = ${h.optional === true}${h.call === 'hold' ? `, max = ${h.max}` : ''} }`).join(', ')} },`,
    `  props = { ${(r.recipe.props || []).map((p) => `[${luaString(p.class)}] = { ${Object.entries(p.add).map(([n, t]) => `${n} = ${luaString(t)}`).join(', ')} }`).join(', ')} },`,
    `  tests = { ${names.map((n) => luaString(n)).join(', ')} },`,
    `  lifecycle = ${lifecycle ? 'true' : 'false'},`,
    `  preview = ${preview ? `{ out = ${luaString(preview.out)}, frames = ${preview.frames}, trace = ${preview.trace ? 'true' : 'false'}, at = ${preview.at == null ? 'nil' : preview.at}, match = ${preview.match ? 'true' : 'false'} }` : 'nil'},`,
    `  inspect = ${luaString(inspectFile)},`,
    `  fixtures = ${fixtures ? luaString(path.join(r.dir, 'test', 'fixtures.lua')) : 'nil'},`,
    `  traces = { ${traces.map((t, i) => { const f = path.join(work, `trace-${i}.lua`); fs.writeFileSync(f, Trace.toLua(t.trace)); return `{ name = ${luaString(`traces/${t.name}`)}, file = ${luaString(f)}, cut = ${t.trace.cut} }`; }).join(', ')} },`,
    '}',
  ].join('\n'));
  return cfg;
}

// Old names a feature uses (docs/COMPATIBILITY.md, "Names"): nothing to fix, the new ones read better.
function sayOlder(r) { if (r.older.length) { say('Older names, which still work:'); r.older.forEach((n) => say(`  - ${n}`)); } }

// How proven the capabilities a feature uses are (docs/COMPATIBILITY.md):
// experimental ones are named, so they get tried in the game before publishing.
function sayTiers(recipe) {
  const t = Caps.tiers(recipe);
  if (t.experimental.length) say(`Experimental, not yet seen in a real match: ${t.experimental.join(', ')}. Try that part in your own game in developer mode before you publish, and say so in your submission (docs/COMPATIBILITY.md).`);
}

const commands = {
  game(sub, ...rest) {
    if (sub !== 'pull') die('Usage: ec-feature game pull [folder] [--only <path,...>] [--lua-only | --xaml-only]');
    const only = option(rest, '--only');
    const luaOnly = flag(rest, '--lua-only'), xamlOnly = flag(rest, '--xaml-only');
    if (luaOnly && xamlOnly) die('--lua-only or --xaml-only, not both.');
    const dir = path.resolve(rest[0] || '.');
    if (!fs.existsSync(path.join(dir, 'feature.json'))) die(`${dir} has no feature.json: run this in your feature's folder.`);
    const out = path.join(dir, 'game');
    try { if (fs.lstatSync(out).isSymbolicLink()) die('game must be a plain folder, not a link.'); } catch (err) { if (err.code !== 'ENOENT') throw err; }
    const onlyList = only ? only.split(',').map((s) => s.trim().replace(/\\/g, '/')).filter(Boolean) : null;
    if (onlyList && onlyList.some((s) => !/^[a-z0-9_/.-]+$/.test(s) || s.includes('..'))) die('--only takes game paths such as rules/prematch/ or sim/hud/teamlineup_hud.lua');
    try {
      const r = Game.pull({ out, lua: !xamlOnly, xaml: !luaOnly, only: onlyList, say, untrusted: [dir] });
      say(`Pulled from ${r.game}${r.build ? ` (game build ${r.build})` : ''}${r.viaBackups ? ', stock files through Extra Cover\'s backups' : ''}:`);
      if (!xamlOnly) say(`  game/lua   ${r.decompiled} decompiled Lua files`);
      if (!luaOnly) say(`  game/xaml  ${r.xaml} XAML files (check uses them for ui.json)`);
      say('They are the game\'s: never commit or share them (game/ is in .gitignore).');
      say('If you installed mods by hand (not through Extra Cover), verify the game in Steam first, or these are not stock.');
    } catch (err) {
      if (err instanceof Game.GameError) die(err.message);
      throw err;
    }
  },

  dev(...rest) {
    const noOpen = flag(rest, '--no-open'), noWatch = flag(rest, '--no-watch'), noReload = flag(rest, '--no-reload'), push = flag(rest, '--push');
    const dir = path.resolve(rest[0] || '.');
    // --push: src/ to the game once (live reload), nothing built or handed over
    if (push) {
      const p = pushSource(dir, null);
      if (!p.ok) die(p.why);
      say(p.said);
      return;
    }
    const r = commands.build(dir);
    const pack = path.join(dir, 'dist', `${r.recipe.id}-${r.recipe.version}.c26pack`);
    if (!noOpen) {
      const o = Game.openInApp(pack, process.env, { untrusted: [dir] });
      if (o.ok) { say('Handed to Extra Cover: confirm there (developer mode on), Install or Update, then play.'); say('After a match, ec-feature trace keeps what reached the feature as a test.'); }
      else if (o.incompatible) die(`${o.why} Pack saved at ${pack}`);
      else say(`${o.why}: ${pack}`);
    }
    if (r.uiOnly || noWatch) return;
    if (!noReload) watchSource(dir, r);
    liveLog(r.recipe.id, { lines: 5 });
  },

  // The live log: the feature's log as the game writes it, Extra Cover's lines
  // about the feature merged in, errors and warnings coloured.
  log(...rest) {
    const noApp = flag(rest, '--no-app');
    const lines = option(rest, '--lines');
    const grep = option(rest, '--grep');
    const idOpt = option(rest, '--id');
    let id = idOpt;
    if (!id) {
      const dir = path.resolve(rest[0] || '.');
      if (!fs.existsSync(path.join(dir, 'feature.json'))) die('Run this in your feature\'s folder, or give --id <feature id>.');
      const f = readJson(dir, 'feature.json');
      if (f.error) die(f.error);
      id = f.value.id;
    }
    if (typeof id !== 'string' || !/^[a-z0-9][a-z0-9-]{1,39}$/.test(id)) die('--id takes a feature id (2-40 of a-z, 0-9 and -)');
    const n = lines === null ? 20 : Number(lines);
    if (!Number.isInteger(n) || n < 0 || n > 1000) die('--lines takes a number from 0 to 1000');
    liveLog(id, { lines: n, grep, app: !noApp });
  },

  init(...args) {
    // --ui: a feature made only of UI edits (feature.json and ui.json, no Lua)
    let uiOnly = flag(args, '--ui');
    // --hooks: from one of the game's own functions, whose name is yours to fill in
    const hooked = flag(args, '--hooks');
    // --from <example>: the template's files with one of the SDK's examples in them
    const from = option(args, '--from');
    const [id, folder] = args;
    if (!id || !/^[a-z0-9][a-z0-9-]{1,39}$/.test(id)) die('Usage: ec-feature init <id> [folder] [--ui | --hooks | --from <example>]   (id: 2-40 of a-z, 0-9 and -)');
    if (hooked && uiOnly) die('--ui or --hooks, not both.');
    const exRoot = path.join(SDK, 'examples');
    const examples = fs.readdirSync(exRoot).filter((e) => fs.existsSync(path.join(exRoot, e, 'feature.json')));
    if (from !== null && from !== undefined) {
      if (uiOnly || hooked) die(`${uiOnly ? '--ui' : '--hooks'} or --from, not both.`);
      if (!examples.includes(from)) die(`No example "${from}". There are: ${examples.join(', ')} (ec-feature docs examples says what each shows).`);
      uiOnly = !fs.existsSync(path.join(exRoot, from, 'hooks.json'));
    }
    const dest = path.resolve(folder || id);
    const template = path.join(SDK, 'template');
    if ((dest + path.sep).toLowerCase().startsWith(template.toLowerCase() + path.sep)) die('Choose a folder outside the SDK\'s template.');
    if (fs.existsSync(dest)) {
      if (!fs.statSync(dest).isDirectory()) die(`${dest} is a file.`);
      if (fs.readdirSync(dest).length) die(`${dest} is not empty.`);
    }
    const name = id.split('-').filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
    const walk = (from, to) => {
      fs.mkdirSync(to, { recursive: true });
      for (const e of fs.readdirSync(from, { withFileTypes: true })) {
        if (uiOnly && from === template && ['hooks.json', 'src', 'test', 'types', '.luarc.json'].includes(e.name)) continue;
        const target = path.join(to, e.name === 'gitignore' ? '.gitignore' : e.name);
        if (e.isDirectory()) walk(path.join(from, e.name), target);
        else fs.writeFileSync(target, fs.readFileSync(path.join(from, e.name), 'utf8').replace(/\{\{id\}\}/g, id).replace(/\{\{name\}\}/g, name));
      }
    };
    walk(template, dest);
    if (hooked) walk(path.join(SDK, 'template-hooks'), dest);
    say(`Created ${dest}`);
    if (from) {
      const src = path.join(exRoot, from);
      for (const d of ['src', 'test']) fs.rmSync(path.join(dest, d), { recursive: true, force: true });
      const copy = (a, b) => { if (fs.statSync(a).isDirectory()) { fs.mkdirSync(b, { recursive: true }); for (const e of fs.readdirSync(a)) copy(path.join(a, e), path.join(b, e)); } else fs.copyFileSync(a, b); };
      for (const e of ['hooks.json', 'ui.json', 'src', 'test', 'data']) if (fs.existsSync(path.join(src, e))) copy(path.join(src, e), path.join(dest, e));
      // its settings and capabilities, under this feature's own name
      const ex = JSON.parse(fs.readFileSync(path.join(src, 'feature.json'), 'utf8')), mine = JSON.parse(fs.readFileSync(path.join(dest, 'feature.json'), 'utf8'));
      fs.writeFileSync(path.join(dest, 'feature.json'), `${JSON.stringify({ ...ex, id, name, version: mine.version, author: mine.author, description: mine.description }, null, 2)}\n`);
      say(`From the example ${from}: it works as it is. What it does and why: ${path.join(src, 'README.md')}`);
      say('Next: feature.json (your name, what yours does), then change it step by step: ec-feature check and ec-feature test after each.');
      return;
    }
    if (uiOnly) {
      // feature.json without the settings a Lua feature has
      const fj = path.join(dest, 'feature.json');
      const f = JSON.parse(fs.readFileSync(fj, 'utf8'));
      for (const k of ['settings', 'controls', 'overlay']) delete f[k];
      fs.writeFileSync(fj, `${JSON.stringify(f, null, 2)}\n`);
      fs.writeFileSync(path.join(dest, 'ui.json'), '{ "edits": [] }\n');
      say('A feature made only of UI edits. Next: ec-feature game pull --xaml-only, copy the game\'s XAML file from game/xaml, edit the copy, then');
      say('  ec-feature ui-diff views/<path>.xaml game/xaml/views/<path>.xaml <your edited copy>, and ec-feature check.');
      return;
    }
    if (hooked) say('Next: put your game file and functions in hooks.json (its ExampleHud names are placeholders: ec-feature docs hooks), then edit src/feature.lua and test/, and run ec-feature check and ec-feature test.');
    else say('It works as it is: a line on screen on the first ball and at every boundary and wicket. Try it with ec-feature check, ec-feature test and ec-feature dev, then change src/feature.lua.');
    say('Working with a coding agent (Claude, Codex, Cursor...)? Start it in this folder: AGENTS.md tells it how to design and build the feature.');
  },

  // listing [folder]: the GameBanana page's text, printed and in dist/
  listing(folder) {
    const dir = path.resolve(folder || '.');
    const r = commands.check(dir);
    const l = Listing.listing(r);
    const dist = path.join(dir, 'dist');
    try {
      const st = fs.lstatSync(dist);
      if (st.isSymbolicLink() || !st.isDirectory()) die('dist must be a plain folder (not a link); remove it and try again.');
    } catch (err) { if (err.code === 'ENOENT') fs.mkdirSync(dist); else throw err; }
    const out = path.join(dist, 'listing.txt');
    try { fs.unlinkSync(out); } catch { /* not there */ }
    fs.writeFileSync(out, `${l.title}\n\n${l.text}`, { flag: 'wx' });
    say('');
    say(`Title: ${l.title}`);
    say('');
    say(l.text);
    say('Before you publish:');
    for (const n of l.notes) say(`  - ${n}`);
    say(`Saved as ${out}`);
    return l;
  },

  // docs [page] [--path]: the SDK's docs, for a person or a coding agent
  // working in a feature folder away from the SDK.
  docs(...args) {
    const onlyPath = flag(args, '--path');
    const [name] = args;
    if (!name) {
      if (onlyPath) { say(Agents.SDK); return; }
      say(`The Extra Cover SDK ${VERSION} is in ${Agents.SDK}`);
      say('Pages (ec-feature docs <page> prints one, --path says where it is):');
      const w = Math.max(...Agents.PAGES.map(([p]) => p.length));
      for (const [p, file, about] of Agents.PAGES) say(`  ${p.padEnd(w)}  ${about}\n  ${' '.repeat(w)}  ${Agents.abs(file)}`);
      say(`Examples: ${path.join(Agents.SDK, 'examples')} (one folder each; ec-feature docs examples says what each shows)`);
      return;
    }
    const pg = Agents.page(name);
    if (!pg) die(`No page "${name}". Pages: ${Agents.PAGES.map(([p]) => p).join(', ')}.`);
    const file = Agents.abs(pg[1]);
    if (onlyPath) { say(file); return; }
    say(`<!-- ${file} -->`);
    process.stdout.write(fs.readFileSync(file, 'utf8'));
  },

  // agents [folder]: AGENTS.md (the SDK's instructions, then the feature's
  // own notes, which are kept) and CLAUDE.md (which loads it) in a feature
  // folder made before init wrote them, or refreshed after an SDK update.
  agents(folder) {
    const dir = path.resolve(folder || '.');
    if (readInside(dir, 'feature.json', LIMITS.json, { optional: true }) === null) die(`${dir} has no feature.json: run agents in your feature's folder.`);
    const read = (rel) => { const b = readInside(dir, rel, LIMITS.source, { optional: true }); return b === null ? null : utf8(b, rel); };
    const write = (rel, text) => {
      const tmp = path.join(dir, `.${rel}.tmp`);
      try { fs.unlinkSync(tmp); } catch { /* not there */ }
      fs.writeFileSync(tmp, text, { flag: 'wx' });
      fs.renameSync(tmp, path.join(dir, rel));
    };
    const r = Agents.refresh(read('AGENTS.md'));
    if (r.error) die(r.error);
    if (r.state !== 'current') write('AGENTS.md', r.text);
    say(r.state === 'added' ? 'Added AGENTS.md: instructions for coding agents.' : r.state === 'refreshed' ? 'Refreshed AGENTS.md from this SDK; your notes below its last line are kept.' : 'AGENTS.md is already this SDK\'s.');
    const claude = read('CLAUDE.md');
    if (claude === null) { write('CLAUDE.md', Agents.CLAUDE); say('Added CLAUDE.md, which loads AGENTS.md for Claude Code.'); }
    else if (!/^@AGENTS\.md\s*$/m.test(claude)) say('CLAUDE.md is your own: add a line @AGENTS.md to it so Claude Code reads the instructions.');
  },

  // add <module> [folder]: copy a module of the SDK's library into src/. It
  // becomes part of the feature's own source, reviewed and signed with it.
  add(...args) {
    const names = libNames();
    if (flag(args, '--list')) {
      say('Library modules (ec-feature add <module>):');
      for (const n of names) say(`  ${n.padEnd(10)} ${libAbout(n)}`);
      return;
    }
    const [name, folder] = args;
    if (!name || !names.includes(name)) die(`Usage: ec-feature add <module> [folder]   (modules: ${names.join(', ')}; --list says what each does)`);
    const dir = path.resolve(folder || '.');
    if (readInside(dir, 'feature.json', LIMITS.json, { optional: true }) === null) die(`${dir} has no feature.json: run add in your feature's folder.`);
    if (readInside(dir, 'hooks.json', LIMITS.json, { optional: true }) === null) die('This feature has no hooks.json: a feature made only of UI edits has no Lua to add to.');
    // a feature folder may come from someone else: never write through a link
    const src = path.join(dir, 'src');
    const dest = path.join(src, `${name}.lua`);
    for (const p of [src, dest]) {
      let st = null;
      try { st = fs.lstatSync(p); } catch { /* not there yet */ }
      if (st && st.isSymbolicLink()) die(`${path.relative(dir, p)} is a link: add writes only plain folders and files.`);
      if (st && p === src && !st.isDirectory()) die('src is not a folder.');
      if (st && p === dest && !st.isFile()) die(`src/${name}.lua is not a file.`);
    }
    let updating = false;
    if (fs.existsSync(dest)) {
      const had = fs.readFileSync(dest, 'utf8');
      if (!had.startsWith(LIB_HEAD)) die(`src/${name}.lua is your own file. Rename it (and its use("${name}") calls), then add the library's ${name}.`);
      updating = true;
    }
    fs.mkdirSync(src, { recursive: true });
    fs.writeFileSync(dest, libHeader(name) + libText(name));
    say(`${updating ? 'Updated' : 'Added'} src/${name}.lua. Load it with use("${name}"); how to use it is at the top of the file.`);
    say('It is part of your feature\'s source now: your tests cover it, and the signing review reads it with the rest.');
  },

  check(...args) {
    if (flag(args, '--json')) return checkJson(args[0]);
    const folder = args[0];
    const r = inspect(path.resolve(folder || '.'));
    if (r.problems.length) { r.problems.forEach((p) => say(`  - ${p}`)); die(`${r.problems.length} problem(s).`); }
    // against the game's files first: "OK" only once nothing is left to report
    if (r.uiOnly) {
      r.gameChecked = checkUi(r.recipe.ui, r.dir, r.recipe.props);
      sayOlder(r);
      if (r.notes.length) { say('For the signing review (allowed, but read closely):'); r.notes.forEach((n) => say(`  - ${n}`)); }
      sayTiers(r.recipe);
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
    const main = r.map.find((m) => m.file === 'src/feature.lua');
    for (const n of neverCalled(r.source.split('\n').slice(main.from - 1, main.to).join('\n'), r.recipe)) say(`Note: src/feature.lua: ${n.name} never runs in the game: nothing asks for it. It needs ${n.by}. (Tests call it anyway.)`);
    for (const n of libChanged(r.dir)) say(`Note: src/${n}.lua is not the SDK's library ${n} (you changed it, or the SDK has a newer one). ec-feature add ${n} replaces it with the library's.`);
    sayOlder(r);
    if (r.notes.length) { say('For the signing review (allowed, but read closely):'); r.notes.forEach((n) => say(`  - ${n}`)); }
    sayTiers(r.recipe);
    if (r.lua) {
      const v = luaVersion(r.lua);
      if (!v.game) say(`Note: checked with ${v.line}. Extra Cover compiles with ${GAME_LUAJIT}, which refuses newer syntax (bit operators like & and |, continue, !=). Avoid it, or check with ${GAME_LUAJIT}.`);
    }
    return r;
  },

  test(...rest) {
    // --replay-only: no test files run; the traces and the lifecycle check run
    // the feature's own code only (the signing review runs it this way, never
    // a contributor's tests)
    const replayOnly = flag(rest, '--replay-only');
    if (rest.some((a) => a.startsWith('--')) || rest.length > 1) die('Usage: ec-feature test [folder] [--replay-only]');
    const dir = path.resolve(rest[0] || '.');
    const r = commands.check(dir);
    if (r.uiOnly) { say('No Lua, so no tests to run: check has done everything.'); return r; }
    if (!r.lua) die('LuaJIT is needed to run tests: install it and put it on PATH, or set EC_LUAJIT to its full path.');
    const testDir = path.join(dir, 'test');
    let names = [];
    try { if (fs.lstatSync(testDir).isDirectory()) names = fs.readdirSync(testDir).filter((f) => /^[A-Za-z0-9._-]+_test\.lua$/.test(f)).sort(); } catch { /* none */ }
    if (replayOnly) names = [];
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
  },

  build(folder) {
    const dir = path.resolve(folder || '.');
    const r = commands.check(dir);
    // never a pack of Lua nothing has compiled: it would install and then fail in the game
    if (!r.uiOnly && !r.lua) die('LuaJIT is needed to build: it checks that your Lua compiles. Install it and put it on PATH, or set EC_LUAJIT to its full path (ec-feature doctor shows what is missing).');
    const manifest = { ...r.manifest, builtWith: { tool: 'ec-feature', version: VERSION } };
    const data = r.recipe.data ? { data: Object.fromEntries(Object.keys(r.recipe.data).sort().map((n) => [n, r.data[n].toString('base64')])) } : {};
    const entries = [{ name: 'feature.dat', data: Buffer.from(JSON.stringify({ format: 1, recipe: r.recipe, ...(r.uiOnly ? {} : { source: r.source }), ...data }), 'utf8') }];
    if (r.cover) {
      manifest.thumbnail = 'cover.png';
      entries.push({ name: 'cover.png', data: r.cover });
    }
    entries.push({ name: 'manifest.json', data: Buffer.from(JSON.stringify(manifest, null, 2), 'utf8') });
    // dist/ must be a real folder inside the feature folder; the pack is
    // written beside it and renamed into place, never through a link.
    const dist = path.join(dir, 'dist');
    try {
      const st = fs.lstatSync(dist);
      if (st.isSymbolicLink() || !st.isDirectory()) die('dist must be a plain folder (not a link); remove it and build again.');
    } catch (err) { if (err.code === 'ENOENT') fs.mkdirSync(dist); else throw err; }
    if (!fs.realpathSync(dist).toLowerCase().startsWith(fs.realpathSync(dir).toLowerCase() + path.sep)) die('dist leads outside the feature folder.');
    const out = path.join(dist, `${r.recipe.id}-${r.recipe.version}.c26pack`);
    const tmp = path.join(dist, `.ec-build-${process.pid}.tmp`);
    try {
      fs.writeFileSync(tmp, zip(entries), { flag: 'wx' });
      try { if (fs.lstatSync(out).isSymbolicLink()) fs.unlinkSync(out); } catch { /* not there */ }
      fs.renameSync(tmp, out);
    } catch (err) {
      try { fs.unlinkSync(tmp); } catch { /* never written, or renamed */ }
      die(`Could not write ${out}: ${err.message}${err.code === 'EBUSY' || err.code === 'EPERM' ? ' (is it open in another program?)' : ''}`);
    }
    say(`Built ${out}`);
    say('Unsigned: it installs only in Extra Cover\'s developer mode (Settings → Troubleshooting), from this file.');
    return r;
  },

  // What the feature draws, without the game: preview/index.html (every
  // scene at 1920x1080 with its findings) and, with --shot, a PNG per scene
  // by a headless Edge or Chrome. Scenes: test/preview.lua (scene(...)),
  // else the feature as it loads.
  preview(...rest) {
    const shot = option(rest, '--shot');
    const bg = option(rest, '--background');
    const framesOpt = option(rest, '--frames');
    const traceOpt = option(rest, '--trace');
    const atOpt = option(rest, '--at');
    const resOpt = option(rest, '--resolution');
    const asJson = flag(rest, '--json');
    // --match: a scripted passage of play, a picture a step (mock/runner.lua)
    const match = flag(rest, '--match');
    const usage = 'Usage: ec-feature preview [folder] [--match] [--shot <file.png>] [--background <screenshot.png>] [--resolution WxH] [--frames N] [--trace <name> [--at N]] [--json]';
    if (rest.some((a) => a.startsWith('--')) || rest.length > 1) die(usage);
    const frames = framesOpt === null ? 1 : Number(framesOpt);
    if (!Number.isInteger(frames) || frames < 1 || frames > 600) die('--frames is a whole number from 1 to 600 (draw calls before the picture is taken).');
    const at = atOpt === null ? null : Number(atOpt);
    if (atOpt !== null && (traceOpt === null || !Number.isInteger(at) || at < 0)) die('--at N goes with --trace: a whole number of calls (0 or more) to play before drawing.');
    if (match && (traceOpt !== null || framesOpt !== null)) die('--match plays its own passage of play: not with --trace or --frames.');
    const dir = path.resolve(rest[0] || '.');
    const r = asJson ? inspect(dir) : commands.check(dir);
    if (r.problems && r.problems.length) { r.problems.forEach((p) => say(`  - ${p}`)); die(`${r.problems.length} problem(s).`); }
    if (match && r.uiOnly) die('--match plays a match through your Lua: this feature is made only of UI edits.');
    if (!match && !r.recipe.overlay && !r.recipe.ui) die('preview draws what draw(canvas, dt) puts on the overlay and the screens ui.json edits: this feature has no "overlay": true and no ui.json.');
    if (!r.uiOnly && !r.lua) die('LuaJIT is needed to run the feature: install it and put it on PATH, or set EC_LUAJIT to its full path.');
    // test/preview.lua: plain Lua, run like a test file (scene(...) instead of test(...))
    let names = [];
    const sceneFile = readInside(dir, 'test/preview.lua', LIMITS.test, { optional: true });
    if (sceneFile) { try { plainLua(utf8(sceneFile, 'test/preview.lua'), 'test/preview.lua'); } catch (err) { die(`  - ${err.message}`); } names = [path.join(dir, 'test', 'preview.lua')]; }
    let fixtures = false;
    try { const fx = readInside(dir, 'test/fixtures.lua', LIMITS.fixtures, { optional: true }); if (fx) { Fixture.checkFile(utf8(fx, 'test/fixtures.lua')); fixtures = true; } }
    catch (err) { die(`  - ${err.message}`); }
    let background = null;
    let backgroundSize = null;
    if (bg !== null) {
      const file = path.resolve(bg);
      let bytes;
      try { bytes = fs.readFileSync(file); } catch { die(`--background: cannot read ${file}`); }
      if (bytes.length > 16 * 1024 * 1024) die('--background: at most 16 MB.');
      const mime = bytes.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ? 'image/png' : bytes[0] === 0xff && bytes[1] === 0xd8 ? 'image/jpeg' : null;
      if (!mime) die('--background: a PNG or JPEG screenshot.');
      background = `data:${mime};base64,${bytes.toString('base64')}`;
      // a PNG screenshot says the player's resolution (its IHDR)
      if (mime === 'image/png' && bytes.length >= 24) backgroundSize = { w: bytes.readUInt32BE(16), h: bytes.readUInt32BE(20) };
    }
    // screens are laid out in screen pixels: the player's resolution
    let screenSize = { w: 1920, h: 1080 };
    if (resOpt !== null) {
      const m = /^(\d{3,5})x(\d{3,5})$/.exec(resOpt);
      if (!m || +m[1] > 7680 || +m[2] > 4320 || +m[1] < 640 || +m[2] < 360) die('--resolution is WIDTHxHEIGHT, e.g. 2560x1440 (640x360 to 7680x4320).');
      screenSize = { w: +m[1], h: +m[2] };
    } else if (backgroundSize && backgroundSize.w >= 640 && backgroundSize.h >= 360 && backgroundSize.w <= 7680 && backgroundSize.h <= 4320) screenSize = backgroundSize;
    // --trace <name>: traces/<name>.trace, read as test reads it, played up to --at
    let traces = [];
    if (traceOpt !== null) {
      const want = traceOpt.toLowerCase().endsWith('.trace') ? traceOpt : `${traceOpt}.trace`;
      const t = readTraces(dir, r.recipe.id).find((x) => x.name === want);
      if (!t) die(`No traces/${want}: ec-feature trace --name <name> saves one after a match.`);
      traces = [t];
    }
    let result = { scenes: [], screens: [] };
    // a feature made only of UI edits runs its screen scenes against an empty
    // module (it has no Lua of its own); with no scenes it needs no runner
    const runs = !r.uiOnly || names.length > 0;
    const lua = runs ? (r.lua || findLua({ untrusted: [dir] })) : null;
    if (runs && !lua) die('LuaJIT is needed to run test/preview.lua: install it and put it on PATH, or set EC_LUAJIT to its full path.');
    const work = runs ? fs.mkdtempSync(path.join(os.tmpdir(), 'ec-feature-')) : null;
    if (work) try {
      const out = path.join(work, 'preview.json');
      const cfg = mockConfig(r.uiOnly ? { ...r, source: 'local M = {}\nreturn M\n', map: [] } : r, work, { names, fixtures, traces, preview: { out, frames, trace: traces.length > 0, at, match } });
      const run = runLua(lua, [path.join(SDK, 'mock', 'runner.lua'), cfg], { timeout: TEST_TIMEOUT_MS });
      if (run.error && run.error.code === 'ETIMEDOUT') die(`preview stopped after ${TEST_TIMEOUT_MS / 1000} s: look for a loop that never ends.`);
      if (run.status !== 0 || !fs.existsSync(out)) die(`The feature could not be drawn:\n${(run.stdout || '') + (run.stderr || '')}`.trim());
      result = JSON.parse(fs.readFileSync(out, 'utf8'));
    } finally {
      fs.rmSync(work, { recursive: true, force: true });
    }
    // ui.json: each screen the edits change (a control is drawn in the screen
    // that shows it), with each screen(...) scene's values, or with none
    result.screenRenders = [];
    if (r.recipe.ui) {
      const pulled = path.join(dir, 'game', 'xaml');
      const xamlRoot = process.env.EC_GAME_UI || (fs.existsSync(path.join(pulled, 'views')) ? pulled : null);
      if (!xamlRoot) result.screenRenders.push({ name: 'screens', file: '', html: '', notes: ['ui.json is not drawn: run ec-feature game pull (or set EC_GAME_UI to a folder of the game\'s XAML)'] });
      else {
        const index = Screens.xamlIndex(xamlRoot);
        const readText = (rel) => { const abs = index.files.get(rel); if (!abs) throw new Error('not pulled'); return fs.readFileSync(abs, 'utf8'); };
        const edited = new Map(Ui.files(r.recipe.ui).map((x) => [x.toLowerCase(), true]));
        const targets = [...new Set([...edited.keys()].map((x) => ScreenPreview.hostOf(index, x, readText) || x))];
        const want = (result.screens || []).length ? result.screens : targets.map((t) => ({ name: `${t} (no values: bindings show their names)`, file: t, data: null }));
        for (const sc of want) {
          const file = sc.file ? sc.file.toLowerCase() : targets[0];
          const host = edited.has(file) ? (ScreenPreview.hostOf(index, file, readText) || file) : file;
          if (sc.error) { result.screenRenders.push({ name: sc.name, file: host, html: '', error: sc.error }); continue; }
          if (!targets.includes(host)) { result.screenRenders.push({ name: sc.name, file: host, html: '', error: `${sc.file} is not a screen this feature's ui.json changes (${targets.join(', ')})` }); continue; }
          try {
            const out = ScreenPreview.renderScreen({ xamlRoot, file: host, hostFile: host, edits: r.recipe.ui, data: sc.data === undefined ? null : sc.data, ctrlFile: index.ctrlFile, editedFiles: edited, width: screenSize.w, height: screenSize.h });
            result.screenRenders.push({ name: sc.name, file: host, html: out.html, notes: out.notes, width: out.width, height: out.height, noData: out.noData });
          } catch (err) { result.screenRenders.push({ name: sc.name, file: host, html: '', error: err.message }); }
        }
      }
    }
    let list = [...Preview.findings(result), ...Preview.screenFindings(result)];
    // preview/ in the feature folder: made from the feature alone, but kept
    // out of git with game/ (the template's .gitignore)
    // preview/ must be a plain folder inside the feature folder (as dist/ is
    // for build): a feature folder can be someone else's, and a link there
    // would send these writes elsewhere. Each page is written beside its
    // name and renamed into place, never through a link.
    const outDir = path.join(dir, 'preview');
    try {
      const st = fs.lstatSync(outDir);
      if (st.isSymbolicLink() || !st.isDirectory()) die('preview must be a plain folder (not a link); remove it and run preview again.');
    } catch (err) { if (err.code === 'ENOENT') fs.mkdirSync(outDir); else throw err; }
    if (!fs.realpathSync(outDir).toLowerCase().startsWith(fs.realpathSync(dir).toLowerCase() + path.sep)) die('preview leads outside the feature folder.');
    const writePage = (file, text) => {
      const tmp = path.join(outDir, `.ec-preview-${process.pid}.tmp`);
      try {
        fs.writeFileSync(tmp, text, { flag: 'wx' });
        try { if (fs.lstatSync(file).isSymbolicLink()) fs.unlinkSync(file); } catch { /* not there */ }
        fs.renameSync(tmp, file);
      } catch (err) { try { fs.unlinkSync(tmp); } catch { /* never written, or renamed */ } die(`Could not write ${file}: ${err.message}`); }
    };
    const html = path.join(outDir, 'index.html');
    writePage(html, Preview.page(result, { id: r.recipe.id, background }));
    const browser = Preview.findBrowser();
    // where each screen's own elements landed: measured by the browser
    if (browser && result.screenRenders.some((x) => x.html)) {
      const m = Preview.measured(browser, html);
      if (m) list = [...list, ...m];
    }
    const shots = [];
    const all = Preview.items(result);
    if (shot !== null) {
      if (!browser) die('--shot needs Edge or Chrome (or EC_BROWSER set to one, full path). The page is written: preview/index.html');
      const scenesN = all.length;
      const base = path.resolve(shot).replace(/\.png$/i, '');
      for (let i = 0; i < scenesN; i++) {
        const one = path.join(outDir, `scene-${i + 1}.html`);
        writePage(one, Preview.page(result, { id: r.recipe.id, background, single: i }));
        const png = scenesN === 1 ? `${base}.png` : `${base}-${i + 1}.png`;
        const s2 = Preview.screenshot(browser, one, png, all[i].kind === 'screen' ? { w: all[i].sc.width || 1920, h: all[i].sc.height || 1080 } : undefined);
        shots.push({ scene: all[i].name, png, ok: s2.ok, error: s2.error });
      }
    }
    if (asJson) { process.stdout.write(JSON.stringify({ page: html, shots, findings: list, scenes: (result.scenes || []).map((s) => ({ name: s.name, boxes: (s.boxes || []).length, texts: (s.texts || []).length, images: (s.images || []).length, error: s.error || null, log: s.log || [] })), screens: result.screenRenders.map((s) => ({ name: s.name, file: s.file, error: s.error || null })), measured: !!browser }, null, 2) + '\n'); return result; }
    say(`Preview: ${html}`);
    if (match) {
      for (const [i, sc] of result.scenes.entries()) {
        const n = sc.boxes.length + sc.texts.length + sc.images.length;
        say(`  ${String(i + 1).padStart(2)}. ${sc.name}${sc.score ? ` (${sc.score})` : ''}: ${[n ? `draws ${n} thing${n === 1 ? '' : 's'}` : 'draws nothing', ...(Array.isArray(sc.did) ? sc.did : [])].join(', ')}${sc.error ? ' (error)' : ''}`);
        for (const l of Array.isArray(sc.log) ? sc.log : []) say(`        log: ${l}`);
      }
      const hooks = [r.recipe, ...(r.recipe.alsoFiles || [])].flatMap((p) => [...(p.hooks || []), ...(p.lines || [])].map((h) => h.target));
      const unheard = [...new Set([...hooks, ...(r.recipe.events || [])])];
      if (unheard.length) say(`Not played: ${unheard.join(', ')}. There is no game here to call them: use a scene in test/preview.lua, or a trace of a match you played.`);
      if (r.recipe.input) say('No button is pressed in it: use a scene for that.');
    } else for (const sc of result.scenes || []) say(`  ${sc.name}: ${(sc.boxes || []).length} box(es), ${(sc.texts || []).length} text(s), ${(sc.images || []).length} image(s)${sc.error ? ' (error)' : ''}`);
    for (const sc of result.screenRenders) say(`  ${sc.name}: ${sc.file}${sc.error ? ' (error)' : ''}`);
    if (result.screenRenders.some((x) => x.html) && !browser) say('Note: no Edge or Chrome, so where your screen elements land was not measured (open the page to see it).');
    for (const s2 of shots) say(s2.ok ? `PNG: ${s2.png}` : `No PNG for ${s2.scene}: ${s2.error}`);
    if (list.length) { say('Findings:'); list.forEach((x) => say(`  - ${x.scene}: ${x.text}`)); } else say('No findings.');
    say('A guide only: the game\'s fonts, textures and its own controls are not drawn here, and screen layout is approximate. Check the result in game before you ship.');
    return result;
  },
  'ui-diff'(file, stockPath, editedPath, folder) {
    if (!file || !stockPath || !editedPath) die('Usage: ec-feature ui-diff <file> <stock.xaml> <edited.xaml> [folder]\n  file: the game path under noesis/workspace/, e.g. hud/prematchhud.xaml');
    if (!Ui.FILE_RE.test(file)) die('The file is a game XAML path under noesis/workspace/ (a-z, 0-9, _ and /, ending .xaml), e.g. hud/prematchhud.xaml');
    const dir = path.resolve(folder || '.');
    if (!fs.existsSync(path.join(dir, 'feature.json'))) die(`${dir} has no feature.json: run this in your feature's folder (or give the folder last).`);
    const text = (p) => {
      const abs = path.resolve(p);
      return utf8(readInside(path.dirname(abs), path.basename(abs), LIMITS.xaml), p);
    };
    const edited = text(editedPath);
    try { Ui.wellFormed(edited); } catch (err) { die(`${editedPath} is not valid XAML: ${err.message}`); }
    let edits;
    try { edits = Ui.diff(text(stockPath), edited, file); } catch (err) { die(`Could not make the edits: ${err.message}`); }
    if (!edits.length) die('The two files are the same: nothing to write.');
    const current = readJson(dir, 'ui.json', { max: LIMITS.ui, optional: true });
    if (current.error) die(current.error);
    const kept = current.value && Array.isArray(current.value.edits) ? current.value.edits.filter((e) => !e || e.file !== file) : [];
    const next = { edits: [...kept, ...edits] };
    const r = Ui.read(next);
    if (r.problems.length) { r.problems.forEach((p) => say(`  - ${p}`)); die('Not written: the edits break a rule.'); }
    const out = path.join(dir, 'ui.json');
    try { if (fs.lstatSync(out).isSymbolicLink()) die('ui.json must be a plain file, not a link.'); } catch (err) { if (err.code !== 'ENOENT') throw err; }
    fs.writeFileSync(out, `${JSON.stringify(next, null, 2)}\n`);
    say(`Wrote ${edits.length} edit(s) for ${file} to ${out}${kept.length ? ` (kept ${kept.length} for other files)` : ''}.`);
    say('Next: ec-feature check. Edits go in by literal text, so keep them small: a game update that changes that text means a new version of your feature.');
  },

  doctor(folder) { return doctor(folder); },

  // test/fixtures.lua from the values ctx.debug.inspect wrote to the
  // feature's log in the game (developer mode): tests read fixtures["label"].
  fixture(...rest) {
    const all = flag(rest, '--all');
    const from = option(rest, '--from');
    const onlyOpt = option(rest, '--only');
    const dir = path.resolve(rest[0] || '.');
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
  },

  // traces/<name>.trace from the trace Extra Cover wrote while you played
  // in developer mode; ec-feature test replays every trace in traces/.
  trace(...rest) {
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
  },

  // Where a name is in game/lua: definitions (and whether a hook can name
  // them), calls and registrations; an event's senders and listeners.
  find(...rest) {
    const ti = rest.indexOf('--text');
    if (ti >= 0 && (rest[ti + 1] === undefined || rest[ti + 1].startsWith('--'))) die('--text needs the text to look for: ec-feature find --text "some text" [folder]');
    const all = flag(rest, '--all'), events = flag(rest, '--events');
    const text = option(rest, '--text');
    if (events && text !== null) die('Give --events or --text, not both.');
    // a name, or --events / --text <text>; then at most the folder
    const query = text !== null ? text : (events ? null : rest.shift());
    if (rest.length > 1 || (rest[0] || '').startsWith('--')) die(`Usage: ec-feature find <Name.fn | fn | SomethingEvent> [folder], or --events [folder], or --text <text> [folder]${text !== null || events ? ' (a name and --text or --events cannot go together)' : ''}`);
    const dir = path.resolve(rest[0] || '.');
    const root = path.join(dir, 'game', 'lua');
    try { if (fs.lstatSync(path.join(dir, 'game')).isSymbolicLink()) die('game must be a plain folder, not a link.'); } catch (err) { if (err.code !== 'ENOENT') throw err; }
    let r;
    try { r = Find.find(root, query, { limit: all ? Infinity : 20, text: text !== null, events }); } catch (err) {
      if (err instanceof Find.FindError) die(err.message);
      throw err;
    }
    Find.render(r).forEach((l) => say(l));
    return r;
  },

  // The game's screens and their view models, from game/lua (and game/xaml)
  screens(...rest) {
    const all = flag(rest, '--all');
    if (rest.some((a) => a.startsWith('--'))) die('Usage: ec-feature screens [screen | ViewModelClass] [folder] [--all]');
    if (rest.length > 2) die('Usage: ec-feature screens [screen | ViewModelClass] [folder] [--all]');
    // one argument: a folder if it is one with game/ in it, else the name
    let query = null, folder = '.';
    if (rest.length === 2) [query, folder] = rest;
    else if (rest.length === 1) {
      if (fs.existsSync(path.join(path.resolve(rest[0]), 'game'))) folder = rest[0];
      else query = rest[0];
    }
    const dir = path.resolve(folder);
    try { if (fs.lstatSync(path.join(dir, 'game')).isSymbolicLink()) die('game must be a plain folder, not a link.'); } catch (err) { if (err.code !== 'ENOENT') throw err; }
    let lua;
    try { lua = Screens.scanLua(path.join(dir, 'game', 'lua')); } catch (err) {
      if (err instanceof Screens.ScreensError) die(err.message);
      throw err;
    }
    const xr = path.join(dir, 'game', 'xaml');
    const xaml = fs.existsSync(xr) ? Screens.xamlIndex(xr) : null;
    if (xaml && !xaml.files.size) say('Note: game/xaml has no XAML files. Run ec-feature game pull --xaml-only.');
    Screens.report(lua, xaml, query, { all }).forEach((l) => say(l));
    return { lua, xaml };
  },

  submit(folder) {
    const dir = path.resolve(folder || '.');
    const r = commands.test(dir);
    if (process.exitCode) die('Tests fail: fix them, then submit again.');
    // the review checks against the game's files; a request that was never
    // checked against them mostly comes back with what check would have said
    if (!r.gameChecked) die('Not submitted: check has not tested your feature against your game\'s files. Run ec-feature game pull, then submit again.');
    say('');
    // git and gh run from the SDK folder, never from the feature folder, and
    // by their full path from PATH (never a program in the folder you are in).
    const tool = (cmd) => (args) => {
      const exe = findProgram(cmd, { untrusted: [dir] });
      if (!exe) return { ok: false, missing: true, stdout: '', stderr: `${cmd} not found` };
      const x = spawnSync(exe, cmd === 'git' ? ['-c', 'core.fsmonitor=false', ...args] : args, {
        cwd: SDK, encoding: 'utf8', windowsHide: true, timeout: 60 * 1000, maxBuffer: 8 << 20,
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GH_PROMPT_DISABLED: '1', NO_COLOR: '1' },
      });
      return { ok: !x.error && x.status === 0, missing: Boolean(x.error && x.error.code === 'ENOENT'), stdout: x.stdout || '', stderr: x.stderr || '' };
    };
    const relative = (root, d) => {
      const rel = path.relative(fs.realpathSync.native(root), fs.realpathSync.native(d));
      if (rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) throw new Submit.SubmitError('The feature folder is outside its git repository.');
      return rel.split(path.sep).join('/');
    };
    try {
      const where = Submit.locate(dir, tool('git'), relative);
      const f = { ...where, feature: r.recipe.id, version: r.recipe.version };
      const parts = r.uiOnly ? [] : [r.recipe, ...(r.recipe.alsoFiles || [])];
      const checks = {
        summary: r.uiOnly ? `passed (made only of UI edits: ${r.recipe.ui.length}, no Lua), ec-feature ${VERSION}`
          : `passed (${parts.map((p) => `${p.hooks.length} hook(s)${p.lines ? ` and ${p.lines.length} line hook(s)` : ''} in ${p.file}`).join(', ')}${r.recipe.events ? `, ${r.recipe.events.length} game event(s)` : ''}${r.recipe.ui ? `, ${r.recipe.ui.length} UI edit(s)` : ''}), ec-feature ${VERSION}`,
        lua: r.uiOnly ? 'no Lua' : luaVersion(r.lua).line,
        notes: r.notes,
        tiers: Caps.tiers(r.recipe),
      };
      say(`Asking for a signed build of ${r.manifest.name || r.recipe.id} ${r.recipe.version}`);
      say(`  ${f.repository} @ ${f.commit.slice(0, 7)}${f.folder ? ` (${f.folder})` : ''}`);
      const sent = Submit.send(f, r.manifest.name || r.recipe.id, { gh: tool('gh'), checks, say });
      if (sent.manual) {
        say(`Not sent: ${sent.why}. Send it from your browser instead:`);
        say(`  1. If ${f.repository} is private, add ${Submit.MAINTAINER} as a collaborator, to read it (Settings → Collaborators).`);
        say('  2. Open this address; the form is filled in. Press Create.');
        say(`     ${sent.manual}`);
        return;
      }
      say(sent.updated ? `Added commit ${f.commit.slice(0, 7)} to your open request: ${sent.url}` : `Signing request opened: ${sent.url}`);
      say('You will get the review there. The signed .c26pack comes back there too, as a download; you publish it on GameBanana.');
    } catch (err) {
      if (err instanceof Submit.SubmitError) die(`Not submitted: ${err.message}`);
      throw err;
    }
  },
};

// check --json: one object on stdout, for editors and scripts. problems and
// notes carry file and line when the message names them.
function checkJson(folder) {
  out.lines = [];
  let r = null, stopped = null;
  // whatever stops the check, one JSON object is still printed
  let unexpected = null, lines;
  try { r = commands.check(folder); } catch (err) {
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
    problems, notes, review, tiers: r && r.recipe ? Caps.tiers(r.recipe) : null, summary: stopped || lines.filter((l) => /^OK: /.test(l)).pop() || '', lines,
  }, null, 2)}\n`);
  process.exitCode = stopped ? 1 : 0;
  return r;
}

// doctor: is this computer ready to make features? Each row says what is
// found and, when something is missing, what it is needed for and the fix.
function doctor(folder) {
  const dir = path.resolve(folder || '.');
  const isFeature = fs.existsSync(path.join(dir, 'feature.json'));
  const untrusted = isFeature ? [dir] : [];
  const win = process.platform === 'win32';
  const rows = [];
  const row = (state, what, detail, fix) => rows.push({ state, what, detail, fix });
  const major = Number(process.versions.node.split('.')[0]);
  row(major >= 18 ? 'ok' : 'fix', 'Node.js', process.version, major >= 18 ? '' : 'Install Node.js 18 or newer.');
  const lua = findLua({ untrusted });
  if (!lua) row('fix', 'LuaJIT', 'not found', 'Install LuaJIT and put it on PATH, or set EC_LUAJIT to its full path (the Windows download has it in luajit/). check and test need it.');
  else {
    const v = luaVersion(lua);
    row(v.game ? 'ok' : 'note', 'LuaJIT', `${v.line} (${lua})`, v.game ? '' : `The game uses ${GAME_LUAJIT}: code using newer syntax passes here and fails in Extra Cover. The SDK's Windows download has the right one.`);
  }
  const app = Game.findApp(process.env, { untrusted });
  const host = app && Game.featureHost(app);
  if (app) row(host.ok ? 'ok' : 'fix', 'Extra Cover', host.ok ? host.version + ' (feature host) ' + app.root : host.why, host.ok ? '' : app.root);
  else row(win ? 'fix' : 'note', 'Extra Cover', win ? 'not found' : 'not on this computer (Windows only)',
    'Install the Extra Cover beta with feature support or set EC_APP to its folder.');
  const data = Game.appData();
  let devMode = null;
  if (data) { try { devMode = JSON.parse(fs.readFileSync(path.join(data, 'settings.json'), 'utf8')).featureDevMode === true; } catch { /* unreadable */ } }
  if (host?.ok && devMode !== null) row(devMode ? 'ok' : 'note', 'Developer mode', devMode ? 'on' : 'off', devMode ? '' : 'Your own builds install only with it on: Extra Cover, Settings, Troubleshooting.');
  let game = null, gameWhy = '';
  try { game = Game.findGame(); } catch (err) { gameWhy = err.message; }
  const build = game ? Game.steamBuild(game) : null;
  row(game ? 'ok' : (win ? 'fix' : 'note'), 'Cricket 26', game ? `${game}${build ? ` (build ${build})` : ''}` : (gameWhy || (win ? 'not found' : 'not on this computer (Windows only)')),
    game ? '' : 'Open Extra Cover once so it finds the game, or set EC_GAME to the game folder.');
  const git = findProgram('git', { untrusted });
  row(git ? 'ok' : 'note', 'git', git || 'not found', git ? '' : 'submit needs git (and your feature in a GitHub repository).');
  const gh = findProgram('gh', { untrusted });
  if (!gh) row('note', 'GitHub CLI', 'not found', 'submit opens the signing request with gh (https://cli.github.com); without it, it prints a link instead.');
  else {
    const st = spawnSync(gh, ['auth', 'status'], { cwd: SDK, encoding: 'utf8', windowsHide: true, timeout: 20 * 1000, env: { ...process.env, GH_PROMPT_DISABLED: '1', NO_COLOR: '1' } });
    row(st.status === 0 ? 'ok' : 'note', 'GitHub CLI', st.status === 0 ? `${gh}, logged in` : `${gh}, not logged in`, st.status === 0 ? '' : 'Run gh auth login before submit.');
  }
  if (isFeature) {
    let agents;
    try { const b = readInside(dir, 'AGENTS.md', LIMITS.source, { optional: true }); agents = Agents.status(b === null ? null : b.toString('utf8')); } catch { agents = 'own'; }
    if (agents === 'missing') row('note', 'AGENTS.md', 'none', 'Run ec-feature agents: it tells a coding agent (Claude, Codex...) how to build features.');
    else if (agents === 'older') row('note', 'AGENTS.md', 'from an older SDK', 'Run ec-feature agents to refresh it (your notes below its last line are kept).');
    else row('ok', 'AGENTS.md', agents === 'own' ? 'your own' : 'current', '');
    const pulled = Game.pulledBuild(dir);
    if (!pulled) row('note', 'game/', 'not pulled', 'Run ec-feature game pull here: check then tests your hooks and UI edits against your game, and submit needs that.');
    else row(build && build !== pulled ? 'note' : 'ok', 'game/', `game build ${pulled}`, build && build !== pulled ? `Your game is build ${build}: run ec-feature game pull again.` : '');
  }
  const width = Math.max(...rows.map((x) => x.what.length));
  for (const x of rows) {
    say(`  ${x.state === 'ok' ? 'ok  ' : x.state === 'fix' ? 'FIX ' : 'note'}  ${x.what.padEnd(width)}  ${x.detail}`);
    if (x.fix) say(`  ${' '.repeat(6 + width)}  ${x.fix}`);
  }
  const fixes = rows.filter((x) => x.state === 'fix').length;
  say(fixes ? `${fixes} thing(s) to fix.` : 'Ready to make features.');
  process.exitCode = fixes ? 1 : 0;
  return rows;
}

function help() {
  say(`ec-feature ${VERSION}: build an Extra Cover feature on your own machine.`);
  say('  init <id> [folder]   start a feature from the template (--hooks: run from a game function you name; --ui: made only of UI edits; --from <example>: from a working example)');
  say('  add <module> [folder] copy a module of the SDK\'s library into src/ (--list: what there is)');
  say('  doctor [folder]      is this computer ready? LuaJIT, Extra Cover, the game, git and gh');
  say('  check [folder]       check feature.json, hooks.json, src/ and data/ (--json: one JSON object)');
  say('  test [folder]        check, then run test/*_test.lua and replay traces/ (needs LuaJIT; --replay-only)');
  say('  build [folder]       check, then make dist/<id>-<version>.c26pack (unsigned)');
  say('  submit [folder]      test, then open a signing request on GitHub');
  say('  game pull [folder]   your game\'s Lua (decompiled) and XAML into game/, through Extra Cover');
  say('                       --only <path,...>, --lua-only, --xaml-only');
  say('  dev [folder]         build, hand the pack to Extra Cover, show the feature\'s log');
  say('                       --no-open, --no-watch, --no-reload; saves to src/ reach the game live (developer mode)');
  say('                       --push: send src/ to the game once (live reload), nothing built');
  say('  log [folder]         follow the feature\'s log live (--lines N, --grep text, --id <id>, --no-app)');
  say('  find <Name.fn | fn | SomethingEvent> [folder]');
  say('                       where it is in game/lua: defined, called, sent or heard (--all, --events, --text <text>)');
  say('  screens [name] [folder]');
  say('                       the game\'s screens and the view model each shows: what you can bind,');
  say('                       and with game/xaml what a screen binds and its controls (--all)');
  say('  fixture [folder]     test/fixtures.lua from the values ctx.debug.inspect wrote in the game (--all, --only <labels>, --from <log>)');
  say('  trace [folder]       traces/<name>.trace from what reached the feature in the game (developer mode);');
  say('                       test replays each one (--name <name>, --old, --from <file>)');
  say('  preview [folder]     what draw(canvas) puts on screen, without the game: preview/index.html with findings');
  say('                       (--match: a scripted passage of play, a picture a step; --shot <png>: a picture by headless Edge/Chrome; scenes in test/preview.lua; --trace <name> [--at N]; --json)');
  say('  ui-diff <file> <stock.xaml> <edited.xaml> [folder]');
  say('                       write ui.json edits from your edited copy of a game XAML file');
  say('  listing [folder]     the text for the feature\'s GameBanana page, from what it really does');
  say('  docs [page]          the SDK\'s docs: every page and where it is, or one page printed (--path)');
  say('  agents [folder]      add or refresh AGENTS.md and CLAUDE.md, the instructions for coding agents');
  say('Docs: ec-feature docs (start with docs design, then docs reference)');
}

const [cmd, ...rest] = process.argv.slice(2);
if (cmd === '--version' || cmd === '-v') { say(VERSION); process.exit(0); }
if (cmd === '--help' || cmd === '-h' || cmd === 'help') { help(); process.exit(0); }
if (!Object.prototype.hasOwnProperty.call(commands, cmd)) { help(); process.exit(1); }
try { commands[cmd](...rest); }
catch (err) { die(err instanceof InputError ? `  - ${err.message}` : (err && err.message) || String(err)); }
