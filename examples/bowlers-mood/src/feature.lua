-- Bowler's Mood: the game's own player reactions, chosen by what happened.
--
--   moments   what the ball did: a miss, a four, a six, a wicket, the over's end
--   scenes    ctx.scene.afterBall(name): the reaction shown as this ball ends
--
-- A reaction after every ball would be tiring, so there are quiet balls between
-- them ("gap"). The game's own scenes come first: after a wicket, an appeal or a
-- review Extra Cover makes ours wait, so a wicket takes back what was asked.
--
-- Required Notice: Copyright 2026 Asit Joshi (Extra Cover SDK)
-- Licence: https://polyformproject.org/licenses/shield/1.0.0 (SDK code only: what you write is yours)

---@type ExtraCoverFeature
local M = {}

local ctx
local quiet = 99           -- balls since the last reaction
local hits = 0             -- boundaries this over
local asked = false        -- something was asked for this ball

---@param c ExtraCoverContext
function M.setup(c) ctx = c end
function M.reset() quiet, hits, asked = 99, 0, false end

-- always: a reaction worth breaking the quiet for
local function react(name, always)
	if not always and quiet < ctx.settings.gap then return end
	local ok, why = ctx.scene.afterBall(name)
	if ok then asked = true else ctx.log("no reaction: " .. tostring(why)) end
end

local on = {}

function on.ball()
	quiet = asked and 0 or quiet + 1
	asked = false
end

function on.shot(info)
	if info.contact == false then react("bowler-fired-up") end      -- past the edge
end

function on.boundary(info)
	hits = hits + 1
	if hits >= 2 then react("captain-gesture", info.six)            -- twice in an over: the captain steps in
	elseif info.six then react("bowler-storm-off", true)
	else react("bowler-fed-up") end
end

function on.wicket()
	ctx.scene.cancel()
	asked = false
end

function on.over() hits = 0 end

-- info's values can be nil (a game update), so each is compared, never used blind
function M.onMoment(name, info)
	if on[name] then on[name](info or {}) end
end

return M
