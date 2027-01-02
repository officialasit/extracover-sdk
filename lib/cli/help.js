'use strict';

const { VERSION, say: print } = require('./io.js');

// help(): every command. help('check'): that command's lines alone.
function help(command) {
  let mine = !command;
  const say = (line) => {
    if (command) mine = /^ {2}\S/.test(line) ? line.trim().split(/\s/)[0] === command : mine && line.startsWith('   ');
    if (mine) print(line);
  };
  if (command) print(`ec-feature ${command}`);
  say(`ec-feature ${VERSION}: build an Extra Cover feature on your own machine.`);
  say('  init <id> [folder]   start a feature from the template (--hooks: run from a game function you name; --ui: made only of UI edits; --from <example>: from a working example)');
  say('  add <module> [folder] copy a module of the SDK\'s library into src/ (--list: what there is)');
  say('  doctor [folder]      is this computer ready? LuaJIT, Extra Cover, the game, git and gh');
  say('  check [folder]       check feature.json, hooks.json, src/ and data/ (--json: one JSON object)');
  say('  test [folder]        check, then run test/*_test.lua and replay traces/ (needs LuaJIT; --replay-only)');
  say('  build [folder]       check, then make dist/<id>-<version>.c26pack (unsigned)');
  say('  review [folder]      optional, before submit: review.json, questions about your mod to answer (--check: is it finished?)');
  say('  submit [folder]      test, then open a signing request in your own GitHub repository (--public: even if it is public)');
  say('  game pull [folder]   your game\'s Lua (decompiled) and XAML into game/, through Extra Cover');
  say('                       --only <path,...>, --lua-only, --xaml-only');
  say('  head shape <saved.glb> <edited.glb> <data/name.head>');
  say('  head hair <saved.glb> <edited.glb> <data/name.hair>');
  say('                       another shape for one of the game\'s heads, from the copy Extra Cover saved and yours');
  say('  dev [folder]         build, hand the pack to Extra Cover, show the feature\'s log');
  say('                       --no-open, --no-watch, --no-reload; saves to src/ reach the game live (developer mode)');
  say('                       --push: send src/ to the game once (live reload), nothing built');
  say('  log [folder]         follow the feature\'s log live (--lines N, --grep text, --id <id>, --no-app)');
  say('  find <Name.fn | fn | SomethingEvent> [folder]');
  say('                       where it is in game/lua: defined, called, sent or heard (--all, --events, --text <text>)');
  say('  screens [name] [folder]');
  say('                       the game\'s screens and the view model each shows: what you can bind,');
  say('                       and with game/xaml what a screen binds and its controls (--all)');
  say('  fixture [folder]     test/fixtures.lua from the values ctx.debug.inspect wrote in the game (--all, --only <labels>, --from <log>)');
  say('  trace [folder]       traces/<name>.trace from what reached the feature in the game (developer mode);');
  say('                       test replays each one (--name <name>, --old, --from <file>)');
  say('  preview [folder]     what draw(canvas) puts on screen, without the game: preview/index.html with findings');
  say('                       (--match: a scripted passage of play, a picture a step; --shot <png>: a picture by headless Edge/Chrome; scenes in test/preview.lua; --trace <name> [--at N]; --json)');
  say('  ui-diff <file> <stock.xaml> <edited.xaml> [folder]');
  say('                       write ui.json edits from your edited copy of a game XAML file');
  say('  listing [folder]     the text for the feature\'s GameBanana page, from what it really does');
  say('  docs [page|topic]    the SDK\'s docs: every page and where it is, one page printed (--path), or the parts about a topic');
  say('  agents [folder]      add or refresh AGENTS.md and CLAUDE.md, the instructions for coding agents');
  print('Docs: ec-feature docs (start with docs design, then docs reference)');
}

module.exports = { help };
