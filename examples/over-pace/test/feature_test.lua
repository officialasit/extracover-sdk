-- The hooks in both files call the same module: in a test that is one f.

test("times each over from the score bar's clock", function()
	local f = load_feature()
	f.event("matchStart")
	for _ = 1, 100 do f.update(1.5) end
	f.event("overEnd")
	for _ = 1, 40 do f.update(2) end
	f.event("overEnd")
	expect_near(f.module.overTimes()[1], 150)
	expect_near(f.module.overTimes()[2], 80)
	expect_eq(#f.log, 0, "quick overs are not logged")
end)

test("a slow over is logged", function()
	local f = load_feature{ settings = { slowOver = 60 } }
	f.update(90)
	f.event("overEnd")
	expect(f.log[1] and f.log[1]:find("over 1 took 90 s", 1, true), "logged")
end)

test("a new match starts again", function()
	local f = load_feature()
	f.update(10)
	f.event("overEnd")
	f.event("matchStart")
	expect_eq(#f.module.overTimes(), 0)
	f.update(5)
	f.event("overEnd")
	expect_near(f.module.overTimes()[1], 5, 1e-9, "timed from the new match's start")
end)

test("a strange dt is ignored", function()
	local f = load_feature()
	f.update(nil) f.update(-3) f.update(4)
	f.event("overEnd")
	expect_near(f.module.overTimes()[1], 4)
	expect_eq(f.errors(), 0)
end)
