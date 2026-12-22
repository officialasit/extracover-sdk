'use strict';

const fs = require('fs');
const path = require('path');
const { SDK, VERSION } = require('./io.js');
const { readInside, utf8 } = require('./files.js');

// The SDK's library (library/*.lua): reviewed modules a feature copies into
// its own src/ with `add`. A copy starts with LIB_HEAD, which is how `add`
// knows it may update it and `check` knows to compare it with the library.
const LIB = path.join(SDK, 'library');
const LIB_HEAD = '-- ec-feature library: ';
const libNames = () => fs.readdirSync(LIB).filter((f) => /^[a-z][a-z0-9_]{0,31}\.lua$/.test(f)).map((f) => f.slice(0, -4)).sort();
const libText = (name) => fs.readFileSync(path.join(LIB, `${name}.lua`), 'utf8').replace(/\r\n/g, '\n');
const libHeader = (name) => `${LIB_HEAD}${name} (SDK ${VERSION}). Update it with: ec-feature add ${name}\n`;
// What a library module says it is: the first sentence of its opening
// comment, after "name: ".
const libAbout = (name) => {
  const lead = [];
  for (const l of libText(name).split('\n')) { const m = /^--\s?(.*)$/.exec(l); if (!m || !m[1].trim()) break; lead.push(m[1].trim()); }
  const text = lead.join(' ').replace(/^[a-z0-9_]+:\s*/, '');
  const end = text.search(/[.:](\s|$)/);
  return end < 0 ? text : text.slice(0, end);
};
// src/ copies of library modules that differ from the SDK's: [name].
function libChanged(dir) {
  const out = [];
  for (const name of libNames()) {
    let text;
    try { text = utf8(readInside(dir, `src/${name}.lua`, 1024 * 1024, { optional: true }) || Buffer.alloc(0), `src/${name}.lua`).replace(/\r\n/g, '\n'); } catch { continue; }
    if (!text.startsWith(LIB_HEAD)) continue;
    if (text.slice(text.indexOf('\n') + 1) !== libText(name)) out.push(name);
  }
  return out;
}

module.exports = { LIB_HEAD, libNames, libText, libHeader, libAbout, libChanged };
