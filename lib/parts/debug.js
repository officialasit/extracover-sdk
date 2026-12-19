'use strict';

const { GAME } = require('./base.js');

module.exports = {
  id: 'debug', field: 'debug', from: 'feature', flag: true, file: GAME.overlay, tier: 'developer',
  gives: 'Gives ctx.debug: a panel in developer mode.',
  player: 'show a debug panel while developer mode is on',
  review: 'nothing in its debug rows a player should not see (it shows only in developer mode)',
  types: { debug: 'ExtraCoverDebug  Only with "debug": true in feature.json: a panel shown in developer mode.' },
};
