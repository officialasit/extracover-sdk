# Changelog

All notable changes to the Extra Cover SDK. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the SDK uses
[Semantic Versioning](https://semver.org/) (see
[docs/COMPATIBILITY.md](docs/COMPATIBILITY.md) for what counts as breaking).

## [Unreleased]

### Added
- `ec-feature --version` and `ec-feature --help`.
- `check` names the LuaJIT it used and warns when it is not LuaJIT
  2.1.0-beta3, the version the game and Extra Cover use.
- Editor support in the template: `types/extracover.lua` and `.luarc.json`
  give autocomplete and type checks for the feature interface in editors that
  use the Lua Language Server (for example VS Code with the Lua extension).
- A step-by-step tutorial, a compatibility policy, a resources list, a code of
  conduct, a security policy, issue and pull-request templates, and automated
  tests on every push.

### Security
- LuaJIT is found by full path only, never in the current or the feature
  folder, and runs from a fresh private folder with `LUA_INIT` cleared.

## [0.1.0]

### Added
- `ec-feature init | check | test | build | submit`.
- Feature format 1: `feature.json`, `hooks.json`, `src/feature.lua`.
- A template, a mock test runner and `docs/FORMAT.md`.
- Unsigned developer packs carrying Lua source, for Extra Cover's developer mode.

[Unreleased]: https://github.com/officialasit/extracover-sdk/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/officialasit/extracover-sdk/releases/tag/v0.1.0
