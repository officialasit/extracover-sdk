'use strict';

const fs = require('fs');
const path = require('path');
const { say, die, flag, positional } = require('../cli/io.js');
const { LIMITS, readInside } = require('../cli/files.js');
const { LIB_HEAD, libNames, libText, libHeader, libAbout } = require('../cli/library.js');

// add <module> [folder]: copy a module of the SDK's library into src/. It
// becomes part of the feature's own source, reviewed and signed with it.
function add(...args) {
  const names = libNames();
  if (flag(args, '--list')) {
    say('Library modules (ec-feature add <module>):');
    for (const n of names) say(`  ${n.padEnd(10)} ${libAbout(n)}`);
    return;
  }
  const usage = `Usage: ec-feature add <module> [folder]   (modules: ${names.join(', ')}; --list says what each does)`;
  const [name, folder] = positional(args, 2, usage);
  if (!name || !names.includes(name)) die(usage);
  const dir = path.resolve(folder || '.');
  if (readInside(dir, 'feature.json', LIMITS.json, { optional: true }) === null) die(`${dir} has no feature.json: run add in your feature's folder.`);
  if (readInside(dir, 'hooks.json', LIMITS.json, { optional: true }) === null) die('This feature has no hooks.json: a feature made only of UI edits has no Lua to add to.');
  // a feature folder may come from someone else: never write through a link
  const src = path.join(dir, 'src');
  const dest = path.join(src, `${name}.lua`);
  for (const p of [src, dest]) {
    let st = null;
    try { st = fs.lstatSync(p); } catch { /* not there yet */ }
    if (st && st.isSymbolicLink()) die(`${path.relative(dir, p)} is a link: add writes only plain folders and files.`);
    if (st && p === src && !st.isDirectory()) die('src is not a folder.');
    if (st && p === dest && !st.isFile()) die(`src/${name}.lua is not a file.`);
  }
  let updating = false;
  if (fs.existsSync(dest)) {
    const had = fs.readFileSync(dest, 'utf8');
    if (!had.startsWith(LIB_HEAD)) die(`src/${name}.lua is your own file. Rename it (and its use("${name}") calls), then add the library's ${name}.`);
    updating = true;
  }
  fs.mkdirSync(src, { recursive: true });
  fs.writeFileSync(dest, libHeader(name) + libText(name));
  say(`${updating ? 'Updated' : 'Added'} src/${name}.lua. Load it with use("${name}"); how to use it is at the top of the file.`);
  say('It is part of your feature\'s source now: your tests cover it, and the signing review reads it with the rest.');
}

module.exports = add;
