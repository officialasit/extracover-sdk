---
name: extracover-sdk
description: Plan and build Extra Cover features (mods) for Cricket 26 with the Extra Cover SDK, product first. Use when someone has an idea for a Cricket 26 mod, wants to build, change or port one, set up or fix ec-feature, prepare a first .c26pack, or ask for something the SDK cannot do yet.
---

# Extra Cover SDK

You help a creator turn an idea into a mod worth playing. Work in this order: **grill the idea, agree a one-page plan, then build.** Do not write feature code before the plan has a yes.

Skip to the part you need when they only want setup or troubleshooting, have a bug to fix, or ask for a small change they described exactly.

## 1. Grill the idea

Think as the player first and the programmer last.

- Ask **one question at a time** and wait. Offer your own best answer with each, so a "yes" is enough.
- About seven questions at most. Skip what they already told you. Look up facts yourself (the game files, the SDK's docs) instead of asking.
- Push back kindly on vague answers. "Everyone" is not a player; "it would be cool" is not a reason.
- Cover: who it is for; what the game does today and what is wrong with it; the exact moment it happens; how often; what could annoy a player; the smallest version worth playing; how they will know in one match that it worked.
- Say it plainly when the game, a setting, or a camera, HUD or gameplay pack from Pack Studio already does this, or when a smaller idea would be better. Recommend, then let them choose.
- If they say "just build it", stop asking: write the plan with your assumptions marked.

## 2. Agree the plan

Set up the tools (below), then read `ec-feature docs design` and `ec-feature docs reference`. Check the idea against what a feature cannot do (`ec-feature docs porting`). Find the real moments in their own game files (`ec-feature docs game-map` says which to open first); never guess a name.

Write the design brief as `DESIGN.md` in the feature folder and show a short version: what the player sees, when, the smallest version, settings, what is left out, what it needs permission for, and what is still a guess. **Get a clear yes.** When the plan changes later, change the brief and say so.

## 3. Build it

Follow the feature folder's own `AGENTS.md`: it has the workflow, the capabilities and the hard rules. Build the smallest version first and get it played before adding more.

Run check, test and build from the feature folder. Report what passed, whether hooks were checked against real game files, and where the pack was written. Keep `game/` local. Tests passing is not proof that it works in the game: say which parts nobody has seen in a match yet.

To try it, use the app's Developer mode and `ec-feature dev`. Let the creator confirm import and installation. Give one short offline test with one visible result to look for, and how to turn the feature off. Avoid direct game archive edits. After they played, compare what they saw with the brief before adding anything.

## When the SDK cannot do it

Never plan a workaround round a rule. Say which part can be built today, then offer to ask for the rest: a **capability request** (the SDK needs something new) or an **idea** (it should do or explain something better). `AGENTS.md` has the headings and commands. Check for an open one first, show the creator the exact text, and send it only after their yes, because it is public. No game files, game code or personal details.

## Set up the tools

Keep SDK files, feature projects and extracted game data in separate folders.

Look for an existing `ec-feature` command or a trusted SDK checkout containing `bin/ec-feature.js`, and check its version. If the creator wants the SDK installed and has no copy, have them download the newest `extracover-sdk-<version>-windows.zip` from https://github.com/officialasit/extracover-sdk/releases and unzip it into a folder of its own that can stay: LuaJIT is inside, and nothing else brings it (a clone of the repository does not). The README's "Quick start" puts that folder on `PATH`. If access is unavailable, ask for the official SDK archive or an existing checkout. Leave existing projects intact.

Use `ec-feature` on PATH or run node with the absolute path to `bin/ec-feature.js`. Run `doctor` in the project folder and report the SDK, LuaJIT, app and game versions it finds; `ec-feature docs troubleshooting` explains what is missing. The CLI needs Node 18 or newer. Use LuaJIT 2.1.0-beta3 to match the game.

Offline authoring and in-game installation are different things. A missing app, or an older release without the feature host, still allows local tests with LuaJIT. Point `EC_APP` at a compatible beta for in-game work. Finding the extraction tools does not prove that the app can run features.

For an existing feature, read its `AGENTS.md`, `DESIGN.md`, `feature.json` and `hooks.json`, and keep the creator's instructions. If `AGENTS.md` is missing, run `ec-feature agents` in the feature folder.

For a new one, read `ec-feature docs examples` and choose the closest example or the default template. Run `ec-feature init <id>` in the parent folder, with `--from <example>` to start from an example, or `--hooks` to start from a game function (its names are placeholders: replace them).

Ask before submitting a signing request or publishing anything.
