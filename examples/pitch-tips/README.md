# Pitch Tips

Adds a one-line tip for the wind to the pre-match pitch report.

It shows how a feature grows beyond one file:

- **Modules**: `src/tips.lua` holds the parsing; `src/feature.lua` loads it
  with `use("tips")`. Every file in `src/` must compile on its own.
- **Data files**: `data/tips.txt` comes with the feature; `ctx.data.read`
  gives it back byte for byte.
- **A folder of its own**: `"files": true` gives `ctx.files`. If the player
  writes their own `tips.txt` there, it wins.
- **Props and UI edits**, as in [pitch-wind-note](../pitch-wind-note/), to
  show the tip in the game's screen.

The game file, class, function and XAML anchor are the game's own.

```
ec-feature check examples/pitch-tips
ec-feature test examples/pitch-tips
```
