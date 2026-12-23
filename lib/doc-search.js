'use strict';

// Which parts of the SDK's docs mention a topic: `ec-feature docs camera`,
// where "camera" is not a page. A part is what stands under one heading; every
// word must be in it. A heading that holds the words comes first, then the
// parts that mention them most.

const fs = require('fs');
const Agents = require('./agents.js');

const SKIP = new Set(['changelog', 'types']);   // what changed, and code

// [{ title, line, text }] of a Markdown page: headings inside code are not ones
function parts(text) {
  const out = [];
  let cur = { title: '', line: 1, text: '' }, code = false;
  text.split(/\r?\n/).forEach((l, i) => {
    if (/^\s*```/.test(l)) code = !code;
    const h = !code && /^#{1,4}\s+(.+?)\s*$/.exec(l);
    if (h) { out.push(cur); cur = { title: h[1].replace(/`/g, ''), line: i + 1, text: '' }; } else cur.text += `${l}\n`;
  });
  out.push(cur);
  return out.filter((p) => p.title || p.text.trim());
}

// A word with its common endings: "cameras" finds "camera" and the other way.
const stem = (w) => (w.length > 3 ? w.replace(/(ies|es|s)$/, '') : w);

// Every word as written; then, with nothing found, by how it begins, so that
// "declaration" finds "declares".
function search(topic, limit = 12) {
  const words = String(topic).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).map(stem);
  const exact = lookFor(words, limit);
  return exact.total ? exact : lookFor(words.map((w) => (w.length > 7 ? w.slice(0, 6) : w)), limit);
}

function lookFor(words, limit) {
  if (!words.length) return { total: 0, hits: [] };
  const hits = [];
  for (const [page, file] of Agents.PAGES) {
    if (SKIP.has(page)) continue;
    for (const p of parts(fs.readFileSync(Agents.abs(file), 'utf8'))) {
      const title = p.title.toLowerCase(), all = `${title}\n${p.text.toLowerCase()}`;
      if (!words.every((w) => all.includes(w))) continue;
      const count = words.reduce((n, w) => n + all.split(w).length - 1, 0);
      hits.push({ page, title: p.title || file, file: Agents.abs(file), line: p.line, score: (words.every((w) => title.includes(w)) ? 1000 : 0) + count });
    }
  }
  hits.sort((a, b) => b.score - a.score);
  return { total: hits.length, hits: hits.slice(0, limit) };
}

module.exports = { search, parts };
