-- Scenes for ec-feature preview: each sets the feature up and returns it.

local function card(match)
	local f = load_feature()
	f.setMatch(match) f.moment("over")
	return f
end

scene("a chase", function()
	return card{ battingTeam = "Rovers", runs = 120, wickets = 4, overs = 15, balls = 0, maxOvers = 20, ballsPerOver = 6, target = 161,
		striker = { name = "A. Batter", runs = 45, balls = 30 }, nonStriker = { name = "B. Batter", runs = 12, balls = 9 } }
end)

scene("the first innings", function()
	return card{ battingTeam = "Rovers", runs = 40, wickets = 1, overs = 5, balls = 0, maxOvers = 20, ballsPerOver = 6,
		striker = { name = "A. Batter", runs = 22, balls = 17 }, nonStriker = { name = "B. Batter", runs = 11, balls = 12 } }
end)
