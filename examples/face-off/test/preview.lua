-- The pictures ec-feature preview makes. The faces are stand-ins: the game draws the real ones.
scene("the first ball of an over", function()
	local f = load_feature()
	f.setLineups{ { id = 4, name = "A. Batter", side = "home" }, { id = 15, name = "B. Bowler", side = "away" } }
	f.setPlayers{
		{ id = 4, name = "A. Batter", side = "batting", role = "striker", at = { 0, 0, 9 } },
		{ id = 15, name = "B. Bowler", side = "fielding", role = "bowler", at = { 0, 0, -15 } },
	}
	f.moment("ball")
	f.draw(0.1)
	return f
end)
