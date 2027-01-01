-- ctx.portraits, with Extra Cover's checks: a portrait is "working" when asked
-- for and "ready" at the next hook call. The players are what the test gave:
--   f.setLineups{ { id = 4, name = "...", side = "home" }, ... }   (nil: no match)
--   f.failPortrait(id): that one cannot be made
return function(m)
	local list, by, count, fails = nil, {}, 0, {}
	local W, H, MAX = 256, 320, 30
	local function known(id) for _, p in ipairs(list or {}) do if p.id == id then return true end end return false end
	m.ctx.portraits = {
		players = function()
			if not list then return nil end
			local out = {}
			for i, p in ipairs(list) do out[i] = { id = p.id, name = p.name, side = p.side } end
			return out
		end,
		get = function(id)
			if not list then return nil, "no match yet" end
			if type(id) ~= "number" or not known(id) then return nil, "nobody in this match has that id" end
			if by[id] then return by[id] end
			if count >= MAX then return nil, "at most " .. MAX .. " portraits: release some" end
			local h = { state = "working", id = id }
			by[id], count = h, count + 1
			return h
		end,
		release = function(h)
			if type(h) ~= "table" or by[h.id] ~= h then return end
			by[h.id], count = nil, count - 1
			m.dropPicture(h)
			h.state, h.why, h.picture = "failed", "released", nil
		end,
	}
	-- a plain head and shoulders, for previews
	local pixels
	local function figure()
		if pixels then return pixels end
		local rows = {}
		for y = 0, H - 1 do
			local head = 60 * 60 - (y - 115) * (y - 115) * 0.6
			local half = y > 215 and math.min(118, 60 + (y - 215)) or head > 0 and math.floor(math.sqrt(head)) or y > 150 and 26 or 0
			if half == 0 then rows[#rows + 1] = ("\0"):rep(W * 4)
			else local side = ("\0"):rep((W / 2 - half) * 4) rows[#rows + 1] = side .. ("\150\160\175\255"):rep(half * 2) .. side end
		end
		pixels = table.concat(rows)
		return pixels
	end
	m.step(function()
		for id, h in pairs(by) do
			if h.state == "working" then
				if fails[id] then h.state, h.why = "failed", "the player's model did not load"
				else m.makePicture(h, W, H, figure()) end
			end
		end
	end)
	m.undo(function()
		for _, h in pairs(by) do h.state, h.why, h.picture = "failed", "reset", nil end
		by, count = {}, 0
	end)
	-- another match: as in the game, the last one's portraits are gone
	local function over()
		for _, h in pairs(by) do m.dropPicture(h) h.state, h.why, h.picture = "failed", "the match is over", nil end
		by, count = {}, 0
	end
	function m.f.setLineups(players)
		over()
		if players == nil then list = nil return end
		if type(players) ~= "table" then error("f.setLineups{ { id, name, side }, ... }, or nil", 2) end
		local out = {}
		for i, p in ipairs(players) do
			if type(p) ~= "table" or type(p.id) ~= "number" or (p.side ~= "home" and p.side ~= "away") then error("f.setLineups: player " .. i .. " needs id (a number) and side (\"home\" or \"away\")", 2) end
			out[i] = { id = p.id, name = p.name, side = p.side }
		end
		list = out
	end
	function m.f.failPortrait(id) fails[id] = true end
end
