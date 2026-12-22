#!/usr/bin/env node
'use strict';

// The version of a release, in every file that says it. The Release workflow
// runs this; nothing here talks to GitHub.
//   node scripts/release.js <beta|patch|minor|major> --date YYYY-MM-DD [--dry] [--notes <file>]
// Prints the new version. Without --dry it writes package.json, moves the
// changelog's Unreleased notes under the version, and holds what this version's
// parts accept (test/released-parts.json).

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const REPO = 'https://github.com/officialasit/extracover-sdk';

// 0.3.0: beta 0.4.0-beta.1, patch 0.3.1, minor 0.4.0, major 1.0.0
// 0.4.0-beta.1: beta 0.4.0-beta.2, patch or minor 0.4.0, major 1.0.0
function next(version, bump) {
  const m = /^(\d+)\.(\d+)\.(\d+)(?:-beta\.(\d+))?$/.exec(version);
  if (!m) throw new Error(`package.json's version is not one this script knows: ${version}`);
  const [a, b, c] = m.slice(1, 4).map(Number), beta = m[4] === undefined ? null : Number(m[4]);
  if (bump === 'beta') return beta === null ? `${a}.${b + 1}.0-beta.1` : `${a}.${b}.${c}-beta.${beta + 1}`;
  if (bump === 'major') return beta !== null && b === 0 && c === 0 ? `${a}.0.0` : `${a + 1}.0.0`;
  if (bump === 'minor') return beta !== null && c === 0 ? `${a}.${b}.0` : `${a}.${b + 1}.0`;
  if (bump === 'patch') return beta !== null ? `${a}.${b}.${c}` : `${a}.${b}.${c + 1}`;
  throw new Error('the bump is beta, patch, minor or major');
}

// Unreleased becomes the version's section. Returns the changelog and the
// release's notes; a release that ends its betas has their notes too.
function changelog(text, version, was, date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) throw new Error('--date is YYYY-MM-DD');
  const at = text.split(/^(?=## \[)/m);
  const i = at.findIndex((s) => s.startsWith('## [Unreleased]'));
  if (i < 0) throw new Error('CHANGELOG.md has no Unreleased section');
  // the last section runs into the links at the end of the file
  const body = (s) => s.replace(/^## .*\n/, '').replace(/^\[[^\]]+\]: http[\s\S]*/m, '').trim();
  const fresh = body(at[i]);
  const betas = /-beta/.test(version) ? [] : at.filter((s) => s.startsWith(`## [${version}-beta.`));
  if (!fresh && !betas.length) throw new Error('CHANGELOG.md has nothing under Unreleased: write what this release changes first');
  const head = `## [Unreleased]\n\n## [${version}] - ${date}\n\n${fresh || `As ${was}.`}\n\n`;
  const out = [...at.slice(0, i), head, ...at.slice(i + 1)].join('')
    .replace(/^\[Unreleased\]: .*$/m, `[Unreleased]: ${REPO}/compare/v${version}...HEAD\n[${version}]: ${REPO}/compare/v${was}...v${version}`);
  if (!out.includes(`[${version}]: ${REPO}`)) throw new Error('CHANGELOG.md has no [Unreleased] link at its end');
  return { text: out, notes: [fresh, ...betas.map(body)].filter(Boolean).join('\n\n') };
}

function release({ root, bump, date, dry = false }) {
  const pkgFile = path.join(root, 'package.json'), logFile = path.join(root, 'CHANGELOG.md');
  const pkg = fs.readFileSync(pkgFile, 'utf8'), was = JSON.parse(pkg).version;
  const version = next(was, bump);
  const log = changelog(fs.readFileSync(logFile, 'utf8').replace(/\r\n/g, '\n'), version, was, date);
  if (!dry) {
    fs.writeFileSync(pkgFile, pkg.replace(`"version": "${was}"`, `"version": "${version}"`));
    if (JSON.parse(fs.readFileSync(pkgFile, 'utf8')).version !== version) throw new Error('package.json did not take the version');
    fs.writeFileSync(logFile, log.text);
    execFileSync(process.execPath, [path.join(root, 'lib', 'generate.js'), '--release', version], { stdio: 'pipe' });
  }
  return { version, notes: log.notes };
}

module.exports = { next, changelog, release };

if (require.main === module) {
  const a = process.argv.slice(2), opt = (n) => (a.includes(n) ? a[a.indexOf(n) + 1] : null);
  try {
    const r = release({ root: path.resolve(__dirname, '..'), bump: a[0], date: opt('--date'), dry: a.includes('--dry') });
    if (opt('--notes')) fs.writeFileSync(opt('--notes'), `${r.notes}\n`);
    console.log(r.version);
  } catch (err) { console.error(err.message); process.exit(1); }
}
