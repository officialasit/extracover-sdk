# Chant Control (example)

Shows: **changing game fields** (`writes` in `hooks.json`, `ctx.game.set`),
an **`optional` hook**, the **debug panel** (`"debug": true`, `ctx.debug`)
and a **list** players choose from (`controls`).

- The game's crowd sound listener, `SoundListenerCrowd` in
  `simlisteners/sound/listeners/soundlistener_crowd.lua`, keeps
  `chantsEnabled` (the crowd chants at all) and `ballsSinceLastAmbientChant`
  (counts up each dead ball; a chant starts only once it reaches 9). Both are
  listed in `writes`, so `ctx.game.set` may change them, and Extra Cover puts
  them back at the feature's reset, when it switches off and when it leaves
  an ordinary offline match.
- **off**: the `update` hook switches chants off, only ever off: when the
  game has chants off itself, they stay off.
- **more**: the `optional` event hook on `chantOnBallIsDead` sets the count
  one short of 9 before the game checks it. If a game update removes that
  function, Extra Cover leaves the hook out and "off" still works.
- The debug panel (shown while developer mode is on) has the mode and how
  often the feature acted; a refused write becomes a note there.
- It changes play (what you hear), so it keeps the default: ordinary offline
  matches only.

After `ec-feature game pull`, `ec-feature check examples/chant-control`
proves the hooks and fields fit your game; `ec-feature test
examples/chant-control` runs its tests.
