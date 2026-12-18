# Can my mod be ported? A self-check

Run this before you start a port. It takes about fifteen minutes, needs only
your mod's files, and ends with one of four answers:

| Answer | What it means |
|---|---|
| **Fully portable** | Everything the mod does fits a feature. Go to [PORTING.md](PORTING.md). |
| **Portable with a pack beside it** | The code fits a feature; its art, sounds or score HUD become an ordinary Extra Cover pack made in Pack Studio, published next to it. |
| **Partly portable** | Some parts fit, some need a capability the SDK does not have yet. Port the rest, and send a [capability request](https://github.com/officialasit/extracover-sdk/issues/new?template=capability-request.yml) naming what is missing. |
| **Not portable today** | The heart of the mod is on the red list below. Send the capability request; do not work round it. |

You can run it yourself or hand it to a coding agent: see
[With a coding agent](#with-a-coding-agent) at the end.

This page stands on its own: you do not need the SDK installed to run it.
The SDK is only needed for the port itself.

## Step 1: list what the mod changes

Write one line for every file your mod installs or edits, and what it does to
it. Most mods have a few of these:

- **Game Lua** it edits, appends to or replaces (scripts, rule states, HUD
  logic, AI, cameras).
- **Game screens (XAML)** it edits.
- **Art**: textures it replaces, or textures it adds as new files.
- **Sound**: game sounds it replaces, sounds of its own, sound bank edits.
- **3D and animation**: models, animation clips, motion lists, particle
  effects, videos.
- **Data files**: config tables, gameplay values, lists the game reads by
  name.
- **Anything outside the game's data**: a DLL, a ReShade preset, an injector,
  an edited executable, files in the player's Documents or AppData.

Keep the list: Step 5 turns it into your answer, and it is the start of your
port's `DESIGN.md`.

## Step 2: sort every line into green, blue or red

### Green: a feature does this

| The mod... | The feature uses |
|---|---|
| Replaces or wraps a game Lua function | a hook in `hooks.json`: `update`/`event` to react, `prefix`/`postfix` to change what happens (`args`, `skip`, `replace`) |
| Edits a line in the middle of a function, or a `local function` | a line hook (`lines`) |
| Holds the game in a step for longer (a cutscene, a walk-off) | a `prefix` answering `"skip"`, with a time limit |
| Changes a field on a game object | `writes` + `ctx.game.set` (put back automatically) |
| Calls the game's own functions and modules | `imports` (read-only) and the objects the hook hands you |
| Changes presentation values: lighting, visual config, the match settings tile | `tune` (only files under `intermediatelua/visualconfig/`, `intermediatelua/lighting/` and `design/matchsettingstile_config.lua`) |
| Reacts to game events (a six, a wicket, a ball bowled) | `events` + `onGameEvent` |
| Draws its own HUD from Lua (boxes, text, the game's UI textures) | `overlay` + `draw(canvas, dt)`, `images` for pictures |
| Adds values to a game screen, edits a screen's XAML | `props` + `ctx.ui.set`, `ui.json` |
| Reads the score, the players, the teams | `"match": true`, `ctx.match.get()` |
| A keyboard toggle or a face button / shoulder button | `input` + `onInput` |
| Plays the game's own sounds | `"sound": true`, `ctx.sound.play` |
| Up to 3 short sounds of its own (WAV, 10 s each) | `sounds` |
| Settings the player can change | `controls` (a panel in Extra Cover, live during a match) |
| Remembers things between matches | `store` |
| A table, text or small file it ships | `data/` + `ctx.data.read`, PNG pictures with `ctx.data.image` |
| Makes a texture from pixels | `ctx.pictures` |
| Writes a log | `ctx.log` |
| Keeps itself out of online and ranked play | nothing: features run offline only by default |

### Blue: an Extra Cover pack does this, not a feature

Make these in Pack Studio and publish them as their own pack. Players install
both; nothing of the game ships in either.

| The mod... | Pack |
|---|---|
| Replaces textures (kits, boards, grass, stadium art, logos, UI art) | texture pack |
| Replaces game sounds (bat hits, crowd, commentary lines) | sound pack |
| Restyles the score bar, player cards, event banners, field radar, replay wipe | score HUD pack |
| Changes AI difficulty and realism sliders | gameplay pack |

A pack replaces what the game already has, at the same size. A **new** texture
or sound file is on the red list.

### Red: not possible today

If a line of your list is here, that part cannot be ported yet. Say so in your
capability request.

| The mod... | Why it is red |
|---|---|
| Adds new models, new animation clips, new particle effects or videos to the game's data | features ship code and small data, never new game assets |
| Edits animation banks, the game's motion name list, or sound banks (new sound events, volume curves) | these live in the game's data archives |
| Brings more than 3 sounds of its own, or one longer than 10 s | the limit of own sounds, shared by every installed feature |
| Changes gameplay config or a game module's table (pitch, physics, AI values, engine budgets such as a buffer or pool size) | `tune` reaches presentation data only, because gameplay config applies online too |
| Adds rows to a list the game reads (a new scene, a new effect row, a new menu entry), with no game function that hands the list out | features cannot write into game modules; if a function you can hook returns the entry, a `postfix` may do it (check first) |
| Adds a new screen or view of its own (a new XAML file), list properties or commands on a screen | screen edits change the game's own screens only |
| Reads the analog sticks, the D-pad or trigger pressure, or stops the game from seeing a press | `input` has keys and face/shoulder/stick-click buttons, and the game still gets every press |
| Draws more than 64 boxes, 32 lines of text or 16 pictures a frame, or rotated or cropped pictures | the overlay's limits |
| Reads or writes files outside its own folder (the game's settings, Documents, AppData) | `ctx.files` reaches the feature's own folder only |
| Needs a DLL, ReShade, an injector or an edited executable | Extra Cover never runs native code |
| Ships several features in one pack, or shares state with another feature | one feature per pack |
| Keeps state per career save, or reacts to career events | not built yet |
| Changes what happens in online, ranked or co-op matches | features change play offline only |

## Step 3: look for these habits in the code

Search your Lua for each name. Every hit has a green answer; none of them
blocks a port, but each one is work:

| Found | Becomes |
|---|---|
| `io.open`, `io.write` | `ctx.files` (own folder) or `store`; logs: `ctx.log` |
| `os.getenv`, `os.date`, `os.time` | settings: `controls`; dates: leave out or take from the game |
| `os.clock` (timers) | `dt` in `update`, or `ctx.now` |
| `require`, `dofile`, `loadstring`, `loadfile` | your modules in `src/`, loaded with `use("name")` |
| `import("...")` of a game module | `imports` in `hooks.json` |
| `getfenv`, `setfenv`, `_G`, `_ENV`, `rawset`, `debug.` | not allowed; reach the game through the hook's arguments |
| `Some.method = function(...)` replacing a game function | a hook |
| A table stored on a game object to share state between files | one feature over several files (`more`): its modules share one instance |
| Game objects kept from one call to the next | keep numbers and text; take the object again from the next call |
| A settings file the player edits by hand | `controls` |
| Its own check for online play | delete it: Extra Cover's guard does this |

PowerShell, in the mod's folder:

```powershell
Select-String -Path *.lua -Pattern 'io\.|os\.|require|dofile|loadstring|loadfile|getfenv|setfenv|_G|_ENV|rawset|debug\.|import\(' | Group-Object Pattern
```

bash:

```sh
grep -nE 'io\.|os\.|require|dofile|loadstring|loadfile|getfenv|setfenv|_G|_ENV|rawset|debug\.|import\(' *.lua
```

## Step 4: check the limits

| Limit | Value |
|---|---|
| Game Lua files a feature hooks | 12 |
| Hooks in all | 48, of them 16 line hooks |
| Own Lua (`src/`) | `feature.lua` + 32 modules, 1 MB |
| Data files (`data/`) | 32 files, 1 MB |
| Screen edits (`ui.json`) | 128 edits, 16 files, 512 KB |
| Own sounds | 3, 10 s each |
| Overlay a frame | 64 boxes, 32 lines of text, 16 pictures |
| Keys and buttons | 8 |
| Time | 1 s a call; heavy per-frame work needs `"fast": true` and bounded loops |

A mod over a limit is **partly portable**: say which limit and by how much.

## Step 5: your answer

- Every line green: **fully portable**.
- Green and blue only: **portable with a pack beside it**.
- Any red line, with green lines left that make sense alone: **partly
  portable**.
- The red lines are what the mod is for: **not portable today**.

Two more questions, whatever the answer:

1. **Is it yours to port?** Ported code is published under your name. If the
   mod is someone else's, you need their permission, in writing.
2. **Does it ship anything that is not yours?** Assets from another game, a
   film or a broadcast cannot be in a pack, even if the code ports.

## With a coding agent

Paste this into Claude, Codex or any coding agent started in the mod's
folder:

> Read `CAN_IT_PORT.md` (beside this mod, or in the Extra Cover SDK's
> `docs/`, where `ec-feature docs can-it-port --path` finds it). Without
> changing any file, run its five
> steps on this mod and write `PORT_CHECK.md` here with: the list from
> Step 1 (file, what the mod does to it); the colour of each line and the
> SDK capability or pack it maps to; every Step 3 hit with its file and line;
> any limit it passes; the answer from Step 5; and, for every red line, one
> sentence a maintainer could turn into a capability request. Do not guess:
> if you cannot tell what a part does, say so.

Read its `PORT_CHECK.md` before you start: the agent's colours are a first
draft, and a red line it missed costs you the most time later.
