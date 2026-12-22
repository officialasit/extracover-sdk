---
name: extracover-sdk
description: Set up or troubleshoot the Extra Cover SDK for Cricket 26 Lua features. Use when a creator wants to install ec-feature, start a feature project, check the desktop app, or prepare a first .c26pack.
---

# Extra Cover SDK

Work in the creator's workspace. Keep SDK files, feature projects and extracted game data separate.

## Find the tools

Look for an existing ec-feature command or a trusted SDK checkout containing bin/ec-feature.js. Check the version. If the creator wants the SDK installed and has no copy, clone https://github.com/officialasit/extracover-sdk.git into a new sibling folder. If access is unavailable, ask for the official SDK archive or an existing checkout. Leave existing projects intact.

Use ec-feature on PATH or invoke node with the absolute path to bin/ec-feature.js. Run doctor in the project folder and report the SDK, LuaJIT, app and game versions it can identify. Use the SDK's own README and docs troubleshooting to resolve missing tools. The CLI needs Node 18 or newer. Use LuaJIT 2.1.0-beta3 for game parity.

Distinguish offline authoring from in-game installation. A missing app or a legacy release without the feature host still allows local tests with LuaJIT. Point EC_APP at a compatible installed beta for in-game work. Never claim that finding extraction tools alone proves feature support.

## Start or resume

For an existing feature, read its AGENTS.md, feature.json and hooks.json. Preserve the creator's instructions. If instructions are missing, use ec-feature agents in the feature folder.

For a new feature, read ec-feature docs examples and choose the closest example or the default template. Run ec-feature init <id> in the parent folder, optionally with --from <example>, or --hooks to start from a game function (its names are placeholders: replace them). Enter the new folder and read AGENTS.md before changing code. Use ec-feature docs design and docs reference for the installed SDK's rules.

Run check, test and build from the feature folder. Report what passed, whether hooks were checked against real game files and where the pack was written. Keep game/ local. Never infer gameplay success from passing mocks.

## Try it in a match

Use the app's Developer mode and the SDK's dev workflow only when the creator wants to test locally. Let the creator confirm import and installation. Avoid direct game archive edits. Give a short offline test with one expected visible result and a way to turn the feature off. Use log or trace for diagnosis. Ask before submitting a signing request or publishing anything.
