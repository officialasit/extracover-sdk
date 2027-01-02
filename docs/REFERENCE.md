# Reference (everything on one page)

The whole feature format, API and limits in one place, for quick lookup and
for coding agents. [FORMAT.md](FORMAT.md) explains the same rules with more
words; when the two differ, `ec-feature check` is right and this page is a
bug.

## Project layout

```
feature.json        what the feature is, its settings
hooks.json          where it runs: game files, hooks, game events
ui.json             optional: edits to the game's XAML (at most 1 MB)
src/feature.lua     the feature: one Lua module (plain text)
src/<name>.lua      optional modules, loaded with use("name") (up to 32; 1 MB of Lua in all)
data/<name>         optional data files the pack brings, read with ctx.data (up to 64, 1048576 bytes in all beside its sounds, models, heads and `textures` pictures)
test/*_test.lua     tests, run by `ec-feature test`
test/preview.lua    optional scenes for `ec-feature preview`: scene(name, fn) returns the loaded feature (overlay); screen(name, [file,] fn) returns a screen's values (ui.json)
cover.png           optional cover picture (at most 768 KB)
```

Commands: `ec-feature init <id> [folder] [--hooks | --ui | --from <example>]` (alone: a small feature that works as it is; `--hooks`: one that runs from a game function, whose placeholder names you replace; `--ui`: a feature made only of UI edits; `--from`: one of the [examples](../examples/) under your own id, with your name and version to fill in), `listing [folder]` (the text for the feature's GameBanana page, also in `dist/listing.txt`), `add <module> [folder]` (copies a module of the SDK's [library](../library/) into `src/<module>.lua`, as your own source; `--list`), `check [folder] [--json]` (`--json`: one JSON object, each problem with its file and line), `test`, `preview [folder] [--shot <png>] [--background <png>] [--resolution WxH] [--frames N] [--trace <name> [--at N]] [--json]` (what `draw` puts on screen, without the game: [PREVIEW.md](PREVIEW.md)), `build`, `review [folder] [--check]` (optional: `review.json`, questions about your mod to answer before `submit`: [PUBLISHING.md](PUBLISHING.md)), `submit [folder] [--public]` (a signing request in your own repository),
`doctor [folder]` (what this computer is missing: LuaJIT and its version, Extra Cover, the game, developer mode, git, gh, `game/`; each with its fix),
`ui-diff <file> <stock.xaml> <edited.xaml> [folder]`,
`fixture [folder]` (`test/fixtures.lua` from the values `ctx.debug.inspect` wrote in the game; `--all`, `--only <labels>`, `--from <log>`),
`trace [folder] [--name <name>] [--old] [--from <file>]` (`traces/<name>.trace` from the trace Extra Cover kept while you played in developer mode: each call that reached the feature, what the game passed and what it answered; `test` replays every trace in `traces/`, at most 20, and fails on an answer or error that differs; `test --replay-only` runs the traces alone, no test file, as the signing review does),
`screens [name] [folder]` (the game's screens and their view models: what each offers to bind, its controls, and bindings that name nothing; `--all`),
`find <name> [folder]` (search `game/lua`: a function's definition with the `target` to hook it, its calls and registrations, or an event's senders and listeners; `--events`, `--text`, `--all`),
`game pull [folder] [--only <path,...>] [--lua-only | --xaml-only]` (your game's Lua, decompiled, into `game/lua` and its XAML into `game/xaml`, through the Extra Cover you have installed; `EC_APP` names its folder, `EC_GAME` the game's, if they are elsewhere),
`dev [folder] [--no-open] [--no-watch] [--no-reload] [--push]` (build, hand the pack to Extra Cover as a double-click would, then follow the feature's log live; while it runs, each save in `src/` that passes `check` is written to `%APPDATA%\Extra Cover\feature-dev\<id>.lua`, which an unsigned build in developer mode loads within a second of its next call, then runs `setup` again; `--push` writes it once and exits; signed features never reload),
`docs [page] [--path]` (the SDK's docs from any folder: each page and where it is, or one page printed),
`agents [folder]` (add or refresh `AGENTS.md`, instructions for coding agents, and `CLAUDE.md`, which loads it; notes below the last line of `AGENTS.md` are kept, and one of your own is never overwritten),
`log [folder | --id <id>] [--lines N] [--grep text] [--no-app]` (follow the feature's log live: the last N lines (20) first, Extra Cover's lines about the feature merged in, errors and warnings coloured, a summary on Ctrl+C).
LuaJIT is found on `PATH` or through `EC_LUAJIT`. With `game/` there, `check` tests `hooks.json` against `game/lua` and `ui.json` against `game/xaml` (or `EC_GAME_UI`).

## feature.json

| Field | Type | Rule |
|---|---|---|
| `id` | string | `^[a-z0-9][a-z0-9-]{1,39}$`. Never changes after publishing. |
| `name` | string | Required, at most 120 characters. |
| `version` | string | `^\d{1,4}(\.\d{1,4}){0,3}$`. Raise it for every release. |
| `author` | string | Required, at most 120. |
| `description` | string | Optional, at most 4000. |
| `settings` | object | Optional, at most 32. Keys `^[A-Za-z][A-Za-z0-9_]{0,31}$`, not Lua keywords. Values: number (within ±1e9), boolean, or text `^[A-Za-z0-9 ._-]*$` up to 64. |
| `runsIn` | string | `"offline"` (default) or `"anywhere"` (only for features that cannot change play). |
| `controls` | object | Optional, 1-16. Key = a setting's name. See Controls. |
| `menu` | string | Optional, 1-24 characters of plain text: the title of a page with your number, switch and choice `controls` in the game's Pause > Settings. |
| `store` | boolean | `true` gives `ctx.store`. |
| `overlay` | boolean | `true`: `draw(canvas, dt)` every frame of a match. |
| `overlayImages` | boolean | `true`: `canvas.image` in `draw` (needs `overlay`). Without it `canvas.image` returns `false`. |
| `gameSounds` | boolean | `true` gives `ctx.sound`. |
| `files` | boolean | `true` gives `ctx.files`, a folder of the feature's own. |
| `pictures` | boolean | `true` gives `ctx.pictures`. |
| `debug` | boolean | `true` gives `ctx.debug`, a panel Extra Cover draws while developer mode is on. |
| `time` | boolean | `true` gives `ctx.time`: slow motion while the ball is dead. Not with `runsIn: "anywhere"`. |
| `camera` | boolean | `true` gives `ctx.camera`: a short camera shot while the ball is dead. |
| `scenes` | boolean | `true` gives `ctx.scene`: one of the game's own player scenes as a ball ends. Not with `runsIn: "anywhere"`. |
| `players` | boolean | `true` gives `ctx.players`: who is on the field, where they stand, and the ball. |
| `match` | boolean | `true` gives `ctx.match.get()`, a plain copy of the score, the target and the players. |
| `input` | list | 1-12 keys, buttons or sticks the feature reads during matches: keyboard `a`-`z`, `0`-`9`, `F1`-`F12`; pad `cross`, `circle`, `square`, `triangle`, `l1`, `r1`, `l2`, `r2`, `l3`, `r3`, `dpad-up`, `dpad-down`, `dpad-left`, `dpad-right` (never `start`, the game's pause); sticks `ljoy-x`, `ljoy-y`, `rjoy-x`, `rjoy-y` (values only, no presses). `l2` and `r2` are presses and a pressure. Gives `onInput(name)`, `onInputRelease(name)`, `ctx.input.down(name)` and `ctx.input.axis(name)`. |
| `sounds` | object | 1-32 of your own sounds, name → a `.wav` in `data/` (name `^[a-z][a-z0-9_]{0,23}$`, not `sfx…`). Played with `ctx.sound.play(name)` in matches. WAV: 8-32 bit or float, mono/stereo, 8-96 kHz, up to 30 s and 8 MB each, 60 s together. |
| `moreSounds` | boolean | `true`: up to 150 of your own sounds, 300 s and 33554432 bytes together (needs `sounds`). |
| `soundVolume` | boolean | `true`: `ctx.sound.play(name, { volume = 0.5 })` for your own sounds, and `ctx.sound.anyPlaying()` (needs `sounds`). |
| `textures` | object | 1-128 of your own pictures, name → a `.png` in `data/` (name `^[a-z][a-z0-9_]{0,23}$`). Up to 1024 pixels a side, 16777216 bytes of files, 16777216 pixels in all. `canvas.image(name, ...)` draws one (needs `overlayImages`); `ctx.textures.path(name)` gives the path a hook answers, or `nil` and why. See [Your own pictures](FORMAT.md#your-own-pictures). |
| `models` | object | 1-8 of your own still 3D models, name → a `.glb` in `data/`, or `{ "file", "on": "pitch", "matches": "all" or "limited-overs" }` for lines on the pitch (name `^[a-z][a-z0-9_]{0,23}$`). `ctx.models.path(name)` gives the path a hook answers, or `nil` and why. Up to 4 MB, 60,000 vertices, 100,000 triangles and 4 materials each. See [Your own 3D models](FORMAT.md#your-own-3d-models). |
| `heads` | object | 1-4 heads for players, name → `{ "like", "shape", "colour", "normal", "material", "hair", "sides", "moustache", "chin", "sideburns", "look", "wornBy", "insteadOf" }` (name `^[a-z][a-z0-9_]{0,23}$`). `like`: the game's head it is made from, by the name of its files. `shape`: a `.head` in `data/` from `ec-feature head shape`; the others a `.png` in `data/`, square, 256, 512, 1024 or 2048 pixels a side; 67108864 bytes of files in all; at least one of the four. `hair`, `sides`, `moustache`, `chin`, `sideburns`: another of the game's heads, `false` for none, or `{ "like", "shape", "cap", "style" }` with `.hair` files in `data/` from `ec-feature head hair` (`cap` for `hair` and `sides` only; `style` 1-65535). `wornBy`: 1-8 players by first and last name; `insteadOf`: one of the game's heads; at least one of the two. Shown in ordinary offline matches only, whatever `runsIn` says. See [Heads for players](FORMAT.md#heads-for-players). |
| `fast` | boolean | `true` keeps your code compiled by LuaJIT's JIT. Only for heavy loops (pixels, big tables): Extra Cover cannot stop a runaway loop in compiled code, so the review checks every loop is bounded. See Time. |

### Controls

| Setting's value | Fields | Shown as |
|---|---|---|
| number | `label`, `min`, `max` (min < max, default inside), optional `step` (> 0, at most max - min) | slider |
| boolean | `label` | switch |
| text | `label`, `choices` (2-12, each once, default among them, each a valid setting text) | list |
| text | `label`, `type: "text"`, optional `maxLength` (1-64, default 32, the default no longer) | text box |
| text `#RRGGBB` | `label`, `type: "colour"` | colour picker |

A setting's value may be `#RRGGBB` (a colour).
Every control may have `help`. `label` 1-40 and `help` 1-160 characters of
`^[A-Za-z0-9 .,'()%&/+?!:-]+$`. No other fields.

Editors check both files as you type: `init` puts `schema/feature.schema.json`
and `schema/hooks.schema.json` in your feature, and `.vscode/settings.json`
points VS Code at them (other editors: map the two files to the schemas). The
schemas give names, types and limits; `ec-feature check` still has the final word.

## hooks.json

| Field | Type | Rule |
|---|---|---|
| `file` | string | Game Lua path `^[a-z0-9_]+(/[a-z0-9_]+){0,6}\.lua$`, at most 120. |
| `anchors` | array | Optional, at most 8 `{ "line", "count" }`: `line` one line copied from the file, or part of one (found anywhere in the file), 1-160 characters; `count` 1-64, how often it occurs, counted with the decompiler's numbered names (`var_N_M`, `arg_N_M`, `iter_N_M`) ignored. |
| `hooks` | array | 1-48 hooks. May be `[]` only when `file` is `listeners/vibration/vibration_listener.lua` and `events` is set, or `sim/hud/emotesdisplay_hud.lua` and `overlay` is `true`, or `app/sound/sound_mixin.lua` and `gameSounds` is `true`, or `file` is a `props` file. |
| `lines` | array | Optional, 1-32 line hooks (below). A file with line hooks may have `hooks: []` or none. |
| `alsoFiles` | array | Optional, at most 17 further `{ "file", "anchors", "hooks", "lines" }` (18 game files in all), same rules. Each file once. 48 hooks and 32 line hooks in all files together. |
| `moments` | array | Optional, 1-16 match moments, each once: `toss`, `innings`, `ball`, `release`, `shot`, `noBall`, `wide`, `appeal`, `boundary`, `wicket`, `ballDead`, `over`, `newBatter`, `bowlerChange`, `replay`, `matchEnd`. Gives `onMoment(name, info)`: `info` says what happened (below, "What a moment says"). FORMAT.md, "Match moments". |
| `events` | array | Optional, 1-32 game event names `^[A-Z][A-Za-z0-9]{0,58}Event$`, each once. |
| `writes` | array | Optional, 1-16 game field names `^[A-Za-z_][A-Za-z0-9_]{0,47}$` that `ctx.game.set` may change. Never a name starting `__`, a Lua keyword, a blocked name or `setmetatable`. Gives `ctx.game`. |
| `tune` | array | Optional, 1-16 `{ "file": "<game data file>.lua", "values": { "Name.field[2].x": value } }`, at most 256 values in all. Each value is set every time the game loads that file, only where the game's own value has the same type (a number stays a number). Values: finite numbers, true/false, or up to 64 letters, digits, spaces, `.`, `_` and `-`. Only presentation data: files under `intermediatelua/visualconfig/` or `intermediatelua/lighting/`, and `design/matchsettingstile_config.lua`; never gameplay config, because it applies in every mode, online included. `check` reads each path in `game/lua` and reports any the file does not have. |
| `imports` | array | Optional, 1-16 game modules, as the game's `import()` names them (`^[a-z0-9_-]+(\.[a-z0-9_-]+){1,6}$`, e.g. `rendering.scene.thumbnail_factory`). Extra Cover loads each with the game's own `load()` the first time the feature uses it, and the feature reads it by its last part (`thumbnail_factory`), read-only. The last parts must differ, be plain names and not blocked names. For modules the hooked files do not already import. Refused: `core.foundation.*` (the game's loader), any module with `debug`, `editor`, `testbed`, `uitest` or `devtools` in its name, and the ones that run text as code or write files (`check` names them, and reads each import in `game/lua`). Reached through another module, those read as `nil`. |
| `props` | array | Optional, 1-8 `{ "file", "class", "add" }`: `file` a game Lua path, `class` `^[A-Za-z_][A-Za-z0-9_]{0,63}$` made there with `ns.Class` (each once), `add` 1-128 names `^Ec[A-Z][A-Za-z0-9_]{0,29}$` → `"string"`, `"bool"`, `"number"`, `"int"` or `"image"`, new to the class. Up to 8 classes. Gives `ctx.ui`. |

Without `hooks.json` (and `src/`), a feature with `ui.json` is made only of UI edits: no Lua, so no settings, controls, store, overlay, sound, files, pictures, writes or data.

### Modules and data

| | Rule |
|---|---|
| `src/<name>.lua` | Names `^[a-z][a-z0-9_]{0,31}$`, at most 32 besides `feature.lua`, 1 MB of Lua in all. Each must compile on its own. `use("name")` runs it once, the first time, and returns what it returned (`true` for nothing). Nothing else may be in `src/`. |
| `data/<name>` | Names `^[a-z0-9][a-z0-9_-]{0,47}(\.[a-z0-9]{1,8})?$`, never a Windows device name (`con`, `nul`, `com1`...). At most 64 files, 1048576 bytes in all. The files named in `sounds` (12582912 bytes, 33554432 with `moreSounds`), `models` (12582912 bytes) `textures` (16777216 bytes) and `heads` (67108864 bytes) have room of their own and are not in `ctx.data`; the 64 leave out `models`, `textures`, `heads` and, with `moreSounds`, `sounds`. Plain files only. |

`build` writes what the feature uses into the pack (`needs`), so an Extra Cover too old for it says "needs a newer Extra Cover".

### A hook

| Field | Rule |
|---|---|
| `target` | `Name.fn`, up to four parts (`[A-Za-z_][A-Za-z0-9_]{0,47}` each, no Lua keywords), or one name for a function of the file itself (`function setupWeather(` at the top level, never a `local function`). Defined exactly once in its file. |
| `when` | `"before"` or `"after"` the game's function. |
| `call` | `"update"`, `"event"`, `"prefix"` (needs `before`), `"postfix"` (needs `after`) or `"hold"` (needs `before` and `max`). |
| `max` | Only for `hold`, and required there: the longest it may keep the game, 0.5-60 seconds. Extra Cover's limit, whatever the feature answers. |
| `event` | Required for `event`, `prefix`, `postfix`, `hold`; absent for `update`. `^[A-Za-z][A-Za-z0-9]{0,31}$`. |
| `reset` | Optional `true`: call `reset()` before this hook. |
| `optional` | Optional `true`: the feature works without this hook. If the game no longer has the function, the hook is left out and the feature still installs; and 25 errors from this hook switch off only this hook until the next reset. |
| `runsIn` | Optional `"anywhere"`: this hook also runs outside an ordinary offline match, in menus and while a match is set up (before Extra Cover knows what kind of match it is). If the hook changes play, ask `ctx.offline(matchInData)` first. Such a hook runs in every mode, online, ranked and co-op included, and players are told so. |

The same target may be hooked once `before` and once `after`, in each file.

### A line hook

| Field | Rule |
|---|---|
| `at` | One line of the game file, or part of one, 1-160 characters, matched with the numbers of numbered names ignored (their kind, `var`/`arg`/`iter`, kept). Found exactly once in `target` (or, with no `target`, in the file). Where a statement ends (`after`) or starts (`before`). |
| `side` | `"before"` or `"after"` the line. |
| `target` | Optional. The function the line is in, as for a hook. Required with `canReturn`. |
| `locals` | Optional, at most 8 numbered names `^(var\|arg\|iter)_\d+_\d+$`, each once: names in `at`, or `arg_N_K` arguments of `target` (K: position, 0 first). Mapped to your game's names by position. `before` a line, never a name that line declares. |
| `event` | Required, `^[A-Za-z][A-Za-z0-9]{0,31}$`. |
| `canReturn` | Optional `true`: `line` may answer `"return"`. The line must be in `target` itself, not in a function written inside it. |
| `optional`, `runsIn` | As for a hook. |

The line with Extra Cover's call in it must compile and every local must be a
local there (`check` proves both against `game/lua`). Details:
[FORMAT.md → Line hooks](FORMAT.md#line-hooks).

## ui.json

`{ "edits": [ { file, find, action, text } ] }`, applied in order to the
player's own XAML at install time.

| Field | Rule |
|---|---|
| `file` | Path under `noesis/workspace/`: `^[a-z0-9_]+(/[a-z0-9_]+){0,6}\.xaml$` |
| `find` | Literal text, 1-4096 characters, found exactly once (as earlier edits left the file) |
| `action` | `replace`, `before` or `after` |
| `text` | Up to 131072 characters (128 KB); never a web or file address, network share or drive path (namespace `xmlns` values are fine); empty only for `replace` |

Limits: 128 edits, 16 files, 512 KB in all. No DTD, `<!ENTITY`, `<?`, `x:Code`
or control characters. The result must be well-formed XML. Several
features and score HUDs can change one file, as long as each changes a
different part of it; the same part is refused. Details:
[FORMAT.md → ui.json](FORMAT.md#uijson-ui-edits).

## The module

`src/feature.lua` returns a table. Every function is optional.

| Function | Called |
|---|---|
| `setup(ctx)` | Once, when the feature starts. Runs in every match type. |
| `update(dt, ...)` | From an `update` hook. `dt`: seconds since the last update (0 the first time), then the game function's arguments (`self` first for a method). |
| `onHook(name, ...)` | From an `event` hook. |
| `onMoment(name, info)` | For each match moment in `moments`. `info`: what happened, as plain values (below). |
| `onGameEvent(name, event, ...)` | For each game event in `events`, with what the game passes. |
| `onSettings(settings)` | The player changed settings in Extra Cover while the game ran: at the next match, before `reset`, with `ctx.settings` already holding them. With no `reset` hook, `events` or `moments`: before the first call of that match. With `menu`, also at once when they change one in the pause menu, so possibly in the middle of a match. |
| `onInput(name)` | Each press of a key or button in `input`, during a match (read once a frame). |
| `onInputRelease(name)` | Each time one of them is let go. Optional. |
| `prefix(name, ...)` | From a `prefix` hook, before the game function. |
| `hold(name, ...)` | From a `hold` hook, each time the game would run the function. |
| `postfix(name, results, ...)` | From a `postfix` hook. `results` is a copy with `results.n`. |
| `line(name, ...)` | From a line hook: its `event`, then its `locals` in order. |
| `reset()` | Before a hook marked `reset`, and at each new match for a feature with `events` or `moments`. |
| `draw(canvas, dt)` | Every frame of a match, with `"overlay": true`. `dt`: seconds since the last frame. |

With `runsIn` `"offline"` (default), only `setup` runs outside ordinary
offline matches: nothing else is called online, ranked, co-op, in nets or
tutorials.

### What a moment says

`onMoment(name, info)`: `info` is always a table, a fresh one each time. Any
value can be `nil`. The moments not listed bring an empty table.

| Moment | `info.` | |
|---|---|---|
| `innings` | `innings` | the innings that starts (1, 2, ...) |
|  | `battingTeam` | the team that bats |
| `ball` | `batter` | the batter on strike |
|  | `bowler` | the bowler |
| `release` | `bowler` | the bowler |
|  | `speed` | km/h, as the score bar shows it |
|  | `kind` | pace or spin: `"pace"`, `"spin"` |
|  | `delivery` | what the bowler chose to bowl: `"standard"`, `"outSwing"`, `"inSwing"`, `"offCutter"`, `"legCutter"`, `"offBreak"`, `"legBreak"`, `"doosra"`, `"googly"`, `"armBall"`, `"slider"`, `"topSpin"` |
|  | `length` | the length the bowler aimed for: `"short"`, `"good"`, `"full"`, `"veryFull"` |
|  | `slower` | a slower ball |
|  | `effort` | an effort ball |
| `shot` | `contact` | the bat met the ball; false for a play and a miss |
|  | `timing` | the game's own word for the timing: `"earlyMiss"`, `"early"`, `"ideal"`, `"good"`, `"ok"`, `"late"`, `"lateMiss"` |
|  | `edge` | which edge took it; nil for none: `"inside"`, `"outside"` |
|  | `thinEdge` | a thin edge |
|  | `fullToss` | the ball did not bounce first |
|  | `batter` | the batter |
| `noBall` | `bowler` | the bowler |
| `wide` | `bowler` | the bowler |
| `boundary` | `runs` | four or six: `4`, `6` |
|  | `six` | a six |
|  | `batter` | the batter on strike |
| `wicket` | `how` | how the batter got out: `"bowled"`, `"caught"`, `"lbw"`, `"stumped"`, `"runOut"`, `"retired"`, `"retiredHurt"` |
|  | `batter` | who is out |
|  | `bowler` | the bowler, when the wicket is theirs (not a run out) |
| `over` | `bowler` | who bowled it |
|  | `overs` | overs completed this innings |
| `bowlerChange` | `bowler` | the new bowler |
| `matchEnd` | `draw` | nobody won |
|  | `winner` | the winning team; nil for a draw |

### Answers from prefix, postfix, hold and line

| From | Return | Effect |
|---|---|---|
| `prefix` | nothing | The game function runs as called. |
| `prefix` | `"args", a, b, ...` | It runs with these arguments (include `self` first for a method). |
| `prefix` | `"skip", r1, ...` | It does not run; the call returns these. |
| `postfix` | nothing | Its results stand. |
| `postfix` | `"replace", r1, ...` | The call returns these. |
| `hold` | nothing | The game function runs: the game goes on. |
| `hold` | `"hold"` | It does not run and the call returns nothing, until the hook's `max`. After that it runs until `hold` has answered nothing once. |
| `line` | nothing | The game carries on. |
| `line` | `"set", v1, ...` | The line hook's locals get these values, in order (as many as given). |
| `line` | `"return", r1, ...` | Only with `canReturn`: the function returns these now. |

Any other answer counts as an error; an error, or a feature switched off,
always gives the game's own behaviour.

### ctx

| Field | |
|---|---|
| `ctx.id`, `ctx.version` | From feature.json. |
| `ctx.settings` | feature.json's settings, with the player's choices for any `controls`. |
| `ctx.log(text)` | One line to `%TEMP%\extracover-feature-<id>.log` (400 characters a line, 2000 lines, 256 KB). |
| `ctx.store` | Only with `"store": true`, below. |
| `ctx.sound.play(name)` | Only with `"gameSounds": true`. Asks the game's sound player to play one of its sound names (`^%a[%w_]*$`, up to 48); an unknown name plays nothing. At most 8 a second. Returns `true`, or `false` and a reason. |
| `ctx.sound.stop(name, fade)` | Stops the copies of `name` your feature started (nil: all of yours), fading over `fade` seconds (0-5, default 0.3). Never the game's own copy. Extra Cover also stops them at a reset, a switch-off and when the feature leaves a match it may run in. |
| `ctx.sound.isPlaying(name)` | Whether any copy of that sound is playing, the game's included. |
| `ctx.util.colour(hex, a)` | For every feature. `"#RRGGBB"` as `{ r, g, b, a }` (0-1) for canvas; white for anything else. |
| `ctx.time.slow(factor, seconds)` | Only with `"time": true`. The game at `factor` of its speed (0.1-0.9) for `seconds` (0.2-5, real time). Returns `true`, or `false` and why. Only while the ball is dead, no replay runs and the game is at normal speed. Extra Cover puts the speed back, always. |
| `ctx.time.stop()`, `ctx.time.active()` | Normal speed now; whether your slow motion is on. |
| `ctx.camera.shot{ at, look, fov, seconds, to }` | Only with `"camera": true`. `at` and `look` are `{ x, y, z }` in metres (the middle of the pitch at 0, `y` up; up to 250 m out, 0.3-120 m high), `fov` 5-90 degrees (default 35), `seconds` 0.5-10. `to` (any of `at`, `look`, `fov`) moves there, eased. Returns `true`, or `false` and why. Only while the ball is dead and no replay runs; the ball going live ends it that frame. |
| `ctx.camera.stop()`, `ctx.camera.active()`, `ctx.camera.free()` | Hand the camera back now; whether your shot is on; whether one may start. |
| `ctx.scene.afterBall(name)` | Only with `"scenes": true`. The game shows this scene as the ball ends: `bowler-fired-up`, `bowler-clap`, `bowler-fed-up`, `bowler-shake-off`, `bowler-angry-walk`, `bowler-storm-off`, `captain-clap`, `captain-angry`, `captain-gesture`, `fielder-clap`, `fielder-angry`. Returns `true`, or `false` and why. It waits while the game has something of its own to show (a wicket, an appeal, a review, a stats card), six balls at most, and is dropped at the end of an innings and in a match with scenes switched off. Asking again replaces it. |
| `ctx.scene.waiting()`, `ctx.scene.cancel()` | The scene still to be shown, or nil; take it back. |
| `ctx.players.get()` | Only with `"players": true`. A fresh list of everyone on the field, by id: `id`, `side` (`"batting"` or `"fielding"`), `role` (`"striker"`, `"nonStriker"`, `"bowler"`, `"keeper"` or nil), `name`, `at` `{ x, 0, z }`, `facing` `{ x, z }`. `nil` outside a match; any value but `id`, `side` and `at` may be nil. |
| `ctx.players.find(role)`, `ctx.players.ball()` | The player with that role, or nil; `{ at = { x, y, z } }` for the ball, or nil. |
| `ctx.match.get()` | Only with `"match": true`. A fresh table: `innings`, `overs` (completed), `balls` (legal balls this over), `runs`, `wickets`, `freeHit`, `completed`, `battingTeam`, `fieldingTeam`, `target` (the score to reach to win: the last innings only), `maxOvers` (this innings, less any lost to rain; `nil` without a limit), `ballsPerOver`, and `striker`, `nonStriker` (`name`, `runs`, `balls`) and `bowler` (`name`, `overs`, `wickets`, `runs`). `nil` outside a match; any value can be `nil`. Read as the score bar reads it, at most once a frame. |
| `ctx.input.down(name)` | Only with `input`. Whether that key or button is held, as of the last frame of a match. |
| `ctx.input.axis(name)` | Only with `input`. A stick's position (`ljoy-x` ... `rjoy-y`, -1 to 1) or a trigger (`l2`, `r2`: 0 or 1, never in between), as of the last frame; 0 for a name `input` does not list. |
| `ctx.debug.set(key, value)`, `.clear(key)`, `.note(text)`, `.show(on)`, `.on()` | Only with `"debug": true`. Rows (16, key 24 and value 80 characters) and the last 5 notes in Extra Cover's debug panel (left edge, from y 300 so your own top-left drawing stays clear), under its own rows (state, errors, time). Drawn only while developer mode is on; otherwise the calls do nothing. |
| `ctx.debug.inspect(value, label)` | Only with `"debug": true`, in developer mode, and nil on an Extra Cover older than inspect (guard it: `if ctx.debug.inspect then ... end`). The value as Lua text in the feature's log (6 levels, 100 entries a table, 6000 characters; functions and game objects as `nil` with a comment), under `label` (1-40 of letters, digits, `_ . -`; default `value`, at most 64 labels). Written again only when it changes. `ec-feature fixture` turns it into `test/fixtures.lua`. Returns false and a reason when not written. |
| Own sounds | With `sounds` in feature.json, `play`, `stop` and `isPlaying` take your own names too. They play in matches, beside the game's sounds (none is replaced); up to 32 in a feature, 30 s each and 60 s together (150 and 300 s with `"moreSounds": true`). With `"soundVolume": true`, `play(name, { volume = 0.5 })` (above 0, up to 1) plays one of yours quieter, and `anyPlaying()` says whether any feature's own sound is playing now. Without `"gameSounds": true`, the game's own names are refused. |
| `ctx.now()` | Seconds (a real-time clock), for timing where a hook gives no `dt`. |
| `ctx.offline(matchInData)` | true for an ordinary offline match (not online, co-op, ranked, nets, a tutorial or training), by the same test Extra Cover uses for every offline feature. For a hook with `runsIn: "anywhere"` handed the match data. In tests too: it needs a `gameMode` that is one of the plain offline modes (its name, such as `"Career"` or `"Casual"`). |
| `ctx.game.set(obj, field, value)` | Only with `writes`. Sets one of the listed fields on a game object. Values: nil, true/false, finite numbers, text up to 4096, or a plain table of those up to 2 levels and 64 entries (copied). Put back at the feature's reset, when it switches off, and when an offline-only feature leaves an ordinary offline match, unless the game changed it since. Returns `true`, or `false` and a reason. |
| `ctx.files` | Only with `"files": true`. Below. |
| `ctx.data.read(name)`, `ctx.data.list()` | Only with a `data/` folder. A data file's bytes (or nil and a reason); the sorted names. |
| `ctx.data.image(name)` | A `.png` in `data/` as pixels. Returns three values, `local w, h, rgba = ctx.data.image("badge.png")` (4 bytes a pixel, top row first), ready for `ctx.pictures.fromPixels(engine, w, h, rgba)`; or nil and why. Extra Cover decodes it at install: 8-bit (grey, grey + alpha, RGB, RGBA or palette), not interlaced, up to 512x512 each and 524288 pixels in all. `check` refuses one it cannot read. |
| `ctx.pictures` | Only with `"pictures": true`. Below. |
| `ctx.ui.set(vm, name, value)` | Only with `props`. Sets one of your `props` on a view model of that class; the value becomes its type (text: 256 characters, control characters as spaces; int: whole, 32-bit; number: finite; image: a picture the game made, or nil). Returns `true`, or `false` and a reason. |

### ctx.store

At most 64 values: numbers (not NaN or infinite), booleans, text up to 256
characters; 8192 bytes in all. Keys `^%a[%w_]*$`, up to 32.

| Call | |
|---|---|
| `get(key)` | The value or `nil`. |
| `set(key, value)` | `true`, or `false` and a reason. `nil` removes. |
| `keys()` | Sorted keys. |
| `clear()` | Removes everything. |
| `save()` | Writes, at most every 2 s (a later save goes out at the next call). Also saved at each reset and new match. |

The file is on the player's PC and editable: check what you read back.

### ctx.files

A folder of the feature's own on the player's PC. Names as `data/` names. At most 64 files, 4194304 bytes a file, 16777216 bytes in all, 16 writes a second. Nothing is touched until the first call.

| Call | |
|---|---|
| `read(name)` | The file's bytes, or `nil` and a reason. A file the player put there can be read too. |
| `write(name, text)` | `true`, or `false` and a reason. Written whole, never half. |
| `remove(name)` | `true`. |
| `list()` | Sorted names of the files the feature wrote. |
| `size()` | Their bytes in all. |

Players can open the folder and edit or add files: check everything read back.

### ctx.pictures

Pictures for `image` props, and pixels from textures. Each call returns a handle at once, or `nil` and a reason; its `state` goes `"working"` → `"ready"` or `"failed"` (`why`) over a few frames, as hooks run. At most 8 working and 64 alive; every picture is freed at the feature's reset or switch-off.

| Call | |
|---|---|
| `fromPixels(engine, w, h, pixels)` | `pixels`: `w * h * 4` bytes, RGBA. Sides 1-2048, at most 1048576 pixels. Ready: `.picture` (for an `image` prop only; `canvas.image` takes the handle), `.width`, `.height`. |
| `readPixels(engine, texture)` | A texture the game made, or one of the feature's own handles. Ready: `.pixels` (4 bytes a pixel, as the texture stores them), `.width`, `.height`. |
| `release(handle)` | Frees its picture now. |
| `step()` | Advances working pictures (hooks do this too). |

`engine` is the game's engine object, from a hook's arguments.

### ctx.portraits

With `"portraits": true` (and `"pictures": true`): the players in this match as the game draws them, 256 x 320, clear around the player. [How to use it](FORMAT.md#portraits-of-the-players).

| Call | |
|---|---|
| `players()` | Everyone in both line-ups, home first: `{ { id, name, side }, ... }`, `side` `"home"` or `"away"`. `nil` outside a match. `id` is the one `ctx.players` gives. |
| `get(id)` | That player's portrait, or `nil` and a reason. Ask every frame if you like: the same one comes back. `state` goes `"working"` → `"ready"` or `"failed"` (`why`). Ready: the handle for `canvas.image`, `.picture` for an `image` prop, `.width`, `.height`. At most 30 at once. |
| `release(portrait)` | Frees it now. Ask again for a new one. |

Portraits last for one match. When it ends they are all freed (`state` is `"failed"`), and the next match gives its players the same ids again. Do not keep a portrait or an id from one match to the next: ask `players()` and `get(id)` again.

### canvas (in draw)

1920 x 1080 screen pixels, (0, 0) at the top left. Colours `{ r, g, b, a }`,
each 0 to 1 (missing parts are 1). Numbers out of range are clamped.

| Call | |
|---|---|
| `canvas.box(x, y, w, h, colour)` | A filled rectangle. At most 64 a frame. |
| `canvas.text(x, y, text, opts)` | One line, at most 120 characters (control characters become spaces), at most 32 a frame. `opts`: `size` `"small"` (default, a line 28 high), `"medium"` (38), `"large"` (44), `"xlarge"` (64) or `"huge"` (100), `align` `"left"` (default), `"centre"` or `"right"` within `width` (default 600, at most 1920), `colour`. |
| `canvas.image(src, x, y, w, h, opts)` | A picture at `w` x `h`: `src` is a name in your `textures`, the name of one of the game's UI textures (in its `uitextures` table) or a picture from `ctx.pictures`: the handle itself, not its `.picture`, once its `state` is `"ready"`. At most 16 a frame, 48 with `textures` or `portraits`. `opts.alpha` 0-1; `opts.crop` `{ u0, v0, u1, v1 }` (each 0-1, `u0 < u1`, `v0 < v1`) draws that cell of the picture, a bad one draws nothing and returns `false` with a reason; `opts.colour` `{ r, g, b }` tints it. Returns `false` and a reason for any other `src`. An older Extra Cover returns `false`, "not switched on". |
| `canvas.width`, `canvas.height` | 1920, 1080. |

Each call returns `false` past the cap. What is not drawn in a frame is not
shown. Outside `draw` the canvas does nothing.

## Code rules

- These names read as `nil` and must not be used: `io`, `os`, `ffi`, `debug`,
  `require`, `package`, `load`, `loadstring`, `loadfile`, `dofile`,
  `getfenv`, `setfenv`, `_G`, `_ENV`, `getmetatable`, `jit`, `rawset`,
  `collectgarbage`, `newproxy`, `module`, the game loader's `LOADED`, `OLDLOADED`, `TEMP_LOADED`, `REGISTERED`, `import`, `register`, `importGameSpecific`, `loadTemp`, `reloadPackages`, `reloadPackage`, `unloadPackage`, `addPackage`, `loadDataFile`, `registerOnReload`, `createTempLoadedTable`, `destroyTempLoadedTable`, `hasTempLoadedTable`, `popTempClassesTable`, and
  Extra Cover's own `__ecFeatures`, `__ecFeatureRuntime`, `__ecFeatureWrites`, `__ecFeatureDebug`, `__ecLines`, `__ecFeatureHeads`.
- As fields or `[" "]` keys, `check` also refuses `io`, `os`, `ffi`, `package`,
  `_G`, `_ENV`, `loadstring`, `loadfile`, `dofile`, `getfenv`, `setfenv`,
  `rawset`, `collectgarbage`, `newproxy`, `require`, `getmetatable`,
  `loadPackage`, `LOADED`, `OLDLOADED`, `TEMP_LOADED`, `REGISTERED`
  (`x.io`, `x["os"]`), and notes `.debug`, `.jit` and keys built at run time
  inside `[ ]` for the review.
- A key in a table your code builds (`{ debug = true }`) is a field of that
  table, not the global: it is judged like a field (`{ io = 1 }` refused,
  `{ debug = true }` noted for the review, `{ load = 1 }` fine).
- Game modules (the tables a game file `import`s, such as `sidehelper`) reach
  a feature read-only: their values and functions work, writes fail.
- Lua 5.1 plus LuaJIT's `bit` library. No newer LuaJIT syntax.
- One plain text file: no `#!` line, no byte 27 (write `"\27"`).
- 25 errors switch the feature off until the next reset. An `optional`
  hook's errors are its own: 25 switch off only that hook.
- **Time.** Every call into your feature is timed. One call running past
  1 second is stopped, and the feature is off for the rest of the session
  (a reset does not bring it back). Using more than half of the game's time
  over 5 seconds does the same. Over 5%, the log says `slow:`; every minute
  it writes a `cost:` line (calls, milliseconds a second, the slowest call).
  `ec-feature log` sums them up, and players see the same in your feature's
  details: light, noticeable from 1% of the game's time, heavy from 5%.
  Your code runs without the JIT so a runaway loop can be stopped, unless
  `feature.json` says `"fast": true`. `ec-feature test` applies the same
  limits (`f.stopped()`).
- **Clashes.** Extra Cover tells a player, before installing, when your feature
  shares something with one they have: the same button, a `prefix` (or
  `postfix`, or `hold`) on the same function, the same line, a tuned value set
  differently, or a camera shot for the same moment. They can install both.
- **Two features on one function.** The one installed last is asked first. When
  its `prefix` answers `"skip"`, the game's function does not run and neither
  do the other feature's hooks on it: no `prefix`, `postfix`, `update` or
  `onHook` there. With `"args"` or no answer, the other one is asked next, with
  those arguments. A `postfix` runs the other way round: the one installed last
  has the final word. So answer `"skip"` only when you mean it, and never count
  on a hook that another mod can skip: use `moments` or `events` to know what
  happened.
- Two features may change the same game field: each one's value is put back
  in order, ending at the game's own.
- Keep match state in the module's own tables and clear it in `reset()`.
  Never keep a game object (an event, a player, `self`) after the call it
  came with.

## Test API (`test/*_test.lua`)

| | |
|---|---|
| `test(name, fn)` | A test. |
| `expect(cond, msg)`, `expect_eq(a, b, msg)`, `expect_near(a, b, eps, msg)` | Checks. |
| `fixtures` | The values in `test/fixtures.lua` (written by `ec-feature fixture`), by label; empty without the file. |
| (traces) | Each `traces/*.trace` (written by `ec-feature trace`) is one more test, `replay traces/<name>.trace`: the calls the game made, in order, each answer and error compared with the game's. |
| `game_value(fields, name)` | A stand-in for a value the game makes (an enum value, a vector): userdata reading `fields`. |
| `load_feature{ settings, game, store, files, images }` | Loads the feature as Extra Cover does. `game`: pretend game globals; `store`: starting values (needs `"store": true`); `files`: files a player put in its folder (needs `"files": true`); `images = false`: `canvas.image` returns false, as in an Extra Cover from before images were switched on. |

`load_feature` returns `f`:

| | |
|---|---|
| `f.module`, `f.ctx`, `f.log` | The module, its ctx, the lines it logged. |
| `f.update(dt, ...)`, `f.event(name, ...)`, `f.moment(name, info)` (a moment in `moments`; `info` holds only what that moment has), `f.gameEvent(name, event, ...)`, `f.reset()` | Call it as the hooks would. `f.reset()` also puts back what `ctx.game.set` wrote, frees pictures and clears the error count and a switch-off after errors, as Extra Cover does. When every hook calling this way (for `f.event`, with this event) has `reset: true`, the call resets first. |
| `f.match{ offline = false }` | Leave the ordinary offline match tests start in (a menu, an online, ranked or co-op match, nets…). Then, as in the game, only calls from hooks with `runsIn: "anywhere"` reach the feature (unless `feature.json` says `"runsIn": "anywhere"`), what `ctx.game.set` wrote goes back at the next call (in the game, the next frame), and a reset that comes meanwhile waits for the next call that may act. `f.match{ offline = true }` comes back. |
| `f.holding(name, ...)` | Calls `hold` as the game would: `true` while the game is held, `false` when it goes on, the hook's `max` included (time is the `dt` you pass `f.update`). `f.hold` is for buttons. |
| `f.prefix(name, ...)`, `f.postfix(name, results, ...)`, `f.line(name, ...)` | The answer Extra Cover would act on, or nothing. For `f.line`, pass the locals in `hooks.json` order; `"return"` counts only for a line hook with `canReturn`. |
| `f.stored()` | A copy of the store. |
| `f.draw(dt)` | One frame of `draw`; returns `{ boxes = {...}, texts = {...}, images = {...} }` as drawn (an image has `texture` (a name) or `picture`, and `x`, `y`, `w`, `h`, `alpha`) (needs `"overlay": true`). |
| `f.sounds()` | The sounds asked for, in order (needs `"gameSounds": true`). Time moves with the `dt` passed to `f.update`. |
| `f.volumes()` | The volume each of those was played at, in the same order (1 unless you gave one). |
| `f.inspected(label)` | What `ctx.debug.inspect` wrote: the latest text for `label`, or with no label every `{ label, text }` in order. (In tests `inspect` always writes; in the game only in developer mode.) |
| `f.setSettings(values)` | The player saves settings while the game runs: each value must fit its control (an error here; left out in the game). `ctx.settings` changes and `onSettings` runs at the next reset. |
| `f.menu(values)` | The player changes settings on your pause menu page (with `menu`): each value must fit its control; `ctx.settings` changes and `onSettings` runs at once, for each value. Text and colours are errors: players change those in Extra Cover. |
| `f.wait(seconds)` | Time passes and none of your hooks is called; `f.update(dt)` passes time and calls your `update`. |
| `f.speed()` | The game's speed with your slow motion (1 is normal; with `time`). `f.ballDead(false)` sends the ball live. |
| `f.camera()`, `f.ballDead(dead)` | What the picture shows: `{ at, look, fov }` of your shot, or nil for the game's camera (time is the `dt` you pass `f.update`); the ball dead (how tests start) or, with `false`, live. |
| `f.ballEnds(info)` | A ball ends (with `scenes`): the scene shown for your feature then, or nil. `{ wicket = true }`, `appeal` or `review` makes it wait; `{ inningsOver = true }` drops it. |
| `f.setPlayers(list)`, `f.setBall(at)` | Who and what `ctx.players` sees from now on (with `players`); `nil` for nobody, as out of a match. Each player needs `id`, `side` and `at`. |
| `f.setMatch(m)` | What `ctx.match.get()` returns from now on (copied as Extra Cover copies it). |
| `f.press(name)`, `f.hold(name, on)` | A press of one of the feature's `input` keys (calls `onInput`, with it held meanwhile); hold or let go of one for `ctx.input.down`. |
| `f.release(name)`, `f.axis(name, v)` | Let one go (calls `onInputRelease`); set a stick's or trigger's value for `ctx.input.axis` (clamped to -1..1). |
| `f.debug()` | What the debug panel would show: `{ shown, rows = { {key, value}, ... }, notes }` (needs `"debug": true`). |
| `f.playing()`, `f.stops()` | Your sounds still playing (until stopped, `f.finishSound(name)` or a reset); the names `stop` was called with (`*` for all). |
| `f.finishSound(name)`, `f.gameSound(name, on)` | End one of your sounds as the game would; pretend the game is (or is not) playing one of its own, for `isPlaying`. |
| `f.engine()`, `f.texture(w, h, pixels)` | A pretend game engine and game texture, for `ctx.pictures` (needs `"pictures": true`). |
| `f.pictures()` | `{ alive, working }`. Pictures turn ready at the next hook call. |
| `f.files()` | A copy of the files the feature wrote (needs `"files": true`; start with `load_feature{ files = {...} }` for files a player put there). |
| `f.viewModel(class)` | A pretend view model of a `props` class, its properties at their defaults (needs `props`). |
| `f.errors()` | Errors so far. 25 switch the feature off until the next reset. |
| `f.faults()` | Every error so far, optional hooks' included and never cleared, and the last one's message. |
| `f.off()` | Whether the feature is switched off (after 25 errors, or for taking too long). An `optional` hook's errors count for it alone: `f.off("prefix", name)` (or `"postfix"`, `"line"`, `"event"`, and `f.off("update")`) says whether 25 of them switched off just that hook until the next reset. |
| `f.stopped()` | Why the feature was switched off for taking too long (a call past 1 s, or more than half the time over 5 s), or nil. After that no call reaches it, a reset included, as in the game. |

## Game updates

Built into each player's own files at install, matched by function names, so
most updates need nothing from you; see [GAME_UPDATES.md](GAME_UPDATES.md).

## Examples

[examples/](../examples/): events, saved data and a setting
(`boundary-tally`); prefix/postfix with a slider (`steady-hands`); two game
files (`over-pace`); drawing on screen (`corner-tally`); modules, data files
and a folder of its own (`pitch-tips`); a game sound and a value in a game
screen (`pitch-wind-note`); UI edits only (`pitch-report-accent`); a line
hook (`extra-reviews`); game fields, an optional hook and the debug panel
(`chant-control`); sounds of its own and replacing a game sound
(`boundary-bells`); moments, a camera shot and slow motion
(`six-celebration`); the score, and a page in the pause menu (`chase-card`);
player reactions (`bowlers-mood`); its own picture (`fifty-badge`); values in a
game data file (`full-house`); a head for a named player (`new-head`); portraits of the players
(`face-off`); its own pictures by name, and a sound at a volume (`this-over`);
lines on the pitch (`good-length`); a menu on the pad (`quick-wheel`); a line on a
game screen (`intro-tagline`). What each message means:
[TROUBLESHOOTING.md](TROUBLESHOOTING.md).
