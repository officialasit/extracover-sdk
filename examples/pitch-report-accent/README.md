# Pitch Report Accent (example)

Shows: a feature made **only of UI edits** (`ui.json`, no `hooks.json`, no
Lua). It recolours the pitch report's header and makes its title semi-bold.

- The edits change `views/hud/papitchcondition.xaml`, the game's pitch
  report, by literal text. Each `find` is in that file exactly once.
- Extra Cover applies them to the player's own file when the feature is
  installed. The pack carries only these edits, never the game's file.
- No Lua, so there is nothing for `ec-feature test` to run: `check` does
  everything. Set `EC_GAME_UI` to the game's `noesis/workspace` folder and
  `check` also applies the edits to the real file.
- A score HUD that styles the pitch report changes the same file, so Extra
  Cover will not install both. It says which one is in the way.

Made your own way: copy `views/hud/papitchcondition.xaml` into `game/` twice,
edit one copy, then run
`ec-feature ui-diff views/hud/papitchcondition.xaml game/stock/papitchcondition.xaml game/mine/papitchcondition.xaml`.

`ec-feature check examples/pitch-report-accent`.
