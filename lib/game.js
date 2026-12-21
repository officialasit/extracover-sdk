'use strict';

// The modder's own game, through the Extra Cover they have installed.
//
//   pull: their Cricket 26's Lua (decompiled) and XAML, into the feature's
//         game/ folder (never committed: the template's .gitignore), so
//         hooks and UI edits are written against real files.
//   dev:  hand a built pack to Extra Cover (as a double-click would) and
//         show the feature's log as it grows.
//
// Nothing of the game's formats is in the SDK: Extra Cover's own engine
// (resources\engine\C26Customizer.Cli.exe) and Lua tools (resources\luatools)
// do the reading, as separate programs. They are run from Extra Cover's own
// folder by absolute path, never from a feature folder (a folder someone sent
// you), and only read the game: an index into a temporary file, then the
// archives' files. With packs applied, Extra Cover's backups give the stock
// files back.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

class GameError extends Error {}
const fail = (m) => { throw new GameError(m); };

// The archives the game keeps its Lua and its interface in, each found by a
// file it holds (the names Extra Cover's own builders use).
const LUA_ARCHIVE = 'gameplay_cameras_legacy.lua';
const UI_ARCHIVE = 'lcdscreen.xaml';
const UI_ROOT = 'noesis/workspace/';
const ENGINE_TIMEOUT_MS = 15 * 60 * 1000;

const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } };
const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
// Whether `child` is `parent` or under it. Between two Windows drives
// path.relative gives an absolute path, not one starting '..'.
const inside = (child, parent, P = path) => {
  const rel = P.relative(P.resolve(parent), P.resolve(child));
  return rel === '' || (!rel.startsWith('..') && !P.isAbsolute(rel));
};

// Extra Cover's engine and Lua tools. EC_APP may name its install folder (or
// its resources folder); otherwise the default per-user install. A checkout of
// Extra Cover's own repository works too (its engine build and vendored tools).
function findApp(env = process.env, { untrusted = [] } = {}) {
  const roots = [];
  if (env.EC_APP) roots.push(path.resolve(env.EC_APP));
  if (env.LOCALAPPDATA) roots.push(path.join(env.LOCALAPPDATA, 'Programs', 'Extra Cover'));
  for (const root of roots) {
    const layouts = [
      { res: path.join(root, 'resources'), exe: path.join(root, 'Extra Cover.exe') },
      { res: root, exe: path.join(root, '..', 'Extra Cover.exe') },
    ];
    for (const l of layouts) {
      const engine = path.join(l.res, 'engine', 'C26Customizer.Cli.exe');
      const tools = path.join(l.res, 'luatools');
      if (isFile(engine) && isFile(path.join(tools, 'luajit-decompiler-v2.exe'))) {
        return check({ engine, decompiler: path.join(tools, 'luajit-decompiler-v2.exe'), luaPath: path.join(tools, '?.lua'), app: isFile(l.exe) ? l.exe : null, root });
      }
    }
    // Extra Cover's repository: the engine's publish build and the vendored tools
    const engine = path.join(root, 'engine', 'Cli', 'publish', 'C26Customizer.Cli.exe');
    const tools = path.join(root, 'tools', 'luatools', 'vendor');
    if (isFile(engine) && isFile(path.join(tools, 'luajit-decompiler-v2.exe'))) {
      return check({ engine, decompiler: path.join(tools, 'luajit-decompiler-v2.exe'), luaPath: path.join(tools, '?.lua'), app: null, root });
    }
  }
  return null;
  // a program inside a folder someone sent you is never run
  function check(found) {
    for (const u of untrusted) if (inside(found.engine, u) || inside(found.decompiler, u)) return null;
    return found;
  }
}

