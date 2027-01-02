# What you can build

What has been seen working in a real match, and what has not yet, is in
[Compatibility](COMPATIBILITY.md#how-proven-each-part-is); `ec-feature check`
names the experimental parts a feature uses.

| Capability | How | Example |
|---|---|---|
| Run as the game runs, or when a function is called | `update` and `event` hooks | [template](../template/) |
| React to match moments (a boundary, a wicket, a delivery) | `moments` in `hooks.json`, `onMoment`; `events` and `onGameEvent` when you need what the game passes | [boundary-tally](../examples/boundary-tally/) |
| Change what the game does: new arguments, skip a function, replace its result | `prefix` and `postfix` hooks | [steady-hands](../examples/steady-hands/) |
| Keep the game in a step for a few seconds | a `hold` hook, with its own limit | [format](FORMAT.md#holding-the-game-in-a-step) |
| Work across several game files with one shared state | `alsoFiles` in `hooks.json` | [over-pace](../examples/over-pace/) |
| Settings players can change in Extra Cover, even while the game runs (slider, switch, list, text, colour) | `controls` in `feature.json` | [steady-hands](../examples/steady-hands/) |
| Remember things between sessions | `"store": true`, `ctx.store` | [boundary-tally](../examples/boundary-tally/) |
| Draw on screen: boxes and text, every frame | `"overlay": true`, `draw(canvas, dt)` | [corner-tally](../examples/corner-tally/) |
| Put those settings in the game's own pause menu too | `"menu": "Title"` beside `controls` | [chase-card](../examples/chase-card/) |
| Slow the game down for a moment between balls | `"time": true`, `ctx.time.slow(factor, seconds)` | [six-celebration](../examples/six-celebration/) |
| Show a camera shot of your own between balls | `"camera": true`, `ctx.camera.shot{...}` | [six-celebration](../examples/six-celebration/) |
| Show one of the game's own player reactions after a ball | `"scenes": true`, `ctx.scene.afterBall(name)` | [bowlers-mood](../examples/bowlers-mood/) |
| See who is on the field, where they stand, and where the ball is | `"players": true`, `ctx.players.get()`, `find("bowler")`, `ball()` | [six-celebration](../examples/six-celebration/) |
| Read the score and the players | `"match": true`, `ctx.match.get()` | [chase-card](../examples/chase-card/) |
| React to a key or controller button | `"input": ["k"]`, `onInput(name)`, `ctx.input.down(name)` | [quick-wheel](../examples/quick-wheel/) |
| Show a debug panel while you work (developer mode only) | `"debug": true`, `ctx.debug.set(key, value)` | [chant-control](../examples/chant-control/) |
| Test on what the game really passes | `ctx.debug.inspect(value, label)`, then `ec-feature fixture` | [format](FORMAT.md#from-the-game-into-your-tests-inspect-and-fixture) |
| Turn a match you played into a test | `ec-feature trace`; `test` replays it | [format](FORMAT.md#traces-replay-a-match-in-your-tests) |
| Play your own sounds (WAV, in matches) | `"sounds"` in feature.json, `ctx.sound.play(name)`; `"moreSounds"` for up to 150, `"soundVolume"` to choose how loud | [boundary-bells](../examples/boundary-bells/), [this-over](../examples/this-over/) (volume), [format](FORMAT.md#your-own-sounds) |
| Play, stop and check the game's own sounds | `"gameSounds": true`, `ctx.sound.play(name)`, `stop`, `isPlaying` | [pitch-wind-note](../examples/pitch-wind-note/) |
| Bring your own 3D models (a trophy, a podium stage), or paint lines on the pitch | `"models"` in feature.json, `ctx.models.path(name)`, or `"on": "pitch"` | [good-length](../examples/good-length/) (the pitch), [format](FORMAT.md#your-own-3d-models) |
| Give a named player another head: its shape, its skin | `"heads"` in feature.json, no code; [Heads for players](FORMAT.md#heads-for-players) has the steps | [new-head](../examples/new-head/) |
| Show your own values in the game's screens | `props` in `hooks.json`, `ctx.ui.set`, bound in `ui.json`; [Changing a game screen](CHANGING_SCREENS.md) walks through it | [intro-tagline](../examples/intro-tagline/) |
| Change the game's own interface (XAML): move, restyle or add to a screen | `ui.json` edits, written by `ec-feature ui-diff`; with no Lua at all if that is all it does | [pitch-report-accent](../examples/pitch-report-accent/) |
| Split code into modules, ship data files | `src/<name>.lua` + `use("name")`, `data/` + `ctx.data` | [pitch-tips](../examples/pitch-tips/) |
| Keep files on the player's PC | `"files": true`, `ctx.files` (a folder of its own) | [pitch-tips](../examples/pitch-tips/) |
| Show the faces of the players in the match | `"portraits"`, `"pictures"` and `"overlayImages"`, `ctx.portraits.get(id)` | [face-off](../examples/face-off/), [format](FORMAT.md#portraits-of-the-players) |
| Show many pictures of your own by name (badges, card art) | `"textures"` and `"overlayImages"`, `canvas.image(name, ...)` | [this-over](../examples/this-over/), [format](FORMAT.md#your-own-pictures) |
| Show your own picture (PNG) or one of the game's on screen | `"overlayImages"` and `"pictures"`, `ctx.data.image`, `canvas.image` | [fifty-badge](../examples/fifty-badge/) |
| Read a texture's pixels, make pictures from pixels | `"pictures": true`, `ctx.pictures` | [reference](REFERENCE.md#ctxpictures) |
| Set a field on a game object, put back automatically | `writes` in `hooks.json`, `ctx.game.set` | [chant-control](../examples/chant-control/) |
| Change values in the game's data about how it looks (crowd, light) | `tune` in `hooks.json` | [full-house](../examples/full-house/) |
| Use a game module the files you hook do not load | `imports` in `hooks.json` | [reference](REFERENCE.md) |
| Act in the middle of a game function or a local function | `lines` in `hooks.json`, `line(name, ...)` | [extra-reviews](../examples/extra-reviews/) |
| Run outside ordinary offline matches (only for a feature that cannot change play) | `"runsIn": "anywhere"` in `feature.json` | [chase-card](../examples/chase-card/) |

## Not possible

- More than 300 seconds of your own sounds, or one longer than 30 seconds.
- Models that move or bend: players, kit, helmets, gloves.
- Changes to the game's native engine code.
- Edits to the game's own lines of Lua. A line hook calls your feature at a line instead.
- Files outside the feature's own folder.

To find the game functions to hook, read [Finding hook points](FINDING_HOOKS.md).
Every field and limit is in the [reference](REFERENCE.md). For an idea that
does not fit, send a
[capability request](https://github.com/officialasit/extracover-sdk/issues/new/choose).
