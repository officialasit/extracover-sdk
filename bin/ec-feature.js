#!/usr/bin/env node
'use strict';

// ec-feature: build an Extra Cover feature on your own machine.
//   ec-feature init <id> [folder]   start a feature from the template
//   ec-feature check [folder]       check feature.json, hooks.json and src/feature.lua
//   ec-feature test  [folder]       run test/*_test.lua against the mocks (needs LuaJIT)
//   ec-feature build [folder]       make dist/<id>-<version>.c26pack (unsigned, developer mode)
//   ec-feature submit [folder]      how to ask for a signed build
// No dependencies beyond Node 18+; `test` needs LuaJIT (or Lua 5.1) on PATH or in EC_LUAJIT.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { compose } = require('../lib/format.js');
const { lint, BLOCKED } = require('../lib/lint.js');
const { zip } = require('../lib/zip.js');
const { findLua, runLua, luaVersion, GAME_LUAJIT } = require('../lib/lua.js');

const SDK = path.resolve(__dirname, '..');
const VERSION = require('../package.json').version;
const COVER_MAX = 768 * 1024;

const say = (m = '') => process.stdout.write(`${m}\n`);
const die = (m) => { process.stderr.write(`${m}\n`); process.exit(1); };

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (err) { return { __error: err.code === 'ENOENT' ? `${path.basename(file)} is missing` : `${path.basename(file)} is not valid JSON: ${err.message}` }; }
}

// LuaJIT or Lua 5.1, by absolute path, never from the current or feature
// folder (lib/lua.js).

// Everything `check` looks at; problems as text.
function inspect(dir) {
  const problems = [];
  const feature = readJson(path.join(dir, 'feature.json'));
  const hooks = readJson(path.join(dir, 'hooks.json'));
  for (const j of [feature, hooks]) if (j.__error) problems.push(j.__error);
  const { recipe, manifest, problems: formatProblems } = compose(feature.__error ? {} : feature, hooks.__error ? {} : hooks);
  if (!feature.__error && !hooks.__error) problems.push(...formatProblems);
  let source = null;
  const srcFile = path.join(dir, 'src', 'feature.lua');
  try { source = fs.readFileSync(srcFile, 'utf8'); } catch { problems.push('src/feature.lua is missing'); }
  if (source !== null) for (const p of lint(source)) problems.push(`src/feature.lua:${p.line}: ${p.text}`);
  const cover = path.join(dir, 'cover.png');
  if (fs.existsSync(cover) && fs.statSync(cover).size > COVER_MAX) problems.push('cover.png is over 768 KB');
  const lua = findLua({ untrusted: [dir] });
  if (source !== null && lua) {
    const r = runLua(lua, ['-e', 'local f, e = loadfile(os.getenv("EC_FEATURE_SRC")) if not f then io.stderr:write(e) os.exit(1) end'],
      { encoding: 'utf8', env: { ...process.env, EC_FEATURE_SRC: srcFile } });
    if (r.status !== 0) problems.push(`src/feature.lua does not compile: ${(r.stderr || '').trim().replace(/^.*feature\.lua:/, 'line ')}`);
  }
  return { problems, recipe, manifest, source, lua };
}

