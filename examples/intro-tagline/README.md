# Intro Tagline

Adds a broadcast-style line under the game's pre-match introduction, in the
player's own words: by default **Live from** and the ground, or the two teams,
or the words alone. The line comes and goes with the introduction.

It is the example that [Changing a game screen](../../docs/CHANGING_SCREENS.md)
walks through, step by step, from `ec-feature screens` to the game.

- **`hooks.json` `props`** adds a text property, `EcTagline`, to
  `NVMPreMatchIntro`, the view model the game gives the introduction.
- **`hooks.json` `hooks`**: an event hook after `NVMPreMatchIntro.populate`,
  the game's own function that fills the introduction in. It gets the view
  model as `self`, then the two teams and the match details.
- **`ui.json`** adds one `TextBlock` to `views/hud/prematchhud.xaml`, right
  after the introduction control. Its `DataContext` is the introduction, so it
  binds `EcTagline` directly, and a style shows it only while the game's own
  `IsVisible` is true.
- **`feature.json` `controls`**: a text box (the words) and a list (what follows
  them). A change made while the game runs is used at the next match.

The game file, class, function and XAML anchor are the game's own.

```
ec-feature check examples/intro-tagline
ec-feature test examples/intro-tagline
```

**Before you rely on it:** the line's place (`Margin="0,0,0,120"`, centred at
the bottom) has not been seen in the game yet. Try it in developer mode and
move it with the `Margin` in `ui.json`. Another pack that changes the same
introduction line in `prematchhud.xaml` cannot be installed with this one
(Extra Cover names it).
