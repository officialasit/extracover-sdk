# Intro Tagline

Adds a broadcast-style line above the game's pre-match pitch report, in the
player's own words: by default **Live from** and the ground, or the words
alone. The line comes and goes with the pitch report, which offline matches
show at the coin toss.

It is the example that [Changing a game screen](../../docs/CHANGING_SCREENS.md)
walks through, step by step, from `ec-feature screens` to the game.

- **`hooks.json` `props`** adds a text property, `EcTagline`, to
  `NVMPitchCondition`, the view model the game gives the pitch report.
- **`hooks.json` `hooks`**: an event hook after
  `NVMPitchCondition.setPitchCondition`, the game's own function that fills
  the pitch report in. It gets the view model as `self`, then the engine, the
  ground details and the weather forecast.
- **`ui.json`** adds one `TextBlock` to `views/hud/prematchhud.xaml`, in the
  pitch report's row, just before the coin toss control. Its `DataContext` is
  the pitch report, so it binds `EcTagline` directly; a style based on the
  game's `Display_M` text style gives it the game's font, and shows it only
  while the game's own `IsVisible` is true.
- **`feature.json` `controls`**: a text box (the words) and a list (what follows
  them). A change made while the game runs is used at the next match.

The game file, class, function and XAML anchor are the game's own.

```
ec-feature check examples/intro-tagline
ec-feature test examples/intro-tagline
```

**Why not the introduction card?** The game also fills in a pre-match
introduction (`NVMPreMatchIntro`) at every match, but shows it only in online
matches. A line there is never seen offline, though the hook runs and the log
looks right. Check where the game calls `show()` before you pick a screen.

**Its place:** `Margin="0,0,0,185"` puts the line centred between the coin
toss's coin and the pitch report's header, as seen in game at 2560x1440
(2026-12-14; 150 overlapped the header). Move it with the `Margin` in
`ui.json`. Another pack that changes the same part of `prematchhud.xaml`
cannot be installed with this one (Extra Cover names it).
