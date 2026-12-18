-- Scenes for ec-feature preview: each sets the feature up and returns it;
-- preview draws it as one frame would. Same helpers as the tests.

scene("after a boundary", function()
	local f = load_feature()
	f.gameEvent("BoundaryCrossEvent", {})
	return f
end)

scene("four boundaries and two wickets", function()
	local f = load_feature()
	for _ = 1, 4 do f.gameEvent("BoundaryCrossEvent", {}) end
	for _ = 1, 2 do f.gameEvent("FallOfWicketEvent", {}) end
	return f
end)
