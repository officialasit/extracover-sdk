-- Scenes for ec-feature preview.

scene("the wheel open, pointing right", function()
	local f = load_feature()
	f.press("l1") f.hold("l1", true)
	for _ = 1, 20 do f.draw(1 / 60) end
	f.axis("rjoy-x", 1)
	for _ = 1, 20 do f.draw(1 / 60) end   -- past the fade
	return f
end)

scene("after picking", function()
	local f = load_feature()
	f.press("l1") f.hold("l1", true)
	for _ = 1, 20 do f.draw(1 / 60) end
	f.axis("rjoy-x", -1) f.draw(1 / 60)
	f.hold("l1", false) f.release("l1")
	for _ = 1, 20 do f.draw(1 / 60) end   -- past the fade
	return f
end)
