'use strict';

// "trophies": trophies of the feature's own, each a new entry in the Competition
// Designer's trophy row, shown in the game's own trophy celebration. A model
// (.glb) and its colour, normal and material textures (PNGs) in data/. No stock
// trophy changes, and looks only. Proposal: officialasit/extracover-sdk#34 (the
// Extra Cover side is not written yet, so this part is experimental and its names
// may change).
//
// What Extra Cover would do with an entry (its side): build the game's own model
// and textures from the files at install and remove them at uninstall, give the
// trophy a stable id of its own (from the feature's id and the trophy's), add it
// to the trophy row, return its model where the game looks up the trophy prop,
// and keep the stock cutscene of the trophy it is "like" (a changed cutscene can
// hang a match). A saved competition that still names it after the feature is
// gone gets that stock trophy.
const { LABEL_RE, isPlain, short } = require('./base.js');

const MAX = 2;
const NAME_MAX = 24;
const ID_RE = /^[a-z][a-z0-9_]{0,23}$/;
const MAPS = Object.freeze(['colour', 'normal', 'material']);
// a texture's sides: square powers of two
const SIDES = Object.freeze([512, 1024, 2048]);
const LIKE_MAX = 999;
// what the data/ PNG reader may decode for a trophy texture
const LIMITS = Object.freeze({ side: 2048, pixels: 2048 * 2048, allPixels: 2048 * 2048 });
// the files feature.json "trophies" names, as written (not yet checked)
const files = (input) => new Set((Array.isArray(input && input.trophies) ? input.trophies : []).flatMap((t) => (isPlain(t) ? ['model', ...MAPS].map((k) => t[k]) : []))
  .filter((f) => typeof f === 'string'));

module.exports = {
  id: 'trophies', field: 'trophies', from: 'feature', tier: 'experimental',
  MAX, NAME_MAX, ID_RE, MAPS, SIDES, LIKE_MAX, LIMITS, files,
  read(v, c) {
    if (!Array.isArray(v) || !v.length || v.length > MAX) { c.bad(`${c.at}: a list of 1-${MAX} trophies`); return []; }
    const data = c.out.data || {}, ids = new Set(), names = new Set(), out = [];
    v.forEach((t, i) => {
      const at = `${c.at} ${i + 1}`;
      if (!isPlain(t)) { c.bad(`${at}: an object { id, name, like, model, colour, normal, material }`); return; }
      c.only(t, ['id', 'name', 'like', 'model', ...MAPS], at);
      let good = true;
      if (typeof t.id !== 'string' || !ID_RE.test(t.id)) { c.bad(`${at}: id is lowercase letters, digits and _, up to 24, starting with a letter`); good = false; }
      else if (ids.has(t.id)) { c.bad(`${at}: id "${t.id}" is listed twice`); good = false; }
      if (typeof t.name !== 'string' || !t.name.trim() || t.name.length > NAME_MAX || !LABEL_RE.test(t.name)) { c.bad(`${at}: name is what the Competition Designer shows, 1-${NAME_MAX} characters of plain text`); good = false; }
      else if (names.has(t.name.toLowerCase())) { c.bad(`${at}: name "${short(t.name, NAME_MAX)}" is listed twice`); good = false; }
      if (!Number.isInteger(t.like) || t.like < 1 || t.like > LIKE_MAX) { c.bad(`${at}: like is the number of one of the game's own trophies (1-${LIKE_MAX}), whose celebration it keeps`); good = false; }
      if (typeof t.model !== 'string' || !/\.glb$/i.test(t.model) || data[t.model] === undefined) { c.bad(`${at} model: a .glb in data/`); good = false; }
      for (const m of MAPS) if (typeof t[m] !== 'string' || !/\.png$/i.test(t[m]) || data[t[m]] === undefined) { c.bad(`${at} ${m}: a .png in data/`); good = false; }
      if (!good) return;
      ids.add(t.id); names.add(t.name.toLowerCase());
      out.push({ id: t.id, name: t.name, like: t.like, model: t.model, colour: t.colour, normal: t.normal, material: t.material });
    });
    return out;
  },
  sizeOk: (w, h) => SIDES.includes(w) && h === w,
  clash: (a, b) => { const there = new Set((b.trophies || []).map((t) => t.name.toLowerCase())); return (a.trophies || []).filter((t) => there.has(t.name.toLowerCase())).map((t) => t.name); },
  clashes: (list) => `Both add a trophy called ${list.join(', ')}: the Competition Designer lists both under the same name.`,
  says: (r) => `trophies: ${r.trophies.map((t) => `"${t.name}"`).join(', ')}: new trophies`,
  player: "add new trophies to the Competition Designer (looks only; the game's own trophies stay as they are)",
  review: "look at every trophy model and texture: an original design, no real competition's or brand's trophy, logo or name the creator has no right to; like names a stock trophy on purpose",
  schema: { type: 'array', minItems: 1, maxItems: MAX, description: 'New trophies for the Competition Designer, each with its own model (experimental, a proposal).',
    items: { type: 'object', required: ['id', 'name', 'like', 'model', ...MAPS], additionalProperties: false, properties: {
      id: { type: 'string', pattern: ID_RE.source }, name: { type: 'string', minLength: 1, maxLength: NAME_MAX },
      like: { type: 'integer', minimum: 1, maximum: LIKE_MAX, description: 'A stock trophy: its celebration is kept, and a saved competition gets it when the feature is gone.' },
      model: { type: 'string', pattern: '\\.glb$' }, ...Object.fromEntries(MAPS.map((m) => [m, { type: 'string', pattern: '\\.png$' }])) } } },
};
