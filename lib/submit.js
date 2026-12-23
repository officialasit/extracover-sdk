'use strict';

// ec-feature submit: ask for a signed build by opening a "Signing request"
// issue on the SDK repository, with the details the maintainer's Signing Desk
// reads (repository, commit, folder, feature id, version). The issue is
// public; the feature's own repository can stay private.
//
// git and gh are the contributor's own. They are run with the SDK folder as
// the working folder (never the feature folder, which may hold a program
// named git), with prompts off, and git with no fsmonitor command.

const MAINTAINER = 'officialasit';
const INTAKE = 'officialasit/extracover-sdk';
const TITLE = 'Signing request';
const LABEL = 'signing-request';
// The release every signed build is on. Only the maintainer can put a file there.
const SIGNED_TAG = 'signed-builds';
// The headings the issue form (.github/ISSUE_TEMPLATE/signing-request.yml)
// writes, in its order; the desk reads the same ones.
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

// The issue body: a table of the request (the desk reads it), then the checks.
// checks: { summary, lua, notes } from ec-feature check and test.
function body(f, { checks = null, update = false } = {}) {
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
  parts.push(`<sub>📤 Sent by ec-feature submit. A private repository stays private; ${MAINTAINER} only reads it.</sub>`);
  return parts.join('\n\n');
}

// The request's fields from an issue body or comment: the table above, or the
// issue form's "### Heading" sections. The first of each wins.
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

