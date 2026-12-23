'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { findProgram, luaVersion } = require('../lua.js');
const Submit = require('../submit.js');
const { tiers } = require('../tiers.js');
const { SDK, VERSION, say, die, flag, positional } = require('../cli/io.js');
const test = require('./test.js');
const review = require('./review.js');

// The modder's own answers (review.json) to send along, or null. They are
// optional: one that is missing or not usable is said, and holds nothing up.
function ownReview(r) {
  let s;
  try { s = review.stateOf(r); } catch (err) { s = { state: 'bad', problems: [err.message] }; }
  if (s.state === 'ok') return s.review;
  say(s.state === 'none' ? 'Optional: ec-feature review lets you (or your coding agent) answer the usual questions first, which can make the review quicker.'
    : `review.json is left out: ${s.state === 'old' ? 'the code changed since it was written (ec-feature review brings it up to date)' : s.problems[0]}${s.problems && s.problems.length > 1 ? ` (and ${s.problems.length - 1} more: ec-feature review --check)` : ''}.`);
  return null;
}

function submit(...args) {
  const allowPublic = flag(args, '--public');
  const [folder] = positional(args, 1, 'Usage: ec-feature submit [folder] [--public]');
  const dir = path.resolve(folder || '.');
  const r = test(dir);
  if (process.exitCode) die('Tests fail: fix them, then submit again.');
  // the review checks against the game's files; a request that was never
  // checked against them mostly comes back with what check would have said
  if (!r.gameChecked) die('Not submitted: check has not tested your feature against your game\'s files. Run ec-feature game pull, then submit again.');
  say('');
  // git and gh run from the SDK folder, never from the feature folder, and
  // by their full path from PATH (never a program in the folder you are in).
  const tool = (cmd) => (args) => {
    const exe = findProgram(cmd, { untrusted: [dir] });
    if (!exe) return { ok: false, missing: true, stdout: '', stderr: `${cmd} not found` };
    const x = spawnSync(exe, cmd === 'git' ? ['-c', 'core.fsmonitor=false', ...args] : args, {
      cwd: SDK, encoding: 'utf8', windowsHide: true, timeout: 60 * 1000, maxBuffer: 8 << 20,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GH_PROMPT_DISABLED: '1', NO_COLOR: '1' },
    });
    return { ok: !x.error && x.status === 0, missing: Boolean(x.error && x.error.code === 'ENOENT'), stdout: x.stdout || '', stderr: x.stderr || '' };
  };
  const relative = (root, d) => {
    const rel = path.relative(fs.realpathSync.native(root), fs.realpathSync.native(d));
    if (rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) throw new Submit.SubmitError('The feature folder is outside its git repository.');
    return rel.split(path.sep).join('/');
  };
  try {
    const where = Submit.locate(dir, tool('git'), relative);
    const f = { ...where, feature: r.recipe.id, version: r.recipe.version };
    const parts = r.uiOnly ? [] : [r.recipe, ...(r.recipe.alsoFiles || [])];
    const checks = {
      summary: r.uiOnly ? `passed (made only of UI edits: ${r.recipe.ui.length}, no Lua), ec-feature ${VERSION}`
        : `passed (${parts.map((p) => `${p.hooks.length} hook(s)${p.lines ? ` and ${p.lines.length} line hook(s)` : ''} in ${p.file}`).join(', ')}${r.recipe.events ? `, ${r.recipe.events.length} game event(s)` : ''}${r.recipe.ui ? `, ${r.recipe.ui.length} UI edit(s)` : ''}), ec-feature ${VERSION}`,
      lua: r.uiOnly ? 'no Lua' : luaVersion(r.lua).line,
      notes: r.notes,
      tiers: tiers(r.recipe, r.source),
    };
    const own = ownReview(r);
    say(`Asking for a signed build of ${r.manifest.name || r.recipe.id} ${r.recipe.version}`);
    say(`  ${f.repository} @ ${f.commit.slice(0, 7)}${f.folder ? ` (${f.folder})` : ''}`);
    const sent = Submit.send(f, r.manifest.name || r.recipe.id, { gh: tool('gh'), checks, say, review: own, allowPublic });
    if (sent.manual) {
      say(`Not sent: ${sent.why}. Send it from your browser instead:`);
      say(`  1. Make sure ${f.repository} is private: in a public one, anyone could take your signed build.`);
      say(`  2. Add ${Submit.MAINTAINER} as a collaborator with write access, to read it and add your signed build (Settings → Collaborators).`);
      say('  3. Open this address; the request is filled in. Press Create.');
      say(`     ${sent.manual}`);
      return;
    }
    say(sent.updated ? `Added commit ${f.commit.slice(0, 7)} to your open request: ${sent.url}` : `Signing request opened: ${sent.url}`);
    say('You will get the review there. The signed .c26pack comes back there too, as a release in your repository; you publish it on GameBanana.');
  } catch (err) {
    if (err instanceof Submit.SubmitError) die(`Not submitted: ${err.message}`);
    throw err;
  }
}

module.exports = submit;
