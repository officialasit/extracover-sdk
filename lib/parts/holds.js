'use strict';

// A hold keeps the game in a step, at most max seconds: Extra Cover's limit, never the feature's.
const { hooksOf } = require('./base.js');
const holds = (r) => hooksOf(r).filter((h) => h.call === 'hold');

module.exports = {
  id: 'holds', tier: 'stable',
  limits: { min: 0.5, max: 60 },
  used: (r) => holds(r).length > 0,
  says: (r) => holds(r).map((h) => `hold on ${h.target} (${h.event}, at most ${h.max} s)`).join(', '),
  player: 'hold the game in a step for a few seconds',
  review: 'each hold: what the player sees meanwhile, that it lets go by itself long before its max, and that the held function only waits (nothing else in the game needs it to run)',
};
