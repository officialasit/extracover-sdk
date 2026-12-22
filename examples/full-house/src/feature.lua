-- Full House: values in one of the game's own data files ("tune").
--
-- hooks.json does the work: CrowdDensityValues is how full the stands are, and
-- the game leaves some at 0.7 or 0.9. Extra Cover sets the listed values each
-- time the game loads that file. There is no code for it to run, so all this
-- file does is say in the log that it is on.
--
-- Tuned values count in every mode, online included, so only files about how
-- the game looks can be tuned, never how it plays.
--
-- Required Notice: Copyright 2026 Asit Joshi (Extra Cover SDK)
-- Licence: https://polyformproject.org/licenses/shield/1.0.0 (SDK code only: what you write is yours)

---@type ExtraCoverFeature
local M = {}

local ctx

---@param c ExtraCoverContext
function M.setup(c) ctx = c end

function M.onMoment(name)
	if name == "innings" then ctx.log("full stands are on") end
end

return M
