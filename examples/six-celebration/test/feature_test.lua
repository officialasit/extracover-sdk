-- Run with: ec-feature test
-- f.moment says what the game would, f.camera() and f.speed() what the player sees.

local BATTER = { id = 7, side = "batting", role = "striker", name = "A. Batter", at = { 0, 0, 9 }, facing = { 0, -1 } }

local function six(f) f.ballDead(false) f.moment("boundary", { six = true, runs = 6 }) f.ballDead(true) f.moment("ballDead") end

test("after a six: a slow shot of the batter, then the game's own camera and speed", function()
	local f = load_feature()
	f.setPlayers{ BATTER }
	six(f)
	local shot = f.camera()
	expect(shot, "a shot")
	expect_eq(shot.look[3], 9)
	expect_eq(f.speed(), 0.5)
	f.wait(2.1)
	expect_eq(f.speed(), 1)
	expect(f.camera(), "still the shot")
	f.wait(2)
	expect_eq(f.camera(), nil)
end)

test("it stands in front of the batter, off the ground", function()
	local f = load_feature()
	f.setPlayers{ BATTER }
	six(f)
	local at = f.camera().at
	expect(at[3] < 9, "in front: they face down the pitch")
	expect_eq(at[2], 1.6)
end)

test("a four is left alone, and so is the next ball", function()
	local f = load_feature()
	f.setPlayers{ BATTER }
	f.moment("boundary", { six = false, runs = 4 }) f.moment("ballDead")
	expect_eq(f.camera(), nil)
	f.moment("boundary", { six = true, runs = 6 }) f.moment("ball") f.moment("ballDead")
	expect_eq(f.camera(), nil)
end)

test("nobody found: nothing shown, no error", function()
	local f = load_feature()
	f.setPlayers(nil)
	six(f)
	expect_eq(f.camera(), nil)
	expect_eq(f.speed(), 1)
	expect_eq(f.errors(), 0)
end)

test("without slow motion", function()
	local f = load_feature{ settings = { slowMotion = false, seconds = 3 } }
	f.setPlayers{ BATTER }
	six(f)
	expect(f.camera(), "a shot")
	expect_eq(f.speed(), 1)
end)
