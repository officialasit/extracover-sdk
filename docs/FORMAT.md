# Feature format (format 1)

What a feature declares, the rules Extra Cover checks, and what your code gets
at run time. `ec-feature check` applies every rule it can without the game:
the format, the limits and the code rules. What needs the game file itself
(anchors found the right number of times, each target defined exactly once,
the file still decompiling exactly) is checked by Extra Cover when it installs
the feature, and by the signing review.

For everything on one page, see [REFERENCE.md](REFERENCE.md); for working
code, [examples/](../examples/).

## feature.json

| Field | Required | Rule |
|---|---|---|
| `id` | yes | 2–40 of `a-z`, `0-9`, `-`; starts with a letter or digit. Never change it after publishing: it is how updates are matched. |
| `name` | yes | Up to 120 characters. |
| `version` | yes | Plain dotted numbers: `1.0.0`. Raise it for every release. |
| `author` | yes | Up to 120 characters. |
| `description` | no | Up to 4000 characters. |
| `settings` | no | Up to 32 values, each a number (within ±1e9), `true`/`false`, or text of up to 64 letters, digits, spaces and `. _ -`. Names: letters, digits, `_`, starting with a letter; not a Lua keyword. |
| `runsIn` | no | Where the feature may act. `"offline"` (the default): only in ordinary offline matches, never online, ranked, co-op, nets or tutorials; outside such a match `update`, `onHook` and `reset` are not called (`setup` always is). `"anywhere"`: in every match, for features that cannot change play (a display, a log). The signing review looks hard at every `"anywhere"`. |
| `controls` | no | Up to 16 settings players may change in Extra Cover (see *Settings players can change*). |
| `store` | no | `true` gives your code `ctx.store`, a few values kept between sessions (see *Remembering things*). |
| `overlay` | no | `true` lets your code draw on screen (see *Drawing on screen*). |
| `overlayImages` | no | `true` lets `draw` show pictures with `canvas.image` (needs `overlay`). |
| `textures` | no | 1-128 of your own pictures, drawn by name (see *Your own pictures*). |
| `sounds` | no | 1-32 of your own sounds (see *Your own sounds*). |
| `moreSounds` | no | `true` for up to 150 of them (needs `sounds`). |
| `soundVolume` | no | `true` to play your own sounds at a volume (needs `sounds`). |
| `models` | no | 1-8 of your own 3D models (see *Your own 3D models*). |
| `heads` | no | 1-4 heads for named players (see *Heads for players*). |
| `gameSounds` | no | `true` gives your code `ctx.sound`, to play the game's own sounds (see *Playing the game's sounds*). |

### Drawing on screen

With `"overlay": true`, Extra Cover calls `draw(canvas, dt)` every frame of a
match. It needs no hook of its own, whatever file your hooks are in. Draw what the
current frame should show; anything you do not draw in a frame is not shown:

```lua
function M.draw(canvas, dt)
  canvas.box(40, 40, 330, 52, { 0.02, 0.04, 0.09, 0.85 })
  canvas.text(62, 47, "BOUNDARIES 3", { size = "small", width = 300 })
end
```

Positions are 1920 x 1080 screen pixels from the top left, whatever the
player's resolution. Up to 64 boxes and 32 lines of text a frame, a line at
most 120 characters, in five sizes: `small` and `medium` for lines of text,
`large`, `xlarge` and `huge` for a title or one big number. It is drawn with the game's
own widgets, in the match HUD. Keep it small, clear of the score
bar and the middle of the screen, and cheap (it runs every frame); never
keep `canvas`. A feature that only draws needs no hooks: set `file` to
`sim/hud/emotesdisplay_hud.lua` and `hooks` to `[]`. In tests, `f.draw(dt)`
runs one frame and returns what was drawn.

With `"overlayImages": true` in feature.json (beside `"overlay": true`), pictures
too, 16 a frame (48 with `textures`): one of your own by its name in
`textures` (see *Your own pictures*), one of the game's own UI textures by its name in the
game's `uitextures` table (`intermediatelua/convant/uitextures.lua` in
`game/lua`, the names before `= { texture = ... }`), or a picture your
feature made with `ctx.pictures`:

```lua
canvas.image("BowlingHUD_RightPanel", 1500, 40, 213, 195)        -- the game's own
canvas.image(logo, 40, 100, 64, 64, { alpha = 0.8 })              -- your picture, once ready
canvas.image(icons, 800, 500, 96, 96, { crop = { 0.5, 0, 1, 0.5 },  -- one cell of an image sheet
  colour = { 1, 0.8, 0.2 } })                                      -- tinted gold
```

`crop = { u0, v0, u1, v1 }` draws one cell of an image sheet: the part from
(`u0`, `v0`) to (`u1`, `v1`), each 0 to 1 across the picture from its top
left, stretched to `w` x `h`. Anything else (numbers out of range or out of
order) draws nothing and returns `false` with the reason. `colour = { r, g, b }`
multiplies the picture's colours (white parts take the colour exactly); its
transparency stays `alpha`. Both are new: an Extra Cover from before them
would draw the whole picture untinted.

`w` and `h` are the size it is drawn at. A picture may cover boxes and text
drawn in the same place. `canvas.image` was seen working in game on
2026-12-13 and is on in Extra Cover from that release. An older Extra Cover
returns `false` and "not switched on" (draw so that the feature still reads
well without it); `load_feature{ images = false }` tests that case.
Without `"overlayImages": true` it returns `false` and says so.

### Remembering things

With `"store": true`, `ctx.store` keeps up to 64 values between sessions:
numbers, `true`/`false` or text up to 256 characters, 8192 bytes in all.

| Call | Does |
|---|---|
| `ctx.store.get(key)` | The value, or `nil`. |
| `ctx.store.set(key, value)` | Keeps it (`nil` removes it). Returns `false` and a reason if the key, the value or the room does not fit. |
| `ctx.store.keys()` | Every key, sorted. |
| `ctx.store.clear()` | Forgets everything. |
| `ctx.store.save()` | Writes now. At most every 2 seconds; Extra Cover also saves at each new match. |

Keys are names of up to 32 letters, digits and `_`. The values sit in a
file on the player's PC, which they can clear from your feature's panel or
edit by hand, so treat what you read back as untrusted: check its type and
range. Keep nothing personal in it. In tests, start it with
`load_feature{ store = { runs = 3 } }` and read it with `f.stored()`.

### Playing the game's sounds

With `"gameSounds": true`, `ctx.sound.play(name)` asks the game's own sound player
to play one of the game's sound names, such as `"Select"`. The names are the
game's own (find them where the game's Lua calls `playSound`); a name the game
does not know plays nothing. A name is letters, digits and `_` (up to 48), at
most 8 sounds a second. It returns `false` and a reason when it did not ask:
a bad name, too many, or the game's sound player has not run yet (it is
found the first time the game uses it). In tests, `f.sounds()` lists what
your feature asked to play; time there moves with the `dt` you pass
`f.update`.

`ctx.sound.stop(name, fade)` stops the copies of that sound **your feature**
started (`name` nil: all of them), fading over `fade` seconds (0-5, default
0.3). It never stops the game's own copy of a sound. `ctx.sound.isPlaying(name)`
says whether any copy of it is playing, the game's included. Extra Cover stops
your sounds at a reset, when the feature switches off, and when it leaves a
match it may run in, so a loop you start cannot outlive the match.

```lua
local snd
function M.setup(ctx) snd = ctx.sound end
function M.onGameEvent(name)
  if name == "BoundaryCrossEvent" and not snd.isPlaying("Select") then snd.play("Select") end
end
function M.reset() snd.stop() end   -- optional: Extra Cover stops them at a reset too
```

In tests, `f.playing()` lists your sounds still playing, `f.finishSound(name)`
ends one as the game would, and `f.gameSound(name, true)` pretends the game is
playing a sound of its own.

### The score and the players

With `"match": true`, `ctx.match.get()` returns the match as the score bar
reads it: a fresh table each time, `nil` outside a match.

