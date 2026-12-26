'use strict';

// "gloves": new batting glove designs, each its own entry in the player editor's
// glove list, on the shape of one of the game's own gloves. Textures are PNGs in
// data/: colour, normal and material, for each hand. No stock glove changes, and
// looks only. Proposal: officialasit/extracover-sdk#38 (the Extra Cover side is
// not written yet, so this part is experimental and its names may change).
//
// What Extra Cover would do with an entry (its side): give it a stable id of its
// own (from the feature's id and the glove's), add its textures under names of
// its own after every texture the game has (never before one), add the entry to
// the glove list, and dress a player who still wears it after the feature is
// gone in the stock glove it is shaped like.
const { LABEL_RE, isPlain, short } = require('./base.js');

const MAX = 4;
const NAME_MAX = 24;
const ID_RE = /^[a-z][a-z0-9_]{0,23}$/;
const MAPS = Object.freeze(['colour', 'normal', 'material']);
const HANDS = Object.freeze(['left', 'right']);
// a texture's sides: powers of two, square or twice as wide as tall
const SIDES = Object.freeze([256, 512, 1024]);
// the game's own glove shapes are numbered; Extra Cover checks the number is one at install
const SHAPE_MAX = 999;
// what the data/ PNG reader may decode for a glove texture
const LIMITS = Object.freeze({ side: 1024, pixels: 1024 * 1024, allPixels: 1024 * 1024 });

// one hand: { colour, normal, material }, each a .png in data/
function hand(v, at, c, data) {
  if (!isPlain(v)) { c.bad(`${at}: an object { colour, normal, material }, each a .png in data/`); return null; }
  c.only(v, MAPS, at);
  const out = {};
  for (const m of MAPS) {
    const f = v[m];
    if (typeof f !== 'string' || !/\.png$/i.test(f) || data[f] === undefined) c.bad(`${at} ${m}: a .png in data/`);
    else out[m] = f;
  }
  return Object.keys(out).length === MAPS.length ? out : null;
}

module.exports = {
  id: 'gloves', field: 'gloves', from: 'feature', tier: 'experimental',
  MAX, NAME_MAX, ID_RE, MAPS, HANDS, SIDES, SHAPE_MAX, LIMITS,
  read(v, c) {
    if (!Array.isArray(v) || !v.length || v.length > MAX) { c.bad(`${c.at}: a list of 1-${MAX} gloves`); return []; }
    const data = c.out.data || {}, ids = new Set(), names = new Set(), out = [];
    v.forEach((g, i) => {
      const at = `${c.at} ${i + 1}`;
      if (!isPlain(g)) { c.bad(`${at}: an object { id, name, shape, stickers, left, right }`); return; }
      c.only(g, ['id', 'name', 'shape', 'stickers', ...HANDS], at);
      let good = true;
      if (typeof g.id !== 'string' || !ID_RE.test(g.id)) { c.bad(`${at}: id is lowercase letters, digits and _, up to 24, starting with a letter`); good = false; }
      else if (ids.has(g.id)) { c.bad(`${at}: id "${g.id}" is listed twice`); good = false; }
      if (typeof g.name !== 'string' || !g.name.trim() || g.name.length > NAME_MAX || !LABEL_RE.test(g.name)) { c.bad(`${at}: name is what the player editor shows, 1-${NAME_MAX} characters of plain text`); good = false; }
      else if (names.has(g.name.toLowerCase())) { c.bad(`${at}: name "${short(g.name, NAME_MAX)}" is listed twice`); good = false; }
      if (!Number.isInteger(g.shape) || g.shape < 1 || g.shape > SHAPE_MAX) { c.bad(`${at}: shape is the number of one of the game's own gloves (1-${SHAPE_MAX}), whose model it wears`); good = false; }
      if (g.stickers !== undefined && typeof g.stickers !== 'boolean') { c.bad(`${at}: stickers is true or false`); good = false; }
      const hands = HANDS.map((h) => hand(g[h], `${at} ${h}`, c, data));
      if (hands.includes(null)) good = false;
      if (!good) return;
      ids.add(g.id); names.add(g.name.toLowerCase());
      out.push({ id: g.id, name: g.name, shape: g.shape, stickers: g.stickers === true, left: hands[0], right: hands[1] });
    });
    return out;
  },
  // Its textures are decoded by check (the data/ PNG reader) and held to SIDES here.
  textures: (r) => [...new Set((r.gloves || []).flatMap((g) => HANDS.flatMap((h) => MAPS.map((m) => g[h][m]))))],
  sizeOk: (w, h) => SIDES.includes(w) && (h === w || h * 2 === w),
  // two features with gloves of the same name: the editor would list both
  clash: (a, b) => { const there = new Set((b.gloves || []).map((g) => g.name.toLowerCase())); return (a.gloves || []).filter((g) => there.has(g.name.toLowerCase())).map((g) => g.name); },
  clashes: (list) => `Both add a glove called ${list.join(', ')}: the player editor lists both under the same name.`,
  says: (r) => `gloves: ${r.gloves.map((g) => `"${g.name}"`).join(', ')}: new batting gloves`,
  player: "add new batting gloves to the player editor (looks only; the game's own gloves stay as they are)",
  review: "look at every texture on both hands: no real brand's marks or logos the creator has no right to, nothing offensive; the shape is a stock glove and the stickers switch is set on purpose",
  schema: { type: 'array', minItems: 1, maxItems: MAX, description: 'New batting gloves for the player editor, each on the shape of one of the game\'s own gloves (experimental, a proposal).',
    items: { type: 'object', required: ['id', 'name', 'shape', ...HANDS], additionalProperties: false, properties: {
      id: { type: 'string', pattern: ID_RE.source }, name: { type: 'string', minLength: 1, maxLength: NAME_MAX },
      shape: { type: 'integer', minimum: 1, maximum: SHAPE_MAX }, stickers: { type: 'boolean', description: 'true: the game\'s own stickers go on it too (default false).' },
      ...Object.fromEntries(HANDS.map((h) => [h, { type: 'object', required: [...MAPS], additionalProperties: false, properties: Object.fromEntries(MAPS.map((m) => [m, { type: 'string', pattern: '\\.png$' }])) }])) } } },
};
