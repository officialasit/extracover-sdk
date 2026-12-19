'use strict';

// Who is on the field and where, and the ball: plain copies, read only.
const { GAME } = require('./base.js');

module.exports = {
  id: 'players', field: 'players', from: 'feature', flag: true, file: GAME.overlay, tier: 'experimental',
  gives: 'Gives ctx.players: who is on the field, where they stand, and the ball.',
  player: 'see who is on the field, where they stand and where the ball is',
  review: 'copes with nobody on the field and with any value being nil; what it shows gives no unfair help a player would object to',
  types: { players: '{ get: (fun(): ExtraCoverPlayer[]|nil), find: (fun(role: "striker"|"nonStriker"|"bowler"|"keeper"): ExtraCoverPlayer|nil), ball: (fun(): { at: number[] }|nil) }  Only with "players": true: plain copies of who is on the field and where (nil outside a match).' },
};
