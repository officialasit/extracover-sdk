-- The pitch report is a pretend view model (f.viewModel); data/tips.txt is
-- read as it is; files a player put in the folder: load_feature{ files = ... }.

test("the tip follows the wind, from the feature's own data", function()
	local f = load_feature()
	local vm = f.viewModel("NVMPitchCondition")
	vm.Wind = "14km/h"
	f.event("pitchShown", vm)
	expect_eq(vm.EcPitchTip, "Some swing early: pitch it up")
	vm.Wind = "2km/h"
	f.event("pitchShown", vm)
	expect_eq(vm.EcPitchTip, "Flat air: line and length")
	expect_eq(f.errors(), 0)
end)

test("a tips.txt the player wrote wins", function()
	local f = load_feature{ files = { ["tips.txt"] = "Windy = Hold on to your hat\n" } }
	local vm = f.viewModel("NVMPitchCondition")
	vm.Wind = "31km/h"
	f.event("pitchShown", vm)
	expect_eq(vm.EcPitchTip, "Hold on to your hat")
end)

test("a player's file with nothing usable falls back to the feature's", function()
	local f = load_feature{ files = { ["tips.txt"] = "nonsense" } }
	local vm = f.viewModel("NVMPitchCondition")
	vm.Wind = "31km/h"
	f.event("pitchShown", vm)
	expect_eq(vm.EcPitchTip, "Big swing: keep the slips in")
end)

test("no wind reading, no tip", function()
	local f = load_feature()
	local vm = f.viewModel("NVMPitchCondition")
	vm.Wind = "calm"
	f.event("pitchShown", vm)
	expect_eq(vm.EcPitchTip, "")
end)
