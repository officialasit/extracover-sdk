# {{name}}

An Extra Cover feature, made with the Extra Cover SDK.

- `feature.json`: name, version, credits and settings.
- `hooks.json`: the game file and the game functions this feature runs from.
  The names in the template (`ExampleHud…`) are placeholders: replace them
  with the real file and functions from your own game files.
- `src/feature.lua`: the feature.
- `test/`: tests, run with `ec-feature test`.

`ec-feature check`, `ec-feature test`, then `ec-feature build` makes
`dist/{{id}}-<version>.c26pack` to try in Extra Cover's developer mode.
