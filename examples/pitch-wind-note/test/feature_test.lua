-- A pretend view model: f.viewModel makes one of the class hooks.json "props"
-- adds to, with the new properties at their defaults.

test("the wind note follows the game's Wind text", function()
	local f = load_feature()
	local vm = f.viewModel("NVMPitchCondition")
	expect_eq(vm.EcWindNote, "", "starts empty")
	vm.Wind = "14km/h"
	f.event("pitchShown", vm)
	expect_eq(vm.EcWindNote, "Breezy")
	vm.Wind = "31km/h"
	f.event("pitchShown", vm)
	expect_eq(vm.EcWindNote, "Windy")
	expect_eq(#f.log, 0, "no errors")
end)

test("the game's Select sound plays when the report appears", function()
	local f = load_feature()
	local vm = f.viewModel("NVMPitchCondition")
	vm.Wind = "3km/h"
	f.event("pitchShown", vm)
	expect_eq(vm.EcWindNote, "Still")
	expect_eq(f.sounds()[1], "Select")
end)

test("only the feature's own properties can be set", function()
	local f = load_feature()
	local vm = f.viewModel("NVMPitchCondition")
	local ok = f.ctx.ui.set(vm, "Wind", "0km/h")
	expect_eq(ok, false, "the game's own Wind is not the feature's")
	expect_eq(f.module.note("no number"), "")
end)
