'use strict';

// Finding LuaJIT (or Lua 5.1) without trusting the folder you are in.
// Windows runs a program found in the current folder before PATH, so a bare
// "luajit" inside someone else's feature folder could be a planted program.
// The interpreter is therefore resolved here, to an absolute path, from
// EC_LUAJIT (absolute only), the LuaJIT bundled with the SDK's Windows
// download (luajit/ beside bin/, found from this file's own location), or
// absolute PATH folders that are neither the current folder nor inside the
// feature folder. Every run uses a neutral
// working folder (a fresh private one, runLua), so nothing is loaded from the
// feature folder or a shared temp folder.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const NAMES = ['luajit', 'lua5.1', 'lua'];
const norm = (p) => { const r = path.resolve(p); return process.platform === 'win32' ? r.toLowerCase() : r; };
const inside = (p, dir) => { const a = norm(p), b = norm(dir); return a === b || a.startsWith(b.endsWith(path.sep) ? b : b + path.sep); };

function isFile(p) { try { return fs.statSync(p).isFile(); } catch { return false; } }
// Never a program in the current folder itself (Windows runs one found there
// before PATH), nor anywhere in an untrusted folder. A PATH folder somewhere
// below the current one (your home folder, say) is fine.
const avoided = (exe, untrusted) => norm(path.dirname(exe)) === norm(process.cwd()) || untrusted.some((d) => inside(exe, d));

function candidates(env = process.env) {
  // Real programs only (.exe/.com): never .bat or .cmd scripts, which run
  // through cmd.exe and its own rules for arguments.
  const exts = process.platform === 'win32' ? (env.PATHEXT || '.EXE;.COM').split(';').filter((e) => /^\.(exe|com)$/i.test(e)).map((e) => e.toLowerCase()) : [''];
  const dirs = String(env.PATH || env.Path || '').split(path.delimiter).filter((d) => d && path.isAbsolute(d));
  const out = [];
  for (const d of dirs) for (const n of NAMES) for (const e of exts) out.push(path.join(d, n + e));
  return out;
}

// Absolute path of another program (git, gh) from absolute PATH folders that
// are neither the current folder nor an untrusted one, or null. Real programs
// only on Windows (.exe/.com).
function findProgram(name, { untrusted = [], env = process.env } = {}) {
  const exts = process.platform === 'win32' ? ['.exe', '.com'] : [''];
  const dirs = String(env.PATH || env.Path || '').split(path.delimiter).filter((d) => d && path.isAbsolute(d));
  for (const d of dirs) for (const e of exts) {
    const exe = path.join(d, name + e);
    if (isFile(exe) && !avoided(exe, untrusted)) return exe;
  }
  return null;
}

// Absolute path of a usable interpreter, or null.
function findLua({ untrusted = [], env = process.env } = {}) {
  const ok = (exe) => isFile(exe) && !avoided(exe, untrusted) &&
    runLua(exe, ['-e', 'assert(setfenv) io.write(_VERSION)']).status === 0;
  if (env.EC_LUAJIT) {
    if (!path.isAbsolute(env.EC_LUAJIT)) return null;
    return ok(env.EC_LUAJIT) ? path.resolve(env.EC_LUAJIT) : null;
  }
  // The SDK's own folder is trusted (its code is what is running), even when
  // it is the current folder; a feature folder never is.
  const own = bundled();
  if (isFile(own) && !untrusted.some((d) => inside(own, d)) &&
      runLua(own, ['-e', 'assert(setfenv) io.write(_VERSION)']).status === 0) return own;
  return candidates(env).find(ok) || null;
}

// Where the Windows download puts LuaJIT 2.1.0-beta3: <sdk>/luajit/.
function bundled() {
  return path.join(__dirname, '..', 'luajit', process.platform === 'win32' ? 'luajit.exe' : 'luajit');
}

// Run the resolved interpreter from a fresh, private, empty folder (removed
// afterwards), with LUA_INIT cleared: nothing is loaded from the folder you
// are in, from a shared temp folder, or from the environment before the script.
function runLua(exe, args, opts = {}) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'ec-feature-run-'));
  try { fs.chmodSync(cwd, 0o700); } catch { /* Windows: the user's own temp folder */ }
  try {
    // LuaJIT's jit.* modules (-bl needs jit.bc): some builds keep jit/ beside
    // the program rather than in lua/jit/, where LuaJIT looks by default. The
    // program's own folder is trusted (it was resolved above); ";;" keeps
    // the defaults. A LUA_PATH the caller set wins.
    const env = { ...process.env, ...(opts.env || {}), LUA_INIT: '' };
    if (!(opts.env && opts.env.LUA_PATH)) env.LUA_PATH = `${path.join(path.dirname(path.resolve(exe)), '?.lua')};${env.LUA_PATH || ';'}`;
    return spawnSync(exe, args, { encoding: 'utf8', timeout: 15000, ...opts, cwd, env });
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true });
  }
}

// The game, and Extra Cover when it compiles your feature, use LuaJIT
// 2.1.0-beta3. Newer LuaJIT 2.1 builds accept syntax beta3 does not (bit
// operators, continue, !=, ...), so a check passed elsewhere can still fail
// in Extra Cover. Returns the version line, and whether it is the game's.
const GAME_LUAJIT = 'LuaJIT 2.1.0-beta3';
function luaVersion(exe) {
  const r = runLua(exe, ['-v']);
  const line = `${r.stdout || ''}${r.stderr || ''}`.split(/\r?\n/).find((l) => l.trim()) || 'unknown';
  return { line: line.replace(/\s+--.*$/, '').trim(), game: line.startsWith(GAME_LUAJIT) };
}

module.exports = { findLua, findProgram, runLua, candidates, luaVersion, bundled, GAME_LUAJIT };
