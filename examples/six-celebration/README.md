# Six Celebration (example)

Shows: **match moments that say what happened** (`onMoment(name, info)`),
**who is on the field** (`players`), **a camera shot** (`camera`) and **slow
motion** (`time`), working together.

- `info.six` on `boundary` says it was a six. The shot waits for `ballDead`,
  because Extra Cover allows a shot and slow motion only then.
- The camera is placed from the batter's own place and the way they face, so
  it works at both ends and on every ground.
- `shot` can answer `false` (a replay is on); the feature logs why and leaves
  the game alone.
- No hooks of its own: it names `sim/universe/universe.lua` with
  `"hooks": []`.

`ec-feature check examples/six-celebration` and `ec-feature test examples/six-celebration`.
