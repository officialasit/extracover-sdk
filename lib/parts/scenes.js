'use strict';

// One of the game's own scenes as a ball ends, from this list only: a scene
// played at the wrong moment, or a name the game does not have, can close the
// game. Extra Cover holds which scene each name is and shows it in the step
// where the game shows such scenes itself.
const { shared } = require('./base.js');
const FILES = Object.freeze({ turn: 'rules/generalgameplay/rulestates/fieldingcameo_rulestate.lua', play: 'rules/endofball/endofballcameo_rulestate.lua' });
const NAMES = Object.freeze(['bowler-fired-up', 'bowler-clap', 'bowler-fed-up', 'bowler-shake-off', 'bowler-angry-walk', 'bowler-storm-off',
  'captain-clap', 'captain-angry', 'captain-gesture', 'fielder-clap', 'fielder-angry']);
const heard = (r) => [...(r.moments || []), ...(r.events || [])];

module.exports = {
  id: 'scenes', field: 'scenes', from: 'feature', flag: true, files: () => Object.values(FILES), tier: 'experimental',
  FILES,
  limits: { balls: 6, names: NAMES },
  gives: 'Gives ctx.scene.afterBall(name): one of the game\'s own scenes as the ball ends. Offline features only.',
  check(input, c) { if (input.scenes === true && input.runsIn === 'anywhere') c.bad(`${c.at}: the game's scenes are for offline features only (runsIn "offline"): the other player online would see something else`); },
  // two scenes for one ball: only one can be shown
  clash: (a, b) => shared(heard(a), heard(b)),
  clashes: () => 'Both can choose the scene after the same ball, so you may see only one of them.',
  player: 'choose which of the game\'s own player reactions you see after a ball',
  review: 'when it asks for a scene: it suits what happened, and not after every ball (the host shows it only as a ball ends, never over a wicket, an appeal or a review)',
  types: { scene: `{ afterBall: fun(name: ${NAMES.map((n) => `"${n}"`).join('|')}): (boolean, string?), waiting: (fun(): string?), cancel: fun() }  Only with "scenes": true: one of the game's own scenes as this ball (or the next free one) ends.` },
};
