-- Run with: ec-feature test
-- load_feature{ settings = {...} } loads src/feature.lua the way Extra Cover
-- does. f.moment(name, info) is a match moment and what happened, f.reset() a new
-- match, and f.draw(dt) one frame: it returns the boxes and texts the feature drew.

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
	f.moment("boundary", { runs = 4, six = false, batter = "A Batter" })
	expect_eq(f.draw(1.5).texts[1].text, "FOUR!")
	expect_eq(#f.draw(1).texts, 1)
	expect_eq(#f.draw(0.016).texts, 0)
end)

test("says who is out, and copes when the game does not say", function()
	local f = load_feature()
	f.moment("wicket", { how = "caught", batter = "A Batter" })
	expect_eq(f.draw(0.016).texts[1].text, "A Batter is out!")
	f.moment("wicket")
	expect_eq(f.draw(0.016).texts[1].text, "Wicket!")
end)

test("a new match forgets the last one", function()
	local f = load_feature()
	f.moment("wicket")
	f.reset()
	expect_eq(#f.draw(0.016).texts, 0)
end)
