'use strict';

// The feature's own sounds: name → a .wav among its data files. Lowercase names:
// the game's own are camelCase and start sfx.
const { LIMITS, GAME, RESERVED, isPlain, short } = require('./base.js');
const NAME_RE = /^[a-z][a-z0-9_]{0,23}$/;

module.exports = {
  id: 'own-sounds', field: 'sounds', from: 'feature', file: GAME.matchSound, tier: 'stable',
  NAME_RE,
  read(v, c) {
    const most = c.out.moreSounds ? LIMITS.moreSounds : LIMITS.sounds;
    if (!isPlain(v) || !Object.keys(v).length || Object.keys(v).length > most) { c.bad(`${c.at}: 1-${most} sounds, name → a .wav in data/${c.out.moreSounds ? '' : ` ("moreSounds": true for up to ${LIMITS.moreSounds})`}`); return {}; }
    const out = {}, data = c.out.data || {};
    for (const [name, file] of Object.entries(v)) {
      if (!NAME_RE.test(name) || name.startsWith('sfx') || RESERVED.has(name)) c.bad(`${c.at}: "${short(name, 30)}" is not a sound name (lowercase letters, digits and _, up to 24, not starting sfx)`);
      else if (typeof file !== 'string' || !/\.wav$/i.test(file) || data[file] === undefined) c.bad(`${c.at}: ${name} must name a .wav in data/`);
      else out[name] = file;
    }
    return out;
  },
  says: (r) => `sounds: ${Object.keys(r.sounds).join(', ')}: own sounds`,
  player: 'play its own sounds in matches',
  review: 'listen to every sound: short, not too loud, never over commentary, nothing that passes for one of the game\'s own announcements',
  schema: { type: 'object', minProperties: 1, maxProperties: LIMITS.moreSounds, propertyNames: { pattern: NAME_RE.source }, additionalProperties: { type: 'string', pattern: '\\.wav$' },
    description: 'Your own sounds: name → a .wav in data/ (up to 30 s each, 60 s together; 300 s with "moreSounds").' },
};
