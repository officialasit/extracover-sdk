# Previewing what a feature draws

`ec-feature preview` shows what your feature's `draw(canvas, dt)` puts on
the screen, without starting the game. It runs your feature in the same
pretend game as `ec-feature test`, takes the frame it draws and paints it at
the game's 1920x1080 in a page, `preview/index.html`, with notes under each
picture. With `--shot` it also saves a PNG, using Edge or Chrome in the
background (nothing to install).

```
ec-feature preview                      # preview/index.html
ec-feature preview --shot preview.png   # and preview.png (one per scene: preview-1.png, ...)
ec-feature preview --background my-screenshot.png   # draw over a screenshot of the game
ec-feature preview --frames 30          # call draw 30 times first (for fades and movement)
ec-feature preview --trace first-match --at 40   # a match as it went, up to its 40th call
ec-feature preview --json               # the notes and counts as JSON, for coding agents
```

## Scenes

Most features draw only after something happens: a boundary, a key press,
a setting. Put those moments in `test/preview.lua`. Each `scene` sets the
feature up with the same helpers as your tests and returns it:

```lua
scene("after a boundary", function()
	local f = load_feature()
	f.gameEvent("BoundaryCrossEvent", {})
	return f
end)

scene("blue accent, mid-match", function()
	local f = load_feature{ settings = { accent = "#096DF1" } }
	f.setMatch{ innings = 1, overs = 2, balls = 4, runs = 9, wickets = 4 }
	f.press("l3")
	return f
end)
```

With no `test/preview.lua`, preview draws the feature as it loads (in a
match). `ec-feature test` ignores scenes.

## A match you played

`--trace <name>` plays `traces/<name>.trace` (saved by `ec-feature trace`
after a match in developer mode) and draws the feature as the match left
it: its settings, the events and the key presses, in order. `--at N` stops
after the first N calls (the setup counts as one), so you can step through
the match. A trace holds what the game passed to the feature, not what the
feature reads by itself: `ctx.match`, the store and time are the pretend
game's, as in tests.

## The notes

Under each picture, and in `--json`:
- a box, text or image partly off the 1920x1080 screen;
- text probably wider than its `width` (the game does not cut it: it runs
  on past the width);
- the caps reached (64 boxes, 32 texts, 16 images a frame): later calls draw
  nothing;
- errors while drawing, or nothing drawn at all.

## How close it is to the game

Measured against the game (SDK Checks' panel, 2026-12-13): places and sizes
are the game's, and text is within a few units of the game's width. What is
not the game's:
- **Fonts**: the game's overlay font is not shipped with the SDK; preview uses
  a similar system font at the size the game uses (about 0.6 of the row
  height for `small` and `medium`).
- **Game textures**: `canvas.image("Name", ...)` shows a labelled outline of
  its size. The SDK never reads the game's art. Pictures your feature makes
  (`ctx.pictures`) are drawn from their own pixels, up to 512x512.
- **The background** is a plain stand-in unless you pass `--background`.
- **Screen edits** (`ui.json`) are not previewed yet.

Use it to iterate; check the result in the game before you ship.

## For coding agents

Loop on `ec-feature preview --shot preview.png --json`: read the notes, look
at the PNG, change `src/` or `test/preview.lua`, run it again. The page also
sets `window.preview = { ready, findings }` for a browser you drive yourself.
`preview/` holds what your feature drew: it is in the template's `.gitignore`.
