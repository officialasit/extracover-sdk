# Face Off (example)

Shows: **3D portraits of the players in the match** (`portraits`,
`ctx.portraits.get`) with who is on strike and who bowls (`players`).

- The game draws each portrait from the player's own model, in this match's
  kit. Created players and edited faces look as they do in play.
- `ctx.players.find("striker")` gives the player's `id`, and
  `ctx.portraits.get(id)` takes the same one.
- A portrait takes about half a second. Until its `state` is `"ready"`, and
  for a player whose portrait cannot be made, a plain panel shows.
- Nothing is kept from one match to the next. The next match gives its players
  the same ids again, so a portrait you kept would show the wrong person.
- `portraits` needs `pictures`, and drawing them needs `overlay` and `overlayImages`.

It needs the next Extra Cover. More in
[Portraits of the players](../../docs/FORMAT.md#portraits-of-the-players).

`ec-feature check examples/face-off`, `ec-feature test examples/face-off`.
