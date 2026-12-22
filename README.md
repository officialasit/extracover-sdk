<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/banner-dark.webp">
  <img alt="Extra Cover: feature SDK for Cricket 26" src="assets/banner-light.webp">
</picture>

<div align="center">

# Extra Cover SDK

**Build features for Cricket 26: write Lua, test it without the game, try it in yours, publish it on GameBanana.**

[![Tests](https://github.com/officialasit/extracover-sdk/actions/workflows/test.yml/badge.svg)](https://github.com/officialasit/extracover-sdk/actions/workflows/test.yml)
[![SDK version](https://img.shields.io/github/package-json/v/officialasit/extracover-sdk?label=SDK&color=4A8BF5)](CHANGELOG.md)
[![Extra Cover](https://img.shields.io/github/v/release/officialasit/extracover-releases?filter=v*&label=Extra%20Cover&color=6BA4FF)](https://github.com/officialasit/extracover-releases/releases/latest)
[![Licence: PolyForm Shield 1.0.0](https://img.shields.io/badge/licence-PolyForm%20Shield%201.0.0-4A8BF5)](LICENSE.md)
<br>
[![Node 18+](https://img.shields.io/badge/node-18%2B-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org)
[![LuaJIT 2.1.0-beta3](https://img.shields.io/badge/LuaJIT-2.1.0--beta3-2C2D72?logo=lua&logoColor=white)](docs/COMPATIBILITY.md#luajit-version)
[![Dependencies: none](https://img.shields.io/badge/dependencies-none-2EA043)](package.json)
[![Windows 10 | 11](https://img.shields.io/badge/Extra%20Cover-Windows%2010%20%7C%2011-0078D6)](https://github.com/officialasit/extracover-releases)
<br>
[![For AI agents: AGENTS.md](https://img.shields.io/badge/AI%20agents-AGENTS.md-8A63D2)](AGENTS.md)
[![llms.txt](https://img.shields.io/badge/llms.txt-ready-8A63D2)](llms.txt)
[![Discord](https://img.shields.io/badge/Discord-join-5865F2?logo=discord&logoColor=white)](https://discord.gg/zfvrW5uDj9)
[![GameBanana: Extra Cover Mods](https://img.shields.io/badge/GameBanana-Extra%20Cover%20Mods-FFB547)](https://gamebanana.com/mods/cats/49896)

**[Quick start](#quick-start)** · **[What you can build](#what-you-can-build)** · **[Tutorial](docs/TUTORIAL.md)** · **[Designing a feature](docs/DESIGNING.md)** · **[Examples](examples/)** · **[Reference](docs/REFERENCE.md)**<br>
[Finding hooks](docs/FINDING_HOOKS.md) · [Changing a game screen](docs/CHANGING_SCREENS.md) · [Previewing](docs/PREVIEW.md) · [Troubleshooting](docs/TROUBLESHOOTING.md) · [Can it port?](docs/CAN_IT_PORT.md) · [Porting a mod](docs/PORTING.md) · [Format](docs/FORMAT.md) · [Compatibility](docs/COMPATIBILITY.md) · [For AI agents](AGENTS.md) · [Changelog](CHANGELOG.md)

</div>

---

[Extra Cover](https://github.com/officialasit/extracover-releases) is a one-click mod manager for Cricket 26. A **feature** is a small piece of Lua
that runs inside the game from functions you choose: a new HUD behaviour, a
camera tweak, a gameplay rule. With this SDK you write it, test it against
mocks, try it in your own game, and publish it under your own name. Extra
Cover installs it into each player's game for them, and keeps it working
safely beside every other mod.

## What you can build

What has been seen working in a real match, and what has not yet, is in
[Compatibility](docs/COMPATIBILITY.md#how-proven-each-part-is); `ec-feature check`
names the experimental parts a feature uses.

| Capability | How | Example |
|---|---|---|
| Run as the game runs, or when a function is called | `update` and `event` hooks | [template](template/) |
| React to match moments (a boundary, a wicket, a delivery) | `moments` in `hooks.json`, `onMoment`; `events` and `onGameEvent` when you need what the game passes | [boundary-tally](examples/boundary-tally/) |
| Change what the game does: new arguments, skip a function, replace its result | `prefix` and `postfix` hooks | [steady-hands](examples/steady-hands/) |
| Keep the game in a step for a few seconds | a `hold` hook, with its own limit | [format](docs/FORMAT.md#holding-the-game-in-a-step) |
| Work across several game files with one shared state | `alsoFiles` in `hooks.json` | [over-pace](examples/over-pace/) |
| Settings players can change in Extra Cover, even while the game runs (slider, switch, list, text, colour) | `controls` in `feature.json` | [steady-hands](examples/steady-hands/) |
| Remember things between sessions | `"store": true`, `ctx.store` | [boundary-tally](examples/boundary-tally/) |
| Draw on screen: boxes and text, every frame | `"overlay": true`, `draw(canvas, dt)` | [corner-tally](examples/corner-tally/) |
| Put those settings in the game's own pause menu too | `"menu": "Title"` beside `controls` | [chase-card](examples/chase-card/) |
| Slow the game down for a moment between balls | `"time": true`, `ctx.time.slow(factor, seconds)` | [six-celebration](examples/six-celebration/) |
| Show a camera shot of your own between balls | `"camera": true`, `ctx.camera.shot{...}` | [six-celebration](examples/six-celebration/) |
| Show one of the game's own player reactions after a ball | `"scenes": true`, `ctx.scene.afterBall(name)` | [bowlers-mood](examples/bowlers-mood/) |
| See who is on the field, where they stand, and where the ball is | `"players": true`, `ctx.players.get()`, `find("bowler")`, `ball()` | [six-celebration](examples/six-celebration/) |
| Read the score and the players | `"match": true`, `ctx.match.get()` | [chase-card](examples/chase-card/) |
| React to a key or controller button | `"input": ["k"]`, `onInput(name)`, `ctx.input.down(name)` | [quick-wheel](examples/quick-wheel/) |
| Show a debug panel while you work (developer mode only) | `"debug": true`, `ctx.debug.set(key, value)` | [chant-control](examples/chant-control/) |
| Test on what the game really passes | `ctx.debug.inspect(value, label)`, then `ec-feature fixture` | [format](docs/FORMAT.md#from-the-game-into-your-tests-inspect-and-fixture) |
| Turn a match you played into a test | `ec-feature trace`; `test` replays it | [format](docs/FORMAT.md#traces-replay-a-match-in-your-tests) |
| Play your own sounds (WAV, in matches) | `"sounds"` in feature.json, `ctx.sound.play(name)` | [boundary-bells](examples/boundary-bells/) |
| Play, stop and check the game's own sounds | `"gameSounds": true`, `ctx.sound.play(name)`, `stop`, `isPlaying` | [pitch-wind-note](examples/pitch-wind-note/) |
| Show your own values in the game's screens | `props` in `hooks.json`, `ctx.ui.set`, bound in `ui.json`; [Changing a game screen](docs/CHANGING_SCREENS.md) walks through it | [intro-tagline](examples/intro-tagline/) |
| Change the game's own interface (XAML): move, restyle or add to a screen | `ui.json` edits, written by `ec-feature ui-diff`; with no Lua at all if that is all it does | [pitch-report-accent](examples/pitch-report-accent/) |
| Split code into modules, ship data files | `src/<name>.lua` + `use("name")`, `data/` + `ctx.data` | [pitch-tips](examples/pitch-tips/) |
| Keep files on the player's PC | `"files": true`, `ctx.files` (a folder of its own) | [pitch-tips](examples/pitch-tips/) |
| Show your own picture (PNG) or one of the game's on screen | `"overlayImages"` and `"pictures"`, `ctx.data.image`, `canvas.image` | [fifty-badge](examples/fifty-badge/) |
| Read a texture's pixels, make pictures from pixels | `"pictures": true`, `ctx.pictures` | [reference](docs/REFERENCE.md#ctxpictures) |
| Set a field on a game object, put back automatically | `writes` in `hooks.json`, `ctx.game.set` | [chant-control](examples/chant-control/) |
| Change values in the game's data about how it looks (crowd, light) | `tune` in `hooks.json` | [full-house](examples/full-house/) |
| Use a game module the files you hook do not load | `imports` in `hooks.json` | [reference](docs/REFERENCE.md) |
| Act in the middle of a game function or a local function | `lines` in `hooks.json`, `line(name, ...)` | [extra-reviews](examples/extra-reviews/) |

Not possible: more than 60 seconds of your own sounds, changing the game's native engine
code, editing the game's own lines (a line hook calls the feature at a line instead), or reaching files outside the feature's own
folder. To find
the game functions to hook, see [docs/FINDING_HOOKS.md](docs/FINDING_HOOKS.md); to change a game
screen, [docs/CHANGING_SCREENS.md](docs/CHANGING_SCREENS.md);
every field and limit is in [docs/REFERENCE.md](docs/REFERENCE.md).

## Why use it

- **No game files to ship.** You describe *where* your feature hooks in
  (`hooks.json`); Extra Cover builds it into each player's own copy of the game.
- **Reviewed before players get it.** Every signed feature is read by a person,
  with tooling that flags anything that reaches past the rules. Inside the game,
  file and system libraries are hidden and a feature switches itself off after
  repeated errors: guard rails against mistakes, while the review is what keeps
  players safe. A call into the game that makes the game itself abort cannot be
  caught by any guard; Extra Cover then names what it changed last, so the player
  can turn it off ([details](docs/FORMAT.md#code-rules)).
- **Safe to test.** `ec-feature test` runs your feature and your tests in the
  same restricted environment: no files, no programs, no loaders. Even so, only
  run tests from people you trust.
- **Works with other mods.** Several features, cameras and gameplay packs can
  share the same game file.
- **Survives game updates.** Nothing of the game is in your pack: Extra Cover
  builds your feature into each player's own files, follows renamed functions,
  and leaves out only a feature that truly no longer fits, never the player's
  other mods ([details](docs/GAME_UPDATES.md)).
- **Your work, your credit.** You publish on GameBanana yourself; Extra Cover
  shows your name on every install.
- **Agent-friendly.** Every feature folder comes with an `AGENTS.md` (and a
  `CLAUDE.md` that loads it), so Claude, Codex, Cursor or any coding agent
  started there designs, tests and builds the feature the right way
  ([working with a coding agent](#working-with-a-coding-agent)).

## Working with a coding agent

For help before you have a project, copy the [extracover-sdk skill](skills/extracover-sdk/SKILL.md) folder from `skills/` into [Codex](https://developers.openai.com/codex/skills/) `~/.agents/skills/` or [Claude Code](https://code.claude.com/docs/en/skills) `~/.claude/skills/`. Keep the folder name `extracover-sdk`. In a new session, say what you would like to play: "I have an idea for a Cricket 26 mod." It questions the idea with you first, writes a one-page plan for your yes, then builds it. The skill is optional.

Most features are made with a coding agent. Start it in the feature folder:
`ec-feature init` put an `AGENTS.md` there (and a `CLAUDE.md` for Claude
Code), with the workflow, the capability to use for each need and the rules
a feature must keep. The agent reads the SDK's docs with `ec-feature docs`.

1. `ec-feature game pull`, so the agent can read your own game's files.
2. Tell it the idea. It asks you a few questions, one at a time, then writes
   the plan:

   > Read AGENTS.md. I want a feature that plays a short cheer when a batter
   > reaches 50. Question me about the idea first, then write DESIGN.md from
   > the moments in my game files. No code until I agree the design.

3. Agree the design brief, then let it write the code and tests and loop on
   `ec-feature check` and `ec-feature test`.
4. Play it with `ec-feature dev`, tell the agent what you saw, and keep a
   good match as a test with `ec-feature trace`.

When the SDK cannot do something yet, the agent drafts a
[capability request or an idea](https://github.com/officialasit/extracover-sdk/issues/new/choose)
for you to read and send.

[Designing a feature](docs/DESIGNING.md) is the whole method, with the brief
and recipes for common ideas. A feature made before an SDK update gets the
newest instructions with `ec-feature agents` (your own notes at the end of
`AGENTS.md` are kept).

## Requirements

| | |
|---|---|
| [Node.js](https://nodejs.org) 18 or newer | runs the `ec-feature` command |
| LuaJIT: already in the [Windows download](https://github.com/officialasit/extracover-sdk/releases). In a clone of this repository, one on `PATH`, or `EC_LUAJIT` set to its full path | runs your tests and checks your code compiles. The game uses **2.1.0-beta3**: newer builds accept syntax it refuses, and `check` warns when it runs on another version ([details](docs/COMPATIBILITY.md#luajit-version)) |
| Optional: VS Code with the Lua extension | autocomplete for the feature API and the test helpers, from the template's `types/` folder |
| Cricket 26 and [Extra Cover](https://github.com/officialasit/extracover-releases) | to try your feature in the game |

## Quick start

1. Install [Node.js](https://nodejs.org) 18 or newer.
2. Download `extracover-sdk-<version>-windows.zip` from
   [Releases](https://github.com/officialasit/extracover-sdk/releases) and unzip it
   where it can stay, for example `C:\extracover-sdk`. LuaJIT is inside.
3. Put that folder on your `PATH`, once. In PowerShell, with your folder's name:

   ```powershell
   [Environment]::SetEnvironmentVariable('Path', [Environment]::GetEnvironmentVariable('Path', 'User') + ';C:\extracover-sdk', 'User')
   ```

4. Open a **new** terminal in the folder where you keep your projects:

   ```sh
   ec-feature doctor
   ec-feature init my-feature
   cd my-feature
   ec-feature check
   ec-feature test
   ec-feature build
   ```

What `init` makes works as it is: on the first ball of an offline match it says
it is running, then it shows a line at every boundary and wicket. Try that
first, then change `src/feature.lua`.

Without `PATH`, give the full path: `C:\extracover-sdk\ec-feature check`. On
Linux or macOS, or to work on the SDK itself, clone this repository instead
([CONTRIBUTING.md](CONTRIBUTING.md)): LuaJIT is not in it.

`build` writes `dist/my-feature-0.1.0.c26pack`. To try it in your game, first run
`ec-feature doctor`: it says `(feature host)` after your Extra Cover's version when
that version can run features. Extra Cover 0.6.0 and older cannot: update it first.

1. In Extra Cover, open **Settings → Troubleshooting → Developer mode** and
   turn it on (Windows asks you to confirm).
2. Import the `.c26pack` (drag it onto the window, or double-click it).
3. Click **Install** on its card, then play a match.

Your feature's log is in `%TEMP%\extracover-feature-<id>.log`.

### Update the SDK

1. Download the new zip and unzip it over the old folder's place (delete the old
   folder first, so nothing old stays behind). `PATH` still points at it.
2. Read what changed: [CHANGELOG.md](CHANGELOG.md).
3. In each of your features, run `ec-feature agents` (new instructions for coding
   agents), `ec-feature check` and `ec-feature test`. `check` says when a library
   module you copied has a newer version; `ec-feature add <module>` brings it.

Your features live in their own folders, so an update never touches them. Keep
them outside the SDK's folder.

## How it works

```
 your folder                       ec-feature build              Extra Cover (player's PC)
 ───────────                       ────────────────              ─────────────────────────
 feature.json  name, settings  ─┐
 hooks.json    where it runs   ─┼─▶  my-feature.c26pack  ──▶  reads the player's own game file,
 src/feature.lua  the code     ─┘    (unsigned: developer      checks every hook still fits,
 test/*_test.lua  tests              mode only)                 adds your feature, compiles,
                                                                installs it beside other mods
```

Unsigned packs install only in developer mode, from a file on that PC. To
publish, ask for a **signed** build: the maintainer reviews your source and
signs a build made from it. Signed packs install for everyone, from GameBanana.

### Ask for a signed build

1. Put your feature in a GitHub repository (private is fine), commit and push.
2. Run `ec-feature submit` in the feature folder. It runs `test`, then, with the
   [GitHub CLI](https://cli.github.com) logged in (`gh auth login`):
   - if your repository is private, invites `officialasit` to it, so the
     source can be read. It asks for read access. GitHub has that only for an
     organization's repositories: in a personal account's private repository
     every collaborator can also write. Nothing is ever pushed, and you can
     remove the access once your signed build is out. To share only this
     feature, give it a repository of its own;
   - opens a **Signing request** issue on this repository with your repository,
     commit, folder, feature id and version. The issue is public and shows your
     repository's name, the commit and the feature folder; never your code.

   Without `gh` it prints a link to the same form, filled in.
3. An AI model (Claude) reads the source first and lists what to look at; a
   person then reads it and decides. The review comes back on that issue. After fixing something, raise
   `version`, commit, push and run `submit` again: it adds the new commit to
   your open request.
4. The issue is closed with a link to your signed `.c26pack`, on this repository's
   [signed builds](https://github.com/officialasit/extracover-sdk/releases/tag/signed-builds)
   page. That page is public, so anyone can download the build from then on.
   Upload it to GameBanana; `ec-feature listing` writes the page's
   text for you.

## Commands

| Command | What it does |
|---|---|
| `ec-feature init <id> [folder]` | Start a feature that works as it is, or with `--from <example>` from one of the [examples](examples/) under your own id. `--hooks`: one that runs from a game function you name. |
| `ec-feature add <module> [folder]` | Copy a module of the SDK's [library](library/) (timers, saved data with versions, messages between parts, short on-screen messages) into `src/`. `--list` says what there is. |
| `ec-feature doctor [folder]` | Is this computer ready: Node.js, LuaJIT (and whether it is the game's version), Extra Cover, the game, developer mode, git, gh, and `game/` in a feature folder. Each missing piece comes with its fix. |
| `ec-feature check [folder]` | Check `feature.json`, `hooks.json` and `src/feature.lua` against the rules, and that the code compiles. `--json` prints one JSON object (problems with file and line) for editors and scripts. |
| `ec-feature test [folder]` | `check`, then run `test/*_test.lua` against the mocks, and replay every trace in `traces/`. `--replay-only` replays the traces alone, as the signing review does. |
| `ec-feature build [folder]` | `check`, then write `dist/<id>-<version>.c26pack` (unsigned). |
| `ec-feature submit [folder]` | `test`, then open a signing request on GitHub (see above). |
| `ec-feature listing [folder]` | The text for your GameBanana page: your description, the settings, what the feature can do (the same lines Extra Cover shows before installing), where it runs and how to install it. Also in `dist/listing.txt`. |
| `ec-feature ui-diff <file> <stock.xaml> <edited.xaml> [folder]` | Write `ui.json` edits that turn the game's XAML file into your edited copy. |
| `ec-feature game pull [folder]` | Your game's Lua (decompiled) and XAML into `game/`, read by the Extra Cover you have installed. `check` then tests hooks and UI edits against them. |
| `ec-feature docs [page]` | The SDK's docs from any folder: each page and where it is, or one page printed (`design`, `reference`, `hooks`, ...). `--path` prints where. |
| `ec-feature agents [folder]` | Add `AGENTS.md` and `CLAUDE.md` to a feature made before `init` wrote them, or refresh them after an SDK update. Your notes below the last line of `AGENTS.md` are kept; an `AGENTS.md` of your own is never overwritten. |
| `ec-feature trace [folder]` | Save the trace Extra Cover kept while you played in developer mode (each call that reached the feature, what the game passed, what it answered) as `traces/<name>.trace`. `ec-feature test` replays every trace there and fails when an answer or error differs. `--name <name>`, `--old` (the session before), `--from <file>`. |
| `ec-feature fixture [folder]` | Turn the values `ctx.debug.inspect` wrote to the log while you played into `test/fixtures.lua`, so tests run on what the game really passed. `--all` keeps every value, `--only <labels>`, `--from <log>` reads a log you were sent. |
| `ec-feature preview [folder]` | What `draw(canvas, dt)` puts on screen, without the game (`--match`: through a scripted match, a picture a step): `preview/index.html` at 1920x1080 with notes (off screen, text wider than its width, caps, errors). `--shot <png>`: a picture by headless Edge or Chrome; scenes in `test/preview.lua`; `--json` for agents. [docs/PREVIEW.md](docs/PREVIEW.md) |
| `ec-feature screens [name] [folder]` | The game's screens (XAML) and the view model each shows: every property you can bind, with its type; with `game/xaml`, the controls a screen is made of and the bindings that name nothing. `--all` lists every binding. |
| `ec-feature find <name> [folder]` | Search `game/lua` for a function (where it is defined, called and registered, with the `target` to hook it) or an event (where it is sent and who listens). `--events` lists every event name, `--text` searches plain text, `--all` prints every match. |
| `ec-feature dev [folder]` | Build, hand the pack to Extra Cover (as a double-click would), and show the feature's log as it grows. While it runs, a save in `src/` reaches the game live (developer mode); `--push` sends `src/` once. |
| `ec-feature log [folder]` | Follow the feature's log live while you play: the last lines first, then new ones as the game writes them, with Extra Cover's own lines about the feature (installs, refusals) merged in. Errors are red, warnings yellow and cost lines dim, a new session is marked, and Ctrl+C prints a summary. `--lines N`, `--grep text`, `--id <id>` (from any folder), `--no-app`. |

Every command exits non-zero on a problem, so they slot straight into CI.

## Writing a feature

A feature is one Lua module. Extra Cover calls it from the game functions
listed in `hooks.json`:

```lua
local M = {}
local settings, log, match = nil, nil, {}

function M.setup(ctx)            -- once: ctx.settings, ctx.log(text), ctx.id, ctx.version
  settings, log = ctx.settings, ctx.log
end

function M.reset() match = {} end           -- before a hook marked "reset" (a new match)

function M.onHook(name, ...)               -- from an "event" hook
  if name == "matchStart" then log("match started") end
end

function M.update(dt, ...)                  -- from an "update" hook: seconds since last update,
  match.seconds = (match.seconds or 0) + dt -- then the game function's own arguments
end

return M
```

```json
{
  "file": "sim/hud/example_hud.lua",
  "anchors": [{ "line": "function ExampleHud.update(", "count": 1 }],
  "hooks": [
    { "target": "ExampleHud.update", "when": "after", "call": "update" },
    { "target": "ExampleHud.startMatch", "when": "before", "call": "event", "event": "matchStart", "reset": true }
  ]
}
```

`ec-feature init <id> --hooks` starts from this. The names above are
placeholders: hook the real file and functions from your own game files (`check`
reminds you until you do). The full rules, limits and the test API are in
[docs/FORMAT.md](docs/FORMAT.md).

### The rules in one minute

- No `io`, `os`, `ffi`, `debug`, `require`, `package`, `load*`, `dofile`,
  `getfenv`/`setfenv`, `_G`, `rawset`, `collectgarbage`. Log with `ctx.log`.
- Keep match state in your own tables and clear it in `reset()`. Never keep a
  game object after the match it came from.
- Don't edit game files or game globals. Change behaviour only through what a
  `prefix` or `postfix` returns.
- Features run in ordinary offline matches only, unless `feature.json` says
  `"runsIn": "anywhere"` (for features that cannot change play). Never online
  or ranked by default.
- Fail safe: if something you expect is missing, do nothing (for a `prefix`
  or `postfix`, return nothing: the game then behaves as stock).
- Check what you read back from `ctx.store`: the player can edit the file.

## Testing

Tests are plain Lua files in `test/`, ending `_test.lua`:

```lua
test("counts updates during a match", function()
  local f = load_feature({ settings = { enabled = true } })
  f.event("matchStart")
  f.update(0.016, {})          -- pass tables standing in for the game objects
  expect_eq(f.errors(), 0)
end)
```

`load_feature` loads your module the way Extra Cover does, restricted
environment included. Available: `test`, `expect`, `expect_eq`, `expect_near`,
`load_feature`; `f` has `update`, `event`, `gameEvent`, `prefix`, `postfix`,
`reset`, `stored` and `errors`. The full list is in
[docs/REFERENCE.md](docs/REFERENCE.md).

## Getting it signed and published

1. `ec-feature check` and `ec-feature test` pass, and you have played it in
   developer mode.
2. Ask for a signed build with `ec-feature submit`, as in
   [Ask for a signed build](#ask-for-a-signed-build) above. Questions about a
   review go to the [Extra Cover Discord](https://discord.gg/zfvrW5uDj9).
3. Download the signed `.c26pack` from the link on your closed request, and
   upload it to GameBanana under the **Extra Cover Mods** category, with
   yourself as author. `ec-feature listing` writes the page's text.

Nothing is ever pushed to your repository.

## Project layout

```
my-feature/
├── feature.json        id, name, version, author, description, settings and
│                       controls, and what it uses (store, overlay, match, ...)
├── hooks.json          the game files, functions and moments it runs from
├── ui.json             optional: edits to the game's own screens
├── src/feature.lua     the feature, and any modules beside it
├── data/               optional: tables, pictures and sounds it brings
├── test/*_test.lua     tests; test/preview.lua has the preview's scenes
├── traces/             optional: matches you played, replayed by test
├── DESIGN.md           the plan you agreed before the code
├── AGENTS.md           instructions for a coding agent (CLAUDE.md loads it)
├── types/              autocomplete for the API
├── game/               your own game's files, from game pull (git-ignored)
├── cover.png           optional cover art (768 KB at most)
└── dist/               built packs (git-ignored)
```

## Contributing

Issues and pull requests that make the SDK easier to use are welcome: clearer
errors, better docs, more test helpers. See [CONTRIBUTING.md](CONTRIBUTING.md) and the
[code of conduct](CODE_OF_CONDUCT.md). Security problems: [SECURITY.md](SECURITY.md).
Run `npm test` before you open a pull request.

## Licence

**Source-available**, under [PolyForm Shield 1.0.0](LICENSE.md): use, change and share this SDK for
anything except building a product that competes with Extra Cover. Copyright 2026 Asit Joshi.

- **Your mod is yours:** the code you write, your art, sounds and name, under
  any terms you choose.
- **The SDK code inside it belongs to Extra Cover** and stays under the SDK's
  licence: what `init` puts in your folder, the [examples](examples/) and the
  [library](library/) modules you add. You may change it and publish it in your
  mod; you cannot put it under another licence, and nobody may take it out to
  build a competing product.
- **Keep the two notice lines** at the top of those Lua files while any SDK code
  is left in them. That is all the licence asks when you publish.

"Extra Cover" is a name the licence does not cover: don't use it for your own
tool. Contributions to the SDK have [their own terms](CONTRIBUTING.md#licence-of-contributions).

Cricket 26 is a trademark of its owners. This project is not affiliated with
or endorsed by them.
