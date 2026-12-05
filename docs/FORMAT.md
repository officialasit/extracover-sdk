# Feature format (format 1)

What a feature declares, the rules Extra Cover checks, and what your code gets
at run time. `ec-feature check` applies every rule it can without the game:
the format, the limits and the code rules. What needs the game file itself
(anchors found the right number of times, each target defined exactly once,
the file still decompiling exactly) is checked by Extra Cover when it installs
the feature, and by the signing review.

## feature.json

| Field | Required | Rule |
|---|---|---|
| `id` | yes | 2–40 of `a-z`, `0-9`, `-`; starts with a letter or digit. Never change it after publishing: it is how updates are matched. |
| `name` | yes | Up to 120 characters. |
| `version` | yes | Plain dotted numbers: `1.0.0`. Raise it for every release. |
| `author` | yes | Up to 120 characters. |
| `description` | no | Up to 4000 characters. |
| `settings` | no | Up to 32 values, each a number (within ±1e9), `true`/`false`, or text of up to 64 letters, digits, spaces and `. _ -`. Names: letters, digits, `_`, starting with a letter; not a Lua keyword. |
| `runsIn` | no | Where the feature may act. `"offline"` (the default): only in ordinary offline matches, never online, ranked, co-op, nets or tutorials; outside such a match `update`, `onEvent` and `reset` are not called (`setup` always is). `"anywhere"`: in every match, for features that cannot change play (a display, a log). The signing review looks hard at every `"anywhere"`. |

## hooks.json

| Field | Required | Rule |
|---|---|---|
| `file` | yes | One game Lua file, as its path in the game's gameplay scripts: `a-z`, `0-9`, `_` and `/`, ending `.lua`, at most 120 characters. |
| `anchors` | no | Up to 8 `{ "line", "count" }`. `line` is text copied from the game file (one line, up to 160 characters); `count` is how many times it occurs there (1–64). If a game update changes either, Extra Cover says your feature needs an update instead of installing it. |
| `hooks` | yes | 1–16 hooks, below. |

A hook:

| Field | Rule |
|---|---|
| `target` | The game function, as `Name.function` (up to four parts, e.g. `Name.part.function`). It must be defined exactly once in the file, as `function Name.fn(`, `function Name:fn(` or `Name.fn = function(`. |
| `when` | `"before"` or `"after"` the game's own function runs. The game function always runs, and its return values are kept. |
| `call` | `"update"`: calls `update(dt, ...)`. `"event"`: calls `onEvent(event, ...)`. |
| `event` | For `"event"` hooks only: a name of letters and digits. |
| `reset` | Optional `true`: call `reset()` first (put it on the hook that starts a match). |

The same target can be hooked once `before` and once `after`.

## The module

`src/feature.lua` returns a table. Every function is optional.

| Function | When |
|---|---|
| `setup(ctx)` | Once, when the game loads the file. |
| `update(dt, ...)` | From each `update` hook. `dt`: seconds since the previous update call (0 the first time); `...`: the game function's own arguments, e.g. `self`. |
| `onEvent(name, ...)` | From each `event` hook. |
| `reset()` | Before a hook marked `reset`. |

`ctx`: `id`, `version`, `settings` (from `feature.json`), `log(text)`.
`log` writes to `%TEMP%\extracover-feature-<id>.log`: up to 2,000 lines per
game start, 400 characters a line, kept at about 256 KB.

## Code rules

- **Not available** (they read as `nil`): `io`, `os`, `ffi`, `debug`,
  `require`, `package`, `load`, `loadstring`, `loadfile`, `dofile`, `getfenv`,
  `setfenv`, `_G`, `rawset`, `collectgarbage`, `newproxy`, `module`.
- **Globals you create stay yours**; the game's globals are readable. Don't
  change the game's tables or functions: react to the calls you get.
- **State per match.** Keep it in your own tables and clear it in `reset()`.
  Never hold a game object after its match.
- **Errors switch you off.** Each call runs protected. After 25 errors the
  feature is off until the next `reset`. A feature that fails to load leaves
  the game file as it was.
- **Plain Lua text.** One file, at most 1 MB, no `#` first line and no byte 27
  (ESC: write `"\27"` in a string). Extra Cover compiles it with the game's
  LuaJIT version (2.1).

## Tests

Files in `test/` ending `_test.lua`, run by `ec-feature test`:

| Name | Use |
|---|---|
| `test(name, fn)` | Declare a test. |
| `expect(cond, msg)`, `expect_eq(actual, expected, msg)`, `expect_near(actual, expected, eps, msg)` | Assertions. |
| `load_feature{ settings = {...}, game = {...} }` | Load the feature like Extra Cover does. `game` holds pretend game globals. Returns `f` with `f.module`, `f.ctx`, `f.log` (lines logged), `f.update(dt, ...)`, `f.event(name, ...)`, `f.reset()`, `f.errors()`. |

## What `build` makes

`dist/<id>-<version>.c26pack`, a zip of `manifest.json`, `feature.dat` (the
recipe and your source) and `cover.png` if you have one. It is unsigned:
Extra Cover installs it only in developer mode, from a file on that PC, and
marks it **Unsigned** everywhere. A signed build is made from your source by
the maintainer; see the README.
