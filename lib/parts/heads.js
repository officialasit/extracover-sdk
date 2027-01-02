'use strict';

// Its own players' heads: name → { like, what differs from it, who wears it }.
// Extra Cover shows each on those players in place of theirs: offline, in
// matches and menus, and in friendly online matches, on the player's own screen. Hair, beard, caps and helmet are the ones that go with the head it is
// like; hair and beard can also be those of other heads of the game (WORN) or a
// shape of its own, and the colours are the head's own when it gives them (LOOK).
const { LIMITS, GAME, RESERVED, isPlain, short } = require('./base.js');
const NAME_RE = /^[a-z][a-z0-9_]{0,23}$/;
// one of the game's heads, by the name of its files
const LIKE_RE = /^[A-Za-z0-9_]{1,60}$/;
const PERSON_RE = /^[\p{L}][\p{L}\p{M} .'’-]{0,59}$/u;
const FILES = Object.freeze({ shape: '.head', colour: '.png', normal: '.png', material: '.png' });
// hair and beard from another of the game's heads: field → which of a head's things it is. false: none
const WORN = Object.freeze({ hair: 'hairTop', sides: 'hairSide', moustache: 'moustache', chin: 'chinhair', sideburns: 'sideburns' });
// the game's own numbers for a player's look that a head can bring with it
const LOOK = Object.freeze(['hairTexture_cap', 'hairColour1', 'hairColour2', 'hairTipsOption', 'beardColour1', 'beardColour2', 'beardTipsOption', 'beardShadow_type', 'eyeTexture', 'skinTexture']);
// a part of the hair or beard as { like, shape, cap, style }: shape and cap (what shows under one) are its own, style the
// game's number for the cut, whose strands it is drawn with. Only hair has something for under a cap
const HAIR_FILES = Object.freeze(['shape', 'cap']);
const capped = (k) => k === 'hair' || k === 'sides';
// one of the game's hairstyles in place of a head's: the player editor's
const isStyle = (name) => /_(male|female)$/i.test(String(name));
const hairFiles = (v) => Object.keys(WORN).filter((k) => isPlain(v[k])).flatMap((k) => HAIR_FILES.filter((f) => v[k][f] !== undefined).map((f) => ({ part: k, kind: f, file: v[k][f] })));
const filesOf = (v) => (isPlain(v) ? [...Object.keys(FILES).filter((k) => v[k] !== undefined).map((k) => v[k]), ...hairFiles(v).map((x) => x.file)] : []);
/** What a head wears there: { like, shape, cap, style }, or false for none. like: undefined when it is the head's own. */
function partOf(h, k) {
  const v = h[k];
  // the sides go with the top, when that is a head's and not one of the game's hairstyles
  if (v === undefined) { const top = k === 'sides' && h.hair !== undefined ? partOf(h, 'hair') : {}; return top && { like: isStyle(top.like) ? undefined : top.like }; }
  return v === false ? false : isPlain(v) ? v : { like: v };
}
// a name as two are compared: capitals A-Z do not matter
const person = (s) => s.replace(/[A-Z]/g, (c) => c.toLowerCase());
const worn = (r) => Object.values(r.heads).flatMap((h) => [...(h.wornBy || []).map(person), ...(h.insteadOf ? [h.insteadOf] : [])]);
// what the game adds to a head's name for more of its hair: no other head may be called that
const HAIR = /^(_side)?(_gear[abc])?$/;
// a feature that names the heads' own game file, with no hooks, has nothing but heads
const WITH = ['heads', 'data'];

const wornSchema = (k, description) => ({
  type: ['string', 'boolean', 'object'], additionalProperties: false, minProperties: 1,
  properties: {
    like: { type: 'string', pattern: LIKE_RE.source, description: `The game's head${capped(k) ? ' or hairstyle' : ''} it starts from. Left out: the one the head is like.` },
    shape: { type: 'string', pattern: '\\.hair$', description: 'Its shape, from ec-feature head hair. It is not fitted again: it stays where you put it.' },
    ...(capped(k) ? { cap: { type: 'string', pattern: '\\.hair$', description: 'The shape of what shows under a cap or a helmet. Left out: worked out from "shape".' } } : {}),
    style: { type: 'integer', minimum: 1, maximum: 65535, description: 'The game\'s number for the cut, for its strands and how it swings. Left out: that of "like".' },
  },
  description,
});

module.exports = {
  id: 'heads', adds: ['data'], field: 'heads', from: 'feature', tier: 'experimental',
  files: () => [GAME.heads],
  FILES, WORN, LOOK, LIKE_RE, filesOf, hairFiles, partOf, isStyle, capped, person,
  read(v, c) {
    if (!isPlain(v) || !Object.keys(v).length || Object.keys(v).length > LIMITS.heads) { c.bad(`${c.at}: 1-${LIMITS.heads} heads, name → { "like", "shape", "colour", "wornBy" }`); return {}; }
    const out = {}, data = c.out.data || {}, taken = new Set(), names = Object.keys(v);
    for (const a of names) for (const b of names) if (a !== b && b.startsWith(a) && HAIR.test(b.slice(a.length))) c.bad(`${c.at}: "${short(b, 24)}" is the name the game gives hair of "${short(a, 24)}": call one of them something else`);
    for (const [name, h] of Object.entries(v)) {
      const at = `${c.at}: ${short(name, 24)}`, bad = (text) => c.bad(`${at}: ${text}`);
      if (!NAME_RE.test(name) || RESERVED.has(name)) { c.bad(`${c.at}: "${short(name, 24)}": a name is 1-24 of a-z, 0-9 and _, starting with a letter (not a Lua word)`); continue; }
      if (!isPlain(h)) { bad('an object: { "like", "shape", "colour", "wornBy" }'); continue; }
      c.only(h, ['like', ...Object.keys(FILES), ...Object.keys(WORN), 'look', 'wornBy', 'insteadOf'], at);
      const o = {};
      if (typeof h.like !== 'string' || !LIKE_RE.test(h.like)) bad('like is the game\'s head it is made from, by its name');
      else o.like = h.like;
      for (const [k, ext] of Object.entries(FILES)) {
        if (h[k] === undefined) continue;
        if (typeof h[k] !== 'string' || !h[k].endsWith(ext) || data[h[k]] === undefined) bad(`${k} must name a ${ext} in data/`);
        else o[k] = h[k];
      }
      for (const k of Object.keys(WORN)) {
        if (h[k] === undefined) continue;
        if (isPlain(h[k])) {
          const w = h[k], p = {};
          c.only(w, ['like', 'shape', ...(capped(k) ? ['cap'] : []), 'style'], `${at}: ${k}`);
          if (w.like !== undefined) { if (typeof w.like !== 'string' || !LIKE_RE.test(w.like)) bad(`${k}.like is one of the game's heads or hairstyles, by its name`); else p.like = w.like; }
          for (const f of HAIR_FILES) {
            if (w[f] === undefined || (f === 'cap' && !capped(k))) continue;
            if (typeof w[f] !== 'string' || !w[f].endsWith('.hair') || data[w[f]] === undefined) bad(`${k}.${f} must name a .hair in data/`);
            else p[f] = w[f];
          }
          if (w.style !== undefined) { if (!Number.isInteger(w.style) || w.style < 1 || w.style > 65535) bad(`${k}.style is the game's number for the cut, 1-65535`); else p.style = w.style; }
          if (!Object.keys(w).length) bad(`${k} is { "like", "shape", "style" }, at least one of them`);
          if (w.cap !== undefined && w.shape === undefined) bad(`${k}.cap goes with a shape`);
          if (isStyle(p.like) && !capped(k)) bad(`${k}.like: the game has no such hairstyles for a beard: name a head`);
          o[k] = p;
        } else if (h[k] !== false && (typeof h[k] !== 'string' || !LIKE_RE.test(h[k]))) bad(`${k} is one of the game's heads, by its name, or false for none`);
        else o[k] = h[k];
        if (isStyle(partOf(o, k).like) && !partOf(o, k).shape) bad(`${k}: a hairstyle of the game's needs a shape of yours to sit on a head`);
        if (k === 'sides' && isStyle(partOf(o, k).like) && !/^side_/i.test(partOf(o, k).like)) bad('sides: that hairstyle is not one for the sides: their names begin with side_');
      }
      if (h.look !== undefined) {
        if (!isPlain(h.look) || !Object.keys(h.look).length) bad('look is { "hairColour1": 14, … }, the game\'s own numbers');
        else {
          c.only(h.look, LOOK, `${at}: look`);
          o.look = {};
          for (const k of LOOK) {
            if (h.look[k] === undefined) continue;
            if (!Number.isInteger(h.look[k]) || h.look[k] < 0 || h.look[k] > 65535) bad(`look.${k} is one of the game's numbers, 0-65535`);
            else o.look[k] = h.look[k];
          }
        }
      }
      if (!filesOf(h).length && !Object.keys(WORN).some((k) => h[k] !== undefined) && h.look === undefined) bad(`give it at least one of ${[...Object.keys(FILES), ...Object.keys(WORN), 'look'].join(', ')}`);
      if (h.wornBy !== undefined) {
        if (!Array.isArray(h.wornBy) || !h.wornBy.length || h.wornBy.length > LIMITS.headPlayers || !h.wornBy.every((p) => typeof p === 'string' && PERSON_RE.test(p))) bad(`wornBy is a list of 1-${LIMITS.headPlayers} players, first name then last name as the game shows them`);
        else o.wornBy = [...h.wornBy];
      }
      if (h.insteadOf !== undefined) {
        if (typeof h.insteadOf !== 'string' || !LIKE_RE.test(h.insteadOf)) bad('insteadOf is one of the game\'s heads, by its name');
        else o.insteadOf = h.insteadOf;
      }
      if (h.wornBy === undefined && h.insteadOf === undefined) bad('say who wears it: wornBy (players\' names) or insteadOf (one of the game\'s heads)');
      for (const w of worn({ heads: { x: o } })) { if (taken.has(w)) bad(`${short(w, 40)} is given two heads`); taken.add(w); }
      out[name] = o;
    }
    return out;
  },
  check(input, c) {
    if (input.file !== GAME.heads || (input.hooks || []).length || (input.lines || []).length) return;
    const others = [...Object.keys(c.out).filter((k) => !WITH.includes(k)), ...(input.alsoFiles ? ['alsoFiles'] : [])];
    if (others.length) c.bad(`${c.at}: ${GAME.heads} with no hooks is for a feature of heads only (this one also has ${others.join(', ')}): name the game file your hooks are in`);
  },
  says: (r) => `its own heads: ${Object.entries(r.heads).map(([n, h]) => `${n} (${[...(h.wornBy || []), ...(h.insteadOf ? [`in place of ${h.insteadOf}`] : [])].join(', ')})`).join('; ')}`,
  clash: (a, b) => { const there = new Set(worn(b).map(person)); return worn(a).filter((x) => there.has(person(x))); },
  clashes: (list) => `Both give ${list.slice(0, 3).join(' and ')} another head, so only one of them shows.`,
  player: 'show its own heads on the players it names: offline, and in friendly online matches on your own screen only',
  review: 'open every picture and shape: the author\'s own work or shared with leave, not taken from another game, nothing that mocks or demeans the person it shows',
  schema: {
    type: 'object', minProperties: 1, maxProperties: LIMITS.heads, propertyNames: { pattern: NAME_RE.source },
    additionalProperties: {
      type: 'object', additionalProperties: false, required: ['like'], anyOf: [{ required: ['wornBy'] }, { required: ['insteadOf'] }],
      properties: {
        like: { type: 'string', pattern: LIKE_RE.source, description: 'The game\'s head it is made from, by the name of its files. Hair, beard, caps and helmet are this head\'s unless you name another.' },
        shape: { type: 'string', pattern: '\\.head$', description: 'Its shape, from ec-feature head shape.' },
        colour: { type: 'string', pattern: '\\.png$', description: 'The skin, up to 2048 pixels a side, on the game\'s own head layout.' },
        normal: { type: 'string', pattern: '\\.png$', description: 'Its normal map.' },
        material: { type: 'string', pattern: '\\.png$', description: 'Its material picture, in the game\'s own channels.' },
        hair: wornSchema('hair', 'Another of the game\'s heads, by its name: this one gets the top of its hair, fitted. false: none. Or an object, for a shape of your own.'),
        sides: wornSchema('sides', 'The same for the sides of the hair. Left out: those that go with "hair".'),
        moustache: wornSchema('moustache', 'The same for the moustache.'),
        chin: wornSchema('chin', 'The same for the beard on the chin.'),
        sideburns: wornSchema('sideburns', 'The same for the sideburns.'),
        look: { type: 'object', additionalProperties: false, minProperties: 1, properties: Object.fromEntries(LOOK.map((k) => [k, { type: 'integer', minimum: 0, maximum: 65535 }])), description: 'Colours and the like, in the game\'s own numbers. Left out: the player\'s own.' },
        wornBy: { type: 'array', minItems: 1, maxItems: LIMITS.headPlayers, items: { type: 'string' }, description: 'Players by first and last name, as the game shows them.' },
        insteadOf: { type: 'string', pattern: LIKE_RE.source, description: 'One of the game\'s heads: every player who has it gets this one.' },
      },
    },
    description: 'Its own players\' heads: name → { "like", "shape", "colour", "normal", "material", "hair", "sides", "moustache", "chin", "sideburns", "look", "wornBy", "insteadOf" }. They show in offline matches and menus (the player and team managers too) and in friendly online matches, on the player\'s own screen only; never in quick or ranked matches, leagues or Pro Team, whatever "runsIn" says.',
  },
};
