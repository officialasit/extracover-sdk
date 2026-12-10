-- A pretend crowd: a plain table with the two fields the feature changes.
local function crowd(on) return { chantsEnabled = on, ballsSinceLastAmbientChant = 0 } end

test("off: the crowd's chants are switched off, and come back at a reset", function()
	local f = load_feature{ settings = { chants = "off" } }
	local c = crowd(true)
	f.update(0.016, c)
	expect_eq(c.chantsEnabled, false)
	f.update(0.016, c)
	expect_eq(f.debug().rows[2][2], "1", "switched once, shown on the debug panel")
	f.reset()
	expect_eq(c.chantsEnabled, true, "Extra Cover puts the game's value back")
end)

test("off never switches chants on", function()
	local f = load_feature{ settings = { chants = "off" } }
	local c = crowd(false)
	f.update(0.016, c)
	expect_eq(c.chantsEnabled, false)
	expect_eq(f.debug().rows[2][2], "0")
end)

test("more: each dead ball brings the next chant closer", function()
	local f = load_feature{ settings = { chants = "more" } }
	local c = crowd(true)
	f.event("ballDead", c)
	expect_eq(c.ballsSinceLastAmbientChant, 8)
	f.event("ballDead", c)
	expect_eq(f.debug().rows[3][2], "1", "not changed again once it is close")
end)

test("game: the crowd is left alone", function()
	local f = load_feature{ settings = { chants = "game" } }
	local c = crowd(true)
	f.update(0.016, c)
	f.event("ballDead", c)
	expect_eq(c.chantsEnabled, true)
	expect_eq(c.ballsSinceLastAmbientChant, 0)
end)

test("anything unexpected is left alone", function()
	local f = load_feature{ settings = { chants = "more" } }
	f.update(0.016, nil)
	f.event("ballDead", nil)
	f.event("ballDead", { chantsEnabled = true, ballsSinceLastAmbientChant = "lots" })
	expect_eq(f.errors(), 0)
end)

test("leaving the offline match puts the crowd back", function()
	local f = load_feature{ settings = { chants = "off" } }
	local c = crowd(true)
	f.update(0.016, c)
	f.match{ offline = false }
	f.update(0.016, c)
	expect_eq(c.chantsEnabled, true)
end)
