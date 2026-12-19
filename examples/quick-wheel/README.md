# Quick Wheel

Hold **L1** to open a four-option wheel, point the **right stick** at an
option, let go of L1 to pick it. A short toast shows the pick. It changes
nothing in the game: copy it as the start of a menu of your own.

The wheel and the toast are the SDK's `ui` library module (`src/ui.lua`, added
with `ec-feature add ui`); `src/feature.lua` is only this feature's own part.

Shows:

- **Releases**: `onInputRelease("l1")` closes the wheel and picks.
- **Holding**: a tap of L1 does nothing; the wheel opens after a quarter of a
  second of holding (`ctx.input.down` in `draw`), so the game's own use of a
  quick press is left alone.
- **The sticks**: `rjoy-x` and `rjoy-y` in `input` are values, read with
  `ctx.input.axis` (-1 to 1), with a dead zone.
- **Text settings**: the four labels are text boxes (`controls`), and a
  switch flips the stick's up and down.

The game still reads L1 and the right stick while the wheel is open (a
feature cannot hide a press from the game), so open it between balls. The
stick names are the game's own, but which way is up has not been checked in
a match yet: try it in your game and use "Invert stick up/down" if needed.

No hooks: it draws from the file Extra Cover draws in
(`sim/hud/emotesdisplay_hud.lua`), and it only draws, so `"runsIn": "anywhere"`.

Try it: `ec-feature test`, `ec-feature preview --shot preview.png`.
