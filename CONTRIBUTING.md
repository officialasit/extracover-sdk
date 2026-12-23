# Contributing

Thanks for helping. This repository is the SDK only: the command-line tool,
the template, the test runner and the docs.

## What a pull request can add

- **The SDK itself:** clearer error messages, docs, test helpers, platform
  fixes, bugs where `check` disagrees with what Extra Cover accepts.
- **Library modules** (`library/`): small Lua modules many features need,
  which `ec-feature add` copies into a feature's own source. The rules are in
  [library/README.md](library/README.md).
- **Examples** (`examples/`): a small complete feature that shows a
  capability no example covers yet, with tests.

## A new capability

Something features cannot do yet (a new kind of hook, a new `ctx` call, a
new kind of value) needs code inside Extra Cover as well as here, and every
capability is part of what keeps players safe. So it starts as a
**capability request** issue, not a pull request:

1. Open a [capability request](https://github.com/officialasit/extracover-sdk/issues/new?template=capability-request.yml):
   who it is for and what they would see, what you tried with the SDK as it
   is, the shape you would like (fields, calls, answers), and whether you will
   help build it. A feature or port that shows the need helps most.
2. If it is agreed, the issue records the format. You may then open a pull
   request for the SDK side (format checks, the test runner's stand-in,
   types, docs, tests); Extra Cover's side is written by the maintainer.
3. It ships when an Extra Cover that runs it is out.

Something the SDK should only do or explain better is an
[idea](https://github.com/officialasit/extracover-sdk/issues/new?template=feature_request.yml);
a coding agent can draft either for you (`AGENTS.md`).

## Always

- **Not here:** game files, decompiled game code or lists of the game's
  functions and events. Each feature brings its own `hooks.json`; the SDK stays
  generic.
- **No dependencies.** The SDK runs on plain Node 18+ and LuaJIT.
- **Signing stays with the maintainer.** Contributions never sign features or
  change who does; every feature is read before it is signed.

Before a pull request:

```sh
git clone https://github.com/officialasit/extracover-sdk.git
cd extracover-sdk
npm test          # set EC_LUAJIT if LuaJIT is not on PATH; EC_GAME_LUA (your
                  # decompiled game Lua) also checks every example, and
                  # every name in docs/GAME_MAP.md, against the game
```

`AGENTS.md` and `template/AGENTS.md` (the copy each feature folder gets)
say the same from "Workflow" down: change both (the tests check it).

Keep changes small, add a test for what you fix, add a line under **Unreleased**
in [CHANGELOG.md](CHANGELOG.md), and describe the user-visible change in the pull
request. Breaking changes follow [docs/COMPATIBILITY.md](docs/COMPATIBILITY.md). 
## Licence of contributions

The SDK and Extra Cover share code, so a contribution must be usable in both.
By opening a pull request you agree that:

1. **It is yours to give.** You wrote it, or you have the right to contribute it
   on these terms, and it holds no game files or decompiled game code.
2. **You keep your copyright**, and may use your own work anywhere else.
3. **You let the maintainer use it anywhere.** You give Asit Joshi, and whoever
   takes over Extra Cover from them, a permanent, worldwide, non-exclusive, free
   licence that cannot be withdrawn, under your copyright and any patent the
   contribution uses: to use, change, publish, distribute and sublicense it
   under any terms, in the SDK, in Extra Cover and in anything else.
4. **Everyone else gets it under the SDK's licence** ([PolyForm Shield
   1.0.0](LICENSE.md)), like the rest of the SDK.
5. **It comes as it is**, with no warranty and no promise of support from you.

A feature you make with the SDK is not a contribution: it stays yours
([README, Licence](README.md#licence)).

Security problems: see [SECURITY.md](SECURITY.md); please do not open a public issue.

## Where things are

| Folder | What is in it |
|---|---|
| `bin/ec-feature.js` | reads the command's name and runs it, nothing more |
| `lib/commands/` | one file for each command, named after it |
| `lib/cli/` | what commands share: printing and options (`io.js`), reading a feature folder safely (`files.js`), checking it (`feature.js`), and checking it against the game (`against-game.js`) |
| `lib/parts/` | what a feature can opt into (below) |
| `lib/` | everything else, a subject a file |
| `mock/` | the stand-in game that tests and previews run on |

A new command is a file in `lib/commands/`, its name in `index.js` there, and its
lines in `lib/cli/help.js`. Read a feature folder only through `lib/cli/files.js`:
the folder may be a stranger's.

## Parts

Everything a feature can opt into is one file in `lib/parts/`: its field, rules,
limits, tier, texts, JSON Schema and type. Every list is read from there, and the
schemas and types are written from it: change the part, then `npm run parts`.
A stand-in for tests goes in `mock/parts/<id>.lua`. How a part works inside the
game is Extra Cover's own code.

A name never stops working: a better one goes in `lib/parts/base.js` (`WERE`),
and the old one is kept for good.
