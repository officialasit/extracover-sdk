'use strict';

const { hooksOf, placed, shared } = require('./base.js');
const changes = (r) => hooksOf(r).filter((h) => h.call === 'prefix' || h.call === 'postfix');

module.exports = {
  id: 'changes-play', tier: 'stable',
  used: (r) => changes(r).length > 0,
  says: (r) => changes(r).map((h) => `${h.call} on ${h.target}`).join(', '),
  player: 'change what the game does',
  review: 'prefix/postfix hooks: read every answer they give',
  // two of one kind on one function: the first to answer hides the other
  clash: (a, b) => ['prefix', 'postfix'].flatMap((call) => { const at = (r) => placed(r, 'hooks', (h) => `${h.call}|${h.target}`).filter((k) => k.split('|')[1] === call); return shared(at(a), at(b)); }).map((k) => k.split('|')[2]),
  clashes: () => 'Both change the same moment in the game, so one can hide what the other does.',
};
