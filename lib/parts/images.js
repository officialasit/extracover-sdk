'use strict';

module.exports = {
  id: 'images', field: 'overlayImages', from: 'feature', flag: true, tier: 'stable',
  gives: 'canvas.image in draw (needs overlay).',
  check(input, c) { if (input.overlayImages === true && input.overlay !== true) c.bad(`${c.at}: pictures are drawn with canvas.image in draw(), so it needs "overlay": true`); },
  player: 'show pictures on screen during matches',
  review: 'every picture it shows: the game\'s own UI textures by name, or pictures it made; nothing that passes for the game\'s own screens or adverts',
};
