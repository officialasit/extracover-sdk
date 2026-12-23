'use strict';

// review.json: the modder's own answers about their mod, written before they
// ask for a signed build (ec-feature review). It says what the code does and
// where; never whether it should be signed. It is optional, it is the modder's
// word and not evidence, and it is never part of what is signed or packed.
//
// The SDK and Extra Cover's signing read it with this same file.

const crypto = require('crypto');

const FILE = 'review.json';
const FORMAT = 1;
const LIMITS = { bytes: 64 * 1024, summary: 1000, answers: 40, question: 700, answer: 1200, where: 10, unsure: 20 };
const ID_RE = /^[a-z][a-z0-9-]{0,39}$/;
const WHERE_RE = /^((?:feature|hooks|ui)\.json|src\/[a-z][a-z0-9_]{0,31}\.lua|data\/[a-z0-9][a-z0-9_.-]{0,57})(?::([1-9]\d{0,5}))?$/;
const KEYS = { top: ['format', 'feature', 'version', 'source', 'summary', 'answers', 'unsure'], answer: ['id', 'question', 'answer', 'where'], unsure: ['text', 'where'] };

// What the answers are about: the files that make the mod. Not the cover, the
// tests, the traces or review.json itself.
const covers = (rel) => /^(?:(?:feature|hooks|ui)\.json|src\/[^/]+\.lua|data\/[^/]+)$/.test(rel);

// One fingerprint for those files ({ name: Buffer }). Line endings do not
// count: git may store them differently from the folder on Windows.
function sourceHash(files) {
  const h = crypto.createHash('sha256');
  for (const rel of Object.keys(files).filter(covers).sort()) {
    const text = Buffer.from(files[rel].toString('latin1').replace(/\r\n/g, '\n'), 'latin1');
    h.update(`${rel}\0${crypto.createHash('sha256').update(text).digest('hex')}\n`);
  }
  return h.digest('hex');
}

// Plain text: no control characters, and none that reorder what is read.
const HIDDEN = new RegExp(`[${[[0, 8], [11, 31], [127, 159], [0x200b, 0x200f], [0x2028, 0x202e], [0x2066, 0x2069], [0xfeff, 0xfeff]]
  .map(([a, b]) => `\\u${a.toString(16).padStart(4, '0')}-\\u${b.toString(16).padStart(4, '0')}`).join('')}]`, 'g');
const clean = (t) => t.replace(/\r\n?/g, '\n').replace(HIDDEN, '').trim();

// Read review.json (a Buffer) against the files it is about. Returns
//   { state: 'ok', review }            complete, and about this code
//   { state: 'old', review }           complete, but the code changed since
//   { state: 'unfinished', problems }  some answers are still empty
//   { state: 'bad', problems }         not a review.json
function read(buf, files, { id, version }) {
  const bad = (...problems) => ({ state: 'bad', problems });
  if (buf.length > LIMITS.bytes) return bad(`it is larger than ${LIMITS.bytes / 1024} KB`);
  let d;
  try { d = JSON.parse(buf.toString('utf8').replace(/^\uFEFF/, '')); } catch { return bad('it is not valid JSON'); }
  const isObject = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
  if (!isObject(d)) return bad('it is not a review.json');
  if (d.format !== FORMAT) return bad(`"format" must be ${FORMAT}`);
  const problems = [], empty = [];
  const keys = (o, allowed, at) => {
    for (const k of Object.keys(o)) if (!allowed.includes(k)) problems.push(`${at}"${clean(k).slice(0, 40)}" does not belong here: the answers say what the code does, never whether it should be signed`);
  };
  const text = (v, max, at) => {
    if (typeof v !== 'string') { problems.push(`${at} must be text`); return ''; }
    const t = clean(v);
    if (t.length > max) problems.push(`${at} is longer than ${max} characters`);
    return t;
  };
  const where = (v, at) => {
    if (v === undefined) return [];
    if (!Array.isArray(v) || v.length > LIMITS.where) { problems.push(`${at}: "where" is a list of at most ${LIMITS.where} places`); return []; }
    return v.map((w) => {
      const m = typeof w === 'string' ? WHERE_RE.exec(w.trim()) : null;
      if (!m || !(m[1] in files)) { problems.push(`${at}: "${clean(String(w)).slice(0, 80)}" is not a place in this mod (write it as src/feature.lua:27)`); return null; }
      if (m[2] && Number(m[2]) > files[m[1]].toString('latin1').split('\n').length) { problems.push(`${at}: ${m[1]} has no line ${m[2]}`); return null; }
      return { file: m[1], ...(m[2] ? { line: Number(m[2]) } : {}) };
    }).filter(Boolean);
  };
  const list = (v, max, name) => {
    if (v === undefined && name === 'unsure') return [];
    if (!Array.isArray(v) || v.length > max || !v.every(isObject)) { problems.push(`"${name}" is a list of at most ${max}`); return []; }
    return v;
  };
  keys(d, KEYS.top, '');
  if (d.feature !== id) problems.push(`it is about "${clean(String(d.feature)).slice(0, 40)}", not ${id}`);
  const summary = text(d.summary, LIMITS.summary, '"summary"');
  if (!summary) empty.push('summary');
  const seen = new Set();
  const answers = list(d.answers, LIMITS.answers, 'answers').map((a, i) => {
    const at = `answer ${i + 1}`;
    keys(a, KEYS.answer, `${at}: `);
    if (!ID_RE.test(a.id) || seen.has(a.id)) problems.push(`${at}: "id" must be the question's own, once`);
    seen.add(a.id);
    const out = { id: String(a.id).slice(0, 40), question: text(a.question, LIMITS.question, `${at}: "question"`), answer: text(a.answer, LIMITS.answer, `${at}: "answer"`), where: where(a.where, at) };
    if (!out.answer) empty.push(out.id);
    return out;
  });
  const unsure = list(d.unsure, LIMITS.unsure, 'unsure').map((u, i) => {
    keys(u, KEYS.unsure, `unsure ${i + 1}: `);
    return { text: text(u.text, LIMITS.answer, `unsure ${i + 1}: "text"`), where: where(u.where, `unsure ${i + 1}`) };
  }).filter((u) => u.text);
  if (problems.length) return bad(...problems.slice(0, 20));
  if (!answers.length) return bad('it has no answers');
  if (empty.length) return { state: 'unfinished', problems: empty.map((k) => `no answer yet: ${k}`) };
  return { state: d.source === sourceHash(files) && d.version === version ? 'ok' : 'old', review: { summary, answers, unsure } };
}

const placeText = (w) => (w.line ? `${w.file}:${w.line}` : w.file);

module.exports = { FILE, FORMAT, LIMITS, covers, sourceHash, clean, read, placeText };
