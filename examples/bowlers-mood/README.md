# Bowler's Mood (example)

Shows: **the game's own player reactions** (`scenes`, `ctx.scene.afterBall`),
chosen by **match moments** (`onMoment(name, info)`).

- A play and a miss fires the bowler up, a four leaves them fed up, a six sends
  them storming off. The second boundary of an over brings the captain.
- Reactions are held back for a few balls (a slider), because one after every
  ball is tiring. Think about how often yours appears: it is the first thing
  the signing review asks.
- After a wicket, an appeal or a review the game shows its own scene. The
  feature takes its request back then (`ctx.scene.cancel`), so it does not turn
  up two balls late.
- No hooks of its own: `hooks` is empty, and `file` is the game file match
  moments come from.

`ec-feature check examples/bowlers-mood` and `ec-feature test examples/bowlers-mood`.
