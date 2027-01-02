'use strict';

// The feature format: feature.json + hooks.json → the recipe Extra Cover
// reads. These are the published rules (docs/FORMAT.md); Extra Cover checks
// the same rules again when it installs a feature.

const ID_RE = /^[a-z0-9][a-z0-9-]{1,39}$/;
const VERSION_RE = /^\d{1,4}(\.\d{1,4}){0,3}$/;
const NAME = '[A-Za-z_][A-Za-z0-9_]{0,47}';
// Class.method, or a function of the file itself (one name: setupWeather)
const TARGET_RE = new RegExp(`^${NAME}(\\.${NAME}){0,3}$`);
const EVENT_RE = /^[A-Za-z][A-Za-z0-9]{0,31}$/;
const KEY_RE = /^[A-Za-z][A-Za-z0-9_]{0,31}$/;
// the parts a feature can opt into, and what they share: one file each (parts/)
const Parts = require('./parts/index.js');
const { GAME, FILE_RE, COLOUR_RE, PLAIN_RE, RESERVED } = Parts;
const LIMITS = { ...Parts.LIMITS, anchors: 8, anchorLen: 160, hooks: 48, alsoFiles: 17, settings: 32, name: 120, author: 120, description: 4000 };
const HOLD_MAX = Parts.byId('holds').limits;

const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const Ui = require('./ui.js');
const Caps = require('./capabilities.js');
const Lines = require('./lines.js');
const { BLOCKED, FIELD_BLOCKED, FIELD_NOTED } = require('./lint.js');
// a Windows device name (con, nul, com1...) is never a file's
const DEVICE_RE = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\.|$)/;
// names a feature may not write, hook or import: what it may not read either
const WRITE_REFUSED = new Set([...BLOCKED, ...FIELD_BLOCKED, ...FIELD_NOTED, 'setmetatable']);
const NAMES = { WRITE_REFUSED: [...WRITE_REFUSED], DEVICE_RE };
const dataName = (s) => typeof s === 'string' && Parts.byId('data').SHAPE.test(s) && !DEVICE_RE.test(s);
const pick = (obj, keys) => Object.fromEntries(keys.filter((k) => obj[k] !== undefined).map((k) => [k, obj[k]]));

