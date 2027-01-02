'use strict';

// The parts of the SDK: everything a feature can opt into, one file each.
//
// A part's file is the only place it is described: its field, its rules and
// limits, the game file it needs, how proven it is, what a player and the
// signing review read, and what an editor shows. Every list elsewhere comes from
// here: what feature.json may hold, what Extra Cover checks again at install,
// what signing keeps, the JSON Schemas, the types, the tiers.
//
// This folder is the same, byte for byte, in the SDK and in Extra Cover. Change
// it in the SDK, then "npm run parts" there and tools/sync-parts.js in Extra
// Cover. How a part works inside the game is Extra Cover's own code.
//
// A part: { id, tier, player, review, and for one with a field of its own:
//   field, from     its name, and where it is written: 'feature' (feature.json),
//                   'hooks' (hooks.json), 'data' (the data/ folder), 'ui' (ui.json)
//   flag, gives     true or false, and what true gives; or
//   read(v, c)      the value checked: c.bad(text) says what is wrong, c.at names
//                   the field, c.out holds the parts before it, c.settings, c.names
//   check(input, c) what it needs of other fields
//   raw(v)          the value as a feature writes it, when read() adds to it
//   file, files(v)  the game file(s) Extra Cover hooks for it
//   limits, schema, types }, or used(recipe) for one that is not a field.
// adds            for a new option of a part already released: that part's id. Its
//                 own id goes in "needs", so an older Extra Cover asks for an update
//                 (the SDK's tests hold every released part to what it accepted).
// clash(a, b) lists what two features that both use it share and cannot both
// have (nothing, when they get along), and clashes(list) says so to a player.
// says(recipe) names it in a list, with what it holds.

const Base = require('./base.js');

// In the order they are listed to people; a part comes after the ones it reads.
const LIST = Object.freeze([
  require('./changes-play.js'),
  require('./holds.js'),
  require('./lines.js'),
  require('./more-hooks.js'),
  require('./writes.js'),
  require('./imports.js'),
  require('./anywhere.js'),
  require('./outside-matches.js'),
  require('./tune.js'),
  require('./events.js'),
  require('./moments.js'),
  require('./overlay.js'),
  require('./images.js'),
  require('./match.js'),
  require('./players.js'),
  require('./camera.js'),
  require('./time.js'),
  require('./scenes.js'),
  require('./input.js'),
  require('./pad.js'),
  require('./ui.js'),
  require('./props.js'),
  require('./pictures.js'),
  require('./portraits.js'),
  require('./sound.js'),
  require('./controls.js'),
  require('./menu.js'),
  require('./text-controls.js'),
  require('./store.js'),
  require('./files.js'),
  require('./data.js'),
  require('./more-sounds.js'),
  require('./own-sounds.js'),
  require('./sound-volume.js'),
  require('./models.js'),
  require('./textures.js'),
  require('./debug.js'),
  require('./fast.js'),
  require('./heads.js'),
].map((p) => Object.freeze(p)));

const has = (v) => v === true || (Array.isArray(v) ? v.length > 0 : v !== null && typeof v === 'object' && Object.keys(v).length > 0);
const uses = (p, r) => (p.used ? p.used(r) : has(r[p.field]));
const usedBy = (recipe) => (recipe && typeof recipe === 'object' ? LIST.filter((p) => uses(p, recipe)) : []);

const FIELDS = Object.freeze(LIST.filter((p) => p.field));
// what feature.json or hooks.json may hold beside its own basics
const fieldsIn = (from) => FIELDS.filter((p) => p.from === from).map((p) => p.field);
// every field that needs Lua: all but the UI edits
const LUA = Object.freeze(FIELDS.filter((p) => p.from !== 'ui'));
const LUA_FIELDS = Object.freeze(LUA.map((p) => p.field));

// The parts an object names, checked: { field: value } with nothing switched off
// or empty in it. c: { at(part), bad(text), only(object, keys, where), settings, names }.
function read(input, c) {
  const out = {};
  for (const p of LUA) {
    const v = input[p.field];
    if (v === undefined) continue;
    const at = { ...c, at: c.at(p), out };
    if (p.flag) { if (typeof v !== 'boolean') at.bad(`${at.at}: true or false`); if (v === true) out[p.field] = true; } else {
      const value = p.read(v, at);
      if (has(value) || typeof value === 'string') out[p.field] = value;
    }
    if (p.check) p.check(input, at);
  }
  return out;
}

