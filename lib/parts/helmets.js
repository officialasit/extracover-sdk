'use strict';

// "helmets": helmets of the feature's own, each a new entry in the player and
// team editors' helmet lists, with its own model (.glb) and its colour, normal
// and material textures (PNGs) in data/. No stock helmet changes, and looks only.
// Proposal: officialasit/extracover-sdk#34 (comment "Same need for custom helmet
// models"); the Extra Cover side is not written yet, so this part is experimental
// and its names may change.
//
// What Extra Cover would do with an entry (its side):
// - build the game's own model, its detail levels and its blend shapes file
//   from the .glb at install (the game closes when a helmet without one is
//   picked; it holds the model's own points, so it is made from the model and
//   never brought by a pack), and its textures; remove them at uninstall;
// - give the helmet a stable id of its own (from the feature's id and the
//   helmet's) and add it to the helmet list;
// - never let a saved player lose it to "no helmet". The game keeps only the
//   helmet's number in a saved player, and a number it cannot find becomes 0
//   (the helmet option's default), which with "use the team's helmet" off is no
//   helmet at all. So when the feature is removed, or a helmet "retired", Extra
//   Cover keeps a hidden entry under the same number that wears the stock helmet
//   it is "like"; and before a match, a player whose helmet is 0 with the team's
//   helmet off wears the team's helmet for that match (the save unchanged).
const { LABEL_RE, isPlain, short } = require('./base.js');

const MAX = 6;
const NAME_MAX = 24;
const ID_RE = /^[a-z][a-z0-9_]{0,23}$/;
const MAPS = Object.freeze(['colour', 'normal', 'material']);
const SIDES = Object.freeze([512, 1024, 2048]);
const LIKE_MAX = 9999;
const LIMITS = Object.freeze({ side: 2048, pixels: 2048 * 2048, allPixels: 2048 * 2048 });
// a helmet is worn on every player's head in every match: smaller than a trophy
const MODEL = Object.freeze({ bytes: 3 * 1024 * 1024, vertices: 40000, triangles: 60000, meshes: 4 });
// the files feature.json "helmets" names, as written (not yet checked); a retired helmet brings none
const files = (input) => new Set((Array.isArray(input && input.helmets) ? input.helmets : []).filter((h) => isPlain(h) && h.retired !== true)
  .flatMap((h) => ['model', ...MAPS, 'mask'].map((k) => h[k])).filter((f) => typeof f === 'string'));