// Inspect the packaged host without running app code. Older releases already have extraction tools.
function featureHost(app) {
  if (!app.app) return { ok: false, why: 'Extraction tools only. Set EC_APP to an Extra Cover installation with Developer mode.' };
  const upgrade = 'Install the Extra Cover beta with feature support or point EC_APP at it.';
  let fd;
  try {
    fd = fs.openSync(path.join(path.dirname(app.engine), '..', 'app.asar'), 'r');
    const read = (offset, size, max) => {
      if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isInteger(size) || size <= 0 || size > max) throw new Error('Invalid ASAR entry');
      const b = Buffer.alloc(size);
      if (fs.readSync(fd, b, 0, size, offset) !== size) throw new Error('Incomplete ASAR entry');
      return b;
    };
    // Chromium pickles containing header size and a length-prefixed JSON directory.
    const prefix = read(0, 16, 16);
    const header = prefix.readUInt32LE(4), length = prefix.readUInt32LE(12);
    if (prefix.readUInt32LE(0) !== 4 || header !== prefix.readUInt32LE(8) + 4 || header !== 8 + Math.ceil(length / 4) * 4) throw new Error('Invalid ASAR header');
    const { files } = JSON.parse(read(16, length, 16 << 20));
    const pkg = files['package.json'];
    const { version } = JSON.parse(read(8 + header + Number(pkg.offset), pkg.size, 1 << 20));
    if (typeof version !== 'string' || !/^\d+\.\d+\.\d+[-+.\w]*$/.test(version)) throw new Error('Invalid app version');
    const modules = files.features?.files;
    if (!['host.js', 'pack.js', 'trust.js'].every(name => modules?.[name]?.size > 0)) {
      return { ok: false, why: version + ' lacks the feature host. ' + upgrade };
    }
    return { ok: true, version };
  } catch {
    return { ok: false, why: 'Could not verify the Extra Cover feature host. ' + upgrade };
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

// Extra Cover's data folder (settings, backups).
function appData(env = process.env) {
  // (Extra Cover's data folder is named after its package, extra-cover)
  const roots = [env.EC_APP_DATA, env.APPDATA && path.join(env.APPDATA, 'extra-cover'), env.APPDATA && path.join(env.APPDATA, 'Extra Cover')].filter(Boolean);
  return roots.find((r) => isFile(path.join(r, 'settings.json'))) || null;
}

// The game folder: EC_GAME, else the one Extra Cover found.
function findGame(env = process.env) {
  const ok = (dir) => dir && isFile(path.join(dir, 'data', 'data-0.blobset.pc'));
  if (env.EC_GAME) return ok(env.EC_GAME) ? path.resolve(env.EC_GAME) : fail(`EC_GAME (${env.EC_GAME}) has no data\\data-0.blobset.pc`);
  const data = appData(env);
  if (data) {
    try {
      const s = JSON.parse(fs.readFileSync(path.join(data, 'settings.json'), 'utf8'));
      if (typeof s.gamePath === 'string' && /^[A-Za-z]:[\\/]/.test(s.gamePath) && ok(s.gamePath)) return path.resolve(s.gamePath);
    } catch { /* fall through */ }
  }
  return null;
}

// Steam's build id for the game, from its appmanifest beside steamapps/common.
function steamBuild(game) {
  try {
    const steamapps = path.resolve(game, '..', '..');
    const folder = path.basename(game);
    for (const f of fs.readdirSync(steamapps)) {
      if (!/^appmanifest_\d+\.acf$/.test(f)) continue;
      const text = fs.readFileSync(path.join(steamapps, f), 'utf8');
      const dir = /"installdir"\s+"([^"]*)"/.exec(text);
      const build = /"buildid"\s+"(\d{1,12})"/.exec(text);
      if (dir && build && dir[1].toLowerCase() === folder.toLowerCase()) return build[1];
    }
  } catch { /* not a Steam layout */ }
  return null;
}

// One run of the engine: its last JSON "result" line.
function engine(app, args) {
  const r = spawnSync(app.engine, args, { encoding: 'utf8', windowsHide: true, timeout: ENGINE_TIMEOUT_MS, maxBuffer: 64 << 20, cwd: path.dirname(app.engine) });
  if (r.error) fail(`Extra Cover's engine did not run: ${r.error.message}`);
  let result = null;
  for (const line of String(r.stdout || '').split(/\r?\n/)) {
    if (!line.startsWith('{')) continue;
    try { const o = JSON.parse(line); if (o.type === 'result') result = o; } catch { /* progress */ }
  }
  if (!result) fail(`Extra Cover's engine gave no answer (${(r.stderr || '').trim().slice(0, 200)})`);
  if (!result.ok) fail(`Extra Cover's engine: ${result.error}`);
  return result;
}

