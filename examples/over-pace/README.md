# Over Pace (example)

Shows: **one feature over several game files** (`more` in `hooks.json`).

- Hooks in the match file and in the HUD file call the same module, so they
  share its tables: the over count from one, the clock from the other.
- Game names are placeholders; see `docs/FINDING_HOOKS.md`.
- `"runsIn": "anywhere"`: it only logs, so it cannot change play.

`ec-feature check examples/over-pace` and `ec-feature test examples/over-pace`.
