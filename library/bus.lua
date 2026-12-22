-- bus: messages between the parts of one feature, so a large feature's
-- modules can work together without knowing each other.
--
-- use("bus") is the feature's own bus: every module that uses it gets the
-- same one (use runs a module once). bus.new() makes another.
--
--   local bus = use("bus")
--   bus.on("wicket", function(count) ... end)   -- in one module
--   bus.emit("wicket", 3)                        -- in another
--
-- Listeners run in the order they were added. One added while a message is
-- being delivered hears the next message, not this one. An error in a
-- listener is the feature's error, like any other.
--
-- Required Notice: Copyright 2026 Asit Joshi (Extra Cover SDK)
-- Licence: https://polyformproject.org/licenses/shield/1.0.0 (SDK code only: what you write is yours)
local function new()
	local subs = {}
	local b = {}

	-- returns a function that removes this listener
	function b.on(name, fn)
		if type(name) ~= "string" or name == "" then error("bus: a message name is text", 2) end
		if type(fn) ~= "function" then error("bus: give a function to call", 2) end
		local list = subs[name]
		if not list then list = {} subs[name] = list end
		local entry = { fn = fn }
		list[#list + 1] = entry
		return function()
			entry.gone = true
			for i = #list, 1, -1 do if list[i] == entry then table.remove(list, i) end end
		end
	end

	function b.emit(name, ...)
		local list = subs[name]
		if not list then return 0 end
		local now = {}
		for i = 1, #list do now[i] = list[i] end
		local n = 0
		for i = 1, #now do
			local e = now[i]
			if not e.gone then n = n + 1 e.fn(...) end
		end
		return n
	end

	-- removes the listeners for one message (no name: all of them)
	function b.clear(name)
		if name == nil then
			for _, list in pairs(subs) do for _, e in ipairs(list) do e.gone = true end end
			subs = {}
		elseif subs[name] then
			for _, e in ipairs(subs[name]) do e.gone = true end
			subs[name] = nil
		end
	end

	b.new = new
	return b
end

return new()
