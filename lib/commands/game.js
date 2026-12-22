'use strict';

const fs = require('fs');
const path = require('path');
const Game = require('../game.js');
const { say, die, flag, option, positional } = require('../cli/io.js');

function game(sub, ...rest) {
  const usage = 'Usage: ec-feature game pull [folder] [--only <path,...>] [--lua-only | --xaml-only]';
  if (sub !== 'pull') die(usage);
  const only = option(rest, '--only');
  const luaOnly = flag(rest, '--lua-only'), xamlOnly = flag(rest, '--xaml-only');
  if (luaOnly && xamlOnly) die('--lua-only or --xaml-only, not both.');
  const dir = path.resolve(positional(rest, 1, usage)[0] || '.');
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
}

module.exports = game;
