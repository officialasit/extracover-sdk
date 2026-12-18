-- Scenes for ec-feature preview. screen(...) returns the values the
-- pre-match screen shows: the pitch report as the game fills it in, with the
-- feature's line set by its own hook.

local function pitchReport(settings)
	local f = load_feature{ settings = settings }
	local vm = f.viewModel("NVMPitchCondition")
	vm.IsVisible = true
	vm.PitchHardness, vm.PitchType, vm.PitchAge, vm.PitchCracks = "Hard", "Dry", "Day 1", "None"
	vm.Temp, vm.Wind = "22C", "2km/h"
	f.event("pitchReportFilled", vm, nil, { groundDisplayName = "Pallekele International" })
	return { PitchCondition = vm, CoinToss = { IsVisible = true } }
end

screen("at the coin toss", function() return pitchReport() end)
screen("the words alone", function() return pitchReport{ tagline = "Tonight", follow = "nothing" } end)
