-- Run with: ec-feature test
-- f.setLineups starts a match with those players; a portrait is ready at the next call.

local BAT = { id = 4, name = "A. Batter", side = "batting", role = "striker", at = { 0, 0, 9 } }
local BOWL = { id = 15, name = "B. Bowler", side = "fielding", role = "bowler", at = { 0, 0, -15 } }

local function match()
	local f = load_feature()
	f.setLineups{ { id = 4, name = "A. Batter", side = "home" }, { id = 15, name = "B. Bowler", side = "away" } }
	f.setPlayers{ BAT, BOWL }
	return f
end

local function says(d) local t = {} for _, x in ipairs(d.texts) do t[#t + 1] = x.text end return table.concat(t, " v ") end

test("the first ball of an over shows both, with their faces", function()
	local f = match()
	expect_eq(#f.draw(0.1).boxes, 0)
	f.moment("ball")
	f.draw(0.1)
	local d = f.draw(0.1)
	expect_eq(says(d), "A. Batter v B. Bowler")
	expect_eq(#d.images, 2)
end)

test("it goes after its time, and waits for the next over", function()
	local f = match()
	f.moment("ball")
	for _ = 1, 6 do f.draw(1) end
	f.moment("ball")
	expect_eq(#f.draw(0.1).boxes, 0)
	f.moment("over") f.moment("ball")
	expect(#f.draw(0.1).boxes > 0, "the next over shows it again")
end)

test("a portrait that cannot be made leaves the plain panel", function()
	local f = match()
	f.failPortrait(4)
	f.moment("ball")
	f.draw(0.1)
	local d = f.draw(0.1)
	expect_eq(#d.images, 1)
	expect_eq(says(d), "A. Batter v B. Bowler")
end)

test("nobody on the field: nothing shows, and the next ball tries again", function()
	local f = match()
	f.setPlayers(nil)
	f.moment("ball")
	expect_eq(#f.draw(0.1).boxes, 0)
	f.setPlayers{ BAT, BOWL }
	f.moment("ball")
	expect(#f.draw(0.1).boxes > 0)
end)

test("the next match, with the same ids, shows its own players", function()
	local f = match()
	f.moment("ball") f.draw(0.1)
	f.reset()
	f.setLineups{ { id = 4, name = "C. Newbat", side = "home" }, { id = 15, name = "D. Newbowl", side = "away" } }
	f.setPlayers{ { id = 4, name = "C. Newbat", side = "batting", role = "striker", at = BAT.at }, { id = 15, name = "D. Newbowl", side = "fielding", role = "bowler", at = BOWL.at } }
	f.moment("ball")
	f.draw(0.1)
	local d = f.draw(0.1)
	expect_eq(says(d), "C. Newbat v D. Newbowl")
	expect_eq(#d.images, 2)
	expect_eq(f.errors(), 0)
end)
