test("each innings gets the chosen number of reviews", function()
	local f = load_feature{ settings = { reviews = 5 } }
	local verb, n = f.line("reviews", 2)
	expect_eq(verb, "set")
	expect_eq(n, 5)
end)

test("the game's own number is left alone when it is the same", function()
	local f = load_feature{ settings = { reviews = 2 } }
	expect_eq(f.line("reviews", 2), nil)
end)

test("anything unexpected is left alone", function()
	local f = load_feature{ settings = { reviews = 5 } }
	expect_eq(f.line("reviews", nil), nil)
	expect_eq(f.line("reviews", "two"), nil)
	expect_eq(f.errors(), 0)
end)

test("a setting out of range is kept in range", function()
	local f = load_feature{ settings = { reviews = 40 } }
	expect_eq(select(2, f.line("reviews", 2)), 9)
end)

test("outside an offline match the game's own count stands", function()
	local f = load_feature{ settings = { reviews = 5 } }
	f.match{ offline = false }
	expect_eq(f.line("reviews", 2), nil)
end)
