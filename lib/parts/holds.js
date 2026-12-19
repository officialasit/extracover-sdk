'use strict';

// A hold keeps the game in a step, at most max seconds: Extra Cover's limit, never the feature's.
const { hooksOf, placed, shared } = require('./base.js');
const holds = (r) => hooksOf(r).filter((h) => h.call === 'hold');

module.exports = {
  id: 'holds', tier: 'stable',
  limits: { min: 0.5, max: 60 },
  used: (r) => holds(r).length > 0,
  says: (r) => holds(r).map((h) => `hold on ${h.target} (${h.event}, at most ${h.max} s)`).join(', '),
  clash: (a, b) => { const at = (r) => placed(r, 'hooks', (h) => `${h.call}|${h.target}`).filter((k) => k.split('|')[1] === 'hold'); return shared(at(a), at(b)).map((k) => k.split('|')[2]); },
  clashes: () => 'Both can pause the game at the same moment, so the wait can be longer.',
  player: 'hold the game in a step for a few seconds',
  review: 'each hold: what the player sees meanwhile, that it lets go by itself long before its max, and that the held function only waits (nothing else in the game needs it to run)',
};
