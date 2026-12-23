'use strict';

// The SDK's docs for coding agents working in a feature folder, which is
// usually not inside the SDK: `ec-feature docs` lists the pages with where
// they are, `ec-feature docs <page>` prints one. And the instructions
// `ec-feature init` puts in a feature folder (AGENTS.md, and CLAUDE.md, which
// loads it), which `ec-feature agents` adds to or refreshes in an older one.

const fs = require('fs');
const path = require('path');

const SDK = path.resolve(__dirname, '..');

// [page, file in the SDK, what it is for]. Every docs/*.md has a page.
const PAGES = [
  ['agents', 'AGENTS.md', 'instructions for coding agents: workflow, which capability, hard rules'],
  ['design', 'docs/DESIGNING.md', 'designing a feature before the code: the brief, the lightest capability, recipes'],
  ['capabilities', 'docs/CAPABILITIES.md', 'what a feature can do, with an example for each, and what is not possible'],
  ['reference', 'docs/REFERENCE.md', 'every field, call, answer and limit on one page'],
  ['format', 'docs/FORMAT.md', 'the same rules, explained, with examples'],
  ['hooks', 'docs/FINDING_HOOKS.md', 'choosing game files, functions, events and anchors'],
  ['game-map', 'docs/GAME_MAP.md', 'which game files and functions to open first, by topic (batting, crowd, replays...)'],
  ['preview', 'docs/PREVIEW.md', 'what draw(canvas) and ui.json put on screen, as a page and PNGs, without the game'],
  ['screens', 'docs/CHANGING_SCREENS.md', 'changing a game screen: screens, props, a hook and ui.json'],
  ['can-it-port', 'docs/CAN_IT_PORT.md', 'a self-check: can this mod be ported, and what is missing'],
  ['porting', 'docs/PORTING.md', 'turning a hand-installed mod into a feature; what a feature cannot do'],
  ['updates', 'docs/GAME_UPDATES.md', 'what survives a game update and how to write for it'],
  ['troubleshooting', 'docs/TROUBLESHOOTING.md', 'what each check, test and install message means, and the fix'],
  ['commands', 'docs/COMMANDS.md', 'every ec-feature command, and updating the SDK'],
  ['publishing', 'docs/PUBLISHING.md', 'the signed build: how to ask, what the review sees, and GameBanana'],
  ['tutorial', 'docs/TUTORIAL.md', 'a first feature, end to end'],
  ['compatibility', 'docs/COMPATIBILITY.md', 'versions, and what counts as breaking'],
  ['resources', 'docs/RESOURCES.md', 'Lua, LuaJIT and XAML references'],
  ['examples', 'examples/README.md', 'small complete features to copy from (each folder beside it)'],
  ['library', 'library/README.md', 'modules ec-feature add copies into a feature (timers, saved data, messages, toasts and a wheel)'],
  ['types', 'template/types/extracover.lua', 'Lua Language Server definitions of the feature API'],
  ['changelog', 'CHANGELOG.md', 'what changed in each SDK version'],
];

// A page by its name or its file's name (FINDING_HOOKS.md, finding_hooks).
function page(name) {
  const n = String(name || '').toLowerCase().replace(/\.md$/, '');
  return PAGES.find(([p, file]) => p === n || path.basename(file).toLowerCase().replace(/\.(md|lua)$/, '') === n) || null;
}

const abs = (file) => path.join(SDK, ...file.split('/'));

// The line that ends what the SDK writes in AGENTS.md: everything after it is
// the feature's own and is kept by a refresh.
const NOTES = '<!-- Your own notes for agents go below this line: ec-feature agents keeps them. -->';
const CLAUDE = '@AGENTS.md\n';

// Line ends as LF: a checkout on Windows may have turned them to CRLF.
const lf = (t) => t.replace(/\r\n/g, '\n');
function template(file) { return lf(fs.readFileSync(path.join(SDK, 'template', file), 'utf8')); }

// What `ec-feature agents` does to a feature's AGENTS.md: its text from now
// on and whether it changed, or { error } for one the SDK did not write.
function refresh(current) {
  const fresh = template('AGENTS.md');
  if (current === null) return { text: fresh, state: 'added' };
  current = lf(current);
  const cut = current.indexOf(NOTES);
  if (cut < 0) return { error: 'AGENTS.md is not one ec-feature wrote (it has no "Your own notes" line): move it aside, or add the SDK\'s instructions to it by hand (ec-feature docs agents).' };
  const text = fresh.slice(0, fresh.indexOf(NOTES)) + current.slice(cut);
  return { text, state: text === current ? 'current' : 'refreshed' };
}

// Is a feature's AGENTS.md the current SDK's? 'missing', 'current', 'older'
// or 'own' (not written by ec-feature).
function status(current) {
  if (current === null) return 'missing';
  const r = refresh(current);
  return r.error ? 'own' : r.state === 'current' ? 'current' : 'older';
}

module.exports = { SDK, PAGES, page, abs, NOTES, CLAUDE, template, refresh, status };
