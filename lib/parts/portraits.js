'use strict';

// The players of this match as the game itself draws them: a head and shoulders
// picture of each, in their kit, made while the match runs. Everyone in both
// line-ups, on the field or not. Extra Cover does the drawing.
const { GAME } = require('./base.js');

module.exports = {
  id: 'portraits', field: 'portraits', from: 'feature', flag: true, file: GAME.universe, tier: 'experimental',
  limits: Object.freeze({ width: 256, height: 320, alive: 30 }),
  gives: 'Gives ctx.portraits: 3D portraits of the players in this match. Needs "pictures": true.',
  check(input, c) { if (input.portraits === true && input.pictures !== true) c.bad(`${c.at}: a portrait is one of the feature's pictures, so it needs "pictures": true`); },
  player: 'show portraits of the players in the match',
  review: 'what it shows beside a player\'s face: nothing that mocks or demeans the person',
  types: { portraits: '{ players: (fun(): { id: number, name?: string, side: "home"|"away" }[]|nil), get: (fun(id: number): ExtraCoverPicture|nil, string?), release: fun(portrait: ExtraCoverPicture) }  Only with "portraits": true: a picture of anyone in either line-up, for canvas.image or an image prop once its state is "ready".' },
};
