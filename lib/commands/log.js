'use strict';

const fs = require('fs');
const path = require('path');
const { die, flag, option, positional } = require('../cli/io.js');
const { readJson } = require('../cli/files.js');
const { liveLog } = require('../cli/live.js');

// The live log: the feature's log as the game writes it, Extra Cover's lines
// about the feature merged in, errors and warnings coloured.
function log(...rest) {
  const noApp = flag(rest, '--no-app');
  const lines = option(rest, '--lines');
  const grep = option(rest, '--grep');
  const idOpt = option(rest, '--id');
  positional(rest, 1, 'Usage: ec-feature log [folder] [--lines N] [--grep text] [--id <id>] [--no-app]');
  let id = idOpt;
  if (!id) {
    const dir = path.resolve(rest[0] || '.');
    if (!fs.existsSync(path.join(dir, 'feature.json'))) die('Run this in your feature\'s folder, or give --id <feature id>.');
    const f = readJson(dir, 'feature.json');
    if (f.error) die(f.error);
    id = f.value.id;
  }
  if (typeof id !== 'string' || !/^[a-z0-9][a-z0-9-]{1,39}$/.test(id)) die('--id takes a feature id (2-40 of a-z, 0-9 and -)');
  const n = lines === null ? 20 : Number(lines);
  if (!Number.isInteger(n) || n < 0 || n > 1000) die('--lines takes a number from 0 to 1000');
  liveLog(id, { lines: n, grep, app: !noApp });
}

module.exports = log;
