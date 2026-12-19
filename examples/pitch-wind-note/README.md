# Pitch Wind Note

Adds a short wind note (Still, Breezy, Windy) to the pre-match pitch report and
plays the game's own **Select** sound when the report appears.

It shows the three pieces working together:

- **`props`** in `hooks.json` adds a property, `EcWindNote`, to the game's pitch
  report view model, `NVMPitchCondition`.
- **`ui.json`** puts a `TextBlock` bound to `{Binding EcWindNote}` in the pitch
  report's XAML.
- **`src/feature.lua`** sets it with `ctx.ui.set(vm, "EcWindNote", text)` when
  the game fills the report in, and plays a sound with `ctx.sound.play("Select")`
  (`"gameSounds": true` in `feature.json`).

The game file, class, function and XAML anchor are the game's own.

```
ec-feature check examples/pitch-wind-note
ec-feature test examples/pitch-wind-note
```
