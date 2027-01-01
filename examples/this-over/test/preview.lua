-- The pictures ec-feature preview makes.
scene("five balls into an over", function()
	local f = load_feature()
	f.moment("ball")
	f.moment("ball") f.moment("boundary", { runs = 4, six = false })
	f.moment("ball")
	f.moment("ball") f.moment("boundary", { runs = 6, six = true })
	f.moment("ball") f.moment("wicket", { how = "bowled" })
	return f
end)
