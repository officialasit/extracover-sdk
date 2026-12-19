-- ctx.time, with Extra Cover's checks; f.speed() is the game's speed now (1 is
-- normal), put back by Extra Cover whatever the feature does.
return function(m, L)
	local ballDead, slow = m.ballDead(), nil
	m.undo(function() slow = nil end)
	local function num(v, lo, hi) return type(v) == "number" and v == v and v >= lo and v <= hi end
	local function live() if slow and (not ballDead() or not m.on() or not m.mayAct() or m.now() - slow.start >= slow.seconds) then slow = nil end return slow end
	m.ctx.time = {
		active = function() return live() ~= nil end,
		stop = function() slow = nil end,
		slow = function(factor, seconds)
			if not num(factor, L.factorMin, L.factorMax) then return false, "factor is " .. L.factorMin .. "-" .. L.factorMax .. " (0.5 is half speed)" end
			if not num(seconds, L.secondsMin, L.secondsMax) then return false, "seconds is " .. L.secondsMin .. "-" .. L.secondsMax end
			if not m.mayAct() then return false, "not in a match this feature may act in" end
			if not ballDead() then return false, "the ball is in play, a replay is on, or the game changes the speed itself" end
			if live() then return false, "already slow" end
			slow = { factor = factor, seconds = seconds, start = m.now() }
			return true
		end,
	}
	function m.f.speed() local s = live() return s and s.factor or 1 end
end
