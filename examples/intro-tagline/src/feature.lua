-- Intro Tagline: a line of the player's own above the pre-match pitch report.
--
-- How the pieces fit (docs/CHANGING_SCREENS.md walks through finding them):
--   hooks.json "props"  adds a text property, EcTagline, to the view model the
--                       game gives the pitch report (NVMPitchCondition);
--   ui.json             adds a TextBlock to the pre-match screen, with the
--                       pitch report as its DataContext, bound to EcTagline and
--                       shown only while the game's own IsVisible is true;
--   this file           fills EcTagline in when the game fills the pitch
--                       report in (an event hook after its setPitchCondition).
--
-- Why the pitch report: offline matches show it at the coin toss. The game's
-- other pre-match card (NVMPreMatchIntro) is filled in at every match but
-- shown only online, so a line there is never seen offline.
--
-- The file, class, function and XAML anchor are the game's own (Cricket 26).
--
-- Required Notice: Copyright 2026 Asit Joshi (Extra Cover SDK)
-- Licence: https://polyformproject.org/licenses/shield/1.0.0 (SDK code only: what you write is yours)

---@type ExtraCoverFeature
local M = {}

local ui, settings, log

---@param ctx ExtraCoverContext
function M.setup(ctx) ui, settings, log = ctx.ui, ctx.settings, ctx.log end

-- The ground's name from the ground details the game passed in.
local function groundName(groundInfo)
	local ok, g = pcall(function() return groundInfo.groundDisplayName end)
	if ok and type(g) == "string" and g ~= "" then return g end
	return nil
end

-- The line: the player's words, then the ground or nothing.
-- A name the game did not give is left out; extra spaces are closed up.
function M.line(words, follow, ground)
	if type(words) ~= "string" or words == "" then return "" end
	local tail = follow == "ground" and ground or ""
	return ((words .. " " .. tail):gsub("%s+", " "):gsub("^ ", ""):gsub(" $", ""))
end

-- after NVMPitchCondition.setPitchCondition(self, engine, groundInfo, weatherForecast)
function M.onHook(name, vm, _, groundInfo)
	if name ~= "pitchReportFilled" then return end
	local ok, why = ui.set(vm, "EcTagline", M.line(settings.tagline, settings.follow, groundName(groundInfo)))
	if not ok then log("could not set the tagline: " .. tostring(why)) end
end

return M
