'use strict';

const { GAME } = require('./base.js');

module.exports = {
  id: 'overlay', field: 'overlay', from: 'feature', flag: true, file: GAME.overlay, tier: 'stable',
  gives: 'draw(canvas, dt) every frame of a match.',
  player: 'draw on screen during matches',
  review: 'stays small, readable and clear of the score bar, never covers the play, and keeps no canvas after draw()',
};
