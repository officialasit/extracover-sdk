'use strict';

// Its own 3D models: name → a .glb in data/, or { file, on: "pitch" } for a
// marking Extra Cover paints on the pitch itself. Extra Cover builds each in the
// game's format on the player's PC, from a model of the player's own game, as a
// new file: none of the game's own models change.
const { LIMITS, GAME, RESERVED, isPlain, short } = require('./base.js');
const NAME_RE = /^[a-z][a-z0-9_]{0,23}$/;
const MATCHES = Object.freeze(['all', 'limited-overs']);
const fileOf = (v) => (isPlain(v) ? v.file : v);
const onPitch = (v) => isPlain(v) && v.on === 'pitch';
// where one is in the game: Extra Cover's own folder, one for each feature
const gamePath = (id, name) => `ecmodels/${id}/models/${name}.model`;
const pitch = (models) => Object.entries(models || {}).filter(([, v]) => onPitch(v)).map(([n]) => n);

module.exports = {
  id: 'models', field: 'models', from: 'feature', tier: 'experimental',
  files: (v) => (pitch(v).length ? [GAME.grass] : []),
  NAME_RE, MATCHES, fileOf, onPitch, gamePath,
  read(v, c) {
    if (!isPlain(v) || !Object.keys(v).length || Object.keys(v).length > LIMITS.models) { c.bad(`${c.at}: 1-${LIMITS.models} models, name → a .glb in data/`); return {}; }
    const out = {}, data = c.out.data || {};
    for (const [name, m] of Object.entries(v)) {
      const at = `${c.at}: ${short(name, 24)}`, file = fileOf(m);
      if (!NAME_RE.test(name) || RESERVED.has(name)) c.bad(`${c.at}: "${short(name, 24)}": a name is 1-24 of a-z, 0-9 and _, starting with a letter (not a Lua word)`);
      else if (typeof file !== 'string' || !/\.glb$/.test(file) || data[file] === undefined) c.bad(`${at} must name a .glb in data/`);
      else if (!isPlain(m)) out[name] = file;
      else if (Object.keys(m).some((k) => !['file', 'on', 'matches'].includes(k))) c.bad(`${at}: only file, on and matches`);
      else if (m.on !== 'pitch') c.bad(`${at}: on is "pitch"; for a model you place yourself, name only the file`);
      else if (m.matches !== undefined && !MATCHES.includes(m.matches)) c.bad(`${at}: matches is ${MATCHES.map((x) => `"${x}"`).join(' or ')}`);
      else out[name] = { file, on: 'pitch', ...(m.matches !== undefined ? { matches: m.matches } : {}) };
    }
    return out;
  },
  says: (r) => {
    const flat = pitch(r.models), others = Object.keys(r.models).filter((n) => !flat.includes(n));
    return `its own models: ${[...(others.length ? [others.join(', ')] : []), ...(flat.length ? [`${flat.join(', ')} (on the pitch)`] : [])].join('; ')}`;
  },
  // two sets of lines on one pitch: both show, and may cover each other
  clash: (a, b) => (pitch(a.models).length && pitch(b.models).length ? ['the pitch'] : []),
  clashes: () => 'Both paint their own lines on the pitch, so they may cover each other.',
  player: 'show its own 3D models in matches',
  review: 'open every .glb: the author\'s own work or free to use, no real sponsor, trophy or logo without leave; where each one shows, and that the game\'s own comes back when its case is not met',
  schema: {
    type: 'object', minProperties: 1, maxProperties: LIMITS.models, propertyNames: { pattern: NAME_RE.source },
    additionalProperties: { anyOf: [
      { type: 'string', pattern: '\\.glb$' },
      { type: 'object', additionalProperties: false, required: ['file', 'on'], properties: { file: { type: 'string', pattern: '\\.glb$' }, on: { const: 'pitch' }, matches: { enum: [...MATCHES] } } },
    ] },
    description: 'Its own 3D models: name → a .glb in data/, or { "file", "on": "pitch", "matches": "limited-overs" } for lines Extra Cover paints on the pitch.',
  },
  types: { models: '{ path: fun(name: string): (string?, string?) }  Only with "models": the game path of one of them, for a hook that answers which model the game loads.' },
};
