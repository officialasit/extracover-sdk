-- Extra Reviews (example): a line hook.
--
-- getRemainingChallenges in rules/challenge/challengehelper.lua reads the
-- match type's reviews per innings into a local on one line, then takes away
-- the side's unsuccessful reviews and returns what is left. A hook on the
-- whole function comes too early (nothing read yet) or too late (only the
-- answer). The line hook runs right after that line with the local it set,
-- and answers "set" with the number the player chose.
---@type ExtraCoverFeature
--
-- Required Notice: Copyright 2026 Asit Joshi (Extra Cover SDK)
-- Licence: https://polyformproject.org/licenses/shield/1.0.0 (SDK code only: what you write is yours)
local M = {}
local reviews = 3

---@param ctx ExtraCoverContext
function M.setup(ctx)
	local n = tonumber(ctx.settings.reviews)
	if n then reviews = math.max(1, math.min(9, math.floor(n))) end
end

-- line(event, locals...): the locals come in the order hooks.json lists them.
-- Answer nothing to leave them as they are, or "set" and their new values.
function M.line(name, perInnings)
	if name ~= "reviews" or type(perInnings) ~= "number" then return end  -- check what you read
	if perInnings == reviews then return end
	return "set", reviews
end

return M
