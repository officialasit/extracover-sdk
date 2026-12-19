'use strict';

// Cricket moments by name: onMoment(name), with nothing from the game. Extra
// Cover maps each to the game's own events and keeps that map up to date, so a
// feature needs no change when a game update renames one.
const { GAME, names } = require('./base.js');
const MOMENTS = Object.freeze({
  toss: 'the toss is decided',
  innings: 'an innings starts',
  ball: 'a ball starts (the bowler at the mark)',
  release: 'the bowler lets the ball go',
  shot: 'bat on ball',
  noBall: 'a no-ball',
  wide: 'a wide',
  appeal: 'an appeal',
  boundary: 'the ball crosses the rope (four or six)',
  wicket: 'a wicket falls',
  ballDead: 'the ball is dead',
  over: 'an over is completed',
  newBatter: 'a new batter comes in',
  bowlerChange: 'the bowler changes',
  replay: 'the game queues a replay',
  matchEnd: 'the match ends',
});
const NAMES = Object.freeze(Object.keys(MOMENTS));

module.exports = {
  id: 'moments', field: 'moments', from: 'hooks', file: GAME.events, tier: 'stable',
  MOMENTS, NAMES,
  read: (v, c) => names(v, c, { max: NAMES.length, what: 'moment names', each: 'moment', ok: (m) => NAMES.includes(m), no: `is not a moment (${NAMES.join(', ')})` }),
  says: (r) => `moments: ${r.moments.join(', ')}`,
  player: 'hear match moments (deliveries, boundaries, wickets)',
  review: 'what it does at each moment is plain to the player (it gets no game object, so it can keep none)',
  schema: { type: 'array', minItems: 1, maxItems: NAMES.length, uniqueItems: true, items: { enum: [...NAMES] } },
};
