# Full House (example)

Shows: **changing values in a game data file** (`tune` in `hooks.json`).

- `CrowdDensityValues` in `intermediatelua/visualconfig/crowd_density.lua` is
  how full the stands are: the game has most entries at 0.9 and one at 0.7. The
  example sets each of them to 1.
- A path is a name the file defines, then fields and `[index]`es:
  `CrowdDensityValues[18]`. `ec-feature check` proves each path is in your
  game's file, with a value of the same type, after `ec-feature game pull`.
- Tuned values count in every mode, online included. That is why only files
  about how the game looks can be tuned: `intermediatelua/visualconfig/`,
  `intermediatelua/lighting/` and `design/matchsettingstile_config.lua`.
- `tune` is **experimental**: look at it in your own game before you rely on it.
- A feature must run from somewhere, so this one also asks for the `innings`
  moment and writes a line to its log.

`ec-feature check examples/full-house` and `ec-feature test examples/full-house`.
