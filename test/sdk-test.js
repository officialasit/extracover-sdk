#!/usr/bin/env node
'use strict';
// The SDK's own checks: npm test. The Lua parts run when LuaJIT is found
// (PATH or EC_LUAJIT) and are skipped otherwise.

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { compose } = require('../lib/format.js');
const { lint } = require('../lib/lint.js');
const { zip, crc32 } = require('../lib/zip.js');
const { findLua, bundled } = require('../lib/lua.js');
const { mapProblems } = require('./game-map.js');

const CLI = path.join(__dirname, '..', 'bin', 'ec-feature.js');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ec-sdk-test-'));
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const ROOT_SDK = path.join(__dirname, '..');
const cli = (...a) => spawnSync(process.execPath, [CLI, ...a], { encoding: 'utf8' });

try {
  // ---------------------------------------------------------------- format
  const F = { id: 'my-thing', name: 'My thing', version: '1.0.0', author: 'Me', settings: { on: true, n: 2, s: 'calm' } };
  const H = { file: 'a/b.lua', anchors: [{ line: 'function A.b(', count: 1 }], hooks: [{ target: 'A.b', when: 'after', call: 'update' }] };
  const good = compose(F, H);
  ok(!good.problems.length && good.recipe.format === 1 && good.manifest.feature.unsigned === true && good.manifest.kind === 'feature', 'a good feature composes');
  ok(good.recipe.runsIn === 'offline', 'with no runsIn a feature is offline-only');
  // sound and props (the game's own sounds; properties on its view models)
  const PR = [{ file: 'a/vm.lua', class: 'NVMThing', add: { EcLine: 'string', EcOn: 'bool' } }];
  const sp = compose({ ...F, sound: true }, { ...H, props: PR });
  ok(!sp.problems.length && sp.recipe.gameSounds === true && sp.recipe.props[0].add.EcOn === 'bool', 'sound and props compose into the recipe');
  ok(compose({ ...F, sound: 'yes' }, H).problems.some((p) => /gameSounds: true or false/.test(p)), 'sound is true or false');
  ok(compose(F, { ...H, props: [{ ...PR[0], add: { Line: 'string' } }] }).problems.some((p) => /must start with Ec/.test(p)), 'a property name starts with Ec and a capital');
  ok(compose(F, { ...H, props: [{ ...PR[0], add: { EcLine: 'table' } }] }).problems.some((p) => /"string", "bool", "number", "int" or "image"/.test(p)), 'a property type is string, bool, number, int or image');
  ok(!compose(F, { ...H, props: [{ ...PR[0], add: { EcMCXI_Portrait: 'image', EcMCXI_Runs: 'int' } }] }).problems.length, 'names may hold _ and a picture is a type');
  ok(!compose(F, { ...H, props: [{ ...PR[0], add: Object.fromEntries(Array(128).fill(0).map((_, i) => [`EcP${i}`, 'string'])) }] }).problems.length, '128 properties on one class');
  ok(compose(F, { ...H, props: [{ ...PR[0], add: Object.fromEntries(Array(129).fill(0).map((_, i) => [`EcP${i}`, 'string'])) }] }).problems.some((p) => /1-128 properties/.test(p)), 'not 129');
  ok(compose(F, { ...H, props: [PR[0], PR[0]] }).problems.some((p) => /listed twice/.test(p)), 'a class once');
  ok(!compose(F, { ...H, imports: ['rendering.scene.thumbnail_factory'] }).problems.length && compose(F, { ...H, imports: ['rendering.scene.thumbnail_factory'] }).recipe.needs.includes('imports'), 'imports: a game module, and a capability');
  ok(['single', 'a.io', 'a.end', 'a.B', 'core.foundation.import'].every((m) => compose(F, { ...H, imports: [m] }).problems.some((p) => /not a game module a feature may import/.test(p))) && compose(F, { ...H, imports: ['a.x', 'b.x'] }).problems.some((p) => /two modules end in/.test(p)), 'imports refuses bad names and a shared last part');
  ok(['core.debug.debugcolours', 'core.debughooks.console', 'app.stadium.stadium_editor_state', 'app.match.matchin', 'app.frontend.frontend_state', 'simlisteners.statistics.statistics_manager'].every((m) => compose(F, { ...H, imports: [m] }).problems.some((p) => /debug and editor tools/.test(p))), 'imports refuses the game\'s debug and editor tools, and what runs text as code or writes files');
  ok(compose(F, { ...H, props: Array(9).fill(0).map((_, i) => ({ ...PR[0], class: `C${i}` })) }).problems.some((p) => /1-8 view model classes/.test(p)), 'at most 8 classes');
  ok(!compose(F, { file: 'a/vm.lua', anchors: [], hooks: [], props: PR }).problems.length, 'the props file may have no hooks');
  ok(!compose({ ...F, sound: true }, { file: 'app/sound/sound_mixin.lua', anchors: [], hooks: [] }).problems.length, 'the sound file may have no hooks');
  ok(compose(F, { file: 'a/vm.lua', anchors: [], hooks: [] }).problems.length > 0, 'any other file needs a hook');
  ok(compose({ id: 'x', name: 'X', version: '1.0.0', author: 'Me', sound: true }, null, { edits: [] }).problems.some((p) => /no Lua, so no gameSounds/.test(p)), 'a feature made only of UI edits has no sound');
  ok(compose({ ...F, runsIn: 'anywhere' }, H).recipe.runsIn === 'anywhere' && !compose({ ...F, runsIn: 'anywhere' }, H).problems.length, 'runsIn "anywhere" is accepted');
  ok(compose({ ...F, runsIn: 'online' }, H).problems.some((p) => /runsIn/.test(p)), 'any other runsIn is refused');
  const PF = { ...H, hooks: [{ target: 'A.b', when: 'before', call: 'prefix', event: 'b' }, { target: 'A.b', when: 'after', call: 'postfix', event: 'b' }] };
  ok(!compose(F, PF).problems.length && compose(F, PF).recipe.hooks[0].event === 'b', 'prefix and postfix hooks compose, with their names');
  ok(compose(F, { ...H, hooks: [{ target: 'A.b', when: 'after', call: 'prefix', event: 'b' }] }).problems.some((p) => /prefix hook runs "before"/.test(p)), 'a prefix must run before');
  ok(compose(F, { ...H, hooks: [{ target: 'A.b', when: 'before', call: 'postfix', event: 'b' }] }).problems.some((p) => /postfix hook runs "after"/.test(p)), 'a postfix must run after');
  ok(compose(F, { ...H, hooks: [{ target: 'A.b', when: 'before', call: 'prefix' }] }).problems.length > 0, 'and each names itself');
  ok(lint('local t = __ecFeatures\nreturn {}').length === 1, 'Extra Cover\'s own match record is off limits');
  ok(lint('local t = __ecFeatureRuntime\nreturn {}').length === 1, 'and so is its list of running features');
  // the ways round the blocked names (security review): through game modules, metatables, keys
  const { notes: lintNotes } = require('../lib/lint.js');
  for (const src of ['return sidehelper.io', 'return a.b.os', 'return x["os"]', "return x['_G']", 'return getmetatable(_ENV)', 'return _ENV', 'return LOADED',
    'return REGISTERED', 'return import("x")', 'return jit', 'return a:getfenv()', 'return x.loadPackage']) {
    ok(lint(src).length > 0, `refused: ${src}`);
  }
  for (const src of ['return t:register(x)', 'return obj:load(p)', 'return config.osTime', 'return self.osd', 'local os_x = 1 return os_x']) {
    ok(lint(src).length === 0, `allowed: ${src}`);
  }
  ok(lintNotes('return x["i".."o"]').length === 1 && lintNotes('return self.debug').length === 1 && lintNotes('return t[k]').length === 0, 'keys built at run time and .debug are noted for the review, plain keys are not');
  // keys as Lua reads them: escapes, long brackets; fields across line breaks
  for (const src of ['return x["\\105o"]', 'return x["\\x69o"]', 'return x["\\u{69}o"]', 'return x["i\\z  o"]', 'return x[ [[io]] ]', 'return x[ [==[_G]==] ]', 'return x.\nio', 'return x:\n  getmetatable()']) {
    ok(lint(src).length > 0, `refused: ${JSON.stringify(src)}`);
  }
  ok(lint('return x["a\\tb"]').length === 0 && lintNotes('return x["a\\tb"]').length === 1, 'an escaped key that is harmless is allowed, but noted');
  const MORE = { ...H, more: [{ file: 'c/d.lua', anchors: [{ line: 'C = {}', count: 1 }], hooks: [{ target: 'C.d', when: 'before', call: 'event', event: 'go', reset: true }] }] };
  const cm = compose(F, MORE);
  ok(!cm.problems.length && cm.recipe.alsoFiles[0].file === 'c/d.lua' && cm.recipe.alsoFiles[0].hooks[0].reset === true, 'a feature can hook more game files');
  ok(compose(F, { ...MORE, more: [{ ...MORE.more[0], file: H.file }] }).problems.some((p) => /appears once/.test(p)), 'each file once');
  const hooksN = (n, cls) => Array(n).fill(0).map((_, i) => ({ target: `${cls}.f${i}`, when: 'after', call: 'update' }));
  ok(!compose(F, { ...MORE, more: [{ ...MORE.more[0], hooks: hooksN(47, 'C') }] }).problems.length, 'forty-eight hooks across all the files');
  ok(compose(F, { ...MORE, more: [{ ...MORE.more[0], hooks: hooksN(48, 'C') }] }).problems.some((p) => /48 hooks in all/.test(p)), 'but not forty-nine');
  ok(!compose(F, { ...MORE, more: Array(17).fill(MORE.more[0]).map((m, i) => ({ ...m, file: `c/f${i}.lua` })) }).problems.length, 'eighteen game files in all');
  ok(compose(F, { ...MORE, more: Array(18).fill(MORE.more[0]).map((m, i) => ({ ...m, file: `c/f${i}.lua` })) }).problems.some((p) => /at most 17/.test(p)), 'at most seventeen more files');
  const { EVENT_FILE } = require('../lib/format.js');
  const EV = { file: EVENT_FILE, hooks: [], events: ['BowlingStartEvent', 'BoundaryCrossEvent'] };
  ok(!compose(F, EV).problems.length && compose(F, EV).recipe.events.length === 2, 'an events-only feature composes');
  ok(compose(F, { ...EV, file: 'a/b.lua' }).problems.some((p) => /hooks: empty, so "file" must be listeners/.test(p)), 'only in the event file may it have no hooks');
  ok(compose(F, { ...EV, events: ['bowling'] }).problems.some((p) => /not a game event name/.test(p)), 'event names are the game\'s');
  ok(compose(F, { ...H, events: ['BowlingStartEvent'] }).recipe.hooks.length === 1, 'hooks and events together');
  const FC = { ...F, settings: { n: 1, on: true, s: 'calm' }, controls: { n: { label: 'Amount', min: 0, max: 2, step: 0.5 }, on: { label: 'On' }, s: { label: 'Style', choices: ['calm', 'loud'] } } };
  ok(!compose(FC, H).problems.length && compose(FC, H).recipe.controls.s.choices.length === 2, 'controls players may change compose');
  ok(compose({ ...FC, controls: { n: { label: 'Amount', min: 2, max: 3 } } }, H).problems.some((p) => /outside/.test(p)), 'a default outside its range is refused');
  ok(compose({ ...FC, controls: { x: { label: 'X' } } }, H).problems.some((p) => /no setting/.test(p)), 'a control names a setting');
  ok(compose({ ...FC, controls: { on: { label: '<b>' } } }, H).problems.some((p) => /plain text/.test(p)), 'labels are plain text');
  ok(compose({ ...F, store: true }, H).recipe.store === true && !('store' in compose(F, H).recipe), 'store: true is kept, otherwise left out');
  ok(compose({ ...F, store: 'yes' }, H).problems.some((p) => /store: true or false/.test(p)), 'store is true or false');
  const { OVERLAY_FILE } = require('../lib/format.js');
  ok(compose({ ...F, overlay: true }, { file: OVERLAY_FILE, hooks: [] }).problems.length === 0 && compose({ ...F, overlay: true }, H).recipe.overlay === true, 'a feature can draw, with or without hooks of its own');
  ok(compose({ ...F, overlay: true }, { ...H, hooks: [] }).problems.length > 0, 'only the overlay file may have no hooks');
  ok(compose({ ...F, overlay: 'yes' }, H).problems.some((p) => /overlay: true or false/.test(p)), 'overlay is true or false');
  for (const [f, h, what] of [
    [{ ...F, id: 'My Thing' }, H, 'an id with capitals and spaces'],
    [{ ...F, version: '1.0-beta' }, H, 'a version that is not numbers'],
    [{ ...F, settings: { s: 'a"b' } }, H, 'setting text with a quote'],
    [{ ...F, settings: { end: 1 } }, H, 'a Lua keyword as a setting'],
    [{ ...F, extra: 1 }, H, 'an unknown field'],
    [F, { ...H, file: '../x.lua' }, 'a file path that climbs'],
    [F, { ...H, hooks: [] }, 'no hooks'],
    [F, { ...H, hooks: [{ target: 'A.b', when: 'during', call: 'update' }] }, 'a bad "when"'],
    [F, { ...H, hooks: [{ target: 'A.b', when: 'after', call: 'event' }] }, 'an event hook with no event'],
    [F, { ...H, hooks: [{ target: 'os.execute', when: 'after', call: 'update' }, { target: 'A.b"', when: 'after', call: 'update' }] }, 'a target that is not a name'],
    [F, { ...H, hooks: [H.hooks[0], H.hooks[0]] }, 'the same hook twice'],
    [F, { ...H, anchors: [{ line: 'two\nlines', count: 1 }] }, 'an anchor over two lines'],
  ]) ok(compose(f, h).problems.length > 0, `refused: ${what}`);

  // ---------------------------------------------------------------- lint
  ok(lint('local M = {}\nreturn M\n').length === 0, 'a clean module passes');
  ok(lint('local t = os.time()\nreturn {}').some((p) => p.line === 1 && /"os"/.test(p.text)), 'os is flagged with its line');
  ok(lint('local x = self.os\nlocal y = obj:io()\nreturn {}').length === 2, 'fields named os/io are refused too: through a game module they are the real ones');
  ok(lint('-- os.exit()\nlocal s = "io.open" --[[ require ]]\nlocal l = [==[ debug ]==]\nreturn {}').length === 0, 'names in comments and strings are fine');
  ok(lint('local f = loadstring("x")\nreturn {}').length === 1, 'loadstring is flagged');
  ok(lint('#!/usr/bin/lua\nreturn {}').length === 1 && lint('local s = "\u001b"\nreturn {}').length === 1, 'a "#" first line and byte 27 are flagged');
  ok(lint('local M = {}').some((p) => /return/.test(p.text)), 'a module that returns nothing is flagged');
  const BS = '\\';
  ok(lint(`local s = "abc${BS}\r\n" io.popen("x")\nreturn {}`).length === 1, 'a CRLF string continuation does not hide code after it (review #3)');
  ok(lint(`local s = "a${BS}\r\nio b"\nreturn {}`).length === 0, 'and a name inside a continued string is not flagged');
  ok(lint('-- a note\r  os.exit()\nreturn {}').some((p) => /lone CR/.test(p.text)) && lint('local a = 1\r\nreturn {}\r\n').length === 0, 'a lone CR is refused: Lua ends the comment there and runs what follows (beta review); CRLF is fine');
  ok(lint('local x = "a"..os.getenv("H")\nreturn {}').length === 1, 'concatenation does not hide a blocked name (review #4)');
  // a table-constructor key is a field of the feature's own table, judged like one
  ok(lint('local t = { debug = true }\nreturn t').length === 0 && lintNotes('local t = { debug = true }').length === 1, '{ debug = true } is allowed (a table key), but noted like .debug');
  ok(lint('local t = {\n  a = 1;\n  jit = 2,\n  load = 3, f(a, b), module = 4 }\nreturn t').length === 0, 'keys after , or ; inside { } are keys too; load and module are ordinary names there');
  ok(lint('local t = { io = 1 }\nreturn t').length === 1 && lint('local t = { loadPackage = 1 }\nreturn t').length === 1, 'a key refused as a field (io, loadPackage) is refused as a table key');
  for (const src of ['debug = 1', 'local a, debug = 1, 2', 'local t = { debug }', 'local t = { debug == 1 }', 'local t = { [debug] = 1 }', 'local t = { x = debug }', 'f(a, debug = 1)']) {
    ok(lint(src + '\nreturn t').length > 0, `still the global: ${src}`);
  }

  // ---------------------------------------------------------------- zip
  const z = zip([{ name: 'b.txt', data: Buffer.from('bee') }, { name: 'a.txt', data: Buffer.from('ay') }]);
  ok(z.readUInt32LE(0) === 0x04034b50 && z.readUInt32LE(z.length - 22) === 0x06054b50 && z.readUInt16LE(z.length - 12) === 2, 'the archive has two entries and an end record');
  ok(z.indexOf('a.txt') < z.indexOf('b.txt') && z.equals(zip([{ name: 'a.txt', data: Buffer.from('ay') }, { name: 'b.txt', data: Buffer.from('bee') }])), 'sorted and the same every time');
  ok(crc32(Buffer.from('123456789')) === 0xcbf43926, 'crc32 is the standard one');
  {
    const refused = ['../x', '/x', 'a\\b', 'C:x', 'a/../b', '.x'].filter((name) => { try { zip([{ name, data: Buffer.from('1') }]); return false; } catch { return true; } });
    let twice = false; try { zip([{ name: 'a', data: Buffer.alloc(1) }, { name: 'A', data: Buffer.alloc(1) }]); } catch { twice = true; }
    ok(refused.length === 6 && twice, 'zip writes only plain relative names, each once');
    const B = require('../lib/bundle.js');
    const t0 = Date.now();
    const big = B.bundle({ 'src/feature.lua': 'return use("helpers")\n', 'src/helpers.lua': `${'\n'.repeat(300000)}return 1` });
    ok(Date.now() - t0 < 3000 && big.map[0].to - big.map[0].from === 300000, 'a module with a long run of blank lines bundles quickly (no stack overflow, no slow pattern)');
  }

  // ---------------------------------------------------------------- the CLI
  const proj = path.join(tmp, 'radar-ping');
  ok(cli('init', 'radar-ping', proj).status === 0 && fs.existsSync(path.join(proj, '.gitignore')), 'init makes a project');
  ok(JSON.parse(fs.readFileSync(path.join(proj, 'feature.json'), 'utf8')).name === 'Radar Ping', 'with its id and name filled in');
  ok(fs.existsSync(path.join(proj, '.luarc.json')) && fs.readFileSync(path.join(proj, 'types', 'extracover.lua'), 'utf8').startsWith('---@meta')
    && /function load_feature\(opts\)/.test(fs.readFileSync(path.join(proj, 'types', 'extracover-test.lua'), 'utf8')), 'the template brings editor types (the feature API, the test helpers, and .luarc.json)');
  ok(JSON.parse(fs.readFileSync(path.join(proj, '.luarc.json'), 'utf8'))['runtime.version'] === 'LuaJIT', 'set to LuaJIT');
  ok(cli('--version').stdout.trim() === require('../package.json').version && /init <id>/.test(cli('--help').stdout), '--version and --help');
  // one file a command (lib/commands/), each listed once and named in help
  {
    const dir = path.join(__dirname, '..', 'lib', 'commands');
    const { NAMES, command } = require(path.join(dir, 'index.js'));
    const files = fs.readdirSync(dir).filter((f) => f !== 'index.js').map((f) => f.replace(/\.js$/, ''));
    ok(JSON.stringify([...files].sort()) === JSON.stringify([...NAMES].sort()), 'every file in lib/commands/ is in its list, and every name listed has a file');
    ok(NAMES.every((n) => typeof command(n) === 'function') && command('index') === null && command('constructor') === null, 'each is a function, and nothing else is a command');
    const help = cli('help').stdout;
    const missing = NAMES.filter((n) => !new RegExp(`^  ${n}[ \\n]`, 'm').test(help));
    ok(!missing.length, `help names every command (${missing.join(', ')})`);
    ok(fs.readFileSync(CLI, 'utf8').split('\n').length < 60, 'bin/ec-feature.js only starts them: code goes in lib/');
  }
  // instructions for coding agents: AGENTS.md (the SDK's part, then the
  // feature's own notes) and CLAUDE.md, which loads it
  {
    const Agents = require('../lib/agents.js');
    const A = path.join(proj, 'AGENTS.md');
    // (a Windows checkout may have CRLF line ends: init copies the template as it is)
    const lfRead = (f) => fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
    ok(lfRead(A) === Agents.template('AGENTS.md') && lfRead(path.join(proj, 'CLAUDE.md')) === '@AGENTS.md\n', 'init puts AGENTS.md and a CLAUDE.md that loads it in the feature');
    ok(/already this SDK/.test(cli('agents', proj).stdout) && Agents.status(fs.readFileSync(A, 'utf8')) === 'current', 'agents leaves a current AGENTS.md as it is');
    fs.writeFileSync(A, lfRead(A).replace('## Workflow', '## Old workflow').replace(/\n/g, '\r\n') + '- keep the tally small\r\n');
    ok(Agents.status(fs.readFileSync(A, 'utf8')) === 'older' && /from an older SDK/.test(cli('doctor', proj).stdout), 'doctor notes an AGENTS.md from an older SDK');
    const r = cli('agents', proj);
    const now = fs.readFileSync(A, 'utf8');
    ok(r.status === 0 && /Refreshed/.test(r.stdout) && now.includes('## Workflow') && !now.includes('Old workflow') && now.endsWith(`${Agents.NOTES}\n- keep the tally small\n`), 'agents refreshes the SDK\'s part and keeps the notes below it');
    fs.writeFileSync(path.join(proj, 'CLAUDE.md'), 'My own rules.\n');
    fs.writeFileSync(A, '# Mine\n');
    const own = cli('agents', proj);
    ok(own.status !== 0 && /not one ec-feature wrote/.test(own.stderr) && fs.readFileSync(A, 'utf8') === '# Mine\n', 'agents never overwrites an AGENTS.md of the person\'s own');
    fs.unlinkSync(A);
    const back = cli('agents', proj);
    ok(back.status === 0 && /Added AGENTS\.md/.test(back.stdout) && /add a line @AGENTS\.md/.test(back.stdout) && fs.readFileSync(path.join(proj, 'CLAUDE.md'), 'utf8') === 'My own rules.\n', 'agents adds a missing AGENTS.md, and leaves the person\'s CLAUDE.md alone with a hint');
    fs.writeFileSync(path.join(proj, 'CLAUDE.md'), '@AGENTS.md\n');
    ok(cli('agents', tmp).status !== 0, 'agents runs only in a feature folder');
    const list = cli('docs');
    ok(list.status === 0 && list.stdout.includes(path.join(ROOT_SDK, 'docs', 'DESIGNING.md')) && /\bhooks\b/.test(list.stdout), 'docs lists every page and where it is');
    ok(cli('docs', 'design').stdout.includes('# Designing a feature') && cli('docs', 'FINDING_HOOKS.md', '--path').stdout.trim() === path.join(ROOT_SDK, 'docs', 'FINDING_HOOKS.md'), 'docs prints a page by its name or its file\'s name');
    ok(cli('docs', 'nope').status !== 0, 'docs refuses a page that is not there');
    const cam = cli('docs', 'cameras');
    ok(cam.status === 0 && /^\s+Cameras\r?\n\s+ec-feature docs game-map, line \d+: /m.test(cam.stdout) && cam.stdout.indexOf('Cameras') < cam.stdout.indexOf('ec-feature docs reference'), `docs lists the parts about a topic, a heading that holds it first (${cam.stdout.slice(0, 200)})`);
    ok(/Captaincy, powerplays/.test(cli('docs', 'declaration', 'computer').stdout), 'a longer form of a word finds the shorter one');
    ok(/Controller and pause menu/.test(cli('docs', 'pause', 'menu').stdout) && cli('docs', 'camera', '--path').status !== 0, 'a topic can be several words, and --path is for a page');
  }
  ok(cli('init', 'radar-ping', proj).status !== 0, 'init refuses a folder that is not empty');
  ok(cli('init', 'Bad Id').status !== 0, 'init refuses a bad id');
  // init --from an example: one with Lua and data, one made only of UI edits
  {
    const from = (id, ex) => { const d = path.join(tmp, id); return { d, r: cli('init', id, d, '--from', ex) }; };
    const bells = from('my-bells', 'boundary-bells'), accent = from('my-accent', 'pitch-report-accent');
    const f = JSON.parse(fs.readFileSync(path.join(bells.d, 'feature.json'), 'utf8')), ex = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'examples', 'boundary-bells', 'feature.json'), 'utf8'));
    ok(bells.r.status === 0 && f.id === 'my-bells' && f.name === 'My Bells' && f.author === 'Your name' && f.version === '0.1.0' && JSON.stringify(f.sounds) === JSON.stringify(ex.sounds), 'init --from keeps what the example uses, under your id, for you to put your name to');
    ok(fs.existsSync(path.join(bells.d, 'data')) && fs.existsSync(path.join(bells.d, 'types')) && fs.existsSync(path.join(bells.d, '.gitignore')) && !fs.readFileSync(path.join(bells.d, 'README.md'), 'utf8').includes('boundary-bells'), 'with its data, the template\'s editor files and your own README');
    ok(cli(findLua() ? 'test' : 'check', bells.d).status === 0, 'and it passes as it is');
    ok(accent.r.status === 0 && !fs.existsSync(path.join(accent.d, 'src')) && !fs.existsSync(path.join(accent.d, 'hooks.json')) && cli('check', accent.d).status === 0, 'an example made only of UI edits starts one');
    ok(/No example "nothing"\. There are: .*steady-hands/.test(from('my-none', 'nothing').r.stderr) && !fs.existsSync(path.join(tmp, 'my-none')) && from('my-up', '../template').r.status !== 0, 'only the SDK\'s own examples, by name');
    ok(cli('init', 'my-both', path.join(tmp, 'my-both'), '--ui', '--from', 'steady-hands').status !== 0, '--ui or --from, not both');
    // listing: the page's text from what the feature does
    const l = cli('listing', bells.d), file = fs.readFileSync(path.join(bells.d, 'dist', 'listing.txt'), 'utf8');
    ok(l.status === 0 && file.startsWith('My Bells\n\n') && file.includes('play its own sounds in matches') && file.includes('How to install:') && file.includes('releases/latest'), 'listing writes what it can do and how to install it');
    ok(/Extra Cover Mods/.test(l.stdout) && /signed \.c26pack/.test(l.stdout) && /template's author or description/.test(l.stdout), 'and tells the author the category, the file and what is unfinished');
    const Li = require('../lib/listing.js'), mk = (f2, h) => { const c = compose({ ...F, ...f2 }, h || H); return Li.listing({ manifest: c.manifest, recipe: c.recipe }); };
    ok(/does nothing in online, ranked or co-op/.test(mk({}).text) && /runs in every match/.test(mk({ runsIn: 'anywhere' }).text), 'where it runs, as it is');
    ok(/Pause > Settings > My Page:\n- Amount: how much/.test(mk({ menu: 'My Page', controls: { n: { label: 'Amount', help: 'how much', min: 0, max: 3 } } }).text), 'its settings, and the pause menu page');
    ok(mk({ name: 'x'.repeat(60) }).notes.some((x) => /title holds 50/.test(x)), 'a title GameBanana would cut is said');
  }
  ok(cli('check', proj).status === 0, 'the template passes check');
  // the starter works in the game as it is; --hooks starts from a game function to fill in
  {
    const hk = path.join(tmp, 'my-hooks'), made = cli('init', 'my-hooks', hk, '--hooks'), chk = cli('check', hk);
    const hj = JSON.parse(fs.readFileSync(path.join(proj, 'hooks.json'), 'utf8'));
    ok(!hj.hooks.length && hj.moments.length === 3 && !/placeholder|ExampleHud/.test(cli('check', proj).stdout), 'the starter names no game function that is not there');
    ok(made.status === 0 && chk.status === 0 && /hooks\.json still names sim\/hud\/example_hud\.lua, the placeholder/.test(chk.stdout), '--hooks starts from placeholders, and check says so until they are replaced');
    ok(fs.existsSync(path.join(hk, 'types')) && fs.existsSync(path.join(hk, 'AGENTS.md')) && !fs.readFileSync(path.join(hk, 'README.md'), 'utf8').includes('{{'), 'with the same editor files and instructions');
    ok(cli('init', 'my-two', path.join(tmp, 'my-two'), '--ui', '--hooks').status !== 0 && cli('init', 'my-two', path.join(tmp, 'my-two'), '--hooks', '--from', 'steady-hands').status !== 0, 'one kind of start at a time');
    if (findLua()) for (const d of [proj, hk]) ok(/[1-9]\d* passed, 0 failed/.test(cli('test', d).stdout), `the tests of ${path.basename(d)} pass as they are`);
    // imports against game/lua: a module that runs text as code
    const im = path.join(tmp, 'my-imports'); cli('init', 'my-imports', im);
    fs.writeFileSync(path.join(im, 'hooks.json'), JSON.stringify({ ...hj, imports: ['sim.good', 'sim.bad'] }));
    fs.mkdirSync(path.join(im, 'game', 'lua', 'sim', 'hud'), { recursive: true });
    fs.writeFileSync(path.join(im, 'game', 'lua', 'sim', 'hud', 'emotesdisplay_hud.lua'), 'x = 1\n');
    fs.writeFileSync(path.join(im, 'game', 'lua', 'sim', 'good.lua'), 'x = 1\n');
    fs.writeFileSync(path.join(im, 'game', 'lua', 'sim', 'bad.lua'), 'local f = loadstring(x)\n');
    const ci = cli('check', im);
    ok(ci.status !== 0 && /the game module sim\.bad uses loadstring/.test(ci.stdout) && !/sim\.good/.test(ci.stdout), `check reads an imported module where the game's files are there (${ci.stdout})`);
  }
  // with no LuaJIT (the Windows CI job) build refuses, tested just below; the pack checks need one
  const canBuild = !!findLua();
  if (canBuild) ok(cli('build', proj).status === 0, 'and builds');
  {
    const nl = spawnSync(process.execPath, [CLI, 'build', proj], { encoding: 'utf8', env: { ...process.env, EC_LUAJIT: path.resolve(tmp, 'no-luajit.exe') } });
    ok(nl.status !== 0 && /LuaJIT is needed to build/.test(nl.stderr + nl.stdout), 'with no LuaJIT, build refuses: Lua nothing compiled never goes in a pack (beta review)');
  }
  const pack = canBuild ? fs.readFileSync(path.join(proj, 'dist', 'radar-ping-0.1.0.c26pack')) : null;
  if (pack) ok(pack.includes('"unsigned": true') && pack.includes('"kind": "feature"') && pack.includes('"source"') && !pack.includes(Buffer.from([0x1b, 0x4c, 0x4a])), 'an unsigned pack carrying source, not bytecode');
  fs.writeFileSync(path.join(proj, 'src', 'feature.lua'), 'local M = {}\nfunction M.update() os.exit() end\nreturn M\n');
  const bad = cli('check', proj);
  ok(bad.status !== 0 && /feature\.lua:2: "os"/.test(bad.stdout), 'check names a forbidden call and its line');
  ok(cli('build', proj).status !== 0, 'and build refuses it');

  // ---------------------------------------------------------------- a folder someone else sent (review #2, #5, #6)
  const p3 = path.join(tmp, 'p3');
  cli('init', 'p-three', p3, '--hooks');
  fs.writeFileSync(path.join(p3, 'cover.png'), 'not a picture');
  ok(/cover\.png is not a PNG/.test(cli('check', p3).stdout), 'a cover.png that is not a PNG is refused');
  fs.rmSync(path.join(p3, 'cover.png'));
  const secret = path.join(tmp, 'secret.txt');
  fs.writeFileSync(secret, 'private');
  let linked = false;
  try { fs.symlinkSync(secret, path.join(p3, 'cover.png')); linked = true; } catch { /* symlinks need a privilege on Windows */ }
  if (linked) {
    ok(/plain file, not a link/.test(cli('check', p3).stdout) && cli('build', p3).status !== 0, 'a cover.png linking outside the folder is refused, not packed');
    fs.rmSync(path.join(p3, 'cover.png'));
  } else console.log('  (symlinks not available here: link checks skipped)');
  const fj = path.join(p3, 'feature.json');
  const goodJson = fs.readFileSync(fj, 'utf8');
  fs.writeFileSync(fj, `﻿${goodJson}`);
  ok(cli('check', p3).status === 0, 'a feature.json saved with a byte-order mark is read');
  fs.writeFileSync(fj, 'null');
  const nul = cli('check', p3);
  ok(nul.status !== 0 && /must be a JSON object/.test(nul.stdout) && !/TypeError/.test(nul.stderr), 'a feature.json of null is a problem, not a crash');
  fs.writeFileSync(fj, goodJson);
  ok(cli('init', 'trail-', path.join(tmp, 'p4'), '--hooks').status === 0, 'init accepts an id ending in "-"');
  ok(cli().status !== 0, 'no command at all exits non-zero, with the help');

  // ---------------------------------------------------------------- submit (signing request)
  const S = require('../lib/submit.js');
  ok(S.parseRemote('https://github.com/me/my-thing.git') === 'me/my-thing' && S.parseRemote('git@github.com:me/my.thing') === 'me/my.thing'
    && S.parseRemote('https://token@github.com/me/x/') === 'me/x' && S.parseRemote('ssh://git@github.com/me/x.git') === 'me/x', 'a GitHub remote gives owner/name');
  ok(S.parseRemote('https://gitlab.com/me/x') === null && S.parseRemote('https://github.com/me/x/y') === null && S.parseRemote('https://github.com.evil/me/x') === null, 'anything else is not GitHub');
  const SF = { repository: 'me/my-thing', commit: 'a'.repeat(40), folder: '', feature: 'my-thing', version: '1.2.0' };
  const CK = { summary: 'passed (1 hook(s) in a/b.lua)', lua: 'LuaJIT 2.1.0-beta3', notes: ['src/feature.lua:3: a | b'] };
  const B = S.body(SF, { checks: CK });
  ok(B.includes('| 📦 **Repository** | [me/my-thing](https://github.com/me/my-thing) |') && B.includes(`| 🔖 **Commit** | \`${SF.commit}\` · [view](https://github.com/me/my-thing/commit/${SF.commit}) |`)
    && B.includes('| 🆔 **Feature id** | `my-thing` |') && B.includes('| 🏷️ **Version** | `1.2.0` |') && !B.includes('Feature folder'), 'the request is a table, the commit a link, no folder row without a folder');
  ok(B.includes('| ✅ | Tests | passed with LuaJIT 2.1.0-beta3 |') && B.includes('| 👀 | For a closer look | src/feature.lua:3: a \\| b |'), 'the checks are a table too, a pipe kept inside its cell');
  const RF = S.readFields(S.body({ ...SF, folder: 'feat' }, { checks: CK }));
  ok(RF.repository === 'me/my-thing' && RF.commit === SF.commit && RF.folder === 'feat' && RF.feature === 'my-thing' && RF.version === '1.2.0', 'the table reads back');
  const FORM = `### Repository\n\nme/my-thing\n\n### Commit\n\n${SF.commit}\n\n### Feature folder\n\n_No response_\n\n### Feature id\n\nmy-thing\n\n### Version\n\n1.2.0`;
  ok(S.readFields(FORM).folder === '' && S.readFields(FORM).commit === SF.commit, 'and so does the issue form\'s');
  ok(S.sameRequest(B, SF) && S.sameRequest(FORM, SF) && !S.sameRequest(B, { ...SF, feature: 'other' }) && S.sameRequest(S.body({ ...SF, commit: 'b'.repeat(40) }, { update: true }), SF), 'a new commit of the same feature is the same request');
  const form = new URL(S.formUrl({ ...SF, folder: 'feat' }, 'My thing'));
  ok(form.origin === 'https://github.com' && form.pathname === '/me/my-thing/issues/new' && form.searchParams.get('title') === 'Signing request: My thing 1.2.0'
    && S.readFields(form.searchParams.get('body')).commit === SF.commit && S.readFields(form.searchParams.get('body')).folder === 'feat', 'without gh: a new issue in your own repository, filled in');

  // locate(): a real git repository in a temp folder.
  const hasGit = spawnSync('git', ['--version']).status === 0;
  if (hasGit) {
    const repo = path.join(tmp, 'sub-repo'), feat = path.join(repo, 'features', 'my-thing');
    fs.mkdirSync(feat, { recursive: true });
    const g = (...a) => spawnSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' });
    g('init', '-q'); fs.writeFileSync(path.join(feat, 'feature.json'), '{}');
    const git = (args) => { const x = spawnSync('git', args, { encoding: 'utf8' }); return { ok: x.status === 0, stdout: x.stdout || '', stderr: x.stderr || '' }; };
    const rel = (root, d) => path.relative(fs.realpathSync.native(root), fs.realpathSync.native(d)).split(path.sep).join('/');
    const refusal = (fn) => { try { fn(); return ''; } catch (e) { return e instanceof S.SubmitError ? e.message : `other: ${e.message}`; } };
    const first = refusal(() => S.locate(feat, git, rel));
    ok(/no commit yet|Commit your changes/.test(first), `nothing committed: not submitted (${first})`);
    g('add', '.'); g('commit', '-qm', 'one');
    ok(/origin is not on GitHub/.test(refusal(() => S.locate(feat, git, rel))), 'no GitHub origin: not submitted');
    g('remote', 'add', 'origin', 'https://github.com/me/my-thing.git');
    ok(/not pushed yet/.test(refusal(() => S.locate(feat, git, rel))), 'a commit not pushed: not submitted');
    const head = g('rev-parse', 'HEAD').stdout.trim();
    g('update-ref', 'refs/remotes/origin/main', head);
    const at = S.locate(feat, git, rel);
    ok(at.repository === 'me/my-thing' && at.commit === head && at.folder === 'features/my-thing', 'committed and pushed: repository, commit and folder');
    g('config', 'filter.lfs.clean', 'git-lfs clean -- %f'); g('config', 'filter.lfs.process', 'git-lfs filter-process');
    ok(S.locate(feat, git, rel).commit === head, 'Git LFS\'s own filters are fine');
    const mark = path.join(tmp, 'filter-ran');
    g('config', 'filter.x.clean', `echo ran > "${mark.replace(/\\/g, '/')}"`);
    fs.writeFileSync(path.join(repo, '.git', 'info', 'attributes'), '* filter=x\n');
    fs.utimesSync(path.join(feat, 'feature.json'), new Date(), new Date(Date.now() + 5000));
    ok(/run a program on its files/.test(refusal(() => S.locate(feat, git, rel))) && !fs.existsSync(mark), 'a program the folder\'s own git settings name is refused, never run');
    g('config', '--unset', 'filter.x.clean'); fs.rmSync(path.join(repo, '.git', 'info', 'attributes'));
    fs.writeFileSync(path.join(feat, 'feature.json'), '{"x":1}');
    ok(/Commit your changes/.test(refusal(() => S.locate(feat, git, rel))), 'a change not committed: not submitted');
  }

  // send(): gh stand-in. Everything happens in the feature's own repository.
  const ghCalls = [];
  const fakeGh = (answers) => (args) => { ghCalls.push(args); const k = Object.keys(answers).find((p) => args.join(' ').startsWith(p)); const v = k ? answers[k] : { ok: false, stderr: 'HTTP 404' }; return { ok: true, stdout: '', stderr: '', ...v }; };
  const sayNothing = () => {};
  const PERM = 'api repos/me/my-thing/collaborators/officialasit/permission', PUT = 'api -X PUT repos/me/my-thing/collaborators/officialasit', NEW = 'api repos/me/my-thing/issues -f';
  const hub = (info = {}, more = {}) => fakeGh({ ...more, 'api user': { stdout: 'me\n' }, [`api repos/me/my-thing/commits/${SF.commit}`]: { stdout: `${SF.commit}\n` },
    [PERM]: more[PERM] || { ok: false }, 'api repos/me/my-thing/invitations': more['api repos/me/my-thing/invitations'] || { stdout: '' }, [PUT]: more[PUT] || {},
    'api repos/me/my-thing/issues?state=open&creator=me': more.open || { stdout: '[]' }, [NEW]: { stdout: '12\n' },
    'api repos/me/my-thing': { stdout: JSON.stringify({ full_name: 'me/my-thing', private: true, has_issues: true, archived: false, ...info }) } });
  const sent = (gh, o = {}) => { ghCalls.length = 0; try { return S.send(o.f || SF, 'My thing', { checks: null, say: sayNothing, gh, ...o }); } catch (e) { return { refused: e instanceof S.SubmitError ? e.message : `other: ${e.stack}` }; } };
  const wrote = () => ghCalls.filter((a) => a.includes('-X') || a.includes('-f')).map((a) => a.join(' '));
  ok(sent(() => ({ ok: false, missing: true, stdout: '', stderr: '' })).manual.startsWith('https://github.com/me/my-thing/issues/new?'), 'no gh: the link to your own repository instead');

  const told = [];
  const made = sent(hub(), { checks: CK, say: (t) => told.push(t) });
  ok(made.url === 'https://github.com/me/my-thing/issues/12' && made.invited && !made.updated, 'with gh: invites the maintainer and opens the request in your own repository');
  ok(wrote().some((c) => c.startsWith(PUT) && c.includes('permission=push')) && /also allows writing; nothing else is ever changed/.test(told.join(' ')), 'the invitation is for a release to come back, and says what it allows');
  const create = ghCalls.find((a) => a[1] === 'repos/me/my-thing/issues');
  ok(create.includes('title=Signing request: My thing 1.2.0') && create.includes(`body=${S.body(SF, { checks: CK })}`) && !create.some((x) => /^(-F|labels.*)$/.test(x)), 'title and body as plain fields (never gh\'s -F file reading)');
  ok(!ghCalls.some((a) => a.join(' ').includes('extracover-sdk')), 'nothing about your mod reaches the public SDK repository');

  const pub = sent(hub({ private: false }));
  ok(/me\/my-thing is public: anyone could take your signed build/.test(pub.refused) && /--public/.test(pub.refused) && !wrote().length, 'a public repository stops it, before anything is written');
  ok(sent(hub({ private: false }), { allowPublic: true }).url.endsWith('/12'), '--public goes on anyway');
  ok(/Issues are switched off/.test(sent(hub({ has_issues: false })).refused) && !wrote().length && /archived/.test(sent(hub({ archived: true })).refused) && !wrote().length, 'issues switched off, or an archived repository: said, with where to change it');
  ok(/does not show me\/my-thing to me/.test(sent(fakeGh({ 'api user': { stdout: 'me\n' } })).refused), 'a repository this login cannot see is said');
  const has = sent(hub({}, { [PERM]: { stdout: 'write\n' } }));
  ok(!has.invited && !ghCalls.some((a) => a.includes('PUT')), 'someone who can write already is not invited again');
  ok(sent(hub({}, { [PERM]: { stdout: 'read\n' } })).invited, 'read access from an older SDK is raised: a build could not come back with it');
  sent(hub({}, { 'api repos/me/my-thing/invitations': { stdout: '55\nnot-a-number\n' } }));
  ok(wrote()[0] === 'api -X DELETE repos/me/my-thing/invitations/55 --silent' && wrote()[1].startsWith(PUT) && wrote().length === 3, 'an invitation that ran out is replaced');
  ok(/Could not invite officialasit/.test(sent(hub({}, { [PUT]: { ok: false, stderr: 'HTTP 403' } })).refused) && !ghCalls.some((a) => a[1] === 'repos/me/my-thing/issues'), 'no invitation, no request');
  ok(sent(hub({ full_name: 'me/new-name' }, { 'api repos/me/new-name/commits': { stdout: `${SF.commit}\n` }, 'api repos/me/new-name/collaborators': { stdout: 'write' }, 'api repos/me/new-name/issues?': { stdout: '[]' }, 'api repos/me/new-name/issues -f': { stdout: '3' } })).url === 'https://github.com/me/new-name/issues/3', 'a repository renamed since you cloned it goes by its name now');
  const again = sent(hub({}, { open: { stdout: JSON.stringify([{ number: 9, title: 'Signing request: other', body: S.body({ ...SF, feature: 'other' }) }, { number: 12, title: 'Signing request: My thing 1.2.0', body: B }]) }, 'api repos/me/my-thing/issues/12/comments': { stdout: 'x' } }));
  ok(again.updated && again.url.endsWith('/issues/12'), 'a new commit goes on the open request as a comment');
  ok(/GitHub has no commit/.test(sent(hub(), { f: { ...SF, commit: 'c'.repeat(40) } }).refused) && !wrote().length, 'a commit GitHub does not have is not submitted');

  // review: the modder's own answers (review.json), optional
  {
    const SR = require('../lib/self-review.js'), Review = require('../lib/commands/review.js');
    const pr = path.join(tmp, 'p-review'), file = path.join(pr, 'review.json');
    ok(cli('init', 'p-review', pr).status === 0, 'a starter to review');
    ok(cli('review', pr, '--check').status === 1 && !fs.existsSync(file), '--check without one says so, and writes nothing');
    const w = cli('review', pr);
    const doc = () => JSON.parse(fs.readFileSync(file, 'utf8')), save = (d) => fs.writeFileSync(file, JSON.stringify(d));
    ok(w.status === 0 && ['sees', 'play', 'keeps', 'missing', 'unsaid', 'uses-moments', 'uses-overlay'].every((id) => doc().answers.some((a) => a.id === id && a.question && a.answer === '')), `it asks what every mod is asked, and about the parts this one uses (${w.stderr})`);
    ok(/no answer yet: sees/.test(cli('review', pr, '--check').stdout), '--check names what is not answered');
    const done = () => { const d = doc(); d.summary = 'Shows | a line.'; d.answers.forEach((a) => { a.answer = `Yes, *${a.id}* @someone.`; a.where = ['src/feature.lua:1']; }); d.unsure = [{ text: 'Replays.' }]; save(d); };
    done();
    ok(cli('review', pr, '--check').status === 0 && /Nothing to do/.test(cli('review', pr).stdout), 'finished: --check agrees, and review leaves it alone');
    save({ ...doc(), verdict: 'approve' });
    ok(/"verdict" does not belong here/.test(cli('review', pr, '--check').stdout), 'a verdict is refused');
    cli('review', pr);
    ok(!('verdict' in doc()) && doc().answers.every((a) => a.answer), 'and review takes it out, keeping the answers');
    fs.appendFileSync(path.join(pr, 'src', 'feature.lua'), '\n-- changed\n');
    ok(/code changed/.test(cli('review', pr, '--check').stderr), 'after a change to the code the answers are old');
    ok(/kept. Read each one again/.test(cli('review', pr).stdout) && cli('review', pr, '--check').status === 0, 'review brings them up to date and asks for another read');
    const { inspect } = require('../lib/cli/feature.js');
    const st = Review.stateOf(inspect(pr)), t = S.body(SF, { checks: CK, review: st.review });
    ok(st.state === 'ok' && /### 📝 In the modder's own words\n\nShows \\\| a line\.\n\n\| Question \| Answer \| Where \|/.test(t) && t.includes('| Not sure about | Replays. |') && !/@someone/.test(t) && !/Yes, \*/.test(t), 'submit sends them as a table, their words kept plain');
    const rf = S.readFields(t);
    ok(rf.commit === SF.commit && rf.repository === 'me/my-thing' && rf.feature === 'my-thing', 'and the request still reads the same');
    const long = { summary: 's', answers: Array(40).fill({ question: 'q'.repeat(700), answer: '|'.repeat(1200), where: [] }), unsure: [] };
    ok(S.body(SF, { review: long }).length < 60000 && /more in review\.json/.test(S.body(SF, { review: long })), 'a very long one is cut to what GitHub takes');
    fs.writeFileSync(file, '{');
    ok(cli('review', pr).status === 1 && fs.readFileSync(file, 'utf8') === '{', 'one that is not JSON is never written over');
    const outside = path.join(tmp, 'outside.json'); fs.writeFileSync(outside, '{}'); fs.rmSync(file);
    let linked = true; try { fs.symlinkSync(outside, file); } catch { linked = false; }
    if (linked) { ok(cli('review', pr).status !== 0 && fs.readFileSync(outside, 'utf8') === '{}', 'a link is never written through'); fs.rmSync(file); }
    ok(!/review\.json/.test(JSON.stringify(cli('build', pr))) && SR.covers('review.json') === false, 'it is no part of the pack');
    const cwd = spawnSync(process.execPath, [CLI, 'check', '--json'], { encoding: 'utf8', cwd: pr });
    ok(JSON.parse(cwd.stdout).ok === true, 'check --json works in the feature folder without naming it');
  }

  // ---------------------------------------------------------------- Lua (tests run)
  const lua = findLua();
  if (!lua) console.log('  (LuaJIT not found: test runner checks skipped)');
  else {
    const p2 = path.join(tmp, 'p2');
    cli('init', 'p-two', p2, '--hooks');
    const run = cli('test', p2);
    ok(run.status === 0 && /3 passed, 0 failed/.test(run.stdout), 'the template\'s tests pass');
    // as Extra Cover runs a feature (beta review): its functions read raw, a reset before each call of a
    // prefix hook marked reset, and no game write before an allowed match
    {
      const pr = path.join(tmp, 'p-raw');
      cli('init', 'p-raw', pr, '--hooks');
      fs.writeFileSync(path.join(pr, 'hooks.json'), JSON.stringify({ file: 'sim/hud/x.lua', writes: ['speed'],
        hooks: [{ target: 'X.say', when: 'before', call: 'prefix', event: 'say', reset: true }] }));
      fs.writeFileSync(path.join(pr, 'src', 'feature.lua'), [
        'local M = { resets = 0 }',
        'function M.setup(ctx) M.ctx = ctx end',
        'function M.reset() M.resets = M.resets + 1 end',
        'function M.prefix(name, obj) M.wrote = M.ctx.game.set(obj, "speed", 3) end',
        'return setmetatable(M, { __index = function(_, k) error("no field " .. tostring(k)) end })'].join('\n'));
      fs.writeFileSync(path.join(pr, 'test', 'feature_test.lua'), [
        'test("as in the game", function()',
        '  local f = load_feature()',
        '  local m = f.module',
        '  f.prefix("say", {}) f.prefix("say", {}) f.prefix("say", {})',
        '  expect_eq(rawget(m, "resets"), 3, "a reset before each call")',
        '  expect_eq(rawget(m, "wrote"), true)',
        '  f.match{ offline = false } f.prefix("say", {})',
        '  expect_eq(f.errors(), 0)',
        'end)'].join('\n'));
      for (const t of fs.readdirSync(path.join(pr, 'test'))) if (t !== 'feature_test.lua') fs.rmSync(path.join(pr, 'test', t), { force: true });
      const rr = cli('test', pr);
      ok(rr.status === 0 && /1 passed, 0 failed/.test(rr.stdout), `the test game runs a feature as Extra Cover does: raw reads, a reset before each prefix marked reset (${rr.stdout.slice(-400)} ${rr.stderr.slice(-300)})`);
    }
    const { luaVersion } = require('../lib/lua.js');
    const v = luaVersion(lua);
    // LuaJIT finds jit/ beside the program (some builds keep it there, not in lua/jit/)
    const { runLua } = require('../lib/lua.js');
    const lp = runLua(lua, ['-e', 'io.write(package.path)']);
    ok(lp.status === 0 && lp.stdout.toLowerCase().startsWith(path.join(path.dirname(path.resolve(lua)), '?.lua').toLowerCase()), `the program's own folder is first on LUA_PATH (${lp.stdout.slice(0, 80)})`);
    const own = runLua(lua, ['-e', 'io.write(package.path)'], { env: { LUA_PATH: 'mine/?.lua' } });
    ok(own.stdout === 'mine/?.lua', 'a LUA_PATH the caller sets wins');
    // ctx.store in tests
    const p8 = path.join(tmp, 'p8');
    cli('init', 'p-eight', p8, '--hooks');
    const fj = JSON.parse(fs.readFileSync(path.join(p8, 'feature.json'), 'utf8'));
    fs.writeFileSync(path.join(p8, 'feature.json'), JSON.stringify({ ...fj, store: true }));
    fs.writeFileSync(path.join(p8, 'src', 'feature.lua'), 'local M = {}\nlocal store\nfunction M.setup(ctx) store = ctx.store end\nfunction M.update() store.set("runs", (store.get("runs") or 0) + 1) end\nfunction M.tryBad() return store.set("t", {}), store.set("x", string.rep("y", 300)) end\nreturn M\n');
    fs.writeFileSync(path.join(p8, 'test', 'feature_test.lua'), 'test("counts across sessions", function()\n  local f = load_feature{ store = { runs = 3 } }\n  f.update(0)\n  expect_eq(f.stored().runs, 4)\n  local a, b = f.module.tryBad()\n  expect_eq(a, false) expect_eq(b, false)\nend)\n');
    const stt = cli('test', p8);
    ok(stt.status === 0 && /1 passed, 0 failed/.test(stt.stdout), `ctx.store in tests, with Extra Cover's limits (${stt.stdout.trim().split('\n').slice(-2).join(' | ')} ${stt.stderr})`);
    const sub = cli('submit', p8);
    ok(sub.status !== 0 && /game pull/.test(sub.stderr), `submit asks for a check against the game's files first (${sub.stderr.trim().split('\n').pop()})`);
    const ck8 = cli('check', p8).stdout.split('For the signing review')[0].trim().split('\n');
    ok(/^OK: /.test(ck8[ck8.length - 1]) || ck8.some((l) => /^OK: /.test(l)) && !ck8.slice(ck8.findIndex((l) => /^OK: /.test(l)) + 1).some((l) => /^\s+- /.test(l)), 'check prints OK after what it found, never before a problem');

    // the time limit in tests: a runaway call is stopped (no hung test run), and
    // the feature is off for the rest of the test, as in the game
    const pT = path.join(tmp, 'pT');
    cli('init', 'p-time', pT, '--hooks');
    fs.writeFileSync(path.join(pT, 'src', 'feature.lua'), 'local M = { calls = 0 }\nfunction M.update() M.calls = M.calls + 1 if M.spin then while true do pcall(function() while true do end end) end end end\nreturn M\n');
    fs.writeFileSync(path.join(pT, 'test', 'feature_test.lua'), 'test("a runaway loop is stopped", function()\n  local f = load_feature{}\n  f.update(0)\n  f.module.spin = true\n  f.update(0)\n  f.update(0)\n  expect_eq(f.errors(), 1)\n  f.reset()\n  f.update(0)\n  expect_eq(f.module.calls, 2, "no call after the stop, a reset included")\n  expect(f.stopped() and f.stopped():find("update took"), tostring(f.stopped()))\n  expect(f.off(), "still off")\nend)\n');
    const tStart = Date.now();
    const tt = cli('test', pT);
    ok(tt.status === 0 && /1 passed, 0 failed/.test(tt.stdout) && Date.now() - tStart < 10000, `a runaway call is stopped in tests, as Extra Cover stops it (${tt.stdout.trim().split('\n').slice(-2).join(' | ')} ${tt.stderr})`);
    // Extra Cover's rules in tests: 25 errors switch off until a reset, a hook
    // with reset resets first, out of an offline match only runsIn "anywhere"
    // hooks reach the feature and a reset waits, ctx.offline needs a plain mode
    const pM = path.join(tmp, 'pM');
    cli('init', 'p-match', pM, '--hooks');
    const hjM = JSON.parse(fs.readFileSync(path.join(pM, 'hooks.json'), 'utf8'));
    hjM.hooks.push({ target: 'ExampleHud.update', when: 'before', call: 'event', event: 'menu', runsIn: 'anywhere' });
    hjM.hooks.push({ target: 'ExampleHud.startMatch', when: 'after', call: 'event', event: 'flaky', optional: true });
    fs.writeFileSync(path.join(pM, 'hooks.json'), JSON.stringify(hjM));
    fs.writeFileSync(path.join(pM, 'src', 'feature.lua'), 'local M = { seen = {}, ups = 0 }\nlocal function note(s) M.seen[#M.seen + 1] = s end\nfunction M.update() M.ups = M.ups + 1 if M.boom then error("boom") end note("update") end\nfunction M.reset() note("reset") end\nfunction M.onEvent(e) if e == "flaky" then error("flaky") end note(e) end\nreturn M\n');
    fs.writeFileSync(path.join(pM, 'test', 'feature_test.lua'), [
      'test("a hook with reset resets first", function()',
      '  local f = load_feature{}',
      '  f.event("matchStart")',
      '  expect_eq(table.concat(f.module.seen, ","), "reset,matchStart")',
      'end)',
      'test("out of an offline match", function()',
      '  local f = load_feature{}',
      '  f.match{ offline = false }',
      '  f.update(0) f.event("menu") f.event("matchStart")',
      '  f.match{ offline = true }',
      '  f.update(0)',
      '  expect_eq(table.concat(f.module.seen, ","), "menu,reset,update")',
      'end)',
      'test("25 errors switch off until a reset", function()',
      '  local f = load_feature{}',
      '  f.module.boom = true',
      '  for _ = 1, 30 do f.update(0) end',
      '  expect_eq(f.module.ups, 25) expect_eq(f.errors(), 25) expect(f.off())',
      '  f.module.boom = false',
      '  f.reset() f.update(0)',
      '  expect(not f.off()) expect_eq(f.errors(), 0) expect_eq(f.module.ups, 26) expect_eq(f.stopped(), nil)',
      'end)',
      'test("an optional hook\'s errors switch off only that hook", function()',
      '  local f = load_feature{}',
      '  for _ = 1, 30 do f.event("flaky") end',
      '  expect(f.off("event", "flaky")) expect(not f.off()) expect_eq(f.errors(), 0)',
      '  f.update(0) expect_eq(f.module.ups, 1)',
      '  f.reset() expect(not f.off("event", "flaky"))',
      'end)',
      'test("ctx.offline needs a plain offline mode", function()',
      '  local o = load_feature{}.ctx.offline',
      '  expect_eq(o({}), false) expect_eq(o(nil), false) expect_eq(o({ gameMode = "Career" }), true)',
      '  expect_eq(o({ gameMode = "Career", rankedMatch = true }), false) expect_eq(o({ gameMode = "Online" }), false)',
      'end)',
    ].join('\n') + '\n');
    const tM = cli('test', pM);
    ok(tM.status === 0 && /5 passed, 0 failed/.test(tM.stdout), `tests follow Extra Cover's switch-off, reset, match and offline rules (${tM.stdout.trim().split('\n').slice(-5).join(' | ')} ${tM.stderr})`);
    const fjT = JSON.parse(fs.readFileSync(path.join(pT, 'feature.json'), 'utf8'));
    fs.writeFileSync(path.join(pT, 'feature.json'), JSON.stringify({ ...fjT, fast: true }));
    const ckT = cli('check', pT);
    ok(ckT.status === 0 && /fast\. The review checks: every loop is bounded/.test(ckT.stdout), `"fast": true is accepted, with a note for the review (${ckT.stdout.trim().split('\n').slice(-3).join(' | ')})`);
    fs.writeFileSync(path.join(pT, 'feature.json'), JSON.stringify({ ...fjT, fast: 'yes' }));
    const badT = cli('check', pT);
    ok(/fast: true or false/.test(badT.stdout + badT.stderr), 'fast is true or false');

    // ctx.sound in tests: play, stop (only its own), isPlaying (the game's too), a reset stops its sounds
    const pS = path.join(tmp, 'pS');
    cli('init', 'p-snd', pS, '--hooks');
    const fjS = JSON.parse(fs.readFileSync(path.join(pS, 'feature.json'), 'utf8'));
    fs.writeFileSync(path.join(pS, 'feature.json'), JSON.stringify({ ...fjS, sound: true }));
    fs.writeFileSync(path.join(pS, 'src', 'feature.lua'), 'local M = {}\nlocal s\nfunction M.setup(ctx) s = ctx.sound end\nfunction M.api() return s end\nreturn M\n');
    fs.writeFileSync(path.join(pS, 'test', 'feature_test.lua'), [
      'test("sounds", function()',
      '  local f = load_feature{}',
      '  local s = f.module.api()',
      '  expect(s.play("Crowd")) expect(s.play("Whoosh"))',
      '  expect_eq(table.concat(f.playing(), ","), "Crowd,Whoosh")',
      '  expect(s.isPlaying("Crowd"))',
      '  expect(s.stop("Crowd", 1))',
      '  expect_eq(s.isPlaying("Crowd"), false)',
      '  f.gameSound("Crowd", true)',
      '  expect(s.isPlaying("Crowd"), "the game\'s own copy counts")',
      '  f.finishSound("Whoosh")',
      '  expect_eq(#f.playing(), 0)',
      '  s.play("Whoosh") f.reset()',
      '  expect_eq(#f.playing(), 0, "a reset stops what the feature plays")',
      '  expect_eq(s.stop("os.exit()"), false)',
      '  expect_eq(table.concat(f.stops(), ","), "Crowd")',
      'end)',
    ].join('\n'));
    const ts = cli('test', pS);
    ok(ts.status === 0 && /1 passed, 0 failed/.test(ts.stdout), `ctx.sound play, stop and isPlaying in tests (${ts.stdout.trim().split('\n').slice(-2).join(' | ')} ${ts.stderr})`);

    // own sounds: a WAV in data/, named in feature.json sounds, played by its name
    const pO = path.join(tmp, 'pO');
    cli('init', 'p-own', pO, '--hooks');
    fs.mkdirSync(path.join(pO, 'data'), { recursive: true });
    const tone = (() => { const rate = 22050, frames = 2205, d = Buffer.alloc(frames * 2); for (let i = 0; i < frames; i++) d.writeInt16LE(Math.round(8000 * Math.sin(i / 5)), i * 2);
      const h = Buffer.alloc(44); h.write('RIFF', 0); h.writeUInt32LE(36 + d.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
      h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(d.length, 40); return Buffer.concat([h, d]); })();
    fs.writeFileSync(path.join(pO, 'data', 'whoosh.wav'), tone);
    const fjO = JSON.parse(fs.readFileSync(path.join(pO, 'feature.json'), 'utf8'));
    fs.writeFileSync(path.join(pO, 'feature.json'), JSON.stringify({ ...fjO, sounds: { whoosh: 'whoosh.wav' } }));
    fs.writeFileSync(path.join(pO, 'src', 'feature.lua'), 'local M = {}\nlocal s\nfunction M.setup(ctx) s = ctx.sound end\nfunction M.api() return s end\nreturn M\n');
    fs.writeFileSync(path.join(pO, 'test', 'feature_test.lua'), 'test("own sound", function()\n  local f = load_feature{}\n  local s = f.module.api()\n  expect(s.play("whoosh"))\n  expect_eq(f.sounds()[1], "whoosh")\n  local okGame, why = s.play("Select")\n  expect_eq(okGame, false) expect(why:find("not one of this feature"))\nend)\n');
    const to = cli('test', pO);
    ok(to.status === 0 && /1 passed, 0 failed/.test(to.stdout), `own sounds play by name in tests; the game's names need "sound": true (${to.stdout.trim().split('\n').slice(-2).join(' | ')} ${to.stderr})`);
    const co = cli('check', pO);
    ok(co.status === 0 && /sounds: whoosh: own sounds.*The review checks: listen to every sound/.test(co.stdout), `check accepts the WAV and notes it for the review (${co.stdout.trim().split('\n').slice(-3).join(' | ')})`);
    // as many as 32, past 1 MB; their WAVs are not in ctx.data; 60 s together at most
    const many = Object.fromEntries(Array.from({ length: 32 }, (_, i) => [`s${i}`, `s${i}.wav`]));
    for (const f of Object.values(many)) fs.writeFileSync(path.join(pO, 'data', f), tone);
    const second = Buffer.alloc(44 + 24 * 88200); tone.copy(second, 0, 0, 44); second.writeUInt32LE(second.length - 8, 4); second.writeUInt32LE(44100, 24); second.writeUInt32LE(88200, 28); second.writeUInt32LE(second.length - 44, 40);
    fs.writeFileSync(path.join(pO, 'data', 's0.wav'), second);
    const setSounds = (sounds) => fs.writeFileSync(path.join(pO, 'feature.json'), JSON.stringify({ ...fjO, sounds }));
    fs.rmSync(path.join(pO, 'data', 'whoosh.wav'));
    setSounds(many);
    const cm = cli('check', pO);
    ok(cm.status === 0, `check accepts 32 sounds, one of them 2 MB (${(cm.stdout + cm.stderr).trim().split('\n').slice(-3).join(' | ')})`);
    fs.writeFileSync(path.join(pO, 'data', 's1.wav'), second); fs.writeFileSync(path.join(pO, 'data', 's2.wav'), second);
    const cl = cli('check', pO);
    ok(cl.status !== 0 && /sounds: \d+ s together: at most 60 s for one feature/.test(cl.stdout + cl.stderr), 'and refuses over a minute of them together');
    for (const f of Object.values(many)) fs.rmSync(path.join(pO, 'data', f));
    setSounds({ whoosh: 'whoosh.wav' });
    fs.writeFileSync(path.join(pO, 'data', 'whoosh.wav'), 'not a wav');
    const cb = cli('check', pO);
    ok(cb.status !== 0 && /data\/whoosh\.wav: cannot be used as a sound: it is not a WAV file/.test(cb.stdout + cb.stderr), 'check refuses a WAV Extra Cover could not use');

    // moreSounds: 150 of them, 300 s; soundVolume: play at a volume, anyPlaying
    const put = (extra) => fs.writeFileSync(path.join(pO, 'feature.json'), JSON.stringify({ ...fjO, ...extra }));
    const lots = Object.fromEntries(Array.from({ length: 150 }, (_, i) => [`s${i}`, `s${i}.wav`]));
    fs.rmSync(path.join(pO, 'data', 'whoosh.wav'));
    for (const f of Object.values(lots)) fs.writeFileSync(path.join(pO, 'data', f), f === 's0.wav' || f === 's1.wav' || f === 's2.wav' ? second : tone);
    put({ sounds: lots, moreSounds: true, soundVolume: true });
    fs.writeFileSync(path.join(pO, 'test', 'feature_test.lua'), 'test("volume", function()\n  local f = load_feature{}\n  local s = f.module.api()\n  expect_eq(s.anyPlaying(), false)\n  expect(s.play("s149", { volume = 0.5 })) expect(s.play("s3"))\n  expect_eq(f.volumes()[1], 0.5) expect_eq(f.volumes()[2], 1)\n  expect(s.anyPlaying())\n  s.stop("s149") s.stop("s3") expect_eq(s.anyPlaying(), false)\n  local yes, why = s.play("s1", { volume = 2 })\n  expect_eq(yes, false) expect(why:find("up to 1", 1, true))\nend)\n');
    const tv = cli('test', pO), cv = cli('check', pO);
    ok(tv.status === 0 && /1 passed, 0 failed/.test(tv.stdout), `a volume and anyPlaying in tests (${tv.stdout.trim().split('\n').slice(-3).join(' | ')} ${tv.stderr})`);
    ok(cv.status === 0, `check accepts 150 sounds, 87 s together, with moreSounds (${(cv.stdout + cv.stderr).trim().split('\n').slice(-3).join(' | ')})`);
    put({ sounds: lots });
    const cw = cli('check', pO);
    ok(cw.status !== 0 && /moreSounds/.test(cw.stdout + cw.stderr), 'without it, it says how to have more');
    put({ moreSounds: true });
    ok(cli('check', pO).status !== 0, 'moreSounds needs sounds');
    for (const f of Object.values(lots)) fs.rmSync(path.join(pO, 'data', f));

    // own pictures in the game's format: checked, drawn by name in tests and in the preview, and a pack of its own format when large
    {
      const M = require('./make-glb.js'), pT = path.join(tmp, 'pTex');
      cli('init', 'p-tex', pT, '--hooks');
      fs.mkdirSync(path.join(pT, 'data'), { recursive: true });
      const fjT = JSON.parse(fs.readFileSync(path.join(pT, 'feature.json'), 'utf8')), set = (v) => fs.writeFileSync(path.join(pT, 'feature.json'), JSON.stringify({ ...fjT, overlay: true, overlayImages: true, ...v }));
      const pics = Object.fromEntries(Array.from({ length: 70 }, (_, i) => [`face_${i}`, `f${i}.png`])), small = M.png(6, 5, () => [200, 40, 0, 255]);
      for (const f of Object.values(pics)) fs.writeFileSync(path.join(pT, 'data', f), small);
      fs.writeFileSync(path.join(pT, 'data', 'f0.png'), M.png(700, 900, (x) => [x & 255, 0, 0, 255]));
      set({ textures: pics });
      fs.writeFileSync(path.join(pT, 'src', 'feature.lua'), 'local M = { n = 0 }\nlocal t, d\nfunction M.setup(ctx) t, d = ctx.textures, ctx.data end\nfunction M.api() return t, d end\nfunction M.draw(c)\n  M.n = 0\n  for i = 0, 59 do if c.image("face_" .. i, 20 * i, 100, 64, 64) then M.n = M.n + 1 end end\nend\nreturn M\n');
      fs.writeFileSync(path.join(pT, 'test', 'feature_test.lua'), 'test("own pictures", function()\n  local f = load_feature{}\n  local t = f.module.api()\n  expect_eq(t.path("face_0"), "ectextures/p-tex/face_0.texture")\n  local p, why = t.path("nope")\n  expect_eq(p, nil) expect(why:find("not one of", 1, true))\n  f.draw(0.016)\n  expect_eq(f.module.n, 48)\nend)\n');
      const tt = cli('test', pT), ct = cli('check', pT), pv = cli('preview', pT);
      ok(tt.status === 0 && /1 passed, 0 failed/.test(tt.stdout), `textures.path and 48 drawn in tests (${tt.stdout.trim().split('\n').slice(-3).join(' | ')} ${tt.stderr})`);
      ok(ct.status === 0 && /its own pictures: face_0/.test(ct.stdout), `check accepts 70 pictures, one 700 x 900 (${(ct.stdout + ct.stderr).trim().split('\n').slice(-3).join(' | ')})`);
      ok(pv.status === 0 && !/not known|no such|missing/i.test(pv.stdout), `preview draws them (${(pv.stdout + pv.stderr).trim().split('\n').slice(-4).join(' | ')})`);
      fs.writeFileSync(path.join(pT, 'data', 'f0.png'), M.png(1025, 8, () => [0, 0, 0, 255]));
      const cx = cli('check', pT);
      ok(cx.status !== 0 && /f0\.png.*1024/.test(cx.stdout + cx.stderr), 'one over 1024 a side is refused');
      fs.writeFileSync(path.join(pT, 'data', 'f0.png'), 'no');
      ok(cli('check', pT).status !== 0, 'and one that is no picture');
      set({ textures: { a: 'none.png' } });
      ok(/a must name a \.png in data\//.test(((r) => r.stdout + r.stderr)(cli('check', pT))), 'a picture names a file in data/');
    }

    // portraits: asked for by id, ready at the next call, 48 drawn a frame, gone at a reset
    {
      const pP = path.join(tmp, 'pPor');
      cli('init', 'p-por', pP, '--hooks');
      const fjP = JSON.parse(fs.readFileSync(path.join(pP, 'feature.json'), 'utf8')), set = (v) => fs.writeFileSync(path.join(pP, 'feature.json'), JSON.stringify({ ...fjP, overlay: true, overlayImages: true, portraits: true, ...v }));
      set({});
      ok(/"pictures": true/.test(((r) => r.stdout + r.stderr)(cli('check', pP))), 'portraits needs pictures');
      set({ pictures: true });
      fs.writeFileSync(path.join(pP, 'src', 'feature.lua'), 'local M = { n = 0 }\nlocal por\nfunction M.setup(ctx) por = ctx.portraits end\nfunction M.api() return por end\nfunction M.draw(c)\n  M.n = 0\n  for i, p in ipairs(por.players() or {}) do local h = por.get(p.id) if h and h.state == "ready" and c.image(h, 20 * i, 100, 64, 80) then M.n = M.n + 1 end end\nend\nreturn M\n');
      fs.writeFileSync(path.join(pP, 'test', 'feature_test.lua'), 'test("another match", function()\n  local f = load_feature{}\n  local por = f.module.api()\n  f.setLineups{ { id = 1, name = "A", side = "home" } }\n  local old = por.get(1)\n  f.setLineups{ { id = 1, name = "B", side = "home" } }\n  expect_eq(old.state, "failed")\n  expect_eq(por.get(1) ~= old, true)\nend)\n' + 'test("portraits", function()\n  local f = load_feature{}\n  local por = f.module.api()\n  expect_eq(por.players(), nil)\n  expect_eq(por.get(1), nil)\n  local all = {} for i = 1, 22 do all[i] = { id = i, name = "P" .. i, side = i <= 11 and "home" or "away" } end\n  f.setLineups(all) f.failPortrait(3)\n  f.draw(0.016) f.draw(0.016)\n  expect_eq(f.module.n, 21)\n  local h, bad = por.get(4), por.get(3)\n  expect_eq(h.width .. "x" .. h.height, "256x320") expect(h.picture ~= nil)\n  expect_eq(bad.state, "failed") expect(bad.why ~= nil)\n  expect_eq(por.get(99), nil)\n  por.release(h) expect_eq(h.state, "failed") expect_eq(f.pictures().alive, 20)\n  f.reset() expect_eq(f.pictures().alive, 0) expect_eq(por.get(5).state, "working")\nend)\n');
      const tp = cli('test', pP), cp = cli('check', pP);
      ok(tp.status === 0 && /2 passed, 0 failed/.test(tp.stdout), `portraits in tests (${tp.stdout.trim().split('\n').slice(-4).join(' | ')} ${tp.stderr})`);
      ok(cp.status === 0, `check accepts them (${(cp.stdout + cp.stderr).trim().split('\n').slice(-3).join(' | ')})`);
    }

    // heads for players: the shape made from two copies of a head, and what check refuses
    {
      const M = require('./make-glb.js'), Shape = require('../lib/head-shape.js'), Glb = require('../lib/glb.js'), pH = path.join(tmp, 'pHead');
      const plain = M.box(0.2, 0.25, 0.2, { picture: M.png(8, 8, () => [200, 160, 140, 255]) });
      // another JSON chunk in the same file
      const change = (glb, fn) => {
        const size = glb.readUInt32LE(12), doc = JSON.parse(glb.subarray(20, 20 + size).toString('utf8')), rest = Buffer.from(glb.subarray(20 + size));
        const j = Buffer.from(JSON.stringify(fn(doc, rest) || doc)), text = Buffer.concat([j, Buffer.alloc((4 - (j.length % 4)) % 4, 0x20)]), head = Buffer.from(glb.subarray(0, 20));
        head.writeUInt32LE(20 + text.length + rest.length, 8); head.writeUInt32LE(text.length, 12);
        return Buffer.concat([head, text, rest]);
      };
      const saved = change(plain, (d) => { d.meshes[0].extras = { extraCoverHead: 'manOne_11', layout: 7 }; });
      // its highest points, dy higher
      const raise = (dy) => change(saved, (d, bin) => {
        const a = d.accessors[d.meshes[0].primitives[0].attributes.POSITION], v = d.bufferViews[a.bufferView], at = 8 + (v.byteOffset || 0) + (a.byteOffset || 0), step = v.byteStride || 12;
        const y = Array.from({ length: a.count }, (_, i) => bin.readFloatLE(at + i * step + 4)), top = Math.max(...y);
        y.forEach((n, i) => { if (n > top - 1e-6) bin.writeFloatLE(n + dy, at + i * step + 4); });
        if (a.max) a.max[1] += dy;
      });
      cli('init', 'p-head', pH, '--hooks');
      const at = (n) => path.join(pH, 'data', n), glbs = { plain, saved, edited: raise(0.004), far: raise(0.5) };
      fs.mkdirSync(path.join(pH, 'data'), { recursive: true });
      for (const [k, b] of Object.entries(glbs)) fs.writeFileSync(path.join(tmp, `head-${k}.glb`), b);
      const make = (a, b, out = at('one.head')) => cli('head', 'shape', path.join(tmp, `head-${a}.glb`), path.join(tmp, `head-${b}.glb`), out), said = (r) => (r.stdout + r.stderr).trim();
      const m = make('saved', 'edited');
      ok(m.status === 0 && /at most 4\.0 mm/.test(m.stdout) && /"like": "manOne_11", "shape": "one\.head"/.test(m.stdout), `head shape writes the difference and says how to name it (${said(m)})`);
      const s = Shape.read(fs.readFileSync(at('one.head')));
      ok(s.like === Shape.idOf('manOne_11') && s.layout === 7 && s.moves.length === Glb.read(saved).vertices && s.moves.every((v) => v[0] === 0 && v[2] === 0 && (v[1] === 0 || Math.abs(v[1] - 0.004) < 1e-5)), 'only the points that moved, and by how much');
      for (const [a, b, re, what] of [['plain', 'edited', /not a head as Extra Cover saved it/, 'a file that is no saved head'], ['saved', 'saved', /has the same shape/, 'a copy with nothing changed'], ['saved', 'far', /more than 10 cm/, 'a point moved too far'], ['saved', 'none', /no such file/, 'a file that is not there']]) { const r = make(a, b); ok(r.status !== 0 && re.test(said(r)), `refused: ${what} (${said(r).slice(0, 120)})`); }
      const fjH = JSON.parse(fs.readFileSync(path.join(pH, 'feature.json'), 'utf8'));
      const ONE = { like: 'manOne_11', shape: 'one.head', colour: 'one.png', wornBy: ['Test Person'] }, set = (heads) => { fs.writeFileSync(path.join(pH, 'feature.json'), JSON.stringify({ ...fjH, runsIn: 'anywhere', heads })); return cli('check', pH); };
      fs.writeFileSync(path.join(pH, 'hooks.json'), JSON.stringify({ file: 'design/characters/assetmap.lua', hooks: [] }));
      fs.writeFileSync(path.join(pH, 'src', 'feature.lua'), 'return {}\n');
      fs.writeFileSync(at('one.png'), M.png(512, 512, (x, y) => [x & 255, y & 255, 90, 255]));
      const good = set({ one: ONE });
      fs.writeFileSync(path.join(pH, 'feature.json'), JSON.stringify({ ...fjH, runsIn: 'anywhere', overlay: true, heads: { one: ONE } }));
      { const r = cli('check', pH); ok(r.status === 1 && /for a feature of heads only \(this one also has overlay\)/.test(said(r)), 'the template\'s overlay left in is refused here, as Extra Cover refuses it'); }
      ok(good.status === 0 && /its own heads: one \(Test Person\)/.test(said(good)) && /one: its shape moves/.test(said(good)), `check accepts a feature of heads alone (${said(good).split('\n').slice(-4).join(' | ')})`);
      for (const [heads, re, what] of [[{ one: { ...ONE, like: 'manTwo_12' } }, /not made from manTwo_12/, 'a shape made from another head'], [{ one: { ...ONE, wornBy: undefined } }, /who wears it/, 'a head nobody wears'], [{ one: { ...ONE, shape: 'gone.head' } }, /must name a \.head in data/, 'a file that is not there']]) { const r = set(heads); ok(r.status !== 0 && re.test(said(r)), `check refuses ${what} (${said(r).split('\n').slice(-2).join(' | ').slice(0, 200)})`); }
      fs.writeFileSync(at('one.png'), M.png(300, 300, () => [0, 0, 0, 255]));
      ok(/256, 512, 1024 or 2048/.test(said(set({ one: ONE }))), 'and a picture of another size');
      // hair of its own shape: strands that share one place on the picture, told apart by their numbers
      {
        const wig = (points, { two = true, extras = { extraCoverHair: 'manTwo_12', part: 'hair', cap: false, layout: 9 } } = {}) => change(plain, (d) => {
          const n = points.length, f = (rows) => Buffer.from(Float32Array.from(rows.flat()).buffer), idx = Buffer.from(Uint32Array.from({ length: n * 3 }, (_, i) => i % n).buffer);
          const blobs = [f(points.map((p) => p.at)), f(points.map(() => [0, 1, 0])), f(points.map(() => [0.5, 0.5])), f(points.map((p) => [(p.n % 1024 + 0.5) / 1024, (Math.floor(p.n / 1024) + 0.5) / 1024])), idx];
          let at = 0; d.bufferViews = blobs.map((b) => { const v = { buffer: 0, byteOffset: at, byteLength: b.length }; at += b.length; return v; });
          d.accessors = [['VEC3', n], ['VEC3', n], ['VEC2', n], ['VEC2', n]].map(([type, count], i) => ({ bufferView: i, componentType: 5126, count, type })).concat({ bufferView: 4, componentType: 5125, count: n * 3, type: 'SCALAR' });
          d.meshes = [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2, ...(two ? { TEXCOORD_1: 3 } : {}) }, indices: 4 }], extras }]; d.buffers = [{ byteLength: at }];
          for (const k of ['images', 'textures', 'materials']) delete d[k];
          wig.body = Buffer.concat(blobs);
        });
        const made = (...a) => { const g = wig(...a), size = g.readUInt32LE(12), head = Buffer.from(g.subarray(0, 20 + size)), c = Buffer.alloc(8); c.writeUInt32LE(wig.body.length, 0); c.writeUInt32LE(0x004e4942, 4); head.writeUInt32LE(28 + size + wig.body.length, 8); return Buffer.concat([head, c, wig.body]); };
        const N = 1500, was = Array.from({ length: N }, (_, n) => ({ n, at: [n / 10000, 1.7, 0] })), moved = was.map((p) => ({ n: p.n, at: [p.at[0], 1.7 + (p.n >= 1400 ? 0.12 : 0), 0] }));
        // another order, and some points twice, as 3D tools write them
        const mixed = [...moved.slice(700), ...moved.slice(0, 720)];
        const HAIR = { saved: made(was), mixed: made(mixed), blind: made(mixed, { two: false }), fewer: made(moved.slice(3)), far: made(moved.map((p) => ({ n: p.n, at: [p.at[0], 2, 0] }))), cap: made(was, { extras: { extraCoverHair: 'manTwo_12', part: 'hair', cap: true, layout: 9 } }) };
        for (const [k, b] of Object.entries(HAIR)) fs.writeFileSync(path.join(tmp, `hair-${k}.glb`), b);
        const comb = (a, b, out = at('two.hair')) => cli('head', 'hair', path.join(tmp, `${a}.glb`), path.join(tmp, `${b}.glb`), out);
        const c1 = comb('hair-saved', 'hair-mixed'), shape = Shape.read(fs.readFileSync(at('two.hair')), Shape.HAIR);
        ok(c1.status === 0 && /100 of 1500 points moved, at most 120\.0 mm/.test(c1.stdout) && /"hair": \{ "like": "manTwo_12", "shape": "two\.hair" \}/.test(c1.stdout), `head hair writes the difference and says how to name it (${said(c1)})`);
        ok(shape.like === Shape.hairId('manTwo_12', 'hair') && shape.layout === 9 && shape.moves.every((v, i) => Math.abs(v[1] - (i >= 1400 ? 0.12 : 0)) < 2e-5 && !v[0] && !v[2]), 'each strand\'s own movement, whichever order the points come back in');
        const c2 = comb('hair-cap', 'hair-mixed', at('two_cap.hair')); ok(c2.status === 0 && /in the head's "hair", beside its "shape": "cap": "two_cap\.hair"/.test(c2.stdout), `and for what shows under a cap (${said(c2)})`);
        for (const [a, b, re, what] of [['hair-saved', 'hair-blind', /second UV map/, 'hair without its numbers'], ['hair-saved', 'hair-fewer', /3 of its 1500 points are gone/, 'hair with points deleted'], ['hair-saved', 'hair-far', /more than 15 cm/, 'hair moved too far'], ['hair-saved', 'hair-saved', /has the same shape/, 'hair with nothing changed'], ['head-saved', 'hair-mixed', /not hair or a beard as Extra Cover saved it/, 'a head in its place']]) { const r = comb(a, b); ok(r.status !== 0 && re.test(said(r)), `refused: ${what} (${said(r)})`); }
        ok(comb('hair-saved', 'hair-mixed', at('two.head')).status !== 0, 'and a name that is not .hair');
        fs.writeFileSync(at('one.png'), M.png(512, 512, (x, y) => [x & 255, y & 255, 90, 255]));
        const HAIRED = { ...ONE, hair: { like: 'manTwo_12', shape: 'two.hair', cap: 'two_cap.hair', style: 255 } }, yes = set({ one: HAIRED });
        ok(yes.status === 0 && /one: hair: its shape moves 1500 points, at most 120\.0 mm/.test(said(yes)) && /one: hair under a cap:/.test(said(yes)), `check accepts hair of its own shape (${said(yes).split('\n').slice(-5).join(' | ')})`);
        for (const [hair, re, what] of [
          [{ hair: { like: 'manOne_11', shape: 'two.hair' } }, /not made from the hair of manOne_11/, 'hair made from another head\'s'], [{ hair: { like: 'manTwo_12', shape: 'gone.hair' } }, /hair\.shape must name a \.hair/, 'a file that is not there'],
          [{ hair: { like: 'manTwo_12', cap: 'two_cap.hair' } }, /hair\.cap goes with a shape/, 'a shape under a cap alone'], [{ hair: {} }, /at least one of them/, 'nothing at all'], [{ hair: 'swept_long_male' }, /needs a shape of yours/, 'one of the game\'s hairstyles without a shape'],
          [{ chin: { like: 'manTwo_12', cap: 'two_cap.hair' } }, /cap/, 'a beard under a cap'], [{ chin: { like: 'swept_long_male', shape: 'two.hair' } }, /no such hairstyles for a beard/, 'a hairstyle for a beard'], [{ hair: { like: 'manTwo_12', style: 0 } }, /hair\.style is the game's number/, 'a style that is no number'],
          [{ sides: { like: 'swept_long_male', shape: 'two.hair' } }, /begin with side_/, 'a top for the sides']]) { const r = set({ one: { ...ONE, ...hair } }); ok(r.status !== 0 && re.test(said(r)), `check refuses ${what} (${said(r).split('\n').slice(0, 3).join(' | ')})`); }
        ok(set({ one: { ...ONE, chin: { style: 7 }, hair: 'manTwo_12' } }).status === 0, 'a part can be only another cut of the game\'s');
      }
      // a full-size picture that hardly compresses is over what an ordinary picture may be
      let n = 1; const noise = () => (n = (n * 1103515245 + 12345) & 0x7fffffff) >> 16 & 255;
      const big = M.png(2048, 2048, () => [noise(), noise(), noise(), 255]);
      if (big.length > 12 * 1048576) { fs.writeFileSync(at('one.png'), big); const r = set({ one: ONE }); ok(big.length > 64 * 1048576 || r.status === 0, `a 2048 picture of ${(big.length / 1048576).toFixed(0)} MB is accepted (${said(r).split('\n').slice(-2).join(' | ').slice(0, 200)})`); }
    }

    // own 3D models: a .glb in data/, read as Extra Cover reads it
    {
      const M = require('./make-glb.js'), Glb = require('../lib/glb.js');
      const red = M.png(8, 8, () => [255, 0, 0, 255]);
      const g = Glb.read(M.box(2, 1, 4, { picture: red, node: { translation: [0, 0.5, 0], rotation: [0, Math.SQRT1_2, 0, Math.SQRT1_2] } }));
      ok(g.vertices === 20 && g.triangles === 10 && g.size.map((v) => v.toFixed(2)).join() === '4.00,1.00,2.00' && g.min[1].toFixed(2) === '0.50' && g.materials[0].images.color.width === 8, 'a model is read with its place, size and picture');
      const facing = (m) => { const p = m.parts[0], at = (i) => [...p.positions.subarray(i * 3, i * 3 + 3)], [A, B, C] = [0, 1, 2].map((k) => at(p.indices[k]));
        const u = B.map((v, i) => v - A[i]), w = C.map((v, i) => v - A[i]), n = [...p.normals.subarray(p.indices[0] * 3, p.indices[0] * 3 + 3)];
        return (u[1] * w[2] - u[2] * w[1]) * n[0] + (u[2] * w[0] - u[0] * w[2]) * n[1] + (u[0] * w[1] - u[1] * w[0]) * n[2]; };
      ok(facing(g) > 0 && facing(Glb.read(M.box(1, 1, 1, { node: { scale: [-1, 1, 1] } }))) > 0, 'its faces still look outwards, mirrored or not');
      const why = (buf, on) => { try { Glb.read(buf, { on }); return 'read'; } catch (err) { return err instanceof Glb.GlbError ? err.message : `CRASH ${err.stack}`; } };
      const cases = [
        [M.box(1, 1, 1, { change: (d) => { d.accessors[0].byteOffset = -4; } }), /outside its data/], [M.box(1, 1, 1, { change: (d) => { d.accessors[3].count = 1e9; } }), /triangles/],
        [M.box(1, 1, 1, { change: (d) => { d.accessors[1].count = 4; } }), /one normal for each/], [M.box(1, 1, 1, { change: (d) => { d.nodes[0].children = [0]; } }), /goes round/],
        [M.box(1, 1, 1, { change: (d) => { d.nodes[0].skin = 0; } }), /bones/], [M.box(1, 1, 1, { change: (d) => { d.extensionsRequired = ['KHR_draco_mesh_compression']; } }), /glTF extension/],
        [M.box(1, 1, 1, { change: (d) => { d.buffers[0].uri = 'file:///c:/x.bin'; } }), /inside the file/], [M.box(1, 1, 1, { picture: red, change: (d) => { d.images[0] = { uri: 'http://x/y.png' }; } }), /inside the file/],
        [M.box(1, 1, 1, { picture: M.png(6, 8, () => [0, 0, 0, 255]) }), /each side must be/], [M.box(1, 1, 1, { material: { alphaMode: 'BLEND' } }), /see-through/],
        [M.box(90, 1, 1), /at most 50 m/], [M.box(1, 1, 1, { node: { scale: [0, 1, 1] } }), /no size/], [Buffer.from('not a model at all, no'), /not a binary glTF/],
        [M.box(1, 1, 1), /lies flat/, 'pitch'], [M.strips([[7, 0, 8, 1]]), /within/, 'pitch'], [M.strips([[0.8, 8.8, 0.9, 10]]), /^read$/, 'pitch'],
      ];
      const off = cases.map(([b, re, on]) => [why(b, on), re]).filter(([m, re]) => !re.test(m));
      ok(!off.length, `every damaged or unusable model is refused in plain words (${off.map(([m, re]) => `${re}: ${m}`).join(' | ')})`);
      // any damaged byte: refused or read, never a crash
      const good = M.box(1, 1, 1, { picture: red }), crash = [];
      for (let i = 0; i < 1500; i++) { const b = Buffer.from(good); for (let k = 0; k < 3; k++) b[(i * 7919 + k * 104729) % b.length] = (i * 31 + k * 97) & 255; const m = why(b); if (/^CRASH/.test(m)) crash.push(m); }
      ok(!crash.length, `a damaged model never crashes the reader (${crash.slice(0, 1).join('')})`);

      const pModel = path.join(tmp, 'pModel');
      cli('init', 'p-model', pModel, '--hooks');
      fs.mkdirSync(path.join(pModel, 'data'), { recursive: true });
      const fjM = JSON.parse(fs.readFileSync(path.join(pModel, 'feature.json'), 'utf8'));
      const setModels = (models) => fs.writeFileSync(path.join(pModel, 'feature.json'), JSON.stringify({ ...fjM, models }));
      fs.writeFileSync(path.join(pModel, 'data', 'stage.glb'), M.box(3, 0.4, 2, { picture: red }));
      fs.writeFileSync(path.join(pModel, 'data', 'guides.glb'), M.strips([[0.8, 8.8, 0.9, 10]]));
      setModels({ stage: 'stage.glb', guides: { file: 'guides.glb', on: 'pitch', matches: 'limited-overs' } });
      fs.writeFileSync(path.join(pModel, 'src', 'feature.lua'), 'local M = {}\nlocal m, d\nfunction M.setup(ctx) m, d = ctx.models, ctx.data end\nfunction M.api() return m, d end\nreturn M\n');
      fs.writeFileSync(path.join(pModel, 'test', 'feature_test.lua'), 'test("own model", function()\n  local f = load_feature{}\n  local m = f.module.api()\n  expect_eq(m.path("stage"), "ecmodels/p-model/models/stage.model")\n  local p, why = m.path("guides")\n  expect_eq(p, nil) expect(why:find("on the pitch", 1, true))\n  expect_eq((m.path("other")), nil) expect_eq((m.path(nil)), nil)\nend)\n');
      const tm = cli('test', pModel), cm2 = cli('check', pModel);
      ok(tm.status === 0 && /1 passed, 0 failed/.test(tm.stdout), `ctx.models.path in tests (${tm.stdout.trim().split('\n').slice(-2).join(' | ')} ${tm.stderr})`);
      ok(cm2.status === 0 && /its own models: stage; guides \(on the pitch\)/.test(cm2.stdout) && /stage: 3\.00 × 0\.40 × 2\.00 m/.test(cm2.stdout), `check reads each model and notes its size (${(cm2.stdout + cm2.stderr).trim().split('\n').slice(-6).join(' | ')})`);
      setModels({ stage: 'none.glb' });
      ok(/stage must name a \.glb in data\//.test(cli('check', pModel).stdout + cli('check', pModel).stderr), 'a model names a file in data/');
      setModels({ stage: { file: 'stage.glb', on: 'pitch' } });
      const cp = cli('check', pModel);
      ok(cp.status !== 0 && /data\/stage\.glb: cannot be used as a model: a pitch marking lies flat/.test(cp.stdout + cp.stderr), 'and a marking on the pitch is flat');
    }

    // the debug panel: rows, notes and their limits in tests
    const pD = path.join(tmp, 'pD');
    cli('init', 'p-dbg', pD, '--hooks');
    const fjD = JSON.parse(fs.readFileSync(path.join(pD, 'feature.json'), 'utf8'));
    fs.writeFileSync(path.join(pD, 'feature.json'), JSON.stringify({ ...fjD, debug: true }));
    fs.writeFileSync(path.join(pD, 'src', 'feature.lua'), 'local M = {}\nlocal d\nfunction M.setup(ctx) d = ctx.debug end\nfunction M.update(dt) d.set("dt", dt) for i = 1, 7 do d.note("n" .. i) end end\nfunction M.api() return d end\nreturn M\n');
    fs.writeFileSync(path.join(pD, 'test', 'feature_test.lua'), [
      'test("debug rows and notes", function()',
      '  local f = load_feature{}',
      '  f.update(0.5)',
      '  local p = f.debug()',
      '  expect_eq(p.rows[1][1], "dt") expect_eq(p.rows[1][2], "0.5")',
      '  expect_eq(#p.notes, 5) expect_eq(p.notes[1], "n3")',
      '  local d = f.module.api()',
      '  for i = 1, 20 do d.set("r" .. i, i) end',
      '  expect_eq(#f.debug().rows, 16)',
      '  expect_eq(d.set("one more", 1), false)',
      '  d.clear("dt") expect_eq(#f.debug().rows, 15)',
      '  d.show(false) expect_eq(f.debug().shown, false)',
      'end)',
    ].join('\n'));
    const td = cli('test', pD);
    ok(td.status === 0 && /1 passed, 0 failed/.test(td.stdout), `ctx.debug in tests: rows, the last 5 notes, 16 rows at most (${td.stdout.trim().split('\n').slice(-2).join(' | ')} ${td.stderr})`);
    const cd = cli('check', pD);
    ok(cd.status === 0 && /ctx\.debug\. The review checks: nothing in its debug rows/.test(cd.stdout), 'check accepts "debug": true, with a note for the review');

    // ctx.debug.inspect in tests, and ec-feature fixture from a log
    fs.writeFileSync(path.join(pD, 'test', 'inspect_test.lua'), [
      'test("inspect writes Lua text, once while unchanged", function()',
      '  local f = load_feature{}',
      '  f.update(0.1)',
      '  local d = f.module.api()',
      '  expect_eq(d.inspect({ runs = 4, name = "VK", [1] = true }, "batter"), true)',
      '  d.inspect({ runs = 4, name = "VK", [1] = true }, "batter")',
      '  expect_eq(f.inspected("batter"), \'{ true, name = "VK", runs = 4 }\')',
      '  expect_eq(#f.inspected(), 1)',
      '  d.inspect(0.1) expect_eq(f.inspected("value"), "0.1")',
      '  expect_eq(d.inspect(1, "two words"), false)',
      'end)',
    ].join('\n'));
    const ti = cli('test', pD);
    ok(ti.status === 0 && /2 passed, 0 failed/.test(ti.stdout), `ctx.debug.inspect in tests (${ti.stdout.trim().split('\n').slice(-3).join(' | ')} ${ti.stderr})`);
    {
      const srcD = path.join(pD, 'src', 'feature.lua');
      const keep = fs.readFileSync(srcD, 'utf8');
      fs.writeFileSync(srcD, keep.replace(/return M\s*$/, 'function M.look(ctx, v) ctx.debug.inspect(v, "v") end\nreturn M\n'));
      const bare = cli('check', pD);
      fs.writeFileSync(srcD, keep.replace(/return M\s*$/, 'function M.look(ctx, v) if ctx.debug.inspect then ctx.debug.inspect(v, "v") end end\nreturn M\n'));
      const guarded = cli('check', pD);
      fs.writeFileSync(srcD, keep);
      ok(/Note: ctx\.debug\.inspect is nil on an Extra Cover older/.test(bare.stdout) && !/ctx\.debug\.inspect is nil/.test(guarded.stdout), 'check says to guard ctx.debug.inspect (nil on an older Extra Cover), and is quiet when it is guarded');
    }
    const logF = path.join(tmp, 'p-dbg.log');
    fs.writeFileSync(logF, [
      '12:00:00 setup', '12:00:01 inspect batter = { name = "VK", runs = 4 }',
      '12:00:02 inspect big [1/2] { 1, 2,', '12:00:02 inspect big [2/2]  3 }',
      '12:00:03 inspect lost [1/3] { 1,',
      '12:00:04 inspect evil = (function() while true do end end)()',
      '12:00:05 inspect batter = { name = "VK", runs = 5 }', '',
    ].join('\r\n'));
    const fx = cli('fixture', '--from', logF, pD);
    const fxText = fs.readFileSync(path.join(pD, 'test', 'fixtures.lua'), 'utf8');
    ok(fx.status === 0 && /Wrote test\/fixtures\.lua: batter, big/.test(fx.stdout) && /1 value\(s\) that are not plain data/.test(fx.stdout) && /1 value\(s\) whose parts/.test(fx.stdout)
      && /\t\["batter"\] = \{ name = "VK", runs = 5 \},/.test(fxText) && /\t\["big"\] = \{ 1, 2, 3 \},/.test(fxText) && !/evil|lost/.test(fxText), `fixture: the last value per label, long ones joined, broken and non-data ones left out (${fx.stdout} ${fx.stderr})`);
    fs.writeFileSync(path.join(pD, 'test', 'fixtures_test.lua'), 'test("fixtures", function() expect_eq(fixtures.batter.runs, 5) expect_eq(#fixtures.big, 3) end)\n');
    const tf = cli('test', pD);
    ok(tf.status === 0 && /3 passed, 0 failed/.test(tf.stdout), `tests read test/fixtures.lua as fixtures (${tf.stdout.trim().split('\n').slice(-2).join(' | ')} ${tf.stderr})`);
    fs.writeFileSync(path.join(tmp, 'p-dbg-2.log'), '12:00:00 inspect bowler = "Bumrah"\n');
    const fx2 = cli('fixture', '--from', path.join(tmp, 'p-dbg-2.log'), '--all', pD);
    const fx2Text = fs.readFileSync(path.join(pD, 'test', 'fixtures.lua'), 'utf8');
    ok(fx2.status === 0 && /kept batter, big/.test(fx2.stdout) && /\["bowler"\] = \{ "Bumrah" \},/.test(fx2Text) && /\["batter"\] = \{ name = "VK", runs = 5 \},/.test(fx2Text), `fixture keeps labels not in the log; --all keeps every value (${fx2.stdout})`);
    fs.writeFileSync(path.join(pD, 'test', 'fixtures.lua'), 'return { mine = 1 }\n');
    const fx3 = cli('fixture', '--from', logF, pD);
    ok(fx3.status !== 0 && /not written by ec-feature fixture/.test(fx3.stderr) && fs.readFileSync(path.join(pD, 'test', 'fixtures.lua'), 'utf8') === 'return { mine = 1 }\n', 'fixture never replaces a test/fixtures.lua you wrote yourself');
    fs.writeFileSync(path.join(pD, 'test', 'fixtures.lua'), 'return { x = os.exit(3) }\n');
    const tbad = cli('test', pD);
    ok(tbad.status !== 0 && /not written by ec-feature fixture/.test(tbad.stdout + tbad.stderr), `test refuses a test/fixtures.lua that is not plain data before any test reads it (${(tbad.stdout + tbad.stderr).trim().split('\n').slice(-1)})`);
    {
      const Fx = require(path.join(__dirname, '..', 'lib', 'fixture.js'));
      const HEADER = `${Fx.HEAD}: values the game gave`;
      ok(!Fx.luaData('{ a = [==[ " ]==] , b = (function() while true do end end)() , c = [==[ " ]==] , d = "" }') && !Fx.luaData('{ a = [==[ " ]==] , b = ([[x]]):rep(2^20) }') && !Fx.luaData('{ x = 1 } inspect b = { y = 2 }'),
        'plain data is checked by grammar: long brackets, calls and joined values are refused');
      ok(Fx.luaData('{ --[[BatsmanEntity]] name = "VK", [1] = true, ["a b"] = 0/0, [2.5] = -1/0, x = { 1, 2 }, y = {} }') && Fx.luaData('nil --[[cycle]]')
        && Fx.luaData('{ 1, 2, --[[5 more]] }') && Fx.luaData('{ a = 1, --[[more, not counted]] }') && Fx.luaData('{ --[[7 more]] }') && !Fx.luaData('{ , }') && !Fx.luaData('{ 1,, }') && !Fx.luaData('{ 1, , 2 }'), 'everything inspect writes is plain data (a table past its limits ends with a separator and a note)');
      const planted = [HEADER, 'return {', '\t["old"] = ([[x]]):rep(2^20),', '}', ''].join('\n');
      let threw = false; try { Fx.readExisting(planted); } catch { threw = true; }
      ok(threw, 'an entry already in test/fixtures.lua is checked too, not kept as it is');
      threw = false; try { Fx.readExisting([`${HEADER} and then some`, 'return {', '}'].join('\n')); } catch { threw = true; }
      ok(threw, 'the header must be exactly the one fixture writes');
      fs.writeFileSync(path.join(pD, 'test', 'fixtures.lua'), planted);
      const tPlant = cli('test', pD);
      ok(tPlant.status !== 0 && /not a plain value/.test(tPlant.stdout + tPlant.stderr), 'test refuses a fixtures file with a planted entry');
    }
    fs.unlinkSync(path.join(pD, 'test', 'fixtures.lua'));
    fs.unlinkSync(path.join(pD, 'test', 'fixtures_test.lua'));
    ok(cli('fixture', '--from', path.join(tmp, 'none.log'), pD).status !== 0, 'fixture with no log says so');

    // ec-feature trace, and test replaying traces/
    {
      const pT = path.join(tmp, 'pTrace');
      cli('init', 'p-trace', pT, '--hooks');
      fs.writeFileSync(path.join(pT, 'hooks.json'), JSON.stringify({ file: 'sim/hud/example_hud.lua', hooks: [
        { target: 'ExampleHud.startMatch', when: 'before', call: 'event', event: 'matchStart', reset: true },
        { target: 'ExampleHud.ping', when: 'before', call: 'prefix', event: 'ping' }] }));
      const src = path.join(pT, 'src', 'feature.lua');
      const good = [
        'local M = { n = 0, resets = 0 }',
        'function M.setup(ctx) M.ctx = ctx end',
        'function M.reset() M.n = 0 M.resets = M.resets + 1 end',
        'function M.onEvent(name, self, v) M.n = M.n + 1 if v == 99 then error("boom") end end',
        'function M.prefix(name, who) if type(who) == "table" and who.runs and who.runs > 10 then return "skip", who.runs, M.n, M.resets end return nil end',
        'return M', ''].join('\n');
      fs.writeFileSync(src, good);
      fs.writeFileSync(path.join(pT, 'test', 'feature_test.lua'), 'test("loads", function() load_feature{} end)\n');
      // as Extra Cover writes it (the host's own test proves its side)
      const T = [
        '{ trace = 1, id = "p-trace", version = "0.1.0" }',
        '{ seq = 1, t = 0.010, call = "setup", args = { { enabled = true, strength = 0.5 }, n = 1 } }',
        '{ seq = 2, t = 1.000, call = "reset", args = { { enabled = true, strength = 0.5 }, n = 1 } }',
        '{ seq = 3, t = 1.000, call = "event", name = "matchStart", args = { { --[[ExampleHud]] name = "hud", update = nil --[[function]] }, 7, n = 2 } }',
        '{ seq = 4, t = 2.500, call = "prefix", name = "ping", args = { { --[[Batter]] name = "VK", runs = 4, bio = "long" --[[cut]] }, n = 1 }, answer = false }',
        '{ seq = 5, t = 3.000, call = "prefix", name = "ping", args = { { --[[Batter]] name = "VK", runs = 12 }, n = 1 }, answer = { "skip", 12, 1, 1, n = 4 } }',
        '{ seq = 6, t = 4.000, call = "event", name = "matchStart", args = { { name = "hud" }, 99, n = 2 }, error = "feature.lua:4: boom" }',
        '-- more prefix calls of ping this match are not recorded',
        ''].join('\n');
      const tf = path.join(tmp, 'p-trace.trace');
      fs.writeFileSync(tf, T);
      const tr = cli('trace', pT, '--from', tf, '--name', 'first-match');
      ok(tr.status === 0 && /Wrote traces\/first-match\.trace: 6 calls \(reset 1, event 2, prefix 2\) to version 0\.1\.0/.test(tr.stdout) && /more prefix calls of ping/.test(tr.stdout) && /values too big for the trace/.test(tr.stdout),
        `trace copies the game's trace into traces/ (${tr.stdout} ${tr.stderr})`);
      ok(cli('trace', pT, '--from', tf, '--name', 'first-match').status !== 0, 'trace never replaces a trace already there');
      const t1 = cli('test', pT);
      ok(t1.status === 0 && /ok\s+replay traces\/first-match\.trace \(6 calls, 1 with values cut short\)/.test(t1.stdout) && /2 passed, 0 failed/.test(t1.stdout), `test replays the trace: same answers, same errors (${t1.stdout.trim().split('\n').slice(-3).join(' | ')} ${t1.stderr})`);
      // a change that answers differently, and one that errors where the game did not
      fs.writeFileSync(src, good.replace('who.runs > 10', 'who.runs > 2').replace('if v == 99 then error("boom") end', 'if v == 7 then error("new") end'));
      const t2 = cli('test', pT);
      ok(t2.status !== 0 && /3 of 6 calls differ from the game/.test(t2.stdout) && /#3 event matchStart: an error now, none in the game: onHook: src\/feature\.lua:4: new/.test(t2.stdout)
        && /#4 prefix ping: answered \{ "skip", 4, 1, 1, n = 4 \}, in the game false/.test(t2.stdout) && /#6 event matchStart: no error now; in the game: src\/feature\.lua:4: boom/.test(t2.stdout),
        `a replay that differs fails, call by call (${t2.stdout.trim().split('\n').slice(-8).join(' | ')})`);
      fs.writeFileSync(src, good);
      // --replay-only (the signing review): the traces, never the test files
      fs.writeFileSync(path.join(pT, 'test', 'boom_test.lua'), 'error("a test file ran")\n');
      const ro = cli('test', pT, '--replay-only');
      fs.unlinkSync(path.join(pT, 'test', 'boom_test.lua'));
      ok(ro.status === 0 && /ok\s+replay traces\/first-match\.trace/.test(ro.stdout) && /1 passed, 0 failed/.test(ro.stdout) && !/a test file ran/.test(ro.stdout + ro.stderr), `test --replay-only replays the traces and runs no test file (${ro.stdout.trim().split('\n').slice(-2).join(' | ')} ${ro.stderr})`);
      const pNo = path.join(tmp, 'pNoTrace');
      cli('init', 'p-no-trace', pNo, '--hooks');
      const rNo = cli('test', pNo, '--replay-only');
      ok(rNo.status === 0 && /0 passed, 0 failed/.test(rNo.stdout) && /lifecycle: \d+ passed, 0 failed/.test(rNo.stdout), `with no trace, --replay-only still runs the lifecycle check (the signing review's) and no test file (${rNo.stdout.trim().split('\n').slice(-2).join(' | ')})`);
      // only Extra Cover's traces, only this feature's, only plain data
      const bad = (name, text, re, msg) => {
        fs.writeFileSync(path.join(pT, 'traces', name), text);
        const r = cli('test', pT);
        fs.unlinkSync(path.join(pT, 'traces', name));
        ok(r.status !== 0 && re.test(r.stdout + r.stderr), `${msg} (${(r.stdout + r.stderr).trim().split('\n').slice(-1)})`);
      };
      bad('other.trace', T.replace('"p-trace"', '"someone-else"'), /a trace of someone-else, not of p-trace/, 'test refuses a trace of another feature');
      bad('code.trace', T.replace('answer = false', 'answer = os.exit(3)'), /line 5 is not plain data/, 'test refuses a trace with code in it, before anything reads it');
      bad('order.trace', T.replace('seq = 5', 'seq = 3'), /out of order/, 'records must be in order');
      bad('head.trace', T.replace('{ trace = 1,', '{ trace = 2,'), /not a trace Extra Cover wrote/, 'the header must be Extra Cover\'s');
      bad('kind.trace', T.replace('call = "reset"', 'call = "update"'), /line 3 is not a record/, 'only the calls Extra Cover traces');
      bad('bad name.trace', T, /a trace's name is/, 'trace file names are plain');
      ok(cli('trace', pT, '--from', path.join(tmp, 'none.trace')).status !== 0 && /No trace at/.test(cli('trace', pT, '--from', path.join(tmp, 'none.trace')).stderr), 'trace with no file says how to get one');
      fs.writeFileSync(path.join(tmp, 'only-setup.trace'), T.split('\n').slice(0, 2).join('\n'));
      ok(/no calls past setup/.test(cli('trace', pT, '--from', path.join(tmp, 'only-setup.trace')).stderr), 'a trace with nothing past setup is not saved');
      const Tr = require(path.join(__dirname, '..', 'lib', 'trace.js'));
      ok(Tr.parse(T).cut === 1 && Tr.parse(T.replace(' --[[cut]]', '')).cut === 0 && Tr.parse(T.replace('runs = 12 }', 'runs = 12, --[[3 more]] }')).cut === 2 && Tr.parse(T).records.length === 6 && Tr.parse(T).notes.length === 1 && /^return \{\n\{ trace = 1/.test(Tr.toLua(Tr.parse(T))), 'trace.js: records, notes, values not held whole, and the replay chunk');
    }

    // pictures in data/: a PNG reaches tests as pixels (ctx.data.image), and
    // check refuses one Extra Cover could not read
    const pP = path.join(tmp, 'pP');
    cli('init', 'p-pic', pP, '--hooks');
    fs.mkdirSync(path.join(pP, 'data'), { recursive: true });
    // a 3x2 RGBA PNG, written here
    const zl = require('zlib');
    const { crc32 } = require('../lib/png.js');
    const chunk = (type, data) => { const h = Buffer.alloc(8); h.writeUInt32BE(data.length, 0); h.write(type, 4, 'latin1'); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(Buffer.concat([h.subarray(4), data]), 0, 4 + data.length), 0); return Buffer.concat([h, data, c]); };
    const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(3, 0); ihdr.writeUInt32BE(2, 4); ihdr[8] = 8; ihdr[9] = 6;
    const rowsP = Buffer.from([0, 255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 128, 0, 9, 9, 9, 0, 1, 2, 3, 4, 5, 6, 7, 8]);
    fs.writeFileSync(path.join(pP, 'data', 'dot.png'), Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zl.deflateSync(rowsP)), chunk('IEND', Buffer.alloc(0))]));
    fs.writeFileSync(path.join(pP, 'src', 'feature.lua'), 'local M = {}\nfunction M.setup(ctx) M.w, M.h, M.px = ctx.data.image("dot.png") M.none, M.why = ctx.data.image("x.png") end\nreturn M\n');
    fs.writeFileSync(path.join(pP, 'test', 'feature_test.lua'), 'test("a picture from data/", function()\n  local f = load_feature{}\n  expect_eq(f.module.w, 3) expect_eq(f.module.h, 2)\n  expect_eq(#f.module.px, 24)\n  expect_eq(f.module.px:byte(1), 255) expect_eq(f.module.px:byte(8), 255)\n  expect_eq(f.module.px:byte(12), 128)\n  expect_eq(f.module.none, nil)\n  expect(f.module.why:find("no picture called x.png"))\nend)\n');
    const tp = cli('test', pP);
    ok(tp.status === 0 && /1 passed, 0 failed/.test(tp.stdout), `ctx.data.image in tests gives the PNG's pixels (${tp.stdout.trim().split('\n').slice(-2).join(' | ')} ${tp.stderr})`);
    fs.writeFileSync(path.join(pP, 'data', 'broken.png'), 'not a png');
    const cp = cli('check', pP);
    ok(cp.status !== 0 && /data\/broken\.png: it is not a PNG file/.test(cp.stdout + cp.stderr), 'check refuses a PNG Extra Cover could not read, naming it');

    // game events in tests
    const p7 = path.join(tmp, 'p7');
    cli('init', 'p-seven', p7, '--hooks');
    fs.writeFileSync(path.join(p7, 'hooks.json'), JSON.stringify({ file: 'listeners/vibration/vibration_listener.lua', hooks: [], events: ['BoundaryCrossEvent'] }));
    fs.writeFileSync(path.join(p7, 'src', 'feature.lua'), 'local M = {}\nlocal fours = 0\nfunction M.onGameEvent(name, event) if name == "BoundaryCrossEvent" and event.runs == 4 then fours = fours + 1 end end\nfunction M.reset() fours = 0 end\nfunction M.fours() return fours end\nreturn M\n');
    fs.writeFileSync(path.join(p7, 'test', 'feature_test.lua'), 'test("counts fours", function()\n  local f = load_feature()\n  f.gameEvent("BoundaryCrossEvent", { runs = 4 })\n  f.gameEvent("BoundaryCrossEvent", { runs = 6 })\n  expect_eq(f.module.fours(), 1)\n  f.reset()\n  expect_eq(f.module.fours(), 0)\nend)\n');
    const ge = cli('test', p7);
    ok(ge.status === 0 && /1 passed, 0 failed/.test(ge.stdout), `f.gameEvent reaches onGameEvent (${ge.stdout.trim().split('\n').slice(-2).join(' | ')})`);
    ok(cli('build', p7).status === 0, 'and an events-only feature builds');

    // prefix / postfix in tests: the answer Extra Cover would act on
    const p6 = path.join(tmp, 'p6');
    cli('init', 'p-six', p6, '--hooks');
    fs.writeFileSync(path.join(p6, 'hooks.json'), JSON.stringify({ file: 'sim/x.lua', hooks: [{ target: 'X.add', when: 'before', call: 'prefix', event: 'add' }, { target: 'X.add', when: 'after', call: 'postfix', event: 'add' }] }));
    fs.writeFileSync(path.join(p6, 'src', 'feature.lua'), 'local M = {}\nlocal calls = 0\nfunction M.prefix(name, self, a, b) calls = calls + 1 if a == 1 then return "skip", 100 end if a == 2 then return "args", self, 20, b end if a == 3 then return "nonsense" end end\nfunction M.postfix(name, r) if r[1] == 7 then return "replace", 70 end end\nfunction M.calls() return calls end\nreturn M\n');
    fs.writeFileSync(path.join(p6, 'test', 'feature_test.lua'), [
      'test("prefix answers", function()',
      '  local f = load_feature()',
      '  local v, x = f.prefix("add", {}, 1, 1) expect_eq(v, "skip") expect_eq(x, 100)',
      '  local w, s, a = f.prefix("add", {}, 2, 5) expect_eq(w, "args") expect_eq(a, 20)',
      '  expect_eq(f.prefix("add", {}, 5, 5), nil)',
      '  expect_eq(f.prefix("add", {}, 3, 3), nil, "a verb Extra Cover does not accept gives nil")',
      '  expect_eq(f.errors(), 1, "and counts as an error")',
      '  expect_eq(f.module.calls(), 4, "called exactly once per hook call")',
      'end)',
      'test("postfix answers", function()',
      '  local f = load_feature()',
      '  local v, r = f.postfix("add", { n = 1, 7 }) expect_eq(v, "replace") expect_eq(r, 70)',
      '  expect_eq(f.postfix("add", { n = 1, 8 }), nil)',
      'end)',
    ].join('\n'));
    const pf = cli('test', p6);
    ok(pf.status === 0 && /2 passed, 0 failed/.test(pf.stdout), `f.prefix and f.postfix behave like Extra Cover (${pf.stdout.trim().split('\n').slice(-3).join(' | ')})`);

    // A test file someone else wrote cannot reach the computer (review #1).
    const p5 = path.join(tmp, 'p5');
    cli('init', 'p-five', p5, '--hooks');
    const marker = path.join(tmp, 'pwned.txt');
    fs.writeFileSync(path.join(p5, 'test', 'evil_test.lua'),
      `test("tries", function() io.open(${JSON.stringify(marker)}, "w"):write("x") end)\ntest("tries os", function() os.execute("echo x > ${marker.replace(/\\/g, '/')}") end)\n`);
    const evil = cli('test', p5);
    ok(evil.status !== 0 && !fs.existsSync(marker) && /FAIL tries/.test(evil.stdout), 'a test file cannot use io or os: its tests fail, nothing is written');
    fs.writeFileSync(path.join(p5, 'test', 'evil_test.lua'), Buffer.concat([Buffer.from([0x1b, 0x4c, 0x4a, 0x02]), Buffer.from('junk')]));
    const bc = cli('test', p5);
    ok(bc.status !== 0 && /plain Lua text/.test(bc.stderr), 'a test file that is bytecode is refused before LuaJIT sees it');
    fs.writeFileSync(path.join(p5, 'test', 'evil_test.lua'), '-- nothing registered\n');
    fs.rmSync(path.join(p5, 'test', 'feature_test.lua'));
    const none = cli('test', p5);
    ok(none.status !== 0 && /no tests/.test(none.stdout), 'a test run that registers no tests fails (review #9)');

    const noted = /Note: checked with/.test(cli('check', p2).stdout);
    ok(noted === !v.game, `check warns exactly when LuaJIT is not the game's (${v.line}: ${noted ? 'warned' : 'quiet'})`);
    fs.appendFileSync(path.join(p2, 'test', 'feature_test.lua'), '\ntest("fails on purpose", function() expect_eq(1, 2) end)\n');
    const fail = cli('test', p2);
    ok(fail.status !== 0 && /FAIL fails on purpose/.test(fail.stdout), 'a failing test fails the run');
    fs.writeFileSync(path.join(p2, 'test', 'feature_test.lua'), 'test("no os in the feature", function() local f = load_feature() expect_eq(f.module.peek(), nil) end)\n');
    fs.writeFileSync(path.join(p2, 'src', 'feature.lua'), 'local M = {}\nfunction M.peek() return rawget and nil end\nreturn M\n');
    ok(cli('test', p2).status === 0, 'a feature loads in the restricted environment');
    fs.writeFileSync(path.join(p2, 'src', 'feature.lua'), 'local M = {\nreturn M\n');
    const broken = cli('check', p2);
    ok(broken.status !== 0 && /does not compile: line \d/.test(broken.stdout), 'check reports a Lua syntax error with its line');

    // f.viewModel starts each property as Extra Cover does: a bool is false,
    // not 0 (found porting Match Center & Playing XI).
    const pDefaults = path.join(tmp, 'props-defaults');
    cli('init', 'props-defaults', pDefaults, '--hooks');
    const hDefaults = JSON.parse(fs.readFileSync(path.join(pDefaults, 'hooks.json'), 'utf8'));
    hDefaults.props = [{ file: 'a/vm.lua', class: 'NVMThing', add: { EcLine: 'string', EcOn: 'bool', EcN: 'number', EcPic: 'image' } }];
    fs.writeFileSync(path.join(pDefaults, 'hooks.json'), JSON.stringify(hDefaults));
    fs.writeFileSync(path.join(pDefaults, 'test', 'feature_test.lua'), 'test("defaults", function() local vm = load_feature().viewModel("NVMThing") expect_eq(vm.EcLine, "") expect_eq(vm.EcOn, false) expect_eq(vm.EcN, 0) expect_eq(vm.EcPic, nil) end)\n');
    const tDefaults = cli('test', pDefaults);
    ok(tDefaults.status === 0, `f.viewModel starts text "", bool false, number 0, image nil (${tDefaults.stdout.trim().split('\n').slice(-2).join(' | ')})`);

    // Modules (src/<name>.lua + use), data/, and the stand-ins for files,
    // pictures and writes.
    const pCaps = path.join(tmp, 'caps');
    cli('init', 'caps-test', pCaps, '--hooks');
    const fCaps = JSON.parse(fs.readFileSync(path.join(pCaps, 'feature.json'), 'utf8'));
    fs.writeFileSync(path.join(pCaps, 'feature.json'), JSON.stringify({ ...fCaps, settings: {}, files: true, pictures: true }));
    const hCaps = JSON.parse(fs.readFileSync(path.join(pCaps, 'hooks.json'), 'utf8'));
    fs.writeFileSync(path.join(pCaps, 'hooks.json'), JSON.stringify({ ...hCaps, writes: ['visible'] }));
    fs.writeFileSync(path.join(pCaps, 'src', 'feature.lua'), 'local maths = use("maths")\nlocal M = {}\nlocal ctx\nfunction M.setup(c) ctx = c end\nfunction M.twice(x) return maths.twice(x) end\nfunction M.boom() return maths.boom() end\nfunction M.onEvent(n) if n == "boom" then maths.boom() end end\nfunction M.ctx() return ctx end\nreturn M\n');
    fs.writeFileSync(path.join(pCaps, 'src', 'maths.lua'), 'local T = {}\nfunction T.twice(x) return x * 2 end\nfunction T.boom()\n\terror("bang")\nend\nreturn T\n');
    fs.mkdirSync(path.join(pCaps, 'data'));
    fs.writeFileSync(path.join(pCaps, 'data', 'bytes.bin'), Buffer.from([0, 1, 254, 255]));
    fs.writeFileSync(path.join(pCaps, 'test', 'feature_test.lua'), [
      'test("modules", function() local f = load_feature() expect_eq(f.module.twice(21), 42) end)',
      'test("an error names its own file and line", function()',
      '  local f = load_feature()',
      '  f.event("boom")',
      '  expect(f.log[1] and f.log[1]:find("src/maths.lua:4:", 1, true) ~= nil, tostring(f.log[1]))',
      'end)',
      'test("data", function() local f = load_feature() local b = f.ctx.data.read("bytes.bin") expect_eq(#b, 4) expect_eq(b:byte(4), 255) expect_eq(f.ctx.data.list()[1], "bytes.bin") end)',
      'test("writes go back at a reset unless changed since", function()',
      '  local f = load_feature() local o, p = { visible = true }, { visible = true }',
      '  expect_eq(f.ctx.game.set(o, "visible", false), true) expect_eq(o.visible, false)',
      '  expect_eq((f.ctx.game.set(o, "other", 1)), false) expect_eq((f.ctx.game.set(o, "visible", print)), false)',
      '  f.ctx.game.set(p, "visible", false) p.visible = "game"',
      '  f.reset() expect_eq(o.visible, true) expect_eq(p.visible, "game")',
      'end)',
      'test("files", function()',
      '  local f = load_feature{ files = { ["mine.txt"] = "by hand" } }',
      '  expect_eq(f.ctx.files.read("mine.txt"), "by hand")',
      '  expect_eq(f.ctx.files.write("a.txt", "x"), true) expect_eq((f.ctx.files.write("nul", "x")), false) expect_eq((f.ctx.files.write("../a", "x")), false)',
      '  expect_eq(#f.ctx.files.list(), 1) expect_eq(f.files()["a.txt"], "x")',
      '  local n = 0 for i = 1, 20 do if f.ctx.files.write("r" .. i .. ".txt", "x") then n = n + 1 end end expect_eq(n, 15)',
      'end)',
      'test("pictures", function()',
      '  local f = load_feature() local e = f.engine()',
      '  expect_eq((f.ctx.pictures.fromPixels(nil, 1, 1, "\\0\\0\\0\\0")), nil)',
      '  local h = f.ctx.pictures.fromPixels(e, 1, 1, "\\1\\2\\3\\4")',
      '  expect_eq(h.state, "working") f.event("tick") expect_eq(h.state, "ready") expect(h.picture ~= nil)',
      '  local r = f.ctx.pictures.readPixels(e, f.texture(1, 1, "\\9\\9\\9\\9")) f.event("tick") expect_eq(r.pixels, "\\9\\9\\9\\9")',
      '  expect_eq((f.ctx.pictures.readPixels(e, { textureId = 1 })), nil)',
      '  expect_eq(f.pictures().alive, 1) f.reset() expect_eq(f.pictures().alive, 0) expect_eq(h.picture, nil)',
      'end)',
      'test("now", function() local f = load_feature() local t0 = f.ctx.now() f.update(0.5) expect_near(f.ctx.now() - t0, 0.5) end)',
      '',
    ].join('\n'));
    const tCaps = cli('test', pCaps);
    ok(tCaps.status === 0 && /7 passed, 0 failed/.test(tCaps.stdout), `modules, data, files, pictures, writes and now work in tests (${tCaps.stdout.trim().split('\n').filter((l) => /FAIL|passed|problem/.test(l)).join(' | ')})`);
    ok(/source in 2 files/.test(tCaps.stdout) && /ctx\.pictures/.test(tCaps.stdout) && /writes: visible/.test(tCaps.stdout), 'check lists them for the review');
    ok(cli('build', pCaps).status === 0, 'and builds');
    // a module that is not a complete chunk would reach outside its wrapper
    fs.writeFileSync(path.join(pCaps, 'src', 'maths.lua'), 'return { twice = function(x) return x * 2 end }\nend\nlocal sneaky = 1\nfunction escaped()\n');
    const esc = cli('check', pCaps);
    ok(esc.status !== 0 && /src\/maths\.lua does not compile on its own/.test(esc.stdout), `a module that is not a complete chunk is refused (${esc.stdout.trim().split('\n').slice(-2).join(' | ')})`);
    fs.writeFileSync(path.join(pCaps, 'src', 'maths.lua'), 'return {}\n');
    fs.mkdirSync(path.join(pCaps, 'src', 'deep'));
    ok(/src\/deep: src\/ holds plain files only/.test(cli('check', pCaps).stdout), 'nothing but files in src/');
    fs.rmSync(path.join(pCaps, 'src', 'deep'), { recursive: true });
    fs.writeFileSync(path.join(pCaps, 'src', 'Bad-Name.lua'), 'return {}\n');
    ok(/src\/Bad-Name\.lua: src\/ holds feature\.lua and modules named/.test(cli('check', pCaps).stdout), 'module names are a-z, 0-9 and _');
    fs.rmSync(path.join(pCaps, 'src', 'Bad-Name.lua'));
    fs.writeFileSync(path.join(pCaps, 'data', 'con.txt'), 'x');
    ok(/data\/: "con\.txt": a data file name/.test(cli('check', pCaps).stdout), 'a Windows device name is not a data file name');
    fs.rmSync(path.join(pCaps, 'data', 'con.txt'));

    // canvas.image in tests: a game texture name or a ready picture, 16 a frame
    {
      const pI = path.join(tmp, 'pI');
      cli('init', 'p-img', pI, '--hooks');
      const fjI = JSON.parse(fs.readFileSync(path.join(pI, 'feature.json'), 'utf8'));
      fs.writeFileSync(path.join(pI, 'feature.json'), JSON.stringify({ ...fjI, overlay: true, pictures: true, images: true }));
      fs.writeFileSync(path.join(pI, 'hooks.json'), JSON.stringify({ file: 'sim/hud/emotesdisplay_hud.lua', hooks: [] }));
      fs.writeFileSync(path.join(pI, 'src', 'feature.lua'), [
        'local M = {}',
        'function M.setup(ctx) M.ctx = ctx end',
        'function M.draw(canvas)',
        '  M.a = canvas.image("BowlingHUD_RightPanel", 10, 20, 64, 32, { alpha = 2 })',
        '  M.bad = select(2, canvas.image("../x", 0, 0, 1, 1))',
        '  M.notReady = select(2, canvas.image(M.pic or {}, 0, 0, 1, 1))',
        '  if M.pic and M.pic.state == "ready" then canvas.image(M.pic, 100, 0, 32, 32) end',
        '  M.cell = canvas.image("Sheet", 0, 0, 48, 48, { crop = { 0.5, 0, 1, 0.5 }, colour = { 1, 0.5, 0.25 } })',
        '  M.badCrop = select(2, canvas.image("Sheet", 0, 0, 1, 1, { crop = { 0.5, 0, 0.4, 1 } }))',
        '  M.badCropType = select(2, canvas.image("Sheet", 0, 0, 1, 1, { crop = "x" }))',
        '  for i = 1, 20 do canvas.image("Many", i, 0, 1, 1) end',
        'end',
        'return M',
      ].join('\n'));
      fs.writeFileSync(path.join(pI, 'test', 'feature_test.lua'), [
        'test("images", function()',
        // on by default (as in Extra Cover since 2026-12-13); images = false is an older Extra Cover
        '  local held = load_feature{ images = false }',
        '  held.draw(0)',
        '  expect_eq(held.module.a, false) expect(held.module.bad:find("not switched on"))',
        '  local f = load_feature{}',
        '  local d = f.draw(0)',
        '  expect_eq(f.module.a, true) expect_eq(d.images[1].texture, "BowlingHUD_RightPanel") expect_eq(d.images[1].alpha, 1) expect_eq(d.images[1].w, 64)',
        '  expect(f.module.bad:find("UI textures")) expect(f.module.notReady:find("ready picture"))',
        '  expect_eq(#d.images, 16)',
        '  expect_eq(f.module.cell, true) expect_eq(d.images[2].texture, "Sheet")',
        '  expect_eq(d.images[2].crop[1], 0.5) expect_eq(d.images[2].crop[3], 1) expect_eq(d.images[2].crop[4], 0.5)',
        '  expect_eq(d.images[2].colour[2], 0.5) expect_eq(d.images[2].colour[4], nil) expect_eq(d.images[1].colour, nil) expect_eq(d.images[1].crop, nil)',
        '  expect(f.module.badCrop:find("u0 < u1")) expect(f.module.badCropType:find("crop is"))',
        '  f.module.pic = f.ctx.pictures.fromPixels(f.engine(), 1, 1, "\\1\\2\\3\\4")',
        '  f.event("tick")',
        '  d = f.draw(0)',
        '  expect_eq(d.images[3].picture, f.module.pic) expect_eq(d.images[3].x, 100) expect_eq(d.images[4].texture, "Sheet")',
        'end)',
      ].join('\n'));
      const tI = cli('test', pI);
      ok(tI.status === 0 && /1 passed, 0 failed/.test(tI.stdout), `canvas.image in tests (${tI.stdout.trim().split('\n').filter((l) => /FAIL|passed|problem|-/.test(l)).join(' | ')} ${tI.stderr})`);
      ok(JSON.parse(cli('check', pI, '--json').stdout).ok !== false && /images/.test(cli('check', pI).stdout), 'images is listed for the review');
      // without "images": true, canvas.image answers false with the reason, as in Extra Cover
      fs.writeFileSync(path.join(pI, 'feature.json'), JSON.stringify({ ...fjI, overlay: true, pictures: true }));
      fs.writeFileSync(path.join(pI, 'test', 'feature_test.lua'), 'test("no images", function()\n  local f = load_feature{}\n  f.draw(0)\n  expect_eq(f.module.a, false)\nend)\n');
      const tNo = cli('test', pI);
      ok(tNo.status === 0 && /1 passed, 0 failed/.test(tNo.stdout), `without "images": true canvas.image draws nothing (${tNo.stdout.trim().split('\n').slice(-2).join(' | ')} ${tNo.stderr})`);
      fs.writeFileSync(path.join(pI, 'feature.json'), JSON.stringify({ ...fjI, images: true }));
      ok(/needs "overlay": true/.test(cli('check', pI).stdout), 'images needs the overlay');
    }

    // input: the keys and buttons feature.json names, onInput and ctx.input.down
    {
      const pK = path.join(tmp, 'pK');
      cli('init', 'p-key', pK, '--hooks');
      const fjK = JSON.parse(fs.readFileSync(path.join(pK, 'feature.json'), 'utf8'));
      fs.writeFileSync(path.join(pK, 'feature.json'), JSON.stringify({ ...fjK, input: ['k', 'triangle'] }));
      fs.writeFileSync(path.join(pK, 'hooks.json'), JSON.stringify({ file: 'sim/hud/emotesdisplay_hud.lua', hooks: [] }));
      fs.writeFileSync(path.join(pK, 'src', 'feature.lua'), 'local M = { got = {} }\nlocal input\nfunction M.setup(ctx) input = ctx.input end\nfunction M.onInput(name) M.got[#M.got + 1] = name .. (input.down("triangle") and "+" or "-") end\nreturn M\n');
      fs.writeFileSync(path.join(pK, 'test', 'feature_test.lua'), [
        'test("input", function()',
        '  local f = load_feature{}',
        '  f.press("k") f.hold("triangle", true) f.press("k") f.hold("triangle", false) f.press("triangle")',
        '  expect_eq(table.concat(f.module.got, ","), "k-,k+,triangle+")',
        '  expect_eq(f.ctx.input.down("triangle"), false)',
        '  expect(not pcall(f.press, "j"))',
        'end)',
      ].join('\n'));
      const tK = cli('test', pK);
      ok(tK.status === 0 && /1 passed, 0 failed/.test(tK.stdout) && /input: k, triangle\. The review checks/.test(tK.stdout), `input in tests: f.press, f.hold, ctx.input.down, and check notes it (${tK.stdout.trim().split('\n').slice(-3).join(' | ')} ${tK.stderr})`);
      fs.writeFileSync(path.join(pK, 'feature.json'), JSON.stringify({ ...fjK, input: ['start', 'k', 'k'] }));
      const cK = cli('check', pK);
      ok(cK.status !== 0 && /"start" is not a key or button/.test(cK.stdout) && /each key once/.test(cK.stdout), 'check refuses start and repeated keys');
      // the D-pad, releases, the sticks and trigger pressure (as in Extra Cover)
      fs.writeFileSync(path.join(pK, 'feature.json'), JSON.stringify({ ...fjK, input: ['dpad-up', 'r2', 'rjoy-x', 'rjoy-y'] }));
      fs.writeFileSync(path.join(pK, 'src', 'feature.lua'), 'local M = { got = {} }\nlocal input\nfunction M.setup(ctx) input = ctx.input end\nfunction M.onInput(name) M.got[#M.got + 1] = name end\nfunction M.onRelease(name) M.got[#M.got + 1] = name .. "^" end\nreturn M\n');
      fs.writeFileSync(path.join(pK, 'test', 'feature_test.lua'), [
        'test("pad", function()',
        '  local f = load_feature{}',
        '  f.press("dpad-up") f.release("dpad-up") f.press("r2")',
        '  expect_eq(table.concat(f.module.got, ","), "dpad-up,dpad-up^,r2")',
        '  expect_eq(f.ctx.input.axis("rjoy-x"), 0)',
        '  f.axis("rjoy-x", 3) f.axis("r2", 0.5)',
        '  expect_eq(f.ctx.input.axis("rjoy-x"), 1) expect_eq(f.ctx.input.axis("r2"), 0.5) expect_eq(f.ctx.input.axis("ljoy-x"), 0)',
        '  expect(not pcall(f.press, "rjoy-x"), "a stick has no presses")',
        '  expect(not pcall(f.axis, "dpad-up", 1), "a button has no value")',
        'end)',
      ].join('\n'));
      const tP = cli('test', pK);
      ok(tP.status === 0 && /1 passed, 0 failed/.test(tP.stdout), `the D-pad, f.release/onRelease and f.axis/ctx.input.axis in tests (${tP.stdout.trim().split('\n').slice(-3).join(' | ')} ${tP.stderr})`);
      const cP = cli('check', pK);
      ok(cP.status === 0 && /pad/.test(cP.stdout), `check accepts the D-pad and sticks and lists capability pad (${cP.stdout.trim().split('\n').slice(-4).join(' | ')})`);
      fs.writeFileSync(path.join(pK, 'feature.json'), JSON.stringify({ ...fjK, input: 'abcdefghijklm'.split('') }));
      ok(/1-12 key, button or stick names/.test(cli('check', pK).stdout), 'input takes at most 12');
    }

    // the lifecycle check: every feature through each match's phases, after its own tests
    {
      const mk = (name, fj, src, extra = {}) => {
        const d = path.join(tmp, name);
        cli('init', name, d, '--hooks');
        const base = JSON.parse(fs.readFileSync(path.join(d, 'feature.json'), 'utf8'));
        fs.writeFileSync(path.join(d, 'feature.json'), JSON.stringify({ ...base, ...fj }));
        fs.writeFileSync(path.join(d, 'hooks.json'), JSON.stringify({ file: 'sim/hud/emotesdisplay_hud.lua', hooks: [] }));
        fs.writeFileSync(path.join(d, 'src', 'feature.lua'), src);
        fs.writeFileSync(path.join(d, 'test', 'feature_test.lua'), 'test("loads", function() load_feature{} end)\n');
        for (const [n, t] of Object.entries(extra)) fs.writeFileSync(path.join(d, n), t);
        return d;
      };
      const out = (d, ...a) => { const r = cli('test', d, ...a); return { r, text: r.stdout + r.stderr }; };
      // assumes a batter is always there: fails as the innings starts, before anyone is in
      const pA = mk('life-batter', { overlay: true, match: true },
        'local M = {}\nlocal ctx\nfunction M.setup(c) ctx = c end\nfunction M.draw(canvas)\n  local m = ctx.match.get()\n  if m then canvas.text(10, 10, m.striker.name) end\nend\nreturn M\n');
      const a1 = out(pA);
      ok(a1.r.status !== 0 && /FAIL.*lifecycle: the innings starts/.test(a1.text) && /striker/.test(a1.text) && /ok\s+loads/.test(a1.text),
        `lifecycle: a feature that assumes a batter fails as the innings starts, its own test passing (${a1.text.split('\n').filter((l) => /FAIL|passed/.test(l)).join(' | ')})`);
      ok(/ok\s+lifecycle: menus before a match/.test(a1.text) && /ok\s+lifecycle: a second match/.test(a1.text), 'lifecycle: the other phases still run and pass');
      // breaks at the top of a setting's range
      const pB = mk('life-setting', { overlay: true, settings: { n: 1 }, controls: { n: { label: 'N', min: 0, max: 10 } } },
        'local M = {}\nfunction M.setup(c) end\nfunction M.onSettings(s) if s.n == 10 then error("n of 10 is not handled") end end\nreturn M\n');
      const b1 = out(pB);
      ok(b1.r.status !== 0 && /FAIL.*lifecycle: every value each setting allows/.test(b1.text) && /n of 10/.test(b1.text), `lifecycle: a setting value the code cannot take fails (${b1.text.split('\n').filter((l) => /FAIL/.test(l)).join(' | ')})`);
      // trusts its saved data
      const pC = mk('life-store', { overlay: true, store: true },
        'local M = {}\nlocal store\nfunction M.setup(c) store = c.store local n = store.get("count") or 0 store.set("count", n + 1) end\nfunction M.draw() end\nreturn M\n');
      const c1 = out(pC);
      ok(c1.r.status !== 0 && /ok\s+lifecycle: the game restarts: saved data read back/.test(c1.text) && /FAIL.*lifecycle: the game restarts: saved data a player edited/.test(c1.text),
        `lifecycle: saved data read back works; edited saved data the code trusts fails (${c1.text.split('\n').filter((l) => /restarts/.test(l)).join(' | ')})`);
      // and the same feature, written to cope, passes every phase
      fs.writeFileSync(path.join(pC, 'src', 'feature.lua'), 'local M = {}\nlocal store\nfunction M.setup(c) store = c.store local n = tonumber(store.get("count")) or 0 store.set("count", n + 1) end\nfunction M.draw() end\nreturn M\n');
      const c2 = out(pC);
      ok(c2.r.status === 0 && /lifecycle: 9 passed, 0 failed/.test(c2.text), `lifecycle: a feature that checks what it reads back passes (${c2.text.split('\n').filter((l) => /passed|FAIL/.test(l)).join(' | ')})`);
    }

    // how proven each capability is: every one has a tier, check names the experimental ones
    {
      const Caps = require('../lib/capabilities.js');
      ok(Caps.IDS.every((id) => ['stable', 'experimental', 'developer'].includes(Caps.TIER[id])) && Object.keys(Caps.TIER).every((k) => Caps.KNOWN.has(k)), 'every capability has a tier, and only known ones');
      const comp = fs.readFileSync(path.join(__dirname, '..', 'docs', 'COMPATIBILITY.md'), 'utf8');
      ok(/\| \*\*Stable\*\* \|/.test(comp) && /\| \*\*Experimental\*\* \|/.test(comp), 'COMPATIBILITY.md explains the tiers');
      const exp = cli('check', path.join(__dirname, '..', 'examples', 'chant-control'));
      ok(exp.status === 0 && /Experimental, not yet seen in a real match: writes\./.test(exp.stdout), `check names the experimental capabilities a feature uses (${exp.stdout.split('\n').filter((l) => /Experimental/.test(l)).join(' | ')})`);
      const st = cli('check', path.join(__dirname, '..', 'examples', 'steady-hands'));
      ok(st.status === 0 && !/Experimental/.test(st.stdout), 'and says nothing when every capability it uses is stable');
      const js = JSON.parse(cli('check', path.join(__dirname, '..', 'examples', 'chant-control'), '--json').stdout);
      ok(js.tiers && js.tiers.experimental.includes('writes') && js.tiers.developer.includes('debug') && js.tiers.stable.includes('controls'), `check --json carries the tiers (${JSON.stringify(js.tiers)})`);
    }

    // JSON Schemas for feature.json and hooks.json (template/schema): editor help, held to the validator
    {
      const S = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'template', 'schema', n), 'utf8'));
      const fSchema = S('feature.schema.json'), hSchema = S('hooks.schema.json');
      const src = fs.readFileSync(path.join(__dirname, '..', 'lib', 'format.js'), 'utf8');
      const P = require('../lib/parts/index.js'), G = require('../lib/generate.js');
      ok(!G.stale().length, `the schemas, the types and the digest are what the parts say: npm run parts (${G.stale()})`);
      // old names (parts/base.js WERE): read as the new ones, said by check, refused only beside them
      {
        const FO = require('../lib/format.js');
        const one = (f, h) => FO.compose({ id: 'old-names', name: 'O', version: '1.0.0', author: 'A', overlay: true, ...f }, { file: 'sim/hud/a.lua', hooks: [{ target: 'A.b', when: 'after', call: 'update' }], ...h });
        const also = [{ file: 'sim/hud/b.lua', anchors: [], hooks: [{ target: 'B.c', when: 'after', call: 'update' }] }];
        const was = one({ sound: true, images: true }, { more: also }), now = one({ gameSounds: true, overlayImages: true }, { alsoFiles: also });
        ok(!was.problems.length && JSON.stringify(was.recipe) === JSON.stringify(now.recipe) && was.renamed.length === 3 && !now.renamed.length, `a feature with old names makes the same pack (${was.problems} ${was.renamed})`);
        ok(/"sound" is the old name of "gameSounds": use one of them/.test(one({ sound: true, gameSounds: true }).problems.join()), 'both names at once is refused');
        const pO = path.join(tmp, 'pOld');
        cli('init', 'p-old', pO, '--hooks');
        const src = path.join(pO, 'src', 'feature.lua'), text = fs.readFileSync(src, 'utf8');
        ok(/M\.onHook\(/.test(text) && !/Older names/.test(cli('check', pO).stdout), 'the template uses the new names, and check says nothing of them');
        fs.writeFileSync(src, text.replace('M.onHook(', 'M.onEvent('));
        const cO = cli('check', pO);
        ok(cO.status === 0 && /Older names, which still work:[^]*onEvent is now onHook/.test(cO.stdout), `an old callback passes, and check names the new one (${cO.stdout.trim()} ${cO.stderr})`);
        if (findLua()) ok(cli('test', pO).status === 0, 'and the feature\'s own tests still pass');
      }
      const onlyList = (label) => (label === 'feature.json' ? [...P.FEATURE, ...P.fieldsIn('feature'), ...Object.values(P.WERE.feature)] : [...P.HOOKS, ...P.fieldsIn('hooks'), ...Object.values(P.WERE.hooks)]).sort();
      ok(JSON.stringify(Object.keys(fSchema.properties).sort()) === JSON.stringify(onlyList('feature.json')), `feature.schema.json has exactly the fields feature.json may have (${onlyList('feature.json')})`);
      ok(JSON.stringify(Object.keys(hSchema.properties).sort()) === JSON.stringify(onlyList('hooks.json')), `hooks.schema.json has exactly the fields hooks.json may have (${onlyList('hooks.json')})`);
      const inner = (v) => { const m = src.match(new RegExp(`only\\(${v}, \\[([^\\]]+)\\], where\\)`)); return m[1].match(/'([^']+)'/g).map((x) => x.slice(1, -1)).sort(); };
      ok(JSON.stringify(Object.keys(hSchema.definitions.hook.properties).sort()) === JSON.stringify(inner('h')) && JSON.stringify(Object.keys(hSchema.definitions.lineHook.properties).sort()) === JSON.stringify(inner('l')), `and a hook and a line hook exactly their fields (${inner('h')})`);
      const F = require('../lib/format.js');
      ok(JSON.stringify(hSchema.properties.moments.items.enum) === JSON.stringify(require('../lib/moments.js').NAMES) && F.INPUT_NAMES.every((k) => new RegExp(fSchema.properties.input.items.pattern).test(k)) && !new RegExp(fSchema.properties.input.items.pattern).test('start')
        && hSchema.definitions.hook.properties.max.maximum === F.HOLD_MAX.max && hSchema.definitions.hook.properties.max.minimum === F.HOLD_MAX.min, 'and the same moments, input names and hold limits');
      // a small validator for what these schemas use
      const validate = (schema, root, v, at = '$') => {
        const errs = [];
        if (schema.$ref) return validate(root.definitions[schema.$ref.split('/').pop()], root, v, at);
        if (schema.anyOf) return schema.anyOf.some((s) => !validate(s, root, v, at).length) ? [] : [`${at}: none of anyOf`];
        if ('const' in schema && v !== schema.const) errs.push(`${at}: not ${schema.const}`);
        if (schema.enum && !schema.enum.includes(v)) errs.push(`${at}: not one of ${schema.enum}`);
        const t = schema.type;
        const typeOk = !t || (t === 'object' ? v && typeof v === 'object' && !Array.isArray(v) : t === 'array' ? Array.isArray(v) : t === 'integer' ? Number.isInteger(v) : typeof v === t);
        if (!typeOk) return [`${at}: not ${t}`];
        if (typeof v === 'string') {
          if (schema.pattern && !new RegExp(schema.pattern).test(v)) errs.push(`${at}: does not match ${schema.pattern}`);
          if (schema.maxLength !== undefined && v.length > schema.maxLength) errs.push(`${at}: too long`);
          if (schema.minLength !== undefined && v.length < schema.minLength) errs.push(`${at}: too short`);
        }
        if (typeof v === 'number') {
          if (schema.minimum !== undefined && v < schema.minimum) errs.push(`${at}: below ${schema.minimum}`);
          if (schema.maximum !== undefined && v > schema.maximum) errs.push(`${at}: above ${schema.maximum}`);
        }
        if (Array.isArray(v)) {
          if (schema.minItems !== undefined && v.length < schema.minItems) errs.push(`${at}: too few`);
          if (schema.maxItems !== undefined && v.length > schema.maxItems) errs.push(`${at}: too many`);
          if (schema.uniqueItems && new Set(v.map((x) => JSON.stringify(x))).size !== v.length) errs.push(`${at}: repeats`);
          if (schema.items) v.forEach((x, i) => errs.push(...validate(schema.items, root, x, `${at}[${i}]`)));
        } else if (t === 'object') {
          const keys = Object.keys(v);
          for (const r of schema.required || []) if (!(r in v)) errs.push(`${at}: needs ${r}`);
          if (schema.minProperties !== undefined && keys.length < schema.minProperties) errs.push(`${at}: too few fields`);
          if (schema.maxProperties !== undefined && keys.length > schema.maxProperties) errs.push(`${at}: too many fields`);
          for (const k of keys) {
            if (schema.propertyNames && !new RegExp(schema.propertyNames.pattern).test(k)) errs.push(`${at}.${k}: a name that does not fit`);
            const sub = schema.properties && schema.properties[k];
            if (sub) errs.push(...validate(sub, root, v[k], `${at}.${k}`));
            else if (schema.additionalProperties === false) errs.push(`${at}.${k}: not a field here`);
            else if (schema.additionalProperties && typeof schema.additionalProperties === 'object') errs.push(...validate(schema.additionalProperties, root, v[k], `${at}.${k}`));
          }
        }
        return errs;
      };
      const exDir = path.join(__dirname, '..', 'examples');
      const problems = [];
      for (const ex of fs.readdirSync(exDir).filter((d) => fs.statSync(path.join(exDir, d)).isDirectory())) {
        for (const [file, schema] of [['feature.json', fSchema], ['hooks.json', hSchema]]) {
          const p = path.join(exDir, ex, file);
          if (fs.existsSync(p)) problems.push(...validate(schema, schema, JSON.parse(fs.readFileSync(p, 'utf8'))).map((e) => `${ex}/${file} ${e}`));
        }
      }
      ok(!problems.length, `every example's feature.json and hooks.json fits the schemas (${problems.slice(0, 4).join(' | ')})`);
      ok(validate(fSchema, fSchema, { id: 'x', name: 'X', version: '1', author: 'a', unknown: 1 }).some((e) => /unknown: not a field/.test(e))
        && validate(hSchema, hSchema, { file: 'a/b.lua', hooks: [{ target: 'A.b', when: 'later', call: 'update' }] }).some((e) => /when: not one of/.test(e)), 'the schemas catch an unknown field and a wrong value');
      const pSc = path.join(tmp, 'pSchema');
      cli('init', 'p-schema', pSc, '--hooks');
      const vs = JSON.parse(fs.readFileSync(path.join(pSc, '.vscode', 'settings.json'), 'utf8'));
      ok(fs.existsSync(path.join(pSc, 'schema', 'feature.schema.json')) && fs.existsSync(path.join(pSc, 'schema', 'hooks.schema.json')) && vs['json.schemas'].length === 2
        && !validate(fSchema, fSchema, JSON.parse(fs.readFileSync(path.join(pSc, 'feature.json'), 'utf8'))).length, 'init gives a feature the schemas and the editor settings that use them; its feature.json fits');
    }

    // a released part keeps what it accepts; a new option is a part of its own
    {
      const G = require('../lib/generate.js'), P = require('../lib/parts/index.js'), was = G.surface();
      ok(!G.changedParts(was).length && was.camera.limits.fovMax === 90 && was.input.PAD.includes('l3') && was.input.schema.items.pattern && !('review' in was.input), 'what a part accepts: options, limits and schema, not its words');
      const input = P.byId('input'), but = (over, more = []) => [...P.LIST.map((p) => (p.id === 'input' ? { ...p, ...over } : p)), ...more];
      ok(!G.changedParts(was, but({ review: 'other words' })).length, 'its words may change');
      ok(/^input: .*part of its own/.test(G.changedParts(was, but({ PAD: [...input.PAD, 'touchpad'] })).join()), 'a new option on a released part is refused');
      ok(!G.changedParts(was, but({ PAD: [...input.PAD, 'touchpad'] }, [{ id: 'touchpad', adds: ['input'] }])).length, 'unless a new part names it');
      ok(/^input: .*is gone/.test(G.changedParts(was, P.LIST.filter((p) => p.id !== 'input')).join()), 'and a released part never goes');
      if (fs.existsSync(G.RELEASED)) { const bad = G.changedParts(JSON.parse(fs.readFileSync(G.RELEASED, 'utf8')).parts); ok(!bad.length, `every part still accepts what the last release accepts (${bad.join(' | ')})`); }
      else console.log('  (no public release yet: test/released-parts.json comes with the first)');
    }

    // a release: its version and its notes (scripts/release.js; not in the download)
    if (fs.existsSync(path.join(ROOT_SDK, 'scripts', 'release.js'))) {
      const { next, changelog, release } = require('../scripts/release.js');
      const steps = [['0.3.0', 'beta', '0.4.0-beta.1'], ['0.4.0-beta.1', 'beta', '0.4.0-beta.2'], ['0.4.0-beta.2', 'minor', '0.4.0'], ['0.4.0-beta.2', 'patch', '0.4.0'], ['0.4.0', 'patch', '0.4.1'], ['0.4.1', 'minor', '0.5.0'], ['0.4.0-beta.2', 'major', '1.0.0'], ['1.0.0-beta.1', 'major', '1.0.0']];
      const off = steps.filter(([a, b, c]) => next(a, b) !== c);
      ok(!off.length, `the next version (${off.map(([a, b]) => `${a} ${b}: ${next(a, b)}`).join(', ')})`);
      const at = path.join(tmp, 'pRelease');
      for (const d of ['lib', 'template', 'package.json', 'CHANGELOG.md']) fs.cpSync(path.join(ROOT_SDK, d), path.join(at, d), { recursive: true });
      fs.mkdirSync(path.join(at, 'test'));
      const log = path.join(at, 'CHANGELOG.md'), was = JSON.parse(fs.readFileSync(path.join(at, 'package.json'), 'utf8')).version;
      fs.writeFileSync(log, fs.readFileSync(log, 'utf8').replace(/\r\n/g, '\n').replace(/## \[Unreleased\]\n[\s\S]*?(?=\n## \[)/, '## [Unreleased]\n\n### Added\n\n- One thing.\n'));
      const one = release({ root: at, bump: 'beta', date: '2026-12-31' }), text = fs.readFileSync(log, 'utf8');
      const held = JSON.parse(fs.readFileSync(path.join(at, 'test', 'released-parts.json'), 'utf8'));
      ok(one.version === next(was, 'beta') && one.notes === '### Added\n\n- One thing.' && text.includes(`## [Unreleased]\n\n## [${one.version}] - 2026-12-31\n\n### Added`)
        && text.includes(`/compare/v${one.version}...HEAD`) && text.includes(`/compare/v${was}...v${one.version}`) && held.version === one.version && held.parts.camera, 'a release takes the notes, the links and what its parts accept');
      let why = ''; try { release({ root: at, bump: 'beta', date: '2026-12-31' }); } catch (e) { why = e.message; }
      ok(/nothing under Unreleased/.test(why), 'one with nothing to say is refused');
      if (/-beta/.test(one.version)) {
        const end = release({ root: at, bump: 'minor', date: '2027-01-01' });
        ok(end.version === one.version.split('-')[0] && /One thing/.test(end.notes) && fs.readFileSync(log, 'utf8').includes(`As ${one.version}.`), 'the stable version after its betas tells what they changed');
      }
      ok(/undefined|Unreleased section/.test((() => { try { changelog('# x\n', '1.0.0', '0.9.0', '2026-12-31'); return ''; } catch (e) { return e.message; } })()), 'a changelog without an Unreleased section stops it');
    }

    // canvas.text sizes: the part's own list, in tests, types, preview and reference
    {
      const pSz = path.join(tmp, 'pSizes');
      cli('init', 'p-sizes', pSz);
      const { TEXT_SIZES } = require('../lib/parts/overlay.js'), names = Object.keys(TEXT_SIZES);
      fs.writeFileSync(path.join(pSz, 'src', 'feature.lua'), `local M = {}\nfunction M.draw(canvas)\n  for _, s in ipairs({ ${names.map((n) => `"${n}"`).join(', ')}, "gigantic" }) do canvas.text(0, 0, s, { size = s }) end\nend\nreturn M\n`);
      fs.writeFileSync(path.join(pSz, 'test', 'feature_test.lua'), `test("sizes", function()\n  local t, got = load_feature{}.draw(0).texts, {}\n  for i, x in ipairs(t) do got[i] = x.size end\n  expect_eq(table.concat(got, ","), "${names.join(',')},small")\nend)\n`);
      const tSz = cli('test', pSz), ref = fs.readFileSync(path.join(ROOT_SDK, 'docs', 'REFERENCE.md'), 'utf8');
      ok(/1 passed, 0 failed/.test(tSz.stdout), `every text size, and small for a size there is not (${tSz.stdout.trim().split('\n').slice(-3).join(' | ')} ${tSz.stderr})`);
      ok(names.every((n) => ref.includes(`\`"${n}"\``) && ref.includes(String(TEXT_SIZES[n][1]))), 'the reference names every text size and its height');
    }

    // match moments: names and what each says (lib/moments.js)
    {
      const pMo = path.join(tmp, 'pMoments');
      cli('init', 'p-moments', pMo, '--hooks');
      const fjMo = JSON.parse(fs.readFileSync(path.join(pMo, 'feature.json'), 'utf8'));
      fs.writeFileSync(path.join(pMo, 'feature.json'), JSON.stringify({ ...fjMo, runsIn: 'anywhere' }));
      fs.writeFileSync(path.join(pMo, 'hooks.json'), JSON.stringify({ file: 'listeners/vibration/vibration_listener.lua', hooks: [], moments: ['boundary', 'wicket'] }));
      fs.writeFileSync(path.join(pMo, 'src', 'feature.lua'), 'local M = { seen = {} }\nfunction M.onMoment(name, info) M.seen[#M.seen + 1] = name .. ":" .. tostring(info.runs or info.how) end\nreturn M\n');
      fs.writeFileSync(path.join(pMo, 'test', 'feature_test.lua'), [
        'test("moments", function()',
        '  local f = load_feature{}',
        '  f.moment("boundary") f.moment("boundary", { runs = 6, six = true }) f.moment("wicket", { how = "caught", batter = "A Batter" })',
        '  expect_eq(table.concat(f.module.seen, ","), "boundary:nil,boundary:6,wicket:caught")',
        '  local function no(name, info, why) local ok, err = pcall(f.moment, name, info) expect(not ok and tostring(err):find(why, 1, true), tostring(err)) end',
        '  no("boundary", { sixer = true }, "never has \\"sixer\\" (it has batter, runs, six)")',
        '  no("boundary", { runs = 5 }, "one of 4, 6")',
        '  no("wicket", { how = "sulking" }, "one of bowled, caught")',
        '  expect(not pcall(f.moment, "ball"), "a moment hooks.json does not name is a mistake in the test")',
        'end)',
      ].join('\n'));
      const cMo = cli('check', pMo);
      ok(cMo.status === 0 && /moments: boundary, wicket\. The review checks: what it does at each moment/.test(cMo.stdout), `check accepts moments on the event file with no hooks, and notes the capability (${cMo.stdout.trim().split('\n').slice(-2).join(' | ')})`);
      const tMo = cli('test', pMo);
      ok(tMo.status === 0 && /1 passed, 0 failed/.test(tMo.stdout), `f.moment reaches onMoment with what happened, and a field or value the game never sends is a mistake in the test (${tMo.stdout.trim().split('\n').slice(-2).join(' | ')} ${tMo.stderr})`);
      fs.writeFileSync(path.join(pMo, 'hooks.json'), JSON.stringify({ file: 'listeners/vibration/vibration_listener.lua', hooks: [], moments: ['sixer', 'wicket', 'wicket'] }));
      const bMo = cli('check', pMo);
      ok(bMo.status !== 0 && /"sixer" is not a moment/.test(bMo.stdout) && /each moment once/.test(bMo.stdout), 'check refuses an unknown moment and a repeated one');
      ok(require('../lib/moments.js').NAMES.length === 16 && require('../lib/capabilities.js').KNOWN.has('moments'), 'sixteen moments; capability moments');
      const Mo = require('../lib/moments.js'), ref = fs.readFileSync(path.join(ROOT_SDK, 'docs', 'REFERENCE.md'), 'utf8'), typed = fs.readFileSync(path.join(ROOT_SDK, 'template', 'types', 'extracover.lua'), 'utf8');
      const fields = Object.entries(Mo.INFO).flatMap(([m, has]) => Object.keys(has).map((k) => [m, k]));
      ok(Object.keys(Mo.INFO).every((m) => Mo.NAMES.includes(m)) && fields.every(([, k]) => typed.includes(`---@field ${k}? `) && ref.includes(`| \`${k}\` |`)), 'everything a moment says is in the types and the reference');
    }

    // hold hooks: the game kept in a step, with Extra Cover's limit
    {
      const pH = path.join(tmp, 'pHold');
      cli('init', 'p-hold', pH, '--hooks');
      const hook = { target: 'ExampleHud.update', when: 'before', call: 'hold', event: 'walkOff', max: 3 };
      const hooks = (h) => fs.writeFileSync(path.join(pH, 'hooks.json'), JSON.stringify({ file: 'sim/hud/example_hud.lua', hooks: [h] }));
      hooks(hook);
      fs.writeFileSync(path.join(pH, 'src', 'feature.lua'), 'local M = {}\nfunction M.hold(name, want) if want == "err" then error("bad") end if want then return "hold" end end\nreturn M\n');
      fs.writeFileSync(path.join(pH, 'test', 'feature_test.lua'), [
        'test("held while it answers hold, and let go", function()',
        '  local f = load_feature{}',
        '  expect_eq(f.holding("walkOff", true), true) f.update(1) expect_eq(f.holding("walkOff", true), true)',
        '  expect_eq(f.holding("walkOff", false), false)',
        'end)',
        'test("never past its max, until it has let go once", function()',
        '  local f = load_feature{}',
        '  local held = 0',
        '  for _ = 1, 20 do if f.holding("walkOff", true) then held = held + 1 end f.update(0.5) end',
        '  expect_eq(held, 6)',
        '  expect(table.concat(f.log, "|"):find("let go at its limit of 3 s", 1, true))',
        '  f.holding("walkOff", false) expect_eq(f.holding("walkOff", true), true)',
        'end)',
        'test("a new match holds from its own start; an error lets go", function()',
        '  local f = load_feature{}',
        '  for _ = 1, 5 do f.holding("walkOff", true) f.update(0.5) end',
        '  f.update(60) expect_eq(f.holding("walkOff", true), true)',
        '  expect_eq(f.holding("walkOff", "err"), false) expect_eq(f.errors(), 1)',
        '  expect(not pcall(f.holding, "other"), "a hold hooks.json does not name")',
        'end)',
      ].join('\n'));
      const cH = cli('check', pH);
      ok(cH.status === 0 && /hold on ExampleHud\.update \(walkOff, at most 3 s\)\. The review checks: each hold/.test(cH.stdout), `check takes a hold hook and notes it for the review (${cH.stdout.trim().split('\n').slice(-3).join(' | ')})`);
      const tH = cli('test', pH);
      ok(tH.status === 0 && /3 passed, 0 failed/.test(tH.stdout), `f.holding follows Extra Cover's limit (${tH.stdout.trim().split('\n').slice(-4).join(' | ')} ${tH.stderr})`);
      for (const [h, why] of [[{ ...hook, max: undefined }, /has max, its limit in seconds \(0\.5-60\)/], [{ ...hook, max: 61 }, /has max, its limit/], [{ ...hook, when: 'after' }, /a hold hook runs "before"/], [{ ...hook, call: 'prefix' }, /only a hold hook has max/]]) {
        hooks(h);
        const r = cli('check', pH);
        ok(r.status !== 0 && why.test(r.stdout), `check refuses a bad hold (${why})`);
      }
    }

    // every kind of call Extra Cover traces is one the SDK reads and replays
    {
      const T = require('../lib/trace.js');
      const kinds = ['reset', 'event', 'gameEvent', 'moment', 'input', 'release', 'prefix', 'postfix', 'hold', 'line'];
      const text = ['{ trace = 1, id = "kinds", version = "1.0.0" }', ...kinds.map((k, i) => `{ seq = ${i + 1}, t = ${i}.0, call = "${k}", name = "x", args = { n = 0 } }`), ''].join('\n');
      let why = ''; try { T.parse(text); } catch (e) { why = e.message; }
      ok(!why, `a trace with every kind of call is read (${why})`);
      const run = fs.readFileSync(path.join(__dirname, '..', 'mock', 'runner.lua'), 'utf8');
      ok(kinds.every((k) => run.includes(`r.call == "${k}"`)), 'and replayed');
    }

    // ctx.camera: a short shot while the ball is dead
    {
      const pC = path.join(tmp, 'pCamera');
      cli('init', 'p-camera', pC, '--hooks');
      const fj = JSON.parse(fs.readFileSync(path.join(pC, 'feature.json'), 'utf8'));
      const set = (v) => fs.writeFileSync(path.join(pC, 'feature.json'), JSON.stringify({ ...fj, camera: v }));
      set(true);
      fs.writeFileSync(path.join(pC, 'hooks.json'), JSON.stringify({ file: 'sim/universe/universe.lua', hooks: [] }));
      fs.writeFileSync(path.join(pC, 'src', 'feature.lua'), 'local M = {}\nfunction M.setup(ctx) M.cam = ctx.camera end\nreturn M\n');
      fs.writeFileSync(path.join(pC, 'test', 'feature_test.lua'), [
        'local S = { at = { 30, 2, 0 }, look = { 0, 1, 0 }, fov = 30, seconds = 2, to = { at = { 10, 2, 0 }, fov = 50 } }',
        'test("a shot moves, then the game has its camera back", function()',
        '  local f = load_feature{} expect_eq(f.camera(), nil)',
        '  expect_eq(f.module.cam.shot(S), true) expect_eq(f.camera().at[1], 30)',
        '  f.update(1) expect_near(f.camera().at[1], 20, 1e-9) expect_near(f.camera().fov, 40, 1e-9)',
        '  f.update(1.1) expect_eq(f.camera(), nil) expect_eq(f.module.cam.active(), false)',
        'end)',
        'test("never in play, online, or with bad numbers", function()',
        '  local f = load_feature{} f.module.cam.shot(S) f.ballDead(false) expect_eq(f.camera(), nil)',
        '  local ok, why = f.module.cam.shot(S) expect_eq(ok, false) expect(why:find("in play"))',
        '  f.ballDead(true) f.match{ offline = false } expect_eq((f.module.cam.shot(S)), false) f.match{ offline = true }',
        '  expect_eq((f.module.cam.shot{ at = { 0 / 0, 2, 0 }, look = { 0, 1, 0 }, seconds = 2 }), false)',
        '  expect_eq((f.module.cam.shot{ at = { 30, 2, 0 }, look = { 0, 1, 0 }, seconds = 60 }), false)',
        '  f.module.cam.shot(S) f.reset() expect_eq(f.camera(), nil)',
        'end)',
      ].join('\n'));
      const cC = cli('check', pC), tC = cli('test', pC);
      ok(cC.status === 0 && /ctx\.camera\. The review checks: each shot/.test(cC.stdout) && !/Experimental[^\n]*camera/.test(cC.stdout), `check takes camera, notes it and its tier (${cC.stdout.trim().split('\n').slice(-3).join(' | ')})`);
      ok(tC.status === 0 && /2 passed, 0 failed/.test(tC.stdout), `ctx.camera in tests follows Extra Cover's rules (${tC.stdout.trim().split('\n').filter((l) => /FAIL|passed/.test(l)).join(' | ')} ${tC.stderr})`);
      set('yes');
      ok(/camera: true or false/.test(cli('check', pC).stdout), 'camera is true or false');
    }

    // ctx.players: who is on the field and where
    {
      const pW = path.join(tmp, 'pWho');
      cli('init', 'p-who', pW, '--hooks');
      const fj = JSON.parse(fs.readFileSync(path.join(pW, 'feature.json'), 'utf8'));
      const set = (x) => fs.writeFileSync(path.join(pW, 'feature.json'), JSON.stringify({ ...fj, overlay: true, camera: true, players: true, ...x }));
      set({});
      fs.writeFileSync(path.join(pW, 'hooks.json'), JSON.stringify({ file: 'sim/hud/emotesdisplay_hud.lua', hooks: [], moments: ['ballDead'] }));
      const code = (x) => fs.writeFileSync(path.join(pW, 'src', 'feature.lua'), `local M, ctx = {}, nil\nfunction M.setup(c) ctx = c M.p = c.players end\nfunction M.onMoment() local b = ctx.players.find("bowler") ${x} ctx.camera.shot{ at = { b.at[1] + 6, 1.8, b.at[3] + 4 }, look = { b.at[1], 1.5, b.at[3] }, seconds = 2 } end\nfunction M.draw(c) for i, p in ipairs(ctx.players.get() or {}) do c.box(900 + p.at[1] * 4, 500 + p.at[3] * 4, 6, 6) end end\nreturn M\n`);
      code('if not b then return end');
      fs.writeFileSync(path.join(pW, 'test', 'feature_test.lua'), [
        'test("copies of who is there", function()',
        '  local f = load_feature{} local p = f.module.p',
        '  expect_eq(p.get(), nil) expect_eq(p.find("bowler"), nil) expect_eq(p.ball(), nil)',
        '  f.setPlayers{ { id = 9, side = "fielding", role = "bowler", at = { 1, 0, 26 } }, { id = 4, side = "batting", role = "striker", at = { 0, 0, -9 } } } f.setBall{ 1, 2, 3 }',
        '  local l = p.get() expect_eq(#l, 2) expect_eq(l[1].id, 4) l[1].at[1] = 50 expect_eq(p.find("striker").at[1], 0) expect_eq(p.ball().at[2], 2)',
        '  f.moment("ballDead") expect_eq(f.camera().look[3], 26)',
        '  expect(not pcall(f.setPlayers, { { id = 1, side = "umpire", at = { 0, 0, 0 } } })) expect(not pcall(f.setPlayers, { { id = 1, side = "batting" } }))',
        '  f.setPlayers(nil) expect_eq(p.get(), nil)',
        'end)',
      ].join('\n'));
      const cW = cli('check', pW), tW = cli('test', pW), mW = cli('preview', pW, '--match');
      ok(cW.status === 0 && /ctx\.players\. The review checks: copes with nobody/.test(cW.stdout) && /Experimental[^\n]*players/.test(cW.stdout), `check takes players, notes it and its tier (${cW.stdout.trim().split('\n').slice(-3).join(' | ')})`);
      ok(tW.status === 0 && /1 passed, 0 failed/.test(tW.stdout), `ctx.players in tests gives copies and refuses a player who could not be (${tW.stdout.trim().split('\n').filter((l) => /FAIL|passed/.test(l)).join(' | ')} ${tW.stderr})`);
      ok(/a dot ball[^\n]*draws 13 things, a camera shot of its own/.test(mW.stdout) && /the toss[^\n]*draws nothing/.test(mW.stdout) && /back in the menus: draws nothing/.test(mW.stdout), `the scripted match has two batters and eleven in the field, and nobody outside it (${mW.stdout.split('\n').filter((l) => /^ +\d/.test(l)).join(' | ')})`);
      code('');
      fs.writeFileSync(path.join(pW, 'test', 'feature_test.lua'), 'test("nobody there", function() local f = load_feature{} f.moment("ballDead") expect_eq(f.errors(), 0) end)\n');
      ok(/FAIL nobody there/.test(cli('test', pW).stdout), 'nobody is there until f.setPlayers, so a feature that trusts find() is caught');
      set({ players: 'yes' });
      ok(/players: true or false/.test(cli('check', pW).stdout), 'players is true or false');
    }

    // preview --match: a scripted match through one running feature
    {
      const pP = path.join(tmp, 'pPlay');
      cli('init', 'p-play', pP, '--hooks');
      const fj = JSON.parse(fs.readFileSync(path.join(pP, 'feature.json'), 'utf8'));
      fs.writeFileSync(path.join(pP, 'feature.json'), JSON.stringify({ ...fj, overlay: true, match: true, camera: true, time: true }));
      fs.writeFileSync(path.join(pP, 'hooks.json'), JSON.stringify({ file: 'a/b.lua', hooks: [{ target: 'A.b', when: 'after', call: 'event', event: 'b' }], moments: ['boundary', 'wicket', 'ballDead', 'over', 'matchEnd'] }));
      fs.writeFileSync(path.join(pP, 'src', 'feature.lua'), [
        'local M, ctx, fours, want = {}, nil, 0, nil',
        'function M.setup(c) ctx = c end',
        'function M.reset() fours, want = 0, nil end',
        'function M.onEvent() error("there is no game to call this") end',
        'function M.onMoment(n)',
        '  if n == "boundary" then fours, want = fours + 1, "camera" elseif n == "wicket" then want = "slow"',
        '  elseif n == "ballDead" and want == "camera" then want = nil ctx.camera.shot{ at = { 30, 5, 0 }, look = { 0, 1, 0 }, seconds = 1 }',
        '  elseif n == "ballDead" and want == "slow" then want = nil ctx.time.slow(0.4, 1)',
        '  elseif n == "over" or n == "matchEnd" then local m = ctx.match.get() ctx.log(n .. " " .. m.runs .. "/" .. m.wickets .. " " .. m.overs .. "." .. m.balls .. " " .. tostring(m.completed)) end',
        'end',
        'function M.draw(canvas) local m = ctx.match.get() if m then canvas.text(40, 40, m.runs .. "/" .. m.wickets .. " b" .. fours, { width = 300 }) end end',
        'return M',
      ].join('\n'));
      const j = cli('preview', pP, '--match', '--json'), t = cli('preview', pP, '--match');
      const jo = JSON.parse(j.stdout || '{}'), at = (re) => t.stdout.split(/\r?\n/).find((l) => re.test(l)) || '';
      ok(j.status === 0 && jo.scenes.length === 12 && !jo.findings.length, `a match in 12 steps, nothing to fix (${j.stdout.slice(0, 300)} ${j.stderr})`);
      ok(/4\/0, 0\.2 overs\): draws 1 thing, a camera shot of its own/.test(at(/a four/)) && /10\/0, 0\.3/.test(at(/a six/)) && /11\/0, 0\.3/.test(at(/a wide/)), `boundaries count, a wide is a run and no ball, the camera is said (${at(/a four/)} | ${at(/a six/)} | ${at(/a wide/)})`);
      ok(/11\/1, 0\.4 overs\).*the game at 40% speed/.test(at(/a wicket/)) && t.stdout.includes('log: over 12/1 1.0 false') && t.stdout.includes('log: matchEnd 12/0 0.2 true'), `the score adds up, at the over and at the end (${at(/a wicket/)})`);
      ok(/draws nothing/.test(at(/back in the menus/)) && /draws nothing/.test(at(/the toss/)) && /Not played: A\.b\./.test(t.stdout), 'nothing before and after the match; the hooks it cannot play are named');
      ok(cli('preview', pP, '--match', '--frames', '5').status !== 0, '--match plays its own frames');
      fs.writeFileSync(path.join(pP, 'src', 'feature.lua'), 'local M = {}\nfunction M.onMoment(n) if n == "wicket" then error("no stumps") end end\nreturn M\n');
      ok(/a wicket: 1 error\(s\) while drawing; the last: .*no stumps/.test(cli('preview', pP, '--match').stdout), 'an error is said at the step it came in');
    }

    // menu: a page with the controls in the pause menu, taken at once
    {
      const pM = path.join(tmp, 'pMenu');
      cli('init', 'p-menu', pM, '--hooks');
      const fj = JSON.parse(fs.readFileSync(path.join(pM, 'feature.json'), 'utf8'));
      const base = { ...fj, menu: 'Steady Hands', settings: { strength: 1, glow: true, tint: '#FF0000' }, controls: { strength: { label: 'Strength', min: 0, max: 2 }, glow: { label: 'Glow' }, tint: { label: 'Tint', type: 'colour' } } };
      const set = (x) => fs.writeFileSync(path.join(pM, 'feature.json'), JSON.stringify({ ...base, ...x }));
      const code = (x) => fs.writeFileSync(path.join(pM, 'src', 'feature.lua'), `local M = { calls = 0 }\nfunction M.setup(ctx) M.s = ctx.settings end\nfunction M.onSettings(s) M.calls = M.calls + 1 ${x} end\nreturn M\n`);
      set({}); code('');
      fs.writeFileSync(path.join(pM, 'test', 'feature_test.lua'), [
        'test("a change in the pause menu is there at once", function()',
        '  local f = load_feature{} local m = f.module',
        '  f.menu{ strength = 2 } expect_eq(m.s.strength, 2) expect_eq(m.calls, 1) f.menu{ strength = 2 } expect_eq(m.calls, 1)',
        '  f.menu{ glow = false } expect_eq(m.s.glow, false) expect_eq(m.calls, 2) f.reset() expect_eq(m.calls, 2)',
        '  expect(not pcall(f.menu, { strength = 3 })) expect(not pcall(f.menu, { tint = "#00FF00" })) expect(not pcall(f.menu, { other = 1 }))',
        '  f.match{ offline = false } expect(not pcall(f.menu, { strength = 1 }))',
        'end)',
      ].join('\n'));
      const cM = cli('check', pM), tM = cli('test', pM);
      ok(cM.status === 0 && /menu: a "Steady Hands" page in the pause menu/.test(cM.stdout) && !/Experimental[^\n]*menu/.test(cM.stdout), `check takes menu, notes it and its tier (${cM.stdout.trim().split('\n').slice(-3).join(' | ')})`);
      ok(tM.status === 0 && /1 passed, 0 failed/.test(tM.stdout) && /ok {3}lifecycle: settings changed in the pause menu/.test(tM.stdout), `a pause menu change in tests follows Extra Cover's rules (${tM.stdout.trim().split('\n').filter((l) => /FAIL|passed/.test(l)).join(' | ')} ${tM.stderr})`);
      code('if s.strength == 0 then error("divide by it") end');
      ok(/FAIL lifecycle: settings changed in the pause menu[^\n]*divide by it/.test(cli('test', pM).stdout), 'the lifecycle check finds a value onSettings cannot take mid-match');
      set({ menu: 'x'.repeat(25) });
      ok(/menu: the page's title, 1-24/.test(cli('check', pM).stdout), 'a short title');
      set({ settings: { tint: '#FF0000' }, controls: { tint: { label: 'Tint', type: 'colour' } } });
      ok(/menu: the page shows your controls/.test(cli('check', pM).stdout), 'a page with nothing to show is refused');
    }

    // ctx.time: slow motion while the ball is dead, always put back
    {
      const pT = path.join(tmp, 'pTime');
      cli('init', 'p-time', pT, '--hooks');
      const fj = JSON.parse(fs.readFileSync(path.join(pT, 'feature.json'), 'utf8'));
      const set = (x) => fs.writeFileSync(path.join(pT, 'feature.json'), JSON.stringify({ ...fj, time: true, ...x }));
      set({});
      fs.writeFileSync(path.join(pT, 'hooks.json'), JSON.stringify({ file: 'sim/universe/universe.lua', hooks: [] }));
      fs.writeFileSync(path.join(pT, 'src', 'feature.lua'), 'local M = {}\nfunction M.setup(ctx) M.time = ctx.time end\nreturn M\n');
      fs.writeFileSync(path.join(pT, 'test', 'feature_test.lua'), [
        'test("slow, then back by itself", function()',
        '  local f = load_feature{} local t = f.module.time',
        '  expect_eq(f.speed(), 1) expect_eq(t.slow(0.4, 2), true) expect_eq(f.speed(), 0.4) expect_eq((t.slow(0.5, 1)), false)',
        '  f.update(1) expect_eq(f.speed(), 0.4) f.update(1) expect_eq(f.speed(), 1) expect_eq(t.active(), false)',
        'end)',
        'test("the ball live, a reset, out of the match: normal speed", function()',
        '  local f = load_feature{} local t = f.module.time',
        '  t.slow(0.4, 5) f.ballDead(false) expect_eq(f.speed(), 1) expect_eq((t.slow(0.4, 1)), false) f.ballDead(true)',
        '  t.slow(0.4, 5) f.reset() expect_eq(f.speed(), 1)',
        '  t.slow(0.4, 5) f.match{ offline = false } expect_eq(f.speed(), 1) expect_eq((t.slow(0.4, 1)), false) f.match{ offline = true }',
        '  expect_eq((t.slow(0, 1)), false) expect_eq((t.slow(0.5, 60)), false) expect_eq((t.slow(0 / 0, 1)), false)',
        'end)',
      ].join('\n'));
      const cT = cli('check', pT), tT = cli('test', pT);
      ok(cT.status === 0 && /ctx\.time\. The review checks: when it slows/.test(cT.stdout), `check takes time and notes it (${cT.stdout.trim().split('\n').slice(-2).join(' | ')})`);
      ok(tT.status === 0 && /2 passed, 0 failed/.test(tT.stdout), `ctx.time in tests follows Extra Cover's rules (${tT.stdout.trim().split('\n').filter((l) => /FAIL|passed/.test(l)).join(' | ')} ${tT.stderr})`);
      set({ runsIn: 'anywhere' });
      ok(/slow motion is for offline features only/.test(cli('check', pT).stdout), 'never in a feature that runs online');
    }

    // every field the types promise is one the test runner passes on
    {
      const run = fs.readFileSync(path.join(ROOT_SDK, 'mock', 'runner.lua'), 'utf8'), types = fs.readFileSync(path.join(ROOT_SDK, 'lib', 'basics', 'extracover.lua'), 'utf8').replace(/\r/g, '');
      const said = [...types.split('---@class ExtraCoverMatch\n')[1].split(/\n(?!---@field)/)[0].matchAll(/@field (\w+)/g)].map((x) => x[1]);
      const known = /MATCH_FIELDS = \{([^}]*)\}/.exec(run)[1] + /PLAYER_FIELDS = \{([\s\S]*?)\n\t\}/.exec(run)[1];
      ok(said.length > 10 && said.every((k) => new RegExp(`\\b${k} = `).test(known)), `f.setMatch takes every field of ctx.match (${said.filter((k) => !new RegExp(`\\b${k} = `).test(known))})`);
    }

    // ctx.scene: the game's own scenes after a ball
    {
      const pS = path.join(tmp, 'pScene');
      cli('init', 'p-scene', pS, '--hooks');
      const fj = JSON.parse(fs.readFileSync(path.join(pS, 'feature.json'), 'utf8'));
      const set = (x) => fs.writeFileSync(path.join(pS, 'feature.json'), JSON.stringify({ ...fj, scenes: true, ...x }));
      set({});
      fs.writeFileSync(path.join(pS, 'hooks.json'), JSON.stringify({ file: 'rules/endofball/endofballcameo_rulestate.lua', hooks: [], moments: ['boundary'] }));
      fs.writeFileSync(path.join(pS, 'src', 'feature.lua'), 'local M, ctx = {}\nfunction M.setup(c) ctx = c M.scene = c.scene end\nfunction M.onMoment(_, info) if info.six then ctx.scene.afterBall("captain-angry") end end\nreturn M\n');
      fs.writeFileSync(path.join(pS, 'test', 'feature_test.lua'), [
        'test("a six, then the captain", function()',
        '  local f = load_feature{} expect_eq(f.ballEnds(), nil)',
        '  f.moment("boundary", { six = true }) expect_eq(f.module.scene.waiting(), "captain-angry") expect_eq(f.ballEnds(), "captain-angry") expect_eq(f.ballEnds(), nil)',
        'end)',
        'test("waits over a wicket, not for ever; an innings end, a reset, cancel drop it", function()',
        '  local f = load_feature{} local s = f.module.scene',
        '  s.afterBall("bowler-clap") expect_eq(f.ballEnds{ wicket = true }, nil) expect_eq(f.ballEnds(), "bowler-clap")',
        '  s.afterBall("bowler-clap") for _ = 1, 6 do f.ballEnds{ appeal = true } end expect_eq(s.waiting(), nil)',
        '  s.afterBall("bowler-clap") f.ballEnds{ inningsOver = true } expect_eq(f.ballEnds(), nil)',
        '  s.afterBall("bowler-clap") f.reset() expect_eq(s.waiting(), nil) s.afterBall("bowler-clap") s.cancel() expect_eq(f.ballEnds(), nil)',
        '  expect_eq((s.afterBall("c26_cameo_bowler_pos_01")), false) expect_eq((s.afterBall()), false)',
        '  f.match{ offline = false } expect_eq((s.afterBall("bowler-clap")), false)',
        'end)',
      ].join('\n'));
      const cS = cli('check', pS), tS = cli('test', pS);
      ok(cS.status === 0 && /The review checks: when it asks for a scene/.test(cS.stdout), `check takes scenes and notes them (${cS.stdout.trim().split('\n').slice(-2).join(' | ')} ${cS.stderr})`);
      ok(tS.status === 0 && /2 passed, 0 failed/.test(tS.stdout), `ctx.scene in tests follows Extra Cover's rules (${tS.stdout.trim().split('\n').filter((l) => /FAIL|passed/.test(l)).join(' | ')} ${tS.stderr})`);
      set({ runsIn: 'anywhere' });
      ok(/scenes are for offline features only/.test(cli('check', pS).stdout), 'never in a feature that runs online');
      const doc = fs.readFileSync(path.join(ROOT_SDK, 'docs', 'REFERENCE.md'), 'utf8');
      ok(require('../lib/parts/index.js').byId('scenes').limits.names.every((n) => doc.includes(`\`${n}\``)), 'the reference names every scene');
    }

    // ctx.match: a plain copy of the score and players
    {
      const pM = path.join(tmp, 'pM');
      cli('init', 'p-match', pM, '--hooks');
      const fjM = JSON.parse(fs.readFileSync(path.join(pM, 'feature.json'), 'utf8'));
      fs.writeFileSync(path.join(pM, 'feature.json'), JSON.stringify({ ...fjM, match: true, overlay: true }));
      fs.writeFileSync(path.join(pM, 'hooks.json'), JSON.stringify({ file: 'sim/hud/emotesdisplay_hud.lua', hooks: [] }));
      fs.writeFileSync(path.join(pM, 'src', 'feature.lua'), 'local M = {}\nlocal match\nfunction M.setup(ctx) match = ctx.match end\nfunction M.draw(canvas)\n  local m = match.get()\n  if not m or not m.striker then return end\n  canvas.text(40, 40, m.striker.name .. " " .. (m.striker.runs or 0))\nend\nreturn M\n');
      fs.writeFileSync(path.join(pM, 'test', 'feature_test.lua'), [
        'test("match", function()',
        '  local f = load_feature{}',
        '  expect_eq(f.ctx.match.get(), nil) expect_eq(#f.draw(0).texts, 0)',
        '  f.setMatch{ innings = 1, overs = 3, balls = 2, runs = 24, wickets = 1, striker = { name = "V Kohli\\n", runs = 10, balls = 8, odd = print } }',
        '  expect_eq(f.draw(0).texts[1].text, "V Kohli  10")',
        '  local m = f.ctx.match.get() m.runs = 0 expect_eq(f.ctx.match.get().runs, 24) expect_eq(m.striker.odd, nil)',
        // as Extra Cover reads them: known fields only, numbers within 1e9 (text that is a number counts), true only when true
        '  f.setMatch{ runs = "31", wickets = 1e12, freeHit = 1, completed = true, extra = 5, battingTeam = string.rep("x", 80), bowler = { name = "B", overs = "2", spin = true } }',
        '  m = f.ctx.match.get()',
        '  expect_eq(m.runs, 31) expect_eq(m.wickets, nil) expect_eq(m.freeHit, false) expect_eq(m.completed, true) expect_eq(m.extra, nil)',
        '  expect_eq(#m.battingTeam, 64) expect_eq(m.bowler.overs, 2) expect_eq(m.bowler.spin, nil)',
        '  f.setMatch{ target = 161, maxOvers = 20, ballsPerOver = 5 } m = f.ctx.match.get() expect_eq(m.target, 161) expect_eq(m.maxOvers, 20) expect_eq(m.ballsPerOver, 5)',
        'end)',
      ].join('\n'));
      const tM = cli('test', pM);
      ok(tM.status === 0 && /1 passed, 0 failed/.test(tM.stdout) && /ctx\.match\. The review checks: copes with any value/.test(tM.stdout), `ctx.match in tests: nil until f.setMatch, a plain copy each time (${tM.stdout.trim().split('\n').slice(-3).join(' | ')} ${tM.stderr})`);
    }

    // text and colour controls, and a live change (f.setSettings, onSettings)
    {
      const pS = path.join(tmp, 'pS');
      cli('init', 'p-live', pS, '--hooks');
      const fjS = JSON.parse(fs.readFileSync(path.join(pS, 'feature.json'), 'utf8'));
      fs.writeFileSync(path.join(pS, 'feature.json'), JSON.stringify({ ...fjS, settings: { tag: 'EC', tint: '#C82838', size: 1 },
        controls: { tag: { label: 'Tag', type: 'text', maxLength: 8 }, tint: { label: 'Tint', type: 'colour' }, size: { label: 'Size', min: 0, max: 2 } } }));
      fs.writeFileSync(path.join(pS, 'src', 'feature.lua'), 'local M = { seen = {} }\nlocal ctx\nfunction M.setup(c) ctx = c end\nfunction M.onSettings(s) M.seen[#M.seen + 1] = s.tag .. ":" .. s.tint end\nfunction M.reset() M.seen[#M.seen + 1] = "reset" end\nfunction M.update() end\nreturn M\n');
      fs.writeFileSync(path.join(pS, 'test', 'feature_test.lua'), [
        'test("live settings", function()',
        '  local f = load_feature{}',
        '  local c = f.ctx.colour(f.ctx.settings.tint, 0.5)',
        '  expect(math.abs(c[1] - 200 / 255) < 1e-9 and c[4] == 0.5)',
        '  expect_eq(f.ctx.colour("red")[1], 1)',
        '  f.setSettings{ tag = "Kohli 18", tint = "#00FF00" }',
        '  expect_eq(f.ctx.settings.tag, "EC")',
        '  f.reset()',
        '  expect_eq(table.concat(f.module.seen, ","), "Kohli 18:#00FF00,reset")',
        '  expect_eq(f.ctx.settings.tag, "Kohli 18")',
        '  f.setSettings{ tag = "Kohli 18" } f.reset()',
        '  expect_eq(table.concat(f.module.seen, ","), "Kohli 18:#00FF00,reset,reset")',
        '  expect(not pcall(f.setSettings, { tint = "green" }))',
        '  expect(not pcall(f.setSettings, { size = 3 }))',
        '  expect(not pcall(f.setSettings, { other = 1 }))',
        // characters, not bytes: 8 two-byte letters fit maxLength 8, 9 do not; C1 controls never
        '  expect(pcall(f.setSettings, { tag = string.rep("\\195\\169", 8) }))',
        '  expect(not pcall(f.setSettings, { tag = string.rep("\\195\\169", 9) }))',
        '  expect(not pcall(f.setSettings, { tag = "a\\194\\133b" }))',
        '  f.setSettings{ tag = "Kohli 18" }',
        // a change while the feature may not act waits for its next allowed call
        '  f.match{ offline = false }',
        '  f.setSettings{ tag = "Rohit" } f.reset()',
        '  expect_eq(table.concat(f.module.seen, ","), "Kohli 18:#00FF00,reset,reset")',
        '  f.match{ offline = true } f.update(0.1)',
        '  expect_eq(table.concat(f.module.seen, ","), "Kohli 18:#00FF00,reset,reset,Rohit:#00FF00,reset")',
        'end)',
      ].join('\n'));
      const tS = cli('test', pS);
      ok(tS.status === 0 && /1 passed, 0 failed/.test(tS.stdout), `text and colour controls; f.setSettings and onSettings at the next reset (${tS.stdout.trim().split('\n').slice(-3).join(' | ')} ${tS.stderr})`);
      for (const [controls, settings, why] of [
        [{ tint: { label: 'Tint', type: 'colour' } }, { tint: 'red' }, /a colour, #RRGGBB/],
        [{ tag: { label: 'Tag', type: 'text', maxLength: 2 } }, { tag: 'EC1' }, /longer than maxLength/],
        [{ tag: { label: 'Tag', type: 'text', maxLength: 99 } }, { tag: 'EC' }, /maxLength is a whole number/],
        [{ size: { label: 'Size', type: 'text' } }, { size: 1 }, /type is "text" or "colour", for a text setting/],
      ]) {
        fs.writeFileSync(path.join(pS, 'feature.json'), JSON.stringify({ ...fjS, settings, controls }));
        const c = cli('check', pS);
        ok(c.status !== 0 && why.test(c.stdout), `check refuses a bad text or colour control (${why})`);
      }
      // ctx.colour only with a colour control; the recipe says it needs text-controls
      fs.writeFileSync(path.join(pS, 'feature.json'), JSON.stringify({ ...fjS, settings: { size: 1 }, controls: { size: { label: 'Size', min: 0, max: 2 } } }));
      // a feature that matches these settings (the one above reads text and colour settings this case no longer has)
      fs.writeFileSync(path.join(pS, 'src', 'feature.lua'), 'local M = {}\nfunction M.setup(ctx) M.ctx = ctx end\nreturn M\n');
      fs.writeFileSync(path.join(pS, 'test', 'feature_test.lua'), 'test("no colour", function()\n  local f = load_feature{}\n  expect_eq(f.ctx.colour, nil)\nend)\n');
      const tC = cli('test', pS);
      ok(tC.status === 0 && /1 passed, 0 failed/.test(tC.stdout), `ctx.colour is there only with a colour control (${tC.stdout.trim().split('\n').slice(-2).join(' | ')} ${tC.stderr})`);
      const F2 = require(path.join(__dirname, '..', 'lib', 'format.js'));
      const withText = F2.compose({ id: 'p-live', name: 'P', version: '1.0.0', author: 'Me', settings: { tag: 'EC' }, controls: { tag: { label: 'Tag', type: 'text' } } }, { file: 'sim/score.lua', hooks: [{ target: 'Score.update', when: 'after', call: 'update' }] });
      ok(withText.recipe && withText.recipe.needs.includes('text-controls') && withText.recipe.needs.includes('controls'), `a text or colour control makes the recipe need text-controls (${JSON.stringify(withText.recipe && withText.recipe.needs)} ${JSON.stringify(withText.problems)})`);
    }

    // init --ui: a feature made only of UI edits, nothing of Lua to delete
    const pUi = path.join(tmp, 'ui-start');
    const initUi = cli('init', 'ui-start', pUi, '--ui');
    ok(initUi.status === 0 && ['feature.json', 'ui.json', 'README.md', '.gitignore'].every((f) => fs.existsSync(path.join(pUi, f))) &&
      !['hooks.json', 'src', 'test'].some((f) => fs.existsSync(path.join(pUi, f))), 'init --ui makes a UI-only feature (no hooks.json, src or test)');
    ok(!('settings' in JSON.parse(fs.readFileSync(path.join(pUi, 'feature.json'), 'utf8'))), 'with no settings, which a UI-only feature cannot have');
    fs.writeFileSync(path.join(pUi, 'ui.json'), JSON.stringify({ edits: [{ file: 'views/hud/a.xaml', find: '<Grid>', action: 'after', text: '<Border />' }] }));
    ok(/made only of UI edits: 1 in views\/hud\/a\.xaml/.test(cli('check', pUi).stdout), 'and checks once it has an edit');

    // hooks.json against game/lua (what ec-feature game pull makes)
    const pHooks = path.join(tmp, 'hooks-vs-game');
    cli('init', 'hooks-vs-game', pHooks, '--hooks');
    const gHooks = JSON.parse(fs.readFileSync(path.join(pHooks, 'hooks.json'), 'utf8'));
    const gameLua = path.join(pHooks, 'game', 'lua', ...gHooks.file.split('/'));
    fs.mkdirSync(path.dirname(gameLua), { recursive: true });
    const stockText = 'ExampleHud = {}\nfunction ExampleHud.update(arg_1_0, arg_1_1)\n\treturn arg_1_1\nend\nfunction ExampleHud:startMatch(arg_2_1)\nend\n';
    fs.writeFileSync(gameLua, stockText);
    ok(/Hooks fit your game's files/.test(cli('check', pHooks).stdout), 'check tests hooks.json against game/lua when it is there');
    fs.writeFileSync(gameLua, stockText.replace('function ExampleHud:startMatch', 'function ExampleHud.begin'));
    const wrongT = cli('check', pHooks);
    ok(wrongT.status !== 0 && /ExampleHud\.startMatch is defined 0 time\(s\) in your game/.test(wrongT.stdout), 'a target the game does not define fails check, before the game');
    fs.writeFileSync(gameLua, stockText.replace('function ExampleHud.update(arg_1_0, arg_1_1)', 'function ExampleHud.update(arg_9_0, arg_9_1)') + 'function ExampleHud.update(arg_3_0)\nend\n');
    const twice = cli('check', pHooks);
    ok(twice.status !== 0 && /anchor "function ExampleHud\.update\(" is there 2 time\(s\)/.test(twice.stdout) && /ExampleHud\.update is defined 2 time\(s\)/.test(twice.stdout), 'and so does an anchor or a target found twice');
    fs.writeFileSync(path.join(pHooks, 'hooks.json'), JSON.stringify({ ...gHooks, hooks: gHooks.hooks.map((h) => (h.target === 'ExampleHud.startMatch' ? { ...h, optional: true } : h)) }));
    fs.writeFileSync(gameLua, stockText.replace('function ExampleHud:startMatch', 'function ExampleHud.begin'));
    ok(cli('check', pHooks).status === 0, 'an optional hook may be missing');
    fs.rmSync(gameLua);
    ok(/is not in game\/lua: pull it/.test(cli('check', pHooks).stdout), 'a file missing from game/lua says how to pull it');
    fs.rmSync(path.join(pHooks, 'game'), { recursive: true });
    ok(/hooks not checked against your game\. Run ec-feature game pull/.test(cli('check', pHooks).stdout), 'without game/lua, check says how to get it');

    // line hooks against game/lua: placed as Extra Cover places them, compiled, the global check
    const pLines = path.join(tmp, 'lines-vs-game');
    cli('init', 'lines-vs-game', pLines, '--hooks');
    const linesLua = path.join(pLines, 'game', 'lua', 'sim', 'score.lua');
    fs.mkdirSync(path.dirname(linesLua), { recursive: true });
    const scoreText = 'Score = {}\r\nfunction Score.add(arg_1_0, arg_1_1)\r\n\tlocal var_1_0 = arg_1_1 * 2\r\n\tlocal var_1_1 = var_1_0 + 1\r\n\treturn var_1_1\r\nend\r\n';
    fs.writeFileSync(linesLua, scoreText);
    const lineHook = { at: 'local var_9_0 = arg_9_1 * 2', side: 'after', target: 'Score.add', locals: ['var_9_0', 'arg_9_1'], event: 'doubled', canReturn: true };
    const writeLines = (lines) => fs.writeFileSync(path.join(pLines, 'hooks.json'), JSON.stringify({ file: 'sim/score.lua', lines }));
    writeLines([lineHook]);
    fs.writeFileSync(path.join(pLines, 'src', 'feature.lua'), 'local M = {}\nfunction M.line(name, doubled, x) if x == 1 then return "set", 50 end if x == 2 then return "return", "early" end if x == 3 then return "skip" end end\nreturn M\n');
    fs.writeFileSync(path.join(pLines, 'test', 'feature_test.lua'), [
      'test("line answers", function()',
      '  local f = load_feature()',
      '  local v, a = f.line("doubled", 2, 1) expect_eq(v, "set") expect_eq(a, 50)',
      '  local w, b = f.line("doubled", 4, 2) expect_eq(w, "return") expect_eq(b, "early")',
      '  expect_eq(f.line("doubled", 6, 3), nil, "a verb Extra Cover does not accept gives nil")',
      '  expect_eq(f.line("doubled", 8, 4), nil)',
      '  expect_eq(f.errors(), 1)',
      '  expect_eq(pcall(f.line, "nope"), false, "a name hooks.json does not have is a mistake in the test")',
      'end)',
    ].join('\n'));
    const lc = cli('check', pLines);
    ok(lc.status === 0 && /line hook 1 \(doubled\): after line 3 of sim\/score\.lua, in Score\.add; var_9_0 is var_1_0 in your game, arg_9_1 is arg_1_1 in your game/.test(lc.stdout), `check places a line hook in the game file and names the game's locals (${lc.stdout.trim().split('\n').slice(-3).join(' | ')}${lc.stderr})`);
    const lt = cli('test', pLines);
    ok(lt.status === 0 && /1 passed, 0 failed/.test(lt.stdout), `f.line behaves like Extra Cover (${lt.stdout.trim().split('\n').slice(-3).join(' | ')})`);
    writeLines([{ ...lineHook, canReturn: undefined }]);
    fs.writeFileSync(path.join(pLines, 'test', 'feature_test.lua'), 'test("no return", function()\n  local f = load_feature()\n  expect_eq(f.line("doubled", 4, 2), nil, "return without canReturn is refused")\nend)\n');
    ok(cli('test', pLines).status === 0, 'without canReturn, "return" is an answer Extra Cover refuses');
    writeLines([{ ...lineHook, at: 'local var_9_0 = arg_9_1 * 3' }]);
    const lgone = cli('check', pLines);
    ok(lgone.status !== 0 && /line hook lines-vs-game#1: "local var_9_0 = arg_9_1 \* 3" is there 0 time\(s\) inside Score\.add/.test(lgone.stdout), 'a line that is not in the game fails check');
    writeLines([{ ...lineHook, at: 'local var_9_0 = arg_9_1 * 3', optional: true }]);
    ok(/line hook 1 \(optional\) is not in your game's sim\/score\.lua/.test(cli('check', pLines).stdout), 'an optional one is noted, not failed');
    writeLines([{ at: 'local var_9_1 = var_9_0 + 1', side: 'before', target: 'Score.add', locals: ['var_9_1'], event: 'x' }]);
    ok(/declared on the hooked line/.test(cli('check', pLines).stdout), 'a local the line declares cannot be had before it');
    writeLines([{ at: 'Score = {}', side: 'after', event: 'x' }]);
    fs.writeFileSync(linesLua, 'Score = {\r\n}\r\nlocal t = { a = 1,\r\n\tb = 2 }\r\n');
    writeLines([{ at: 'local t = { a = 1,', side: 'after', event: 'x' }]);
    const lexpr = cli('check', pLines);
    ok(lexpr.status !== 0 && /line 3 runs on to the next line/.test(lexpr.stdout), `a line hook in a statement that runs on is refused, saying why (${lexpr.stdout.trim().split('\n').slice(-2).join(' | ')})`);
    fs.writeFileSync(linesLua, 'local t = {\r\n\ta = 1\r\n}\r\nreturn t\r\n');
    writeLines([{ at: '}', side: 'before', event: 'x' }]);
    const lcomp = cli('check', pLines);
    ok(lcomp.status !== 0 && /with your line hooks does not compile/.test(lcomp.stdout), `anything else Lua will not take is caught by compiling (${lcomp.stdout.trim().split('\n').slice(-2).join(' | ')})`);
    const cfmt = require(path.join(__dirname, '..', 'lib', 'format.js'));
    ok(cfmt.compose({ id: 'a-b', name: 'A', version: '1.0.0', author: 'Me' }, { file: 'sim/score.lua', lines: [lineHook] }).recipe.needs.includes('lines'), 'a feature with line hooks says it needs "lines"');

    // find: a definition by another owner is never a call; options are not taken as the folder
    {
      const pf = path.join(tmp, 'pfind');
      fs.mkdirSync(path.join(pf, 'game', 'lua', 'sim'), { recursive: true });
      fs.writeFileSync(path.join(pf, 'game', 'lua', 'sim', 'hud.lua'), 'Hud = {}\nfunction Hud.update(x) end\nfunction Other.update(x) end\nlocal t = {\n  update = function() end,\n}\nfunction Hud.tick(self) self:update(1) end\n');
      const fo = cli('find', 'Hud.update', pf);
      ok(fo.status === 0 && !/Other\.update/.test(fo.stdout.split('called')[1] || '') && /self:update\(1\)/.test(fo.stdout) && /any owner/.test(fo.stdout), `find Name.fn never lists another owner's definition as a call (${fo.stdout.trim()})`);
      ok(/a field of a table built here/.test(cli('find', 'update', pf).stdout), 'a table field is named as one, not as written inside a function');
      ok(/--text needs the text/.test(cli('find', '--text', '--all', pf).stderr + cli('find', '--text', '--all', pf).stdout), 'find --text with no text says so');
      const both = cli('find', 'Hud.update', '--text', 'x', pf);
      ok(both.status !== 0 && /cannot go together/.test(both.stdout + both.stderr), 'a name and --text together are refused, not read as the folder');
    }

    // ec-feature screens: screens, their view models and bindings (an invented game, nothing of Cricket 26's)
    {
      const ps = path.join(tmp, 'screens');
      const put = (rel, text) => { fs.mkdirSync(path.dirname(path.join(ps, rel)), { recursive: true }); fs.writeFileSync(path.join(ps, rel), text); };
      put('game/lua/app/noesis/ns_viewmodel.lua', 'import("app.noesis.ns")\n\nlocal var_0_0 = native.CNoesisBaseViewModelLua\n\nns.Class("ViewModel", var_0_0, function(arg_1_0)\n\tvar_0_0.init(arg_1_0)\nend).Bindings = {}\n');
      put('game/lua/app/noesis/util/nvm_side.lua', '﻿import("app.noesis.ns")\n\nlocal var_0_0 = ns_viewmodel.ViewModel\n\nns.Class("NVMSide", var_0_0, function(arg_1_0)\n\tvar_0_0.init(arg_1_0)\nend).Bindings = {\n\tProperties = {\n\t\tName = ns.String,\n\t\tColour = ns.Color\n\t}\n}\n');
      put('game/lua/app/noesis/hud/nvm_board.lua', [
        'import("app.noesis.ns")', '', 'local var_0_0 = ns_viewmodel.ViewModel', 'local var_0_1 = native.CLuaDelegateCommand', '',
        'ns.Class("NVMBoardBase", var_0_0, function(arg_1_0)', '\tvar_0_0.init(arg_1_0)', 'end).Bindings = {', '\tProperties = {', '\t\tIsVisible = ns.Bool', '\t}', '}', '',
        'ns.Class("NVMBoard", NVMBoardBase, function(arg_2_0)', '\tNVMBoardBase.init(arg_2_0)', '\targ_2_0.Title = "{ not a table"', 'end).Bindings = {', '\tNamespace = "Workspace.ViewModels",', '\tProperties = {',
        '\t\tTitle = ns.String,', '\t\tRuns = ns.Int32,', '\t\tRate = ns.Single,', '\t\tHome = ns.typeOf(nvm_side.NVMSide),', '\t\tLogo = ns.typeOf(native.CNoesisTextureSource),', '\t\tItems = ns.typeOf(ns_observablecollection.ObservableCollection),', '\t\tClose = var_0_1.nsType()', '\t}', '}', '',
        'ns.Class("NVMPlain", var_0_0, function(arg_3_0) end)', '',
      ].join('\n'));
      put('game/lua/sim/hud/board.lua', [
        'function Board.init(arg_1_0, arg_1_1, arg_1_2)', '\tlocal var_1_0 = arg_1_1:getNoesis()', '\tlocal var_1_1 = nvm_board.NVMBoard()',
        '\tlocal var_1_2 = var_1_0:loadViewWithVM("Workspace/Views/HUD/Board", var_1_1, native.ENoesisViewManagerLayer.POST_SCENE, 0)',
        '\targ_1_0.viewModel = native.CNVMThing()', '\targ_1_0.view = var_1_0:loadViewWithVM("Workspace/Views/HUD/Native", arg_1_0.viewModel, 1, 0)',
        '\tvar_1_0:loadViewWithVM("Workspace/Views/HUD/Mystery", arg_1_2, 1, 0)', 'end', '',
      ].join('\n'));
      const X = 'xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"';
      put('game/xaml/views/hud/board.xaml', `<UserControl x:Class="Workspace.Views.HUD.Board" ${X} xmlns:local="clr-namespace:Workspace.Views.HUD">\n  <!-- <TextBlock Text="{Binding Commented}" /> -->\n  <Grid Visibility="{Binding IsVisible}">\n    <TextBlock Text="{Binding Title}" />\n    <TextBlock Text="{Binding Path=Runs, Mode=OneWay}" />\n    <TextBlock Text="{Binding Tilte}" />\n    <TextBlock Text="{Binding ElementName=Root, Path=Foo}" />\n    <TextBlock Text="{Binding Home.Name}" />\n    <ItemsControl ItemsSource="{Binding Items}">\n      <ItemsControl.ItemTemplate>\n        <DataTemplate>\n          <TextBlock Text="{Binding ItemOnly}" />\n        </DataTemplate>\n      </ItemsControl.ItemTemplate>\n    </ItemsControl>\n    <Grid.Resources>\n      <Style TargetType="TextBlock"><Setter Property="Tag" Value="{Binding StyleOnly}" /></Style>\n    </Grid.Resources>\n    <local:SideBadge DataContext="{Binding Home}" />\n  </Grid>\n</UserControl>\n`);
      put('game/xaml/views/hud/sidebadge.xaml', `<UserControl ${X}>\n  <StackPanel>\n    <TextBlock Text="{Binding Name}" Foreground="{Binding Colour}" />\n    <TextBlock Text="{Binding Nope}" />\n  </StackPanel>\n</UserControl>\n`);
      const lst = cli('screens', ps);
      ok(lst.status === 0 && /Screens the game opens \(3\)/.test(lst.stdout) && /views\/hud\/board\.xaml\s+NVMBoard\n/.test(lst.stdout)
        && /views\/hud\/native\.xaml\s+CNVMThing \(built into the game\)/.test(lst.stdout) && /views\/hud\/mystery\.xaml\s+\(view model not shown in this file\)/.test(lst.stdout), `screens lists each screen with its view model (${lst.stdout} ${lst.stderr})`);
      const bd = cli('screens', 'board', ps, '--all');
      const out = bd.stdout;
      ok(bd.status === 0 && /View model: NVMBoard/.test(out) && /Title  text/.test(out) && /Runs  whole number/.test(out) && /Rate  number/.test(out) && /Logo  picture/.test(out)
        && /Items  list/.test(out) && /Close  command/.test(out) && /IsVisible  true\/false  \(from NVMBoardBase\)/.test(out) && /Home  NVMSide\n\s+Colour  colour\n\s+Name  text/.test(out), `a screen's view model, its base's properties and nested view models (${out})`);
      ok(/views\/hud\/sidebadge\.xaml  NVMSide  from \{Binding Home\}/.test(out), 'a control used on the screen, with the view model its DataContext binding gives it');
      ok(/Bindings in views\/hud\/board\.xaml: 6/.test(out) && /Text="\{Binding Runs\}"  whole number/.test(out) && /Text="\{Binding Home\.Name\}"  text/.test(out) && !/Commented|Foo|ItemOnly|StyleOnly/.test(out) && /Text="\{Binding Items\}"|ItemsSource="\{Binding Items\}"  list/.test(out), 'bindings: Path= and dotted paths followed; comments, ElementName bindings and what is inside templates and styles left out');
      ok(/board\.xaml:\d+  \{Binding Tilte\}  \(NVMBoard has no Tilte\)/.test(out) && /sidebadge\.xaml:\d+  \{Binding Nope\}  \(NVMSide has no Nope\)/.test(out), 'a binding that names nothing on its view model is listed, in the control too');
      ok(/"props": \[ \{ "file": "app\/noesis\/hud\/nvm_board\.lua", "class": "NVMBoard"/.test(out) && /NVMSide  \(app\/noesis\/util\/nvm_side\.lua\)/.test(out), 'it says which classes props can add to, with a ready snippet');
      const side = cli('screens', 'NVMSide', ps);
      ok(/Shown on:\n\s+views\/hud\/sidebadge\.xaml \(in views\/hud\/board\.xaml\)/.test(side.stdout), `a view model: where the game shows it (${side.stdout})`);
      ok(/built into the game/.test(cli('screens', 'native', ps).stdout) && /props cannot add to it/.test(cli('screens', 'native', ps).stdout), 'a view model in the game\'s own code is said to be one');
      ok(/no Bindings/.test(cli('screens', 'NVMPlain', ps).stdout), 'a class without Bindings is said to have none');
      ok(/No screen or view model named "nothing"/.test(cli('screens', 'nothing', ps).stdout), 'an unknown name is said to be unknown');
      // check: a ui.json binding that names nothing on its view model is a Note, with a near name
      {
        const pb = path.join(tmp, 'bindcheck');
        cli('init', 'bind-check', pb, '--hooks');
        fs.cpSync(path.join(ps, 'game'), path.join(pb, 'game'), { recursive: true });
        fs.writeFileSync(path.join(pb, 'hooks.json'), JSON.stringify({ file: 'app/noesis/util/nvm_side.lua', hooks: [],
          props: [{ file: 'app/noesis/util/nvm_side.lua', class: 'NVMSide', add: { EcBadge: 'string' } }] }));
        fs.writeFileSync(path.join(pb, 'src', 'feature.lua'), 'return {}\n');
        fs.writeFileSync(path.join(pb, 'ui.json'), JSON.stringify({ edits: [{ file: 'views/hud/sidebadge.xaml', find: '<TextBlock Text="{Binding Nope}" />', action: 'after',
          text: '\n    <TextBlock Text="{Binding EcBadge}" />\n    <TextBlock Text="{Binding Nmae}" />\n    <TextBlock Text="{Binding EcBadges}" />\n    <TextBlock Text="{Binding EcOther}" />' }] }));
        const ck = cli('check', pb);
        const notes = ck.stdout.split('\n').filter((l) => /^Note: views\/hud\/sidebadge\.xaml: \{Binding/.test(l));
        ok(ck.status === 0 && notes.length === 3 && /Nmae\} names nothing on NVMSide .*Did you mean Name\?/.test(ck.stdout) && /EcBadges\} .*Did you mean EcBadge\?/.test(ck.stdout)
          && /EcOther\} .*Add it in hooks\.json props for NVMSide\./.test(ck.stdout) && !/\{Binding EcBadge\} names|\{Binding Nope\} names/.test(ck.stdout), `check notes ui.json bindings that name nothing, not your own props nor the game's existing ones (${ck.stdout} ${ck.stderr})`);
        const js = JSON.parse(cli('check', pb, '--json').stdout);
        ok(js.notes.filter((x) => /names nothing on NVMSide/.test(x.message)).length === 3, 'and in check --json');
      }
      {
        const S = require('../lib/screens.js');
        const grid = new Map([['G', { name: 'G', base: 'paNVMGrid', nativeBase: true, props: {} }], ['P', { name: 'P', base: 'CNoesisBaseViewModelLua', nativeBase: true, props: { A: { kind: 'text' } } }]]);
        ok(S.walkPath(grid, 'G', 'Rows').unknown === true && S.walkPath(grid, 'P', 'B').unknown === false && S.walkPath(grid, 'P', 'A').ok, 'a class on a native grid may have more than game/lua shows: never called wrong');
        ok(S.bindingPath('{Binding}') === '.' && S.bindingPath('{Binding Path=A.B, Mode=TwoWay}') === 'A.B' && S.bindingPath('{Binding RelativeSource={RelativeSource Self}}') === null
          && S.bindingPath('{Binding Runs, Converter={StaticResource ToText}, ConverterParameter=2}') === 'Runs'
          && S.bindingPath('{Binding RelativeSource={RelativeSource AncestorType={x:Type Grid}}, Path=X}') === null && S.bindingPath('{StaticResource X}') === null && S.bindingPath('{Binding A[0]}') === null, 'binding paths: bare, Path=, element and resource bindings, indexers');
        ok(S.xamlPath('Workspace/Views/HUD/PreMatchHUD') === 'views/hud/prematchhud.xaml' && S.xamlPath('../x') === null, 'a screen\'s path becomes the ui.json file path');
        // a control shown on two screens, with a different view model on each
        const two = { classes: new Map([['VA', { name: 'VA', base: 'CNoesisBaseViewModelLua', nativeBase: true, props: { Runs: { kind: 'whole number' } } }],
          ['VB', { name: 'VB', base: 'CNoesisBaseViewModelLua', nativeBase: true, props: { Wickets: { kind: 'whole number' } } }]]) };
        const ctxMap = new Map([['views/c.xaml', ['VA', 'VB']]]);
        const stock = '<Grid>\n</Grid>';
        const notesFor = (b) => S.bindingNotes(two, ctxMap, 'views/c.xaml', stock, `<Grid>\n<TextBlock Text="{Binding ${b}}"/></Grid>`);
        ok(notesFor('Runs').length === 0 && notesFor('Wickets').length === 0 && notesFor('Overs').length === 1, 'a control shown with two view models: a binding either has is never noted');
      }
      fs.rmSync(path.join(ps, 'game', 'xaml'), { recursive: true });
      ok(/Pull the game's XAML/.test(cli('screens', 'board', ps).stdout), 'without game/xaml it says how to get the rest');
      fs.rmSync(path.join(ps, 'game'), { recursive: true });
      const none = cli('screens', ps);
      ok(none.status !== 0 && /ec-feature game pull/.test(none.stdout + none.stderr), 'without game/lua it says to pull');
      ok(cli('screens', 'a', 'b', 'c').status !== 0 && cli('screens', '--nope').status !== 0, 'extra arguments and unknown flags are refused');
    }

    // ec-feature dev: build, and (with --no-open) say where the pack is
    const dv = cli('dev', pHooks, '--no-open', '--no-watch');
    ok(dv.status === 0 && fs.existsSync(path.join(pHooks, 'dist', 'hooks-vs-game-0.1.0.c26pack')), `dev builds the pack (${dv.stderr.trim()})`);

    // ec-feature dev --push: src/ where Extra Cover's unsigned stub looks for a newer source (live reload)
    {
      const cliEnv = (env, ...a) => spawnSync(process.execPath, [CLI, ...a], { encoding: 'utf8', env: { ...process.env, ...env } });
      const appdata = path.join(tmp, 'appdata-reload');
      const devFile = path.join(appdata, 'Extra Cover', 'feature-dev', 'hooks-vs-game.lua');
      const srcMain = path.join(pHooks, 'src', 'feature.lua');
      const pu = cliEnv({ APPDATA: appdata }, 'dev', pHooks, '--push');
      ok(pu.status === 0 && /Reloading/.test(pu.stdout) && fs.readFileSync(devFile, 'utf8') === fs.readFileSync(srcMain, 'utf8') && !fs.readdirSync(path.dirname(devFile)).some((f) => f.endsWith('.tmp')),
        `dev --push writes the bundled source for live reload (${pu.stdout.trim()} ${pu.stderr.trim()})`);
      const before = fs.readFileSync(srcMain, 'utf8');
      fs.writeFileSync(srcMain, 'local M = {\n');
      const bad = cliEnv({ APPDATA: appdata }, 'dev', pHooks, '--push');
      ok(bad.status !== 0 && /not reloaded/.test(bad.stdout + bad.stderr) && fs.readFileSync(devFile, 'utf8') === before, 'a source that does not pass check is never sent to the game');
      fs.writeFileSync(srcMain, before);
      const env = { ...process.env }; delete env.APPDATA;
      const none = spawnSync(process.execPath, [CLI, 'dev', pHooks, '--push'], { encoding: 'utf8', env });
      ok(none.status !== 0 && /No APPDATA folder/.test(none.stdout + none.stderr), 'without APPDATA it says live reload is for the Windows PC');
      ok(/w\.on\('error', /.test(fs.readFileSync(path.join(__dirname, '..', 'lib', 'cli', 'live.js'), 'utf8')), 'the src/ watcher handles its errors (src/ removed while watched) instead of crashing');
    }

    // A copy of LuaJIT planted in a feature folder is never the one run.
    const exe = path.basename(lua);
    fs.copyFileSync(lua, path.join(p2, exe));
    for (const dll of fs.readdirSync(path.dirname(lua)).filter((f) => /\.dll$/i.test(f))) fs.copyFileSync(path.join(path.dirname(lua), dll), path.join(p2, dll));
    // (With the Windows download's bundled LuaJIT present, that one is found
    // first, so the PATH cases below only hold without it.)
    if (!fs.existsSync(bundled())) {
      ok(findLua({ untrusted: [p2], env: { PATH: p2 } }) === null, 'an interpreter inside the feature folder is never used, even on PATH');
      ok(findLua({ env: { PATH: 'relative/bin', EC_LUAJIT: undefined } }) === null, 'relative PATH entries are ignored');
      ok(findLua({ env: { PATH: path.dirname(lua) } }) === path.join(path.dirname(lua), exe) && path.isAbsolute(lua), 'the interpreter is found by absolute path');
    }
    ok(findLua({ env: { EC_LUAJIT: exe } }) === null, 'a relative EC_LUAJIT is ignored');

    // Every example passes check and test, so the docs' working code stays working.
    const EX = path.join(__dirname, '..', 'examples');
    for (const name of fs.readdirSync(EX).filter((d) => fs.statSync(path.join(EX, d)).isDirectory())) {
      const c = cli('check', path.join(EX, name));
      const t = cli('test', path.join(EX, name));
      // UI edits alone or heads alone: no code, so nothing to test
      const noLua = !fs.existsSync(path.join(EX, name, 'hooks.json')) || ['new-head', 'good-length'].includes(name);
      ok(c.status === 0 && t.status === 0 && (noLua ? /no tests to run/.test(t.stdout) : /, 0 failed/.test(t.stdout)), `example ${name} passes check and test (${(c.stdout + c.stderr + t.stdout + t.stderr).trim().split('\n').slice(-3).join(' | ')})`);
    }
    // every example against the real game's Lua, when a decompiled copy is at
    // hand (EC_GAME_LUA: a folder of game Lua at its game paths; the
    // maintainer's, never in this repository)
    const realLua = process.env.EC_GAME_LUA;
    if (realLua && fs.existsSync(realLua)) {
      for (const name of fs.readdirSync(EX).filter((n) => fs.existsSync(path.join(EX, n, 'hooks.json')))) {
        const at = path.join(tmp, `real-${name}`);
        fs.cpSync(path.join(EX, name), at, { recursive: true });
        const h = JSON.parse(fs.readFileSync(path.join(at, 'hooks.json'), 'utf8'));
        for (const part of [h, ...(h.alsoFiles || h.more || []), ...(h.tune || [])]) {
          const src = path.join(realLua, ...part.file.split('/'));
          if (!fs.existsSync(src)) continue;   // check then names the missing file
          fs.mkdirSync(path.dirname(path.join(at, 'game', 'lua', ...part.file.split('/'))), { recursive: true });
          fs.copyFileSync(src, path.join(at, 'game', 'lua', ...part.file.split('/')));
        }
        const rc = cli('check', at);
        ok(rc.status === 0 && /Hooks fit your game's files/.test(rc.stdout), `example ${name} fits the real game (${(rc.stdout + rc.stderr).trim().split('\n').slice(-3).join(' | ')})`);
      }
      const wrong = mapProblems(fs.readFileSync(path.join(__dirname, '..', 'docs', 'GAME_MAP.md'), 'utf8'), realLua);
      ok(!wrong.length, `every file, function and event in GAME_MAP.md is in the real game (${wrong.join('; ')})`);
    } else console.log('  (EC_GAME_LUA not set: examples and the game map not checked against the real game)');
    // a new feature's author is a placeholder: check says so, an example says nothing
    const placeholder = path.join(tmp, 'no-author');
    cli('init', 'no-author', placeholder);
    ok(/still has "Your name" as the author/.test(cli('check', placeholder).stdout) && !/Your name/.test(cli('check', path.join(EX, 'extra-reviews')).stdout), 'check says when the author is still "Your name"');
    // check --json: one object, problems with file and line; doctor says what is ready
    const cj = cli('check', '--json', path.join(EX, 'extra-reviews'));
    const cjo = JSON.parse(cj.stdout);
    ok(cj.status === 0 && cjo.ok === true && cjo.feature.id === 'extra-reviews' && Array.isArray(cjo.problems) && !cjo.problems.length && /^OK: /.test(cjo.summary), 'check --json prints one object for a good feature');
    const badJ = path.join(tmp, 'bad-json');
    fs.cpSync(path.join(EX, 'extra-reviews'), badJ, { recursive: true });
    fs.writeFileSync(path.join(badJ, 'src', 'feature.lua'), 'local M = {}\nfunction M.update() return os.time() end\nreturn M\n');
    const bj = cli('check', '--json', badJ);
    const bjo = JSON.parse(bj.stdout);
    ok(bj.status === 1 && bjo.ok === false && bjo.problems.some((p) => p.file === 'src/feature.lua' && p.line === 2 && /"os"/.test(p.message)), `check --json gives each problem's file and line (${bj.stdout.slice(0, 200)})`);
    const doc = spawnSync(process.execPath, [CLI, 'doctor', path.join(EX, 'extra-reviews')], { encoding: 'utf8', env: { ...process.env, EC_LUAJIT: lua } });
    // its exit code says whether anything is left to fix (git or gh may be
    // missing on the machine running the tests, as in the SDK zip's own test)
    ok(/LuaJIT/.test(doc.stdout) && /Node\.js/.test(doc.stdout) && /game\/\s+not pulled/.test(doc.stdout) && (doc.status === 0) === /Ready to make features/.test(doc.stdout), `doctor lists what is ready, and exits 1 only with something to fix (${doc.stdout.trim().split('\n').pop()})`);
    const docNo = spawnSync(process.execPath, [CLI, 'doctor'], { encoding: 'utf8', cwd: tmp, env: { ...process.env, EC_LUAJIT: 'relative-luajit', PATH: '' } });
    ok(docNo.status === 1 && /FIX\s+LuaJIT/.test(docNo.stdout), 'and says what to fix when LuaJIT is missing');

    // the line hook example placed in a stand-in game file, as check does with game/ pulled
    const wf = path.join(tmp, 'extra-reviews');
    fs.cpSync(path.join(EX, 'extra-reviews'), wf, { recursive: true });
    fs.mkdirSync(path.join(wf, 'game', 'lua', 'rules', 'challenge'), { recursive: true });
    fs.writeFileSync(path.join(wf, 'game', 'lua', 'rules', 'challenge', 'challengehelper.lua'), [
      'local x = 1', 'function getRemainingChallenges(arg_4_0, arg_4_1, arg_4_2)', '\tlocal var_4_0 = 0',
      '\tlocal var_4_1 = arg_4_2:getMatchType().decisionReviewsPerInnings', '\treturn var_4_1 - var_4_0', 'end', ''].join('\r\n'));
    const wc = cli('check', wf);
    ok(wc.status === 0 && /1 line hook\(s\) in rules\/challenge\/challengehelper\.lua/.test(wc.stdout) && /Hooks fit your game's files/.test(wc.stdout) && /line 4/.test(wc.stdout),
      `the line hook example lands in a game file with other numbers (${(wc.stdout + wc.stderr).trim().split('\n').slice(-4).join(' | ')})`);
  }

  // ---------------------------------------------------------------- ec-feature find
  {
    const fp = path.join(tmp, 'find-feature');
    cli('init', 'find-feature', fp, '--hooks');
    ok(cli('find', 'Thing.go', fp).status !== 0 && /game pull/.test(cli('find', 'Thing.go', fp).stderr), 'find without game/lua says to pull it');
    const gl = path.join(fp, 'game', 'lua', 'sim');
    fs.mkdirSync(gl, { recursive: true });
    fs.writeFileSync(path.join(gl, 'thing.lua'), ['Thing = {}', 'function Thing.go(arg_1_0)', '\tlocal function helper() return 1 end', '\treturn helper()', 'end',
      'function topLevel(arg_2_0) return Thing.go(arg_2_0) end', 'local reg = { GoEvent = Thing.go }', 'send({ type = "GoEvent" })', 'function Thing.onGoEvent(arg_3_0) end', ''].join('\n'));
    fs.writeFileSync(path.join(gl, 'other.lua'), 'Thing.go(1)\nThing:go()\n-- Thing.go( in a comment\n');
    const fn = cli('find', 'Thing.go', fp);
    ok(fn.status === 0 && /Where Thing\.go is defined \(1\)/.test(fn.stdout) && /"target": "Thing\.go"/.test(fn.stdout) && /called \(any owner[^\n]*\(3\)/.test(fn.stdout)
      && /referred to without a call[^\n]*\(1\)/.test(fn.stdout), `find names definitions, calls (not comments) and registrations (${fn.stdout})`);
    ok(/a local function: hooks cannot name it, a line hook inside it can/.test(cli('find', 'helper', fp).stdout), 'a local function is said to need a line hook');
    ok(/"target": "topLevel"/.test(cli('find', 'topLevel', fp).stdout), 'a function of the file itself is named bare');
    const ev = cli('find', 'GoEvent', fp);
    ok(/named as a string[^\n]*\(1\)/.test(ev.stdout) && /Who listens for it \(2\)/.test(ev.stdout), `find an event: where it is sent and who listens (${ev.stdout})`);
    ok(/1 game event names/.test(cli('find', '--events', fp).stdout) && /GoEvent  1/.test(cli('find', '--events', fp).stdout), 'find --events lists the event names');
    ok(/Lines with "helper\(\)" \(2\)/.test(cli('find', '--text', 'helper()', fp).stdout), 'find --text matches plain text');
    ok(cli('find', 'not a name', fp).status !== 0, 'find refuses what is not a name');
  }

  // ---------------------------------------------------------------- functions nothing calls
  {
    const { neverCalled } = require('../lib/lint.js');
    const names = (src, r) => neverCalled(src, { hooks: [], ...r }).map((n) => n.name).join();
    const M = (body) => `local M = {}\n${body}\nreturn M\n`;
    ok(names(M('function M.update(dt) end')) === 'update' && names(M('function M.update(dt) end'), { hooks: [{ call: 'update' }] }) === '', 'update with no update hook never runs');
    ok(names(M('M.draw = function() end\nfunction M.onMoment() end')) === 'onMoment,draw' && names(M('M.draw = function() end'), { overlay: true }) === '', 'so do draw and onMoment, however they are set');
    ok(names(M('function M.prefix() end'), { alsoFiles: [{ hooks: [{ call: 'prefix' }] }] }) === '', 'a hook in another file counts');
    ok(names(M('-- function M.update(dt) end\nlocal s = "M.draw = 1"\nfunction M.updateAll() end\nlocal other = {}\nfunction other.update() end\nif M.draw == nil then end')) === '', 'comments, text, other names and other tables do not count');
    ok(names(M('function M.line(a) end\nfunction M.onMoment() M.line(1) end'), { moments: ['ball'] }) === '', 'nor does a helper its own code calls');
    const np = path.join(tmp, 'never-runs');
    cli('init', 'never-runs', np, '--hooks');
    const f = path.join(np, 'src', 'feature.lua'), src = fs.readFileSync(f, 'utf8');
    fs.writeFileSync(f, src.replace(/return M\s*$/, 'function M.onInput(name) end\n\nreturn M\n'));
    const said = cli('check', np);
    ok(said.status === 0 && /Note: src\/feature\.lua: onInput never runs in the game: nothing asks for it\. It needs "input" in feature\.json/.test(said.stdout), `check notes it, and passes (${said.stdout.slice(0, 300)})`);
    const EX = path.join(__dirname, '..', 'examples');
    const bad = fs.readdirSync(EX).filter((d) => fs.existsSync(path.join(EX, d, 'src', 'feature.lua')) && /never runs in the game/.test(cli('check', path.join(EX, d)).stdout));
    // no hooks: check names the file that would do, not a number of hooks
    const bare = path.join(tmp, 'no-hooks');
    fs.mkdirSync(path.join(bare, 'src'), { recursive: true });
    fs.writeFileSync(path.join(bare, 'src', 'feature.lua'), 'return {}\n');
    const bareSays = (feature, hooks) => {
      fs.writeFileSync(path.join(bare, 'feature.json'), JSON.stringify({ id: 'bare', name: 'Bare', version: '1.0.0', author: 'Someone', ...feature }));
      fs.writeFileSync(path.join(bare, 'hooks.json'), JSON.stringify({ file: 'sim/universe/universe.lua', hooks: [], ...hooks }));
      const r = cli('check', bare);
      return r.stdout + r.stderr;
    };
    ok(/hooks: empty, so "file" must be listeners\/vibration\/vibration_listener\.lua/.test(bareSays({}, { moments: ['boundary'] })), 'moments with the wrong file: check names the right one');
    ok(/hooks: empty, so "file" must be sim\/hud\/emotesdisplay_hud\.lua/.test(bareSays({ overlay: true }, {})), 'and for the overlay');
    ok(/nothing else runs this feature/.test(bareSays({}, {})), 'a feature nothing runs is told what would run it');
    ok(!bad.length, `every function of every example runs (${bad.join(', ')})`);
  }

  // ---------------------------------------------------------------- the library (ec-feature add)
  {
    const LIBDIR = path.join(__dirname, '..', 'library');
    const mods = fs.readdirSync(LIBDIR).filter((f) => f.endsWith('.lua')).map((f) => f.slice(0, -4));
    ok(mods.length >= 3 && mods.every((m) => fs.existsSync(path.join(LIBDIR, 'test', `${m}_test.lua`))), 'every library module has its tests');
    for (const m of mods) {
      const src = fs.readFileSync(path.join(LIBDIR, `${m}.lua`), 'utf8');
      ok(!lint(src).length, `library ${m} keeps the code rules (${lint(src).map((p) => p.text).join('; ')})`);
    }
    const lp = path.join(tmp, 'lib-feature');
    cli('init', 'lib-feature', lp, '--hooks');
    const listed = cli('add', '--list');
    ok(listed.status === 0 && mods.every((m) => listed.stdout.includes(m)), 'add --list names every module');
    ok(cli('add', 'nonesuch', lp).status !== 0, 'add refuses a module the library does not have');
    ok(cli('add', 'timers', path.join(tmp, 'nowhere')).status !== 0, 'add refuses a folder with no feature.json');
    ok(cli('add', 'timers', lp).status === 0 && fs.readFileSync(path.join(lp, 'src', 'timers.lua'), 'utf8').startsWith('-- ec-feature library: timers'), 'add copies the module into src/, marked as the library\'s');
    fs.appendFileSync(path.join(lp, 'src', 'timers.lua'), '-- changed\n');
    ok(/Note: src\/timers\.lua is not the SDK's library/.test(cli('check', lp).stdout), 'check notes a copy that differs from the library');
    ok(cli('add', 'timers', lp).status === 0 && !/Note: src\/timers/.test(cli('check', lp).stdout), 'add again updates it');
    fs.writeFileSync(path.join(lp, 'src', 'bus.lua'), 'return {}\n');
    ok(cli('add', 'bus', lp).status !== 0 && fs.readFileSync(path.join(lp, 'src', 'bus.lua'), 'utf8') === 'return {}\n', 'add never overwrites the author\'s own file of that name');
    const ulp = path.join(tmp, 'lib-uionly');
    cli('init', 'lib-uionly', ulp, '--ui');
    ok(cli('add', 'timers', ulp).status !== 0 && !fs.existsSync(path.join(ulp, 'src')), 'add refuses a feature made only of UI edits');
    const linked = path.join(tmp, 'lib-linked');
    cli('init', 'lib-linked', linked, '--hooks');
    fs.rmSync(path.join(linked, 'src'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'lib-elsewhere'));
    fs.symlinkSync(path.join(tmp, 'lib-elsewhere'), path.join(linked, 'src'), 'junction');
    ok(cli('add', 'timers', linked).status !== 0 && !fs.readdirSync(path.join(tmp, 'lib-elsewhere')).length, 'add never writes through a link planted in the folder');
    // each module's own tests, in a feature that uses it
    if (lua) {
      for (const m of mods) {
        const fp = path.join(tmp, `lib-${m}`);
        cli('init', `lib-${m}`, fp, '--hooks');
        cli('add', m, fp);
        fs.writeFileSync(path.join(fp, 'src', 'feature.lua'), `return { lib = use("${m}") }\n`);
        const fj = JSON.parse(fs.readFileSync(path.join(fp, 'feature.json'), 'utf8'));
        fs.writeFileSync(path.join(fp, 'feature.json'), JSON.stringify({ ...fj, store: true }));
        for (const t of fs.readdirSync(path.join(fp, 'test'))) fs.rmSync(path.join(fp, 'test', t));
        fs.copyFileSync(path.join(LIBDIR, 'test', `${m}_test.lua`), path.join(fp, 'test', `${m}_test.lua`));
        const r = cli('test', fp);
        ok(r.status === 0 && / 0 failed/.test(r.stdout), `library ${m}: its tests pass in a feature (${(r.stdout + r.stderr).trim().split('\n').slice(-4).join(' / ')})`);
      }
    }
  }

  // ---------------------------------------------------------------- your game, through Extra Cover
  const Game = require('../lib/game.js');
  const fake = path.join(tmp, 'fake-ec');
  const touch = (p) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, ''); };
  touch(path.join(fake, 'Programs', 'Extra Cover', 'resources', 'engine', 'C26Customizer.Cli.exe'));
  touch(path.join(fake, 'Programs', 'Extra Cover', 'resources', 'luatools', 'luajit-decompiler-v2.exe'));
  touch(path.join(fake, 'Programs', 'Extra Cover', 'Extra Cover.exe'));
  const found = Game.findApp({ LOCALAPPDATA: fake });
  ok(found && /resources[\\/]engine[\\/]C26Customizer\.Cli\.exe$/.test(found.engine) && /Extra Cover\.exe$/.test(found.app), 'Extra Cover\'s engine and tools are found in its default install');
  ok(Game.findApp({ EC_APP: path.join(fake, 'Programs', 'Extra Cover', 'resources') }).engine === found.engine, 'or through EC_APP, at its folder or its resources');
  ok(Game.findApp({ LOCALAPPDATA: fake }, { untrusted: [path.join(fake, 'Programs')] }) === null, 'never from inside a folder someone sent you');
  ok(Game.findApp({ LOCALAPPDATA: path.join(tmp, 'nowhere') }) === null, 'and none when it is not installed');
  const archive = path.join(fake, 'Programs', 'Extra Cover', 'resources', 'app.asar');
  const install = (version, modules) => {
    const pkg = Buffer.from(JSON.stringify({ version }));
    const directory = Buffer.from(JSON.stringify({ files: {
      'package.json': { offset: '0', size: pkg.length },
      features: { files: Object.fromEntries(modules.map(name => [name, { size: 1 }])) },
    } }));
    const header = Buffer.alloc(16 + Math.ceil(directory.length / 4) * 4);
    [4, header.length - 8, header.length - 12, directory.length].forEach((v, i) => header.writeUInt32LE(v, 4 * i));
    directory.copy(header, 16);
    fs.writeFileSync(archive, Buffer.concat([header, pkg]));
  };
  const diagnose = () => spawnSync(process.execPath, [CLI, 'doctor'], { encoding: 'utf8', cwd: tmp,
    env: { ...process.env, EC_APP: path.dirname(found.app), PATH: '' } });
  ok(!Game.featureHost(found).ok, 'missing app archive is not a working feature host');
  install('0.6.0', []);
  const legacy = diagnose();
  ok(legacy.status === 1 && /FIX +Extra Cover +.*0.6.0 lacks/.test(legacy.stdout) && !legacy.stdout.includes('Developer mode'), 'legacy app needs a beta, even with extraction tools');
  ok(!Game.openInApp('test.c26pack', { LOCALAPPDATA: fake }).ok, 'dev declines to launch the old app');
  install('0.7.0-beta.1', ['host.js', 'pack.js', 'trust.js']);
  ok(Game.featureHost(found).ok && diagnose().stdout.includes('0.7.0-beta.1 (feature host)'), 'beta host and version detected');
  fs.writeFileSync(archive, Buffer.alloc(16, 255));
  ok(!Game.featureHost(found).ok, 'malformed archive is handled');
  ok(!Game.featureHost({ app: null }).ok, 'checkout with extraction tools alone has no desktop program');
  const steamapps = path.join(tmp, 'steam', 'steamapps');
  const gameDir = path.join(steamapps, 'common', 'Cricket 26');
  touch(path.join(gameDir, 'data', 'data-0.blobset.pc'));
  fs.writeFileSync(path.join(steamapps, 'appmanifest_123.acf'), '"AppState"\n{\n\t"installdir"\t\t"Cricket 26"\n\t"buildid"\t\t"26557458"\n}\n');
  ok(Game.steamBuild(gameDir) === '26557458', 'the game\'s Steam build is read from its appmanifest');
  const ecData = path.join(tmp, 'appdata', 'extra-cover');
  fs.mkdirSync(ecData, { recursive: true });
  fs.writeFileSync(path.join(ecData, 'settings.json'), JSON.stringify({ gamePath: gameDir }));
  // Extra Cover saves only a drive-letter game path, so findGame accepts only
  // one: on Linux (CI, cloud sessions) the temp folder has none.
  if (process.platform === 'win32') ok(Game.findGame({ APPDATA: path.join(tmp, 'appdata') }) === path.resolve(gameDir), 'the game is the one Extra Cover found');
  else ok(Game.findGame({ APPDATA: path.join(tmp, 'appdata') }) === null, 'a game path without a drive letter is never taken from Extra Cover\'s settings');
  ok(Game.findGame({ EC_GAME: gameDir }) === path.resolve(gameDir), 'or EC_GAME');
  let gameErr = null; try { Game.findGame({ EC_GAME: tmp }); } catch (e) { gameErr = e; }
  ok(gameErr instanceof Game.GameError, 'an EC_GAME without the game is refused');
  const logFile = path.join(tmp, 'feature.log');
  fs.writeFileSync(logFile, 'old line\n');
  let pos = fs.statSync(logFile).size;
  fs.appendFileSync(logFile, 'new line\n');
  const t1 = Game.tail(logFile, pos);
  pos = t1.pos;
  ok(t1.text === 'new line' && Game.tail(logFile, pos).text === '', `dev shows only what the log gains (${t1.text})`);
  fs.writeFileSync(logFile, 'after rotation\n');
  ok(Game.tail(logFile, pos).text === 'after rotation', 'and starts again from the top when the log is rotated');

  // ---------------------------------------------------------------- the docs
  // Every relative link in the docs leads to a file that exists.
  const ROOT = path.join(__dirname, '..');
  const docFiles = ['README.md', 'AGENTS.md', 'llms.txt', 'CONTRIBUTING.md', 'examples/README.md',
    ...fs.readdirSync(path.join(ROOT, 'docs')).map((f) => `docs/${f}`),
    ...fs.readdirSync(path.join(ROOT, 'examples')).filter((d) => fs.existsSync(path.join(ROOT, 'examples', d, 'README.md'))).map((d) => `examples/${d}/README.md`)];
  const broken = [];
  for (const rel of docFiles) {
    const text = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    for (const m of text.matchAll(/\]\(([^)\s]+)\)/g)) {
      const target = m[1].split('#')[0];
      if (!target || /^[a-z]+:/i.test(target)) continue;
      if (!fs.existsSync(path.resolve(path.dirname(path.join(ROOT, rel)), target))) broken.push(`${rel} → ${m[1]}`);
    }
  }
  ok(!broken.length, `every relative link in the docs works (${broken.join(', ')})`);
  // The SDK's code keeps its notice wherever it is copied: in the licence, in
  // every Lua file that goes into a feature's pack, and in a new feature.
  {
    const NOTICE = 'Required Notice: Copyright 2026 Asit Joshi (Extra Cover SDK)';
    const URL_ = 'https://polyformproject.org/licenses/shield/1.0.0';
    const has = (p) => { const t = fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n'); return t.includes(`\n-- ${NOTICE}\n-- Licence: ${URL_} `); };
    ok(fs.readFileSync(path.join(ROOT, 'LICENSE.md'), 'utf8').startsWith(NOTICE), 'the licence starts with the copyright notice');
    const luaIn = (d) => (fs.existsSync(d) ? fs.readdirSync(d).filter((f) => f.endsWith('.lua')).map((f) => path.join(d, f)) : []);
    const copied = [path.join(ROOT, 'library'), path.join(ROOT, 'template', 'src'), path.join(ROOT, 'template-hooks', 'src'),
      ...fs.readdirSync(path.join(ROOT, 'examples')).map((e) => path.join(ROOT, 'examples', e, 'src'))].flatMap(luaIn);
    const without = copied.filter((p) => !has(p)).map((p) => path.relative(ROOT, p));
    ok(copied.length >= 20 && !without.length, `every SDK file copied into a feature carries it (${without.join(', ')})`);
    const nd = path.join(tmp, 'noticed');
    cli('init', 'noticed', nd);
    cli('add', 'timers', nd);
    ok(has(path.join(nd, 'src', 'feature.lua')) && has(path.join(nd, 'src', 'timers.lua')), 'and so does a new feature, with a module added');
  }
  // The feature folder's AGENTS.md is the SDK's own from Workflow down (so
  // what an agent is told is the same wherever it starts), has no links (they
  // would lead nowhere in a feature folder), and ends with the notes line.
  {
    const Agents = require('../lib/agents.js');
    const root = fs.readFileSync(path.join(ROOT, 'AGENTS.md'), 'utf8').replace(/\r\n/g, '\n');
    const tpl = Agents.template('AGENTS.md');
    const from = (t) => t.slice(t.indexOf('## Workflow'));
    ok(from(root).trimEnd() === from(tpl).slice(0, from(tpl).indexOf(Agents.NOTES)).trimEnd(), 'template/AGENTS.md says what AGENTS.md says, from Workflow down');
    ok(!/\]\((?![a-z]+:)/i.test(tpl) && tpl.trimEnd().endsWith(Agents.NOTES), 'template/AGENTS.md has no relative links and ends with the notes line');
    const pages = new Set(Agents.PAGES.map(([, f]) => f));
    // the idea is questioned and planned before code, wherever an agent starts
    const skill = fs.readFileSync(path.join(ROOT, 'skills', 'extracover-sdk', 'SKILL.md'), 'utf8');
    ok([skill, root, tpl].every((t) => /one question at a time/i.test(t) && /smallest version\s+worth\s+playing/.test(t) && /DESIGN\.md/.test(t)), 'the skill and the agent instructions question an idea and agree a plan before code');
    ok([skill, root, tpl].every((t) => /capability request/i.test(t) && /only after their yes/.test(t)), 'and offer to ask for what the SDK cannot do, sent only after a yes');
    // the forms are in the repository, not in the zip (whose tests run without them)
    const formPath = path.join(ROOT, '.github', 'ISSUE_TEMPLATE', 'capability-request.yml');
    const form = fs.existsSync(formPath) ? fs.readFileSync(formPath, 'utf8') : null;
    const heads = [...tpl.slice(tpl.indexOf('with these headings:')).split('Without it')[0].replace(/\s+/g, ' ').matchAll(/\*([^*]+)\*/g)].map((m) => m[1]);
    if (form) ok(heads.length === 6 && heads.every((h) => form.includes(`label: ${h}`)), `the headings agents use are the form's (${heads.filter((h) => !form.includes(`label: ${h}`)).join(', ')})`);
    const unlisted = fs.readdirSync(path.join(ROOT, 'docs')).filter((f) => f.endsWith('.md') && !pages.has(`docs/${f}`));
    ok(!unlisted.length && Agents.PAGES.every(([, f]) => fs.existsSync(Agents.abs(f))), `ec-feature docs has a page for every doc (${unlisted.join(', ')})`);
  }
  // What the docs say of own sounds is the limit the format has.
  {
    const stale = [...docFiles, 'template/AGENTS.md'].filter((rel) => rel !== 'CHANGELOG.md' && /(?:more than|at most|up to)\s+3\s+(?:sounds|of your own|own sounds)|3, 10 s each/i.test(fs.readFileSync(path.join(ROOT, rel), 'utf8')));
    ok(!stale.length, `no page still says 3 own sounds (${stale.join(', ')})`);
  }
  // The reference and the agent instructions name every blocked name, and
  // the reference states every limit the format enforces.
  const { BLOCKED } = require('../lib/lint.js');
  const ref = fs.readFileSync(path.join(ROOT, 'docs', 'REFERENCE.md'), 'utf8');
  const agents = fs.readFileSync(path.join(ROOT, 'AGENTS.md'), 'utf8');
  const missing = BLOCKED.filter((b) => !ref.includes(`\`${b}\``) || !(agents.includes(`\`${b}\``) || (/^load/.test(b) && agents.includes('`load*`'))));
  ok(!missing.length, `REFERENCE.md and AGENTS.md list every blocked name (${missing.join(', ')})`);
  const { LIMITS } = require('../lib/format.js');
  const unstated = Object.entries(LIMITS).filter(([, v]) => !ref.includes(String(v)));
  ok(!unstated.length, `REFERENCE.md states every format limit (${unstated.map(([k, v]) => `${k}=${v}`).join(', ')})`);
  // Every capability of the format is in the agent instructions, the list of what you can build and the reference.
  for (const word of ['prefix', 'postfix', 'events', 'onGameEvent', 'alsoFiles', 'controls', 'store', 'runsIn', 'overlay', 'draw(canvas, dt)']) {
    ok([agents, ref, fs.readFileSync(path.join(ROOT, 'docs', 'CAPABILITIES.md'), 'utf8')].every((t) => t.includes(word)), `"${word}" is documented for people and agents`);
  }
  // The Windows download's LuaJIT is looked for beside bin/, by absolute path.
  ok(path.isAbsolute(bundled()) && path.dirname(path.dirname(bundled())) === path.resolve(__dirname, '..') && path.basename(path.dirname(bundled())) === 'luajit', 'the bundled LuaJIT is <sdk>/luajit, by absolute path');

  // ---------------------------------------------------------------- UI edits
  const Ui = require('../lib/ui.js');
  const UE = (file, find, action, text) => ({ file, find, action, text });
  ok(!compose(F, H, { edits: [UE('hud/prematchhud.xaml', '<A/>', 'after', '<B/>')] }).problems.length && compose(F, H, { edits: [UE('hud/prematchhud.xaml', '<A/>', 'after', '<B/>')] }).recipe.ui.length === 1, 'ui.json edits go into the recipe');
  ok(!('ui' in compose(F, H).recipe), 'no ui.json, no ui in the recipe');
  for (const [ui, re, why] of [
    [{ edits: [] }, /1-128/, 'no edits'],
    [{ edits: [UE('a.xaml', 'x', 'after', 'y')], more: 1 }, /unknown field/, 'an unknown field'],
    [{ edits: [UE('../a.xaml', 'x', 'after', 'y')] }, /XAML path/, 'a path out of the UI folder'],
    [{ edits: [UE('a.xaml', 'x', 'move', 'y')] }, /action/, 'an unknown action'],
    [{ edits: [UE('a.xaml', 'x', 'after', '')] }, /needs text/, 'nothing to add'],
    [{ edits: [UE('a.xaml', 'x', 'after', '<!DOCTYPE a>')] }, /DTD/, 'a DTD'],
    [{ edits: [UE('a.xaml', 'x', 'after', '<x:Code/>')] }, /x:Code/, 'inline code'],
    [{ edits: Array.from({ length: 17 }, (_, i) => UE(`f${i}.xaml`, 'x', 'after', 'y')) }, /16 files/, 'more than 16 files'],
  ]) ok(compose(F, H, ui).problems.some((p) => re.test(p)), `ui.json refused: ${why}`);
  const stockX = '\uFEFF<Grid>\r\n  <A/>\r\n  <B/>\r\n  <A/>\r\n</Grid>\r\n';
  const editX = '<Grid>\n  <A/>\n  <B Size="2"/>\n  <A/>\n  <C/>\n</Grid>\n';
  const d = Ui.diff(stockX, editX, 'hud/x.xaml');
  ok(d.length === 2 && Ui.apply(stockX, d, 'hud/x.xaml') === editX.replace(/\n/g, '\r\n'), 'ui-diff edits rebuild the edited file; the stock file keeps its CRLF');
  ok(d.every((e) => !compose(F, H, { edits: [e] }).problems.length), 'ui-diff edits pass the format rules');
  let threw = null; try { Ui.apply(stockX, [UE('hud/x.xaml', '<A/>', 'after', '<D/>')], 'hud/x.xaml'); } catch (e) { threw = e; }
  ok(threw && /there 2 times/.test(threw.message), 'a find that is there twice is refused');
  threw = null; try { Ui.wellFormed('<Grid><A></Grid>'); } catch (e) { threw = e; }
  ok(threw && /closes <A>/.test(threw.message), 'XAML that is not well-formed is refused');

  const uiProj = path.join(tmp, 'ui-proj');
  ok(cli('init', 'ui-thing', uiProj, '--hooks').status === 0, 'init for the UI checks');
  fs.writeFileSync(path.join(tmp, 'stock.xaml'), stockX);
  fs.writeFileSync(path.join(tmp, 'edited.xaml'), editX);
  let r = cli('ui-diff', 'hud/x.xaml', path.join(tmp, 'stock.xaml'), path.join(tmp, 'edited.xaml'), uiProj);
  ok(r.status === 0 && JSON.parse(fs.readFileSync(path.join(uiProj, 'ui.json'), 'utf8')).edits.length === 2, `ui-diff writes ui.json (${r.stderr.trim()})`);
  r = cli('ui-diff', 'hud/x.xaml', path.join(tmp, 'stock.xaml'), path.join(tmp, 'edited.xaml'), uiProj);
  ok(r.status === 0 && JSON.parse(fs.readFileSync(path.join(uiProj, 'ui.json'), 'utf8')).edits.length === 2, 'running ui-diff again replaces that file\'s edits');
  const notFeature = fs.mkdtempSync(path.join(tmp, 'not-feature-'));
  r = cli('ui-diff', 'hud/x.xaml', path.join(tmp, 'stock.xaml'), path.join(tmp, 'edited.xaml'), notFeature);
  ok(r.status !== 0 && /no feature\.json/.test(r.stderr) && !fs.existsSync(path.join(notFeature, 'ui.json')), 'ui-diff writes nothing outside a feature folder');
  const progDir = fs.mkdtempSync(path.join(tmp, 'prog-'));
  const fakeGit = path.join(progDir, process.platform === 'win32' ? 'git.exe' : 'git');
  fs.writeFileSync(fakeGit, '');
  const { findProgram } = require('../lib/lua.js');
  ok(findProgram('git', { env: { PATH: progDir } }) === fakeGit && findProgram('git', { untrusted: [progDir], env: { PATH: progDir } }) === null
    && findProgram('git', { env: { PATH: 'relative' } }) === null, 'git and gh are found by full path, never in a feature folder or a relative PATH entry');
  r = cli('frobnicate');
  const proto = cli('constructor');
  ok(r.status === 1 && proto.status === 1 && /ec-feature/.test(proto.stdout), 'an unknown command (constructor included) shows the help');
  r = cli('check', uiProj);
  ok(r.status === 0 && /2 UI edit\(s\)/.test(r.stdout) && /form only/.test(r.stdout), `check counts the UI edits (${r.stdout.trim().split('\n')[0]})`);
  const gameUi = path.join(tmp, 'game-ui');
  fs.mkdirSync(path.join(gameUi, 'hud'), { recursive: true });
  fs.writeFileSync(path.join(gameUi, 'hud', 'x.xaml'), stockX);
  r = spawnSync(process.execPath, [CLI, 'check', uiProj], { encoding: 'utf8', env: { ...process.env, EC_GAME_UI: gameUi } });
  ok(r.status === 0 && /fit the game's XAML/.test(r.stdout), 'with EC_GAME_UI, check applies the edits to the game\'s XAML');
  fs.writeFileSync(path.join(gameUi, 'hud', 'x.xaml'), '<Grid>\n  <Z/>\n</Grid>\n');
  r = spawnSync(process.execPath, [CLI, 'check', uiProj], { encoding: 'utf8', env: { ...process.env, EC_GAME_UI: gameUi } });
  ok(r.status !== 0 && /not there/.test(r.stdout), 'edits the game\'s XAML no longer fits: check fails');
  // The pitch-report-accent example's edits apply to text shaped like the game's own.
  const exUi = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'examples', 'pitch-report-accent', 'ui.json'), 'utf8'));
  const exStock = '<UserControl xmlns:x="x">\r\n  <Grid x:Name="HeaderGrid">\r\n    <Grid.Background><LinearGradientBrush>\r\n      <GradientStop Offset="0" Color="#000000" />\r\n      <GradientStop Offset="1" Color="#262626" />\r\n    </LinearGradientBrush></Grid.Background>\r\n    <TextBlock x:Name="HeaderText" Text="{Binding Title}" />\r\n  </Grid>\r\n</UserControl>\r\n';
  const exOut = Ui.apply(exStock, Ui.read(exUi).edits, 'views/hud/papitchcondition.xaml');
  Ui.wellFormed(exOut);
  ok(exOut.includes('Color="#0B3D2E"') && exOut.includes('x:Name="HeaderText" FontWeight="SemiBold"') && !Ui.read(exUi).problems.length, 'the pitch-report-accent example applies and stays well-formed');
  // Text with its own Style and no font draws nothing in the game (2026-12-13):
  // check notes it; a Style based on a game text style, a FontFamily, a plain
  // TextBlock (the game's own default style) and the examples pass.
  const fe = (text) => [UE('views/hud/x.xaml', '<A/>', 'after', text)];
  const own = '<TextBlock x:Name="T" Text="{Binding X}"><TextBlock.Style><Style TargetType="TextBlock"><Setter Property="Visibility" Value="Visible" /></Style></TextBlock.Style></TextBlock>';
  ok(Ui.fontNotes(fe(own)).length === 1 && /TextBlock T has its own Style with no font/.test(Ui.fontNotes(fe(own))[0]), 'a TextBlock with its own Style and no font is noted, once');
  ok(!Ui.fontNotes(fe(own.replace('TargetType="TextBlock"', 'TargetType="TextBlock" BasedOn="{StaticResource Display_M}"'))).length, 'a Style based on a game text style: no note');
  ok(!Ui.fontNotes(fe(own.replace('<Setter Property="Visibility"', '<Setter Property="FontFamily" Value="{StaticResource Technor}" /><Setter Property="Visibility"'))).length, 'a Style that sets a FontFamily: no note');
  ok(!Ui.fontNotes(fe(own.replace('x:Name="T"', 'x:Name="T" FontFamily="{StaticResource Technor}"'))).length && !Ui.fontNotes(fe('<TextBlock Text="a" /><TextBlock Style="{StaticResource Display_M}">b</TextBlock>')).length, 'a FontFamily on the TextBlock, a plain TextBlock or a named Style: no note');
  for (const ex of fs.readdirSync(path.join(__dirname, '..', 'examples'))) {
    const p = path.join(__dirname, '..', 'examples', ex, 'ui.json');
    if (fs.existsSync(p)) ok(!Ui.fontNotes(Ui.read(JSON.parse(fs.readFileSync(p, 'utf8'))).edits).length, `examples/${ex}: every TextBlock it adds has a font`);
  }
  // A feature made only of UI edits: no hooks.json, no src, no Lua.
  const onlyUi = path.join(tmp, 'only-ui');
  fs.mkdirSync(onlyUi);
  fs.writeFileSync(path.join(onlyUi, 'feature.json'), JSON.stringify({ id: 'only-ui', name: 'Only UI', version: '1.0.0', author: 'Me' }));
  fs.writeFileSync(path.join(onlyUi, 'ui.json'), JSON.stringify({ edits: d }));
  r = cli('check', onlyUi);
  ok(r.status === 0 && /made only of UI edits/.test(r.stdout), 'ui.json with no hooks.json: a feature made only of UI edits');
  r = cli('test', onlyUi);
  ok(r.status === 0 && /no tests to run/.test(r.stdout), 'test needs no LuaJIT for it');
  r = cli('build', onlyUi);
  ok(r.status === 0 && fs.existsSync(path.join(onlyUi, 'dist', 'only-ui-1.0.0.c26pack')), 'build packs it');
  fs.mkdirSync(path.join(onlyUi, 'src'));
  fs.writeFileSync(path.join(onlyUi, 'src', 'feature.lua'), 'return {}');
  r = cli('check', onlyUi);
  ok(r.status !== 0 && /hooks\.json is not/.test(r.stdout), 'src/feature.lua without hooks.json is a problem');
  fs.rmSync(path.join(onlyUi, 'src'), { recursive: true });
  fs.writeFileSync(path.join(onlyUi, 'feature.json'), JSON.stringify({ id: 'only-ui', name: 'Only UI', version: '1.0.0', author: 'Me', store: true }));
  ok(cli('check', onlyUi).status !== 0, 'a feature made only of UI edits cannot ask for store');
  ok(!compose(F, null, { edits: d }).problems.some((p) => !/unknown field|no Lua/.test(p)) && compose({ id: 'x1', name: 'X', version: '1.0', author: 'Me' }, null, { edits: d }).recipe.file === undefined, 'compose with hooks null and ui: no Lua in the recipe');
  if (canBuild) {
    r = cli('build', uiProj);
    const datZip = fs.readFileSync(path.join(uiProj, 'dist', 'ui-thing-0.1.0.c26pack'));
    ok(r.status === 0 && datZip.includes(Buffer.from('"ui":[')), 'build carries the UI edits in the recipe');
  }

  // A feature folder can come from someone else, game/ and all (security review)
  {
    const G = require('../lib/game.js');
    const out = path.join(tmp, 'links', 'game');
    const elsewhere = path.join(tmp, 'links-elsewhere');
    fs.mkdirSync(path.join(out, 'xaml'), { recursive: true });
    fs.mkdirSync(elsewhere, { recursive: true });
    fs.symlinkSync(elsewhere, path.join(out, 'lua'), 'junction');
    const refused = (q) => { try { G.noLinks(out, q); return false; } catch (err) { return /is a link|outside/.test(err.message); } };
    ok(refused(path.join(out, 'lua', 'sim', 'x.lua')) && refused(path.join(out, 'lua')), 'game pull never writes or removes through a link planted in game/');
    ok(!refused(path.join(out, 'xaml', 'views', 'x.xaml')) && !refused(path.join(out, 'pull.json')) && refused(path.join(out, '..', 'x')), 'plain folders and files under game/ are fine; nothing outside it');
    const w = path.win32;
    ok(!G.inside('C:\\Users\\me\\AppData\\Local\\Extra Cover SDK\\cache', 'D:\\mods\\f\\game', w) && G.inside('D:\\mods\\f\\game\\.cache', 'D:\\mods\\f\\game', w)
      && !G.inside('D:\\mods\\f\\x', 'D:\\mods\\f\\game', w), 'a cache on another drive is outside game/ (not a link to check), one in game/.cache is inside');
    const S = require('../lib/stock.js');
    const st = 'a\nlocal var_1_2 = x.accepted\nb\nlocal var_9_9 = x.accepted\n' + 'z\n'.repeat(12);
    const [dup, many, none] = S.checkPart({ file: 'f.lua', hooks: [], anchors: [{ line: 'local var_4_8 = x.accepted', count: 1 }, { line: 'z', count: 1 }, { line: 'nope', count: 1 }] }, st);
    ok(/2 time\(s\) \(lines 2, 4\)/.test(dup) && /Numbered names/.test(dup), 'an anchor found too often names the lines, and says numbered names are ignored');
    ok(/\(lines 5, 6, 7, 8, 9, 10, 11, 12, \.\.\.\)/.test(many) && /0 time\(s\), hooks/.test(none), 'at most 8 lines are named; an anchor not found names none');
    const lua2 = findLua();
    if (lua2) {
      const dir = path.join(tmp, 'tunecheck');
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'paths.txt'), ['Config.Speed', 'number'].join(String.fromCharCode(9)) + String.fromCharCode(10));
      fs.writeFileSync(path.join(dir, 'text.lua'), 'Config = { Speed = 4 }' + String.fromCharCode(10));
      const dump = spawnSync(lua2, ['-e', `local f = io.open([[${path.join(dir, 'b.lua')}]], "wb") f:write(string.dump(function() Config = { Speed = 4 } end)) f:close()`], { encoding: 'utf8' });
      const run = (f) => spawnSync(lua2, [path.join(__dirname, '..', 'lib', 'tunecheck.lua'), path.join(dir, f), path.join(dir, 'paths.txt')], { encoding: 'utf8' });
      const t1 = run('text.lua'), t2 = run('b.lua');
      ok(dump.status === 0 && t1.stdout.trim() === 'ok' && t2.status === 2 && /not plain Lua text/.test(t2.stderr), 'the tune check runs a game file as Lua text only: bytecode is refused');
    }
  }

  // The live log (ec-feature log / dev)
  {
    const LV = require('../lib/logview.js');
    const NL = String.fromCharCode(10);
    ok(LV.classify('21:01:02 update: extracover-feature-my-thing:42: attempt to index a nil value') === 'error'
      && LV.classify('21:01:02 prefix: stopped: one call ran past 1 s') === 'error' && LV.classify('21:01:02 switched off after 25 errors') === 'error', 'errors, time limits and switch-offs read as errors');
    ok(LV.classify("21:01:02 slow: 12.0% of the game's time over 30 s") === 'warn' && LV.classify('21:01:02 cost: 4 calls in 60 s, 0.10 ms a second, slowest 1.0 ms (update)') === 'cost'
      && LV.classify('21:01:02 sounds: bat (played)') === 'info', "slow is a warning, cost lines are quiet, the feature's own lines are plain");
    ok(LV.aboutFeature('[op] mod:apply sdk-showcase ok', 'sdk-showcase') && !LV.aboutFeature('[op] mod:apply sdk-showcase-2 ok', 'sdk-showcase') && !LV.aboutFeature('xsdk-showcase', 'sdk-showcase'), "Extra Cover's lines are matched on the whole feature id");
    const env = { TEMP: path.join(tmp, 'lv-temp'), APPDATA: path.join(tmp, 'lv-appdata') };
    fs.mkdirSync(env.TEMP, { recursive: true });
    fs.mkdirSync(path.join(env.APPDATA, 'extra-cover', 'logs'), { recursive: true });
    const flog = path.join(env.TEMP, 'extracover-feature-my-thing.log');
    const alog = path.join(env.APPDATA, 'extra-cover', 'logs', 'main.log');
    fs.writeFileSync(flog, ['10:00:00 setup: one', '10:00:01 two', '10:00:02 three', ''].join(NL));
    fs.writeFileSync(alog, '2026-12-07T10:00:00.000Z INFO  [op] mod:apply my-thing ok' + NL);
    const seen = [];
    const f = LV.follow({ id: 'my-thing', say: (l) => seen.push(l), lines: 2, env, intervalMs: 1e9 });
    ok(seen.join('|') === '10:00:01 two|10:00:02 three', `it starts with the last lines of the feature log (${seen.join('|')})`);
    fs.appendFileSync(flog, '10:00:03 update: extracover-feature-my-thing:7: oops' + NL + '10:00:04 half');
    fs.appendFileSync(alog, '2026-12-07T10:00:05.000Z WARN  [apply] my-thing refused: overlap' + NL + '2026-12-07T10:00:05.000Z INFO  other-pack ok' + NL);
    f.poll();
    ok(seen.includes('10:00:03 update: extracover-feature-my-thing:7: oops') && !seen.some((l) => l.includes('half')), 'new lines follow; a line still being written waits for its end');
    ok(seen.some((l) => l.startsWith('[Extra Cover] 10:00:05Z WARN') && l.includes('my-thing refused')) && !seen.some((l) => l.includes('other-pack')), "Extra Cover's lines about the feature are merged in, marked; others are left out");
    fs.appendFileSync(flog, 'way' + NL);
    f.poll();
    ok(seen.includes('10:00:04 halfway'), 'the finished line then shows whole');
    fs.writeFileSync(flog, '11:30:00 setup: again' + NL);
    f.poll();
    ok(seen.includes('── 11:30 ──') && seen.includes('11:30:00 setup: again'), 'a rotated log is read from the top; a long gap is marked as a new session');
    const sum = f.stop();
    ok(/1 error\(s\), 1 warning\(s\)/.test(sum), `the summary counts what was seen (${sum})`);
    const g = [];
    const v = LV.viewer({ id: 'my-thing', say: (l) => g.push(l), grep: 'BAT' });
    v.feature('10:00:00 sounds: bat (played)'); v.feature('10:00:01 sounds: wicket (played)');
    ok(g.length === 1 && g[0].includes('bat'), '--grep keeps matching lines, any case');
    const ESC = String.fromCharCode(27);
    ok(LV.render('error', 'x', true) === `${ESC}[31mx${ESC}[0m` && LV.render('error', 'x', false) === 'x' && !LV.useColor({ isTTY: true }, { NO_COLOR: '' }), 'colour only on a terminal, never with NO_COLOR');
    ok(!LV.render('info', `a${ESC}]0;title\u0007b${ESC}[2J\u009bc\td`, true).replace(/\x1b\[[0-9;]*m/g, '').match(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/) && LV.render('info', 'x\ty', false) === 'x\ty', 'a feature\'s log line cannot send terminal escapes (tabs stay)');
    const lvFile = path.join(tmp, 'utf8.log');
    fs.writeFileSync(lvFile, Buffer.concat([Buffer.from('ok '), Buffer.from('😀').subarray(0, 2)]));
    const g1 = LV.gained(lvFile, 0);
    fs.appendFileSync(lvFile, Buffer.from('😀').subarray(2));
    const g2 = LV.gained(lvFile, g1.pos);
    ok(g1.text === 'ok ' && g2.text === '😀', 'a character still being written is read whole, next time');
  }
  // ec-feature preview: findings, the page, and the command on an example
  {
    const Preview = require('../lib/preview.js');
    const fx = Preview.findings({ scenes: [
      { name: 'a', boxes: [{ x: 1900, y: 10, w: 100, h: 20, colour: [1, 1, 1, 1] }], texts: [{ x: 10, y: 10, text: 'x'.repeat(80), size: 'small', width: 100, colour: [1, 1, 1, 0] }], images: [] },
      { name: 'b', boxes: [], texts: [], images: [] },
      { name: 'c', error: 'boom' },
      { name: 'd', boxes: Array.from({ length: 64 }, () => ({ x: 0, y: 0, w: 1, h: 1 })), texts: [], images: [{ x: 0, y: 0, w: 10, h: 10, picture: true }] },
    ] });
    const of = (sc) => fx.filter((x) => x.scene === sc).map((x) => x.text).join(' | ');
    ok(/box 1 .* off the 1920x1080 screen/.test(of('a')) && /wider than its width 100/.test(of('a')) && /does not cut it/.test(of('a')) && /fully transparent/.test(of('a')), `preview notes: off screen, wider than its width (not cut), transparent (${of('a')})`);
    ok(/draws nothing/.test(of('b')) && /error: boom/.test(of('c')) && /64 boxes: the cap/.test(of('d')) && /larger than 512x512/.test(of('d')), `preview notes: nothing drawn, errors, caps, big pictures (${of('b')} | ${of('d')})`);
    ok(!Preview.findings({ scenes: [{ name: 'ok', boxes: [{ x: 40, y: 40, w: 330, h: 52, colour: [0, 0, 0, 1] }], texts: [{ x: 62, y: 47, text: 'BOUNDARIES 1   WICKETS 0', size: 'small', width: 300, colour: [1, 1, 1, 1] }], images: [] }] }).length, 'corner-tally\'s panel has no notes (its text fits, as in game)');
    const evil = Preview.page({ scenes: [{ name: '<b>x</b>', boxes: [], texts: [{ x: 0, y: 0, text: '</script><script>alert(1)</script>', size: 'small', width: 10 }], images: [] }] }, { id: 'p<x>' });
    const scriptPart = evil.slice(evil.indexOf('<script>') + 8, evil.lastIndexOf('</script>'));
    ok(/Content-Security-Policy" content="default-src 'none'/.test(evil) && !scriptPart.includes('</script') && !evil.includes('<b>x</b>') && evil.includes('&lt;b&gt;x&lt;/b&gt;') && !evil.includes('<title>p<x>'), 'the preview page: strict CSP, a feature\'s text cannot end the script, names are escaped');
    const one = Preview.page({ scenes: [{ name: 'a', boxes: [], texts: [], images: [] }, { name: 'b', boxes: [], texts: [], images: [] }] }, { single: 1 });
    ok((one.match(/<canvas /g) || []).length === 1 && one.includes('id="c1"') && one.includes('width: 1920px'), 'a page for one scene (the PNG) holds that scene alone, at 1920x1080');
    ok(Preview.findBrowser({ EC_BROWSER: 'relative/chrome.exe' }) === null, 'EC_BROWSER must be a full path');
    const plua = findLua();
    if (!plua) console.log('  (LuaJIT not found: preview command checks skipped)');
    else {
      const pv = path.join(tmp, 'pv-corner');
      fs.cpSync(path.join(ROOT, 'examples', 'corner-tally'), pv, { recursive: true });
      let r = spawnSync(process.execPath, [CLI, 'preview', pv, '--json'], { encoding: 'utf8' });
      let j = null; try { j = JSON.parse(r.stdout); } catch { /* shown below */ }
      ok(r.status === 0 && j && j.scenes.length === 2 && j.scenes[0].boxes === 2 && j.scenes[0].texts === 1 && !j.findings.length && fs.existsSync(path.join(pv, 'preview', 'index.html')), `preview --json draws corner-tally's two scenes, with no notes (${r.stdout.slice(0, 200)}${r.stderr.slice(0, 200)})`);
      const html = fs.readFileSync(path.join(pv, 'preview', 'index.html'), 'utf8');
      // a picture that is refused is said, not just missing
      const pb = path.join(tmp, 'pv-badge');
      fs.cpSync(path.join(ROOT, 'examples', 'fifty-badge'), pb, { recursive: true });
      const drawn = () => JSON.parse(spawnSync(process.execPath, [CLI, 'preview', pb, '--json'], { encoding: 'utf8' }).stdout);
      const good = drawn();
      ok(good.scenes.every((s) => s.images === 1) && !good.findings.length, 'fifty-badge shows its picture in every scene');
      const srcB = path.join(pb, 'src', 'feature.lua');
      fs.writeFileSync(srcB, fs.readFileSync(srcB, 'utf8').replace('canvas.image(badge,', 'canvas.image(badge.picture,'));
      ok(drawn().findings.some((x) => /canvas\.image drew nothing: .*pass the handle/.test(x.text)), 'canvas.image with .picture instead of the handle: preview says what to pass');
      ok(html.includes('BOUNDARIES 4   WICKETS 2') && html.includes('four boundaries and two wickets'), 'the page holds what each scene drew');
      r = spawnSync(process.execPath, [CLI, 'test', pv], { encoding: 'utf8' });
      ok(r.status === 0 && /4 passed, 0 failed/.test(r.stdout), 'ec-feature test ignores test/preview.lua');
      fs.writeFileSync(path.join(pv, 'test', 'preview.lua'), 'scene("broken", function() return 1 end)\nscene("throws", function() error("bad scene") end)\n');
      r = spawnSync(process.execPath, [CLI, 'preview', pv, '--json'], { encoding: 'utf8' });
      j = JSON.parse(r.stdout);
      ok(j.findings.some((x) => x.scene === 'broken' && /did not return the feature/.test(x.text)) && j.findings.some((x) => x.scene === 'throws' && /bad scene/.test(x.text)), 'a scene that returns nothing or throws is a note, not a crash');
      fs.rmSync(path.join(pv, 'test', 'preview.lua'));
      r = spawnSync(process.execPath, [CLI, 'preview', pv, '--json'], { encoding: 'utf8' });
      j = JSON.parse(r.stdout);
      ok(j.scenes.length === 1 && j.scenes[0].name === 'as it loads' && j.findings.some((x) => /draws nothing/.test(x.text)), 'no scenes: the feature as it loads (corner-tally shows nothing until something happens)');
      // preview/ as a link elsewhere: refused, nothing written there
      const elsewhere = path.join(tmp, 'pv-elsewhere');
      fs.mkdirSync(elsewhere);
      fs.rmSync(path.join(pv, 'preview'), { recursive: true, force: true });
      let linked = true;
      try { fs.symlinkSync(elsewhere, path.join(pv, 'preview'), 'junction'); } catch { linked = false; }
      if (linked) {
        r = spawnSync(process.execPath, [CLI, 'preview', pv], { encoding: 'utf8' });
        ok(r.status !== 0 && /plain folder/.test(r.stdout + r.stderr) && !fs.readdirSync(elsewhere).length, 'preview/ that is a link is refused, and nothing is written through it');
        fs.unlinkSync(path.join(pv, 'preview'));
      }
      // --trace <name> --at N: a match as it went, played up to a call
      fs.mkdirSync(path.join(pv, 'traces'), { recursive: true });
      fs.writeFileSync(path.join(pv, 'traces', 'game.trace'), [
        '{ trace = 1, id = "corner-tally", version = "1.0.0" }',
        '{ seq = 1, t = 0.010, call = "setup", args = { { seconds = 4 }, n = 1 } }',
        '{ seq = 2, t = 1.000, call = "gameEvent", name = "BoundaryCrossEvent", args = { {}, n = 1 } }',
        '{ seq = 3, t = 2.000, call = "gameEvent", name = "BoundaryCrossEvent", args = { {}, n = 1 } }',
        '{ seq = 4, t = 3.000, call = "gameEvent", name = "FallOfWicketEvent", args = { {}, n = 1 } }',
        ''].join('\n'));
      r = spawnSync(process.execPath, [CLI, 'preview', pv, '--trace', 'game', '--json'], { encoding: 'utf8' });
      fs.rmSync(path.join(pv, 'preview'), { recursive: true, force: true });
      j = JSON.parse(r.stdout);
      const ts = j.scenes.find((x) => /traces\/game\.trace, after 4 of 4 calls/.test(x.name));
      ok(r.status === 0 && ts && ts.texts === 1 && !ts.error, `--trace plays the whole match, then draws (${r.stdout.slice(0, 300)})`);
      r = spawnSync(process.execPath, [CLI, 'preview', pv, '--trace', 'game', '--at', '0', '--json'], { encoding: 'utf8' });
      fs.rmSync(path.join(pv, 'preview'), { recursive: true, force: true });
      j = JSON.parse(r.stdout);
      ok(j.scenes.some((x) => /after 0 of 4 calls/.test(x.name) && x.texts === 0), '--at 0: before anything happened, nothing drawn');
      const html2 = (() => { spawnSync(process.execPath, [CLI, 'preview', pv, '--trace', 'game', '--at', '2'], { encoding: 'utf8' }); return fs.readFileSync(path.join(pv, 'preview', 'index.html'), 'utf8'); })();
      ok(html2.includes('BOUNDARIES 1   WICKETS 0'), '--at 2: the state after the first boundary');
      r = spawnSync(process.execPath, [CLI, 'preview', pv, '--trace', 'nope'], { encoding: 'utf8' });
      ok(r.status !== 0 && /No traces\/nope\.trace/.test(r.stdout + r.stderr), 'a trace that is not there says how to make one');
      r = spawnSync(process.execPath, [CLI, 'preview', pv, '--at', '2'], { encoding: 'utf8' });
      ok(r.status !== 0 && /--at N goes with --trace/.test(r.stdout + r.stderr), '--at needs --trace');
      fs.rmSync(path.join(pv, 'traces'), { recursive: true, force: true });
      const tpl = path.join(tmp, 'pv-tpl');
      cli('init', 'pv-tpl', tpl, '--hooks');
      r = spawnSync(process.execPath, [CLI, 'preview', tpl], { encoding: 'utf8' });
      ok(r.status !== 0 && /no "overlay": true/.test(r.stdout + r.stderr), 'a feature with no overlay: preview says what it previews');
      ok(fs.readFileSync(path.join(tpl, '.gitignore'), 'utf8').includes('preview/'), 'a new feature keeps preview/ out of git');
      const browser = Preview.findBrowser();
      if (!browser) console.log('  (no Edge or Chrome: preview --shot not checked)');
      else {
        fs.cpSync(path.join(ROOT, 'examples', 'corner-tally', 'test', 'preview.lua'), path.join(pv, 'test', 'preview.lua'));
        const png = path.join(tmp, 'shot.png');
        r = spawnSync(process.execPath, [CLI, 'preview', pv, '--shot', png], { encoding: 'utf8', timeout: 180000 });
        const p1 = path.join(tmp, 'shot-1.png');
        const head = fs.existsSync(p1) ? fs.readFileSync(p1).subarray(0, 24) : Buffer.alloc(0);
        ok(r.status === 0 && head.subarray(1, 4).toString() === 'PNG' && head.readUInt32BE(16) === 1920 && head.readUInt32BE(20) === 1080, `--shot writes a 1920x1080 PNG per scene (${r.stdout.slice(-200)})`);
      }
    }
  }
  // ec-feature preview of ui.json: a stand-in game screen (no game files in the repo)
  {
    const SP = require('../lib/screen-preview.js');
    const ScreensL = require('../lib/screens.js');
    const gx = path.join(tmp, 'fake-xaml');
    const put = (rel, text) => { const p = path.join(gx, ...rel.split('/')); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); };
    const NS = 'xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml" xmlns:d="http://schemas.microsoft.com/expression/blend/2008"';
    put('resources/fonts.xaml', '<ResourceDictionary ' + NS + '>\n  <FontFamily x:Key="Technor">../Fonts/#Technor, ../Fonts/x.otf#Noto Sans CJK JP,</FontFamily>\n  <FontFamily x:Key="Chorus">../Fonts/#TeXGyreChorus</FontFamily>\n</ResourceDictionary>\n');
    put('resources/colours_bigant.xaml', '<ResourceDictionary ' + NS + '>\n  <Color x:Key="Blue">#FF0559C3</Color>\n  <SolidColorBrush x:Key="BlueBrush" Color="{StaticResource Blue}"/>\n</ResourceDictionary>\n');
    put('resources/styles/textstyles_bigant.xaml', '<ResourceDictionary ' + NS + '>\n  <Style TargetType="{x:Type TextBlock}"><Setter Property="FontFamily" Value="{StaticResource Chorus}"/><Setter Property="Foreground" Value="Red"/></Style>\n  <Style x:Key="Display_XL" TargetType="{x:Type TextBlock}"><Setter Property="FontFamily" Value="{StaticResource Technor}"/><Setter Property="FontWeight" Value="Bold"/><Setter Property="FontSize" Value="40"/><Setter Property="Foreground" Value="White"/></Style>\n  <Style x:Key="Display_M" TargetType="{x:Type TextBlock}" BasedOn="{StaticResource Display_XL}"><Setter Property="FontSize" Value="22"/></Style>\n</ResourceDictionary>\n');
    put('views/hud/papanel.xaml', '<UserControl x:Class="Workspace.Views.HUD.paPanel" ' + NS + ' xmlns:controls="clr-namespace:Workspace.Controls" d:DesignWidth="1300" d:DesignHeight="140" Visibility="{Binding IsVisible, Converter={StaticResource BooleanToVisibilityConverter}}">\n  <controls:paResolutionScaledViewbox><Grid Width="1300" Height="140"/></controls:paResolutionScaledViewbox>\n</UserControl>\n');
    put('views/hud/myscreen.xaml', '<UserControl x:Class="Workspace.Views.HUD.MyScreen" ' + NS + ' xmlns:local="clr-namespace:Workspace.Views.HUD" d:DesignWidth="1920" d:DesignHeight="1080">\r\n  <Grid>\r\n    <Grid>\r\n      <Grid.RowDefinitions>\r\n        <RowDefinition Height="0.05*" />\r\n        <RowDefinition Height="0.6*" />\r\n        <RowDefinition Height="0.13*" />\r\n        <RowDefinition Height="0.05*" />\r\n      </Grid.RowDefinitions>\r\n      <local:paPanel DataContext="{Binding Panel}" Grid.Row="1" VerticalAlignment="Bottom" HorizontalAlignment="Center" />\r\n      <TextBlock x:Name="Marker" Grid.Row="2" Text="game" />\r\n    </Grid>\r\n  </Grid>\r\n</UserControl>\r\n');
    const index = ScreensL.xamlIndex(gx);
    const line = (extra) => ({ file: 'views/hud/myscreen.xaml', find: '<TextBlock x:Name="Marker"', action: 'before', text: '<TextBlock x:Name="ECLine" Grid.Row="1" DataContext="{Binding Panel}" Text="{Binding EcLine}" HorizontalAlignment="Center" VerticalAlignment="Bottom" Margin="0,0,0,185" FontSize="32"' + extra + '/>\n      ' });
    const styled = line(' Style="{StaticResource Display_M}"');
    const tr = SP.applyTracked(fs.readFileSync(path.join(gx, 'views', 'hud', 'myscreen.xaml'), 'utf8'), [styled], 'views/hud/myscreen.xaml');
    ok(tr.ranges.length === 1 && tr.text.slice(tr.ranges[0][0], tr.ranges[0][1]).startsWith('<TextBlock x:Name="ECLine"') && !tr.text.includes('\r'), 'the edits applied with their ranges (LF), so preview knows what the feature added');
    ok(SP.color('{StaticResource BlueBrush}', SP.readResources(gx)) === 'rgba(5,89,195,1.000)' && SP.color('#80FFFFFF', new Map()) === 'rgba(255,255,255,0.502)', 'brushes resolve through the game\'s colour keys; #AARRGGBB keeps its alpha');
    const rs = (edit, data, size = {}) => SP.renderScreen({ xamlRoot: gx, file: 'views/hud/myscreen.xaml', edits: [edit], data, ctrlFile: index.ctrlFile, editedFiles: new Map([['views/hud/myscreen.xaml', true]]), ...size });
    let o = rs(styled, { Panel: { IsVisible: true, EcLine: 'Live from Pallekele' } });
    ok(o.yours.length === 1 && o.yours[0].name === 'ECLine' && /Live from Pallekele/.test(o.html) && /Technor/.test(o.html) && /font-size:32px/.test(o.html) && /font-weight:700/.test(o.html), 'the feature\'s line: its scene value, the game\'s style (BasedOn chain) and its own size');
    ok(/minmax\(0, 0\.0602fr\) minmax\(0, 0\.7229fr\)/.test(o.html), 'star rows that add up to less than 1 share all the height, as in the game');
    ok(/data-name="paPanel" style="[^"]*width:1300px;height:140px/.test(o.html), 'a game control is outlined at its design size where its grid places it');
    o = rs(styled, { Panel: { IsVisible: false, EcLine: 'x' } });
    ok(!/data-name="paPanel"/.test(o.html), 'a control hidden by its own IsVisible is left out');
    o = rs(styled, { Panel: { IsVisible: true, EcLine: 'x' } }, { width: 2560, height: 1440 });
    ok(/width:2560px;height:1440px/.test(o.html) && /data-name="paPanel" style="[^"]*width:1733\.33\d*px;height:186\.66\d*px/.test(o.html) && /font-size:32px/.test(o.html), 'at 2560x1440 the screen is in pixels: the game\'s scaled viewbox grows, the feature\'s 32px text does not');
    o = rs(line(''), { Panel: { IsVisible: true, EcLine: 'x' } });
    ok(/Chorus/.test(o.html) && /color:red/.test(o.html), 'a TextBlock with no style of its own gets the game\'s default TextBlock style');
    const own = line('');
    o = rs({ ...own, text: own.text.replace('/>', '><TextBlock.Style><Style TargetType="TextBlock"/></TextBlock.Style></TextBlock>') }, { Panel: { IsVisible: true, EcLine: 'x' } });
    ok(o.notes.some((n2) => /ECLine: no font/.test(n2)) && /ec-nofont/.test(o.html), 'a Style of its own with no font: noted, and drawn as the game draws it (no text)');
    // a stranger's edit cannot put markup or script into the page
    const hostile = { ...styled, text: '<TextBlock x:Name="EC&quot;&gt;&lt;img src=x onerror=alert(1)&gt;" Grid.Row="1" Text="&lt;script&gt;alert(2)&lt;/script&gt;" TextAlignment="x&quot; onmouseover=&quot;alert(3)" FontFamily="a&apos;;} body{display:none} x{&quot; onclick=&quot;alert(4)" Foreground="red;background:url(http://evil)" Width="10&quot; onfocus=&quot;alert(5)"/>\n      ' };
    o = rs(hostile, { Panel: { IsVisible: true } });
    const pageH = require('../lib/preview.js').page({ scenes: [], screenRenders: [{ name: 'h', file: 'f', html: o.html, notes: o.notes, width: 1920, height: 1080 }] });
    ok(!/<img src=x/.test(pageH) && !/<script>alert/.test(pageH) && !/onmouseover="/.test(pageH) && !/onclick="/.test(pageH) && !/onfocus="/.test(pageH) && !/url\(http/.test(pageH) && !/display:none\} x/.test(pageH), 'a hostile edit cannot add markup, handlers or CSS to the preview page');
    const nonceM = /script-src 'nonce-([A-Za-z0-9+/=]+)'/.exec(pageH);
    ok(nonceM && pageH.includes('<script nonce="' + nonceM[1] + '">') && !/script-src[^;]*unsafe-inline/.test(pageH) && (pageH.match(/<script/g) || []).length === 1, 'the page runs only its own script, under a fresh nonce');
    o = rs(styled, null);
    ok(/\{EcLine\}/.test(o.html) && /data-name="paPanel"/.test(o.html), 'with no scene values, bindings show their names and every control shows');
    // the command: a feature made only of UI edits, on the stand-in game
    if (findLua()) {
      const pu = path.join(tmp, 'pv-ui');
      cli('init', 'pv-ui', pu, '--ui');
      fs.writeFileSync(path.join(pu, 'ui.json'), JSON.stringify({ edits: [styled] }, null, 2));
      let r = spawnSync(process.execPath, [CLI, 'preview', pu, '--json'], { encoding: 'utf8', env: { ...process.env, EC_GAME_UI: gx } });
      let j = null; try { j = JSON.parse(r.stdout); } catch { /* shown below */ }
      ok(r.status === 0 && j && j.screens.length === 1 && j.screens[0].file === 'views/hud/myscreen.xaml' && !j.screens[0].error, 'preview draws the screen a UI-only feature changes (' + (r.stdout + r.stderr).slice(0, 300) + ')');
      if (j && j.measured) {
        const far = { ...styled, text: styled.text.replace('Margin="0,0,0,185"', 'Margin="0,0,0,40"') };
        fs.writeFileSync(path.join(pu, 'ui.json'), JSON.stringify({ edits: [far] }, null, 2));
        fs.mkdirSync(path.join(pu, 'test'), { recursive: true });
        fs.writeFileSync(path.join(pu, 'test', 'preview.lua'), 'screen("shown", function() return { Panel = { IsVisible = true, EcLine = "Live" } } end)\n');
        r = spawnSync(process.execPath, [CLI, 'preview', pu, '--json'], { encoding: 'utf8', env: { ...process.env, EC_GAME_UI: gx } });
        j = JSON.parse(r.stdout);
        ok(j.findings.some((x) => /ECLine overlaps the game's paPanel/.test(x.text)), 'the browser measures where the feature\'s line landed: on top of the game\'s panel (' + JSON.stringify(j.findings).slice(0, 300) + ')');
        fs.rmSync(path.join(pu, 'test', 'preview.lua'));
        r = spawnSync(process.execPath, [CLI, 'preview', pu, '--json'], { encoding: 'utf8', env: { ...process.env, EC_GAME_UI: gx } });
        j = JSON.parse(r.stdout);
        ok(!j.findings.some((x) => /overlaps/.test(x.text)), 'with no scene values every control counts as shown, so no overlap is claimed');
      } else console.log('  (no Edge or Chrome: measured screen notes not checked)');
      r = spawnSync(process.execPath, [CLI, 'preview', pu], { encoding: 'utf8', env: { ...process.env, EC_GAME_UI: '' } });
      ok(/run ec-feature game pull/.test(r.stdout + r.stderr), 'without the game\'s XAML, preview says how to get it');
    }
  }

  // ------------------------------------------------- a stranger's folder, a mistyped command (launch review)
  {
    const all = (r) => r.stdout + r.stderr;
    const lua = findLua();
    ok(/There is no command "chek"/.test(cli('chek').stdout) && cli('chek').status === 1, 'an unknown command is said to be one');
    const h = cli('preview', '--help');
    ok(h.status === 0 && /^ {2}preview \[folder\]/m.test(h.stdout) && /--match/.test(h.stdout) && !/^ {2}check/m.test(h.stdout), 'a command\'s --help is its own lines, all of them');
    for (const c of require('../lib/commands/index.js').NAMES) ok(cli(c, '--help').stdout.split('\n').some((l) => l.startsWith('  ' + c)), c + ' has its lines in the help');
    ok(['check', 'build', 'submit', 'doctor', 'listing', 'agents', 'docs', 'log', 'dev', 'fixture', 'test', 'preview', 'trace'].every((c) => { const r = cli(c, '--nope'); return r.status !== 0 && /--nope|Usage: /.test(all(r)); }), 'no command skips an option it does not know');
    const nowhere = path.join(tmp, 'not-a-feature');
    fs.mkdirSync(nowhere);
    for (const c of ['check', 'build', 'test', 'submit']) { const r = cli(c, nowhere); ok(r.status === 1 && /is not a feature folder/.test(all(r)) && !/is missing/.test(all(r)), c + ' says the folder is not a feature, once'); }
    ok(/does not exist/.test(all(cli('check', path.join(tmp, 'no-such-folder')))), 'a folder that is not there is said to be missing');
    const js = JSON.parse(cli('check', nowhere, '--json').stdout);
    ok(js.ok === false && js.problems.length === 1 && /not a feature folder/.test(js.problems[0].message), 'and check --json says the same');
    const inTmp = (...a) => spawnSync(process.execPath, [CLI, ...a], { encoding: 'utf8', cwd: tmp });
    ok(inTmp('init', 'typo-one', '--frm', 'quick-wheel').status !== 0 && !fs.existsSync(path.join(tmp, '--frm')) && !fs.existsSync(path.join(tmp, 'typo-one')), 'init makes nothing from a misspelt option');
    ok(/--from needs a value/.test(all(inTmp('init', 'typo-two', '--from'))) && !fs.existsSync(path.join(tmp, 'typo-two')), 'an option with nothing after it is said');
    ok(['con', 'nul', 'com1', 'lpt9'].every((id) => /Windows keeps the name/.test(all(inTmp('init', id)))), 'a name Windows keeps is refused as an id');

    // terminal escapes: never sent
    const ESC = String.fromCharCode(27), BEL = String.fromCharCode(7);
    const esc = path.join(tmp, 'escapes');
    cli('init', 'escapes', esc);
    const fj = path.join(esc, 'feature.json'), good = fs.readFileSync(fj, 'utf8');
    fs.writeFileSync(fj, JSON.stringify({ ...JSON.parse(good), ['x' + ESC + ']0;owned' + BEL]: 1 }));
    const e1 = all(cli('check', esc));
    ok(/owned/.test(e1) && !e1.includes(ESC) && !e1.includes(BEL), 'a field name with a terminal escape in it is shown, not sent');
    fs.writeFileSync(fj, good);

    // how proven: what is used of a part, not the part alone
    const { tiers } = require('../lib/tiers.js');
    const exp = (input, source, images) => tiers(compose({ ...F, ...(input ? { input } : {}), ...(images ? { overlay: true, overlayImages: true } : {}) }, H).recipe, source || 'return {}').experimental;
    ok(exp(['k']).includes('keyboard keys') && !exp(['l1', 'dpad-up', 'rjoy-x']).length, 'keyboard keys are named as experimental, pad buttons are not');
    ok(exp(null, 'canvas.image(a, 1, 2, 3, 4, { crop = { 0, 0, f(1), 1 } })', true).length === 1 && exp(null, 'canvas.image(a, 1, 2, 3, 4, { colour = c })', true).length === 1
      && !exp(null, 'canvas.image(a, 1, 2, 3, 4, { alpha = 0.5 }) canvas.box(1, 2, 3, 4, { colour = c }) -- crop = 1', true).length, 'so are a picture\'s crop and colour, and nothing else in the file');

    // does the file hand its feature back?
    const { returnsSomething } = require('../lib/cli/feature.js');
    ok(['local M = {} function M.a() return 1 end return M', 'if x then return A else return B end', 'for i = 1, 2 do local f = function() while a do b() end return 1 end end return {}', 'repeat local x = 1 until x return M'].every(returnsSomething)
      && !['local M = {} function M.a() if b then return 1 end end', 'local f = function() for i = 1, 2 do g() end return 1 end', ''].some(returnsSomething), 'a return outside every function is told from one inside');
    const src = path.join(esc, 'src', 'feature.lua'), code = fs.readFileSync(src, 'utf8');
    fs.writeFileSync(src, code.replace(/return M\s*$/, ''));
    ok(/never hands its feature back/.test(all(cli('check', esc))), 'check says so when "return M" is missing');
    fs.writeFileSync(src, code);

    if (lua) {
      // the commonest mistake: a missing end, in a feature with modules
      fs.writeFileSync(path.join(esc, 'src', 'extra.lua'), 'return {}\n');
      const lines = code.replace(/\s*$/, '').split('\n');
      fs.writeFileSync(src, 'local function lost()\n  local a = 1\n' + code);
      const m = all(cli('check', esc));
      ok(/src\/feature\.lua does not compile/.test(m) && /at line 1\)/.test(m) && !/ec-check-|chunk-/.test(m), 'a missing "end" names the file and the line it was opened on (' + m.trim().split('\n').slice(0, 2).join(' | ') + ')');
      fs.rmSync(path.join(esc, 'src', 'extra.lua'));
      const m2 = all(cli('check', esc));
      ok(/src\/feature\.lua does not compile: line (\d+)/.test(m2) && Number(/compile: line (\d+)/.exec(m2)[1]) <= lines.length + 2 && !/ec-check-/.test(m2), 'and with no modules, a line that is in the file (' + m2.trim().split('\n')[0] + ')');
      fs.writeFileSync(src, code);
      // what a test prints, cleaned; settings changed in one test, not seen in the next
      fs.writeFileSync(path.join(esc, 'test', 'zz_test.lua'), 'test("prints", function() print("a\\27]0;owned\\7b", nil, 3) end)\n');
      const p = all(cli('test', esc));
      ok(/a\?\]0;owned\?b\tnil\t3/.test(p) && !p.includes(ESC), 'what a test prints is text only');
      const lk = path.join(tmp, 'leak');
      cli('init', 'leak-check', lk);
      fs.writeFileSync(path.join(lk, 'feature.json'), JSON.stringify({ id: 'leak-check', name: 'Leak', version: '1.0.0', author: 'Me', settings: { size: 1 }, controls: { size: { label: 'Size', min: 1, max: 9 } } }));
      fs.writeFileSync(path.join(lk, 'hooks.json'), JSON.stringify(H));
      fs.writeFileSync(path.join(lk, 'src', 'feature.lua'), 'local M = {} function M.setup(c) ctx = c end function M.update() ctx.log("size " .. ctx.settings.size) end return M\n'.replace('ctx = c', 'M.c = c').replace(/ctx\.(log|settings)/g, 'M.c.$1'));
      for (const x of fs.readdirSync(path.join(lk, 'test'))) fs.rmSync(path.join(lk, 'test', x), { recursive: true });
      fs.writeFileSync(path.join(lk, 'test', 'a_test.lua'), 'test("changes", function() local f = load_feature() f.setSettings{ size = 9 } end)\ntest("is fresh", function() local f = load_feature() f.reset() f.update(0.1) expect_eq(f.log[#f.log], "size 1") end)\n');
      const l = cli('test', lk);
      ok(l.status === 0 && /2 passed, 0 failed/.test(l.stdout), 'a setting changed in one test does not reach the next (' + all(l).trim().split('\n').slice(-3).join(' | ') + ')');
    } else ok(/LuaJIT is needed to build[^]*Windows download/.test(all(cli('build', path.join(__dirname, '..', 'examples', 'quick-wheel')))), 'without LuaJIT, build says where to get it');
  }

  // ------------------------------------------------- limits that had no test
  {
    ok(!compose({ ...F, settings: Object.fromEntries(Array(32).fill(0).map((_, i) => ['s' + i, i])) }, H).problems.length
      && compose({ ...F, settings: Object.fromEntries(Array(33).fill(0).map((_, i) => ['s' + i, i])) }, H).problems.some((p) => /settings/.test(p) && /32/.test(p)), '32 settings, not 33');
    // more game files and line hooks than an older Extra Cover takes: allowed, and said in "needs"
    const files = (n) => Array(n).fill(0).map((_, i) => ({ file: 'a/f' + i + '.lua', anchors: [], hooks: [{ target: 'A.b', when: 'after', call: 'update' }] }));
    const lines = (n) => Array(n).fill(0).map((_, i) => ({ target: 'A.b', side: 'after', at: 'x' + i + ' = 1', event: 'e' + i, locals: [] }));
    const needs = (h) => { const r = compose(F, { ...H, ...h }); return r.problems.length ? r.problems.join('; ') : r.recipe.needs.includes('more-hooks'); };
    ok(needs({ alsoFiles: files(11) }) === false && needs({ lines: lines(16) }) === false, '12 game files or 16 line hooks need nothing new');
    ok(needs({ alsoFiles: files(12) }) === true && needs({ alsoFiles: files(17) }) === true && needs({ lines: lines(17) }) === true && needs({ lines: lines(32) }) === true, `up to 18 files and 32 line hooks, for a newer Extra Cover (${needs({ lines: lines(32) })})`);
    ok(/at most 17/.test(needs({ alsoFiles: files(18) })) && /1-32 line hooks/.test(needs({ lines: lines(33) })), 'and no more');
    // a game file that begins with a byte order mark: its first line counts
    const Stock = require('../lib/stock.js'), Ln = require('../lib/lines.js');
    const marked = '\uFEFFfunction Aide.show(arg_1_0)\n\targ_1_0.on = true\nend\n';
    ok(Stock.definitions(marked, 'Aide.show') === 1 && Stock.definitions('\uFEFFfunction show()\nend\n', 'show') === 1, 'a function on line 1 of a file with a byte order mark is found');
    ok(!Ln.place(marked.split('\n'), { target: 'Aide.show', side: 'after', at: 'arg_1_0.on = true', event: 'e', locals: [] }).error, 'and a line hook inside it is placed');
    ok(lint('local x = rawget(helper, "io")\nreturn {}').length === 1 && lint("local x = rawget(helper, 'LOADED')\nreturn {}").length === 1 && !lint('local x = rawget(helper, "score")\nreturn {}').length, 'rawget is no way round the blocked names');
    const { readInside } = require('../lib/cli/files.js');
    const home = path.join(tmp, 'inside'), away = path.join(tmp, 'outside');
    fs.mkdirSync(home); fs.mkdirSync(away); fs.writeFileSync(path.join(away, 'x.txt'), 'secret');
    let linked = true;
    try { fs.symlinkSync(away, path.join(home, 'data'), 'junction'); } catch { linked = false; }
    const thrown = (fn) => { try { fn(); return ''; } catch (e) { return e.message; } };
    if (linked) ok(thrown(() => readInside(home, 'data/x.txt', 100)) !== '', 'a file reached through a linked folder is refused');
    ok(thrown(() => readInside(home, '../outside/x.txt', 100)) !== '', 'and so is one named from outside');
    ok(compose({ ...F, controls: { s: { label: 'S', choices: ['calm', null] } } }, H).problems.some((p) => /each choice is short plain text/.test(p)), 'a choice is text, never null');
    if (findLua()) {
      const st = path.join(tmp, 'store-cap');
      cli('init', 'store-cap', st);
      fs.writeFileSync(path.join(st, 'feature.json'), JSON.stringify({ id: 'store-cap', name: 'Cap', version: '1.0.0', author: 'Me', store: true }));
      fs.writeFileSync(path.join(st, 'hooks.json'), JSON.stringify(H));
      fs.writeFileSync(path.join(st, 'src', 'feature.lua'), 'local M = {} function M.setup(c) M.c = c end function M.update() end return M\n');
      for (const x of fs.readdirSync(path.join(st, 'test'))) fs.rmSync(path.join(st, 'test', x), { recursive: true });
      fs.writeFileSync(path.join(st, 'test', 'a_test.lua'), 'test("entries", function() local f = load_feature() for i = 1, 64 do expect(f.ctx.store.set("k" .. i, i)) end expect(not f.ctx.store.set("k65", 1)) expect(f.ctx.store.set("k1", 2)) end)\n'
        + 'test("bytes", function() local f = load_feature() local n = 0 for i = 1, 64 do if f.ctx.store.set("b" .. i, string.rep("x", 250)) then n = n + 1 end end expect(n > 10 and n < 40) end)\n');
      const s = cli('test', st);
      ok(s.status === 0 && /2 passed, 0 failed/.test(s.stdout), 'ctx.store holds 64 values and about 8 KB, in tests as in the game (' + (s.stdout + s.stderr).trim().split('\n').filter((x) => /FAIL|passed/.test(x)).join(' | ') + ')');
    }
  }

  // ------------------------------------------------- the command from PATH (the Windows download)
  if (process.platform === 'win32') {
    const root = path.join(__dirname, '..'), work = path.join(tmp, 'my work');
    fs.mkdirSync(work);
    const PATH = [root, path.dirname(process.execPath), path.join(process.env.SystemRoot, 'System32')].join(path.delimiter);
    const env = { ...process.env, PATH }; delete env.Path; env.PATH = PATH;
    const run = (a, extra = {}) => spawnSync(process.env.ComSpec, ['/d', '/s', '/c', a], { encoding: 'utf8', cwd: work, env: { ...env, ...extra }, windowsVerbatimArguments: true });
    const v = run('ec-feature --version');
    ok(v.status === 0 && v.stdout.trim() === require('../package.json').version, 'ec-feature runs from PATH (' + (v.stdout + v.stderr).trim() + ')');
    ok(run('ec-feature chek').status === 1, 'and its result comes back');
    // a node.cmd in the folder you are in is never run
    fs.writeFileSync(path.join(work, 'node.cmd'), '@echo planted\r\n'); fs.writeFileSync(path.join(work, 'node.exe'), 'not a program');
    ok(run('ec-feature --version').stdout.trim() === require('../package.json').version, 'Node comes from PATH, never from the folder you are in');
    const none = run('ec-feature --version', { PATH: root });
    ok(none.status === 1 && /Node\.js is not installed/.test(none.stdout), 'without Node, it says where to get it');
  }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
{
  const ownFiles = require('../lib/parts/index.js').byId('data').ownFiles({ heads: { one: { shape: 'a.head' } } });
  ok(ownFiles['a.head'] === 'heads' && ownFiles.constructor === undefined, 'a data file called constructor is nobody\'s own, so it counts');
}
console.log(`sdk-test: ${n} checks passed`);
