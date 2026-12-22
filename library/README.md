# The library

Small, reviewed Lua modules for common jobs, so every feature does not write
its own. Copy one into your feature with:

```
ec-feature add <module>        # ec-feature add --list says what there is
```

It lands in `src/<module>.lua`, and your code loads it with `use("<module>")`.
From then on it is part of **your** feature's source: it travels in your pack,
your tests run with it, and the signing review reads it with the rest. Extra
Cover needs nothing new to run it. How to use each module is at the top of its
file. You may change it and publish it in your feature. It stays Extra Cover's code
under the [SDK's licence](../README.md#licence), so keep its two notice lines.

| Module | For |
|---|---|
| `timers` | Something after a delay, or every few seconds, on the game's time (`dt`) |
| `saved` | Saved values with a version, so a new release can convert an older one's data (`ctx.store`) |
| `bus` | Messages between the parts of one large feature |
| `ui` | Short messages, a four-way wheel for a stick, and eased movement, drawn on the overlay (`examples/quick-wheel`) |

`ec-feature add <module>` again replaces your copy with the SDK's current one.
`check` notes a copy that differs from the library's (you changed it, or the
SDK has a newer one). You may change a copy: `add` will not
overwrite a file you wrote yourself, only a copy it made.

## Adding a module

Pull requests for new modules are welcome. A module:

- does one job that several features need, and is generic: no game file
  names, game functions, decompiled code or game data in it;
- keeps the feature code rules (`ec-feature check` passes on a feature that
  uses it) and uses no capability by itself: if it needs one (`ctx.store`,
  `ctx.files`), the feature passes it in;
- starts with a comment: `-- <name>: <what it is for>.`, then how to use it;
- has tests in `library/test/<name>_test.lua`, run inside a feature whose
  `src/feature.lua` is `return { lib = use("<name>") }` (see the existing
  ones; `npm test` runs them);
- stays small and readable: every feature that copies it puts it in front of
  the signing review again.
