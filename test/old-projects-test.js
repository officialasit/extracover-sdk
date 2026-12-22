#!/usr/bin/env node
'use strict';
// A project made with any released SDK still passes with this one, unchanged
// (docs/COMPATIBILITY.md: failing it would take a major version). Takes each
// release's examples from its git tag, with their own tests, and runs this
// SDK's `test` on them.
//   node test/old-projects-test.js
const fs = require('fs'), os = require('os'), path = require('path');
const { spawn, spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const { findLua } = require('../lib/lua.js');
const step = findLua() ? 'test' : 'check';   // without LuaJIT: the rules, not the features' own tests
const git = (...a) => spawnSync('git', ['-C', ROOT, ...a], { encoding: 'utf8' });
const tags = (git('tag', '--list', 'v*').stdout || '').split(/\s+/).filter((t) => /^v\d+\.\d+\.\d+(-beta\.\d+)?$/.test(t)).sort();
if (!tags.length) {
  console.log('SKIP: no release tags in this clone (git fetch --tags)');
  process.exit(process.env.CI ? 1 : 0);   // CI fetches them: a skip there is a failure
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ec-old-projects-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));

const jobs = [];
for (const tag of tags) {
  // file by file through git: no tar, which Windows and Linux spell differently
  const files = git('ls-tree', '-r', '--name-only', tag, 'examples/').stdout.split('\n').filter(Boolean);
  for (const f of files) {
    const to = path.join(tmp, tag, f);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.writeFileSync(to, spawnSync('git', ['-C', ROOT, 'show', `${tag}:${f}`], { maxBuffer: 1 << 26 }).stdout);
  }
  for (const f of files) if (/^examples\/[^/]+\/feature\.json$/.test(f)) jobs.push({ tag, name: f.split('/')[1], dir: path.join(tmp, tag, path.dirname(f)) });
}

const run = (j) => new Promise((done) => {
  let out = '';
  const p = spawn(process.execPath, [path.join(ROOT, 'bin', 'ec-feature.js'), step, j.dir], { windowsHide: true });
  p.stdout.on('data', (d) => { out += d; });
  p.stderr.on('data', (d) => { out += d; });
  p.on('close', (code) => done({ ...j, code, out }));
});

(async () => {
  const queue = jobs.slice(), bad = [];
  await Promise.all(Array.from({ length: 4 }, async () => { for (let j; (j = queue.shift());) { const r = await run(j); if (r.code) bad.push(r); } }));
  for (const r of bad) console.log(`FAIL ${r.name}, made with ${r.tag}, passed then and fails now:\n${r.out.trim().split('\n').slice(-12).map((l) => `    ${l}`).join('\n')}`);
  console.log(`old-projects-test: ${jobs.length - bad.length} of ${jobs.length} example features from ${tags.join(', ')} pass unchanged${step === 'check' ? ' (check only: no LuaJIT here)' : ''}`);
  process.exit(bad.length || !jobs.length ? 1 : 0);
})();
