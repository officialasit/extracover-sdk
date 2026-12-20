'use strict';

// The game's own sounds, through its sound player.
const { GAME } = require('./base.js');

module.exports = {
  id: 'sound', field: 'gameSounds', from: 'feature', flag: true, file: GAME.soundPlayer, tier: 'experimental',
  gives: 'Gives ctx.sound: the game\'s own sounds.',
  player: "play the game's own sounds",
  review: 'when it plays them (at most 8 a second): never over commentary or the game\'s own cues, never every frame',
  types: { sound: 'ExtraCoverSound  With "gameSounds": true (the game\'s sounds) or "sounds" (your own) in feature.json.' },
};
