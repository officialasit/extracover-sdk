'use strict';

// ec-feature submit: ask for a signed build by opening a "Signing request"
// issue in the feature's own repository, with the details the maintainer's
// Signing Desk reads (commit, folder, feature id, version). In a private
// repository the request, the review and the signed build stay between the
// people let into it.
//
// git and gh are the contributor's own. They are run with the SDK folder as
// the working folder (never the feature folder, which may hold a program
// named git), with prompts off, and git with no fsmonitor command.

const SelfReview = require('./self-review.js');

const MAINTAINER = 'officialasit';
const TITLE = 'Signing request';
// The rows of the request; the desk reads the same ones.
const FIELDS = [['repository', 'Repository'], ['commit', 'Commit'], ['folder', 'Feature folder'], ['feature', 'Feature id'], ['version', 'Version']];
const REPO_RE = /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/;
const SHA_RE = /^[0-9a-f]{40}$/;
const FOLDER_RE = /^(?:(?!\.{1,2}(?:\/|$))[A-Za-z0-9._-]+\/){0,3}(?!\.{1,2}(?:\/|$))[A-Za-z0-9._-]+$/;

class SubmitError extends Error {}
const fail = (m) => { throw new SubmitError(m); };

// owner/name from a GitHub remote address (https or ssh), else null.
function parseRemote(url) {
  const m = /^(?:https:\/\/(?:[^@/\s]+@)?github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]{1,100}?)(?:\.git)?\/?$/.exec(String(url || '').trim());
  return m ? `${m[1]}/${m[2]}` : null;
}

function title(name, version) {
  return `${TITLE}: ${String(name).replace(/\s+/g, ' ').trim().slice(0, 120)} ${version}`;
}

const EMOJI = { repository: '📦', commit: '🔖', folder: '📁', feature: '🆔', version: '🏷️' };
// Table cells: one line, no pipe breaking out of the cell.
const cell = (t) => String(t).replace(/\r?\n/g, ' ').replace(/\|/g, '\\|');

// The modder's own answers (review.json) as a table, their words kept plain:
// no markup, and no @name that would call somebody.
const REVIEW_MAX = 30000;   // of GitHub's 65,536 characters for the whole request
function reviewTable(review) {
  const words = (t) => cell(t).replace(/[*_`<>[\]#~]/g, '\\$&').replace(/@/g, '@\u200b');
  const places = (w) => w.map((x) => `\`${SelfReview.placeText(x)}\``).join(' ');
  const rows = [...review.answers.map((a) => [a.question, a.answer, a.where]), ...review.unsure.map((u) => ['Not sure about', u.text, u.where])]
    .map(([q, a, w]) => `| ${words(q)} | ${words(a)} | ${places(w)} |`);
  const out = [];
  let size = 0;
  for (const row of rows) { size += row.length + 1; if (size > REVIEW_MAX) break; out.push(row); }
  const left = rows.length - out.length;
  return ['### 📝 In the modder\'s own words', '', words(review.summary), '', '| Question | Answer | Where |', '|---|---|---|', ...out,
    ...(left ? ['', `${left} more in ${SelfReview.FILE}.`] : [])].join('\n');
}

// The issue body: a table of the request (the desk reads it), then the checks.
// checks: { summary, lua, notes } from ec-feature check and test. review: the
// answers of a finished review.json.
function body(f, { checks = null, update = false, review = null } = {}) {
  const rows = [
    ['repository', `[${f.repository}](https://github.com/${f.repository})`],
    ['commit', `\`${f.commit}\` · [view](https://github.com/${f.repository}/commit/${f.commit})`],
    ...(f.folder ? [['folder', `\`${f.folder}\``]] : []),
    ['feature', `\`${f.feature}\``],
    ['version', `\`${f.version}\``],
  ];
  const label = Object.fromEntries(FIELDS);
  const parts = [];
  if (update) parts.push(`🔁 **Updated:** please review commit \`${f.commit.slice(0, 7)}\` instead.`);
  parts.push(['| | |', '|---|---|', ...rows.map(([k, v]) => `| ${EMOJI[k]} **${label[k]}** | ${v} |`)].join('\n'));
  if (checks) {
    parts.push(['### 🧪 Checks', '', '| | Check | Result |', '|---|---|---|',
      `| ✅ | ec-feature check | ${cell(checks.summary)} |`,
      checks.lua === 'no Lua' ? '| ➖ | Tests | none (no Lua) |' : `| ✅ | Tests | ${cell(`passed with ${checks.lua}`)} |`,
      ...(checks.notes || []).slice(0, 20).map((n) => `| 👀 | For a closer look | ${cell(n)} |`)].join('\n'));
  }
  if (review) parts.push(reviewTable(review));
  parts.push(`<sub>📤 Sent by ec-feature submit. ${MAINTAINER} answers here and adds the signed build as a release; nothing else is changed.</sub>`);
  return parts.join('\n\n');
}

// The request's fields from an issue body or comment: the table above, or
// "### Heading" sections (written by hand). The first of each wins.
function readFields(text) {
  const byLabel = Object.fromEntries(FIELDS.map(([k, l]) => [l.toLowerCase(), k]));
  const out = {};
  const put = (label, value) => {
    const k = byLabel[label.replace(/[^A-Za-z ]/g, '').trim().toLowerCase()];
    if (!k || k in out) return;
    let v = value.trim();
    const link = /^\[([^\]]*)\]\(/.exec(v), code = /^`([^`]*)`/.exec(v);
    if (link) v = link[1]; else if (code) v = code[1];
    out[k] = v === '_No response_' ? '' : v.trim();
  };
  const t = String(text || '').replace(/\r\n?/g, '\n');
  for (const m of t.matchAll(/^\|([^|\n]*)\|([^\n]*)\|[ \t]*$/gm)) if (/\*\*/.test(m[1])) put(m[1], m[2]);
  for (const part of t.split(/^###[ \t]+/m).slice(1)) {
    const nl = part.indexOf('\n');
    if (nl > 0) put(part.slice(0, nl), part.slice(nl + 1).split(/\n\s*\n/).find((x) => x.trim()) || '');
  }
  return out;
}

// A new issue in your own repository, filled in, for someone without the GitHub CLI.
function formUrl(f, name) {
  return `https://github.com/${f.repository}/issues/new?${new URLSearchParams({ title: title(name, f.version), body: body(f) })}`;
}