// Those values as a feature writes them (read() takes them again).
const copy = (v) => (Array.isArray(v) ? v.map(copy) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, copy(x)])) : v);
const raw = (recipe) => Object.fromEntries(LUA.filter((p) => recipe[p.field] !== undefined).map((p) => [p.field, (p.raw || copy)(recipe[p.field])]));

// The game files Extra Cover hooks for the parts a recipe uses, each once.
function gameFiles(recipe) {
  const on = usedBy(recipe);
  const out = Object.values(Base.GAME).filter((f) => on.some((p) => p.file === f));
  for (const p of on) if (p.files) for (const f of p.files(recipe[p.field])) if (!out.includes(f)) out.push(f);
  return out;
}

// feature.json, hooks.json and the data/ sizes as one recipe to validate: every
// field either may hold, and nothing dropped. An unknown field is a problem.
const FEATURE = ['id', 'name', 'version', 'author', 'description', 'settings', 'runsIn'];
const PART = ['file', 'anchors', 'hooks', 'lines'];
const HOOKS = [...PART, 'alsoFiles'];
function fromProject(f, h, data, bad) {
  const feature = current(f, 'feature', bad), hooks = current(h, 'hooks', bad);
  const take = (obj, own, from, name) => {
    const known = [...own, ...fieldsIn(from)];
    for (const k of Object.keys(obj)) if (!known.includes(k)) bad(`${name}: unknown field "${Base.short(k, 40)}"`);
    return Object.fromEntries(Object.entries(obj).filter(([k, v]) => v !== undefined && fieldsIn(from).includes(k)));
  };
  const part = (p) => ({ ...p, ...(p.anchors === undefined ? { anchors: [] } : {}), ...(p.hooks === undefined && p.lines !== undefined ? { hooks: [] } : {}) });
  const own = part(Object.fromEntries(PART.filter((k) => hooks[k] !== undefined).map((k) => [k, hooks[k]])));
  return { format: 1, id: feature.id, version: feature.version, ...own, settings: feature.settings === undefined ? {} : feature.settings,
    ...(feature.runsIn !== undefined ? { runsIn: feature.runsIn } : {}),
    ...(hooks.alsoFiles !== undefined ? { alsoFiles: Array.isArray(hooks.alsoFiles) ? hooks.alsoFiles.map((m) => (Base.isPlain(m) ? part(m) : m)) : hooks.alsoFiles } : {}),
    ...take(feature, FEATURE, 'feature', 'feature.json'), ...take(hooks, HOOKS, 'hooks', 'hooks.json'), ...(data ? { data } : {}) };
}

// An object with every old name (WERE) as it is now. Both at once is a problem;
// was(new, old) hears of each it changed. from: 'feature', 'hooks', or neither
// for a recipe, which holds both.
function current(obj, from, bad, was = () => {}) {
  if (!Base.isPlain(obj)) return obj;
  const out = { ...obj };
  for (const [now, old] of Object.entries(from ? Base.WERE[from] : { ...Base.WERE.feature, ...Base.WERE.hooks })) {
    if (out[old] === undefined) continue;
    if (out[now] !== undefined) bad(`"${old}" is the old name of "${now}": use one of them`);
    else { out[now] = out[old]; was(now, old); }
    delete out[old];
  }
  return out;
}

// What two features would fight over, as a player reads it: [{ id, text, detail }],
// or [] when they get along. Never a reason to refuse: the player decides.
function clashes(a, b) {
  const there = new Set(usedBy(b));
  return usedBy(a).filter((p) => p.clash && there.has(p)).map((p) => [p, [...new Set(p.clash(a, b))]]).filter(([, list]) => list.length)
    .map(([p, list]) => ({ id: p.id, text: p.clashes(list), detail: list.map((x) => Base.short(x, 80)).slice(0, 8) }));
}

const byId = (id) => LIST.find((p) => p.id === id);
const says = (p, recipe) => (p.says ? p.says(recipe) : p.types ? `ctx.${Object.keys(p.types)[0]}` : p.field);

module.exports = { LIST, FIELDS, LUA_FIELDS, FEATURE, HOOKS, fieldsIn, uses, usedBy, read, raw, gameFiles, fromProject, current, clashes, byId, says, ...Base };
