-- Run with: ec-feature test
-- load_feature{ settings = {...}, game = {...} } loads src/feature.lua the way
-- Extra Cover does. f.update / f.event / f.reset call it the way the hooks
-- would; pass plain tables standing in for the game objects your hooks see.

test("counts updates during a match", function()
	local f = load_feature()
	f.reset()
	f.event("matchStart")
	f.update(0.016, {})
	f.update(0.016, {})
	expect_eq(f.module.matchState().updates, 2)
	expect_near(f.module.matchState().seconds, 0.032)
	expect_eq(f.errors(), 0, "no errors")
end)

test("a new match forgets the last one", function()
	local f = load_feature()
	f.event("matchStart")
	f.update(0.016, {})
	f.reset()
	expect_eq(f.module.matchState().updates, nil)
end)

test("does nothing when switched off in its settings", function()
	local f = load_feature({ settings = { enabled = false } })
	f.event("matchStart")
	f.update(0.016, {})
	expect_eq(f.module.matchState().updates, 0)
end)
