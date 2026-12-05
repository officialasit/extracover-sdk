-- f.draw(dt) runs one frame and returns what was drawn:
-- { boxes = { {x, y, w, h, colour}, ... }, texts = { {x, y, text, ...}, ... } }

test("nothing on screen until something happens", function()
	local f = load_feature()
	local frame = f.draw(0.016)
	expect_eq(#frame.boxes, 0)
	expect_eq(#frame.texts, 0)
end)

test("a boundary shows the tally", function()
	local f = load_feature()
	f.gameEvent("BoundaryCrossEvent", {})
	local frame = f.draw(0.016)
	expect_eq(#frame.boxes, 2)
	expect_eq(frame.texts[1].text, "BOUNDARIES 1   WICKETS 0")
	expect_near(frame.texts[1].colour[4], 1)
end)

test("it fades out, then goes", function()
	local f = load_feature{ settings = { seconds = 1 } }
	f.gameEvent("FallOfWicketEvent", {})
	f.draw(0.75)
	local fading = f.draw(0.0)
	expect(fading.texts[1].colour[4] < 1, "fading")
	expect_eq(#f.draw(0.5).texts, 0)
end)

test("a new match clears it", function()
	local f = load_feature()
	f.gameEvent("BoundaryCrossEvent", {})
	f.reset()
	expect_eq(#f.draw(0.016).texts, 0)
	expect_eq(f.errors(), 0)
end)
