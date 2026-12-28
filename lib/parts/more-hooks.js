'use strict';

// More than the first 12 game files or 16 line hooks. No line of its own for
// the player ("lines" and the hooks say it): it is here so an older Extra
// Cover, which stops at those, asks for an update.
const { linesOf } = require('./base.js');
const files = (r) => 1 + (r.alsoFiles || []).length;
const FIRST = Object.freeze({ files: 12, lines: 16 });

module.exports = {
  id: 'more-hooks', adds: ['lines'], tier: 'experimental',
  used: (r) => files(r) > FIRST.files || linesOf(r).length > FIRST.lines,
  says: (r) => `${files(r)} game files, ${linesOf(r).length} line hooks`,
  player: null,
  review: 'why it hooks so much of the game: every file and line hook is still one the mod\'s description explains',
};
