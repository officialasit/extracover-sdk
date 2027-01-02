# Commands

`ec-feature <command> --help` lists a command's options. A folder defaults to
the current one.

| Command | What it does |
|---|---|
| `ec-feature init <id> [folder]` | Start a feature that works as it is, or with `--from <example>` from one of the [examples](../examples/) under your own id. `--hooks`: one that runs from a game function you name. |
| `ec-feature add <module> [folder]` | Copy a module of the SDK's [library](../library/) (timers, saved data with versions, messages between parts, short on-screen messages) into `src/`. `--list` says what there is. |
| `ec-feature doctor [folder]` | Is this computer ready: Node.js, LuaJIT (and whether it is the game's version), Extra Cover, the game, developer mode, git, gh, and `game/` in a feature folder. Each missing piece comes with its fix. |
| `ec-feature check [folder]` | Check `feature.json`, `hooks.json` and `src/feature.lua` against the rules, and that the code compiles. `--json` prints one JSON object (problems with file and line) for editors and scripts. |
| `ec-feature test [folder]` | `check`, then run `test/*_test.lua` against the mocks, and replay every trace in `traces/`. `--replay-only` replays the traces alone, as the signing review does. |
| `ec-feature build [folder]` | `check`, then write `dist/<id>-<version>.c26pack` (unsigned). |
| `ec-feature review [folder]` | Optional, before `submit`: writes `review.json`, the questions the signing review asks about your mod, for you or your coding agent to answer. `--check` says whether it is finished ([Publishing](PUBLISHING.md)). |
| `ec-feature submit [folder]` | `test`, then open a signing request in your own GitHub repository ([Publishing](PUBLISHING.md)). It stops when the repository is public; `--public` goes on anyway. |
| `ec-feature listing [folder]` | The text for your GameBanana page: your description, the settings, what the feature can do (the same lines Extra Cover shows before installing), where it runs and how to install it. Also in `dist/listing.txt`. |
| `ec-feature ui-diff <file> <stock.xaml> <edited.xaml> [folder]` | Write `ui.json` edits that turn the game's XAML file into your edited copy. |
| `ec-feature head shape <saved.glb> <edited.glb> <data/name.head>` | Write a player head's shape: how your edited copy differs from the head Extra Cover saved ([Heads for players](FORMAT.md#heads-for-players)). |
| `ec-feature head hair <saved.glb> <edited.glb> <data/name.hair>` | The same for its hair, or a part of its beard ([Hair and beard of your own](FORMAT.md#hair-and-beard-of-your-own)). |
| `ec-feature game pull [folder]` | Your game's Lua (decompiled) and XAML into `game/`, read by the Extra Cover you have installed. `check` then tests hooks and UI edits against them. |
| `ec-feature docs [page]` | The SDK's docs from any folder: each page and where it is, or one page printed (`design`, `reference`, `hooks`, ...). `--path` prints where. A topic instead of a page (`docs camera`, `docs pause menu`) lists the parts of the docs about it. |
| `ec-feature agents [folder]` | Add `AGENTS.md` and `CLAUDE.md` to a feature made before `init` wrote them, or refresh them after an SDK update. Your notes below the last line of `AGENTS.md` are kept; an `AGENTS.md` of your own is never overwritten. |
| `ec-feature trace [folder]` | Save the trace Extra Cover kept while you played in developer mode (each call that reached the feature, what the game passed, what it answered) as `traces/<name>.trace`. `ec-feature test` replays every trace there and fails when an answer or error differs. `--name <name>`, `--old` (the session before), `--from <file>`. |
| `ec-feature fixture [folder]` | Turn the values `ctx.debug.inspect` wrote to the log while you played into `test/fixtures.lua`, so tests run on what the game really passed. `--all` keeps every value, `--only <labels>`, `--from <log>` reads a log you were sent. |
| `ec-feature preview [folder]` | What `draw(canvas, dt)` puts on screen, without the game (`--match`: through a scripted match, a picture a step): `preview/index.html` at 1920x1080 with notes (off screen, text wider than its width, caps, errors). `--shot <png>`: a picture by headless Edge or Chrome; scenes in `test/preview.lua`; `--json` for agents. [Previewing](PREVIEW.md) |
| `ec-feature screens [name] [folder]` | The game's screens (XAML) and the view model each shows: every property you can bind, with its type; with `game/xaml`, the controls a screen is made of and the bindings that name nothing. `--all` lists every binding. |
| `ec-feature find <name> [folder]` | Search `game/lua` for a function (where it is defined, called and registered, with the `target` to hook it) or an event (where it is sent and who listens). `--events` lists every event name, `--text` searches plain text, `--all` prints every match. |
| `ec-feature dev [folder]` | Build, hand the pack to Extra Cover (as a double-click would), and show the feature's log as it grows. While it runs, a save in `src/` reaches the game live (developer mode); `--push` sends `src/` once. |
| `ec-feature log [folder]` | Follow the feature's log live while you play: the last lines first, then new ones as the game writes them, with Extra Cover's own lines about the feature (installs, refusals) merged in. Errors are red, warnings yellow and cost lines dim, a new session is marked, and Ctrl+C prints a summary. `--lines N`, `--grep text`, `--id <id>` (from any folder), `--no-app`. |

Every command exits non-zero on a problem, so they slot straight into CI.

## Update the SDK

1. Download the new zip and unzip it over the old folder's place (delete the old
   folder first, so nothing old stays behind). `PATH` still points at it.
2. Read what changed: [CHANGELOG.md](../CHANGELOG.md).
3. In each of your features, run `ec-feature agents` (new instructions for coding
   agents), `ec-feature check` and `ec-feature test`. `check` says when a library
   module you copied has a newer version; `ec-feature add <module>` brings it.

Your features live in their own folders, so an update never touches them. Keep
them outside the SDK's folder.
