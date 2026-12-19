'use strict';

// Slow motion while the ball is dead. Game time is shared with the other player
// online, so offline features only.
const { GAME } = require('./base.js');

module.exports = {
  id: 'time', field: 'time', from: 'feature', flag: true, file: GAME.universe, tier: 'stable',
  limits: { factorMin: 0.1, factorMax: 0.9, secondsMin: 0.2, secondsMax: 5 },
  gives: 'Gives ctx.time.slow(factor, seconds) while the ball is dead. Offline features only.',
  check(input, c) { if (input.time === true && input.runsIn === 'anywhere') c.bad(`${c.at}: slow motion is for offline features only (runsIn "offline"): game time is shared online`); },
  player: 'slow the game down for a few seconds between balls',
  review: 'when it slows the game and for how long (the host allows it only while the ball is dead, and always puts the speed back)',
  types: { time: '{ slow: fun(factor: number, seconds: number): (boolean, string?), stop: fun(), active: fun(): boolean }  Only with "time": true: slow motion while the ball is dead. Extra Cover always puts the speed back.' },
};