function walk(dir, base = dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, base, out);
    else if (e.isFile()) out.push(path.relative(base, p).split(path.sep).join('/'));
  }
  return out;
}

// The index of the game, shared by every feature folder on this PC (it is
// about the game, not a feature): %LOCALAPPDATA%\Extra Cover SDK\cache, or the
// feature's own game/.cache without LOCALAPPDATA.
// `out` is the feature folder's game/, and a feature folder can come from
// someone else with links planted in it (a junction on Windows): a pull never
// writes or removes through one. Every existing step from `out` down to `p`
// must be a plain folder or file. (The caller already refuses game/ itself.)
function noLinks(out, p) {
  const rel = path.relative(out, p);
  if (!inside(p, out)) fail(`${p} is outside ${out}`);
  let cur = out;
  for (const seg of ['', ...rel.split(path.sep).filter(Boolean)]) {
    if (seg) cur = path.join(cur, seg);
    let st;
    try { st = fs.lstatSync(cur); } catch (err) { if (err.code === 'ENOENT') return; throw err; }
    if (st.isSymbolicLink()) fail(`game/${path.relative(out, cur).split(path.sep).join('/')} is a link: game/ holds plain folders and files only. Delete game/ and pull again.`);
  }
}

function cacheDir(env, out) {
  return env.LOCALAPPDATA ? path.join(env.LOCALAPPDATA, 'Extra Cover SDK', 'cache') : path.join(out, '.cache');
}

// pull: the game's Lua (decompiled, under lua/) and XAML (under xaml/, as
// noesis/workspace/ holds it), into `out`. The game's index is cached once
// for every feature (cacheDir) and redone when the game changes.
// Replace out/<name> as a whole: fill a new folder beside it, then swap the
// two by renaming, so a pull that fails or is stopped part way leaves the
// old folder as it was (or, between the two renames, the new one complete).
// On Windows a folder just filled with thousands of files is often held for
// a moment (antivirus, the search indexer): a rename refused for that is
// tried again for up to about 3 seconds before it counts.
function renameRetry(from, to) {
  const wait = new Int32Array(new SharedArrayBuffer(4));
  for (let tries = 0; ; tries++) {
    try { fs.renameSync(from, to); return; } catch (err) {
      if (tries >= 30 || !['EPERM', 'EACCES', 'EBUSY'].includes(err.code)) throw err;
      Atomics.wait(wait, 0, 0, 100);
    }
  }
}

function swapIn(out, name, fill) {
  const target = path.join(out, name);
  const fresh = path.join(out, `.${name}-new-${process.pid}`);
  const old = path.join(out, `.${name}-old-${process.pid}`);
  fs.mkdirSync(out, { recursive: true });
  noLinks(out, target);
  for (const leftover of fs.readdirSync(out).filter((n) => new RegExp(`^\\.${name}-(new|old)-\\d+$`).test(n))) {
    fs.rmSync(path.join(out, leftover), { recursive: true, force: true });
  }
  fs.mkdirSync(fresh);
  try { fill(fresh); } catch (err) { fs.rmSync(fresh, { recursive: true, force: true }); throw err; }
  const had = fs.existsSync(target);
  const busy = (err) => fail(`game pull could not replace ${path.relative(process.cwd(), target) || target} (${err.code || err.message}): close any program using files in it (an editor, a terminal there) and pull again.`);
  if (had) {
    try { renameRetry(target, old); } catch (err) { fs.rmSync(fresh, { recursive: true, force: true }); busy(err); }
  }
  try { renameRetry(fresh, target); } catch (err) { if (had) renameRetry(old, target); fs.rmSync(fresh, { recursive: true, force: true }); busy(err); }
  if (had) fs.rmSync(old, { recursive: true, force: true });
}

