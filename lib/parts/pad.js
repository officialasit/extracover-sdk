'use strict';

// The D-pad and the sticks. No line of its own for the player ("input" says
// it): it is here so an older Extra Cover asks for an update.
module.exports = {
  id: 'pad', adds: ['input'], tier: 'stable',
  used: (r) => Array.isArray(r.input) && r.input.some((k) => /^(dpad-|[lr]joy-)/.test(k)),
  says: (r) => `D-pad and sticks: ${r.input.filter((k) => /^(dpad-|[lr]joy-)/.test(k)).join(', ')}`,
  player: null,
  review: 'each D-pad direction, stick or trigger it reads: it does not fight the game\'s own use of it (the left stick moves players, the right stick aims shots and spin)',
};
