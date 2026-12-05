# Boundary Tally (example)

Shows: **game events** (`hooks.json` `events`, `onGameEvent`), **saved data**
(`"store": true`, `ctx.store`) and a **setting players can change**
(`controls`).

- No hooks of its own: an events-only feature names
  `listeners/vibration/vibration_listener.lua` as its file with `"hooks": []`.
- It reads only each event's name, so it relies on nothing inside the event
  and keeps no game object.
- Saved values are checked when read back: a player can edit the file.

`ec-feature check examples/boundary-tally` and `ec-feature test examples/boundary-tally`.