function pull({ out, lua = true, xaml = true, only = null, env = process.env, say = () => {}, untrusted = [] }) {
  if (process.platform !== 'win32') fail('ec-feature game pull runs on Windows, where Cricket 26 and Extra Cover are.');
  const app = findApp(env, { untrusted });
  if (!app) fail('Extra Cover was not found. Install it (or set EC_APP to its folder): its engine reads your game.');
  const game = findGame(env);
  if (!game) fail('Your game was not found. Open Extra Cover once so it finds Cricket 26, or set EC_GAME to the game folder.');
  const blobset = path.join(game, 'data', 'data-0.blobset.pc');
  const build = steamBuild(game);
  const data = appData(env);
  const backups = data && isDir(path.join(data, 'backups')) ? path.join(data, 'backups') : null;

  const cache = cacheDir(env, out);
  // a cache under game/ is checked for planted links; one elsewhere (the
  // shared cache, which can be on another drive) is the PC's own
  if (inside(cache, out)) noLinks(out, cache);
  fs.mkdirSync(cache, { recursive: true });
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'ec-pull-'));
  try {
    // the index, kept while the game's entry table stays the same
    const id = engine(app, ['identity', '--blobset', blobset]);
    const stamp = `${id.filesCount}:${id.blobsetSize}:${id.hashTable}`;
    const mapping = path.join(cache, 'game.mapping');
    const stampFile = path.join(cache, 'game.mapping.stamp');
    let fresh = false;
    try { fresh = isFile(mapping) && fs.readFileSync(stampFile, 'utf8') === stamp; } catch { /* none */ }
    if (!fresh) {
      say('Indexing your game (reads only; a minute or two)...');
      engine(app, ['index', '--blobset', blobset, '--mapping', mapping]);
      fs.writeFileSync(stampFile, stamp);
    }
    // read through Extra Cover's backups: with packs applied, the stock files
    const noBackups = path.join(work, 'no-backups');
    fs.mkdirSync(noBackups);
    const backup = backups || noBackups;
    const read = (archive, files, dest) => engine(app, ['m3mp-read', '--blobset', blobset, '--mapping', mapping, '--backup', backup,
      '--archive', archive, '--out', dest, ...(files ? ['--files', files.join(',')] : [])]);
    const report = { game, build, lua: 0, xaml: 0, decompiled: 0, viaBackups: !!backups };

    if (lua) {
      say('Reading the game\'s Lua...');
      const list = read(LUA_ARCHIVE, null, path.join(work, 'lua-list')).files || [];
      let names = list.filter((n) => typeof n === 'string' && n.endsWith('.lua'));
      if (only) names = names.filter((n) => only.some((o) => n === o || n.startsWith(o.endsWith('/') ? o : `${o}/`)));
      if (!names.length) fail(only ? `No game Lua file matches ${only.join(', ')}.` : 'The game\'s Lua archive was empty.');
      // by top folder: thousands of names do not fit on a command line
      const wanted = only ? names : [...new Set(names.map((n) => (n.includes('/') ? `${n.split('/')[0]}/` : n)))];
      const raw = path.join(work, 'lua-raw');
      read(LUA_ARCHIVE, wanted, raw);
      const dec = path.join(work, 'lua-dec');
      fs.mkdirSync(dec);
      say(`Decompiling ${names.length} files...`);
      const d = spawnSync(app.decompiler, [raw, '-s', '-f', '-o', dec], { encoding: 'utf8', windowsHide: true, timeout: ENGINE_TIMEOUT_MS, cwd: work,
        env: { ...env, LUA_PATH: `${app.luaPath};;` } });
      if (d.error) fail(`The decompiler did not run: ${d.error.message}`);
      const got = walk(dec);
      if (!got.length) fail(`The decompiler made no files${d.status ? ` (it exited with ${d.status}: ${String(d.stderr || '').trim().split('\n')[0].slice(0, 200)})` : ''}. Your game/lua is unchanged.`);
      // a whole pull replaces lua/ (all at once, only once every file is
      // there); --only adds to it
      const copyAll = (target) => {
        for (const rel of got) {
          const to = path.join(target, ...rel.split('/'));
          noLinks(out, to);
          fs.mkdirSync(path.dirname(to), { recursive: true });
          fs.copyFileSync(path.join(dec, ...rel.split('/')), to);
          report.decompiled++;
        }
      };
      if (only) { noLinks(out, path.join(out, 'lua')); fs.mkdirSync(path.join(out, 'lua'), { recursive: true }); copyAll(path.join(out, 'lua')); }
      else swapIn(out, 'lua', copyAll);
      report.lua = names.length;
    }
    if (xaml) {
      say('Reading the game\'s XAML...');
      const raw = path.join(work, 'ui-raw');
      read(UI_ARCHIVE, [UI_ROOT], raw);
      const src = path.join(raw, ...UI_ROOT.split('/').filter(Boolean));
      if (!isDir(src)) fail('The game\'s interface archive had no XAML. Your game/xaml is unchanged.');
      swapIn(out, 'xaml', (target) => {
        for (const rel of walk(src)) {
          const to = path.join(target, ...rel.split('/'));
          noLinks(out, to);
          fs.mkdirSync(path.dirname(to), { recursive: true });
          fs.copyFileSync(path.join(src, ...rel.split('/')), to);
          if (rel.endsWith('.xaml')) report.xaml++;
        }
      });
    }
    noLinks(out, path.join(out, 'pull.json'));
    noLinks(out, path.join(out, 'README.txt'));
    fs.writeFileSync(path.join(out, 'pull.json'), `${JSON.stringify({ build, pulledAt: new Date().toISOString(), lua: report.lua, decompiled: report.decompiled, xaml: report.xaml, viaBackups: report.viaBackups }, null, 2)}\n`);
    fs.writeFileSync(path.join(out, 'README.txt'), [
      'Your own copy of Cricket 26\'s files, read by Extra Cover from your game.',
      'They are the game\'s: never commit, share or ship them (this folder is in .gitignore).',
      '  lua/   the gameplay scripts, decompiled: where hooks.json targets come from',
      '  xaml/  the interface (noesis/workspace): what ui.json edits, and what check tests them against',
      'After a game update, run ec-feature game pull again.',
      '',
    ].join('\n'));
    return report;
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

// The build the game/ folder was pulled from, and the game's build now.
function pulledBuild(dir) {
  try { return JSON.parse(fs.readFileSync(path.join(dir, 'game', 'pull.json'), 'utf8')).build || null; } catch { return null; }
}

// dev: open the pack with Extra Cover (a second launch hands it to the one
// running), the same as a double-click.
function openInApp(pack, env = process.env, { untrusted = [] } = {}) {
  const app = findApp(env, { untrusted });
  if (!app || !app.app) return { ok: false, why: 'Extra Cover\'s program was not found (set EC_APP to its folder), so open the pack yourself' };
  const host = featureHost(app);
  if (!host.ok) return { ...host, incompatible: true };
  const { spawn } = require('child_process');
  const child = spawn(app.app, [path.resolve(pack)], { detached: true, stdio: 'ignore', windowsHide: false, cwd: path.dirname(app.app) });
  child.unref();
  return { ok: true, app: app.app };
}

// The feature's log in TEMP, as Extra Cover's stub writes it.
function logPath(id, env = process.env) {
  const root = env.TEMP || env.LOCALAPPDATA;
  return root ? path.join(root, `extracover-feature-${id}.log`) : null;
}

// Prints what is added to the log until stopped (Ctrl+C). A rotated log
// (the stub keeps one .old) starts again from the top.
// What the file gained since `pos`: { text, pos } (text '' when nothing). A
// file shorter than `pos` was rotated: read it from the top.
function tail(file, pos) {
  let size;
  try { size = fs.statSync(file).size; } catch { return { text: '', pos }; }
  if (size < pos) pos = 0;
  if (size === pos) return { text: '', pos };
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.alloc(Math.min(size - pos, 1 << 20));
    const n = fs.readSync(fd, buf, 0, buf.length, pos);
    return { text: buf.subarray(0, n).toString('utf8').replace(/\n$/, ''), pos: pos + n };
  } finally { fs.closeSync(fd); }
}

function watchLog(file, { say, intervalMs = 500 } = {}) {
  let pos = 0;
  try { pos = fs.statSync(file).size; } catch { /* not yet */ }
  return setInterval(() => {
    const t = tail(file, pos);
    pos = t.pos;
    if (t.text) say(t.text);
  }, intervalMs);
}

module.exports = { inside, noLinks, cacheDir, GameError, findApp, featureHost, findGame, appData, steamBuild, pull, pulledBuild, openInApp, logPath, watchLog, tail, LUA_ARCHIVE, UI_ARCHIVE };
