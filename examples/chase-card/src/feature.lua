-- Chase Card: the score and what a chase needs, after each over and wicket.
--
--   moments   when to show it ("over", "wicket")
--   match     the score, the target and the batters, as the score bar reads them
--   overlay   draw(canvas, dt), every frame of a match
--   menu      the same settings in the game's own pause menu
-- It only shows numbers, so "runsIn": "anywhere". Any value of the match can be
-- nil (a match with no over limit, a game update): a line without its numbers
-- is left out.
--
-- Required Notice: Copyright 2026 Asit Joshi (Extra Cover SDK)
-- Licence: https://polyformproject.org/licenses/shield/1.0.0 (SDK code only: what you write is yours)

---@type ExtraCoverFeature
local M = {}

local ctx
local left = 0                  -- seconds the card stays

---@param c ExtraCoverContext
function M.setup(c) ctx = c end
function M.reset() left = 0 end

-- a change in the pause menu: show the card at once, so the player sees it
function M.onSettings() left = ctx.settings.show and ctx.settings.seconds or 0 end

function M.onMoment()
	if ctx.settings.show then left = ctx.settings.seconds end
end

local function overs(m) return m.overs and m.overs .. "." .. (m.balls or 0) end

-- The card's lines, from a match as ctx.match.get() gives it.
function M.lines(m)
	local out = { { (m.battingTeam or "") .. "  " .. (m.runs or 0) .. "/" .. (m.wickets or 0), "large" } }
	local per = m.ballsPerOver or 6
	local bowled = m.overs and m.overs * per + (m.balls or 0)
	local rate = bowled and bowled > 0 and (m.runs or 0) * per / bowled
	local still = m.maxOvers and bowled and m.maxOvers * per - bowled
	local text = overs(m) and "OVERS " .. overs(m) or ""
	if rate then text = text .. string.format("   RUN RATE %.2f", rate) end
	out[#out + 1] = { text, "small" }
	if m.target then
		local need = m.target - (m.runs or 0)
		if need > 0 then
			local line = "NEED " .. need
			if still and still > 0 then line = line .. " FROM " .. still .. string.format("   AT %.2f AN OVER", need * per / still) end
			out[#out + 1] = { line, "small", true }
		end
	elseif rate and still and still > 0 then
		out[#out + 1] = { "ON COURSE FOR " .. math.floor((m.runs or 0) + rate * still / per + 0.5), "small", true }
	end
	for _, b in ipairs{ m.striker or false, m.nonStriker or false } do
		if b and b.name then out[#out + 1] = { b.name .. "  " .. (b.runs or 0) .. " (" .. (b.balls or 0) .. ")", "small" } end
	end
	return out
end

local WIDE, PAD = 480, 18
local HIGH = { small = 34, large = 54 }

function M.draw(canvas, dt)
	if left <= 0 then return end
	left = left - dt
	local m = ctx.match.get()
	if not m then return end
	local a = math.min(1, math.max(0, left / 0.4))       -- fades over its last moments
	local lines = M.lines(m)
	local tall = PAD * 2
	for _, l in ipairs(lines) do tall = tall + HIGH[l[2]] end
	local x, y = ctx.settings.side == "Right" and 1920 - 40 - WIDE or 40, 40
	canvas.box(x, y, WIDE, tall, { 0.02, 0.04, 0.09, 0.86 * a })
	canvas.box(x, y, 6, tall, ctx.util.colour(ctx.settings.accent, a))
	y = y + PAD
	for _, l in ipairs(lines) do
		local colour = l[3] and ctx.util.colour(ctx.settings.accent, a) or { 1, 1, 1, a }
		canvas.text(x + 26, y, l[1], { size = l[2], width = WIDE - 40, colour = colour })
		y = y + HIGH[l[2]]
	end
end

return M
