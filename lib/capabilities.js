'use strict';

// What a feature can use, as lists: each part is described in parts/.
//
// A recipe may list what it uses in "needs" (the SDK writes it). Extra Cover
// checks that list FIRST, so a feature made for a newer Extra Cover is refused as
// "needs a newer Extra Cover" rather than as a damaged recipe; and the list must
// match what the recipe really uses.

const Parts = require('./parts/index.js');

const CAPABILITIES = Object.freeze(Parts.LIST.map(({ id, player, review }) => Object.freeze({ id, player, review })));
const IDS = Object.freeze(CAPABILITIES.map((c) => c.id));
const KNOWN = new Set(IDS);

// What a validated recipe uses, in the list's order.
const of = (recipe) => Parts.usedBy(recipe).map((p) => p.id);

// How proven each is: stable = seen working in a real match; experimental =
// built and tested without the game, not yet seen (or seen only in part);
// developer = developer-mode tools, never in a signed feature's use.
const TIER = Object.freeze(Object.fromEntries(Parts.LIST.map((p) => [p.id, p.tier])));
const tierOf = (id) => TIER[id] || 'experimental';
function tiers(recipe) {
  const out = { stable: [], experimental: [], developer: [] };
  for (const id of of(recipe)) out[tierOf(id)].push(id);
  return out;
}

// What a player reads before installing: one line each, in the list's order.
const forPlayer = (recipe) => [...new Set(Parts.usedBy(recipe).map((p) => p.player).filter(Boolean))];
// What the signing review is reminded to check, named with what it holds.
const forReview = (recipe) => Parts.usedBy(recipe).map((p) => `${p.id}: ${p.review}`);
const notes = (recipe, except = []) => Parts.usedBy(recipe).filter((p) => !except.includes(p.id)).map((p) => `${Parts.says(p, recipe)}. The review checks: ${p.review}`);

// Names in "needs" this version does not know (a newer feature), or null.
function unknownNeeds(needs) {
  if (!Array.isArray(needs)) return null;
  const unknown = needs.filter((n) => typeof n !== 'string' || !KNOWN.has(n)).map((n) => String(n).slice(0, 32));
  return unknown.length ? unknown : null;
}

module.exports = { CAPABILITIES, IDS, KNOWN, TIER, tierOf, tiers, of, forPlayer, forReview, notes, unknownNeeds };
