'use strict';

// "page": true gives drawPage(canvas, page, dt): a full page of the feature's own
// while the game shows its scorecard or innings report, with caps of its own,
// higher than the overlay's. Answering true hides the game's own page for that
// frame. Proposal: officialasit/extracover-sdk#39 (the Extra Cover side is not
// written yet, so this part is experimental and its names may change).
const { GAME } = require('./base.js');

const CAPS = Object.freeze({ boxes: 400, texts: 200, images: 16 });
// what page.screen may be
const SCREENS = Object.freeze(['scorecard', 'inningsReport']);

module.exports = {
  CAPS, SCREENS,
  id: 'page', field: 'page', from: 'feature', flag: true, file: GAME.page, tier: 'experimental',
  gives: `drawPage(canvas, page, dt) while the game shows its scorecard or innings report (${CAPS.boxes} boxes, ${CAPS.texts} lines of text, ${CAPS.images} pictures); answering true hides the game's own page.`,
  player: "draw its own scorecard pages in place of the game's",
  review: "shows the same numbers as the game's page (taken from ctx.match or the game's own results), hides the game's page only while its own is drawn, and keeps no canvas after drawPage()",
};
