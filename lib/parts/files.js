'use strict';

module.exports = {
  id: 'files', field: 'files', from: 'feature', flag: true, tier: 'stable',
  gives: 'Gives ctx.files: a folder of the feature\'s own.',
  player: 'keep files in its own folder',
  review: 'nothing personal; copes with any file read back (players can edit or add them)',
  types: { files: 'ExtraCoverFiles  Only with "files": true in feature.json.' },
};
