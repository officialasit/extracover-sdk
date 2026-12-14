-- f.viewModel makes a pretend view model of the class hooks.json "props" adds
-- to; f.event calls the event hook with what the game passes to
-- setPitchCondition (self, engine, groundInfo, weatherForecast).

local function report(f)
	return f.viewModel("NVMPitchCondition"), { groundDisplayName = "Wankhede Stadium" }
end

test("by default: Live from, then the ground", function()
	local f = load_feature()
	local vm, ground = report(f)
	expect_eq(vm.EcTagline, "", "starts empty")
	f.event("pitchReportFilled", vm, nil, ground, nil)
	expect_eq(vm.EcTagline, "Live from Wankhede Stadium")
	expect_eq(#f.log, 0, "no errors")
end)

test("the player's own words alone", function()
	local f = load_feature{ settings = { tagline = "Tonight:", follow = "nothing" } }
	local vm, ground = report(f)
	f.event("pitchReportFilled", vm, nil, ground, nil)
	expect_eq(vm.EcTagline, "Tonight:")
end)

test("a ground the game did not give is left out", function()
	local f = load_feature()
	local vm = f.viewModel("NVMPitchCondition")
	f.event("pitchReportFilled", vm, nil, nil, nil)
	expect_eq(vm.EcTagline, "Live from")
end)

test("empty words show nothing", function()
	local f = load_feature{ settings = { tagline = "" } }
	local vm, ground = report(f)
	f.event("pitchReportFilled", vm, nil, ground, nil)
	expect_eq(vm.EcTagline, "")
end)

test("a change made while the game runs is used at the next pitch report", function()
	local f = load_feature()
	local vm, ground = report(f)
	f.event("pitchReportFilled", vm, nil, ground, nil)
	f.setSettings{ tagline = "Welcome to", follow = "ground" }
	f.reset()
	f.event("pitchReportFilled", vm, nil, ground, nil)
	expect_eq(vm.EcTagline, "Welcome to Wankhede Stadium")
end)

test("only the feature's own property can be set", function()
	local f = load_feature()
	local vm = f.viewModel("NVMPitchCondition")
	expect_eq(f.ctx.ui.set(vm, "Wind", "x"), false, "the game's own Wind is not the feature's")
end)
