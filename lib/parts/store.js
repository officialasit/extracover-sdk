'use strict';

module.exports = {
  id: 'store', field: 'store', from: 'feature', flag: true, tier: 'stable',
  gives: 'Gives ctx.store: a few values kept between sessions.',
  player: 'remember a few values between sessions',
  review: 'nothing personal; copes with any value read back (a player can edit the file)',
  types: { store: 'ExtraCoverStore  Only with "store": true in feature.json.' },
};
