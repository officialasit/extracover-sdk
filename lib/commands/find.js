'use strict';

const fs = require('fs');
const path = require('path');
const Find = require('../find.js');
const { say, die, flag, option } = require('../cli/io.js');

// Where a name is in game/lua: definitions (and whether a hook can name
// them), calls and registrations; an event's senders and listeners.
function find(...rest) {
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
}

module.exports = find;
