'use strict';

// Files a feature brings in its data/ folder: name → size in bytes (the bytes
// travel in the pack). Names are a-z, 0-9, _ and -, an optional .extension.
const { LIMITS, isPlain, short } = require('./base.js');
const { filesOf } = require('./heads.js');
// Its own sounds, models, pictures and heads become files of the game's own kinds, so
// they have room of their own; everything else travels in the feature's code.
// A recipe, or what feature.json holds → { file: 'sounds' | 'models' | 'textures' | 'heads' }.
const OWN = ['sounds', 'models', 'textures', 'heads'];
// file → which part it is of. No prototype: a file called "constructor" is of none
const ownFiles = (r) => Object.assign(Object.create(null), Object.fromEntries(OWN.flatMap((kind) => (isPlain(r[kind]) ? Object.values(r[kind]) : []).flatMap((v) => (kind === 'heads' ? filesOf(v) : [isPlain(v) ? v.file : v]).map((f) => [f, kind])))));
const roomFor = (r) => ({ sounds: r.moreSounds === true ? LIMITS.moreSoundBytes : LIMITS.soundBytes, models: LIMITS.modelBytes, textures: LIMITS.textureBytes, heads: LIMITS.headBytes });
const FILES = LIMITS.dataFiles + LIMITS.moreSounds + LIMITS.models + LIMITS.textures + LIMITS.heads * 11;   // a head: four files, and seven for hair and beard
const SHAPE = /^[a-z0-9][a-z0-9_-]{0,47}(\.[a-z0-9]{1,8})?$/;

module.exports = {
  id: 'data', field: 'data', from: 'data', tier: 'stable',
  SHAPE, FILES, ownFiles, roomFor,
  read(v, c) {
    const list = isPlain(v) ? Object.keys(v).sort() : [];
    if (!list.length || list.length > FILES) { c.bad(`${c.at}: 1-${LIMITS.dataFiles} files, name → size`); return {}; }
    const out = {};
    for (const n of list) {
      if (!SHAPE.test(n) || c.names.DEVICE_RE.test(n)) { c.bad(`${c.at}: "${short(n, 60)}": a data file name is a-z, 0-9, _ and -, an optional .extension (not a Windows device name)`); continue; }
      if (!Number.isInteger(v[n]) || v[n] < 0) { c.bad(`${c.at}: ${n} has no size`); continue; }
      out[n] = v[n];
    }
    return out;
  },
  check(input, c) {
    const own = ownFiles(input), room = roomFor(input), data = Object.entries(c.out.data || {});
    const sum = (kind) => data.reduce((n, [f, size]) => n + (own[f] === kind ? size : 0), 0);
    // sounds count among the first files unless it asked for more of them
    if (data.filter(([f]) => own[f] === undefined || (own[f] === 'sounds' && input.moreSounds !== true)).length > LIMITS.dataFiles) c.bad(`${c.at}: at most ${LIMITS.dataFiles} files${data.some(([f]) => own[f] && own[f] !== 'sounds') ? ' beside its models and pictures' : ''}`);
    if (sum(undefined) > LIMITS.dataBytes) c.bad(`${c.at}: at most ${LIMITS.dataBytes} bytes in all beside its sounds, models, heads and "textures" pictures`);
    for (const kind of OWN) if (sum(kind) > room[kind]) c.bad(`${c.at}: its ${kind === 'textures' ? 'pictures' : kind} are over ${room[kind] / 1048576} MB together${kind === 'sounds' && input.moreSounds !== true ? ` ("moreSounds": true for up to ${LIMITS.moreSoundBytes / 1048576} MB)` : ''}`);
  },
  says: (r) => `data/: ${Object.keys(r.data).join(', ')}`,
  player: 'bring its own data files',
  review: 'read every data file: no game content, nothing personal',
  types: { data: 'ExtraCoverData  Only with a data/ folder.' },
};
