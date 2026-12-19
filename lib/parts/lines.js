'use strict';

const { linesOf, placed, shared } = require('./base.js');

module.exports = {
  id: 'lines', tier: 'stable',
  used: (r) => linesOf(r).length > 0,
  says: (r) => `line hooks (${linesOf(r).map((l) => l.event).join(', ')})`,
  clash: (a, b) => { const at = (r) => placed(r, 'lines', (l) => l.at.trim()); return shared(at(a), at(b)).map((k) => k.slice(k.indexOf('|') + 1)); },
  clashes: () => 'Both change the same line of the game, so one can undo what the other does.',
  player: 'change what the game does inside its functions',
  review: 'every line hook: the locals it gets, every answer M.line gives, and each canReturn (it ends the game function early)',
};
