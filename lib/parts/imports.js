'use strict';

// Game modules (the name the game's own import() takes), reached by their last
// part, loaded by Extra Cover and read-only. Never the game's loader and class
// machinery, which hands out module environments.
const { LIMITS, RESERVED, short } = require('./base.js');
const IMPORT_RE = /^[a-z0-9_-]+(\.[a-z0-9_-]+){1,6}$/;
const SHORT_RE = /^[a-z_][a-z0-9_]{0,47}$/;
const REFUSED_PREFIX = ['core.foundation.'];
// The game ships its developers' tools: modules that run text as code, open
// files or drive the engine. Refused by any of these words in the name.
const REFUSED_WORDS = ['debug', 'editor', 'testbed', 'uitest', 'devtools'];
// Ordinary modules that do the same: they run text as code (from a save file or
// the command line) or write files. checkText finds one a game update adds.
const REFUSED_MODULES = ['core.foundation.import', 'core.foundation.persistence', 'core.foundation.writetable',
  'app.dynasty.dynasty_match_summary', 'app.firstboot.firstbootstate_ftue', 'app.frontend.frontend_pre_signin_settings_state',
  'app.frontend.frontend_state', 'app.frontend.frontendonceonly_state', 'app.frontend.frontendsetup_state',
  'app.gameplay.gameplay_state', 'app.match.matchin', 'app.transition.transition_state', 'simlisteners.statistics.statistics_manager'];
// Refused wherever a feature meets it: Extra Cover also hides these when another
// game module holds one (features/host.js), so an import cannot lead to them.
const isTool = (m) => REFUSED_WORDS.some((w) => m.includes(w)) || REFUSED_MODULES.includes(m);
const refused = (m) => REFUSED_PREFIX.some((x) => m.startsWith(x)) || isTool(m);
// The module's own Lua, where the game's files are at hand (check after a game
// pull, the signing review): what it does that no feature may reach, or null.
const TEXT_RE = /\b(?:loadstring|loadfile|dofile)\s*\(|\bio\.(?:open|popen|output|lines)\b|\bos\.(?:execute|remove|rename|exit)\b/;
function checkText(m, text) {
  const hit = TEXT_RE.exec(String(text));
  return hit ? `the game module ${m} uses ${hit[0].replace(/\s*\($/, '')}: a feature may not import a module that runs text as code or touches files` : null;
}

module.exports = {
  id: 'imports', field: 'imports', from: 'hooks', tier: 'stable',
  IMPORT_RE, SHORT_RE, REFUSED_PREFIX, REFUSED_WORDS, REFUSED_MODULES, isTool, refused, checkText,
  read(v, c) {
    if (!Array.isArray(v) || !v.length || v.length > LIMITS.imports) { c.bad(`${c.at}: a list of 1-${LIMITS.imports} game module names`); return []; }
    const shorts = new Set(), out = [];
    for (const m of v) {
      const last = typeof m === 'string' ? m.split('.').pop() : '';
      if (typeof m !== 'string' || m.length > 120 || !IMPORT_RE.test(m) || !SHORT_RE.test(last) || RESERVED.has(last) || c.names.WRITE_REFUSED.includes(last)) c.bad(`${c.at}: "${short(m, 60)}" is not a game module a feature may import`);
      else if (refused(m)) c.bad(`${c.at}: "${short(m, 60)}" is not a game module a feature may import: the game's loader, its debug and editor tools, and modules that run text as code or write files are refused`);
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
