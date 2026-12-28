'use strict';

// Line hooks (docs/LINE_HOOKS_PLAN.md): where a line hook goes in a
// decompiled game file, which of the player's locals it names, and the one
// line of Lua Extra Cover adds there. Pure text work, no dependencies.
//
// The SDK keeps an identical copy (lib/lines.js), so `ec-feature check`
// places line hooks exactly as Extra Cover does; tools/feature-sdk-compat-test.js
// holds the two equal.
//
// Facts about the decompiler this relies on (checked on build 26557458, and
// refused as "needs an update" when they do not hold): a function's body
// ends at the first line that is `end` at the indentation of its definition
// line; it writes no comments; locals and arguments are numbered names
// (var_N_M, arg_N_K, iter_N_M) whose N changes from build to build, while an
// argument's K is its position in the function's parameters.

const GENERATED = /\b(?:arg|var|iter)_\d+_\d+\b/g;
const NUMBERED_RE = /^(?:arg|var|iter)_\d+_\d+$/;
const ARG_RE = /^arg_\d+_(\d+)$/;
const LIMITS = Object.freeze({ lines: 32, locals: 8 });

// Numbers ignored, the kind kept: `return var_1_2` never matches `return arg_1_0`.
const loose = (text) => text.replace(/\b(arg|var|iter)_\d+_\d+\b/g, '$1_\u0001');
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const strip = (l) => l.replace(/\r$/, '');

// Some game files begin with a byte order mark, so a function on line 1 comes
// after one.
// The lines that define `target` (`function A.b(`, `function A:b(`,
// `A.b = function(`, or a function of the file itself at the top level).
function definitionLines(lines, target) {
  const parts = target.split('.');
  const last = escapeRe(parts.pop());
  const owner = parts.map(escapeRe).join('\\.');
  const re = parts.length
    ? new RegExp(`^\\uFEFF?[ \\t]*(function[ \\t]+${owner}[.:]${last}[ \\t]*\\(|${owner}\\.${last}[ \\t]*=[ \\t]*function[ \\t]*\\()`)
    : new RegExp(`^\\uFEFF?(function[ \\t]+${last}[ \\t]*\\(|${last}[ \\t]*=[ \\t]*function[ \\t]*\\()`);
  const out = [];
  lines.forEach((l, i) => { if (re.test(l)) out.push(i); });
  return out;
}

// The target's definition line and the line of its closing `end`.
function body(lines, target) {
  const defs = definitionLines(lines, target);
  if (defs.length !== 1) return { error: `${target} is defined ${defs.length} time(s), a line hook needs exactly 1` };
  const def = defs[0];
  const first = strip(lines[def]);
  if (/\bend\W*$/.test(first)) return { error: `${target} is written on one line: there is no line inside it to hook` };
  const indent = /^[ \t]*/.exec(first)[0];
  const endRe = new RegExp(`^${escapeRe(indent)}end(?![\\w])`);
  for (let i = def + 1; i < lines.length; i++) if (endRe.test(strip(lines[i]))) return { def, end: i };
  return { error: `the end of ${target} was not found` };
}

// Names a line declares (they do not exist before it): local names, local
// functions, loop variables and the parameters of a function begun there.
function declared(line) {
  const out = new Set();
  const add = (list) => { for (const n of String(list).split(',')) { const t = n.trim(); if (/^[A-Za-z_]\w*$/.test(t)) out.add(t); } };
  let m;
  if ((m = /\blocal\s+function\s+([A-Za-z_]\w*)/.exec(line))) out.add(m[1]);
  else if ((m = /\blocal\s+([A-Za-z_][\w\s,]*?)\s*(?:=|$)/.exec(line))) add(m[1]);
  if ((m = /\bfor\s+([A-Za-z_][\w\s,]*?)\s+in\b/.exec(line))) add(m[1]);
  if ((m = /\bfor\s+([A-Za-z_]\w*)\s*=/.exec(line))) out.add(m[1]);
  for (const f of line.matchAll(/\bfunction\b[^(]*\(([^)]*)\)/g)) add(f[1]);
  return out;
}

