-- ctx.scene, with Extra Cover's checks. f.ballEnds() is a ball ending: it answers
-- the scene the game shows for the feature then, or nil. f.ballEnds{ wicket = true }
-- (or appeal, review: anything that has a scene of its own) makes it wait;
-- { inningsOver = true } is an innings' last ball, and drops it.
return function(m, L)
	local wanted, waited = nil, 0
	local names = {}
	for _, n in ipairs(L.names) do names[n] = true end
	m.undo(function() wanted = nil end)
	m.ctx.scene = {
		waiting = function() return wanted end,
		cancel = function() wanted = nil end,
		afterBall = function(name)
			if type(name) ~= "string" or not names[name] then return false, "not one of the scenes: " .. table.concat(L.names, ", ") end
			if not m.mayAct() then return false, "not in a match this feature may act in" end
			wanted, waited = name, 0
			return true
		end,
	}
	function m.f.ballEnds(info)
		info = info or {}
		if not wanted then return nil end
		if not m.on() or not m.mayAct() or info.inningsOver then wanted = nil return nil end
		if info.wicket or info.appeal or info.review then
			waited = waited + 1
			if waited >= L.balls then wanted = nil end
			return nil
		end
		local name = wanted
		wanted = nil
		return name
	end
end
