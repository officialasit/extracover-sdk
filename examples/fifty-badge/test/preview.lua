-- Scenes for ec-feature preview: each sets the feature up and returns it.

local function reach(name, from, to)
	local f = load_feature()
	f.update(0.016, {}, f.engine()) f.update(0.016, {}, f.engine())
	f.setMatch{ striker = { name = name, runs = from, balls = 40 } } f.draw(0.1)
	f.setMatch{ striker = { name = name, runs = to, balls = 41 } } f.draw(0.5)
	return f
end

scene("fifty", function() return reach("A. Batter", 48, 52) end)
scene("a hundred, long name", function() return reach("B. Longsurname-Batter", 99, 100) end)
