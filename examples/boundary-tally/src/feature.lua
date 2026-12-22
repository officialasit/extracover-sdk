-- Boundary Tally: an events-only feature with saved data and a setting.
--
-- hooks.json names no hooks, only game events: Extra Cover subscribes to them
-- for every match and calls onGameEvent(name, event, ...). It also calls
-- reset() at the start of each match. Only the event's NAME is read here, so
-- nothing depends on the event's fields, and nothing from the game is kept.
--
-- "runsIn": "anywhere" because it only counts: it cannot change play.
--
-- Required Notice: Copyright 2026 Asit Joshi (Extra Cover SDK)
-- Licence: https://polyformproject.org/licenses/shield/1.0.0 (SDK code only: what you write is yours)

---@type ExtraCoverFeature
local M = {}

local settings, log, store
local match = { boundaries = 0, wickets = 0 }

---@param ctx ExtraCoverContext
function M.setup(ctx)
	settings, log, store = ctx.settings, ctx.log, ctx.store
end

-- A number read back from the store, or 0: the file is the player's and could
-- hold anything, so check the type.
local function stored(key)
	local v = store.get(key)
	if type(v) == "number" and v >= 0 then return v end
	return 0
end

function M.reset()
	-- the end of the last match (if it had any play) goes in the log
	if settings.logEachMatch and (match.boundaries > 0 or match.wickets > 0) then
		log(string.format("match: %d boundaries, %d wickets (lifetime %d / %d)",
			match.boundaries, match.wickets, stored("boundaries"), stored("wickets")))
	end
	match = { boundaries = 0, wickets = 0 }
end

function M.onGameEvent(name)
	if name == "BoundaryCrossEvent" then
		match.boundaries = match.boundaries + 1
		store.set("boundaries", stored("boundaries") + 1)
	elseif name == "FallOfWicketEvent" then
		match.wickets = match.wickets + 1
		store.set("wickets", stored("wickets") + 1)
	end
	store.save()   -- at most every 2 s; Extra Cover also saves at each new match
end

-- For the tests.
function M.matchTotals() return match end

return M
