# Instructions for coding agents

You are helping someone build an Extra Cover feature with this SDK. Read
`README.md` and `docs/FORMAT.md` first; they are the rules.

## Workflow

1. `ec-feature init <id>` (or work in the existing feature folder).
2. Ask the person which game file and functions the feature should run from,
   or read them from game files they give you. Put them in `hooks.json`, with
   an anchor line copied exactly from that file and its exact count.
3. Write `src/feature.lua` against the module interface. Write tests in
   `test/*_test.lua` that stand in for the game with plain tables.
4. Loop until clean: `ec-feature check`, then `ec-feature test`.
5. `ec-feature build`, and tell the person to try the pack in Extra Cover's
   developer mode, then to report what they saw.

## Hard rules

- Never use `io`, `os`, `ffi`, `debug`, `require`, `package`, `load*`,
  `dofile`, `getfenv`, `setfenv`, `_G`, `rawset` or `collectgarbage`, and never
  try to work around their absence (no reaching them through game tables).
  Log with `ctx.log`.
- Never change the game's own tables or functions, and never write game files.
  The feature reacts to the calls it gets.
- Keep match state in the module's own tables, cleared in `reset()`. Never keep
  a game object after its match.
- One file, plain Lua text: no `#` first line, no byte 27 (write `"\27"`).
- Never invent hook targets: they must exist exactly once in the real game file.
- Don't edit the SDK itself to make a check pass; fix the feature.
- Don't ask the person to turn on developer mode for a pack you did not build
  from their own folder.

## Done means

`ec-feature check` and `ec-feature test` pass, the tests cover the feature's
behaviour (not just that it loads), and the person has the built `.c26pack`
with instructions to try it in developer mode.
