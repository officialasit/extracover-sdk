# Over Pace (example)

Shows: **one feature over several game files** (`alsoFiles` in `hooks.json`).

- `rules/overs/overcompleted_rulestate.lua`: the game enters
  `OverCompletedRuleState` when an over is complete; an event hook there says
  so.
- `sim/hud/mainscore_hud.lua`: the score bar is set up for each match
  (`MainScoreHud.initialise`, an event hook with `reset`) and updates every
  frame (`MainScoreHud.update`), which gives the passing time.
- Hooks in both files call the same module, so they share its tables: the
  over count from one, the clock from the other.
- `"runsIn": "anywhere"`: it only logs, so it cannot change play.

The files and functions are the game's own: after `ec-feature game pull`,
`ec-feature check examples/over-pace` proves the hooks fit your game.
`ec-feature test examples/over-pace` runs its tests.
