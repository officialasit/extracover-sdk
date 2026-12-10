-- f.sounds() lists the sounds asked for, in order.

test("a bell on a boundary and a chime on a wicket", function()
	local f = load_feature()
	f.gameEvent("BoundaryCrossEvent", {})
	f.gameEvent("FallOfWicketEvent", {})
	expect_eq(table.concat(f.sounds(), ","), "boundary,wicket")
end)

test("bells off: no sounds", function()
	local f = load_feature{ settings = { bells = false } }
	f.gameEvent("BoundaryCrossEvent", {})
	expect_eq(#f.sounds(), 0)
end)

test("the tock replaces the game's bat sound once a delivery", function()
	local f = load_feature{ settings = { tock = true } }
	expect_eq(f.prefix("batStrike", {}, { contactOccurred = true }), "skip")
	expect_eq(f.prefix("batStrike", {}, { contactOccurred = true }), "skip", "the same ball again: still the game's skipped")
	expect_eq(table.concat(f.sounds(), ","), "tock", "and one tock")
	f.gameEvent("BowlingStartEvent", {})
	f.prefix("batStrike", {}, { contactOccurred = true })
	expect_eq(#f.sounds(), 2, "the next delivery gets its own")
end)

test("a miss, or the tock off, keeps the game's own bat sound", function()
	local f = load_feature{ settings = { tock = true } }
	expect_eq(f.prefix("batStrike", {}, { contactOccurred = false }), nil)
	local g = load_feature{ settings = { tock = false } }
	expect_eq(g.prefix("batStrike", {}, { contactOccurred = true }), nil)
	expect_eq(#f.sounds() + #g.sounds(), 0)
end)

test("anything unexpected keeps the game's own sound", function()
	local f = load_feature{ settings = { tock = true } }
	expect_eq(f.prefix("batStrike", {}, nil), nil)
	expect_eq(f.prefix("batStrike", {}, "hit"), nil)
	expect_eq(f.errors(), 0)
end)
