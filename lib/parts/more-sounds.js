'use strict';

// Room for more of its own sounds than the first 32. A switch the feature sets,
// so an older Extra Cover, which stops at those, asks for an update.
const { LIMITS } = require('./base.js');

module.exports = {
  id: 'more-sounds', adds: ['own-sounds', 'data'], field: 'moreSounds', from: 'feature', flag: true, tier: 'experimental',
  gives: `Up to ${LIMITS.moreSounds} of your own sounds (300 s and ${LIMITS.moreSoundBytes / 1048576} MB together) in place of ${LIMITS.sounds} (60 s and ${LIMITS.soundBytes / 1048576} MB).`,
  check(input, c) { if (input.moreSounds === true && input.sounds === undefined) c.bad(`${c.at}: it is for your own sounds, so it needs "sounds"`); },
  player: null,
  review: 'why it brings so many sounds: every one is still listened to',
};
