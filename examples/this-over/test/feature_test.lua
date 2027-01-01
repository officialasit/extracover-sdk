-- Run with: ec-feature test

local function row(f) local t = {} for _, p in ipairs(f.draw(0.01).images) do t[#t + 1] = p.texture end return table.concat(t, " ") end

test("one picture for each ball, by what happened", function()
	local f = load_feature()
	f.moment("ball")
	f.moment("ball") f.moment("boundary", { runs = 4, six = false })
	f.moment("ball") f.moment("boundary", { runs = 6, six = true })
	f.moment("ball") f.moment("wicket", { how = "bowled" })
	expect_eq(row(f), "ball four six wicket")
end)

test("the next over starts a new row", function()
	local f = load_feature()
	for _ = 1, 6 do f.moment("ball") end
	f.moment("over")
	expect_eq(#f.draw(0.01).images, 6)
	f.moment("ball")
	expect_eq(#f.draw(0.01).images, 1)
end)

test("a long over shows its last ten balls", function()
	local f = load_feature()
	for _ = 1, 13 do f.moment("ball") end
	expect_eq(#f.draw(0.01).images, 10)
end)

test("the bell rings at the player's volume", function()
	local f = load_feature{ settings = { volume = 0.3 } }
	f.moment("ball") f.moment("boundary", { runs = 4, six = false })
	expect_eq(#f.sounds(), 1)
	expect_eq(f.volumes()[1], 0.3)
end)

test("it goes after its time, and a boundary before any ball is no error", function()
	local f = load_feature()
	f.moment("boundary", { runs = 4, six = false })
	expect_eq(#f.draw(0.01).images, 0)
	f.moment("ball")
	f.draw(5)
	expect_eq(#f.draw(0.01).images, 0)
	expect_eq(f.errors(), 0)
end)
