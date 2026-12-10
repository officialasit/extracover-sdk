# Steady Hands (example)

Shows: **changing what the game does** (`prefix` and `postfix` hooks), a
**slider** and a **switch** players can change (`controls`).

- When you take a catch, the game sizes the catching circle from the
  fielding difficulty times `getCatchingHudScale(player)` in
  `game/skills/perkhelper.lua` (1, or more with the Safe Hands perk). A bigger
  circle is an easier catch.
- The **postfix** makes the game's answer bigger by the slider's amount.
- With the switch on, the **prefix** answers `"skip"` with the plain circle,
  made bigger: the game's own function (and so the perk) does not run. The
  postfix then leaves that answer alone.
- It changes play, so it keeps the default: ordinary offline matches only.
- Every value read is checked first; anything unexpected returns nothing, so
  the game behaves as stock.

The game file and function are the game's own: run `ec-feature game pull`,
then `ec-feature check examples/steady-hands` proves the hooks fit your game.
`ec-feature test examples/steady-hands` runs its tests.
