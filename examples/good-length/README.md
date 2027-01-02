# Good Length (example)

Shows: **your own 3D model on the pitch** (`models` with `"on": "pitch"`), with
**no code**.

- `data/lines.glb` is four flat strips, made by `make-model.js`. Yours can come
  from Blender: **glTF Binary (.glb)**, in metres, Y up.
- X is across the pitch and Z runs along it. 0 is the middle, and each middle
  stump is 10.06 m from it, so a line 6 m from the stumps is at Z = 4.06.
- Keep it flat: within 2 cm of Y = 0.
- `"matches": "limited-overs"` leaves it out of Tests and other matches without
  those creases.
- `hooks.json` names the game file of the pitch, with no hooks, and `src/feature.lua` is
  `return {}`. A feature of pitch lines alone needs no more.

For a model that stands in a scene, such as a stage or a coin, leave out `on`
and answer a hook with `ctx.models.path(name)`. The steps are in
[Your own 3D models](../../docs/FORMAT.md#your-own-3d-models).

It needs the next Extra Cover. `ec-feature check examples/good-length`.