// Returns { recipe, manifest, problems: [text] }. `ui` is ui.json's value, if
// any. With ui and no hooks (hooks null), a feature made only of UI edits.
// `data` is { name: size } for the files in data/, if any.
function compose(feature, hooks, ui, data) {
  const problems = [];
  const bad = (m) => problems.push(m);
  const only = (obj, keys, where) => { for (const k of Object.keys(obj)) if (!keys.includes(k)) bad(`${where}: unknown field "${k}"`); };

  if (!isPlain(feature)) { bad('feature.json must be an object'); feature = {}; }
  if (hooks === null && ui !== undefined && ui !== null) {
    if (data && Object.keys(data).length) bad('data/: a feature made only of UI edits has no Lua, so no data files');
    return composeUiOnly(feature, ui, problems);
  }
  if (!isPlain(hooks)) { bad('hooks.json must be an object'); hooks = {}; }
  // names that changed: the old ones still work, and are said (renamed)
  const renamed = [];
  feature = Parts.current(feature, 'feature', (m) => bad(`feature.json: ${m}`), (now, old) => renamed.push(`feature.json "${old}" is now "${now}"`));
  hooks = Parts.current(hooks, 'hooks', (m) => bad(`hooks.json: ${m}`), (now, old) => renamed.push(`hooks.json "${old}" is now "${now}"`));
  only(feature, [...Parts.FEATURE, ...Parts.fieldsIn('feature')], 'feature.json');
  // Where it may act: "offline" (default) = ordinary offline matches only;
  // "anywhere" = online, ranked and co-op too (for features that cannot change play).
  if (feature.runsIn !== undefined && feature.runsIn !== 'offline' && feature.runsIn !== 'anywhere') {
    bad('feature.json runsIn: "offline" (the default) or "anywhere"');
  }
  only(hooks, [...Parts.HOOKS, ...Parts.fieldsIn('hooks')], 'hooks.json');

  const settings = {};
  if (feature.settings !== undefined) {
    if (!isPlain(feature.settings)) bad('feature.json settings: an object of name → value');
    else {
      const keys = Object.keys(feature.settings);
      if (keys.length > LIMITS.settings) bad(`feature.json settings: at most ${LIMITS.settings}`);
      for (const k of keys) {
        const v = feature.settings[k];
        if (!KEY_RE.test(k) || RESERVED.has(k)) { bad(`setting "${k}": names are letters, digits and _, starting with a letter`); continue; }
        if (typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 1e9) ||
            (typeof v === 'string' && v.length <= LIMITS.settingString && (PLAIN_RE.test(v) || COLOUR_RE.test(v)))) settings[k] = v;
        else bad(`setting "${k}": a number, true/false, a colour #RRGGBB, or short text of letters, digits, spaces and . _ -`);
      }
    }
  }

  // every part it uses, by its one definition (parts/)
  const used = Parts.read({ ...pick(feature, [...Parts.fieldsIn('feature'), 'runsIn']), ...pick(hooks, [...Parts.fieldsIn('hooks'), 'file', 'hooks', 'lines', 'alsoFiles']), ...(data && Object.keys(data).length ? { data } : {}) },
    { at: (p) => (p.from === 'data' ? 'data/' : `${p.from}.json ${p.field}`), bad, only, settings, names: NAMES });

  if (typeof feature.id !== 'string' || !ID_RE.test(feature.id)) bad('feature.json id: 2-40 of a-z, 0-9 and "-", starting with a letter or digit');
  if (typeof feature.version !== 'string' || !VERSION_RE.test(feature.version)) bad('feature.json version: plain dotted numbers, e.g. 1.0.0');
  for (const k of ['name', 'author', 'description']) {
    const v = feature[k];
    if (k !== 'description' && (typeof v !== 'string' || !v.trim())) bad(`feature.json ${k}: required text`);
    else if (v !== undefined && (typeof v !== 'string' || v.length > LIMITS[k])) bad(`feature.json ${k}: text of at most ${LIMITS[k]} characters`);
  }

  // One game file: its path, anchors and hooks. `pre` names it in messages.
  const seen = new Set();
  let hookCount = 0, lineCount = 0;
  // Line hooks (FORMAT.md "Line hooks"): a call to M.line at one line inside
  // a game function, with some of the locals on that line. Same rules as
  // Extra Cover's own.
  const readLines = (part, pre) => {
    const out = [];
    if (part.lines === undefined) return out;
    if (!Array.isArray(part.lines) || !part.lines.length || part.lines.length > Lines.LIMITS.lines) { bad(`${pre} lines: a list of 1-${Lines.LIMITS.lines} line hooks`); return out; }
    for (const [i, l] of part.lines.entries()) {
      const where = `${pre} line hook ${i + 1}`;
      if (!isPlain(l)) { bad(`${where}: an object { at, side, event, ... }`); continue; }
      only(l, ['at', 'side', 'target', 'locals', 'event', 'optional', 'runsIn', 'canReturn'], where);
      const atOk = typeof l.at === 'string' && l.at.trim().length > 0 && l.at.length <= LIMITS.anchorLen && !/[\u0000-\u001f\u007f]/.test(l.at);
      if (!atOk) bad(`${where}: at is 1-${LIMITS.anchorLen} characters of one line, copied from the game file`);
      if (l.side !== 'before' && l.side !== 'after') bad(`${where}: side is "before" or "after" (the line)`);
      if (l.target !== undefined && (typeof l.target !== 'string' || !TARGET_RE.test(l.target) || l.target.split('.').some((p) => RESERVED.has(p)))) bad(`${where}: target is the game function the line is in, e.g. ClassName.method`);
      const locals = l.locals === undefined ? [] : l.locals;
      if (!Array.isArray(locals) || locals.length > Lines.LIMITS.locals) bad(`${where}: locals is a list of at most ${Lines.LIMITS.locals} numbered names`);
      else {
        const atNames = new Set(atOk ? l.at.match(/\b(?:arg|var|iter)_\d+_\d+\b/g) || [] : []);
        for (const n of locals) {
          if (typeof n !== 'string' || !Lines.NUMBERED_RE.test(n)) bad(`${where}: locals are numbered names from the game file, e.g. var_4_8 or arg_4_2`);
          else if (!atNames.has(n) && !(l.target !== undefined && Lines.ARG_RE.test(n))) bad(`${where}: ${n} is not in "at"${l.target !== undefined ? ' and is not an argument of the target' : ' (with no target, only names on the line)'}`);
        }
        if (new Set(locals).size !== locals.length) bad(`${where}: each local once`);
      }
      if (typeof l.event !== 'string' || !EVENT_RE.test(l.event)) bad(`${where}: a line hook names itself in "event" (letters and digits)`);
      if (l.optional !== undefined && typeof l.optional !== 'boolean') bad(`${where}: optional is true or false`);
      if (l.runsIn !== undefined && l.runsIn !== 'anywhere') bad(`${where}: runsIn on a line hook can only be "anywhere"`);
      if (l.canReturn !== undefined && typeof l.canReturn !== 'boolean') bad(`${where}: canReturn is true or false`);
      if (l.canReturn === true && l.target === undefined) bad(`${where}: canReturn needs a target (the function that returns)`);
      const key = `${part.file}|line|${l.target || ''}|${l.side}|${l.at}`;
      if (seen.has(key)) bad(`${where}: the same line is already hooked ${l.side}`);
      seen.add(key);
      out.push({ at: l.at, side: l.side, ...(l.target !== undefined ? { target: l.target } : {}), locals: Array.isArray(locals) ? [...locals] : [], event: l.event,
        ...(l.optional === true ? { optional: true } : {}), ...(l.runsIn === 'anywhere' ? { runsIn: 'anywhere' } : {}), ...(l.canReturn === true ? { canReturn: true } : {}) });
    }
    return out;
  };
  const homes = Parts.gameFiles(used);
  const emptyHooks = (pre) => (pre !== 'hooks.json' ? `${pre} hooks: a list of 1-${LIMITS.hooks}; leave the file out if nothing hooks it`
    : homes.length ? `hooks.json hooks: empty, so "file" must be ${homes.join(' or ')}, where what this feature uses runs from. To hook a function of your own instead, name its file and list it in hooks`
      : `hooks.json hooks: empty, and nothing else runs this feature: hook a game function, or ask for "moments" with "file": "${Parts.GAME.events}"`);
  const readPart = (part, pre, minHooks = 1) => {
    if (typeof part.file !== 'string' || part.file.length > LIMITS.fileLen || !FILE_RE.test(part.file)) {
      bad(`${pre} file: one game Lua path, e.g. folder/name.lua (a-z, 0-9, _ and /)`);
    }

    const anchors = [];
    if (part.anchors !== undefined && (!Array.isArray(part.anchors) || part.anchors.length > LIMITS.anchors)) bad(`${pre} anchors: a list of at most ${LIMITS.anchors}`);
    else for (const [i, a] of (part.anchors || []).entries()) {
      const where = `${pre} anchor ${i + 1}`;
      if (!isPlain(a)) { bad(`${where}: an object { line, count }`); continue; }
      only(a, ['line', 'count'], where);
      if (typeof a.line !== 'string' || !a.line.length || a.line.length > LIMITS.anchorLen || /[\u0000-\u001f\u007f]/.test(a.line)) bad(`${where}: line must be 1-${LIMITS.anchorLen} characters of one line, copied from the game file`);
      if (!Number.isInteger(a.count) || a.count < 1 || a.count > 64) bad(`${where}: count must be 1-64 (how often the line is in the file)`);
      anchors.push({ line: a.line, count: a.count });
    }

    const lines = readLines(part, pre);
    lineCount += lines.length;
    if (lines.length) minHooks = 0;   // a file may have only line hooks
    if (lines.length && part.hooks === undefined) part = { ...part, hooks: [] };
    const list = [];
    // no hooks of its own: say what would do, the file its parts live in or a hook
    if (minHooks && Array.isArray(part.hooks) && !part.hooks.length) bad(emptyHooks(pre));
    else if (!Array.isArray(part.hooks) || part.hooks.length < minHooks || part.hooks.length > LIMITS.hooks) bad(`${pre} hooks: a list of ${minHooks}-${LIMITS.hooks}`);
    else {
      for (const [i, h] of part.hooks.entries()) {
        const where = `${pre} hook ${i + 1}`;
        if (!isPlain(h)) { bad(`${where}: an object`); continue; }
        only(h, ['target', 'when', 'call', 'event', 'reset', 'optional', 'runsIn', 'max'], where);
        // runsIn "anywhere": this hook also runs in menus and while a match is set up
        if (h.runsIn !== undefined && h.runsIn !== 'anywhere') bad(`${where}: runsIn on a hook can only be "anywhere"`);
        if (typeof h.target === 'string' && !h.target.includes('.') && (WRITE_REFUSED.has(h.target) || ['import', 'register', 'load', 'require', 'module'].includes(h.target))) bad(`${where}: ${h.target} cannot be hooked`);
        if (typeof h.target !== 'string' || !TARGET_RE.test(h.target) || h.target.split('.').some((p) => RESERVED.has(p))) bad(`${where}: target is the game's function, e.g. ClassName.method`);
        if (h.when !== 'before' && h.when !== 'after') bad(`${where}: when is "before" or "after"`);
        if (!['update', 'event', 'prefix', 'postfix', 'hold'].includes(h.call)) bad(`${where}: call is "update", "event", "prefix", "postfix" or "hold"`);
        if (h.call === 'prefix' && h.when !== 'before') bad(`${where}: a prefix hook runs "before"`);
        if (h.call === 'postfix' && h.when !== 'after') bad(`${where}: a postfix hook runs "after"`);
        if (h.call === 'hold' && h.when !== 'before') bad(`${where}: a hold hook runs "before"`);
        if (h.call === 'hold' && !(typeof h.max === 'number' && Number.isFinite(h.max) && h.max >= HOLD_MAX.min && h.max <= HOLD_MAX.max)) bad(`${where}: a hold hook has max, its limit in seconds (${HOLD_MAX.min}-${HOLD_MAX.max})`);
        if (h.call !== 'hold' && h.max !== undefined) bad(`${where}: only a hold hook has max`);
        const named = h.call === 'event' || h.call === 'prefix' || h.call === 'postfix' || h.call === 'hold';
        if (named && (typeof h.event !== 'string' || !EVENT_RE.test(h.event))) bad(`${where}: an ${h.call} hook names itself in "event" (letters and digits)`);
        if (!named && h.event !== undefined) bad(`${where}: an update hook names no event`);
        if (h.reset !== undefined && typeof h.reset !== 'boolean') bad(`${where}: reset is true or false`);
        if (h.optional !== undefined && typeof h.optional !== 'boolean') bad(`${where}: optional is true or false`);
        const key = `${part.file}|${h.target}|${h.when}`;
        if (seen.has(key)) bad(`${where}: ${h.target} is already hooked ${h.when}`);
        seen.add(key);
        list.push({ target: h.target, when: h.when, call: h.call, ...(named ? { event: h.event } : {}), ...(h.call === 'hold' ? { max: h.max } : {}), ...(h.reset === true ? { reset: true } : {}), ...(h.optional === true ? { optional: true } : {}), ...(h.runsIn === 'anywhere' ? { runsIn: 'anywhere' } : {}) });
      }
    }

    hookCount += list.length;
    return { file: part.file, anchors, hooks: list, ...(lines.length ? { lines } : {}) };
  };
  // only a file a part lives in can have no hooks: it carries what that part needs
  const bare = homes.includes(hooks.file);
  const main = readPart(hooks, 'hooks.json', bare ? 0 : 1);
  // alsoFiles: up to 17 further game files, one instance of the feature for all
  const more = [];
  if (hooks.alsoFiles !== undefined) {
    if (!Array.isArray(hooks.alsoFiles) || hooks.alsoFiles.length > LIMITS.alsoFiles) bad(`hooks.json alsoFiles: a list of at most ${LIMITS.alsoFiles} further game files`);
    else for (const [i, m] of hooks.alsoFiles.entries()) {
      if (!isPlain(m)) { bad(`hooks.json alsoFiles ${i + 1}: an object { file, anchors, hooks }`); continue; }
      only(m, ['file', 'anchors', 'hooks', 'lines'], `hooks.json alsoFiles ${i + 1}`);
      more.push(readPart(m, `hooks.json alsoFiles ${i + 1}`));
    }
  }
  const files = [main.file, ...more.map((m) => m.file)];
  if (new Set(files).size !== files.length) bad('hooks.json: each game file appears once (put all of a file\'s hooks in one place)');
  if (hookCount > LIMITS.hooks) bad(`hooks.json: at most ${LIMITS.hooks} hooks in all files together`);
  if (lineCount > Lines.LIMITS.lines) bad(`hooks.json: at most ${Lines.LIMITS.lines} line hooks in all files together`);
  const { anchors, hooks: list } = main;

  let uiEdits = null;
  if (ui !== undefined && ui !== null) {
    const r = Ui.read(ui);
    problems.push(...r.problems);
    if (r.edits.length) uiEdits = r.edits;
  }

  const recipe = { format: 1, id: feature.id, version: feature.version, file: main.file, anchors, hooks: list, ...(main.lines ? { lines: main.lines } : {}), settings,
    runsIn: feature.runsIn === 'anywhere' ? 'anywhere' : 'offline', ...(more.length ? { alsoFiles: more } : {}), ...Parts.raw(used), ...(uiEdits ? { ui: uiEdits } : {}) };
  // what it uses, said so Extra Cover can tell a feature made for a newer version
  recipe.needs = Caps.of(recipe);
  const manifest = {
    id: feature.id, name: feature.name, version: feature.version, author: feature.author,
    ...(feature.description ? { description: feature.description } : {}),
    kind: 'feature', files: [], feature: { format: 1, unsigned: true },
  };
  return { recipe, manifest, problems, renamed };
}

