'use strict';

// What the part definitions share: the shapes of names, the limits, and the
// game files the parts live in.

const LIMITS = Object.freeze({
  settingString: 64, fileLen: 120, events: 32, controls: 16, choices: 12, label: 40, help: 160, propClasses: 8, props: 128, writes: 16,
  imports: 16, dataFiles: 64, dataBytes: 1024 * 1024, soundBytes: 12 * 1024 * 1024, moreSoundBytes: 32 * 1024 * 1024, modelBytes: 12 * 1024 * 1024, textureBytes: 16 * 1024 * 1024, headBytes: 64 * 1024 * 1024, tuneFiles: 16, tuneValues: 256, tuneDepth: 8, input: 12, sounds: 32, moreSounds: 150, models: 8, textures: 128, heads: 4, headPlayers: 8,
});
// The game files Extra Cover hooks for the parts, in the order it builds them.
// A feature may name one as its own file with no hooks.
const GAME = Object.freeze({
  events: 'listeners/vibration/vibration_listener.lua',
  universe: 'sim/universe/universe.lua',
  overlay: 'sim/hud/emotesdisplay_hud.lua',
  pauseMenu: 'app/gameplay/gameplaypaused_uistate_hub_settings_general.lua',
  soundPlayer: 'app/sound/sound_mixin.lua',
  matchSound: 'simlisteners/sound/sound_system.lua',
  grass: 'rendering/stadium/stadiumgrass.lua',
  heads: 'design/characters/assetmap.lua',
});
// Names that changed before the SDK was public, new → old. An old name keeps
// working for good: add here, never take away.
const WERE = Object.freeze({
  feature: Object.freeze({ gameSounds: 'sound', overlayImages: 'images' }),
  hooks: Object.freeze({ alsoFiles: 'more' }),
  // what a feature's module may be called back with
  callbacks: Object.freeze({ onHook: 'onEvent', onInputRelease: 'onRelease' }),
});
const FILE_RE = /^[a-z0-9_]+(\/[a-z0-9_]+){0,6}\.lua$/;
const CLASS_RE = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/;
const FIELD_RE = /^[A-Za-z_][A-Za-z0-9_]{0,47}$/;
// What a player reads beside a control: plain words, nothing markup could use.
const LABEL_RE = /^[A-Za-z0-9 .,'()%&/+?!:-]+$/;
const PLAIN_RE = /^[A-Za-z0-9 ._-]*$/;
const COLOUR_RE = /^#[0-9A-Fa-f]{6}$/;
// Lua keywords and Lua's own names: never part of a name a feature gives.
const RESERVED = new Set(['and', 'break', 'do', 'else', 'elseif', 'end', 'false', 'for', 'function', 'goto', 'if', 'in',
  'local', 'nil', 'not', 'or', 'repeat', 'return', 'then', 'true', 'until', 'while', '_G', '_ENV']);

const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
const isNumber = (v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 1e9;
const short = (v, n = 64) => String(v).slice(0, n);
const gameFileOk = (f) => typeof f === 'string' && f.length <= LIMITS.fileLen && FILE_RE.test(f);

// A list of names, each once: what most list parts are.
function names(v, c, { max, what, ok, no, each }) {
  if (!Array.isArray(v) || !v.length || v.length > max) { c.bad(`${c.at}: a list of 1-${max} ${what}`); return []; }
  const good = v.filter((x) => { if (typeof x === 'string' && ok(x)) return true; c.bad(`${c.at}: "${short(x)}" ${no}`); return false; });
  if (new Set(v).size !== v.length) c.bad(`${c.at}: each ${each} once`);
  return [...new Set(good)];
}

// Every hook, and every line hook, of all the feature's game files.
const all = (r, k) => [r, ...(r.alsoFiles || [])].flatMap((p) => p[k] || []);
const hooksOf = (r) => all(r, 'hooks');
const linesOf = (r) => all(r, 'lines');
// The same with the game file each is in, as one key; and what two features share.
const placed = (r, k, key) => [r, ...(r.alsoFiles || [])].flatMap((p) => (p[k] || []).map((x) => `${p.file}|${key(x)}`));
const shared = (a, b) => { const there = new Set(b); return [...new Set(a)].filter((x) => there.has(x)); };

module.exports = { LIMITS, GAME, WERE, FILE_RE, CLASS_RE, FIELD_RE, LABEL_RE, PLAIN_RE, COLOUR_RE, RESERVED, isPlain, isNumber, short, gameFileOk, names, hooksOf, linesOf, placed, shared };
