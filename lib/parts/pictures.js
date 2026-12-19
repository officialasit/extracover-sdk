'use strict';

module.exports = {
  id: 'pictures', field: 'pictures', from: 'feature', flag: true, tier: 'stable',
  gives: 'Gives ctx.pictures: textures from pixels.',
  player: 'make pictures to show on screen',
  review: 'what it renders or reads back, that it frees what it makes, and that nothing it reads back leaves the game',
  types: { pictures: 'ExtraCoverPictures  Only with "pictures": true in feature.json.' },
};