// The issue form, filled in, for someone without the GitHub CLI.
function formUrl(f, name) {
  const q = new URLSearchParams({ template: 'signing-request.yml', title: title(name, f.version) });
  for (const [key] of FIELDS) if (f[key]) q.set(key, f[key]);
  return `https://github.com/${INTAKE}/issues/new?${q}`;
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

// Is this file on the signed-builds release a build of that feature?
// <id>-<version>.c26pack, or with its key's name when signed again.
function signedIs(file, id) {
  if (!file.startsWith(`${id}-`)) return false;
  return /^\d+(\.\d+)+(-[A-Za-z][A-Za-z0-9-]*)?\.c26pack$/.test(file.slice(id.length + 1)) || /^\d+\.c26pack$/.test(file.slice(id.length + 1));
}

function jsonOf(r) {
  try { return JSON.parse(r.stdout); } catch { return null; }
}

// Open the request (or add to the one already open) with the contributor's gh
// login. Returns { url, updated, invited }, or { manual } when gh is not there
// or not logged in.
function send(f, name, { gh, checks, say }) {
  const who = gh(['api', 'user', '--jq', '.login']);
  const login = who.ok ? who.stdout.trim() : '';
  if (!login) return { manual: formUrl(f, name), why: who.missing ? 'GitHub CLI (gh) not installed' : 'gh is not logged in (gh auth login)' };

  const onGitHub = gh(['api', `repos/${f.repository}/commits/${f.commit}`, '--jq', '.sha']);
  if (!onGitHub.ok || onGitHub.stdout.trim() !== f.commit) fail(`GitHub has no commit ${f.commit.slice(0, 7)} in ${f.repository} yet: push it, then submit again.`);

  // An id belongs to the first mod signed with it: one with a build on the
  // signed-builds release. Whose it is stands in its request, closed as
  // completed. A closed request alone proves nothing: anyone can close their own.
  // (Signing checks its own ledger; this only says so before the wait.)
  const release = gh(['api', `repos/${INTAKE}/releases/tags/${SIGNED_TAG}`, '--jq', '.id']);
  const releaseId = release.stdout.trim();
  const files = release.ok && /^\d+$/.test(releaseId) ? gh(['api', '--paginate', `repos/${INTAKE}/releases/${releaseId}/assets?per_page=100`, '--jq', '.[].name']) : { ok: false };
  const signed = files.ok && files.stdout.split('\n').some((n) => signedIs(n.trim(), f.feature));
  const done = !signed ? { ok: false } : gh(['api', '-X', 'GET', 'search/issues', '-f', `q=repo:${INTAKE} is:issue is:closed reason:completed label:${LABEL} in:body "${f.feature}"`, '-f', 'per_page=100']);
  const taken = ((done.ok && jsonOf(done)) || {}).items;
  const owners = (Array.isArray(taken) ? taken : []).map((i) => readFields(i && i.body)).filter((x) => x.feature === f.feature && REPO_RE.test(x.repository || ''));
  // yours when one of them came from this repository, whoever else asked for it
  const other = owners.some((x) => x.repository.toLowerCase() === f.repository.toLowerCase()) ? null : owners[0];
  if (other) fail(`The id "${f.feature}" already belongs to a signed mod (${other.repository}). Give yours another "id" in feature.json, for example with your name in it (${login.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')}-${f.feature}). If that mod is yours too, say so on a request from its repository.`);

  // The maintainer only reads: the signed build comes back on the SDK's own
  // repository. A public repository needs no invitation. Read access is what is
  // asked for; GitHub has that only in an organization's repositories, and gives
  // write in a private one of a personal account, so say which it was.
  let invited = false;
  const own = f.repository.split('/')[0].toLowerCase() === MAINTAINER;
  const isPrivate = own ? null : gh(['api', `repos/${f.repository}`, '--jq', '.private']);
  if (!own && !(isPrivate.ok && isPrivate.stdout.trim() === 'false')) {
    const has = gh(['api', `repos/${f.repository}/collaborators/${MAINTAINER}`, '--silent']);
    if (!has.ok) {
      const add = gh(['api', '-X', 'PUT', `repos/${f.repository}/collaborators/${MAINTAINER}`, '-f', 'permission=pull', '--jq', '.permissions']);
      if (!add.ok) fail(`Could not add ${MAINTAINER} as a collaborator on ${f.repository}: ${add.stderr.trim().split('\n')[0]}. Add them in the repository's Settings → Collaborators, then submit again.`);
      invited = true;
      const read = add.stdout.trim() === 'read';
      say(`Invited ${MAINTAINER} to ${f.repository} ${read ? 'with read access' : 'as a collaborator'}, so the source can be read.${read ? '' : ' GitHub has no read-only access for a private repository of a personal account, so the invitation also allows writing; nothing is ever pushed.'} Remove it once your signed build is out, if you like.`);
    }
  }

  // One issue per feature: a new commit goes on the open one as a comment.
  const mine = gh(['api', `repos/${INTAKE}/issues?state=open&creator=${encodeURIComponent(login)}&per_page=100`]);
  const open = (jsonOf(mine) || []).find((i) => i && !i.pull_request && typeof i.title === 'string' && i.title.startsWith(TITLE) && sameRequest(i.body, f));
  if (open) {
    const c = gh(['api', `repos/${INTAKE}/issues/${open.number}/comments`, '-f', `body=${body(f, { checks, update: true })}`, '--jq', '.html_url']);
    if (!c.ok) fail(`Could not add to issue #${open.number}: ${c.stderr.trim().split('\n')[0]}`);
    return { url: `https://github.com/${INTAKE}/issues/${open.number}`, updated: true, invited };
  }
  const made = gh(['api', `repos/${INTAKE}/issues`, '-f', `title=${title(name, f.version)}`, '-f', `body=${body(f, { checks })}`, '-f', `labels[]=${LABEL}`, '--jq', '.number']);
  const number = made.stdout.trim();
  if (!made.ok || !/^\d+$/.test(number)) fail(`Could not open the issue: ${made.stderr.trim().split('\n')[0] || 'no answer from gh'}`);
  return { url: `https://github.com/${INTAKE}/issues/${number}`, updated: false, invited };
}

module.exports = { MAINTAINER, INTAKE, TITLE, LABEL, FIELDS, REPO_RE, SHA_RE, SubmitError, parseRemote, title, body, readFields, formUrl, sameRequest, signedIs, locate, send };