// No Lua: feature.json names it, ui.json holds the edits. Nothing that needs
// Lua (settings, controls, store, overlay) is allowed.
function composeUiOnly(feature, ui, problems) {
  const bad = (m) => problems.push(m);
  feature = Parts.current(feature, 'feature', (m) => bad(`feature.json: ${m}`));
  for (const k of Object.keys(feature)) if (!Parts.FEATURE.includes(k)) {
    bad(Parts.fieldsIn('feature').includes(k) ? `feature.json ${k}: a feature made only of UI edits has no Lua, so no ${k}` : `feature.json: unknown field "${k}"`);
  }
  if (feature.settings !== undefined && (!isPlain(feature.settings) || Object.keys(feature.settings).length)) bad('feature.json settings: a feature made only of UI edits has no Lua, so no settings');
  if (feature.runsIn !== undefined && feature.runsIn !== 'offline' && feature.runsIn !== 'anywhere') bad('feature.json runsIn: "offline" (the default) or "anywhere"');
  if (typeof feature.id !== 'string' || !ID_RE.test(feature.id)) bad('feature.json id: 2-40 of a-z, 0-9 and "-", starting with a letter or digit');
  if (typeof feature.version !== 'string' || !VERSION_RE.test(feature.version)) bad('feature.json version: plain dotted numbers, e.g. 1.0.0');
  for (const k of ['name', 'author', 'description']) {
    const v = feature[k];
    if (k !== 'description' && (typeof v !== 'string' || !v.trim())) bad(`feature.json ${k}: required text`);
    else if (v !== undefined && (typeof v !== 'string' || v.length > LIMITS[k])) bad(`feature.json ${k}: text of at most ${LIMITS[k]} characters`);
  }
  const r = Ui.read(ui);
  problems.push(...r.problems);
  const recipe = { format: 1, id: feature.id, version: feature.version, ui: r.edits };
  recipe.needs = Caps.of(recipe);
  const manifest = {
    id: feature.id, name: feature.name, version: feature.version, author: feature.author,
    ...(feature.description ? { description: feature.description } : {}),
    kind: 'feature', files: [], feature: { format: 1, unsigned: true },
  };
  return { recipe, manifest, problems };
}

const hasLua = (recipe) => typeof recipe.file === 'string';

module.exports = { HOLD_MAX, WRITE_REFUSED, dataName, DEVICE_RE, compose, hasLua, LIMITS, ID_RE, EVENT_FILE: GAME.events, OVERLAY_FILE: GAME.overlay, SOUND_FILE: GAME.soundPlayer, INPUT_NAMES: Parts.byId('input').NAMES };
