# Changing a game screen

Cricket 26's screens are XAML files drawn by NoesisGUI. Each one shows the data
of a **view model**: a class in the game's Lua whose properties the XAML binds
(`Text="{Binding Location}"`). A feature can change a screen in two ways:

| You want to | You need | Example |
|---|---|---|
| Restyle or move what is there: colours, sizes, places | `ui.json` only, no Lua | [pitch-report-accent](../examples/pitch-report-accent/) |
| Show something of your own on it | `props` (a new property), a hook that sets it, and `ui.json` to bind it | [intro-tagline](../examples/intro-tagline/), [pitch-wind-note](../examples/pitch-wind-note/) |

This page walks through the second, building
[examples/intro-tagline](../examples/intro-tagline/): a line of the player's
own under the pre-match introduction. The rules for each file are in
[FORMAT.md](FORMAT.md) ("Showing your values in the game's UI" and "ui.json").

## 1. Get your game's files

```
ec-feature game pull
```

This fills `game/lua` (the game's Lua, decompiled) and `game/xaml` (its
screens) from your own game, through Extra Cover. They stay on your PC:
`game/` is never committed.

## 2. Find the screen and its view model

```
ec-feature screens
```

lists every screen the game opens and the view model it gets:

```
  views/hud/prematchhud.xaml        NVMPreMatchHud
  views/hud/hud.xaml                CNVMHUD (built into the game)
  ...
```

A view model **built into the game** lives in the game's own code, not its
Lua: you can restyle its screen with `ui.json`, but you cannot add a property
to it. The in-match score HUD is one. To show your own values during play,
draw them with the overlay instead (`"overlay": true`, see
[corner-tally](../examples/corner-tally/)).

Then look at one screen:

```
ec-feature screens prematchhud
```

It shows the view model's properties, with types and nested view models,
and, from the XAML, the controls the screen is made of and the view model
each one is given:

```
View model: NVMPreMatchHud
    MatchIntro  NVMPreMatchIntro
      HomeTeam  NVMTeam
      Location  text
      IsVisible  true/false
      ...
Made of these controls (their view model, where it can be told):
  views/hud/pamatchintroductioncontrol.xaml  NVMPreMatchIntro  from {Binding MatchIntro}
  ...
```

So the introduction is a control with `NVMPreMatchIntro` as its data. That is
the class to add a property to. `ec-feature screens NVMPreMatchIntro` shows
it on its own, with a ready `props` line.

## 3. Add a property

In `hooks.json`:

```json
"props": [
  { "file": "app/noesis/hud/nvm_prematchhud.lua", "class": "NVMPreMatchIntro", "add": { "EcTagline": "string" } }
]
```

Your names start with `Ec` and a capital letter, so they never clash with the
game's. The property starts empty.

## 4. Find when to set it

Set your property when the game fills the view model in. The view model's own
functions are the best place to hook: they run when its data changes, and get
the view model as `self`.

```
ec-feature find NVMPreMatchIntro.populate
```

prints where it is defined and the `target` to hook. An event hook after it:

```json
"anchors": [{ "line": "function NVMPreMatchIntro.populate(", "count": 1 }],
"hooks": [
  { "target": "NVMPreMatchIntro.populate", "when": "after", "call": "event", "event": "introFilled" }
]
```

`onEvent("introFilled", self, ...)` then gets the view model and the
function's other arguments. Read the function in `game/lua` to see what they
are (here: the two teams and the match details).

## 5. Set it

```lua
function M.onEvent(name, vm, _, home, away, info)
	if name ~= "introFilled" then return end
	ui.set(vm, "EcTagline", "Live from " .. ground(info))
end
```

`ctx.ui.set` sets only your own properties, converts the value to the
property's type, and the screen updates as it does for the game's own.

## 6. Bind it in the screen

Copy `game/xaml/views/hud/prematchhud.xaml` to `game/mine/prematchhud.xaml`,
edit the copy, and let `ui-diff` write the edits into `ui.json`:

```
ec-feature ui-diff views/hud/prematchhud.xaml game/xaml/views/hud/prematchhud.xaml game/mine/prematchhud.xaml
```

Things to get right in the XAML:

- **Where the data is.** A binding reads the data of the element it is on.
  Inside the introduction control the data is `NVMPreMatchIntro`; on the
  pre-match screen itself it is `NVMPreMatchHud`. Either bind the full path
  (`{Binding MatchIntro.EcTagline}`) or give your element the data you want,
  as the game does for its controls:
  `<TextBlock DataContext="{Binding MatchIntro}" Text="{Binding EcTagline}" />`.
- **Showing it only when the game shows its own.** Bind to the game's own
  flag rather than keeping your own: a style with a `DataTrigger` on
  `IsVisible` (see the example's `ui.json`).
- **Sharing the screen.** Add next to a named element (`before` or `after`)
  rather than replacing a block, and keep each `find` short. Score HUD packs
  and other features may change the same file.

## 7. Check, test, try

```
ec-feature check      # the edits fit your game's XAML; bindings that name nothing are noted
ec-feature test       # f.viewModel("NVMPreMatchIntro") makes a pretend view model
ec-feature dev        # build, install in developer mode, watch the log
```

`check` notes a binding your edits add that names nothing on the screen's view
model (or your `props`), with a near name when there is one: in the game, such
a binding shows nothing, with no error.

Live reload (`ec-feature dev`) takes changes to `src/` without restarting the
game. A change to `ui.json` or `hooks.json` needs a new build: run
`ec-feature dev` again.

## When it shows nothing

- The binding names nothing: run `check` (it says so), or `ec-feature screens
  <screen> --all` to see every binding and what it reads.
- The data is somewhere else: the element sits inside a list template or a
  style, where the data is a list item. Move it out, or bind with a full path
  from an element outside.
- Your hook never runs: `ec-feature log` shows the feature's log. Add
  `ctx.log` in `onEvent` to see the call.
- The value is set before the screen exists: set it again when the view model
  is filled in (the hook above), not once at `setup`.
