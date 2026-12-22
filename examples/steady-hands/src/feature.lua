-- Steady Hands: changing what the game does, with prefix and postfix hooks.
--
-- When you take a catch, the game sizes the catching circle from the fielding
-- difficulty times getCatchingHudScale(player) in game/skills/perkhelper.lua:
-- 1 for most fielders, more with the Safe Hands perk. A bigger circle is an
-- easier catch. This feature hooks that one function.
--
-- prefix(name, ...) runs before the game function with its arguments:
--   return nothing          -> the game function runs as called
--   return "args", ...      -> it runs with these arguments instead
--   return "skip", ...      -> it does not run; the call returns these
-- postfix(name, results, ...) runs after it; results is a copy (results.n):
--   return nothing          -> its results stand
--   return "replace", ...   -> the call returns these instead
-- Anything else, or an error, and the game behaves exactly as without the
-- feature. Offline matches only (no "runsIn"): it changes play.
--
-- Required Notice: Copyright 2026 Asit Joshi (Extra Cover SDK)
-- Licence: https://polyformproject.org/licenses/shield/1.0.0 (SDK code only: what you write is yours)

---@type ExtraCoverFeature
local M = {}

local settings

---@param ctx ExtraCoverContext
function M.setup(ctx) settings = ctx.settings end

local function bigger()
	local b = tonumber(settings.bigger) or 0
	if b < 0 then return 0 end
	if b > 1 then return 1 end
	return b
end

-- Before: with "everyone" on, skip the game's own function (and so the perk)
-- and answer the plain circle, made bigger.
function M.prefix(name)
	if name ~= "circle" or settings.everyone ~= true then return end
	return "skip", 1 + bigger()
end

-- After: make the game's answer bigger. Not when the prefix already answered.
function M.postfix(name, results)
	if name ~= "circle" or settings.everyone == true then return end
	local scale = results[1]
	if type(scale) ~= "number" or scale <= 0 then return end  -- not what we expect: leave it
	if bigger() == 0 then return end
	return "replace", scale * (1 + bigger())
end

return M
