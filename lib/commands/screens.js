'use strict';

const fs = require('fs');
const path = require('path');
const Screens = require('../screens.js');
const { say, die, flag } = require('../cli/io.js');

// The game's screens and their view models, from game/lua (and game/xaml)
function screens(...rest) {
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
}

module.exports = screens;