// The line of a function written inside the target's body (between its
// definition `def` and `index`) whose body holds line `index`, or null. A
// nested function closes at the first `end` at its own line's indentation,
// as the target's does.
// `side`: after the opening line of a nested function is inside it, and so is
// before its closing `end`.
function nestedAt(lines, def, index, side) {
  for (let j = def + 1; j < index || (side === 'after' && j === index); j++) {
    const l = strip(lines[j]);
    if (!/\bfunction\b/.test(l.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, '""'))) continue;
    if (/\bend\W*$/.test(l)) continue;   // written on one line
    const indent = /^[ \t]*/.exec(l)[0];
    const endRe = new RegExp(`^${escapeRe(indent)}end(?![\\w])`);
    let close = -1;
    for (let k = j + 1; k < lines.length; k++) if (endRe.test(strip(lines[k]))) { close = k; break; }
    if (j === index || close === -1 || close > index || (close === index && side === 'before')) return j;
  }
  return null;
}

// The parameters on a definition line, in order.
function params(line) {
  const m = /\bfunction\b[^(]*\(([^)]*)\)/.exec(line);
  return m ? m[1].split(',').map((s) => s.trim()).filter(Boolean) : [];
}

// Where one line hook goes in `lines` (the stock file), and the player's
// names for its locals. Returns { index, names } or { error }.
function place(lines, hook) {
  const range = { from: 0, to: lines.length - 1 };
  let def = null;
  if (hook.target) {
    const b = body(lines, hook.target);
    if (b.error) return { error: b.error };
    def = b.def;
    range.from = b.def;
    range.to = b.end - 1;
  }
  const needle = loose(hook.at);
  // whole words at its ends: "score = 1" is not found inside "highscore = 10"
  const WORD = /[A-Za-z0-9_\u0001]/;
  const edgeL = WORD.test(needle[0]), edgeR = WORD.test(needle[needle.length - 1]);
  const found = [];
  for (let i = range.from; i <= range.to; i++) {
    const hay = loose(strip(lines[i]));
    for (let k = hay.indexOf(needle); k !== -1;) {
      const whole = !(edgeL && k > 0 && WORD.test(hay[k - 1])) && !(edgeR && WORD.test(hay[k + needle.length] || ''));
      if (whole) found.push(i);
      k = hay.indexOf(needle, k + (whole ? needle.length : 1));
    }
  }
  const where = hook.target ? `inside ${hook.target}` : 'in the file';
  if (found.length !== 1) return { error: `"${hook.at.slice(0, 60)}" is there ${found.length} time(s) ${where}, a line hook needs exactly 1${found.length > 1 ? ` (lines ${[...new Set(found)].slice(0, 8).map((i) => i + 1).join(', ')})` : ''}` };
  const index = found[0];
  if (hook.side === 'before' && index === def) return { error: `before the line that defines ${hook.target} is outside it: use "after"` };
  const line = strip(lines[index]);
  // Lua takes a statement only where one ends: never after a return or
  // break, nor where the line (or, before it, the line above) runs on
  const runsOn = (t) => !/\.\.\.$/.test(t.trim()) && /(?:[({\[,=+\-*\/%^<>~.]|\b(?:and|or|not|local|return|function)|\.\.)\s*$/.test(t.trim());
  if (hook.side === 'after' && /^(?:return|break|goto)\b/.test(line.trim())) return { error: `line ${index + 1} ends the block (return, break or goto): nothing can come after it, use "before"` };
  if (hook.side === 'after' && runsOn(line)) return { error: `line ${index + 1} runs on to the next line: hook a line where a statement ends` };
  if (hook.side === 'before') { let k = index - 1; while (k >= 0 && !strip(lines[k]).trim()) k--; if (k >= 0 && runsOn(strip(lines[k]))) return { error: `line ${index + 1} continues the line above it: hook a line where a statement starts` }; }
  // "return" ends the function the line is in: that must be the target
  // itself, never a function written inside it
  if (hook.canReturn && def !== null) {
    const inner = nestedAt(lines, def, index, hook.side);
    if (inner !== null) return { error: `line ${index + 1} is inside a function written in ${hook.target} (line ${inner + 1}): "return" would end that one, not ${hook.target}` };
  }
  // the author's numbered names in `at`, and the player's in the same places
  // (a name written twice must be the same name both times)
  const authorNames = hook.at.match(GENERATED) || [];
  const groupOf = new Map();
  const pieces = hook.at.split(GENERATED).map(escapeRe);
  let pattern = pieces[0], g = 0;
  authorNames.forEach((name, k) => {
    if (groupOf.has(name)) pattern += `\\${groupOf.get(name)}`;
    else { g++; groupOf.set(name, g); pattern += `\\b(${name.split('_')[0]}_\\d+_\\d+)\\b`; }
    pattern += pieces[k + 1];
  });
  const m = new RegExp(`${edgeL ? '(?<![A-Za-z0-9_])' : ''}${pattern}${edgeR ? '(?![A-Za-z0-9_])' : ''}`).exec(line);
  if (!m) return { error: `"${hook.at.slice(0, 60)}" could not be read on line ${index + 1}` };
  const byName = new Map([...groupOf].map(([name, k]) => [name, m[k]]));
  const playerNames = authorNames.map((name) => byName.get(name));
  const defParams = def !== null ? params(strip(lines[def])) : [];
  const decl = declared(line);
  const names = [];
  for (const local of hook.locals || []) {
    let name = null;
    const p = authorNames.indexOf(local);
    if (p !== -1) name = playerNames[p];
    else if (def !== null && ARG_RE.test(local)) {
      const k = ARG_RE.exec(local)[1];
      name = defParams.find((x) => ARG_RE.test(x) && ARG_RE.exec(x)[1] === k) || null;
      if (!name) return { error: `${local}: ${hook.target} has no argument ${Number(k) + 1} in this game version` };
    } else {
      return { error: `${local} is not on the hooked line${hook.target ? ` or an argument of ${hook.target}` : ''}` };
    }
    if (hook.side === 'before' && decl.has(name)) return { error: `${local} is declared on the hooked line, so it does not exist before it: use "after"` };
    names.push(name);
  }
  return { index, names };
}

// The line of Lua inserted for one line hook. `key` is "<feature id>#<n>".
function snippet(key, names, canReturn) {
  const call = `ecF(${names.join(', ')})`;
  const sets = names.map((n, i) => `if ecR.n >= ${i + 1} then ${n} = ecR[${i + 1}] end`).join(' ');
  return `do local ecF = __ecLines and __ecLines["${key}"] if ecF then local ecV, ecR = ${call} if ecV == "set" then ${sets}${sets ? ' ' : ''}`
    + `${canReturn ? 'elseif ecV == "return" then return unpack(ecR, 1, ecR.n) ' : ''}end end end`;
}

// Every line hook into the stock text, no line moved. entries:
// [{ key, hook }] in install order. Each is placed against the stock lines,
// so one feature's snippet never changes where another's goes. Returns
// { text, placed: [{ key, line, names }], dropped: [key], problems: [text] };
// an optional hook that cannot be placed is dropped, any other is a problem.
function apply(text, entries) {
  const lines = String(text).split('\n');
  const before = new Map(), after = new Map();
  const placed = [], dropped = [], problems = [];
  for (const { key, hook } of entries) {
    const p = place(lines, hook);
    if (p.error) { if (hook.optional) dropped.push(key); else problems.push(`line hook ${key}: ${p.error}`); continue; }
    const into = hook.side === 'before' ? before : after;
    if (!into.has(p.index)) into.set(p.index, []);
    into.get(p.index).push(snippet(key, p.names, hook.canReturn === true));
    placed.push({ key, line: p.index + 1, names: p.names });
  }
  const out = lines.map((raw, i) => {
    if (!before.has(i) && !after.has(i)) return raw;
    const cr = raw.endsWith('\r') ? '\r' : '';
    let l = strip(raw);
    if (before.has(i)) { const ws = /^[ \t]*/.exec(l)[0]; l = `${ws}${before.get(i).join(' ')} ${l.slice(ws.length)}`; }
    if (after.has(i)) l = `${l} ${after.get(i).join(' ')}`;
    return l + cr;
  });
  return { text: out.join('\n'), placed, dropped, problems };
}

// Numbered names a LuaJIT bytecode listing (luajit -bl) reads or writes as
// globals. A built file may add none to the stock file's: that proves every
// local a snippet names is a local where it sits.
function numberedGlobals(listing) {
  const out = new Set();
  for (const m of String(listing).matchAll(/\b(?:GGET|GSET)\b[^\n]*?;\s*"((?:arg|var|iter)_\d+_\d+)"/g)) out.add(m[1]);
  return out;
}
function addedGlobals(stockListing, builtListing) {
  const had = numberedGlobals(stockListing);
  return [...numberedGlobals(builtListing)].filter((n) => !had.has(n)).sort();
}

module.exports = { LIMITS, NUMBERED_RE, ARG_RE, body, declared, params, place, snippet, apply, numberedGlobals, addedGlobals };
