-- Run with: ec-feature test
-- load_feature{ settings = {...} } loads src/feature.lua the way Extra Cover
-- does. f.moment(name) is a match moment, f.reset() a new match, and f.draw(dt)
-- one frame: it returns the boxes and texts the feature drew.

test("says it is running on the first ball only", function()
	local f = load_feature()
	expect_eq(#f.draw(0.016).texts, 0)
	f.moment("ball")
	expect_eq(f.draw(0.016).texts[1].text, "{{name}} is running")
	f.draw(5)
	f.moment("ball")
	expect_eq(#f.draw(0.016).texts, 0)
	expect_eq(f.errors(), 0, "no errors")
end)

test("shows a boundary for as long as the setting says", function()
	local f = load_feature({ settings = { seconds = 2 } })
	f.moment("boundary")
	expect_eq(f.draw(1.5).texts[1].text, "Boundary!")
	expect_eq(#f.draw(1).texts, 1)
	expect_eq(#f.draw(0.016).texts, 0)
end)

test("a new match forgets the last one", function()
	local f = load_feature()
	f.moment("wicket")
	f.reset()
	expect_eq(#f.draw(0.016).texts, 0)
end)
