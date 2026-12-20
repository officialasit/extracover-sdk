'use strict';

// Values set in a game data file each time it loads: [{ file, values: { path:
// value } }], a path being a name the file defines, then fields and [index]es
// (BaseRainValues[2].density). Presentation data only: tuned values apply in
// every mode, online included, so gameplay config is never tunable.
const { LIMITS, RESERVED, isPlain, isNumber, short, gameFileOk } = require('./base.js');
const PATH_RE = /^[A-Za-z_][A-Za-z0-9_]{0,47}(\.[A-Za-z_][A-Za-z0-9_]{0,47}|\[[1-9][0-9]{0,3}\])*$/;
const TEXT_RE = /^[A-Za-z0-9 ._-]{0,64}$/;
const PLACES = Object.freeze(['intermediatelua/visualconfig/', 'intermediatelua/lighting/', 'design/matchsettingstile_config.lua']);
const placeOk = (file) => PLACES.some((p) => (p.endsWith('/') ? file.startsWith(p) : file === p));
// a path's keys: 'a[2].b' is ['a', 2, 'b']
const keys = (p) => p.match(/[A-Za-z_][A-Za-z0-9_]*|\[[0-9]+\]/g).map((k) => (k[0] === '[' ? Number(k.slice(1, -1)) : k));

module.exports = {
  id: 'tune', field: 'tune', from: 'hooks', tier: 'experimental',
  PATH_RE, PLACES, keys,
  read(v, c) {
    if (!Array.isArray(v) || !v.length || v.length > LIMITS.tuneFiles) { c.bad(`${c.at}: a list of 1-${LIMITS.tuneFiles} game files`); return []; }
    const seen = new Set(), out = [];
    let count = 0;
    v.forEach((x, i) => {
      const at = `${c.at} ${i + 1}`;
      if (!isPlain(x)) { c.bad(`${at}: an object { file, values }`); return; }
      c.only(x, ['file', 'values'], at);
      if (!gameFileOk(x.file)) { c.bad(`${at}: file must be a game Lua path`); return; }
      if (!placeOk(x.file)) { c.bad(`${at}: tune only changes presentation data (${PLACES.join(', ')}), never gameplay`); return; }
      if (seen.has(x.file)) c.bad(`${at}: ${x.file} is listed twice`);
      seen.add(x.file);
      if (!isPlain(x.values) || !Object.keys(x.values).length) { c.bad(`${at}: values is an object of path → value`); return; }
      const values = {};
      for (const [p, val] of Object.entries(x.values)) {
        count++;
        if (p.length > 160 || !PATH_RE.test(p) || keys(p).length > LIMITS.tuneDepth || c.names.WRITE_REFUSED.includes(keys(p)[0]) || RESERVED.has(keys(p)[0])) { c.bad(`${at}: "${short(p, 60)}" is not a path in a data file (Name.field[1].field)`); continue; }
        if (!(isNumber(val) || typeof val === 'boolean' || (typeof val === 'string' && TEXT_RE.test(val)))) { c.bad(`${at}: ${p}: a number, true/false or short plain text`); continue; }
        values[p] = val;
      }
      out.push({ file: x.file, values });
    });
    if (count > LIMITS.tuneValues) c.bad(`${c.at}: at most ${LIMITS.tuneValues} values in all`);
    return out;
  },
  // one value set two ways: the one built in last wins (the same value twice is no clash)
  clash(a, b) {
    const values = (r) => new Map(r.tune.flatMap((t) => Object.entries(t.values).map(([p, v]) => [`${t.file}|${p}`, v])));
    const x = values(a), y = values(b);
    return [...x].filter(([k, v]) => y.has(k) && y.get(k) !== v).map(([k]) => k.split('|')[1]);
  },
  clashes: () => 'Both set the same part of how the game looks, so only one of them shows.',
  says: (r) => `tune: ${r.tune.map((t) => t.file).join(', ')}`,
  player: 'change how the game looks (lighting, weather visuals, menu labels)',
  review: 'every tuned value: it applies in every mode, online included, so it must only change looks',
  schema: { type: 'array', minItems: 1, maxItems: LIMITS.tuneFiles, items: { type: 'object', required: ['file', 'values'], additionalProperties: false, properties: { file: { type: 'string' }, values: { type: 'object', minProperties: 1 } } } },
};
