'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { findLua, runLua } = require('../lua.js');
const Ui = require('../ui.js');
const Screens = require('../screens.js');
const Fixture = require('../fixture.js');
const Preview = require('../preview.js');
const ScreenPreview = require('../screen-preview.js');
const { SDK, say, die, flag, option } = require('../cli/io.js');
const { LIMITS, readInside, utf8, readTraces, plainLua } = require('../cli/files.js');
const { inspect } = require('../cli/feature.js');
const { TEST_TIMEOUT_MS, mockConfig } = require('../cli/mock.js');
const check = require('./check.js');

// What the feature draws, without the game: preview/index.html (every
// scene at 1920x1080 with its findings) and, with --shot, a PNG per scene
// by a headless Edge or Chrome. Scenes: test/preview.lua (scene(...)),
// else the feature as it loads.
function preview(...rest) {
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
  const r = asJson ? inspect(dir) : check(dir);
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
}

module.exports = preview;
