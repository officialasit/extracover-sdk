'use strict';

// ec-feature listing: the text of a feature's GameBanana page, from what the
// feature says it is and what its recipe really does (the same "This feature
// can" lines a player reads in Extra Cover), so the page cannot promise less or
// more than the install dialog shows.

const Caps = require('./capabilities.js');
const { tiers } = require('./tiers.js');

const CATEGORY = { name: 'Extra Cover Mods', url: 'https://gamebanana.com/mods/cats/49896' };
const APP = 'https://github.com/officialasit/extracover-releases/releases/latest';
const TITLE_MAX = 50;   // GameBanana's Mod Title box

// { title, text, notes }: the page's title, its description, and what the
// author should know before pasting it.
function listing({ manifest, recipe, source = null }) {
  const controls = Object.entries(recipe.controls || {}).map(([, c]) => `- ${c.label}${c.help ? `: ${c.help}` : ''}`);
  const keys = recipe.input || [];
  const can = Caps.forPlayer(recipe);
  const parts = [
    String(manifest.description || '').trim(),
    ...(controls.length ? [`Settings you can change in Extra Cover${recipe.menu ? `, or in the game under Pause > Settings > ${recipe.menu}` : ''}:\n${controls.join('\n')}`] : []),
    ...(can.length ? [`What it can do (Extra Cover shows you this before you install):\n${can.map((l) => `- ${l}`).join('\n')}`] : []),
    recipe.runsIn === 'anywhere' || !recipe.file
      ? 'It only changes how the game looks or what it shows, so it runs in every match.'
      : 'It works in ordinary offline matches. It does nothing in online, ranked or co-op matches, or in the nets.',
    `How to install:\n1. Get Extra Cover, the free mod manager for Cricket 26 on Windows: ${APP}\n2. Open it and find "${manifest.name}" under Community.\n3. Download it, then Install. Close Cricket 26 first.\nTo take it out again: Disable, in the same place. The game's own files come back.`,
    `Version ${manifest.version}, by ${manifest.author}. Made with the Extra Cover SDK.`,
  ].filter(Boolean);
  const notes = [`Category: ${CATEGORY.name} (${CATEGORY.url}). In any other category Extra Cover does not list it.`,
    'File: the signed .c26pack from your signing request. The one ec-feature build makes installs only in developer mode.'];
  if (manifest.name.length > TITLE_MAX) notes.push(`The name is ${manifest.name.length} characters: GameBanana's title holds ${TITLE_MAX}.`);
  if (!parts[0] || parts[0] === String(manifest.description || '').trim() && parts[0].length < 40) notes.push('The description is short: say what a player will see, and when.');
  if (/^(Your name|What your feature does)/.test(manifest.author) || /^What your feature does/.test(manifest.description || '')) notes.push('feature.json still has the template\'s author or description.');
  if (keys.length) notes.push(`Say in the description what the buttons do (${keys.join(', ')}).`);
  const exp = tiers(recipe, source).experimental;
  if (exp.length) notes.push(`Uses parts not yet seen in a real match (${exp.join(', ')}): say you tried it, and what you saw.`);
  return { title: manifest.name, text: `${parts.join('\n\n')}\n`, notes };
}

module.exports = { listing, CATEGORY, APP, TITLE_MAX };
