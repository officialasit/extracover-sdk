-- Pitch Wind Note: the Lua → XAML bridge and the game's own sounds.
--
-- hooks.json "props" adds a text property, EcWindNote, to the game's pitch
-- report view model (NVMPitchCondition). ui.json puts a TextBlock bound to it
-- in the pitch report's XAML. When the game fills in the report
-- (setPitchCondition), this feature reads the game's own Wind text, sets
-- EcWindNote, and the screen shows it. ctx.sound plays one of the game's own
-- sounds (a name the game does not know plays nothing).
--
-- The file, class, function and XAML anchor are the game's own (Cricket 26).
--
-- Required Notice: Copyright 2026 Asit Joshi (Extra Cover SDK)
-- Licence: https://polyformproject.org/licenses/shield/1.0.0 (SDK code only: what you write is yours)

---@type ExtraCoverFeature
local M = {}

local ui, sound

---@param ctx ExtraCoverContext
function M.setup(ctx) ui, sound = ctx.ui, ctx.sound end

-- "14km/h" → "Breezy"
function M.note(windText)
	local kmh = tonumber(tostring(windText or ""):match("^(%d+)"))
	if not kmh then return "" end
	if kmh < 8 then return "Still" end
	if kmh < 20 then return "Breezy" end
	return "Windy"
end

-- after setPitchCondition(self, ...): self is the pitch report's view model
function M.onHook(name, vm)
	if name ~= "pitchShown" then return end
	ui.set(vm, "EcWindNote", M.note(vm.Wind))
	sound.play("Select")
end

return M
