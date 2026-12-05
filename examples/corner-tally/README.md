# Corner Tally (example)

Shows: **drawing on screen** (`"overlay": true`, `draw(canvas, dt)`), from
**game events**, with a **setting** for how long it stays.

- `canvas.box` and `canvas.text` draw in 1920 x 1080 screen pixels; anything
  not drawn this frame disappears, so `draw` just describes the current frame.
- An overlay-only feature names `sim/hud/emotesdisplay_hud.lua` as its file
  with `"hooks": []`.
- Keep it small and away from the score bar: the signing review checks what
  a feature draws.

`ec-feature check examples/corner-tally` and `ec-feature test examples/corner-tally`.
