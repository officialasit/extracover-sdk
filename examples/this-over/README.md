# This Over (example)

Shows: **your own pictures by name** (`textures`, `canvas.image("four", ...)`) and
**your own sound at a volume** (`sounds` with `soundVolume`).

- Each picture in `textures` is a `.png` in `data/`. You draw it by its name, with
  nothing to load or free, and can draw 48 a frame.
- `ctx.sound.play("bell", { volume = 0.5 })` plays the bell softer. The game
  rounds a volume to one of seven steps, so small changes may sound the same.
- `ctx.sound.anyPlaying()` keeps the bell from ringing over another feature's
  sound.
- `make-data.js` makes the pictures and the bell, so nothing in the pack comes
  from the game.

For speech or a big set of sounds, add `"moreSounds": true`: up to 150.

To make or change pixels in your code, see [fifty-badge](../fifty-badge/). More in
[Your own pictures](../../docs/FORMAT.md#your-own-pictures).

It needs the next Extra Cover. `ec-feature check examples/this-over`,
`ec-feature test examples/this-over`.
