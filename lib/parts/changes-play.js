'use strict';

const { hooksOf } = require('./base.js');
const changes = (r) => hooksOf(r).filter((h) => h.call === 'prefix' || h.call === 'postfix');

module.exports = {
  id: 'changes-play', tier: 'stable',
  used: (r) => changes(r).length > 0,
  says: (r) => changes(r).map((h) => `${h.call} on ${h.target}`).join(', '),
  player: 'change what the game does',
  review: 'prefix/postfix hooks: read every answer they give',
};
