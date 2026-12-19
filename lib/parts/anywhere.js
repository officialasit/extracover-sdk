'use strict';

module.exports = {
  id: 'anywhere', tier: 'experimental',
  used: (r) => r.runsIn === 'anywhere',
  says: () => 'runsIn "anywhere"',
  player: 'also run in online, ranked and co-op matches',
  review: 'runsIn "anywhere": confirm it cannot change play',
};
