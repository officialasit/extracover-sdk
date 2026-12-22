'use strict';

const fs = require('fs');
const path = require('path');
const Agents = require('../agents.js');
const { VERSION, say, die, flag, positional } = require('../cli/io.js');

// docs [page] [--path]: the SDK's docs, for a person or a coding agent
// working in a feature folder away from the SDK.
function docs(...args) {
  const onlyPath = flag(args, '--path');
  const [name] = positional(args, 1, 'Usage: ec-feature docs [page] [--path]');
  if (!name) {
    if (onlyPath) { say(Agents.SDK); return; }
    say(`The Extra Cover SDK ${VERSION} is in ${Agents.SDK}`);
    say('Pages (ec-feature docs <page> prints one, --path says where it is):');
    const w = Math.max(...Agents.PAGES.map(([p]) => p.length));
    for (const [p, file, about] of Agents.PAGES) say(`  ${p.padEnd(w)}  ${about}\n  ${' '.repeat(w)}  ${Agents.abs(file)}`);
    say(`Examples: ${path.join(Agents.SDK, 'examples')} (one folder each; ec-feature docs examples says what each shows)`);
    return;
  }
  const pg = Agents.page(name);
  if (!pg) die(`No page "${name}". Pages: ${Agents.PAGES.map(([p]) => p).join(', ')}.`);
  const file = Agents.abs(pg[1]);
  if (onlyPath) { say(file); return; }
  say(`<!-- ${file} -->`);
  process.stdout.write(fs.readFileSync(file, 'utf8'));
}

module.exports = docs;
