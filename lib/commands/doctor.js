'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { findLua, findProgram, luaVersion, GAME_LUAJIT } = require('../lua.js');
const Game = require('../game.js');
const Agents = require('../agents.js');
const { SDK, say, positional, DOWNLOAD } = require('../cli/io.js');
const { LIMITS, readInside } = require('../cli/files.js');

// doctor: is this computer ready to make features? Each row says what is
// found and, when something is missing, what it is needed for and the fix.
function doctor(...args) {
  const [folder] = positional(args, 1, 'Usage: ec-feature doctor [folder]');
  const dir = path.resolve(folder || '.');
  const isFeature = fs.existsSync(path.join(dir, 'feature.json'));
  const untrusted = isFeature ? [dir] : [];
  const win = process.platform === 'win32';
  const rows = [];
  const row = (state, what, detail, fix) => rows.push({ state, what, detail, fix });
  const major = Number(process.versions.node.split('.')[0]);
  row(major >= 18 ? 'ok' : 'fix', 'Node.js', process.version, major >= 18 ? '' : 'Install Node.js 18 or newer.');
  const lua = findLua({ untrusted });
  if (!lua) row('fix', 'LuaJIT', 'not found', `Use the SDK's Windows download, which has it inside (${DOWNLOAD}), or put LuaJIT on PATH, or set EC_LUAJIT to its full path. check, test and build need it.`);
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
  row(git ? 'ok' : 'note', 'git', git || 'not found', git ? '' : 'submit needs git (and your feature in a private GitHub repository).');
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

module.exports = doctor;
