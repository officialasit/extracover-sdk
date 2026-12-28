'use strict';

// hooks.json against the game's own files, as Extra Cover checks it when it
// installs a feature: every anchor as often as it says, every hook target
// defined exactly once (an optional one may be missing). `check` runs it on
// the files `ec-feature game pull` put in game/lua, so a wrong name shows
// before the game. Extra Cover's own check and this one are held equal by its
// compatibility test.

// The decompiler numbers locals and arguments (var_10_3, arg_5_1, iter_2_0);
// an update renumbers them, so anchors are compared with those blanked.
const GENERATED = /\b(?:arg|var|iter)_\d+_\d+\b/g;
const NUMBERED = new RegExp(GENERATED.source);
const loose = (text) => text.replace(GENERATED, '\u0001');
const count = (text, needle) => { let n = 0, i = 0; while ((i = text.indexOf(needle, i)) !== -1) { n++; i += needle.length; } return n; };
const anchorCount = (text, line) => count(loose(text), loose(line));
// The lines an anchor is found on (1-based, each once), up to `max` + 1 of
// them (one more than shown says there are others).
function anchorLines(text, line, max = 8) {
  const hay = loose(text), needle = loose(line), out = [];
  let i = 0, at = 0, n = 1;
  while (out.length <= max && (i = hay.indexOf(needle, i)) !== -1) {
    for (; at < i; at++) if (hay.charCodeAt(at) === 10) n++;
    if (out[out.length - 1] !== n) out.push(n);
    i += needle.length;
  }
  return out;
}
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// How often the file defines `target` (`function A.b(`, `function A:b(` or `A.b = function(`).
function definitions(text, target) {
  const parts = target.split('.');
  const last = parts.pop();
  const owner = parts.map(escapeRe).join('\\.');
  // a function of the file itself: defined at the top level (never a local)
  if (!parts.length) {
    const top = new RegExp(`(^\\uFEFF?|\\n)(function[ \\t]+${escapeRe(last)}[ \\t]*\\(|${escapeRe(last)}[ \\t]*=[ \\t]*function[ \\t]*\\()`, 'g');
    return (text.match(top) || []).length;
  }
  const re = new RegExp(`(^\\uFEFF?|\\n)[ \\t]*(function[ \\t]+${owner}[.:]${escapeRe(last)}[ \\t]*\\(|${owner}\\.${escapeRe(last)}[ \\t]*=[ \\t]*function[ \\t]*\\()`, 'g');
  return (text.match(re) || []).length;
}

// One part ({ file, anchors, hooks }) against the file's text: problems as text.
function checkPart(part, text) {
  const problems = [];
  for (const a of part.anchors || []) {
    const n = anchorCount(text, a.line);
    if (n === a.count) continue;
    // where it was found, so a near-duplicate line is easy to tell apart
    const found = anchorLines(text, a.line, 8);
    const lines = found.slice(0, 8);
    const where = lines.length ? ` (line${lines.length > 1 ? 's' : ''} ${lines.join(', ')}${found.length > 8 ? ', ...' : ''})` : '';
    const numbered = n > a.count && NUMBERED.test(a.line) ? '. Numbered names (var_4_8, arg_1_0) are ignored when matching: add more of the line\'s own text to tell them apart' : '';
    problems.push(`${part.file}: anchor "${a.line.slice(0, 60)}" is there ${n} time(s)${where}, hooks.json says ${a.count}${numbered}`);
  }
  for (const h of part.hooks || []) {
    const n = definitions(text, h.target);
    if (n === 0 && h.optional) continue;
    if (n !== 1) problems.push(`${part.file}: ${h.target} is defined ${n} time(s) in your game, a hook needs exactly 1`);
  }
  return problems;
}

module.exports = { checkPart, anchorCount, anchorLines, definitions };
