# {{name}}

An Extra Cover feature, made with the Extra Cover SDK. It works as it is: on
the first ball of an offline match it says it is running, then it shows a line
at every boundary and wicket.

- `feature.json`: name, version, author, settings and the sliders players get.
- `hooks.json`: what it listens for (`moments`), and the game file it runs from.
- `src/feature.lua`: the feature. Start changing it here.
- `test/`: tests, run with `ec-feature test`.
- `AGENTS.md` and `CLAUDE.md`: instructions for a coding agent (Claude,
  Codex, Cursor...) started in this folder. Add your own notes below the last
  line of `AGENTS.md`; `ec-feature agents` refreshes the rest after an SDK update.

What you write is yours. The SDK code this started from belongs to Extra Cover
([PolyForm Shield 1.0.0](https://polyformproject.org/licenses/shield/1.0.0)):
keep the notice lines at the top of its Lua files.

`ec-feature check`, `ec-feature test`, then `ec-feature build` makes
`dist/{{id}}-<version>.c26pack` to try in Extra Cover's developer mode.
