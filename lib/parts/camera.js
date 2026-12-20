'use strict';

// A short camera shot while the ball is dead. Metres from the pitch's middle,
// y up; degrees; seconds.
const { GAME, shared } = require('./base.js');
const heard = (r) => [...(r.moments || []), ...(r.events || [])];

module.exports = {
  id: 'camera', field: 'camera', from: 'feature', flag: true, file: GAME.universe, tier: 'stable',
  limits: { side: 250, low: 0.3, high: 120, fovMin: 5, fovMax: 90, secondsMin: 0.5, secondsMax: 10 },
  gives: 'Gives ctx.camera.shot{...}: a short shot while the ball is dead.',
  // two shots for one moment: only one can be on screen
  clash: (a, b) => shared(heard(a), heard(b)),
  clashes: () => 'Both can move the camera after the same moment, so you may see only one of the shots.',
  player: 'move the camera for a few seconds between balls',
  review: 'each shot: short, off the players and stands, never in place of a scene the game is showing (the host allows it only while the ball is dead)',
  types: { camera: '{ shot: fun(shot: { at: number[], look: number[], fov?: number, seconds: number, to?: { at?: number[], look?: number[], fov?: number } }): (boolean, string?), stop: fun(), active: (fun(): boolean), free: (fun(): boolean) }  Only with "camera": true: a short shot while the ball is dead. Metres, the middle of the pitch at 0, y up.' },
};
