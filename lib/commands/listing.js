'use strict';

const fs = require('fs');
const path = require('path');
const Listing = require('../listing.js');
const { say, die, positional } = require('../cli/io.js');
const check = require('./check.js');

// listing [folder]: the GameBanana page's text, printed and in dist/
function listing(...args) {
  const [folder] = positional(args, 1, 'Usage: ec-feature listing [folder]');
  const dir = path.resolve(folder || '.');
  const r = check(dir);
  const l = Listing.listing(r);
  const dist = path.join(dir, 'dist');
  try {
    const st = fs.lstatSync(dist);
    if (st.isSymbolicLink() || !st.isDirectory()) die('dist must be a plain folder (not a link); remove it and try again.');
  } catch (err) { if (err.code === 'ENOENT') fs.mkdirSync(dist); else throw err; }
  const out = path.join(dist, 'listing.txt');
  try { fs.unlinkSync(out); } catch { /* not there */ }
  fs.writeFileSync(out, `${l.title}\n\n${l.text}`, { flag: 'wx' });
  say('');
  say(`Title: ${l.title}`);
  say('');
  say(l.text);
  say('Before you publish:');
  for (const n of l.notes) say(`  - ${n}`);
  say(`Saved as ${out}`);
  return l;
}

module.exports = listing;