// Same request? The same repository and feature id.
function sameRequest(text, f) {
  const x = readFields(text);
  return String(x.repository || '').toLowerCase() === f.repository.toLowerCase() && x.feature === f.feature;
}

// Where this feature stands in git: repository, commit, folder. Throws
// SubmitError with what to do when it is not committed and pushed.
function locate(dir, git, relative) {
  const top = git(['-C', dir, 'rev-parse', '--show-toplevel']);
  if (!top.ok) fail(top.missing ? 'git is not installed. Install Git for Windows, then try again.' : 'This folder is not in a git repository. Put it in a private GitHub repository first (docs/PUBLISHING.md, or ec-feature docs publishing).');
  const root = top.stdout.trim();
  // git status runs the clean filters a repository's own settings name. They are
  // never cloned with it, but a folder copied from someone else brings its
  // .git along: such a program is refused, never run (Git LFS's own are fine).
  for (const scope of ['--local', '--worktree']) {
    const set = git(['-C', root, 'config', scope, '--includes', '--get-regexp', '^filter\\..*\\.(clean|smudge|process)$']);
    const odd = set.ok && set.stdout.split('\n').map((l) => l.trim()).filter(Boolean).find((l) => !/^\S+ git-lfs (clean|smudge|filter-process)( --skip)?( -- %f)?$/.test(l));
    if (odd) fail(`This repository's own git settings run a program on its files (${odd.slice(0, 120)}). If it is yours, move it to your global git settings; if this folder came from someone else, clone the repository fresh.`);
  }
  const folder = relative(root, dir);
  if (folder && !FOLDER_RE.test(folder)) fail(`The feature folder (${folder}) must be at most four plain folder names deep in the repository.`);
  const dirty = git(['-C', root, 'status', '--porcelain', '--', folder || '.']);
  if (!dirty.ok) fail(`git status failed: ${dirty.stderr.trim()}`);
  const changed = dirty.stdout.split('\n').filter((l) => l.trim());
  if (changed.length) fail(`Commit your changes first (what is signed is a commit):\n${changed.slice(0, 5).map((l) => `    ${l.trim()}`).join('\n')}`);
  const head = git(['-C', root, 'rev-parse', 'HEAD']);
  const commit = head.stdout.trim();
  if (!head.ok || !SHA_RE.test(commit)) fail('This repository has no commit yet.');
  const remote = git(['-C', root, 'remote', 'get-url', 'origin']);
  const repository = remote.ok ? parseRemote(remote.stdout) : null;
  if (!repository) fail('The repository\'s origin is not on GitHub. Push it to a private GitHub repository first.');
  const pushed = git(['-C', root, 'branch', '-r', '--contains', commit]);
  if (!pushed.ok || !pushed.stdout.trim()) fail(`Commit ${commit.slice(0, 7)} is not pushed yet: run git push, then submit again.`);
  return { repository, commit, folder };
}

function jsonOf(r) {
  try { return JSON.parse(r.stdout); } catch { return null; }
}

const said = (r) => r.stderr.trim().split('\n')[0] || 'no answer from gh';

