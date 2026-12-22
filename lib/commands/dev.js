'use strict';

const path = require('path');
const Game = require('../game.js');
const { say, die, flag, positional } = require('../cli/io.js');
const { liveLog, pushSource, watchSource } = require('../cli/live.js');
const build = require('./build.js');

function dev(...rest) {
  const noOpen = flag(rest, '--no-open'), noWatch = flag(rest, '--no-watch'), noReload = flag(rest, '--no-reload'), push = flag(rest, '--push');
  const dir = path.resolve(positional(rest, 1, 'Usage: ec-feature dev [folder] [--no-open] [--no-watch] [--no-reload] [--push]')[0] || '.');
  // --push: src/ to the game once (live reload), nothing built or handed over
  if (push) {
    const p = pushSource(dir, null);
    if (!p.ok) die(p.why);
    say(p.said);
    return;
  }
  const r = build(dir);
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
}

module.exports = dev;
