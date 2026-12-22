'use strict';

const fs = require('fs');
const path = require('path');
const { SDK, say, die, flag, option, positional } = require('../cli/io.js');

function init(...args) {
  // --ui: a feature made only of UI edits (feature.json and ui.json, no Lua)
  let uiOnly = flag(args, '--ui');
  // --hooks: from one of the game's own functions, whose name is yours to fill in
  const hooked = flag(args, '--hooks');
  // --from <example>: the template's files with one of the SDK's examples in them
  const from = option(args, '--from');
  const usage = 'Usage: ec-feature init <id> [folder] [--ui | --hooks | --from <example>]   (id: 2-40 of a-z, 0-9 and -)';
  const [id, folder] = positional(args, 2, usage);
  if (!id || !/^[a-z0-9][a-z0-9-]{1,39}$/.test(id)) die(usage);
  if (/^(con|prn|aux|nul|com\d|lpt\d)$/.test(id)) die(`Windows keeps the name "${id}" for itself: choose another id.`);
  if (hooked && uiOnly) die('--ui or --hooks, not both.');
  const exRoot = path.join(SDK, 'examples');
  const examples = fs.readdirSync(exRoot).filter((e) => fs.existsSync(path.join(exRoot, e, 'feature.json')));
  if (from !== null) {
    if (uiOnly || hooked) die(`${uiOnly ? '--ui' : '--hooks'} or --from, not both.`);
    if (!examples.includes(from)) die(`No example "${from}". There are: ${examples.join(', ')} (ec-feature docs examples says what each shows).`);
    uiOnly = !fs.existsSync(path.join(exRoot, from, 'hooks.json'));
  }
  const dest = path.resolve(folder || id);
  const template = path.join(SDK, 'template');
  if ((dest + path.sep).toLowerCase().startsWith(template.toLowerCase() + path.sep)) die('Choose a folder outside the SDK\'s template.');
  if (fs.existsSync(dest)) {
    if (!fs.statSync(dest).isDirectory()) die(`${dest} is a file.`);
    if (fs.readdirSync(dest).length) die(`${dest} is not empty.`);
  }
  const name = id.split('-').filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
  const walk = (from, to) => {
    fs.mkdirSync(to, { recursive: true });
    for (const e of fs.readdirSync(from, { withFileTypes: true })) {
      if (uiOnly && from === template && ['hooks.json', 'src', 'test', 'types', '.luarc.json'].includes(e.name)) continue;
      const target = path.join(to, e.name === 'gitignore' ? '.gitignore' : e.name);
      if (e.isDirectory()) walk(path.join(from, e.name), target);
      else fs.writeFileSync(target, fs.readFileSync(path.join(from, e.name), 'utf8').replace(/\{\{id\}\}/g, id).replace(/\{\{name\}\}/g, name));
    }
  };
  walk(template, dest);
  if (hooked) walk(path.join(SDK, 'template-hooks'), dest);
  say(`Created ${dest}`);
  if (from) {
    const src = path.join(exRoot, from);
    for (const d of ['src', 'test']) fs.rmSync(path.join(dest, d), { recursive: true, force: true });
    const copy = (a, b) => { if (fs.statSync(a).isDirectory()) { fs.mkdirSync(b, { recursive: true }); for (const e of fs.readdirSync(a)) copy(path.join(a, e), path.join(b, e)); } else fs.copyFileSync(a, b); };
    for (const e of ['hooks.json', 'ui.json', 'src', 'test', 'data']) if (fs.existsSync(path.join(src, e))) copy(path.join(src, e), path.join(dest, e));
    // its settings and capabilities, under this feature's own name
    const ex = JSON.parse(fs.readFileSync(path.join(src, 'feature.json'), 'utf8')), mine = JSON.parse(fs.readFileSync(path.join(dest, 'feature.json'), 'utf8'));
    fs.writeFileSync(path.join(dest, 'feature.json'), `${JSON.stringify({ ...ex, id, name, version: mine.version, author: mine.author, description: mine.description }, null, 2)}\n`);
    say(`From the example ${from}: it works as it is. What it does and why: ${path.join(src, 'README.md')}`);
    say('Next: feature.json (your name, what yours does), then change it step by step: ec-feature check and ec-feature test after each.');
    return;
  }
  if (uiOnly) {
    // feature.json without the settings a Lua feature has
    const fj = path.join(dest, 'feature.json');
    const f = JSON.parse(fs.readFileSync(fj, 'utf8'));
    for (const k of ['settings', 'controls', 'overlay']) delete f[k];
    fs.writeFileSync(fj, `${JSON.stringify(f, null, 2)}\n`);
    fs.writeFileSync(path.join(dest, 'ui.json'), '{ "edits": [] }\n');
    say('A feature made only of UI edits. Next: ec-feature game pull --xaml-only, copy the game\'s XAML file from game/xaml, edit the copy, then');
    say('  ec-feature ui-diff views/<path>.xaml game/xaml/views/<path>.xaml <your edited copy>, and ec-feature check.');
    return;
  }
  if (hooked) say('Next: put your game file and functions in hooks.json (its ExampleHud names are placeholders: ec-feature docs hooks), then edit src/feature.lua and test/, and run ec-feature check and ec-feature test.');
  else say('It works as it is: a line on screen on the first ball and at every boundary and wicket. Try it with ec-feature check, ec-feature test and ec-feature dev, then change src/feature.lua.');
  say('Working with a coding agent (Claude, Codex, Cursor...)? Start it in this folder: AGENTS.md tells it how to design and build the feature.');
}

module.exports = init;
