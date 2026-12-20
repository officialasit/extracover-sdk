'use strict';

// The game fields ctx.game.set may change: each declared, reviewed and put back
// by Extra Cover. Never a metamethod ("__") or a name features may not read.
const { LIMITS, FIELD_RE, RESERVED, names } = require('./base.js');

module.exports = {
  id: 'writes', field: 'writes', from: 'hooks', tier: 'experimental',
  read: (v, c) => names(v, c, { max: LIMITS.writes, what: 'game field names', each: 'field',
    ok: (w) => FIELD_RE.test(w) && !w.startsWith('__') && !RESERVED.has(w) && !c.names.WRITE_REFUSED.includes(w), no: 'is not a field a feature may set' }),
  says: (r) => `writes: ${r.writes.join(', ')}`,
  player: 'change values inside the game that it lists',
  review: 'every declared field: what it sets, on what, and that it goes through ctx.game.set (put back at reset) and no other way',
  schema: { type: 'array', minItems: 1, maxItems: LIMITS.writes, uniqueItems: true, items: { type: 'string', pattern: FIELD_RE.source } },
  types: { game: 'ExtraCoverGame  Only with "writes" in hooks.json.' },
};
