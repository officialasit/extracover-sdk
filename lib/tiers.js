'use strict';

// How proven the parts a feature uses are, with the finer points the list of
// parts cannot say: a part can be stable and one way of using it not yet seen in
// a real match (docs/COMPATIBILITY.md, "How proven each part is").

const Caps = require('./capabilities.js');
const { PAD, AXES } = require('./parts/input.js');
const { codeOnly } = require('./lint.js');

// The arguments of every canvas.image call, as text (brackets matched).
function imageCalls(code) {
  const out = [];
  for (const m of code.matchAll(/[.:]\s*image\s*\(/g)) {
    let i = m.index + m[0].length;
    const from = i;
    for (let depth = 1; i < code.length && depth; i++) depth += code[i] === '(' ? 1 : code[i] === ')' ? -1 : 0;
    out.push(code.slice(from, i));
  }
  return out;
}

// { stable, experimental, developer }: lists of names. source: the feature's
// Lua, or null for one made only of UI edits.
function tiers(recipe, source = null) {
  const t = Caps.tiers(recipe);
  const button = (k) => PAD.includes(k) || AXES.includes(k);
  if ((recipe.input || []).some((k) => !button(k))) t.experimental.push('keyboard keys');
  if (recipe.overlayImages && source) {
    const code = codeOnly(source);
    // written in the call, or put together before it
    if (imageCalls(code).some((c) => /\b(crop|colour|color)\s*=/.test(c)) || /\bcrop\s*=/.test(code)) t.experimental.push('canvas.image crop and colour');
  }
  return t;
}

module.exports = { tiers };
