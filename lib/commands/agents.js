'use strict';

const fs = require('fs');
const path = require('path');
const Agents = require('../agents.js');
const { say, die, positional } = require('../cli/io.js');
const { LIMITS, readInside, utf8 } = require('../cli/files.js');

// agents [folder]: AGENTS.md (the SDK's instructions, then the feature's
// own notes, which are kept) and CLAUDE.md (which loads it) in a feature
// folder made before init wrote them, or refreshed after an SDK update.
function agents(...args) {
  const [folder] = positional(args, 1, 'Usage: ec-feature agents [folder]');
  const dir = path.resolve(folder || '.');
  if (readInside(dir, 'feature.json', LIMITS.json, { optional: true }) === null) die(`${dir} has no feature.json: run agents in your feature's folder.`);
  const read = (rel) => { const b = readInside(dir, rel, LIMITS.source, { optional: true }); return b === null ? null : utf8(b, rel); };
  const write = (rel, text) => {
    const tmp = path.join(dir, `.${rel}.tmp`);
    try { fs.unlinkSync(tmp); } catch { /* not there */ }
    fs.writeFileSync(tmp, text, { flag: 'wx' });
    fs.renameSync(tmp, path.join(dir, rel));
  };
  const r = Agents.refresh(read('AGENTS.md'));
  if (r.error) die(r.error);
  if (r.state !== 'current') write('AGENTS.md', r.text);
  say(r.state === 'added' ? 'Added AGENTS.md: instructions for coding agents.' : r.state === 'refreshed' ? 'Refreshed AGENTS.md from this SDK; your notes below its last line are kept.' : 'AGENTS.md is already this SDK\'s.');
  const claude = read('CLAUDE.md');
  if (claude === null) { write('CLAUDE.md', Agents.CLAUDE); say('Added CLAUDE.md, which loads AGENTS.md for Claude Code.'); }
  else if (!/^@AGENTS\.md\s*$/m.test(claude)) say('CLAUDE.md is your own: add a line @AGENTS.md to it so Claude Code reads the instructions.');
}

module.exports = agents;
