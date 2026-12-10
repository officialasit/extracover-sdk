# Extra Reviews (example)

Shows: **a line hook** (`lines` in `hooks.json`, `line(name, ...)` in the
module): changing one value in the middle of a game function, where a hook
on the whole function comes too early or too late.

- `getRemainingChallenges` in `rules/challenge/challengehelper.lua` reads the
  match type's DRS reviews per innings into a local, takes away the side's
  unsuccessful reviews and returns what is left. The line hook runs right
  `after` the line that reads it, with that local, and answers
  `"set", reviews`. Answering nothing leaves the game's own value.
- The function is one of the file's own (`function getRemainingChallenges(`
  at the top level), so `target` is its bare name.
- `at` is copied from the game file. The numbers in `var_9_1` and `arg_9_2`
  do not matter (an update may renumber them); `check` maps them and says
  where the line hook landed, once you have run `ec-feature game pull`.
- The module checks the type of what it reads, so a game update that changes
  the line cannot make it fail.
- It changes play, so it keeps the default: ordinary offline matches only.

See `docs/FORMAT.md` (Line hooks) for every field, including `canReturn`.
`ec-feature check examples/extra-reviews` and `ec-feature test examples/extra-reviews`.
