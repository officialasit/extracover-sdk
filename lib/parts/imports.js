'use strict';

// Game modules (the name the game's own import() takes), reached by their last
// part, loaded by Extra Cover and read-only. Never the game's loader and class
// machinery, which hands out module environments.
const { LIMITS, RESERVED, short } = require('./base.js');
const IMPORT_RE = /^[a-z0-9_-]+(\.[a-z0-9_-]+){1,6}$/;
const SHORT_RE = /^[a-z_][a-z0-9_]{0,47}$/;
const REFUSED_PREFIX = ['core.foundation.'];

module.exports = {
  id: 'imports', field: 'imports', from: 'hooks', tier: 'stable',
  IMPORT_RE, SHORT_RE, REFUSED_PREFIX,
  read(v, c) {
    if (!Array.isArray(v) || !v.length || v.length > LIMITS.imports) { c.bad(`${c.at}: a list of 1-${LIMITS.imports} game module names`); return []; }
    const shorts = new Set(), out = [];
    for (const m of v) {
      const last = typeof m === 'string' ? m.split('.').pop() : '';
      if (typeof m !== 'string' || m.length > 120 || !IMPORT_RE.test(m) || REFUSED_PREFIX.some((x) => m.startsWith(x)) || !SHORT_RE.test(last) || RESERVED.has(last) || c.names.WRITE_REFUSED.includes(last)) c.bad(`${c.at}: "${short(m, 60)}" is not a game module a feature may import`);
      else if (shorts.has(last)) c.bad(`${c.at}: two modules end in "${last}"`);
      else out.push(m);
      shorts.add(last);
    }
    return out;
  },
  says: (r) => `imports: ${r.imports.join(', ')}`,
  player: "use more of the game's own code",
  review: 'each game module it imports: what it calls there, and that nothing it calls writes files or runs programs',
  schema: { type: 'array', minItems: 1, maxItems: LIMITS.imports, uniqueItems: true, items: { type: 'string', pattern: '^[a-z0-9_-]+(\\.[a-z0-9_-]+){1,6}$' } },
};
