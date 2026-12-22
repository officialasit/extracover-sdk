-- {{name}}: an Extra Cover feature.
--
-- It works as it is: it says it is running on the first ball of a match, then
-- shows a line at every boundary and wicket. Change it from here.
--
-- Extra Cover calls these:
--   setup(ctx)        once, when the game loads the feature
--   reset()           before a new match: forget everything about the last one
--   onMoment(name, info)  at each match moment listed in hooks.json, with what happened
--   draw(canvas, dt)  every frame of a match ("overlay": true in feature.json)
-- ctx.settings holds feature.json's settings, as the player set them in Extra
-- Cover; ctx.log(text) writes to the feature's own log. io, os, ffi, debug,
-- require and load* are not available.
--
-- More: ec-feature docs reference, and ec-feature docs examples. To run from
-- one of the game's own functions instead, start with ec-feature init --hooks.
--
-- Required Notice: Copyright 2026 Asit Joshi (Extra Cover SDK)
-- Licence: https://polyformproject.org/licenses/shield/1.0.0 (SDK code only: what you write is yours)

---@type ExtraCoverFeature
local M = {}

local settings
local log
local match = {}   -- this match only; reset() clears it

---@param ctx ExtraCoverContext
function M.setup(ctx)
	settings = ctx.settings
	log = ctx.log
end

function M.reset()
	match = {}
end

local function show(text)
	match.text = text
	match.left = settings.seconds
	log(text)
end

function M.onMoment(name, info)
	if name == "ball" then
		if match.greeted then return end
		match.greeted = true
		show("{{name}} is running")
	elseif name == "boundary" then
		show(info.six and "SIX!" or "FOUR!")
	elseif name == "wicket" then
		show(info.batter and (info.batter .. " is out!") or "Wicket!")
	end
end

-- The screen is 1920 x 1080, (0, 0) at the top left; a colour is
-- { red, green, blue, alpha }, each 0 to 1. What is not drawn this frame is gone.
function M.draw(canvas, dt)
	if not match.left or match.left <= 0 then return end
	canvas.box(40, 40, 420, 52, { 0.02, 0.04, 0.09, 0.85 })
	canvas.text(62, 47, match.text, { size = "small", width = 380, colour = { 1, 1, 1, 1 } })
	match.left = match.left - dt
end

return M
