-- Over Pace: one feature over two game files ("more" in hooks.json).
--
-- The match file says when an over starts; the HUD file's update gives the
-- passing time. Both files share ONE copy of this module: the same tables,
-- one setup(), one settings table, one log. The file and function names are
-- PLACEHOLDERS: find real ones in your own game files.

---@type ExtraCoverFeature
local M = {}

local settings, log
local match = { overs = 0, clock = 0, started = nil, times = {} }

---@param ctx ExtraCoverContext
function M.setup(ctx) settings, log = ctx.settings, ctx.log end

function M.reset() match = { overs = 0, clock = 0, started = nil, times = {} } end

function M.update(dt)
	match.clock = match.clock + dt
end

function M.onEvent(name)
	if name ~= "overStart" then return end
	if match.started then
		local took = match.clock - match.started
		match.times[#match.times + 1] = took
		if took > settings.slowOver then log(string.format("over %d took %.0f s", match.overs, took)) end
	end
	match.overs = match.overs + 1
	match.started = match.clock
end

-- For the tests.
function M.overTimes() return match.times end

return M
