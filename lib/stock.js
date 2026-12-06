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
const loose = (text) => text.replace(GENERATED, '\u0001');
const count = (text, needle) => { let n = 0, i = 0; while ((i = text.indexOf(needle, i)) !== -1) { n++; i += needle.length; } return n; };
const anchorCount = (text, line) => count(loose(text), loose(line));
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// How often the file defines `target` (`function A.b(`, `function A:b(` or `A.b = function(`).
function definitions(text, target) {
  const parts = target.split('.');
  const last = parts.pop();
  const owner = parts.map(escapeRe).join('\\.');
  // a function of the file itself: defined at the top level (never a local)
  if (!parts.length) {
    const top = new RegExp(`(^|\\n)(function[ \\t]+${escapeRe(last)}[ \\t]*\\(|${escapeRe(last)}[ \\t]*=[ \\t]*function[ \\t]*\\()`, 'g');
    return (text.match(top) || []).length;
  }
  const re = new RegExp(`(^|\\n)[ \\t]*(function[ \\t]+${owner}[.:]${escapeRe(last)}[ \\t]*\\(|${owner}\\.${escapeRe(last)}[ \\t]*=[ \\t]*function[ \\t]*\\()`, 'g');
  return (text.match(re) || []).length;
}

// One part ({ file, anchors, hooks }) against the file's text: problems as text.
function checkPart(part, text) {
  const problems = [];
  for (const a of part.anchors || []) {
    const n = anchorCount(text, a.line);
    if (n !== a.count) problems.push(`${part.file}: anchor "${a.line.slice(0, 60)}" is there ${n} time(s), hooks.json says ${a.count}`);
  }
  for (const h of part.hooks || []) {
    const n = definitions(text, h.target);
    if (n === 0 && h.optional) continue;
    if (n !== 1) problems.push(`${part.file}: ${h.target} is defined ${n} time(s) in your game, a hook needs exactly 1`);
  }
  return problems;
}

module.exports = { checkPart, anchorCount, definitions };