```lua
local m = ctx.match.get()
if m and m.striker then
  canvas.text(40, 40, m.striker.name .. " " .. (m.striker.runs or 0) .. " (" .. (m.striker.balls or 0) .. ")")
end
```

Fields: `innings`, `overs` (completed), `balls` (legal balls this over),
`runs`, `wickets`, `freeHit`, `completed`, `battingTeam`, `fieldingTeam`,
`target` (the score to reach, in the last innings only), `maxOvers` (`nil` in a
match with no limit), `ballsPerOver`, and `striker`, `nonStriker` and `bowler`
with their names and figures. Any of them
can be `nil` (a game update can move one), so check before you use them. In
tests, `f.setMatch{ ... }` sets what it returns.

### Who is on the field

With `"players": true`, `ctx.players` says who is on the field and where:

```lua
for _, p in ipairs(ctx.players.get() or {}) do
  ctx.log(p.side .. " " .. (p.role or "-") .. " " .. (p.name or "?") .. " at " .. p.at[1] .. ", " .. p.at[3])
end
```

Each player has `id` (the same all match), `side` (`"batting"` or
`"fielding"`), `role` (`"striker"`, `"nonStriker"`, `"bowler"`, `"keeper"`, or
nothing for the other fielders), `name`, `at` and `facing`.
`ctx.players.find("bowler")` gives one of them, and `ctx.players.ball()` gives
`{ at = { x, y, z } }`. Everything can be `nil`: outside a match, between
batters, or when a game update moves it.

Places are the camera's: metres, the middle of the pitch at 0, the second
number the height (0 for a player: the ground at their feet). So a shot can
look at someone:

```lua
local b = ctx.players.find("bowler")
if b then
  ctx.camera.shot{ at = { b.at[1] + 6, 1.8, b.at[3] + 4 }, look = { b.at[1], 1.5, b.at[3] }, fov = 30, seconds = 3 }
end
```

You get copies: changing one changes nothing in the game. In tests,
`f.setPlayers{ ... }` and `f.setBall{ x, y, z }` say who is there. Not yet seen
in a match ([COMPATIBILITY.md](COMPATIBILITY.md)).

### A camera shot

With `"camera": true` a feature can show a short shot of its own between
balls:

```lua
function M.onMoment(name)
  if name == "boundary" then wanted = true elseif name == "ballDead" and wanted then
    wanted = false
    ctx.camera.shot{ at = { 60, 3, 20 }, look = { 0, 1, 0 }, fov = 30, seconds = 4,
      to = { at = { 50, 6, 30 } } }                  -- moves there, eased
  end
end
```

Places are in metres: the middle of the pitch is 0, `y` is up. Extra Cover
allows a shot only while the ball is dead and no replay runs, because
footwork and fielding follow the camera; the moment the ball is live your shot
ends and the game's camera is back, with nothing to undo. `shot` answers
`true`, or `false` and the reason (try again at the next dead ball).
`ctx.camera.stop()` hands back early. Keep shots short and clear of players
and stands, and never over a scene the game is showing. In tests, `f.camera()`
says what the picture shows and `f.ballDead(false)` sends the ball live.

### Slow motion

With `"time": true`, `ctx.time.slow(0.4, 2)` runs the game at 40% of its
speed for two seconds, for a celebration or the moment a wicket falls:

```lua
function M.onMoment(name)
  if name == "wicket" then wanted = true
  elseif name == "ballDead" and wanted then wanted = false ctx.time.slow(0.4, 2) end
end
```

It works only while the ball is dead, between 0.1 and 0.9 of normal speed, for
at most 5 seconds. Extra Cover always puts the speed back: at the end, when the
ball goes live, at a replay, a new match, an error or a switch-off. It answers
`false` and why when the game is already changing the speed itself. Offline
features only: online, game time is shared with the other player. In tests,
`f.speed()`.

### A scene after the ball

After some balls the game cuts to a player: the bowler claps, the captain waves
a fielder over. With `"scenes": true` your feature chooses who and what:

```lua
function M.onMoment(name, info)
  if name == "boundary" and info.six then ctx.scene.afterBall("captain-angry") end
end
```

