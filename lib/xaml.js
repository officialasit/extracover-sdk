'use strict';

// A small XAML reader for ec-feature preview: well-formed XML (check has
// proved it with Ui.wellFormed) into a tree of
//   { tag, attrs: { name: value }, children: [...], text, start, end }
// with offsets into the text (start, end, and tagEnd: the end of its own
// tag), so preview can tell which elements an edit added or changed. No
// DTDs or entities beyond XML's five and character numbers (the game's
// XAML and ui.json allow nothing else).

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (s) => s.replace(/&(#x[0-9A-Fa-f]{1,6}|#[0-9]{1,7}|amp|lt|gt|quot|apos);/g, (m, r) => {
  if (r[0] !== '#') return NAMED[r];
  const n = r[1] === 'x' ? parseInt(r.slice(2), 16) : parseInt(r.slice(1), 10);
  return n <= 0x10ffff ? String.fromCodePoint(n) : '';
});

const MAX_NODES = 200000;

function parse(text) {
  const t = String(text).replace(/^﻿/, '');
  const root = { tag: '#document', attrs: {}, children: [], text: '', start: 0, end: t.length };
  const stack = [root];
  let i = 0, nodes = 0;
  while (i < t.length) {
    const lt = t.indexOf('<', i);
    const chunk = t.slice(i, lt < 0 ? t.length : lt);
    if (chunk.trim()) stack[stack.length - 1].text += decode(chunk);
    if (lt < 0) break;
    if (t.startsWith('<!--', lt)) { const e = t.indexOf('-->', lt + 4); i = e < 0 ? t.length : e + 3; continue; }
    if (t.startsWith('<![CDATA[', lt)) { const e = t.indexOf(']]>', lt); stack[stack.length - 1].text += t.slice(lt + 9, e < 0 ? t.length : e); i = e < 0 ? t.length : e + 3; continue; }
    if (t.startsWith('<?', lt) || t.startsWith('<!', lt)) { const e = t.indexOf('>', lt); i = e < 0 ? t.length : e + 1; continue; }
    let j = lt + 1, q = null;
    for (; j < t.length; j++) { const c = t[j]; if (q) { if (c === q) q = null; } else if (c === '"' || c === "'") q = c; else if (c === '>') break; }
    const raw = t.slice(lt + 1, j);
    i = j + 1;
    if (raw.startsWith('/')) {
      const el = stack.pop();
      if (el) el.end = i;
      if (!stack.length) throw new Error('XAML: a closing tag closes nothing');
      continue;
    }
    const self = raw.endsWith('/');
    const body = self ? raw.slice(0, -1) : raw;
    const name = /^\s*([^\s/>]+)/.exec(body);
    if (!name) throw new Error('XAML: a tag with no name');
    if (++nodes > MAX_NODES) throw new Error('XAML: too many elements');
    const attrs = {};
    for (const m of body.slice(name[0].length).matchAll(/([^\s=]+)\s*=\s*("([^"]*)"|'([^']*)')/g)) attrs[m[1]] = decode(m[3] !== undefined ? m[3] : m[4]);
    const el = { tag: name[1], attrs, children: [], text: '', start: lt, end: i, tagEnd: i };
    stack[stack.length - 1].children.push(el);
    if (!self) stack.push(el);
  }
  const top = root.children.find((c) => !c.tag.startsWith('#'));
  if (!top) throw new Error('XAML: no root element');
  return top;
}

// The tag without its prefix (local:paFoo -> paFoo) and the prefix.
const local = (tag) => { const c = tag.indexOf(':'); return c < 0 ? tag : tag.slice(c + 1); };
const prefix = (tag) => { const c = tag.indexOf(':'); return c < 0 ? '' : tag.slice(0, c); };

// Every element, depth first.
function* walk(el, depth = 0) {
  yield { el, depth };
  for (const c of el.children) yield* walk(c, depth + 1);
}

module.exports = { parse, decode, local, prefix, walk };
