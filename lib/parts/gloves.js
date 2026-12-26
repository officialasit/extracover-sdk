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
// the glove list, and never let a saved player lose it to "no gloves". The game
// keeps only the glove's number in a saved player, and a number it cannot find
// becomes 0 (the option's default), which with "use the team's gloves" off is no
// gloves at all. So when the feature is removed, or a glove "retired", Extra
// Cover keeps a hidden entry under the same number that wears the stock glove it
// is shaped like; and before a match, a player whose gloves are 0 with the
// team's gloves off wears the team's gloves for that match (the save unchanged).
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
      if (!isPlain(g)) { c.bad(`${at}: an object { id, name, shape, stickers, left, right } or { id, shape, retired: true }`); return; }
      let good = true;
      if (typeof g.id !== 'string' || !ID_RE.test(g.id)) { c.bad(`${at}: id is lowercase letters, digits and _, up to 24, starting with a letter`); good = false; }
      else if (ids.has(g.id)) { c.bad(`${at}: id "${g.id}" is listed twice`); good = false; }
      // a glove taken out of a later version: its id stays, so players who wear it get its shape, not no gloves
      if (g.retired !== undefined) {
        c.only(g, ['id', 'shape', 'retired'], at);
        if (g.retired !== true) { c.bad(`${at}: retired is true, or left out`); good = false; }
        if (!Number.isInteger(g.shape) || g.shape < 1 || g.shape > SHAPE_MAX) { c.bad(`${at}: shape is the number of one of the game's own gloves (1-${SHAPE_MAX}): who still wears this one wears that`); good = false; }
        if (good) { ids.add(g.id); out.push({ id: g.id, shape: g.shape, retired: true }); }
        return;
      }
      c.only(g, ['id', 'name', 'shape', 'stickers', ...HANDS], at);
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
    if (out.length && out.every((g) => g.retired)) c.bad(`${c.at}: every glove is retired: keep one, or keep the list only while players may still wear them`);
    return out;
  },
  // Its textures are decoded by check (the data/ PNG reader) and held to SIDES here.
  textures: (r) => [...new Set((r.gloves || []).filter((g) => !g.retired).flatMap((g) => HANDS.flatMap((h) => MAPS.map((m) => g[h][m]))))],
  sizeOk: (w, h) => SIDES.includes(w) && (h === w || h * 2 === w),
  // two features with gloves of the same name: the editor would list both
  clash: (a, b) => { const there = new Set((b.gloves || []).filter((g) => !g.retired).map((g) => g.name.toLowerCase())); return (a.gloves || []).filter((g) => !g.retired && there.has(g.name.toLowerCase())).map((g) => g.name); },
  clashes: (list) => `Both add a glove called ${list.join(', ')}: the player editor lists both under the same name.`,
  says: (r) => `gloves: ${r.gloves.filter((g) => !g.retired).map((g) => `"${g.name}"`).join(', ')}: new batting gloves${r.gloves.some((g) => g.retired) ? ` (${r.gloves.filter((g) => g.retired).length} retired)` : ''}`,
  player: "add new batting gloves to the player editor (looks only; the game's own gloves stay as they are)",
  review: "look at every texture on both hands: no real brand's marks or logos the creator has no right to, nothing offensive; the shape is a stock glove and the stickers switch is set on purpose",
  schema: { type: 'array', minItems: 1, maxItems: MAX, description: 'New batting gloves for the player editor, each on the shape of one of the game\'s own gloves (experimental, a proposal).',
    items: { type: 'object', required: ['id', 'shape'], additionalProperties: false, properties: {
      retired: { type: 'boolean', description: 'true: taken out of this version; its id stays so players who wear it get the stock glove shape.' },
      id: { type: 'string', pattern: ID_RE.source }, name: { type: 'string', minLength: 1, maxLength: NAME_MAX },
      shape: { type: 'integer', minimum: 1, maximum: SHAPE_MAX }, stickers: { type: 'boolean', description: 'true: the game\'s own stickers go on it too (default false).' },
      ...Object.fromEntries(HANDS.map((h) => [h, { type: 'object', required: [...MAPS], additionalProperties: false, properties: Object.fromEntries(MAPS.map((m) => [m, { type: 'string', pattern: '\\.png$' }])) }])) } } },
};
