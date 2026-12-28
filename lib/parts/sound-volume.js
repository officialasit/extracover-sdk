'use strict';

// How loud its own sounds play, chosen each time, and whether any feature's
// own sound is playing.
module.exports = {
  id: 'sound-volume', field: 'soundVolume', from: 'feature', flag: true, tier: 'experimental',
  gives: 'ctx.sound.play(name, { volume = 0.5 }) for your own sounds, and ctx.sound.anyPlaying().',
  check(input, c) { if (input.soundVolume === true && input.sounds === undefined) c.bad(`${c.at}: it is for your own sounds, so it needs "sounds"`); },
  player: null,
  review: 'no sound left too loud beside the game\'s own',
};
