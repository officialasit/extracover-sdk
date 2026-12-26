'use strict';

// "groundMarks": flat line markings of the feature's own, painted on the pitch
// at pitch coordinates (as the game paints its creases), in matches with an
// overs limit or in all matches. Looks only: never a stock model changed, never
// play. Proposal: officialasit/extracover-sdk#36 (the Extra Cover side is not
// written yet, so this part is experimental and its names may change).
//
// Metres from the middle of the pitch, as ctx.camera and ctx.players give them:
// x across the pitch, z along it (the stumps at about +-10.06). Each mark is a
// straight strip from one point to another, of a width, in a colour.
const { COLOUR_RE, isPlain, isNumber } = require('./base.js');

const MAX = 16;
// what a mark may cover: the pitch and a little beyond its creases
const BOUNDS = Object.freeze({ x: 1.6, z: 11.5 });
const WIDTH = Object.freeze({ min: 0.02, max: 0.12 });
const MIN_LENGTH = 0.05;
const MIRROR = Object.freeze(['ends', 'sides']);
const IN = Object.freeze(['limited', 'all']);

const point = (v) => Array.isArray(v) && v.length === 2 && v.every(isNumber) && Math.abs(v[0]) <= BOUNDS.x && Math.abs(v[1]) <= BOUNDS.z;

module.exports = {
  id: 'ground-marks', field: 'groundMarks', from: 'feature', tier: 'experimental',
  MAX, BOUNDS, WIDTH, MIN_LENGTH, MIRROR, IN,
  read(v, c) {
    if (!isPlain(v)) { c.bad(`${c.at}: an object { in, marks, mirror }`); return {}; }
    c.only(v, ['in', 'marks', 'mirror'], c.at);
    const where = v.in === undefined ? 'limited' : v.in;
    if (!IN.includes(where)) c.bad(`${c.at} in: "limited" (matches with an overs limit, the default) or "all"`);
    let mirror = [];
    if (v.mirror !== undefined) {
      if (!Array.isArray(v.mirror) || v.mirror.some((m) => !MIRROR.includes(m)) || new Set(v.mirror).size !== v.mirror.length) c.bad(`${c.at} mirror: a list of "ends" (the other end too) and "sides" (the other side too), each once`);
      else mirror = [...v.mirror];
    }
    const marks = [];
    if (!Array.isArray(v.marks) || !v.marks.length || v.marks.length > MAX) c.bad(`${c.at} marks: a list of 1-${MAX} marks`);
    else v.marks.forEach((m, i) => {
      const at = `${c.at} marks ${i + 1}`;
      if (!isPlain(m)) { c.bad(`${at}: an object { from, to, width, colour }`); return; }
      c.only(m, ['from', 'to', 'width', 'colour'], at);
      let good = true;
      for (const k of ['from', 'to']) if (!point(m[k])) { c.bad(`${at} ${k}: [x, z] in metres from the middle of the pitch, |x| up to ${BOUNDS.x}, |z| up to ${BOUNDS.z}`); good = false; }
      if (!isNumber(m.width) || m.width < WIDTH.min || m.width > WIDTH.max) { c.bad(`${at} width: ${WIDTH.min}-${WIDTH.max} metres`); good = false; }
      if (typeof m.colour !== 'string' || !COLOUR_RE.test(m.colour)) { c.bad(`${at} colour: "#RRGGBB"`); good = false; }
      if (good && Math.hypot(m.to[0] - m.from[0], m.to[1] - m.from[1]) < MIN_LENGTH) { c.bad(`${at}: from and to are less than ${MIN_LENGTH} m apart`); good = false; }
      if (good) marks.push({ from: [...m.from], to: [...m.to], width: m.width, colour: m.colour.toUpperCase() });
    });
    return marks.length ? { in: where, marks, mirror } : {};
  },
  // every mark as it is painted, the mirrored copies with it
  painted(v) {
    let out = v.marks.map((m) => ({ ...m }));
    const flip = (i) => (m) => { const f = [...m.from], t = [...m.to]; f[i] = -f[i]; t[i] = -t[i]; return { ...m, from: f, to: t }; };
    if (v.mirror.includes('ends')) out = [...out, ...out.map(flip(1))];
    if (v.mirror.includes('sides')) out = [...out, ...out.map(flip(0))];
    return out;
  },
  // two features painting marks: both are painted, and may cross
  clash: (a, b) => (a.groundMarks && b.groundMarks ? ['marks on the pitch'] : []),
  clashes: () => 'Both paint their own marks on the pitch: you will see both sets, and they may cross.',
  says: (r) => `groundMarks: ${r.groundMarks.marks.length} mark(s) on the pitch${r.groundMarks.mirror.length ? ` (mirrored: ${r.groundMarks.mirror.join(', ')})` : ''}, in ${r.groundMarks.in === 'all' ? 'every match' : 'matches with an overs limit'}`,
  player: 'paint its own lines on the pitch (looks only)',
  review: 'the marks are pitch markings a real match could have, plain, not adverts or text, and clear of the creases the game paints',
  schema: { type: 'object', required: ['marks'], additionalProperties: false, description: 'Flat lines of your own painted on the pitch (experimental, a proposal).',
    properties: {
      in: { enum: [...IN], description: '"limited" (default): matches with an overs limit. "all": every match.' },
      mirror: { type: 'array', uniqueItems: true, items: { enum: [...MIRROR] }, description: '"ends": the other end too (z flipped). "sides": the other side too (x flipped).' },
      marks: { type: 'array', minItems: 1, maxItems: MAX, items: { type: 'object', required: ['from', 'to', 'width', 'colour'], additionalProperties: false, properties: {
        from: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2, description: '[x, z]: metres from the middle of the pitch, x across, z along.' },
        to: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2 },
        width: { type: 'number', minimum: WIDTH.min, maximum: WIDTH.max }, colour: { type: 'string', pattern: COLOUR_RE.source } } } } } },
};