function luaValue(v) {
  if (typeof v === 'string') return JSON.stringify(v);   // settings text is [A-Za-z0-9 ._-] only
  if (typeof v === 'number') return String(v);
  return v ? 'true' : 'false';
}
const luaString = (s) => `"${String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

const commands = {
  init(id, folder) {
    if (!id || !/^[a-z0-9][a-z0-9-]{1,39}$/.test(id)) die('Usage: ec-feature init <id> [folder]   (id: 2-40 of a-z, 0-9 and -)');
    const dest = path.resolve(folder || id);
    if (fs.existsSync(dest) && fs.readdirSync(dest).length) die(`${dest} is not empty.`);
    const name = id.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
    const walk = (from, to) => {
      fs.mkdirSync(to, { recursive: true });
      for (const e of fs.readdirSync(from, { withFileTypes: true })) {
        const target = path.join(to, e.name === 'gitignore' ? '.gitignore' : e.name);
        if (e.isDirectory()) walk(path.join(from, e.name), target);
        else fs.writeFileSync(target, fs.readFileSync(path.join(from, e.name), 'utf8').replace(/\{\{id\}\}/g, id).replace(/\{\{name\}\}/g, name));
      }
    };
    walk(path.join(SDK, 'template'), dest);
    say(`Created ${dest}`);
    say('Next: edit hooks.json (your game file and functions), src/feature.lua and test/, then run ec-feature check and ec-feature test.');
  },

  check(folder) {
    const r = inspect(path.resolve(folder || '.'));
    if (r.problems.length) { r.problems.forEach((p) => say(`  - ${p}`)); die(`${r.problems.length} problem(s).`); }
    say(`OK: ${r.recipe.id} ${r.recipe.version}, ${r.recipe.hooks.length} hook(s) in ${r.recipe.file}${r.lua ? '' : ' (LuaJIT not found: compile not checked)'}`);
    if (r.lua) {
      const v = luaVersion(r.lua);
      if (!v.game) say(`Note: checked with ${v.line}. Extra Cover compiles with ${GAME_LUAJIT}, which refuses newer syntax (bit operators like & and |, continue, !=). Avoid it, or check with ${GAME_LUAJIT}.`);
    }
    return r;
  },

  test(folder) {
    const dir = path.resolve(folder || '.');
    const r = commands.check(dir);
    if (!r.lua) die('LuaJIT (or Lua 5.1) is needed to run tests: install it and put it on PATH, or set EC_LUAJIT to its full path.');
    const testDir = path.join(dir, 'test');
    const tests = fs.existsSync(testDir) ? fs.readdirSync(testDir).filter((f) => /_test\.lua$/.test(f)).sort().map((f) => path.join(testDir, f)) : [];
    if (!tests.length) die('No tests: add test/<something>_test.lua.');
    const cfg = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ec-feature-')), 'config.lua');
    fs.writeFileSync(cfg, [
      'return {',
      `  feature = ${luaString(path.join(dir, 'src', 'feature.lua'))},`,
      `  id = ${luaString(r.recipe.id)}, version = ${luaString(r.recipe.version)},`,
      `  settings = { ${Object.entries(r.recipe.settings).map(([k, v]) => `${k} = ${luaValue(v)}`).join(', ')} },`,
      `  blocked = { ${BLOCKED.map((b) => luaString(b)).join(', ')} },`,
      `  tests = { ${tests.map(luaString).join(', ')} },`,
      '}',
    ].join('\n'));
    const run = runLua(r.lua, [path.join(SDK, 'mock', 'runner.lua'), cfg], { stdio: 'inherit' });
    fs.rmSync(path.dirname(cfg), { recursive: true, force: true });
    process.exit(run.status === 0 ? 0 : 1);
  },

  build(folder) {
    const dir = path.resolve(folder || '.');
    const r = commands.check(dir);
    const manifest = { ...r.manifest, builtWith: { tool: 'ec-feature', version: VERSION } };
    const entries = [{ name: 'feature.dat', data: Buffer.from(JSON.stringify({ format: 1, recipe: r.recipe, source: r.source }), 'utf8') }];
    if (fs.existsSync(path.join(dir, 'cover.png'))) {
      manifest.thumbnail = 'cover.png';
      entries.push({ name: 'cover.png', data: fs.readFileSync(path.join(dir, 'cover.png')) });
    }
    entries.push({ name: 'manifest.json', data: Buffer.from(JSON.stringify(manifest, null, 2), 'utf8') });
    const out = path.join(dir, 'dist', `${r.recipe.id}-${r.recipe.version}.c26pack`);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, zip(entries));
    say(`Built ${out}`);
    say('Unsigned: it installs only in Extra Cover\'s developer mode (Settings → Troubleshooting), from this file.');
  },

  submit() {
    say('A signed build is made by the maintainer from your source, never from your files.');
    say('1. Run ec-feature check and ec-feature test until both pass.');
    say('2. Put this folder in a private GitHub repository and add officialasit as a collaborator.');
    say('3. Ask on the Extra Cover Discord for a signing review, with the repository link.');
    say('The signed .c26pack comes back as a release in your repository; you publish it on GameBanana.');
  },
};

const [cmd, ...rest] = process.argv.slice(2);
if (cmd === '--version' || cmd === '-v') { say(VERSION); process.exit(0); }
if (cmd === '--help' || cmd === '-h' || cmd === 'help') {
  say('ec-feature ' + VERSION + ': build an Extra Cover feature on your own machine.');
  say('  init <id> [folder]   start a feature from the template');
  say('  check [folder]       check feature.json, hooks.json and src/feature.lua');
  say('  test [folder]        check, then run test/*_test.lua (needs LuaJIT)');
  say('  build [folder]       check, then make dist/<id>-<version>.c26pack (unsigned)');
  say('  submit               how to ask for a signed build');
  say('Docs: README.md, docs/TUTORIAL.md, docs/FORMAT.md');
  process.exit(0);
}
if (!commands[cmd]) {
  say('ec-feature init <id> [folder] | check [folder] | test [folder] | build [folder] | submit');
  process.exit(cmd ? 1 : 0);
}
commands[cmd](...rest);
