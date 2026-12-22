-- Run with: ec-feature test
-- f.moment says what the game would; f.ballEnds() is the ball ending: it answers
-- the reaction shown then, or nil.

local function four(f) f.moment("ball") f.moment("shot", { contact = true }) f.moment("boundary", { six = false, runs = 4 }) return f.ballEnds() end
local function six(f) f.moment("ball") f.moment("shot", { contact = true }) f.moment("boundary", { six = true, runs = 6 }) return f.ballEnds() end
local function miss(f) f.moment("ball") f.moment("shot", { contact = false }) return f.ballEnds() end
local function dot(f) f.moment("ball") f.moment("shot", { contact = true }) return f.ballEnds() end

test("past the edge, hit for four, hit for six", function()
	expect_eq(miss(load_feature()), "bowler-fired-up")
	expect_eq(four(load_feature()), "bowler-fed-up")
	expect_eq(six(load_feature()), "bowler-storm-off")
end)

test("the second boundary of an over brings the captain; a new over starts again", function()
	local f = load_feature{ settings = { gap = 0 } }
	four(f)
	expect_eq(four(f), "captain-gesture")
	f.moment("over")
	expect_eq(four(f), "bowler-fed-up")
end)

test("quiet balls between reactions, but a six is always answered", function()
	local f = load_feature{ settings = { gap = 2 } }
	expect_eq(miss(f), "bowler-fired-up")
	expect_eq(miss(f), nil)
	expect_eq(six(f), "bowler-storm-off")
	expect_eq(miss(f), nil)
	expect_eq(dot(f), nil)
	expect_eq(miss(f), "bowler-fired-up")
end)

test("a wicket is the game's own moment: ours is taken back", function()
	local f = load_feature()
	f.moment("ball") f.moment("shot", { contact = false }) f.moment("wicket", { how = "bowled" })
	expect_eq(f.ballEnds{ wicket = true }, nil)
	expect_eq(f.ballEnds(), nil)
end)

test("an ordinary ball, and a moment that says nothing: no reaction, no error", function()
	local f = load_feature()
	expect_eq(dot(f), nil)
	f.moment("ball") f.moment("shot", {})
	expect_eq(f.ballEnds(), nil)
	expect_eq(f.errors(), 0)
end)

test("out of an offline match nothing is asked", function()
	local f = load_feature()
	f.match{ offline = false }
	expect_eq(six(f), nil)
end)
