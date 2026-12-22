-- Over Pace: one feature over two game files ("alsoFiles" in hooks.json).
--
-- rules/overs/overcompleted_rulestate.lua: the game enters this rule state
-- when an over is complete ("overEnd"). sim/hud/mainscore_hud.lua: the score
-- bar is set up for each match ("matchStart", with a reset) and updates every
-- frame, which gives the passing time. Both files share ONE copy of this
-- module: the same tables, one setup(), one settings table, one log.
--
-- Required Notice: Copyright 2026 Asit Joshi (Extra Cover SDK)
-- Licence: https://polyformproject.org/licenses/shield/1.0.0 (SDK code only: what you write is yours)

---@type ExtraCoverFeature
local M = {}

local settings, log
local match = { overs = 0, clock = 0, started = 0, times = {} }

---@param ctx ExtraCoverContext
function M.setup(ctx) settings, log = ctx.settings, ctx.log end

function M.reset() match = { overs = 0, clock = 0, started = 0, times = {} } end

function M.update(dt)
	if type(dt) == "number" and dt > 0 then match.clock = match.clock + dt end
end

function M.onHook(name)
	if name ~= "overEnd" then return end
	local took = match.clock - match.started
	match.overs = match.overs + 1
	match.times[#match.times + 1] = took
	match.started = match.clock
	local slow = tonumber(settings.slowOver) or 240
	if took > slow then log(string.format("over %d took %.0f s", match.overs, took)) end
end

-- For the tests.
function M.overTimes() return match.times end

return M
