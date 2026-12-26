'use strict';

// Files a feature brings in its data/ folder: name → size in bytes (the bytes
// travel in the pack). Names are a-z, 0-9, _ and -, an optional .extension.
const { LIMITS, isPlain, short } = require('./base.js');
const SHAPE = /^[a-z0-9][a-z0-9_-]{0,47}(\.[a-z0-9]{1,8})?$/;

module.exports = {
  id: 'data', field: 'data', from: 'data', tier: 'stable',
  SHAPE,
  read(v, c) {
    const list = isPlain(v) ? Object.keys(v).sort() : [];
    if (!list.length || list.length > LIMITS.dataFiles) { c.bad(`${c.at}: 1-${LIMITS.dataFiles} files, name → size`); return {}; }
    const out = {};
    for (const n of list) {
      if (!SHAPE.test(n) || c.names.DEVICE_RE.test(n)) { c.bad(`${c.at}: "${short(n, 60)}": a data file name is a-z, 0-9, _ and -, an optional .extension (not a Windows device name)`); continue; }
      if (!Number.isInteger(v[n]) || v[n] < 0) { c.bad(`${c.at}: ${n} has no size`); continue; }
      out[n] = v[n];
    }
    return out;
  },
  // Its own sounds go to the game's sound bank and its trophy files to the game's
  // models and textures, so each has room of its own; everything else travels in
  // the feature's code.
  check(input, c) {
    const own = new Set(isPlain(input.sounds) ? Object.values(input.sounds) : []), trophies = require('./trophies.js').files(input);
    const kind = (f) => (own.has(f) ? 'sound' : trophies.has(f) ? 'trophy' : 'code');
    const sum = (k) => Object.entries(c.out.data || {}).reduce((n, [f, size]) => n + (kind(f) === k ? size : 0), 0);
    if (sum('code') > LIMITS.dataBytes) c.bad(`${c.at}: at most ${LIMITS.dataBytes} bytes in all${own.size || trophies.size ? ` beside its ${[own.size && 'sounds', trophies.size && 'trophy files'].filter(Boolean).join(' and ')}` : ''}`);
    if (sum('sound') > LIMITS.soundBytes) c.bad(`${c.at}: its sounds are over ${LIMITS.soundBytes / 1048576} MB together`);
    if (sum('trophy') > LIMITS.trophyBytes) c.bad(`${c.at}: its trophy files are over ${LIMITS.trophyBytes / 1048576} MB together`);
  },
  says: (r) => `data/: ${Object.keys(r.data).join(', ')}`,
  player: 'bring its own data files',
  review: 'read every data file: no game content, nothing personal',
  types: { data: 'ExtraCoverData  Only with a data/ folder.' },
};
