# Fifty Badge (example)

Shows: **your own picture on the screen**: a PNG in `data/`, its pixels
(`ctx.data.image`), a picture made from them (`pictures`,
`ctx.pictures.fromPixels`) and drawing it (`overlayImages`, `canvas.image`).
Also the library's `ui` module for the slide, and `match` for the runs.

- Making a picture needs the game's engine object. The hook on
  `EmotesDisplayHud.update` is there only for that: its first argument after
  `self` is the engine. It runs in every frame of a match.
- The picture takes a few frames. Until then, and in an Extra Cover too old to
  draw pictures, the words show without it.
- Extra Cover frees every picture at a reset, so the feature makes its picture
  again then.
- The first look at a batter only notes their runs. Without that, a batter on
  71 would be congratulated when you load a saved match.

The badge is this example's own art: replace `data/badge.png` with yours
(8-bit PNG, up to 512x512).

`ec-feature check examples/fifty-badge`, `ec-feature test examples/fifty-badge`,
and `ec-feature preview examples/fifty-badge` to see it.
