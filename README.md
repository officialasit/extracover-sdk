<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/banner-dark.webp">
  <img alt="Extra Cover: feature SDK for Cricket 26" src="assets/banner-light.webp">
</picture>

<div align="center">

# Extra Cover SDK

**Make mods for Cricket 26 in Lua. Test them without the game. Publish them under your name.**

[![Tests](https://github.com/officialasit/extracover-sdk/actions/workflows/test.yml/badge.svg)](https://github.com/officialasit/extracover-sdk/actions/workflows/test.yml)
[![SDK version](https://img.shields.io/github/package-json/v/officialasit/extracover-sdk?label=SDK&color=4A8BF5)](CHANGELOG.md)
[![Licence: PolyForm Shield 1.0.0](https://img.shields.io/badge/licence-PolyForm%20Shield%201.0.0-4A8BF5)](LICENSE.md)
[![Discord](https://img.shields.io/badge/Discord-join-5865F2?logo=discord&logoColor=white)](https://discord.gg/zfvrW5uDj9)

**[Quick start](#quick-start)** · **[Tutorial](docs/TUTORIAL.md)** · **[What you can build](docs/CAPABILITIES.md)** · **[Examples](examples/)** · **[Reference](docs/REFERENCE.md)**

</div>

![A cricket ground at dusk with the word SIX and a batter's name drawn over it](assets/preview-six.webp)

*A whole feature: 17 lines of Lua, drawn by `ec-feature preview` over a picture of a ground.*

[Extra Cover](https://github.com/officialasit/extracover-releases) is a one-click mod manager for Cricket 26. A **feature** is a
small piece of Lua that Extra Cover runs inside the game: a card after each
over, a camera shot after a six, a new gameplay rule.

- **Your pack holds no game files.** Extra Cover builds your feature into each
  player's own copy of the game.
- **You test without the game.** One command runs your feature through a
  pretend match. Another draws what it puts on screen.
- **It works beside other mods.** Several can change the same game file.
- **A person reviews it before players get it.** Then you publish it yourself.

## Quick start

You need Windows and [Node.js](https://nodejs.org) 18 or newer.

1. Download `extracover-sdk-<version>-windows.zip` from
   [Releases](https://github.com/officialasit/extracover-sdk/releases).
2. Unzip it where it can stay, for example `C:\extracover-sdk`.
3. Add that folder to your `PATH`, once, in PowerShell:

   ```powershell
   [Environment]::SetEnvironmentVariable('Path', [Environment]::GetEnvironmentVariable('Path', 'User') + ';C:\extracover-sdk', 'User')
   ```

4. Open a **new** terminal and make your first feature:

   ```sh
   ec-feature doctor
   ec-feature init my-feature
   cd my-feature
   ec-feature test
   ec-feature build
   ```

`doctor` says what is missing on your PC and how to fix it. What `init` makes
already works: it shows a line at every boundary and wicket.

## Try it in your game

1. In Extra Cover, turn on **Settings → Troubleshooting → Developer mode**.
2. Drag `dist/my-feature-0.1.0.c26pack` onto the window and click **Install**.
3. Play an offline match.

This needs an Extra Cover newer than 0.6.0. `ec-feature doctor` shows
`(feature host)` beside a version that can run features.

Now change `src/feature.lua`, with `ec-feature dev` running: each save reaches
the game while you play.

## What a feature looks like

`hooks.json` says when your code runs, and `src/feature.lua` says what it does.
This is the feature in the picture. Its `feature.json` has `"overlay": true`, so it
can draw.

```json
{ "file": "listeners/vibration/vibration_listener.lua", "hooks": [], "moments": ["boundary"] }
```

```lua
local M = {}
local left, batter = 0, ""

function M.reset() left = 0 end

function M.onMoment(name, info)
  if info.six then left, batter = 3, info.batter or "" end
end

function M.draw(canvas, dt)
  if left <= 0 then return end
  left = left - dt
  canvas.text(560, 150, "SIX!", { size = "huge", width = 800, align = "centre" })
  canvas.text(560, 260, batter, { size = "medium", width = 800, align = "centre" })
end

return M
```

A feature can also change what the game does, read the score, play sounds, move
the camera, edit the game's screens and offer settings to players.
[What you can build](docs/CAPABILITIES.md) lists it all, with an example for each.

## Working with a coding agent

Claude Code, Codex, Cursor and others work well here. `init` puts an `AGENTS.md`
in your folder with the workflow and the rules.

1. Run `ec-feature game pull`, so the agent can read your own game's files.
2. Start the agent in the feature folder and tell it your idea:

   > Read AGENTS.md. I want a short cheer when a batter reaches 50. Question me
   > about the idea first, then write DESIGN.md. No code until I agree.

3. Agree the plan. Then the agent writes the code and tests, and you play it.

No project yet? Copy [skills/extracover-sdk](skills/extracover-sdk/SKILL.md) into `~/.claude/skills/` or
`~/.agents/skills/`, and say "I have an idea for a Cricket 26 mod".

## Publish it

1. Push your feature to a private GitHub repository.
2. Run `ec-feature submit`. The review and the signed build come back there, where only you see them.
3. Upload the signed build to GameBanana, under **Extra Cover Mods**.

[Publishing a feature](docs/PUBLISHING.md) has each step, and what others can see.

## Find your way

| To | Read |
|---|---|
| Build a first feature, step by step | [Tutorial](docs/TUTORIAL.md) |
| Plan an idea before the code | [Designing a feature](docs/DESIGNING.md) |
| Look up a command, or update the SDK | [Commands](docs/COMMANDS.md) |
| Look up a field, a call or a limit | [Reference](docs/REFERENCE.md) |
| Find the game function to hook | [Finding hook points](docs/FINDING_HOOKS.md) |
| See which game files handle what | [Game map](docs/GAME_MAP.md) |
| Bring over a mod you already have | [Can it be ported?](docs/CAN_IT_PORT.md) |
| Fix a message you do not understand | [Troubleshooting](docs/TROUBLESHOOTING.md) |

On Linux or macOS, or to work on the SDK itself, see [CONTRIBUTING.md](CONTRIBUTING.md).
Report a security problem as [SECURITY.md](SECURITY.md) says.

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
