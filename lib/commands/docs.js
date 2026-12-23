'use strict';

const fs = require('fs');
const path = require('path');
const Agents = require('../agents.js');
const { search } = require('../doc-search.js');
const { VERSION, say, die, flag, positional } = require('../cli/io.js');

// docs [page or topic] [--path]: the SDK's docs, for a person or a coding
// agent working in a feature folder away from the SDK. A word that is not a
// page's name lists the parts of the docs about it.
function docs(...args) {
  const onlyPath = flag(args, '--path');
  const name = positional(args, 6, 'Usage: ec-feature docs [page or topic] [--path]').join(' ');
  if (!name) {
    if (onlyPath) { say(Agents.SDK); return; }
    say(`The Extra Cover SDK ${VERSION} is in ${Agents.SDK}`);
    say('Pages (ec-feature docs <page> prints one, --path says where it is):');
    const w = Math.max(...Agents.PAGES.map(([p]) => p.length));
    for (const [p, file, about] of Agents.PAGES) say(`  ${p.padEnd(w)}  ${about}\n  ${' '.repeat(w)}  ${Agents.abs(file)}`);
    say('Not sure where to look? ec-feature docs <topic> (camera, crowd, pause menu) lists the parts about it.');
    say(`Examples: ${path.join(Agents.SDK, 'examples')} (one folder each; ec-feature docs examples says what each shows)`);
    return;
  }
  const pg = Agents.page(name);
  if (!pg) {
    const pages = `Pages: ${Agents.PAGES.map(([p]) => p).join(', ')}.`;
    const found = onlyPath ? { total: 0 } : search(name);
    if (!found.total) die(`No page "${name}"${onlyPath ? '' : ', and no page mentions it'}. ${pages}`);
    say(`No page is called "${name}". The docs mention it here${found.total > found.hits.length ? ` (the best ${found.hits.length} of ${found.total})` : ''}:`);
    for (const h of found.hits) say(`  ${h.title}\n      ec-feature docs ${h.page}, line ${h.line}: ${h.file}`);
    say('In your own game files: ec-feature find <name>, --events or --text "<word>".');
    return;
  }
  const file = Agents.abs(pg[1]);
  if (onlyPath) { say(file); return; }
  say(`<!-- ${file} -->`);
  process.stdout.write(fs.readFileSync(file, 'utf8'));
}

module.exports = docs;
