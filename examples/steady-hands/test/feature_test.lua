-- f.prefix / f.postfix return the answer Extra Cover would act on (or nothing).

test("eases the difficulty by the chosen amount", function()
	local f = load_feature{ settings = { help = 0.5 } }
	local verb, self, d = f.prefix("chance", {}, 0.8)
	expect_eq(verb, "args")
	expect_near(d, 0.4)
end)

test("0 leaves the game alone", function()
	local f = load_feature{ settings = { help = 0 } }
	expect_eq(f.prefix("chance", {}, 0.8), nil)
end)

test("the result never falls below the floor", function()
	local f = load_feature()
	local verb, p = f.postfix("chance", { n = 1, 0.01 })
	expect_eq(verb, "replace")
	expect_eq(p, 0.05)
	expect_eq(f.postfix("chance", { n = 1, 0.6 }), nil, "a normal result stands")
end)

test("anything unexpected leaves the game alone", function()
	local f = load_feature()
	expect_eq(f.prefix("chance", {}, "hard"), nil)
	expect_eq(f.postfix("chance", { n = 0 }), nil)
	expect_eq(f.errors(), 0)
end)
