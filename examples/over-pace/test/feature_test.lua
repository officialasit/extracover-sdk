-- The hooks in both files call the same module: in a test that is one f.

test("times each over from the HUD's clock", function()
	local f = load_feature()
	f.event("matchStart")
	f.event("overStart")
	for _ = 1, 100 do f.update(1.5) end
	f.event("overStart")
	expect_near(f.module.overTimes()[1], 150)
	expect_eq(#f.log, 0, "a quick over is not logged")
end)

test("a slow over is logged", function()
	local f = load_feature{ settings = { slowOver = 60 } }
	f.event("overStart")
	f.update(90)
	f.event("overStart")
	expect(f.log[1] and f.log[1]:find("over 1 took 90 s", 1, true), "logged")
end)

test("a new match starts again", function()
	local f = load_feature()
	f.event("overStart")
	f.update(10)
	f.event("overStart")
	f.reset()
	expect_eq(#f.module.overTimes(), 0)
end)
