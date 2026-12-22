-- timers: run something after a delay, or every few seconds, on the time your
-- update hook passes (dt), so it stops when the game pauses.
--
--   local timers = use("timers").new()
--   function M.update(dt) timers.update(dt) end
--   function M.reset() timers.clear() end
--
--   timers.after(2, function() ... end)        -- once, in 2 seconds
--   local id = timers.every(0.5, function() ... end)
--   timers.cancel(id)
--
-- A timer due several times within one update (a long frame) runs once and
-- is put back on its period: never a burst.
--
-- Required Notice: Copyright 2026 Asit Joshi (Extra Cover SDK)
-- Licence: https://polyformproject.org/licenses/shield/1.0.0 (SDK code only: what you write is yours)
local T = {}

function T.new()
	local list, nextId, now = {}, 0, 0
	local t = {}

	local function add(delay, period, fn)
		if type(fn) ~= "function" then error("timers: give a function to run", 3) end
		delay = tonumber(delay) or 0
		if delay ~= delay or delay < 0 then delay = 0 end
		nextId = nextId + 1
		list[nextId] = { at = now + delay, period = period, fn = fn }
		return nextId
	end

	function t.after(delay, fn) return add(delay, nil, fn) end

	function t.every(period, fn)
		period = tonumber(period)
		if not period or period ~= period or period <= 0 then error("timers: every needs a period above 0", 2) end
		return add(period, period, fn)
	end

	function t.cancel(id) list[id] = nil end

	-- every timer gone (call it in reset)
	function t.clear() list, now = {}, 0 end

	function t.count()
		local n = 0
		for _ in pairs(list) do n = n + 1 end
		return n
	end

	function t.update(dt)
		dt = tonumber(dt) or 0
		if dt > 0 and dt == dt then now = now + dt end
		local due = {}
		for id, x in pairs(list) do if x.at <= now then due[#due + 1] = id end end
		-- in the order they fall due (then the order they were made)
		table.sort(due, function(a, b)
			local A, B = list[a], list[b]
			if A.at ~= B.at then return A.at < B.at end
			return a < b
		end)
		for _, id in ipairs(due) do
			local x = list[id]
			if x then -- an earlier timer may have cancelled it
				if x.period then
					x.at = x.at + x.period
					if x.at <= now then x.at = now + x.period end
				else
					list[id] = nil
				end
				x.fn()
			end
		end
	end

	return t
end

return T
