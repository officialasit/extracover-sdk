# {{name}}

An Extra Cover feature, made with the Extra Cover SDK.

- `feature.json`: name, version, author and settings.
- `hooks.json`: the game file and the game functions this feature runs from.
  The names it starts with (`ExampleHud…`) are placeholders: replace them
  with the real file and functions from your own game files.
- `src/feature.lua`: the feature.
- `test/`: tests, run with `ec-feature test`.
- `AGENTS.md` and `CLAUDE.md`: instructions for a coding agent (Claude,
  Codex, Cursor...) started in this folder. Add your own notes below the last
  line of `AGENTS.md`; `ec-feature agents` refreshes the rest after an SDK update.

What you write is yours. The SDK code this started from belongs to Extra Cover
([PolyForm Shield 1.0.0](https://polyformproject.org/licenses/shield/1.0.0)):
keep the notice lines at the top of its Lua files.

`ec-feature check`, `ec-feature test`, then `ec-feature build` makes
`dist/{{id}}-<version>.c26pack` to try in Extra Cover's developer mode.
