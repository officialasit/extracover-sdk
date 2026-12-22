#!/usr/bin/env node
'use strict';

// Everything written from the parts (parts/), which are the only place a part is
// described: the JSON Schemas and the types editors use (with the hand-written
// basics in basics/), and the parts' own digest, which Extra Cover's copy is held to.
//   npm run parts            write them
//   npm run parts -- --check say which are out of date
//   npm run parts -- --release <version>  also hold what this release accepts
const crypto = require('crypto'), fs = require('fs'), path = require('path');
const Parts = require('./parts/index.js');

const LIB = __dirname, TEMPLATE = path.join(LIB, '..', 'template');
const read = (...p) => fs.readFileSync(path.join(...p), 'utf8').replace(/\r\n/g, '\n');

function schema(name, from) {
  const s = JSON.parse(read(LIB, 'basics', `${name}.schema.json`));
  for (const p of Parts.FIELDS.filter((x) => x.from === from)) s.properties[p.field] = p.flag ? { type: 'boolean', description: p.gives } : p.schema;
  for (const [now, old] of Object.entries(Parts.WERE[from])) s.properties[old] = { ...s.properties[now], description: `The old name of "${now}". It still works.`, deprecated: true };
  return `${JSON.stringify(s, null, 2)}\n`;
}
// info's fields, each once, with the moments that have it
function momentFields() {
  const all = new Map();
  for (const [m, has] of Object.entries(Parts.byId('moments').INFO)) for (const [k, [type, what]] of Object.entries(has)) {
    const f = all.get(k) || all.set(k, { type, says: new Map() }).get(k);
    f.says.set(what, [...(f.says.get(what) || []), m]);
  }
  return [...all].map(([k, f]) => `---@field ${k}? ${f.type}  ${[...f.says].map(([what, ms]) => `${ms.join(', ')}: ${what}`).join('. ')}.`).join('\n');
}
const textSizes = () => Object.keys(Parts.byId('overlay').TEXT_SIZES).map((s) => `"${s}"`).join('|');
const types = () => read(LIB, 'basics', 'extracover.lua').replace('{{MOMENT_FIELDS}}', momentFields).replace('{{TEXT_SIZES}}', textSizes).replace('-- PARTS', () => Parts.LIST.flatMap((p) => Object.entries(p.types || {}).map(([n, t]) => `---@field ${n}? ${t}`)).join('\n'));
function digest(dir = path.join(LIB, 'parts'), also = [path.join(LIB, 'capabilities.js'), path.join(LIB, 'speed.js')]) {
  const h = crypto.createHash('sha256');
  for (const f of [...fs.readdirSync(dir).filter((x) => x.endsWith('.js')).sort().map((x) => path.join(dir, x)), ...also]) h.update(`${path.basename(f)}\0${fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n')}\0`);
  return `${h.digest('hex')}\n`;
}

// What a released Extra Cover accepts from each part: its options and limits, not
// its words. test/released-parts.json holds the last public release's
// (npm run parts -- --release <version>, which the release workflow runs).
const WORDS = new Set(['id', 'tier', 'player', 'review', 'gives', 'adds']);
const plain = (v) => (v instanceof RegExp ? String(v) : Array.isArray(v) ? v.map(plain) : v instanceof Set ? [...v].map(plain)
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([k, x]) => k !== 'description' && typeof x !== 'function').map(([k, x]) => [k, plain(x)])) : v);
const surface = (list = Parts.LIST) => Object.fromEntries(list.map((p) => [p.id, plain(Object.fromEntries(Object.entries(p).filter(([k]) => !WORDS.has(k))))]));
// An option added to a part an older Extra Cover already has is refused there as
// "files are damaged", or quietly does nothing. A part of its own (adds: ['input'],
// as pad.js is to input) puts its name in "needs", and the player is told to update.
function changedParts(released, list = Parts.LIST) {
  const now = surface(list), out = [];
  for (const [id, was] of Object.entries(released)) {
    if (!now[id]) out.push(`${id}: this part was in a release and is gone. A name never stops working.`);
    else if (JSON.stringify(now[id]) !== JSON.stringify(was) && !list.some((p) => !(p.id in released) && (p.adds || []).includes(id))) {
      out.push(`${id}: what it accepts is not what the last release accepts. Put the new option in a part of its own with adds: ['${id}'] (see pad.js), so an older Extra Cover says it needs an update.`);
    }
  }
  return out;
}
const RELEASED = path.join(LIB, '..', 'test', 'released-parts.json');

const files = () => ({
  [path.join(TEMPLATE, 'schema', 'feature.schema.json')]: schema('feature', 'feature'),
  [path.join(TEMPLATE, 'schema', 'hooks.schema.json')]: schema('hooks', 'hooks'),
  [path.join(TEMPLATE, 'types', 'extracover.lua')]: types(),
  [path.join(LIB, 'parts', 'DIGEST')]: digest(),
});
// the files that are not what the parts say
const stale = () => Object.entries(files()).filter(([f, text]) => !fs.existsSync(f) || fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n') !== text).map(([f]) => path.relative(path.join(LIB, '..'), f));

module.exports = { files, stale, digest, surface, changedParts, RELEASED };
if (require.main === module) {
  const old = stale();
  if (process.argv.includes('--check')) { console.log(old.length ? `Out of date: ${old.join(', ')}. Run: npm run parts` : 'Up to date.'); process.exit(old.length ? 1 : 0); }
  const rel = process.argv.indexOf('--release');
  if (rel > 0) {
    const version = process.argv[rel + 1] || '';
    if (!/^\d+\.\d+\.\d+(-beta\.\d+)?$/.test(version)) { console.error('usage: npm run parts -- --release <version>'); process.exit(1); }
    fs.writeFileSync(RELEASED, `${JSON.stringify({ version, parts: surface() }, null, 1)}\n`);
    console.log(`Held what ${version} accepts.`);
  }
  for (const [f, text] of Object.entries(files())) fs.writeFileSync(f, text);
  console.log(old.length ? `Wrote ${old.join(', ')}.` : 'Already up to date.');
}
