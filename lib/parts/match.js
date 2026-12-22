'use strict';

const { GAME } = require('./base.js');

module.exports = {
  id: 'match', field: 'match', from: 'feature', flag: true, file: GAME.overlay, tier: 'stable',
  gives: 'Gives ctx.match.get(): the score, the target and the players.',
  player: 'read the score and the players in the middle',
  review: 'copes with any value of ctx.match.get() being nil (a game update can move one)',
  types: { match: '{ get: fun(): ExtraCoverMatch|nil }  Only with "match": true: a plain copy of the score and players (nil outside a match).' },
};
