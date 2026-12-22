-- Run with: ec-feature test
-- f.setMatch is the score the game has; f.draw(dt) one frame, and what it drew.

local CHASE = { innings = 2, battingTeam = "Rovers", runs = 120, wickets = 4, overs = 15, balls = 0, maxOvers = 20, ballsPerOver = 6, target = 161,
	striker = { name = "A. Batter", runs = 45, balls = 30 }, nonStriker = { name = "B. Batter", runs = 12, balls = 9 } }

local function texts(f, dt)
	local out = {}
	for _, t in ipairs(f.draw(dt or 0.1).texts) do out[#out + 1] = t.text end
	return table.concat(out, " | ")
end

test("a chase after an over: what is needed, from how many", function()
	local f = load_feature()
	f.setMatch(CHASE)
	expect_eq(texts(f), "")
	f.moment("over", { overs = 15 })
	expect_eq(texts(f), "Rovers  120/4 | OVERS 15.0   RUN RATE 8.00 | NEED 41 FROM 30   AT 8.20 AN OVER | A. Batter  45 (30) | B. Batter  12 (9)")
end)

test("the first innings: where the score is heading", function()
	local f = load_feature()
	f.setMatch{ battingTeam = "Rovers", runs = 40, wickets = 1, overs = 5, balls = 0, maxOvers = 20, ballsPerOver = 6 }
	f.moment("over")
	expect(texts(f):find("ON COURSE FOR 160", 1, true), "forty in five is 160 in twenty")
end)

test("a match with no over limit, and one with nothing in it", function()
	local f = load_feature()
	f.setMatch{ battingTeam = "Rovers", runs = 210, wickets = 6, overs = 70, balls = 2, target = 300 }
	f.moment("wicket", { how = "bowled" })
	expect(texts(f):find("NEED 90", 1, true) and not texts(f):find("FROM", 1, true), "no balls left to count")
	f.setMatch{} texts(f)
	f.setMatch(nil) expect_eq(texts(f), "")
	expect_eq(f.errors(), 0)
end)

test("it goes after its seconds", function()
	local f = load_feature{ settings = { seconds = 3 } }
	f.setMatch(CHASE) f.moment("over")
	texts(f, 2) expect(texts(f, 0.5) ~= "", "still there")
	texts(f, 1) expect_eq(texts(f), "")
end)

test("the pause menu: the other side at once, then off", function()
	local f = load_feature()
	f.setMatch(CHASE)
	f.menu{ side = "Right" }
	expect_eq(f.draw(0.1).boxes[1].x, 1400)
	f.menu{ show = false }
	expect_eq(texts(f), "")
	f.moment("over") expect_eq(texts(f), "")
end)
