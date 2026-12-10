# Wage Floor (example)

Shows: **a line hook** (`lines` in `hooks.json`, `line(name, ...)` in the
module): changing one value in the middle of a game function, where a hook
on the whole function comes too early or too late.

- The game works out a wage on one line of `ExampleOffer.make` and goes on to
  use it. The line hook runs right `after` that line with the local it set,
  and answers `"set", floor` when the wage is under the floor. Answering
  nothing leaves the game's own value.
- `at` is copied from the game file. The numbers in `var_3_4` do not matter
  (your game may call it `var_7_4`); `check` maps it and says where the line
  hook landed, once you have run `ec-feature game pull`.
- The module checks the type of what it reads, so a game update that changes
  the line cannot make it fail.
- Game names are placeholders; see `docs/FINDING_HOOKS.md` for finding a
  real line, and `docs/FORMAT.md` (Line hooks) for every field, including
  `canReturn`.

`ec-feature check examples/wage-floor` and `ec-feature test examples/wage-floor`.
