-- Corner Tally: drawing on screen ("overlay": true) from game events.
--
-- draw(canvas, dt) is called every frame of a match. canvas.box and
-- canvas.text draw in 1920 x 1080 screen pixels, (0, 0) at the top left;
-- colours are { r, g, b, a } from 0 to 1. Draw only what this frame needs:
-- anything not drawn this frame disappears. Never keep canvas.
--
-- No hooks: the file is the one Extra Cover draws from, and the events come
-- with every match. It only shows numbers, so "runsIn": "anywhere".
--
-- Required Notice: Copyright 2026 Asit Joshi (Extra Cover SDK)
-- Licence: https://polyformproject.org/licenses/shield/1.0.0 (SDK code only: what you write is yours)

---@type ExtraCoverFeature
local M = {}

local settings
local match = { boundaries = 0, wickets = 0, shown = 0 }

---@param ctx ExtraCoverContext
function M.setup(ctx) settings = ctx.settings end

function M.reset() match = { boundaries = 0, wickets = 0, shown = 0 } end

function M.onGameEvent(name)
	if name == "BoundaryCrossEvent" then match.boundaries = match.boundaries + 1
	elseif name == "FallOfWicketEvent" then match.wickets = match.wickets + 1
	else return end
	match.shown = settings.seconds
end

local NAVY, GOLD, WHITE = { 0.02, 0.04, 0.09 }, { 1, 0.78, 0.25 }, { 1, 1, 1 }

function M.draw(canvas, dt)
	if match.shown <= 0 then return end
	match.shown = match.shown - dt
	-- fade out over the last half second
	local a = math.min(1, match.shown / 0.5)
	if a <= 0 then return end
	canvas.box(40, 40, 330, 52, { NAVY[1], NAVY[2], NAVY[3], 0.85 * a })
	canvas.box(40, 40, 6, 52, { GOLD[1], GOLD[2], GOLD[3], a })
	canvas.text(62, 47, "BOUNDARIES " .. match.boundaries .. "   WICKETS " .. match.wickets,
		{ size = "small", width = 300, colour = { WHITE[1], WHITE[2], WHITE[3], a } })
end

-- For the tests.
function M.state() return match end

return M
