'use strict';

// Its own pictures, in the game's own format: name → a .png in data/. Extra
// Cover turns each into a texture file on the player's PC, as a new file: none
// of the game's own pictures change. The game loads one only while it is shown,
// so there is room for many more, and larger, than ctx.data.image and ctx.pictures.
const { LIMITS, RESERVED, isPlain, short } = require('./base.js');
const NAME_RE = /^[a-z][a-z0-9_]{0,23}$/;
// where one is in the game: Extra Cover's own folder, one for each feature
const gamePath = (id, name) => `ectextures/${id}/${name}.texture`;

module.exports = {
  id: 'textures', adds: ['data'], field: 'textures', from: 'feature', tier: 'experimental',
  NAME_RE, gamePath,
  read(v, c) {
    if (!isPlain(v) || !Object.keys(v).length || Object.keys(v).length > LIMITS.textures) { c.bad(`${c.at}: 1-${LIMITS.textures} pictures, name → a .png in data/`); return {}; }
    const out = {}, data = c.out.data || {};
    for (const [name, file] of Object.entries(v)) {
      if (!NAME_RE.test(name) || RESERVED.has(name)) c.bad(`${c.at}: "${short(name, 24)}": a name is 1-24 of a-z, 0-9 and _, starting with a letter (not a Lua word)`);
      else if (typeof file !== 'string' || !/\.png$/.test(file) || data[file] === undefined) c.bad(`${c.at}: ${name} must name a .png in data/`);
      else out[name] = file;
    }
    return out;
  },
  says: (r) => { const n = Object.keys(r.textures); return `its own pictures: ${n.slice(0, 12).join(', ')}${n.length > 12 ? ` and ${n.length - 12} more` : ''}`; },
  player: 'show its own pictures',
  review: 'open every picture: the author\'s own work or free to use, no real sponsor, club badge or photo of a player without leave, nothing that passes for the game\'s own screens or adverts',
  schema: { type: 'object', minProperties: 1, maxProperties: LIMITS.textures, propertyNames: { pattern: NAME_RE.source }, additionalProperties: { type: 'string', pattern: '\\.png$' },
    description: 'Your own pictures: name → a .png in data/ (up to 1024 pixels a side), for canvas.image("name", ...) with "overlayImages": true.' },
  types: { textures: '{ path: fun(name: string): (string?, string?) }  Only with "textures": the game path of one of them, for a hook that answers which picture the game loads.' },
};
