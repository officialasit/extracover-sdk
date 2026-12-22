-- Run with: ec-feature test
-- f.engine() is a pretend game engine: pictures turn ready at the next hook call.

local function score(f, name, runs) f.setMatch{ striker = { name = name, runs = runs, balls = 40 } } return f.draw(0.5) end

local function ready()
	local f = load_feature()
	f.update(0.016, {}, f.engine()) f.update(0.016, {}, f.engine())
	return f
end

local function says(d) local t = {} for _, x in ipairs(d.texts) do t[#t + 1] = x.text end return table.concat(t, " ") end

test("fifty: the badge and the batter's name, then gone", function()
	local f = ready()
	expect_eq(#score(f, "A. Batter", 48).boxes, 0)
	local d = score(f, "A. Batter", 52)
	expect_eq(says(d), "FIFTY A. Batter")
	expect_eq(#d.images, 1)
	expect(d.images[1].picture, "our own picture")
	for _ = 1, 8 do d = f.draw(0.5) end
	expect_eq(#d.boxes, 0)
end)

test("a hundred is a hundred, and once each", function()
	local f = ready()
	score(f, "A. Batter", 99)
	expect_eq(says(score(f, "A. Batter", 100)), "HUNDRED A. Batter")
	for _ = 1, 8 do f.draw(0.5) end
	expect_eq(#score(f, "A. Batter", 104).boxes, 0)
end)

test("a batter first seen past fifty is not news", function()
	expect_eq(#score(ready(), "A. Batter", 71).boxes, 0)
end)

test("it slides in from the right edge", function()
	local f = ready()
	f.setMatch{ striker = { name = "A. Batter", runs = 49 } } f.draw(0.1)
	f.setMatch{ striker = { name = "A. Batter", runs = 50 } }
	local first, last = f.draw(0.1).boxes[1].x, f.draw(0.4).boxes[1].x
	expect(first > last, "moving left") expect_eq(last, 1420)
end)

test("no picture yet, or none at all: the words still show", function()
	local f = load_feature{ images = false }
	score(f, "A. Batter", 49)
	expect_eq(says(score(f, "A. Batter", 50)), "FIFTY A. Batter")
	f.update(0.016, {}, nil)
	expect_eq(f.errors(), 0)
end)

test("one picture, made again after a reset", function()
	local f = ready()
	for _ = 1, 5 do f.update(0.016, {}, f.engine()) end
	expect_eq(f.pictures().alive, 1)
	f.reset()
	expect_eq(f.pictures().alive, 0)
	f.update(0.016, {}, f.engine()) f.update(0.016, {}, f.engine())
	expect_eq(f.pictures().alive, 1)
end)

test("no match, or one with nothing in it", function()
	local f = ready()
	f.setMatch(nil) f.draw(0.1)
	f.setMatch{} f.draw(0.1)
	expect_eq(f.errors(), 0)
end)
