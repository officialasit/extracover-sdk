# Contributing

Thanks for helping. This repository is the SDK only: the command-line tool,
the template, the test runner and the docs.

- **Good fits:** clearer error messages, docs, test helpers, platform fixes,
  bugs where `check` disagrees with what Extra Cover accepts.
- **Not here:** game files, decompiled game code or lists of the game's
  functions and events. Each feature brings its own `hooks.json`; the SDK stays
  generic.
- **No dependencies.** The SDK runs on plain Node 18+ and LuaJIT.

Before a pull request:

```sh
npm test          # set EC_LUAJIT if LuaJIT is not on PATH
```

Keep changes small, add a test for what you fix, and describe the user-visible
change in the pull request. By contributing you agree your contribution is
licensed under the repository's licence ([PolyForm Shield 1.0.0](LICENSE.md)).

Security problems: please report them privately on the Extra Cover Discord
rather than in a public issue.
