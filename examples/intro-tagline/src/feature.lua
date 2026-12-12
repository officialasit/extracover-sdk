-- Intro Tagline: a line of the player's own under the pre-match introduction.
--
-- How the pieces fit (docs/CHANGING_SCREENS.md walks through finding them):
--   hooks.json "props"  adds a text property, EcTagline, to the view model the
--                       game gives the introduction (NVMPreMatchIntro);
--   ui.json             adds a TextBlock to the pre-match screen, with the
--                       introduction as its DataContext, bound to EcTagline and
--                       shown only while the game's own IsVisible is true;
--   this file           fills EcTagline in when the game fills the
--                       introduction in (an event hook after its populate).
--
-- The file, class, function and XAML anchor are the game's own (Cricket 26).

---@type ExtraCoverFeature
local M = {}

local ui, settings

---@param ctx ExtraCoverContext
function M.setup(ctx) ui, settings = ctx.ui, ctx.settings end

-- A team's name from the game's team view model (FullName, else ShortName).
local function teamName(team)
	if type(team) ~= "table" and type(team) ~= "userdata" then return nil end
	local ok, name = pcall(function() return team.FullName or team.ShortName end)
	if ok and type(name) == "string" and name ~= "" then return name end
	return nil
end

-- The ground: from the match details the game passed in, else from the end
-- of the introduction's own Location text ("<match type> - <ground>").
local function groundName(info, location)
	local ok, g = pcall(function() return info.groundInfo.groundDisplayName end)
	if ok and type(g) == "string" and g ~= "" then return g end
	if type(location) == "string" then return location:match(" %- (.+)$") end
	return nil
end

-- The line: the player's words, then the ground, the teams or nothing.
-- A name the game did not give is left out; extra spaces are closed up.
function M.line(words, follow, names)
	if type(words) ~= "string" or words == "" then return "" end
	local tail = ""
	if follow == "ground" then tail = names.ground or ""
	elseif follow == "teams" and names.home and names.away then tail = names.home .. " v " .. names.away end
	return ((words .. " " .. tail):gsub("%s+", " "):gsub("^ ", ""):gsub(" $", ""))
end

-- after NVMPreMatchIntro.populate(self, engine, home, away, matchDetails)
function M.onEvent(name, vm, _, home, away, info)
	if name ~= "introFilled" then return end
	ui.set(vm, "EcTagline", M.line(settings.tagline, settings.follow, {
		home = teamName(home) or teamName(vm.HomeTeam),
		away = teamName(away) or teamName(vm.AwayTeam),
		ground = groundName(info, vm.Location),
	}))
end

return M
