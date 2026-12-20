'use strict';

// The keys, buttons and sticks a feature reacts to, as the game's own
// controllers name them. The sticks are values only (ctx.input.axis); l2 and r2
// are buttons that can also be read as a value. Never start (the game's pause).
const { LIMITS, GAME, names, shared } = require('./base.js');
const PAD = Object.freeze(['cross', 'circle', 'square', 'triangle', 'l1', 'r1', 'l2', 'r2', 'l3', 'r3', 'dpad-up', 'dpad-down', 'dpad-left', 'dpad-right']);
const AXES = Object.freeze(['ljoy-x', 'ljoy-y', 'rjoy-x', 'rjoy-y']);
const VALUES = Object.freeze([...AXES, 'l2', 'r2']);
const NAMES = Object.freeze([...'abcdefghijklmnopqrstuvwxyz0123456789'].concat(Array.from({ length: 12 }, (_, i) => `F${i + 1}`), PAD, AXES));
// A button as a player calls it: PlayStation's name, and Xbox's where it differs.
const CALLED = { cross: 'Cross (A)', circle: 'Circle (B)', square: 'Square (X)', triangle: 'Triangle (Y)', l1: 'L1 (LB)', r1: 'R1 (RB)', l2: 'L2 (LT)', r2: 'R2 (RT)', l3: 'the left stick click', r3: 'the right stick click' };
const called = (k) => CALLED[k] || (k.startsWith('dpad-') ? `D-pad ${k.slice(5)}` : `the ${k.toUpperCase()} key`);

module.exports = {
  id: 'input', field: 'input', from: 'feature', file: GAME.overlay, tier: 'stable',
  PAD, AXES, VALUES, NAMES,
  read: (v, c) => names(v, c, { max: LIMITS.input, what: 'key, button or stick names', each: 'key', ok: (k) => NAMES.includes(k), no: `is not a key or button Extra Cover reads (a-z, 0-9, F1-F12, ${PAD.join(', ')}, ${AXES.join(', ')})` }),
  // one press, two answers. A stick shared is no clash by itself: it moves only while something reads it
  clash: (a, b) => shared(a.input, b.input).filter((k) => !AXES.includes(k)),
  clashes: (keys) => `Both use ${keys.map(called).join(' and ')}, so one press can set off both.`,
  says: (r) => `input: ${r.input.join(', ')}`,
  player: 'react to keys or controller buttons you press during matches',
  review: 'each key or button it names: what it does is plain to the player, and it does not get in the way of the game\'s own use of that button',
  schema: { type: 'array', minItems: 1, maxItems: LIMITS.input, uniqueItems: true, items: { type: 'string', pattern: '^([a-z0-9]|F([1-9]|1[0-2])|cross|circle|square|triangle|l1|r1|l2|r2|l3|r3|dpad-(up|down|left|right)|[lr]joy-[xy])$' },
    description: 'Keys, buttons and sticks for onInput, onInputRelease, ctx.input.down and ctx.input.axis. Never start.' },
  types: { input: '{ down: fun(name: string): boolean, axis: fun(name: string): number }  Only with "input" in feature.json: whether one of its keys or buttons is held, and a stick\'s position or a trigger\'s pressure (-1 to 1, as of the last frame of a match).' },
};
