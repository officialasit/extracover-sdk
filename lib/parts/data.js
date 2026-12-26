'use strict';

// Files a feature brings in its data/ folder: name → size in bytes (the bytes
// travel in the pack). Names are a-z, 0-9, _ and -, an optional .extension.
const { LIMITS, isPlain, short } = require('./base.js');
const SHAPE = /^[a-z0-9][a-z0-9_-]{0,47}(\.[a-z0-9]{1,8})?$/;
// the data files feature.json "gloves" names as textures, as written (not yet checked)
const gloveFiles = (input) => new Set((Array.isArray(input && input.gloves) ? input.gloves : []).flatMap((g) => (isPlain(g) && g.retired !== true ? ['left', 'right'] : [])
  .flatMap((h) => (isPlain(g[h]) ? Object.values(g[h]) : [])).filter((f) => typeof f === 'string')));

module.exports = {
  gloveFiles,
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
  // Its own sounds go to the game's sound bank and its glove textures to the
  // game's textures, so each has room of its own; everything else travels in the
  // feature's code.
  check(input, c) {
    const own = new Set(isPlain(input.sounds) ? Object.values(input.sounds) : []), gloves = gloveFiles(input);
    const kind = (f) => (own.has(f) ? 'sound' : gloves.has(f) ? 'glove' : 'code');
    const sum = (k) => Object.entries(c.out.data || {}).reduce((n, [f, size]) => n + (kind(f) === k ? size : 0), 0);
    if (sum('code') > LIMITS.dataBytes) c.bad(`${c.at}: at most ${LIMITS.dataBytes} bytes in all${own.size || gloves.size ? ` beside its ${[own.size && 'sounds', gloves.size && 'glove textures'].filter(Boolean).join(' and ')}` : ''}`);
    if (sum('sound') > LIMITS.soundBytes) c.bad(`${c.at}: its sounds are over ${LIMITS.soundBytes / 1048576} MB together`);
    if (sum('glove') > LIMITS.gloveBytes) c.bad(`${c.at}: its glove textures are over ${LIMITS.gloveBytes / 1048576} MB together`);
  },
  says: (r) => `data/: ${Object.keys(r.data).join(', ')}`,
  player: 'bring its own data files',
  review: 'read every data file: no game content, nothing personal',
  types: { data: 'ExtraCoverData  Only with a data/ folder.' },
};
