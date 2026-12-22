-- Pitch Tips: modules, data files and a folder of the feature's own.
--
-- src/tips.lua is a module (loaded with use). data/tips.txt comes with the
-- feature (ctx.data). If the player has put a tips.txt in the feature's own
-- folder (ctx.files; "files": true in feature.json), theirs wins. The tip
-- shows in the pitch report through a prop (hooks.json) and ui.json.
--
-- Required Notice: Copyright 2026 Asit Joshi (Extra Cover SDK)
-- Licence: https://polyformproject.org/licenses/shield/1.0.0 (SDK code only: what you write is yours)

local tips = use("tips")

---@type ExtraCoverFeature
local M = {}

local ctx

---@param c ExtraCoverContext
function M.setup(c) ctx = c end

-- The player's tips, else the ones the feature brings.
function M.table()
	local mine = ctx.files.read("tips.txt")
	if mine then
		local t = tips.parse(mine)
		if next(t) then return t end
	end
	return tips.parse(ctx.data.read("tips.txt"))
end

-- after setPitchCondition(self, ...): self is the pitch report's view model
function M.onHook(name, vm)
	if name ~= "pitchShown" then return end
	local band = tips.band(vm.Wind)
	ctx.ui.set(vm, "EcPitchTip", band and M.table()[band] or "")
end

return M
