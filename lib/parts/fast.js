'use strict';

// Keeps the code compiled by the JIT, where Extra Cover's time limit cannot
// stop a runaway loop: the review checks every loop instead.
module.exports = {
  id: 'fast', field: 'fast', from: 'feature', flag: true, tier: 'experimental',
  gives: 'Keep the JIT: only for bounded heavy loops.',
  player: 'run its code at full speed',
  review: 'every loop is bounded and no call can run long: Extra Cover cannot stop a runaway loop in code the JIT compiles',
};
