# New Head (example)

Shows: a player's own head (`heads`), with **no code**. The face is made up.

- `like` names the game's head it starts from. Its hair, caps and helmet come
  with it, fitted to the new shape.
- `data/captain.head` is the new shape: only how far each point moves, never
  the game's head.
- `look` sets the hair colour, in the game's own numbers.
- `wornBy` names who wears it. Nobody else's head changes.
- It shows in offline matches and menus, and in friendly online matches on your
  own screen only. Never in quick or ranked matches, leagues or Pro Team.
- `hooks.json` names the game file of the players' looks, with no hooks, and
  `src/feature.lua` is `return {}`. A feature of heads alone needs no more.

To see it, make a player called Sam Example in the game's Academy. Or put your
own player's name in `wornBy`. Then play an offline match: the menus and the
player editor keep the old head.

Made your own way: save a head from Extra Cover, sculpt a copy, then run
`ec-feature head shape cupid_9564.glb edited.glb data/captain.head`. The steps are in
[Heads for players](../../docs/FORMAT.md#heads-for-players). Add `colour` for
your own skin picture. Up to 4 heads fit in one feature.

Use only a face you may share: your own, or one you have permission for.

`ec-feature check examples/new-head`.
