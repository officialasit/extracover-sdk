-- Steady Hands: changing what the game does, with prefix and postfix hooks.
--
-- The game file and function are PLACEHOLDERS (ExampleCatching.chance(self,
-- difficulty) returning a chance from 0 to 1): find a real one in your own
-- game files (docs/FINDING_HOOKS.md).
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

---@type ExtraCoverFeature
local M = {}

local settings

---@param ctx ExtraCoverContext
function M.setup(ctx) settings = ctx.settings end

-- Before: ease the difficulty the game is about to judge. self comes first
-- because the game calls it as a method (ExampleCatching:chance(difficulty)).
function M.prefix(name, self, difficulty)
	if name ~= "chance" or type(difficulty) ~= "number" then return end
	if settings.help <= 0 then return end
	return "args", self, difficulty * (1 - settings.help)
end

-- After: never let the result drop below a small floor, and keep it a chance.
function M.postfix(name, results)
	if name ~= "chance" then return end
	local p = results[1]
	if type(p) ~= "number" then return end
	if p < settings.floor then return "replace", settings.floor end
	if p > 1 then return "replace", 1 end
end

return M
