'use strict';

const { linesOf } = require('./base.js');

module.exports = {
  id: 'lines', tier: 'stable',
  used: (r) => linesOf(r).length > 0,
  says: (r) => `line hooks (${linesOf(r).map((l) => l.event).join(', ')})`,
  player: 'change what the game does inside its functions',
  review: 'every line hook: the locals it gets, every answer M.line gives, and each canReturn (it ends the game function early)',
};
