'use strict';

// Edits to the game's own screens (ui.json), read and applied by ui.js.
module.exports = {
  id: 'ui', field: 'ui', from: 'ui', tier: 'stable',
  says: (r) => `ui.json: ${r.ui.length} UI edit(s) in ${[...new Set(r.ui.map((e) => e.file))].join(', ')}`,
  player: "change the game's interface",
  review: "read every UI edit's text: it only changes how a screen looks, shows no game data it should not, and keeps the screen readable",
};
