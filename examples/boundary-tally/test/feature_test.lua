-- Run with: ec-feature test
-- f.gameEvent(name, event) is what Extra Cover passes from the game's events.

test("counts boundaries and wickets in a match", function()
	local f = load_feature()
	f.gameEvent("BoundaryCrossEvent", {})
	f.gameEvent("BoundaryCrossEvent", {})
	f.gameEvent("FallOfWicketEvent", {})
	expect_eq(f.module.matchTotals().boundaries, 2)
	expect_eq(f.module.matchTotals().wickets, 1)
	expect_eq(f.errors(), 0)
end)

test("lifetime totals carry on from what was saved", function()
	local f = load_feature{ store = { boundaries = 40, wickets = 7 } }
	f.gameEvent("BoundaryCrossEvent", {})
	expect_eq(f.stored().boundaries, 41)
	expect_eq(f.stored().wickets, 7)
end)

test("a damaged saved value counts from zero", function()
	local f = load_feature{ store = { boundaries = "lots" } }
	f.gameEvent("BoundaryCrossEvent", {})
	expect_eq(f.stored().boundaries, 1)
end)

test("a new match starts at zero and logs the last one", function()
	local f = load_feature()
	f.gameEvent("FallOfWicketEvent", {})
	f.reset()
	expect_eq(f.module.matchTotals().wickets, 0)
	expect(f.log[1] and f.log[1]:find("1 wickets", 1, true), "the last match was logged")
end)

test("the log line can be switched off", function()
	local f = load_feature{ settings = { logEachMatch = false } }
	f.gameEvent("FallOfWicketEvent", {})
	f.reset()
	expect_eq(#f.log, 0)
end)
