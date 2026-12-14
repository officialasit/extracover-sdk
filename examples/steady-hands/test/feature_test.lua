-- f.prefix / f.postfix return the answer Extra Cover would act on (or nothing).

test("the circle is bigger by the chosen amount", function()
	local f = load_feature{ settings = { bigger = 0.5 } }
	local verb, scale = f.postfix("circle", { n = 1, 1 })
	expect_eq(verb, "replace")
	expect_near(scale, 1.5)
	local _, perk = f.postfix("circle", { n = 1, 1.2 })
	expect_near(perk, 1.8, 1e-9, "a Safe Hands circle grows too")
end)

test("0 leaves the game alone", function()
	local f = load_feature{ settings = { bigger = 0 } }
	expect_eq(f.prefix("circle", {}), nil)
	expect_eq(f.postfix("circle", { n = 1, 1 }), nil)
end)

test("the same circle for every fielder skips the game's own function", function()
	local f = load_feature{ settings = { bigger = 0.25, everyone = true } }
	local verb, scale = f.prefix("circle", {})
	expect_eq(verb, "skip")
	expect_near(scale, 1.25)
	expect_eq(f.postfix("circle", { n = 1, 1.25 }), nil, "and the postfix does not grow it again")
end)

test("anything unexpected leaves the game alone", function()
	local f = load_feature{ settings = { bigger = 0.5 } }
	expect_eq(f.postfix("circle", { n = 0 }), nil)
	expect_eq(f.postfix("circle", { n = 1, "big" }), nil)
	expect_eq(f.postfix("circle", { n = 1, -1 }), nil)
	expect_eq(f.errors(), 0)
end)

test("outside an offline match the game's own circle stands", function()
	local f = load_feature{ settings = { bigger = 0.5, everyone = true } }
	f.match{ offline = false }
	expect_eq(f.prefix("circle", {}), nil)
	expect_eq(f.postfix("circle", { n = 1, 1 }), nil)
end)
