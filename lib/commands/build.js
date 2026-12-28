'use strict';

const fs = require('fs');
const path = require('path');
const { zip } = require('../zip.js');
const { VERSION, say, die, positional, needsLua } = require('../cli/io.js');
const check = require('./check.js');

function build(...args) {
  const [folder] = positional(args, 1, 'Usage: ec-feature build [folder]');
  const dir = path.resolve(folder || '.');
  const r = check(dir);
  // never a pack of Lua nothing has compiled: it would install and then fail in the game
  if (!r.uiOnly && !r.lua) die(needsLua('build (it checks that your Lua compiles)'));
  const manifest = { ...r.manifest, builtWith: { tool: 'ec-feature', version: VERSION } };
  const data = r.recipe.data ? { data: Object.fromEntries(Object.keys(r.recipe.data).sort().map((n) => [n, r.data[n].toString('base64')])) } : {};
  const entries = [{ name: 'feature.dat', data: Buffer.from(JSON.stringify({ format: 1, recipe: r.recipe, ...(r.uiOnly ? {} : { source: r.source }), ...data }), 'utf8') }];
  // over 20 MB: the pack says so, and an older Extra Cover asks for an update
  if (entries[0].data.length > 20 * 1024 * 1024) manifest.feature = { ...manifest.feature, format: 2 };
  if (r.cover) {
    manifest.thumbnail = 'cover.png';
    entries.push({ name: 'cover.png', data: r.cover });
  }
  entries.push({ name: 'manifest.json', data: Buffer.from(JSON.stringify(manifest, null, 2), 'utf8') });
  // dist/ must be a real folder inside the feature folder; the pack is
  // written beside it and renamed into place, never through a link.
  const dist = path.join(dir, 'dist');
  try {
    const st = fs.lstatSync(dist);
    if (st.isSymbolicLink() || !st.isDirectory()) die('dist must be a plain folder (not a link); remove it and build again.');
  } catch (err) { if (err.code === 'ENOENT') fs.mkdirSync(dist); else throw err; }
  if (!fs.realpathSync(dist).toLowerCase().startsWith(fs.realpathSync(dir).toLowerCase() + path.sep)) die('dist leads outside the feature folder.');
  const out = path.join(dist, `${r.recipe.id}-${r.recipe.version}.c26pack`);
  const tmp = path.join(dist, `.ec-build-${process.pid}.tmp`);
  try {
    fs.writeFileSync(tmp, zip(entries), { flag: 'wx' });
    try { if (fs.lstatSync(out).isSymbolicLink()) fs.unlinkSync(out); } catch { /* not there */ }
    fs.renameSync(tmp, out);
  } catch (err) {
    try { fs.unlinkSync(tmp); } catch { /* never written, or renamed */ }
    die(`Could not write ${out}: ${err.message}${err.code === 'EBUSY' || err.code === 'EPERM' ? ' (is it open in another program?)' : ''}`);
  }
  say(`Built ${out}`);
  say('Unsigned: it installs only in Extra Cover\'s developer mode (Settings → Troubleshooting), from this file.');
  return r;
}

module.exports = build;
