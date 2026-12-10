test("a wage under the floor is raised to it", function()
	local f = load_feature{ settings = { floor = 500 } }
	expect_eq(select(2, f.line("wage", 320)), 500)
	expect_eq(f.module.raisedThisMatch(), 1)
end)

test("a wage at or over the floor is left alone", function()
	local f = load_feature{ settings = { floor = 500 } }
	expect_eq(f.line("wage", 500), nil)
	expect_eq(f.line("wage", 900), nil)
end)

test("anything unexpected is left alone", function()
	local f = load_feature{ settings = { floor = 500 } }
	expect_eq(f.line("wage", nil), nil)
	expect_eq(f.line("wage", "a lot"), nil)
	expect_eq(f.errors(), 0)
end)

test("outside an offline match the game's own wage stands", function()
	local f = load_feature{ settings = { floor = 500 } }
	f.match{ offline = false }
	expect_eq(f.line("wage", 100), nil)
end)
