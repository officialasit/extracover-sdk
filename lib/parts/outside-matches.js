'use strict';

const { hooksOf, linesOf } = require('./base.js');

module.exports = {
  id: 'outside-matches', tier: 'experimental',
  used: (r) => [...hooksOf(r), ...linesOf(r)].some((h) => h.runsIn === 'anywhere'),
  says: () => 'hooks that run outside matches',
  player: 'run in menus, while a match is set up, and in online, ranked and co-op matches',
  review: 'each hook marked runsIn "anywhere" runs in every mode: confirm it checks ctx.offline before changing play, and changes nothing in online, ranked or co-op matches',
};
