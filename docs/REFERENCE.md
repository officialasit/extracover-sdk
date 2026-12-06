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
src/feature.lua     the feature: one Lua module (plain text, at most 1 MB)
test/*_test.lua     tests, run by `ec-feature test`
cover.png           optional cover picture (at most 768 KB)
```

Commands: `ec-feature init <id> [folder]`, `check`, `test`, `build`, `submit`,
`ui-diff <file> <stock.xaml> <edited.xaml> [folder]`.
LuaJIT is found on `PATH` or through `EC_LUAJIT`; the game's XAML, for
checking UI edits, through `EC_GAME_UI`.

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
| `store` | boolean | `true` gives `ctx.store`. |
| `overlay` | boolean | `true`: `draw(canvas, dt)` every frame of a match. |
| `sound` | boolean | `true` gives `ctx.sound`. |

### Controls

| Setting's value | Fields | Shown as |
|---|---|---|
| number | `label`, `min`, `max` (min < max, default inside), optional `step` (> 0, at most max - min) | slider |
| boolean | `label` | switch |
| text | `label`, `choices` (2-12, each once, default among them, each a valid setting text) | list |

Every control may have `help`. `label` 1-40 and `help` 1-160 characters of
`^[A-Za-z0-9 .,'()%&/+?!:-]+$`. No other fields.

## hooks.json

| Field | Type | Rule |
|---|---|---|
| `file` | string | Game Lua path `^[a-z0-9_]+(/[a-z0-9_]+){0,6}\.lua$`, at most 120. |
| `anchors` | array | Optional, at most 8 `{ "line", "count" }`: `line` one line copied from the file, 1-160 characters; `count` 1-64, how often it occurs, counted with the decompiler's numbered names (`var_N_M`, `arg_N_M`, `iter_N_M`) ignored. |
| `hooks` | array | 1-16 hooks. May be `[]` only when `file` is `listeners/vibration/vibration_listener.lua` and `events` is set, or `sim/hud/emotesdisplay_hud.lua` and `overlay` is `true`, or `app/sound/sound_mixin.lua` and `sound` is `true`, or `file` is a `props` file. |
| `more` | array | Optional, at most 3 further `{ "file", "anchors", "hooks" }`, same rules. Each file once. 16 hooks in all files together. |
| `events` | array | Optional, 1-32 game event names `^[A-Z][A-Za-z0-9]{0,58}Event$`, each once. |
| `props` | array | Optional, 1-4 `{ "file", "class", "add" }`: `file` a game Lua path, `class` `^[A-Za-z_][A-Za-z0-9_]{0,63}$` made there with `ns.Class` (each once), `add` 1-128 names `^Ec[A-Z][A-Za-z0-9_]{0,29}$` → `"string"`, `"bool"`, `"number"`, `"int"` or `"image"`, new to the class. Up to 8 classes. Gives `ctx.ui`. |

Without `hooks.json` (and `src/`), a feature with `ui.json` is made only of UI edits: no Lua, so no settings, controls, store, overlay or sound.

### A hook

| Field | Rule |
|---|---|
| `target` | `Name.fn`, up to four parts (`[A-Za-z_][A-Za-z0-9_]{0,47}` each, no Lua keywords). Defined exactly once in its file. |
| `when` | `"before"` or `"after"` the game's function. |
| `call` | `"update"`, `"event"`, `"prefix"` (needs `before`) or `"postfix"` (needs `after`). |
| `event` | Required for `event`, `prefix`, `postfix`; absent for `update`. `^[A-Za-z][A-Za-z0-9]{0,31}$`. |
| `reset` | Optional `true`: call `reset()` before this hook. |
| `optional` | Optional `true`: if the game no longer has the function, the hook is left out and the feature still installs. |

The same target may be hooked once `before` and once `after`, in each file.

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
or control characters. The result must be well-formed XML. One owner per
game file: a file a HUD pack or another feature changes is refused. Details:
[FORMAT.md → ui.json](FORMAT.md#uijson-ui-edits).

## The module

`src/feature.lua` returns a table. Every function is optional.

| Function | Called |
|---|---|
| `setup(ctx)` | Once, when the feature starts. Runs in every match type. |
| `update(dt, ...)` | From an `update` hook. `dt`: seconds since the last update (0 the first time), then the game function's arguments (`self` first for a method). |
| `onEvent(name, ...)` | From an `event` hook. |
| `onGameEvent(name, event, ...)` | For each game event in `events`, with what the game passes. |
| `prefix(name, ...)` | From a `prefix` hook, before the game function. |
| `postfix(name, results, ...)` | From a `postfix` hook. `results` is a copy with `results.n`. |
| `reset()` | Before a hook marked `reset`, and at each new match for a feature with `events`. |
| `draw(canvas, dt)` | Every frame of a match, with `"overlay": true`. `dt`: seconds since the last frame. |

With `runsIn` `"offline"` (default), only `setup` runs outside ordinary
offline matches: nothing else is called online, ranked, co-op, in nets or
tutorials.

### Answers from prefix and postfix

| From | Return | Effect |
|---|---|---|
| `prefix` | nothing | The game function runs as called. |
| `prefix` | `"args", a, b, ...` | It runs with these arguments (include `self` first for a method). |
| `prefix` | `"skip", r1, ...` | It does not run; the call returns these. |
| `postfix` | nothing | Its results stand. |
| `postfix` | `"replace", r1, ...` | The call returns these. |

Any other answer counts as an error; an error, or a feature switched off,
always gives the game's own behaviour.

### ctx

| Field | |
|---|---|
| `ctx.id`, `ctx.version` | From feature.json. |
| `ctx.settings` | feature.json's settings, with the player's choices for any `controls`. |
| `ctx.log(text)` | One line to `%TEMP%\extracover-feature-<id>.log` (400 characters a line, 2000 lines, 256 KB). |
| `ctx.store` | Only with `"store": true`, below. |
| `ctx.sound.play(name)` | Only with `"sound": true`. Asks the game's sound player to play one of its sound names (`^%a[%w_]*$`, up to 48); an unknown name plays nothing. At most 8 a second. Returns `true`, or `false` and a reason. |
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

### canvas (in draw)

1920 x 1080 screen pixels, (0, 0) at the top left. Colours `{ r, g, b, a }`,
each 0 to 1 (missing parts are 1). Numbers out of range are clamped.

| Call | |
|---|---|
| `canvas.box(x, y, w, h, colour)` | A filled rectangle. At most 64 a frame. |
| `canvas.text(x, y, text, opts)` | One line, at most 120 characters (control characters become spaces), at most 32 a frame. `opts`: `size` `"small"` (default) or `"medium"`, `align` `"left"` (default), `"centre"` or `"right"` within `width` (default 600, at most 1920), `colour`. |
| `canvas.width`, `canvas.height` | 1920, 1080. |

Each call returns `false` past the cap. What is not drawn in a frame is not
shown. Outside `draw` the canvas does nothing.

## Code rules

- These names read as `nil` and must not be used: `io`, `os`, `ffi`, `debug`,
  `require`, `package`, `load`, `loadstring`, `loadfile`, `dofile`,
  `getfenv`, `setfenv`, `_G`, `_ENV`, `getmetatable`, `jit`, `rawset`,
  `collectgarbage`, `newproxy`, `module`, the game loader's `LOADED`, `OLDLOADED`, `TEMP_LOADED`, `REGISTERED`, `import`, `register`, `importGameSpecific`, `loadTemp`, `reloadPackages`, `reloadPackage`, `unloadPackage`, `addPackage`, `loadDataFile`, `registerOnReload`, `createTempLoadedTable`, `destroyTempLoadedTable`, `hasTempLoadedTable`, `popTempClassesTable`, and
  Extra Cover's own `__ecFeatures`, `__ecFeatureRuntime`.
- As fields or `[" "]` keys, `check` also refuses `io`, `os`, `ffi`, `package`,
  `_G`, `_ENV`, `loadstring`, `loadfile`, `dofile`, `getfenv`, `setfenv`,
  `rawset`, `collectgarbage`, `newproxy`, `require`, `getmetatable`,
  `loadPackage`, `LOADED`, `OLDLOADED`, `TEMP_LOADED`, `REGISTERED`
  (`x.io`, `x["os"]`), and notes `.debug`, `.jit` and keys built at run time
  inside `[ ]` for the review.
- Game modules (the tables a game file `import`s, such as `sidehelper`) reach
  a feature read-only: their values and functions work, writes fail.
- Lua 5.1 plus LuaJIT's `bit` library. No newer LuaJIT syntax.
- One plain text file: no `#!` line, no byte 27 (write `"\27"`).
- 25 errors switch the feature off until the next reset.
- Keep match state in the module's own tables and clear it in `reset()`.
  Never keep a game object (an event, a player, `self`) after the call it
  came with.

## Test API (`test/*_test.lua`)

| | |
|---|---|
| `test(name, fn)` | A test. |
| `expect(cond, msg)`, `expect_eq(a, b, msg)`, `expect_near(a, b, eps, msg)` | Checks. |
| `load_feature{ settings, game, store }` | Loads the feature as Extra Cover does. `game`: pretend game globals; `store`: starting values (needs `"store": true`). |

`load_feature` returns `f`:

| | |
|---|---|
| `f.module`, `f.ctx`, `f.log` | The module, its ctx, the lines it logged. |
| `f.update(dt, ...)`, `f.event(name, ...)`, `f.gameEvent(name, event, ...)`, `f.reset()` | Call it as the hooks would. |
| `f.prefix(name, ...)`, `f.postfix(name, results, ...)` | The answer Extra Cover would act on, or nothing. |
| `f.stored()` | A copy of the store. |
| `f.draw(dt)` | One frame of `draw`; returns `{ boxes = {...}, texts = {...} }` as drawn (needs `"overlay": true`). |
| `f.sounds()` | The sounds asked for, in order (needs `"sound": true`). Time moves with the `dt` passed to `f.update`. |
| `f.viewModel(class)` | A pretend view model of a `props` class, its properties at their defaults (needs `props`). |
| `f.errors()` | Errors so far. |

## Game updates

Built into each player's own files at install, matched by function names, so
most updates need nothing from you; see [GAME_UPDATES.md](GAME_UPDATES.md).

## Examples

[examples/](../examples/): events, saved data and a setting
(`boundary-tally`); prefix/postfix with a slider (`steady-hands`); two game
files (`over-pace`); drawing on screen (`corner-tally`).
