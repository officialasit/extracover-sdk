# Steady Hands (example)

Shows: **changing what the game does** (`prefix` and `postfix` hooks) and a
**slider players can change** (`controls`).

- The game file and function are placeholders: the example shows the shape,
  not a real catch formula. See `docs/FINDING_HOOKS.md` to find real targets.
- It changes play, so it keeps the default: ordinary offline matches only.
- Every answer is checked first; anything unexpected returns nothing, so the
  game behaves as stock.

`ec-feature check examples/steady-hands` and `ec-feature test examples/steady-hands`.
