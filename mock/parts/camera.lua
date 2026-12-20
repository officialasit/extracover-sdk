-- ctx.camera, with Extra Cover's checks: only in a match it may act in, the ball
-- dead and no replay. f.camera() is what the picture shows now: { at, look, fov }
-- of the feature's shot, or nil for the game's own camera.
return function(m, L)
	local ballDead, shot = m.ballDead(), nil
	m.undo(function() shot = nil end)
	local function num(v, lo, hi) if type(v) ~= "number" or v ~= v or v < lo or v > hi then return nil end return v end
	local function point(p)
		if type(p) ~= "table" then return nil end
		local x, y, z = num(p[1], -L.side, L.side), num(p[2], 0, L.high), num(p[3], -L.side, L.side)
		return x and y and z and { x, y, z } or nil
	end
	local function view(t, from)
		local at = t.at == nil and from and from.at or point(t.at)
		local look = t.look == nil and from and from.look or point(t.look)
		local fov = t.fov == nil and (from and from.fov or 35) or num(t.fov, L.fovMin, L.fovMax)
		if not at or at[2] < L.low then return nil, "at is { x, y, z } in metres, y " .. L.low .. "-" .. L.high end
		if not look then return nil, "look is { x, y, z } in metres" end
		if not fov then return nil, "fov is " .. L.fovMin .. "-" .. L.fovMax .. " degrees" end
		local dx, dy, dz = look[1] - at[1], look[2] - at[2], look[3] - at[3]
		if dx * dx + dy * dy + dz * dz < 0.25 then return nil, "look is too close to at" end
		return { at = at, look = look, fov = fov }
	end
	local camera = {}
	local function live() if shot and (not ballDead() or not m.on() or not m.mayAct() or m.now() - shot.start >= shot.seconds) then shot = nil end return shot end
	function camera.free() return ballDead() end
	function camera.active() return live() ~= nil end
	function camera.stop() shot = nil end
	function camera.shot(t)
		if type(t) ~= "table" then return false, "shot{ at = { x, y, z }, look = { x, y, z }, seconds = n }" end
		local from, why = view(t)
		if not from then return false, why end
		local to
		if t.to ~= nil then
			if type(t.to) ~= "table" then return false, "to is { at, look, fov }" end
			to, why = view(t.to, from)
			if not to then return false, "to: " .. why end
		end
		local seconds = num(t.seconds, L.secondsMin, L.secondsMax)
		if not seconds then return false, "seconds is " .. L.secondsMin .. "-" .. L.secondsMax end
		if not m.mayAct() then return false, "not in a match this feature may act in" end
		if not ballDead() then return false, "the ball is in play, or a replay is on" end
		shot = { from = from, to = to, seconds = seconds, start = m.now() }
		return true
	end
	m.ctx.camera = camera
	function m.f.camera()
		local s = live()
		if not s then return nil end
		local a, b, u = s.from, s.to or s.from, (m.now() - s.start) / s.seconds
		u = u * u * (3 - 2 * u)
		local function mix(p, q) return p + (q - p) * u end
		local function at(p, q) return { mix(p[1], q[1]), mix(p[2], q[2]), mix(p[3], q[3]) } end
		return { at = at(a.at, b.at), look = at(a.look, b.look), fov = mix(a.fov, b.fov) }
	end
end
