# Chase Card (example)

Shows: **the score and the target** (`match`, `ctx.match.get()`), **drawing on
screen** (`overlay`) in two text sizes, and **a page in the game's own pause
menu** (`menu`), shown when a **moment** comes (`over`, `wicket`).

- Every value of the match can be `nil`: `target` before the last innings,
  `maxOvers` in a match with no limit. A line without its numbers is left out.
- `M.lines(m)` turns a match into text and draws nothing, so the tests can
  check the sums on their own.
- `onSettings` runs at once for a change in the pause menu, and shows the card
  so the player sees what they changed.
- `test/preview.lua` holds two scenes: `ec-feature preview examples/chase-card`.

`ec-feature check examples/chase-card` and `ec-feature test examples/chase-card`.
