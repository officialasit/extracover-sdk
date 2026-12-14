# Boundary Bells (example)

Shows: **your own sounds** (`sounds` in `feature.json`, `ctx.sound.play`),
**replacing one of the game's sounds** (a `prefix` answering `"skip"`), game
events, and an **`optional` hook** in a second file.

- `data/boundary.wav`, `wicket.wav` and `tock.wav` are made by
  `make-sounds.js` from plain tones, so nothing in the pack comes from the
  game. Make yours the same way or record them; WAV, up to 10 s each, at most
  3 own sounds a feature (and in the game at once, across features).
- Game events through `listeners/vibration/vibration_listener.lua`: a bell on
  `BoundaryCrossEvent`, a falling chime on `FallOfWicketEvent`;
  `BowlingStartEvent` marks a new delivery.
- `SoundListenerSfx.onBatStrikeEvent` in
  `simlisteners/sound/listeners/soundlistener_sfx.lua` picks and plays the
  game's bat sound. With the switch on, the prefix plays the tock when the
  bat meets the ball and answers `"skip"`, so the game's own does not play.
  If the tock cannot play, it answers nothing and the game's sound plays.
- That hook is `optional`: a game update that removes the function only
  loses the tock.
- It changes what you hear, so it keeps the default: ordinary offline
  matches only.

After `ec-feature game pull`, `ec-feature check examples/boundary-bells`
proves the hooks fit your game; `ec-feature test examples/boundary-bells`
runs its tests.
