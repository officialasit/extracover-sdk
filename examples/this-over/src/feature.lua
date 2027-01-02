-- This Over: your own pictures by name ("textures"), and your own sound at a
-- volume ("soundVolume").
--
-- canvas.image("four", ...) draws data/four.png: nothing to load, wait for or
-- free.
-- Use ctx.data.image and ctx.pictures (the fifty-badge example) only when your
-- code makes or changes the pixels.
--
-- Required Notice: Copyright 2026 Asit Joshi (Extra Cover SDK)
-- Licence: https://polyformproject.org/licenses/shield/1.0.0 (SDK code only: what you write is yours)

---@type ExtraCoverFeature
local M = {}

local ctx
local balls, done, left = {}, false, 0    -- this over's pictures, whether it is over, seconds to show

---@param c ExtraCoverContext
function M.setup(c) ctx = c end

function M.reset() balls, done, left = {}, false, 0 end

-- Each ball starts as a plain one, and becomes a four, six or wicket if it is
-- one. Nothing depends on which of a ball's moments the game tells first.
function M.onMoment(name, info)
	if name == "over" then done = true return end
	if name == "ball" then
		if done then balls, done = {}, false end
		balls[#balls + 1] = "ball"
	elseif #balls == 0 then
		return                                  -- switched on in the middle of a ball
	elseif name == "wicket" then
		balls[#balls] = "wicket"
	elseif name == "boundary" then
		balls[#balls] = info.six and "six" or "four"
		-- not over another feature's sound, and 0.1 to 1 as the player chose
		if not ctx.sound.anyPlaying() then ctx.sound.play("bell", { volume = ctx.settings.volume }) end
	end
	left = ctx.settings.seconds
end

local SIZE, GAP, X, Y, MOST = 56, 10, 1880, 60, 10

function M.draw(canvas, dt)
	if left <= 0 then return end
	left = left - dt
	-- the last ones, when wides and no-balls make the over a long one
	local first = math.max(1, #balls - MOST + 1)
	local n = #balls - first + 1
	local x = X - n * (SIZE + GAP) - GAP
	canvas.box(x, Y, n * (SIZE + GAP) + GAP, SIZE + 2 * GAP, { 0.02, 0.04, 0.09, 0.85 })
	for i = first, #balls do
		canvas.image(balls[i], x + GAP + (i - first) * (SIZE + GAP), Y + GAP, SIZE, SIZE)
	end
end

return M
