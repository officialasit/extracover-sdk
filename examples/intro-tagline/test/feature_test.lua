-- f.viewModel makes a pretend view model of the class hooks.json "props" adds
-- to; f.event calls the event hook with what the game passes to populate.

local function intro(f)
	local vm = f.viewModel("NVMPreMatchIntro")
	local home, away = { FullName = "Mumbai Strikers" }, { FullName = "Chennai Kings" }
	local info = { groundInfo = { groundDisplayName = "Wankhede Stadium" } }
	return vm, home, away, info
end

test("by default: Live from, then the ground", function()
	local f = load_feature()
	local vm, home, away, info = intro(f)
	expect_eq(vm.EcTagline, "", "starts empty")
	f.event("introFilled", vm, nil, home, away, info)
	expect_eq(vm.EcTagline, "Live from Wankhede Stadium")
	expect_eq(#f.log, 0, "no errors")
end)

test("the player's own words, then the teams", function()
	local f = load_feature{ settings = { tagline = "Tonight:", follow = "teams" } }
	local vm, home, away, info = intro(f)
	f.event("introFilled", vm, nil, home, away, info)
	expect_eq(vm.EcTagline, "Tonight: Mumbai Strikers v Chennai Kings")
end)

test("the ground from the introduction's own Location when the details have none", function()
	local f = load_feature()
	local vm = f.viewModel("NVMPreMatchIntro")
	vm.Location = "Test Match - The Oval"
	f.event("introFilled", vm, nil, nil, nil, nil)
	expect_eq(vm.EcTagline, "Live from The Oval")
end)

test("what the game did not give is left out", function()
	local f = load_feature{ settings = { follow = "teams" } }
	local vm = f.viewModel("NVMPreMatchIntro")
	f.event("introFilled", vm, nil, { FullName = "Mumbai Strikers" }, nil, nil)
	expect_eq(vm.EcTagline, "Live from")
end)

test("empty words show nothing", function()
	local f = load_feature{ settings = { tagline = "" } }
	local vm, home, away, info = intro(f)
	f.event("introFilled", vm, nil, home, away, info)
	expect_eq(vm.EcTagline, "")
end)

test("a change made while the game runs is used at the next introduction", function()
	local f = load_feature()
	local vm, home, away, info = intro(f)
	f.event("introFilled", vm, nil, home, away, info)
	f.setSettings{ tagline = "Welcome to", follow = "ground" }
	f.reset()
	f.event("introFilled", vm, nil, home, away, info)
	expect_eq(vm.EcTagline, "Welcome to Wankhede Stadium")
end)

test("only the feature's own property can be set", function()
	local f = load_feature()
	local vm = f.viewModel("NVMPreMatchIntro")
	expect_eq(f.ctx.ui.set(vm, "Location", "x"), false, "the game's own Location is not the feature's")
end)