Ask any time during the ball; the scene comes as that ball ends, in place of
what the game would have shown. When the game has something of its own to show
(a wicket, an appeal, a review, a stats card) yours waits for the next free
ball, six at most. `afterBall` answers `true`, or `false` and why, and
`ctx.scene.waiting()` says what is still to come. The names are a fixed list
([reference](REFERENCE.md#ctx)), each a scene the game plays at this moment
itself, so a wrong name is refused and cannot upset the game. Offline features
only. In tests, `f.ballEnds()` answers the scene that was shown.

### Keys and buttons

A feature can react to up to 12 keys, controller buttons and sticks, named
in `feature.json`:

```json
"input": ["k", "triangle"]
```

```lua
function M.onInput(name)                   -- each press, during a match
  if name == "k" then showTable = not showTable end
end
function M.draw(canvas)
  if ctx.input.down("triangle") then ... end   -- held right now
end
```

Keyboard `a`-`z`, `0`-`9` and `F1`-`F12`; on a pad `cross`, `circle`,
`square`, `triangle`, `l1`, `r1`, `l2`, `r2`, `l3`, `r3`. Extra Cover reads
them once a frame during a match, from the game's own keyboard and pad, so
the game still gets every press too: pick keys the game does not use at that
moment (a toggle on `k` is fine; `cross` while batting plays a shot as well).
`start` is the game's pause and cannot be named. The review checks what each
does is plain to the player. In tests, `f.press("k")` presses one and
`f.hold("triangle", true)` holds one.

The D-pad is `dpad-up`, `dpad-down`, `dpad-left` and `dpad-right`. Letting
go of a key or button calls `onInputRelease(name)`, if the feature has one. The
sticks, `ljoy-x`, `ljoy-y`, `rjoy-x` and `rjoy-y`, have a position instead
of presses. `l2` and `r2` are buttons: the game reports them as fully down or not
at all, so `ctx.input.axis("l2")` is 0 or 1, never in between:

```json
"input": ["l1", "cross", "rjoy-x", "rjoy-y"]
```

```lua
function M.onInput(name) if name == "l1" then open = true end end
function M.onInputRelease(name) if name == "l1" then open = false end end   -- a hold-to-open menu
function M.draw(canvas)
  local x, y = ctx.input.axis("rjoy-x"), ctx.input.axis("rjoy-y")  -- each -1 to 1
  ...
end
```

The game uses the sticks too (the left one moves players, the right one aims
shots and spin), and it still reads them while your feature does: read a
stick only when your feature has the player's attention, such as while a
menu of yours is open between balls. Up and right are
above 0. In tests, `f.release("l1")` lets go and
`f.axis("rjoy-x", 0.8)` moves a stick.

### A debug panel

With `"debug": true`, `ctx.debug` shows what your feature is doing in a panel
Extra Cover draws at the left edge, from y 300 down, with Extra Cover's name and your
feature's name and version on it:

```lua
function M.update(dt, self)
  ctx.debug.set("ball", ball)              -- a row: name and value (16 rows at most)
end
function M.onGameEvent(name)
  ctx.debug.note(name)                     -- a line in the last 5, with the time
end
```

Extra Cover adds rows of its own: the feature's state (running, waiting for
an allowed match, switched off and why), its errors and the time it takes.
`ctx.debug.clear(key)` removes a row (no key: all of them), `ctx.debug.show(false)`
hides the panel, `ctx.debug.on()` says whether the panel is built in. The panel
is built only while developer mode is on in Extra Cover: players never see
it, and `ctx.debug` does nothing for them, so you can leave the calls in. Several
features' panels stack. In tests, `f.debug()` returns its rows and notes.

#### From the game into your tests: inspect and fixture

`ctx.debug.inspect(value, label)` writes a value to the feature's log as Lua
text, tables and all (6 levels deep, 100 entries a table, 6000 characters),
with a game class's name as a comment. It writes again only when the value
changes, so it can sit in `update`:

```lua
function M.postfix(name, args)
  if ctx.debug.inspect then                -- nil on an older Extra Cover
    ctx.debug.inspect(args[1], "batter")   -- what the game passed, as Lua
  end
end
```

`check` notes a call that is not guarded like this.

Play a match in developer mode, then run `ec-feature fixture`: it reads the
log and writes `test/fixtures.lua`, the last value of each label (`--all`:
every distinct value). Tests read it as `fixtures`:

```lua
test("works on a real batter", function()
  local f = load_feature{}
  expect_eq(f.prefix("getScale", { fixtures.batter }), "skip")
end)
```

Functions and the game's own objects (userdata) cannot be written down: they
are `nil` there, with a comment saying what was. Inspect a field of such an
object (`obj.runs`) instead. Running `fixture` again refreshes the labels in
the log and keeps the others; it never replaces a `test/fixtures.lua` you
wrote yourself. Like the rest of `ctx.debug`, inspect writes nothing for
players. In tests, `f.inspected("batter")` is the text it wrote.

#### Traces: replay a match in your tests

While developer mode is on, Extra Cover keeps a trace of a feature you built
yourself (never a signed one): each call that reached it, with what the game
passed and what the feature answered. That covers setup, resets, events,
game events, input, prefix, postfix and line calls, but not `update` or
`draw`. It keeps 25 calls of each kind a match and starts a fresh trace
each session. Nothing in the feature changes for it.

After a match, run `ec-feature trace`. It copies the trace into
`traces/<date and time>.trace` (`--name first-test` names it, `--old` takes
the session before). From then on `ec-feature test` replays every trace in
`traces/`: the same calls, in order, with the same arguments. It fails when
an answer or an error differs from the game's:

```
  FAIL replay traces/first-test.trace (212 calls): 2 of 212 calls differ from the game:
  #41 prefix getScale: answered { "skip", 0.8, n = 2 }, in the game false
  #97 event ballBowled: an error now, none in the game: onHook: src/feature.lua:30: ...
```

So a match you played becomes a test. A change that makes the feature act
differently on what the game really passed shows up before you play again.
Keep a trace once the feature behaves as you want. After you change its
behaviour on purpose, take a new one.

Commit your traces: the signing review reads `traces/` and, once the code
has been read, replays them on the exact code it signs. A trace of the
version you submit, from a real match, is the best evidence that the feature
does what it says. For a feature with prefix, postfix or line hooks, expect
to be asked for one. `ec-feature test --replay-only` runs the replay alone,
as the review does: no test file runs.

What a trace holds, and what it does not:
- Values, as `ctx.debug.inspect` writes them: tables 6 levels deep, 100
  entries a table, 6000 characters. Functions and the game's own objects
  are `nil`, so code that calls a method of a game object (`obj:method()`)
  fails in a replay. Read fields where you can (they replay), or test that
  code with plain tables.
- Only the calls. What the feature reads by itself (`ctx.match`, the store,
  files, time) is the test's, not the game's.
- What the game passed, such as team and player names. Keep the traces in
  your repository only if you are happy to share that.

### Your own sounds

A feature can bring up to 32 sounds of its own: WAV files in `data/`, named in
`feature.json`:

```json
"sounds": { "whoosh": "whoosh.wav", "sting": "sting.wav" }
```

Play one with `ctx.sound.play("whoosh")`; `stop` and `isPlaying` work on it too.
Names are lowercase letters, digits and `_` (up to 24, not starting `sfx`), so
they never clash with the game's. Extra Cover adds each one to the game's own
sound data as a new sound, and no game sound is replaced. So:

- own sounds play **in matches** (the match's sound system plays them);
- all installed features together can have 10 minutes of sound in the game; past
  that an install is refused, naming the features that have them;
- a WAV named in `sounds` is not in `ctx.data`, and does not count toward its 1 MB.

A sound is a plain WAV: 8 to 32-bit (or 32-bit float), mono or stereo,
8 to 96 kHz, up to 30 seconds and 8 MB, and up to 60 seconds and 12 MB for one feature's
sounds together. Extra Cover turns it into the game's own format
(stereo, 44.1 kHz) at install; `ec-feature check` makes the same conversion
and refuses a file it could not use. Keep it short and not too loud: the
review listens to every one.

**More of them.** `"moreSounds": true` raises the limits to 150 sounds, 300
seconds and 32 MB for the feature; one sound is still up to 30 seconds. Use mono
at 22 or 32 kHz for speech: it is plenty, and a third of the size.

**Volume.** With `"soundVolume": true` you choose how loud each of your own
sounds plays:

```lua
ctx.sound.play("whoosh", { volume = 0.5 })   -- above 0, up to 1 (as recorded)
if not ctx.sound.anyPlaying() then ctx.sound.play("next_line") end
```

A volume is set as the sound starts and does not change while it plays. It is
rounded to the nearest of seven steps (1, 0.71, 0.5, 0.35, 0.25, 0.13 and 0.06).
It works on your own sounds only: with one of the game's names `play` returns
`false` and the reason. `anyPlaying()` is true while any feature's own sound
plays, yours or another's, so that two do not talk over each other. In tests
`f.volumes()` lists the volumes.

Both need the next Extra Cover; an older one asks the player to update.

### Your own pictures

A feature can bring up to 128 pictures: `.png` files in `data/`, named in
`feature.json`:

```json
"overlay": true,
"overlayImages": true,
"textures": { "smith": "smith.png", "badge": "badge.png" }
```

Draw one by its name, with nothing to load or free first:

```lua
canvas.image("smith", 60, 800, 256, 256)
```

Extra Cover turns each into a picture file of the game's own kind when the player
installs the feature, as a new file: none of the game's pictures change, and
removing the feature takes them out. The game loads one only while it is shown,
so a set of player portraits costs nothing until you draw it. A feature with
`textures` can draw 48 pictures a frame in place of 16.

- PNG, up to 1024 pixels a side. Make it about the size you draw it at (1920 x 1080
  screen): larger only costs memory.
- 16 MB of files, and 16,777,216 pixels in all: sixteen of 1024 x 1024, 64 of
  512 x 512, or all 128 at 256 x 256 with room to spare.
- 192 MB in the game for all installed features together; past that an install
  is refused, naming the features that have them.
- A name in `textures` comes before a game picture of the same name. Its `.png`
  is not in `ctx.data`, and does not count toward its 1 MB or 64 files.

`ctx.textures.path("smith")` gives the picture's path in the game, for a
`postfix` hook on a game function that answers which picture to load.

Use `ctx.data.image` and `ctx.pictures` when your code makes or changes the
pixels, or for a picture in a screen edit. Bring only your own work or
work you may share: the review opens every one, and refuses real sponsors, club
badges and photos of players used without leave. Needs the next Extra Cover; an
older one asks the player to update.

### Portraits of the players

`"portraits": true` gives `ctx.portraits`: a head and shoulders of each player in
the match, drawn by the game from the player's own model, so created players and
edited faces look as they do in play. It needs `"pictures": true`, and
`"overlay": true` with `"overlayImages": true` to draw them yourself.

```lua
function M.draw(canvas)
  for i, p in ipairs(ctx.portraits.players() or {}) do
    local face = ctx.portraits.get(p.id)
    if face and face.state == "ready" then
      canvas.image(face, 40 + (i - 1) % 11 * 168, p.side == "home" and 200 or 560, 160, 200)
    end
  end
end
```

- **Who:** everyone in both line-ups, whether on the field or not. Only during a match.
- **When:** they are made one after another, about half a second each. Ask for the
  ones you will show a little before you show them, and draw something else
  until `state` is `"ready"`.
- **How they look:** 256 x 320, in this match's kit, no cap, helmet or glasses, clear
  around the player.
- **How many:** 30 at once, among the 64 pictures a feature can have.
- They all go at a reset. Ask again: `get` does it for you.
- One that cannot be made has `state` `"failed"` and `why`. Keep a plain card for it.

In tests, `f.setLineups{ { id = 4, name = "A", side = "home" } }` starts a match
with those players, a portrait is ready at the next call, and `f.failPortrait(4)`
makes one fail.

### Heads for players

A feature can give up to 4 heads to players you name. Each starts from one of the
game's own heads, the one it is `like`, and brings only what is yours: another
shape, your own pictures, or both.

```json
"heads": {
	"smith": {
		"like": "firstLast_123",
		"shape": "smith.head",
		"colour": "smith.png",
		"wornBy": ["Alex Smith"]
	}
}
```

Players get your head when they install the feature. None of the game's heads
change, and removing the feature takes yours out. It blinks, talks and moves as the head it is
like does.

| Field | |
|---|---|
| `like` | The game's head it is made from, by the name of its files. Its hair, beard, caps and helmet come with it. With a `shape`, Extra Cover fits them to it. |
| `shape` | A `.head` file in `data/`: how far each point of the skin moves. See below. |
| `colour` | A `.png` in `data/`: the skin, laid out as the game's own head pictures are. |
| `normal` | A `.png`: its normal map. |
| `material` | A `.png`: its material picture, in the game's own channels. |
| `hair` | Another of the game's heads: yours gets the top of its hair, fitted to your shape. `false`: none. Or an object, for [a shape of your own](#hair-and-beard-of-your-own). |
| `sides` | The same for the sides of the hair. Left out, they come from the head in `hair`. |
| `moustache`, `chin`, `sideburns` | The same for each part of the beard. |
| `look` | Colours and the like, in the game's own numbers. See below. |
| `wornBy` | 1-8 players: first name, then last name, as the game shows them. Capitals do not matter. |
| `insteadOf` | One of the game's heads, by its name: every player who has it gets yours. |

Give at least one of the fields above `wornBy` besides `like` (what you leave out
stays the `like` head's), and `wornBy`, `insteadOf` or both. Pictures are
square: 256, 512, 1024 or 2048 pixels a side, 64 MB of files for all the heads
together.

**Where they show.** Extra Cover decides this; `runsIn` changes nothing here.

| Where | Your heads |
|---|---|
| Offline matches, nets and training | yes |
| Offline menus: the player and team managers, career, tours, competitions | yes |
| Friendly online matches (custom and invited) | yes, on the screen of the player who installed them |
| Online menus and the lobby, the community's pages | no |
| Quick matches, ranked matches, leagues, Pro Team | no |

In a friendly online match your heads are on both teams, if both have the player.
The others see what is set in their own game: nothing of yours is sent to them. The player editor shows your head over the look
being edited; what it saves is the player's own look.

**Hair and beard.** The `like` head must have a place for each part you take from
another head: to give a beard, start from a head with a beard, and for side hair
from one with side hair. Extra Cover refuses the feature when it has none. If
your picture has a beard painted on, set the three beard parts to `false` or
choose hair that suits it. Hair that has nothing for a cap or a helmet is not
drawn under one.

`look` can set `hairColour1`, `hairColour2`, `hairTipsOption`, `beardColour1`,
`beardColour2`, `beardTipsOption`, `beardShadow_type`, `eyeTexture`,
`skinTexture` and `hairTexture_cap` (the short hair painted on the scalp under
the hair). Left out, the colours are the player's own and the scalp goes with the
hair. A number the game does not have is ignored.

```json
"hair": "firstLast_456",
"sides": "firstLast_789",
"chin": false,
"look": { "hairColour1": 14, "hairColour2": 47 }
```

#### Hair and beard of your own

Each of the five parts can also be an object, with a shape you made:

```json
"hair": { "like": "firstLast_456", "shape": "smith_top.hair" },
"sides": { "like": "side_mullet_messy_long02_male", "shape": "smith_sides.hair", "cap": "smith_sides_cap.hair" },
"chin": { "like": "firstLast_789", "shape": "smith_chin.hair", "style": 7 }
```

| Field | |
|---|---|
| `like` | The game's head whose hair or beard you started from. For `hair` and `sides` it can be one of the game's own hairstyles, whose names end in `_male` or `_female`; that needs a `shape`. Left out: the head's own. |
| `shape` | A `.hair` file in `data/`: how far each point moves. |
| `cap` | `hair` and `sides` only: the shape of what shows under a cap or a helmet. Left out, Extra Cover works it out from `shape`. That is close for short hair; long hair usually needs its own. |
| `style` | The game's number for the cut. It picks the strand pictures and how the hair swings. Left out, it is that of `like`. |

**Your shape is not fitted to the head.** Extra Cover puts each point where you
put it, so place the hair on your own head first. Without a `shape`, hair from
another head is fitted for you.

1. In Extra Cover, in *Save a player's head*, choose the part to save, such as
   *Hair, top*. Save your own head's shape too, to place the hair on.
2. Shape the hair in Blender or another 3D tool. Move points only. To hide
   strands, move them under the skin: do not delete them. No point may move more
   than 15 cm.
3. Export only the hair, as `.glb`, with normals and UVs. It has two UV maps; keep both. The
   second says which point is which.
4. Write the difference:

   ```
   ec-feature head hair firstLast_456-hair.glb edited.glb data/smith_top.hair
   ```

You shape the most detailed hair only. The simpler versions the game draws from
further away follow it. The strands keep their pictures, their tint and the
bones they swing on.

**To make the head's shape:**

1. In Extra Cover, turn on developer mode. In Settings → Troubleshooting, use
   *Save a player's head* and type the name of the game's head. It saves a
   `.glb` in your Downloads folder.
2. Open the `.glb` in Blender or another 3D tool and sculpt a copy. Move points
   only: do not delete, merge, subdivide or remesh, and do not change the UV
   map. Keep the head where it is and at its own size. No point may move more
   than 10 cm.
   Start from the head you name in `like`. A shape made from another head may be
   refused: not all of the game's heads are laid out the same.
3. Export the copy as another `.glb`, then write the difference:

   ```
   ec-feature head shape firstLast_123.glb edited.glb data/smith.head
   ```

The eyes, teeth, tongue and bones follow the skin, so shape only the skin. The
`.glb` Extra Cover saved is the game's: keep it out of your repository and your
feature. The `.head` file holds only your changes.

A feature of heads alone has no code. Its hooks.json names the game file of the
players' looks, with no hooks, and `src/feature.lua` is `return {}`. Take `"overlay": true` and
anything else that needs code out of the template's feature.json:

```json
{ "file": "design/characters/assetmap.lua", "hooks": [] }
```

- A player with a PlayFace (a photo face) shows your head when `wornBy` names
  them. With `insteadOf` only, they keep the PlayFace. The PlayFace itself is not
  changed: it is back when your feature is removed. This needs the Extra Cover
  version that adds heads.
- A head made from a man's head is not shown on a woman, or the other way round.
- When two installed features give one player a head, only one of them shows;
  Extra Cover says so before the install.
- All installed features' heads take at most 512 MB in the game together.

`examples/new-head` is a small one to copy.

Bring only your own work, or work you may share: the review opens every picture
and shape. It refuses faces taken from another game, and anything that mocks or
demeans the person it shows.

### Your own 3D models

A feature can bring up to 8 still 3D models: `.glb` files in `data/`, named in
`feature.json`:

```json
"models": {
  "stage": "stage.glb",
  "guides": { "file": "guides.glb", "on": "pitch", "matches": "limited-overs" }
}
```

Extra Cover builds each one into the game as a new file when the player
installs the feature. None of the game's own models change, and removing the
feature takes them out.

**A model you place** (`stage` above) shows only where the game asks a Lua
function which model to load. Hook that function and answer
`ctx.models.path("stage")`. For the props of cutscenes it is `getPropPath` in
`design/cutscenes/cutscene_props.lua`, whose last argument names the prop:
`trophyPodium` is the stage and `customTrophy` the trophy. Seen in real
matches: a coin of our own at the toss (`props/coin/models/coin.model`) and
lines on the pitch. A stage or trophy in a final is still to be seen.

```json
{
  "file": "design/cutscenes/cutscene_props.lua",
  "anchors": [{ "line": "function getPropPath(", "count": 1 }],
  "hooks": [{ "target": "getPropPath", "when": "after", "call": "postfix", "event": "prop" }]
}
```

```lua
function M.postfix(name, results, self, matchState, matchEntity, prop)
	if name == "prop" and prop == "trophyPodium" then
		return "replace", ctx.models.path("stage")
	end
end
```

(`ctx` is the one `setup(ctx)` gave you.) Answer only for the prop you mean, so
every other one stays the game's. The scene puts your model where its own would
be, so build it to the same size, around the same origin.

**A model with `"on": "pitch"`** needs no hook: Extra Cover lays it on every
ground as it loads, with the game's own crease lines. X is across the pitch, Z
runs along it, 0 is the middle of the pitch, and each middle stump is 10.06 m
from it. Keep it flat (within 2 cm of Y = 0), and inside 5 m across and 15 m along.
`"matches": "limited-overs"` leaves it out of matches without those creases,
such as Tests. It has no path.

Export from Blender as **glTF Binary (.glb)** with *Normals* and *UVs* on, in
metres, Y up. Limits, checked by `ec-feature check`:

- 4 MB a file, and 12 MB together;
- 60,000 vertices, 100,000 triangles, 4 materials, 50 m long;
- PNG pictures up to 1024 pixels a side: colour, normal, and metal/roughness;
- 48 MB in the game for one feature's models, and 96 MB for all installed
  features together. Pictures take most of it.

There is no animation, skin or Draco compression. A `.glb` named in `models` is
not in `ctx.data` and does not count toward its 1 MB. Bring only your own work
or work you may share: the review opens every one, and refuses real sponsors,
trophies and logos used without leave.

### Settings players can change

Each entry in `controls` names a setting and how Extra Cover shows it. The
setting's own value is the default.

| Setting's value | Control | Fields |
|---|---|---|
| a number | a slider | `label`, `min`, `max`, optional `step`. The default must be inside `min`–`max`. |
| `true`/`false` | a switch | `label` |
| text | a list | `label`, `choices`: 2–12 texts, each once, including the default |
| text | a text box | `label`, `"type": "text"`, optional `maxLength` (1–64, default 32; the default must fit) |
| `"#RRGGBB"` | a colour picker | `label`, `"type": "colour"` |

Every control may have a `help` line. Labels are up to 40 characters and help
up to 160, of letters, digits, spaces and `. , ' ( ) % & / + ? ! : -`.

```json
"settings": { "strength": 1, "flash": true },
"controls": {
  "strength": { "label": "Strength", "min": 0, "max": 2, "step": 0.1 },
  "flash": { "label": "Flash on a wicket", "help": "Turn off if it distracts you" }
}
```

A player's choice reaches your code in `ctx.settings`, like any setting.
Extra Cover only ever passes a value inside the control (a number in range,
`true`/`false`, one of the choices, text up to `maxLength` with no control or
line characters, a `#RRGGBB` colour), so make sure every value in range is
safe: the signing review checks it. Treat a text box's value as text: show
it, compare it, never build code, a path or a pattern from it.

`ctx.util.colour(hex, alpha)` (there only when the feature has a colour control)
turns a colour setting into what canvas takes:

```lua
canvas.box(40, 40, 200, 8, ctx.util.colour(ctx.settings.tint, 0.8))
```

**Changed while the game runs.** A player can change settings without
closing Cricket 26. The game takes them at the next match: before your
`reset`, `ctx.settings` already holds the new values and `onSettings(settings)`
is called (only when something changed). Read `ctx.settings` when you use a
value rather than copying it once in `setup`, or copy it again in
`onSettings`. Tests: `f.setSettings{ key = value }`, then `f.reset()`.

A feature with no `reset` hook, `events` or `moments` takes it too: at the first
call of the next match. `reset()` itself is still not called for it.

### A page in the pause menu

`"menu": "Steady Hands"` puts your settings in the game as well: a row with
that title at the top of Pause → Settings, opening a page of its own.

```json
"menu": "Steady Hands",
"settings": { "strength": 1, "glow": true },
"controls": {
  "strength": { "label": "Strength", "min": 0, "max": 2, "step": 0.25 },
  "glow": { "label": "Glow" }
}
```

Extra Cover builds the page from your `controls`, in the game's own menu, so
there is no menu code to write and no other mod's page to fit beside. Numbers
go up by `step` (at most about 100 steps are offered; without a `step`, 20
parts), switches are On and Off, choices are listed. Y puts a setting back to
your own value. Text and colours stay in Extra Cover.

A change takes effect **at once**: `ctx.settings` holds it and
`onSettings(settings)` runs, perhaps in the middle of a match, so do not start
a match over in `onSettings`. It is kept, and Extra Cover shows it too. If a
setting can only take effect later, say so in its `help` and `label`
("Stripes (next match)"). The page shows only in matches your feature may act
in. Tests: `f.menu{ strength = 2 }`; `ec-feature test` also changes every
setting mid-match in its lifecycle check.

### Files of its own

`"files": true` gives `ctx.files`: a folder of the feature's own on the
player's PC, for records, caches, or files the player writes for it (a
player can open the folder from the feature's panel). Only that folder:
names are a-z, 0-9, `_` and `-` with an optional `.extension`, never a path.
Writes are whole (never half a file). Limits are in
[REFERENCE.md](REFERENCE.md#ctxfiles). Anything read back may have been
edited by hand: check it.

### Pictures

`"pictures": true` gives `ctx.pictures`. `fromPixels(engine, w, h, rgba)`
turns 4-byte pixels into a picture an `image` prop can show;
`readPixels(engine, texture)` gives a texture's pixels back (for example a
render you made with the game's renderer, to cut its background out).
Both take a few frames: the call returns a handle whose `state` turns
`"ready"` or `"failed"`. Extra Cover does the work through the game's own
file system and frees every picture at the feature's reset.

## hooks.json

| Field | Required | Rule |
|---|---|---|
| `file` | yes | One game Lua file, as its path in the game's gameplay scripts: `a-z`, `0-9`, `_` and `/`, ending `.lua`, at most 120 characters. |
| `anchors` | no | Up to 8 `{ "line", "count" }`. `line` is text copied from the game file (one line or part of one, up to 160 characters; it is found anywhere in the file, so a long signature needs only its distinctive start); `count` is how many times it occurs there (1–64). The decompiler's numbered names (`var_10_3`, `arg_5_1`, `iter_2_0`) are ignored when matching, since updates renumber them. If a game update changes the line itself, Extra Cover says your feature needs an update instead of installing it. |
| `hooks` | yes | 1–48 hooks, below (may be empty, or left out, when the file has line hooks). |
| `lines` | no | 1–32 line hooks: calls to your code at one line **inside** a game function (see *Line hooks*). |
| `alsoFiles` | no | Up to 17 further game files (18 in all), each `{ "file", "anchors", "hooks", "lines" }` with the same rules. Each file appears once, and all files together hold at most 48 hooks and 32 line hooks. |
| `events` | no | Up to 32 game event names, each once (see *Game events*). |
| `props` | no | Up to 8 game view model classes, each `{ "file", "class", "add" }`, to show your own values on screen (see *Showing your values in the game's UI*). |

### Match moments

The simplest way to react to the match: name the moments in `moments` and
Extra Cover calls `onMoment(name, info)` when each happens:

```json
"moments": ["boundary", "wicket", "release"]
```

```lua
function M.onMoment(name, info)
  if name == "boundary" and info.six then sixes = sixes + 1 end
  if name == "wicket" and info.how == "bowled" then show("Timber!") end
  if name == "release" and info.speed and info.speed > 145 then show("Quick!") end
end
```

`info` says what happened, in plain numbers, words and `true` or `false`:

| Moment | When | `info` |
|---|---|---|
| `toss` | the toss is decided | nothing |
| `innings` | an innings starts. Not sent when the player skips ahead into it (simulates the rest of an innings): to be sure, compare `ctx.match.get().innings` at `ball` | `innings`, `battingTeam` |
| `ball` | a ball starts (the bowler at the mark) | `batter`, `bowler` |
| `release` | the bowler lets the ball go | `bowler`, `speed`, `kind`, `delivery`, `length`, `slower`, `effort` |
| `shot` | the batter plays at the ball, and hits it or misses | `contact`, `timing`, `edge`, `thinEdge`, `fullToss`, `batter` |
| `noBall` | a no-ball | `bowler` |
| `wide` | a wide | `bowler` |
| `appeal` | an appeal (once, however many players appeal) | nothing |
| `boundary` | the ball crosses the rope (four or six) | `runs`, `six`, `batter` |
| `wicket` | a wicket falls | `how`, `batter`, `bowler` |
| `ballDead` | the ball is dead | nothing |
| `over` | an over is completed | `bowler`, `overs` |
| `newBatter` | a new batter comes in | nothing |
| `bowlerChange` | the bowler changes | `bowler` |
| `replay` | the game queues a replay | nothing |
| `matchEnd` | the match ends | `draw`, `winner` |

What each value means is in [REFERENCE.md](REFERENCE.md#what-a-moment-says).
`info` is always a table, but any value in it can be `nil` (a game update can
move one), so check a number before you compare it.

**`shot` is every ball the batter plays at**, a play and a miss too. For a ball
that was hit, ask `info.contact`. A ball left alone brings no `shot`.

**The score at a moment.** `runs` in `ctx.match.get()` climbs *during* a ball, as
the score bar's does, so at `boundary`, `wicket` or `ballDead` it may not have
all of that ball's runs yet. By the next `ball` everything is counted: the total,
the batters' and the bowler's figures, and the balls this over. For what a
ball was worth, keep the total at each `ball` and compare it with the one
before; `wide` and `noBall` come between the two. The last ball of an innings has no
next `ball` in it: take its total at `over` or `innings`.

Extra Cover keeps the link from each moment to the game's own events. When a
game update renames an event, Extra Cover follows it and your feature needs no
change. `info` holds no game object, so there is nothing to keep by mistake. A
moment comes each time the game raises it (a replay may bring some again): if
you want once a ball, keep your own flag and clear it at `ball`. With hooks
elsewhere, moments need nothing more; a feature that only hears moments names
`listeners/vibration/vibration_listener.lua` as its file with `hooks: []`.

In tests, `f.moment("boundary", { runs = 6, six = true })`. A value that moment
never has is an error there, so a spelling mistake cannot pass.

### Game events

When `info` does not say what you need, and you need what the game passes with an event (where the ball
went), use the game's events directly:

Many things in a match reach the game's own code as named events:
`BowlingStartEvent`, `BowlingReleaseEvent`, `BatStrikeEvent`,
`StrikerHitEvent`, `BoundaryCrossEvent`, `FallOfWicketEvent`,
`EndOfBallEvent`, `BallIsDeadEvent`, `DisposalEvent` and many more (search the
game's Lua for `"…Event"` strings to find others). List the ones you want in
`events` and Extra Cover calls `onGameEvent(name, event, ...)` with each, as
the game sends it, in every match. Each new match calls `reset()` first.

A feature that only hears events needs no hooks: set `file` to
`listeners/vibration/vibration_listener.lua` (the game file events reach
features through) and `hooks` to `[]`.

Read what you need from the event and keep numbers and text only. Never keep
the event, a player or any other game object after `onGameEvent` returns: the
match lets go of them, and a feature still holding one can crash the next
match. The signing review checks this.

### Several game files

When a feature needs hooks in more than one game file, list the others in
`alsoFiles`. It is still **one** feature: one copy of your module, set up once,
with one `settings`, one error count and one log, whichever of its files the
game loads first. Every name your code reads (a game class such as
`Radar`, a helper the game defines) is looked up in each of its files in
turn, the main `file` first, so a hook in one file and a class in another
work together.

A hook:

| Field | Rule |
|---|---|
| `target` | The game function, as `Name.function` (up to four parts, e.g. `Name.part.function`). It must be defined exactly once in the file, as `function Name.fn(`, `function Name:fn(` or `Name.fn = function(`. A function of the file itself (`function getShouldDeclare(` at the start of a line, no `local`) is its bare name. |
| `when` | `"before"` or `"after"` the game's own function runs. The game function runs and its return values are kept, unless a `prefix` or `postfix` hook changes that. |
| `call` | `"update"`: calls `update(dt, ...)`. `"event"`: calls `onHook(event, ...)`. `"prefix"` (with `when: "before"`): calls `prefix(event, ...)`, which may change the call. `"postfix"` (with `when: "after"`): calls `postfix(event, results, ...)`, which may change the results. See *Changing what the game does* below. |
| `event` | For `event`, `prefix` and `postfix` hooks: a name of letters and digits, passed to your function so one function can serve several hooks. |
| `reset` | Optional `true`: call `reset()` first (put it on the hook that starts a match). |
| `optional` | Optional `true`: the feature works without this hook. If a game update removes its function, the hook is left out and the rest of the feature keeps working, instead of the whole feature needing an update. Its errors are its own: 25 switch off only this hook until the next match, where any other hook's errors count for the whole feature. |
| `runsIn` | Optional `"anywhere"`: this hook also runs outside an ordinary offline match, in menus, the front end and while a match is set up. If it changes play, ask `ctx.offline(matchInData)` first. It runs in every mode, online included, players are told so, and the review reads it closely. |

The same target can be hooked once `before` and once `after`.

### Line hooks

A hook runs before or after a **whole** game function. When what you need
happens in the middle of one (a value the game works out and then uses, a
step in a `local function`, a flag it sets and never shows), hook that
**line** instead:

```json
"lines": [
  {
    "at": "local var_4_8 = arg_4_2:getOffer()",
    "side": "after",
    "target": "CareerOffer.respond",
    "locals": ["var_4_8", "arg_4_1"],
    "event": "offer"
  }
]
```

| Field | Rule |
|---|---|
| `at` | Text of one line of the game file (1–160 characters, may be part of the line). The numbers in numbered names are ignored when matching, their kind is not: `var_4_8` matches any `var_N_M`, never an `arg_`. A name written twice must be the same local both times. It matches whole words at its ends: `score = 1` is not found in `highscore = 10`. |
| `side` | `"before"` or `"after"` that line. |
| `target` | Optional. The function the line is in, named as for hooks. With it, `at` must be found exactly once **inside that function**; without it, exactly once in the whole file (how a line in a `local function`, which has no name you can target, is reached). |
| `locals` | Up to 8 numbered names (`var_4_8`, `arg_4_1`, `iter_2_0`) your code gets, in this order. Each must appear in `at`, or be an argument of the `target` (`arg_N_K`: K is its position, 0 first). Nothing else: your code sees only what the line itself uses. |
| `event` | A name of letters and digits, passed first so one `line` function can serve several line hooks. |
| `canReturn` | Optional `true`: `line` may also answer `"return"` and end the function there. Needs a `target`, and the line must be in the target itself, not in a function written inside it. |
| `optional`, `runsIn` | As for hooks. |

Your module's `line(name, ...)` gets the event and the locals, and answers:

| Return | Effect |
|---|---|
| nothing | The game carries on as it would without you. |
| `"set", v1, v2, ...` | The listed locals get these values, in order (only as many as you give). |
| `"return", r1, ...` | Only with `canReturn`: the function returns these values now. |

Anything else, an error, a feature switched off, or a match the feature may
not act in: the game carries on as stock. To flip one flag the game sets,
hook the line that sets it, `after`, and answer `"set", true`.

What to know:

- `before` a line that declares a local (`local var_4_8 = ...`) is refused
  for that local: it does not exist yet. Use `after`.
- The numbers in names change between game builds; Extra Cover finds the
  line with them ignored and maps your locals by their position on it, so a
  renumbering alone changes nothing. If the line itself changes, the feature
  needs an update (or the line hook is left out, if `optional`).
- Hook a line where a statement ends (`after`) or starts (`before`): not
  after a `return`, `break` or `goto`, not after a line that runs on (ends in
  `{`, `(`, `,`, `=`, an operator, `and`/`or`), and not before a line that
  continues the one above. These are refused with the reason; anything else
  Lua will not take fails to compile. `ec-feature check` compiles your game's file with every
  line hook in it and tells you, and prints where each one landed and what
  your locals are called in your game.
- Extra Cover adds one line of its own code at the hooked line, never yours,
  and no line moves. The signing review reads every answer `line` gives,
  most closely `"return"`.

A complete feature with a line hook and its tests:
[examples/extra-reviews](../examples/extra-reviews/). When `check` refuses a line
hook, [TROUBLESHOOTING.md](TROUBLESHOOTING.md) says what each reason means.

### Showing your values in the game's UI

The game's screens (XAML) show values from its view models: classes made with
`ns.Class("Name", ...)` whose `Bindings` list their `Properties`. `props` adds
properties of your own to one of those classes, and `ui.json` binds them on
screen:

```json
"props": [
  { "file": "app/noesis/hud/nvm_prematchhud.lua", "class": "NVMPitchCondition", "add": { "EcWindNote": "string" } }
]
```

- `file` is the game Lua file that makes the class, `class` its name.
- `add` is 1–128 properties, name → type. Names start with `Ec` and a capital
  letter (`EcWindNote`, `EcMCXI_Runs`), up to 32 letters, digits and `_`, and
  must be new to the class. Types: `"string"`, `"bool"`, `"number"`, `"int"`
  (start empty, `false` or `0`) and `"image"`: a picture the game made,
  `native.CNoesisTextureSource(texture)`, bound like the game's own pictures
  (`Source="{Binding EcPortrait}"`); it starts empty. Up to 8 classes.
- A props file needs no hooks of its own.

Your code sets them on a view model the game passed it (a hook on one of the
class's own functions gets it as `self`) with `ctx.ui.set(vm, name, value)`.
Only your own properties can be set, the value is converted to its type
(text: up to 256 characters, control characters become spaces), and the
screen updates as it does for the game's own. It returns `false` and a reason
otherwise. In ui.json, bind it like the game's own: `Text="{Binding EcWindNote}"`.
In tests, `f.viewModel("NVMPitchCondition")` makes a pretend view model of
that class. See `examples/pitch-wind-note`.

[Changing a game screen](CHANGING_SCREENS.md) walks through all of it with
an example.

#### Which screen shows which view model: `ec-feature screens`

```
ec-feature screens                      # every screen the game opens, with its view model
ec-feature screens prematchhud          # one screen: what it offers to bind, its controls
ec-feature screens NVMPitchCondition    # one view model: its properties, where it is shown
```

It reads your `game/lua` (and `game/xaml`, from `ec-feature game pull`): the
screens the game opens and the view model each gets, every property with its
type (text, true/false, number, picture, list, or another view model, shown
nested), and with the XAML the controls a screen is made of, the view model
each control is given (its `DataContext`) and any binding that names a
property its view model does not have. It ends with the classes `props` can
add to and a ready `props` line. A view model built into the game's own code
(the in-match score HUD's, for one) is said to be one: its properties are not
in `game/lua`, and `props` cannot add to it. Inside list templates and styles
the data is each list item, so those bindings are not checked.

In the game, `type(x)` on a game object (a class or view model) gives its
class name, not `"table"`; `rawtype(x)` gives the plain answer. The test
runner does the same.

If a game update moves or changes the class, Extra Cover says your feature
needs an update instead of installing it.

### Setting game fields

`writes` lists the game fields the feature may set, with
`ctx.game.set(object, field, value)`: for example a flag on a renderer, or
a value on an event the game has queued. Each one is read in the review.
Extra Cover remembers the game's own value and puts it back at the
feature's reset, when it switches off, and when an offline-only feature
finds itself in an online match, unless the game changed the field since.
Never set a game field any other way.

### Modules and data files

Code can be split over several files: `src/feature.lua` and modules
`src/<name>.lua`, which it loads with `use("name")` (once, the first time;
`use` returns what the module returned). Every file must compile on its
own. Extra Cover joins them in a fixed order; messages from tests name the
file and line they came from.

Files in `data/` (tables, text, small binaries) travel in the pack and come
back with `ctx.data.read(name)`, byte for byte.

## ui.json: UI edits

Optional. Edits your feature makes to the game's own interface (XAML, drawn
by NoesisGUI). A pack never carries a game file: Extra Cover applies your
edits to the player's own files when the feature is installed, and takes
them out again when it is removed.

A feature can be **made only of UI edits**: `feature.json` and `ui.json`,
with no `hooks.json` and no `src/`. It has no Lua, so no settings, controls,
store, overlay or sound, and no tests to run (`check` does everything). See
`examples/pitch-report-accent`.

```json
{
  "edits": [
    {
      "file": "views/hud/prematchhud.xaml",
      "find": "<TextBlock x:Name=\"Venue\"",
      "action": "before",
      "text": "<TextBlock Text=\"Pitch report\" />\n    "
    }
  ]
}
```

| Field | Rule |
|---|---|
| `file` | The game file, as its path under `noesis/workspace/` (and under `game/xaml/` after `ec-feature game pull`), e.g. `views/hud/prematchhud.xaml`: a-z, 0-9, `_` and `/`, ending `.xaml`. `ec-feature screens` lists the screens. |
| `find` | Literal text from that file (1-4096 characters). No patterns. |
| `action` | `"replace"` the found text, or put `text` `"before"` or `"after"` it. |
| `text` | Your XAML (up to 128 KB; never a web or file address, network share or drive path). `replace` may use `""` to delete. |

How it applies:

- Edits run in order. Each `find` must be in the file **exactly once**, as
  the edits before it left it. Otherwise the feature needs an update for the
  current game version, and Extra Cover says so instead of installing it.
- Line endings don't matter: match with `\n`, and the file keeps its own.
- The edited file must still be well-formed XML.
- Not allowed in an edit: a DTD or `<!ENTITY`, processing instructions
  (`<?`), `x:Code`, control characters.
- Limits: 128 edits, 16 files, 512 KB of edits in all.
- **Sharing a file with score HUD packs and other features.** Score HUD
  packs (and a scenario's screens) go in first, then each feature's edits,
  on the file as everything before them left it. Several packs can change
  one file as long as they change different parts of it. When another pack
  changed the text one of your edits finds (it is gone, or now there twice),
  Extra Cover refuses to install yours and names the other pack.
- To share well:
  - Make each `find` the smallest text that is still unique: an element's
    opening tag with its `x:Name` is ideal.
  - Prefer `before` and `after` to `replace`. Adding next to an element
    leaves the element for others to find; replacing a large block takes the
    whole block away from them.

Don't write the edits by hand. Copy the game file into `game/` twice (a stock
copy and one you edit), edit yours, then:

```
ec-feature ui-diff views/hud/prematchhud.xaml game/xaml/views/hud/prematchhud.xaml game/mine/prematchhud.xaml
```

`game/` is in the template's `.gitignore`: the copies are the game's files,
so they never go in your repository. Only `ui.json` does.

That writes the smallest edits that turn the stock file into yours, each
with enough surrounding text to be found exactly once, into `ui.json`
(replacing any edits for that file already there). `check` validates them.
Set `EC_GAME_UI` to a folder of the game's XAML (its `noesis/workspace`)
and `check` also applies them to it.

Keep `find` short: the less of the game's text you depend on, the fewer game
updates break your feature. The signing review reads every edit's text.

With `game/lua` there too, `check` also notes each `{Binding ...}` your edits
add that names nothing on that screen's view model (or your own `props`):
in the game such a binding shows nothing, with no error. It suggests a near
name when there is one (`{Binding PitchTyp}`: did you mean `PitchType`?).

## The module

`src/feature.lua` returns a table. Every function is optional.

| Function | When |
|---|---|
| `setup(ctx)` | Once, when the game loads the file. |
| `update(dt, ...)` | From each `update` hook. `dt`: seconds since the previous update call (0 the first time); `...`: the game function's own arguments, e.g. `self`. |
| `onHook(name, ...)` | From each `event` hook. |
| `reset()` | Before a hook marked `reset`. |
| `prefix(name, ...)` | From a `prefix` hook, before the game function. |
| `postfix(name, results, ...)` | From a `postfix` hook, after it. `results` is a copy of what it returned (`results.n` values). |
| `line(name, ...)` | From a line hook, at its line: its event, then its `locals` (see *Line hooks*). |

`ctx`: `id`, `version`, `settings` (from `feature.json`), `log(text)`.
`log` writes to `%TEMP%\extracover-feature-<id>.log`: up to 2,000 lines per
game start, 400 characters a line, kept at about 256 KB.

## Changing what the game does

Most features only watch and react. A `prefix` or `postfix` hook can change
the game's behaviour. Return nothing to leave the game alone; otherwise:

| Function | Return | Effect |
|---|---|---|
| `prefix` | `"args", a, b, ...` | The game function runs with these arguments instead (include `self` first for a method). |
| `prefix` | `"skip", r1, r2, ...` | The game function does not run; the call returns these values. |
| `postfix` | `"replace", r1, r2, ...` | The call returns these values instead of the game's. |

Anything else, an error, a feature switched off, or a match the feature may
not act in (see `runsIn`): the game function behaves exactly as it would
without the feature. The signing review reads every `prefix` and `postfix`
closely, so keep them small and explain them in your description.

### Holding the game in a step

To keep the game where it is for a few seconds (a walk-off while your scene
plays, a screen that should stay up), hook the step's update with `hold`:

```json
{ "target": "WalkOffState.update", "when": "before", "call": "hold", "event": "walkOff", "max": 8 }
```

```lua
function M.hold(name, self)
  if name == "walkOff" and scene.playing then return "hold" end   -- nothing: the game goes on
end
```

While `hold` answers `"hold"` the game function does not run, so the step
waits. `max` (0.5-60 seconds) is required, and it is Extra Cover's limit, not
yours: past it the game goes on whatever you answer, so a mistake can never
freeze a match. An error, or a feature switched off, lets the game go too. Let
go yourself long before `max`. Hold only a function that waits: if the game
needs it for anything else (timers, the player's input), that stops as well. In
tests, `f.holding("walkOff")` says whether the game would be held. Check what the game
passes by its fields, never with `type(self) == "table"`: in the game `type()`
names an object's class ([PORTING.md](PORTING.md)).

## Code rules

- **Not available** (they read as `nil`): `io`, `os`, `ffi`, `debug`,
  `require`, `package`, `load`, `loadstring`, `loadfile`, `dofile`, `getfenv`,
  `setfenv`, `_G`, `_ENV`, `getmetatable`, `jit`, `rawset`, `collectgarbage`,
  `newproxy`, `module`, and the game loader's tables and functions (`LOADED`,
  `REGISTERED`, `import`, ...: the full list is in [REFERENCE.md](REFERENCE.md)).
  Don't reach them another way either (`x.io`, `x["os"]`): `check` refuses it.
  A key in a table you build (`{ debug = true }`) is your own field and fine.
- **Game modules are read-only.** A module a game file imports (such as
  `sidehelper`) reaches your code as a read-only view: read its values and
  call its functions, never change it. The game's debug and editor modules, and
  the ones that run text as code or write files, read as `nil`.
- **These rules catch mistakes; the review keeps players safe.** Everything
  runs inside the game's own Lua, so no list of names can wall a feature off
  completely. That is why every feature is read by a person before it is
  signed, and why code that reaches for anything past these rules is refused.
- **Globals you create stay yours**; the game's globals are readable. Don't
  change the game's tables or functions: react to the calls you get.
- **State per match.** Keep it in your own tables and clear it in `reset()`.
  Never hold a game object after its match.
- **Errors switch you off.** Each call runs protected. After 25 errors the
  feature is off until the next `reset`. A hook marked `optional` counts its
  own errors instead: 25 switch off only that hook, and the rest keeps running. A feature that fails to load leaves
  the game file as it was.
- **What no guard catches.** The protection covers Lua errors. A call into
  the game's own code at a moment it does not expect (asking for the next
  batter before the innings exists, an object the game has freed) can make the
  game itself abort: it closes with an error, and nothing in your feature or in
  Extra Cover gets a say first. Call the game only in the states it calls
  itself in (the hook's own moment is the safest), and test those states (the
  lifecycle check drives the match phases; traces bring real ones). After such
  a crash Extra Cover tells the player what it changed last before it, with one
  click to turn that off.
- **Plain Lua text.** One file, at most 1 MB, no `#` first line and no byte 27
  (ESC: write `"\27"` in a string). Extra Cover compiles it with the game's
  LuaJIT version (2.1).

## Tests

Files in `test/` ending `_test.lua`, run by `ec-feature test`:

| Name | Use |
|---|---|
| `test(name, fn)` | Declare a test. |
| `expect(cond, msg)`, `expect_eq(actual, expected, msg)`, `expect_near(actual, expected, eps, msg)` | Assertions. |
| `load_feature{ settings = {...}, game = {...} }` | Load the feature like Extra Cover does. `game` holds pretend game globals. Returns `f` with `f.module`, `f.ctx`, `f.log` (lines logged), `f.update(dt, ...)`, `f.event(name, ...)`, `f.gameEvent(name, event, ...)`, `f.reset()`, `f.prefix(name, ...)`, `f.postfix(name, results, ...)` and `f.line(name, ...)` (they return the answer Extra Cover would act on, or nothing; pass a line hook's locals in `hooks.json` order), `f.errors()`, `f.off()`, `f.stopped()` and `f.match{ offline = false }` (out of an offline match, where only `runsIn: "anywhere"` hooks reach the feature); with sound, `f.sounds()`; with props, `f.viewModel(class)`. The game's rules apply: 25 errors switch the feature off until a reset (an `optional` hook's switch off only that hook), the time limits switch it off for the session. The full list is in `REFERENCE.md`. |

### The lifecycle check

After your own tests and traces, `ec-feature test` takes your feature
through what every match brings, whatever it hooks, and reports it on a line
of its own (`lifecycle: 9 passed, 0 failed`):

| Phase | What it does |
|---|---|
| menus before a match | out of a match: only `runsIn: "anywhere"` hooks reach the feature |
| the innings starts | `ctx.match.get()` gives nothing, then an innings with no batters or bowler yet |
| play | a full innings; every key and button in `input` pressed, held and let go, each stick moved |
| every match moment it listens for | with `moments`: each one, once |
| every value each setting allows | each control at its ends and middle, each choice, empty and full text, black and white |
| the innings break | the second innings starting |
| the match ends | `completed`, then the menus |
| an online match | an offline-only feature must do nothing |
| a second match | a reset, then a new match |
| the game restarts | with `store`: the saved data read back, then saved data a player edited (other types) |

A phase fails if your feature raises an error there, switches off or is
stopped by the time limits. It only drives what the SDK knows (`ctx.match`,
settings, keys, saved data, the match guard): it never invents game objects
for your hooks, so passing it is not proof your feature works in the game,
but a failure is a real one. The commonest: reading `ctx.match.get().striker`
before anyone is in, a setting value the code never expected, and trusting
saved data. The signing review runs it too (`ec-feature test --replay-only`:
your traces and this check, never your test files).

## What `build` makes

`dist/<id>-<version>.c26pack`, a zip of `manifest.json`, `feature.dat` (the
recipe, your source and your UI edits) and `cover.png` if you have one. It is unsigned:
Extra Cover installs it only in developer mode, from a file on that PC, and
marks it **Unsigned** everywhere. A signed build is made from your source by
the maintainer; see [Publishing a feature](PUBLISHING.md).