module.exports = {
  id: 'helmets', field: 'helmets', from: 'feature', tier: 'experimental',
  MAX, NAME_MAX, ID_RE, MAPS, SIDES, LIKE_MAX, LIMITS, MODEL, files,
  read(v, c) {
    if (!Array.isArray(v) || !v.length || v.length > MAX) { c.bad(`${c.at}: a list of 1-${MAX} helmets (retired ones count)`); return []; }
    const data = c.out.data || {}, ids = new Set(), names = new Set(), out = [];
    const png = (h, k, at) => { if (typeof h[k] !== 'string' || !/\.png$/i.test(h[k]) || data[h[k]] === undefined) { c.bad(`${at} ${k}: a .png in data/`); return false; } return true; };
    v.forEach((h, i) => {
      const at = `${c.at} ${i + 1}`;
      if (!isPlain(h)) { c.bad(`${at}: an object { id, name, like, model, colour, normal, material, teamColours, mask, stickers } or { id, like, retired: true }`); return; }
      let good = true;
      if (typeof h.id !== 'string' || !ID_RE.test(h.id)) { c.bad(`${at}: id is lowercase letters, digits and _, up to 24, starting with a letter`); good = false; }
      else if (ids.has(h.id)) { c.bad(`${at}: id "${h.id}" is listed twice`); good = false; }
      if (!Number.isInteger(h.like) || h.like < 1 || h.like > LIKE_MAX) { c.bad(`${at}: like is the number of one of the game's own helmets (1-${LIKE_MAX}): who still wears this one after it is gone wears that`); good = false; }
      // a helmet taken out of a later version: its id stays, so players who wear it get "like", not no helmet
      if (h.retired !== undefined) {
        c.only(h, ['id', 'like', 'retired'], at);
        if (h.retired !== true) { c.bad(`${at}: retired is true, or left out`); good = false; }
        if (good) { ids.add(h.id); out.push({ id: h.id, like: h.like, retired: true }); }
        return;
      }
      c.only(h, ['id', 'name', 'like', 'model', ...MAPS, 'teamColours', 'mask', 'stickers', 'retired'], at);
      if (typeof h.name !== 'string' || !h.name.trim() || h.name.length > NAME_MAX || !LABEL_RE.test(h.name)) { c.bad(`${at}: name is what the editors show, 1-${NAME_MAX} characters of plain text`); good = false; }
      else if (names.has(h.name.toLowerCase())) { c.bad(`${at}: name "${short(h.name, NAME_MAX)}" is listed twice`); good = false; }
      if (typeof h.model !== 'string' || !/\.glb$/i.test(h.model) || data[h.model] === undefined) { c.bad(`${at} model: a .glb in data/`); good = false; }
      for (const m of MAPS) if (!png(h, m, at)) good = false;
      for (const k of ['teamColours', 'stickers']) if (h[k] !== undefined && typeof h[k] !== 'boolean') { c.bad(`${at}: ${k} is true or false`); good = false; }
      // team colours: the mask says where each of the team's colours goes (red, green, blue: its first, second, third)
      if (h.teamColours === true) { if (!png(h, 'mask', at)) good = false; } else if (h.mask !== undefined) { c.bad(`${at}: a mask is only for "teamColours": true`); good = false; }
      if (!good) return;
      ids.add(h.id); names.add(h.name.toLowerCase());
      out.push({ id: h.id, name: h.name, like: h.like, model: h.model, colour: h.colour, normal: h.normal, material: h.material,
        teamColours: h.teamColours === true, ...(h.teamColours === true ? { mask: h.mask } : {}), stickers: h.stickers === true });
    });
    if (out.length && out.every((h) => h.retired)) c.bad(`${c.at}: every helmet is retired: keep one, or keep the list only while players may still wear them`);
    return out;
  },
  sizeOk: (w, h) => SIDES.includes(w) && h === w,
  clash: (a, b) => { const there = new Set((b.helmets || []).filter((h) => !h.retired).map((h) => h.name.toLowerCase())); return (a.helmets || []).filter((h) => !h.retired && there.has(h.name.toLowerCase())).map((h) => h.name); },
  clashes: (list) => `Both add a helmet called ${list.join(', ')}: the editors list both under the same name.`,
  says: (r) => `helmets: ${r.helmets.filter((h) => !h.retired).map((h) => `"${h.name}"`).join(', ')}: new helmets${r.helmets.some((h) => h.retired) ? ` (${r.helmets.filter((h) => h.retired).length} retired)` : ''}`,
  player: "add new helmets to the player and team editors (looks only; the game's own helmets stay as they are)",
  review: "look at every helmet from all sides on a head: an original design or one the creator has the right to, no maker's logo they have no right to; it sits on the head like the stock helmet it is like; team colours and stickers fall where the mask and stickers switch say",
  schema: { type: 'array', minItems: 1, maxItems: MAX, description: 'New helmets for the player and team editors, each with its own model (experimental, a proposal).',
    items: { type: 'object', required: ['id', 'like'], additionalProperties: false, properties: {
      id: { type: 'string', pattern: ID_RE.source }, name: { type: 'string', minLength: 1, maxLength: NAME_MAX },
      like: { type: 'integer', minimum: 1, maximum: LIKE_MAX, description: 'A stock helmet: who still wears this one after it is gone wears that.' },
      model: { type: 'string', pattern: '\\.glb$' }, ...Object.fromEntries(MAPS.map((m) => [m, { type: 'string', pattern: '\\.png$' }])),
      teamColours: { type: 'boolean', description: 'true: the team\'s colours go where mask says (red, green, blue: first, second, third colour).' },
      mask: { type: 'string', pattern: '\\.png$' }, stickers: { type: 'boolean', description: 'true: the team\'s badge and stickers go on it.' },
      retired: { type: 'boolean', description: 'true: taken out of this version; its id stays so players who wear it get like.' } } } },
};
