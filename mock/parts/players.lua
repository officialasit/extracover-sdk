-- ctx.players: copies of what f.setPlayers and f.setBall gave (nil until then, as
-- out of a match), each place { x, 0, z } as Extra Cover gives it.
--   f.setPlayers{ { id = 4, side = "batting", role = "striker", name = "...", at = { 0, 0, -9 } }, ... }
--   (nil: nobody, as out of a match) and f.setBall{ x, y, z }
return function(m)
	local playersNow, ballNow
	local function copyAll(t) if type(t) ~= "table" then return t end local o = {} for k, v in pairs(t) do o[k] = copyAll(v) end return o end
	m.ctx.players = {
		get = function() return copyAll(playersNow) end,
		find = function(role) for _, p in ipairs(playersNow or {}) do if p.role ~= nil and p.role == role then return copyAll(p) end end return nil end,
		ball = function() return copyAll(ballNow) end,
	}
	local SIDES, ROLES = { batting = true, fielding = true }, { striker = true, nonStriker = true, bowler = true, keeper = true }
	local function place(p) return type(p) == "table" and type(p[1]) == "number" and type(p[2]) == "number" and type(p[3]) == "number" end
	function m.f.setPlayers(list)
		if list == nil then playersNow = nil return end
		if type(list) ~= "table" then error("f.setPlayers{ { id, side, role, name, at = { x, 0, z } }, ... }, or nil", 2) end
		local out = {}
		for i, p in ipairs(list) do
			if type(p) ~= "table" or type(p.id) ~= "number" or not SIDES[p.side] or not place(p.at) then error("f.setPlayers: player " .. i .. " needs id (a number), side (\"batting\" or \"fielding\") and at = { x, 0, z }", 2) end
			if p.role ~= nil and not ROLES[p.role] then error("f.setPlayers: player " .. i .. ": role is \"striker\", \"nonStriker\", \"bowler\", \"keeper\" or nil", 2) end
			out[i] = copyAll(p) out[i].at[2] = 0
		end
		table.sort(out, function(a, b) return a.id < b.id end)
		playersNow = #out > 0 and out or nil
	end
	function m.f.setBall(at)
		if at ~= nil and not place(at) then error("f.setBall{ x, y, z }, or nil", 2) end
		ballNow = at and { at = { at[1], at[2], at[3] } } or nil
	end
end
