'use strict';

// Match moments (hooks.json `moments`): cricket moments by name. Extra Cover
// maps each to the game's own events and keeps that map up to date after game
// updates, so a feature that uses moments needs no change when the game renames
// an event. onMoment(name) gets nothing from the game. Held equal to Extra
// Cover's list (features/moments.js) by its compat test.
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

module.exports = { MOMENTS, NAMES };
