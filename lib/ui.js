'use strict';

// UI edits (ui.json): literal edits a feature makes to the game's own XAML.
// Extra Cover applies them to the player's own files when the feature is
// installed; a feature never carries a game file (docs/FORMAT.md → "UI edits").
//
//   { "edits": [ { "file": "hud/prematchhud.xaml",     // under noesis/workspace/
//                  "find": "<TextBlock x:Name=\"Venue\"",
//                  "action": "replace" | "before" | "after",
//                  "text": "…your XAML…" } ] }
//
// Edits apply in order. Each "find" must be in the file exactly once, as the
// edits before it left it; otherwise Extra Cover says the feature needs an
// update for the current game version. The result must be well-formed XML.
// Extra Cover checks the same rules again when it installs a feature.

const LIMITS = Object.freeze({ edits: 128, files: 16, find: 4096, text: 128 * 1024, total: 512 * 1024, fileLen: 120 });
const FILE_RE = /^[a-z0-9_]+(\/[a-z0-9_]+){0,6}\.xaml$/;
const ACTIONS = ['replace', 'before', 'after'];
const CONTROL_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
const BANNED = [/<!DOCTYPE/i, /<!ENTITY/i, /<\?/, /\bx:Code\b/];
// Added text never points outside the game's UI: no web or file addresses,
// network shares or drive paths (an Image or dictionary Source could reach
// them). XAML namespace declarations (xmlns="http://schemas...") are names,
// not addresses, and are left out of the check.
const OUTSIDE = /\b(?:https?|ftp|file):|\\\\|\b[A-Za-z]:[\\/]/i;
const outside = (s) => OUTSIDE.test(s.replace(/\bxmlns(?::[A-Za-z_][\w.-]*)?\s*=\s*("[^"]*"|'[^']*')/g, ''));

// A "&" that does not start one of XML's five entities or a character number.
const BAD_AMP = /&(?!(?:amp|lt|gt|quot|apos|#[0-9]{1,7}|#x[0-9A-Fa-f]{1,6});)/;

const lf = (s) => String(s).replace(/\r\n?/g, '\n');
const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// ui.json's value → { edits, problems: [text] }.
function read(ui) {
  const problems = [];
  const bad = (m) => problems.push(m);
  if (!isPlain(ui)) return { edits: [], problems: ['ui.json must be an object { "edits": [...] }'] };
  for (const k of Object.keys(ui)) if (k !== 'edits') bad(`ui.json: unknown field "${k}"`);
  const list = ui.edits;
  if (!Array.isArray(list) || !list.length || list.length > LIMITS.edits) return { edits: [], problems: [...problems, `ui.json edits: a list of 1-${LIMITS.edits} edits`] };
  const files = new Set();
  let total = 0;
  const edits = [];
  list.forEach((e, i) => {
    const where = `ui.json edit ${i + 1}`;
    if (!isPlain(e)) { bad(`${where}: an object { file, find, action, text }`); return; }
    const before = problems.length;
    for (const k of Object.keys(e)) if (!['file', 'find', 'action', 'text'].includes(k)) bad(`${where}: unknown field "${k}"`);
    if (typeof e.file !== 'string' || e.file.length > LIMITS.fileLen || !FILE_RE.test(e.file)) bad(`${where}: file is a game XAML path under noesis/workspace/ (a-z, 0-9, _ and /, ending .xaml), e.g. hud/prematchhud.xaml`);
    if (!ACTIONS.includes(e.action)) bad(`${where}: action is "replace", "before" or "after"`);
    if (typeof e.find !== 'string' || !e.find.trim() || e.find.length > LIMITS.find) bad(`${where}: find is 1-${LIMITS.find} characters of the game's own text`);
    if (typeof e.text !== 'string' || e.text.length > LIMITS.text) bad(`${where}: text is at most ${LIMITS.text} characters`);
    else if (e.action !== 'replace' && !e.text.length) bad(`${where}: "${e.action}" needs text to add`);
    for (const s of [e.find, e.text]) {
      if (typeof s !== 'string') continue;
      if (CONTROL_RE.test(s)) bad(`${where}: control characters are not allowed`);
      if (BANNED.some((re) => re.test(s))) bad(`${where}: no DTD, entity, processing instruction (<?) or x:Code`);
    }
    if (typeof e.text === 'string' && outside(e.text)) bad(`${where}: text points outside the game's UI (a web or file address, a network share or a drive path)`);
    if (problems.length !== before) return;
    files.add(e.file);
    total += e.find.length + e.text.length;
    edits.push({ file: e.file, find: lf(e.find), action: e.action, text: lf(e.text) });
  });
  if (files.size > LIMITS.files) bad(`ui.json: at most ${LIMITS.files} files`);
  if (total > LIMITS.total) bad(`ui.json: at most ${LIMITS.total / 1024} KB of edits in all`);
  return { edits, problems };
}

const files = (edits) => [...new Set(edits.map((e) => e.file))];
const count = (text, needle) => { let n = 0, i = 0; while ((i = text.indexOf(needle, i)) !== -1) { n++; i += 1; } return n; };

// One file's edits applied to its stock text, as Extra Cover applies them.
// Throws with which edit no longer fits.
function apply(stockText, edits, file) {
  const crlf = /\r\n/.test(stockText);
  let text = lf(String(stockText).replace(/^﻿/, ''));
  edits.forEach((e, i) => {
    if (e.file !== file) return;
    const n = count(text, e.find);
    if (n !== 1) {
      const head = e.find.split('\n').find((l) => l.trim()) || '';
      throw new Error(`${file}: edit ${i + 1}'s find ("${head.trim().slice(0, 60)}") is ${n ? `there ${n} times` : 'not there'}`);
    }
    const at = text.indexOf(e.find), end = at + e.find.length;
    text = e.action === 'replace' ? text.slice(0, at) + e.text + text.slice(end)
      : e.action === 'before' ? text.slice(0, at) + e.text + text.slice(at)
        : text.slice(0, end) + e.text + text.slice(end);
  });
  return crlf ? text.replace(/\n/g, '\r\n') : text;
}

// Well-formed XML: one root element, tags closed in order, attributes
// name="value", comments and CDATA closed, no DTD. Throws with the line.
function wellFormed(text) {
  const t = String(text).replace(/^﻿/, '');
  const stack = [];
  let i = 0, roots = 0;
  const bad = (msg, at) => { throw new Error(`${msg} at line ${t.slice(0, at).split('\n').length}`); };
  while (i < t.length) {
    const lt = t.indexOf('<', i);
    const chunk = t.slice(i, lt < 0 ? t.length : lt);
    if (!stack.length && chunk.trim()) bad('text outside the root element', i);
    if (BAD_AMP.test(chunk)) bad('a "&" that is not &amp; &lt; &gt; &quot; &apos; or a character number', i);
    if (lt < 0) break;
    if (t.startsWith('<!--', lt)) { const e = t.indexOf('-->', lt + 4); if (e < 0) bad('a comment is not closed', lt); i = e + 3; continue; }
    if (t.startsWith('<![CDATA[', lt)) { if (!stack.length) bad('CDATA outside the root element', lt); const e = t.indexOf(']]>', lt); if (e < 0) bad('CDATA is not closed', lt); i = e + 3; continue; }
    if (t.startsWith('<!', lt)) bad('a DTD or declaration', lt);
    if (t.startsWith('<?', lt)) { if (lt !== 0 || !/^<\?xml\s/.test(t)) bad('a processing instruction', lt); const e = t.indexOf('?>', lt); if (e < 0) bad('the XML declaration is not closed', lt); i = e + 2; continue; }
    let j = lt + 1, q = null;
    for (; j < t.length; j++) { const c = t[j]; if (q) { if (c === q) q = null; } else if (c === '"' || c === "'") q = c; else if (c === '<') bad('"<" inside a tag', j); else if (c === '>') break; }
    if (j >= t.length) bad('a tag is not closed', lt);
    const raw = t.slice(lt + 1, j);
    i = j + 1;
    if (raw.startsWith('/')) {
      const name = raw.slice(1).trim();
      if (!stack.length) bad(`</${name}> closes nothing`, lt);
      const open = stack.pop();
      if (open !== name) bad(`</${name}> closes <${open}>`, lt);
      continue;
    }
    const self = raw.endsWith('/');
    const body = self ? raw.slice(0, -1) : raw;
    const m = /^([A-Za-z_][\w.:-]*)/.exec(body);
    if (!m) bad('a tag without a name', lt);
    const attrs = body.slice(m[1].length);
    if (!/^(\s+[A-Za-z_][\w.:-]*\s*=\s*("[^"<]*"|'[^'<]*'))*\s*$/.test(attrs)) bad(`<${m[1]}> has an attribute that is not name="value"`, lt);
    // No inline code, under any prefix or namespace (an alias of the XAML
    // namespace, or one put together by several edits): checked on the result.
    if (/^(?:[\w.-]+:)?Code$/.test(m[1])) bad(`<${m[1]}>: inline code is not allowed`, lt);
    const seen = new Set();
    for (const a of attrs.matchAll(/([A-Za-z_][\w.:-]*)\s*=\s*("[^"]*"|'[^']*')/g)) {
      if (seen.has(a[1])) bad(`<${m[1]}> has ${a[1]} twice`, lt);
      seen.add(a[1]);
      if (BAD_AMP.test(a[2])) bad(`<${m[1]}> ${a[1]}: a "&" that is not &amp; &lt; &gt; &quot; &apos; or a character number`, lt);
    }
    if (!stack.length && roots++) bad('a second root element', lt);
    if (!self) stack.push(m[1]);
  }
  if (stack.length) bad(`<${stack[stack.length - 1]}> is not closed`, t.length);
  if (!roots) throw new Error('no root element');
}

// ── ec-feature ui-diff: edits from a stock file and your edited copy ────────
const lines = (t) => (t.length ? t.split(/(?<=\n)/) : []);

// Changed regions [a1, a2) of `a` → [b1, b2) of `b`, by line (longest common
// subsequence after the common start and end are set aside).
function hunks(a, b) {
  let s = 0;
  while (s < a.length && s < b.length && a[s] === b[s]) s++;
  let ea = a.length, eb = b.length;
  while (ea > s && eb > s && a[ea - 1] === b[eb - 1]) { ea--; eb--; }
  const A = a.slice(s, ea), B = b.slice(s, eb);
  if (A.length * B.length > 25e6) throw new Error('the files differ in too many places to diff: edit in smaller steps');
  const w = B.length + 1;
  const L = new Uint32Array((A.length + 1) * w);
  for (let i = A.length - 1; i >= 0; i--) for (let j = B.length - 1; j >= 0; j--) {
    L[i * w + j] = A[i] === B[j] ? L[(i + 1) * w + j + 1] + 1 : Math.max(L[(i + 1) * w + j], L[i * w + j + 1]);
  }
  const out = [];
  let i = 0, j = 0, cur = null;
  const close = () => { if (cur) { cur.a2 = s + i; cur.b2 = s + j; out.push(cur); cur = null; } };
  while (i < A.length || j < B.length) {
    if (i < A.length && j < B.length && A[i] === B[j]) { close(); i++; j++; continue; }
    if (!cur) cur = { a1: s + i, b1: s + j };
    if (j < B.length && (i >= A.length || L[i * w + j + 1] >= L[(i + 1) * w + j])) j++; else i++;
  }
  close();
  return out;
}

// Literal edits that turn `stock` into `edited` for `file`, each found exactly
// once in the text as the edits before it left it (checked by applying them).
function diff(stock, edited, file) {
  if (!FILE_RE.test(file)) throw new Error('the file is a game XAML path under noesis/workspace/, e.g. hud/prematchhud.xaml');
  const a = lines(lf(String(stock).replace(/^﻿/, ''))), b = lines(lf(String(edited).replace(/^﻿/, '')));
  const edits = [];
  for (const h of hunks(a, b)) {
    // The text as the edits so far left it: the edited lines before this
    // change, then the stock lines from it on.
    const cur = [...b.slice(0, h.b1), ...a.slice(h.a1)];
    const text = cur.join('');
    const at = h.b1, len = h.a2 - h.a1;
    const added = b.slice(h.b1, h.b2).join('');
    let edit = null;
    for (let k = 0; k <= cur.length && !edit; k++) {
      let e;
      if (!len && k && at - k >= 0) e = { action: 'after', find: cur.slice(at - k, at).join(''), text: added };
      else if (!len && k && at + k <= cur.length && at - k < 0) e = { action: 'before', find: cur.slice(at, at + k).join(''), text: added };
      else if (len) {
        const pre = cur.slice(Math.max(0, at - k), at).join(''), post = cur.slice(at + len, at + len + k).join('');
        e = { action: 'replace', find: pre + cur.slice(at, at + len).join('') + post, text: pre + added + post };
      }
      if (e && e.find.trim() && count(text, e.find) === 1) edit = e;
    }
    if (!edit) throw new Error(`could not make an edit that is found exactly once near line ${h.a1 + 1}`);
    if (edit.find.length > LIMITS.find) throw new Error(`the change near line ${h.a1 + 1} needs more than ${LIMITS.find} characters of context: write that edit by hand`);
    edits.push({ file, ...edit });
  }
  if (lf(apply(lf(String(stock).replace(/^﻿/, '')), edits, file)) !== b.join('')) throw new Error('the edits do not rebuild your file: please report this');
  return edits;
}

module.exports = { LIMITS, FILE_RE, ACTIONS, read, files, apply, wellFormed, diff };
