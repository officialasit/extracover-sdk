# Examples

Small, complete features. Each passes `ec-feature check` and
`ec-feature test` (the SDK's own tests run them), so they stay current.

| Example | Shows |
|---|---|
| [boundary-tally](boundary-tally/) | Game events (`events`, `onGameEvent`), saved data (`store`), a switch (`controls`) |
| [steady-hands](steady-hands/) | Changing what the game does (`prefix`, `postfix`), a slider (`controls`) |
| [over-pace](over-pace/) | One feature over two game files (`more`) |
| [corner-tally](corner-tally/) | Drawing on screen (`overlay`, `draw`) from game events |

Game file and function names in the examples are placeholders, except the
game event names, which the game really uses. Find real targets in your own
game files: [docs/FINDING_HOOKS.md](../docs/FINDING_HOOKS.md).

Copy one to start: `cp -r examples/steady-hands my-feature`, then change its
`id`.
