'use strict';

// Cricket moments by name: onMoment(name, info). Extra Cover maps each to the
// game's own events and keeps that map up to date, so a feature needs no change
// when a game update renames one. info says what happened, as plain numbers,
// words and booleans (INFO): never a game object, so there is none to keep.
const { GAME, names } = require('./base.js');
const MOMENTS = Object.freeze({
  toss: 'the toss is decided',
  innings: 'an innings starts',
  ball: 'a ball starts (the bowler at the mark)',
  release: 'the bowler lets the ball go',
  shot: 'the batter plays at the ball, and hits it or misses',
  noBall: 'a no-ball',
  wide: 'a wide',
  appeal: 'an appeal',
  boundary: 'the ball crosses the rope (four or six)',
  wicket: 'a wicket falls',
  ballDead: 'the ball is dead',
  over: 'an over is completed',
  newBatter: 'a new batter comes in',
  bowlerChange: 'the bowler changes',
  replay: 'the game queues a replay',
  matchEnd: 'the match ends',
});
const NAMES = Object.freeze(Object.keys(MOMENTS));
// What info holds at each moment: [Lua type, what it is]. A moment not here
// brings an empty table. Any value can be nil (a game update can move one).
const text = (what) => ['string', what], yes = (what) => ['boolean', what], number = (what) => ['number', what];
const INFO = Object.freeze({
  innings: { innings: number('the innings that starts (1, 2, ...)'), battingTeam: text('the team that bats') },
  ball: { batter: text('the batter on strike'), bowler: text('the bowler') },
  release: {
    bowler: text('the bowler'),
    speed: number('km/h, as the score bar shows it'),
    kind: ['"pace"|"spin"', 'pace or spin'],
    delivery: ['"standard"|"outSwing"|"inSwing"|"offCutter"|"legCutter"|"offBreak"|"legBreak"|"doosra"|"googly"|"armBall"|"slider"|"topSpin"', 'what the bowler chose to bowl'],
    length: ['"short"|"good"|"full"|"veryFull"', 'the length the bowler aimed for'],
    slower: yes('a slower ball'),
    effort: yes('an effort ball'),
  },
  shot: {
    contact: yes('the bat met the ball; false for a play and a miss'),
    timing: ['"earlyMiss"|"early"|"ideal"|"good"|"ok"|"late"|"lateMiss"', "the game's own word for the timing"],
    edge: ['"inside"|"outside"', 'which edge took it; nil for none'],
    thinEdge: yes('a thin edge'),
    fullToss: yes('the ball did not bounce first'),
    batter: text('the batter'),
  },
  noBall: { bowler: text('the bowler') },
  wide: { bowler: text('the bowler') },
  boundary: { runs: ['4|6', 'four or six'], six: yes('a six'), batter: text('the batter on strike') },
  wicket: {
    how: ['"bowled"|"caught"|"lbw"|"stumped"|"runOut"|"retired"|"retiredHurt"', 'how the batter got out'],
    batter: text('who is out'),
    bowler: text('the bowler, when the wicket is theirs (not a run out)'),
  },
  over: { bowler: text('who bowled it'), overs: number('overs completed this innings') },
  bowlerChange: { bowler: text('the new bowler') },
  matchEnd: { draw: yes('nobody won'), winner: text('the winning team; nil for a draw') },
});

module.exports = {
  id: 'moments', field: 'moments', from: 'hooks', file: GAME.events, tier: 'stable',
  MOMENTS, NAMES, INFO,
  read: (v, c) => names(v, c, { max: NAMES.length, what: 'moment names', each: 'moment', ok: (m) => NAMES.includes(m), no: `is not a moment (${NAMES.join(', ')})` }),
  says: (r) => `moments: ${r.moments.join(', ')}`,
  player: 'hear match moments (deliveries, boundaries, wickets)',
  review: 'what it does at each moment is plain to the player, and it copes with any value of info being nil (it gets plain values, never a game object, so it can keep none)',
  schema: { type: 'array', minItems: 1, maxItems: NAMES.length, uniqueItems: true, items: { enum: [...NAMES] } },
};