// Can the maintainer add a release there? If not, invite them. GitHub has no
// smaller right than writing for that, in a personal private repository none
// smaller at all. Returns true when an invitation was sent.
function invite(repository, { gh, say }) {
  if (repository.split('/')[0].toLowerCase() === MAINTAINER) return false;
  const has = gh(['api', `repos/${repository}/collaborators/${MAINTAINER}/permission`, '--jq', '.permission']);
  if (has.ok && ['admin', 'maintain', 'write'].includes(has.stdout.trim())) return false;
  // an invitation lasts seven days; one that ran out has to go before a new one
  const old = gh(['api', `repos/${repository}/invitations?per_page=100`, '--jq', `.[] | select(.expired and .invitee.login == "${MAINTAINER}") | .id`]);
  for (const id of (old.ok ? old.stdout : '').split('\n').map((x) => x.trim()).filter((x) => /^\d+$/.test(x))) gh(['api', '-X', 'DELETE', `repos/${repository}/invitations/${id}`, '--silent']);
  const add = gh(['api', '-X', 'PUT', `repos/${repository}/collaborators/${MAINTAINER}`, '-f', 'permission=push', '--silent']);
  if (!add.ok) fail(`Could not invite ${MAINTAINER} to ${repository}: ${said(add)}. Add them yourself (Settings → Collaborators, with write access), then submit again.`);
  say(`Invited ${MAINTAINER} to ${repository}, to read the source and add your signed build as a release. GitHub's only access for that also allows writing; nothing else is ever changed. Remove it once you have your build, if you like.`);
  return true;
}

// Open the request (or add to the one already open) with the contributor's gh
// login. Returns { url, updated, invited }, or { manual } when gh is not there
// or not logged in.
function send(f, name, { gh, checks, say, review = null, allowPublic = false }) {
  const who = gh(['api', 'user', '--jq', '.login']);
  const login = who.ok ? who.stdout.trim() : '';
  if (!login) return { manual: formUrl(f, name), why: who.missing ? 'GitHub CLI (gh) not installed' : 'gh is not logged in (gh auth login)' };

  const repo = gh(['api', `repos/${f.repository}`]);
  const info = (repo.ok && jsonOf(repo)) || null;
  if (!info || typeof info.private !== 'boolean') fail(`GitHub does not show ${f.repository} to ${login}: ${said(repo)}. Log in as someone who can (gh auth login).`);
  if (!info.private && !allowPublic) {
    fail(`${f.repository} is public: anyone could take your signed build from it and publish it before you do. Make it private first (on GitHub: Settings → General → Danger Zone → Change visibility), then submit again. If you are happy with public, use ec-feature submit --public.`);
  }
  if (info.archived) fail(`${f.repository} is archived, so nothing can be added to it. Unarchive it in its Settings, then submit again.`);
  if (info.has_issues === false) fail(`Issues are switched off in ${f.repository}, and the request is one. Switch them on (Settings → General → Features → Issues), then submit again.`);
  // its name on GitHub, when it was renamed since you cloned it
  if (REPO_RE.test(info.full_name || '')) f = { ...f, repository: info.full_name };

  const onGitHub = gh(['api', `repos/${f.repository}/commits/${f.commit}`, '--jq', '.sha']);
  if (!onGitHub.ok || onGitHub.stdout.trim() !== f.commit) fail(`GitHub has no commit ${f.commit.slice(0, 7)} in ${f.repository} yet: push it, then submit again.`);

  const invited = invite(f.repository, { gh, say });

  // One issue per feature: a new commit goes on the open one as a comment.
  const mine = gh(['api', `repos/${f.repository}/issues?state=open&creator=${encodeURIComponent(login)}&per_page=100`]);
  const list = jsonOf(mine);
  const open = (Array.isArray(list) ? list : []).find((i) => i && !i.pull_request && typeof i.title === 'string' && i.title.startsWith(TITLE) && sameRequest(i.body, f));
  if (open) {
    const c = gh(['api', `repos/${f.repository}/issues/${open.number}/comments`, '-f', `body=${body(f, { checks, review, update: true })}`, '--jq', '.html_url']);
    if (!c.ok) fail(`Could not add to issue #${open.number}: ${said(c)}`);
    return { url: `https://github.com/${f.repository}/issues/${open.number}`, updated: true, invited };
  }
  const made = gh(['api', `repos/${f.repository}/issues`, '-f', `title=${title(name, f.version)}`, '-f', `body=${body(f, { checks, review })}`, '--jq', '.number']);
  const number = made.stdout.trim();
  if (!made.ok || !/^\d+$/.test(number)) fail(`Could not open the issue: ${said(made)}`);
  return { url: `https://github.com/${f.repository}/issues/${number}`, updated: false, invited };
}

module.exports = { MAINTAINER, TITLE, FIELDS, REPO_RE, SHA_RE, SubmitError, parseRemote, title, body, readFields, formUrl, sameRequest, locate, send };
