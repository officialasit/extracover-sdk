'use strict';

// "menu": "Title" adds a page with the feature's controls to the game's Pause >
// Settings. Numbers, switches and choices; text and colours stay in Extra Cover.
const { GAME, LABEL_RE } = require('./base.js');
const TITLE_MAX = 24;
const KINDS = Object.freeze(['number', 'toggle', 'choice']);

module.exports = {
  id: 'menu', field: 'menu', from: 'feature', file: GAME.pauseMenu, tier: 'stable',
  TITLE_MAX, KINDS,
  used: (r) => typeof r.menu === 'string',
  read(v, c) {
    if (typeof v !== 'string' || !v.trim() || v.length > TITLE_MAX || !LABEL_RE.test(v)) c.bad(`${c.at}: the page's title, 1-${TITLE_MAX} characters of plain text`);
    if (!Object.values(c.out.controls || {}).some((x) => KINDS.includes(x.kind))) c.bad(`${c.at}: the page shows your controls: add a number, switch or choice to "controls"`);
    return v;
  },
  says: (r) => `menu: a "${r.menu}" page in the pause menu with its controls`,
  player: "add a page with its settings to the game's pause menu",
  review: 'onSettings copes with a change at any moment of a match, not only between matches',
  schema: { type: 'string', minLength: 1, maxLength: TITLE_MAX, description: 'The title of a page with your controls in the game\'s Pause > Settings.' },
};
