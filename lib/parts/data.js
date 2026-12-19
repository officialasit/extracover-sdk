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
    let total = 0;
    for (const n of list) {
      if (!SHAPE.test(n) || c.names.DEVICE_RE.test(n)) { c.bad(`${c.at}: "${short(n, 60)}": a data file name is a-z, 0-9, _ and -, an optional .extension (not a Windows device name)`); continue; }
      if (!Number.isInteger(v[n]) || v[n] < 0) { c.bad(`${c.at}: ${n} has no size`); continue; }
      total += v[n];
      out[n] = v[n];
    }
    if (total > LIMITS.dataBytes) c.bad(`${c.at}: at most ${LIMITS.dataBytes} bytes in all`);
    return out;
  },
  says: (r) => `data/: ${Object.keys(r.data).join(', ')}`,
  player: 'bring its own data files',
  review: 'read every data file: no game content, nothing personal',
  types: { data: 'ExtraCoverData  Only with a data/ folder.' },
};
