'use strict';

const { GAME } = require('./base.js');

// canvas.text's sizes: the game's own font, and the height of the line it is centred in.
const TEXT_SIZES = Object.freeze({
  small: ['Row_S', 28], medium: ['Row_M', 38], large: ['Display_M', 44], xlarge: ['Display_L', 64], huge: ['Display_XL', 100],
});

module.exports = {
  TEXT_SIZES,
  id: 'overlay', field: 'overlay', from: 'feature', flag: true, file: GAME.overlay, tier: 'stable',
  gives: 'draw(canvas, dt) every frame of a match.',
  player: 'draw on screen during matches',
  review: 'stays small, readable and clear of the score bar, never covers the play, and keeps no canvas after draw()',
};
