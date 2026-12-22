-- saved: your feature's saved values with a version, so a new release can
-- convert what an older one saved. Uses ctx.store ("store": true in
-- feature.json).
--
--   local saved = use("saved")
--   local data
--   function M.setup(ctx)
--     data = saved.open(ctx.store, {
--       version = 2,
--       defaults = { best = 0, mode = "calm" },
--       migrate = {
--         -- from version 1 to 2: "high" was renamed "best"
--         [1] = function(old) old.best, old.high = old.high, nil return old end,
--       },
--     })
--   end
--   data.get("best")  data.set("best", 12)  data.save()
--
-- get() gives the default when nothing is saved, and also when the saved
-- value is of another type than the default (players can edit the file).
-- Values saved before your feature used this module count as version 1.
-- If a migration fails, nothing saved is changed (a fixed release can try
-- again), data.failed says why, and get() gives the defaults meanwhile.
-- Values saved by a newer release are read as they are and left alone:
-- data.newer is true.
--
-- Required Notice: Copyright 2026 Asit Joshi (Extra Cover SDK)
-- Licence: https://polyformproject.org/licenses/shield/1.0.0 (SDK code only: what you write is yours)
local S = {}
local VKEY = "ec_saved_v"

local function whole(v) return type(v) == "number" and v >= 1 and v == math.floor(v) end

function S.open(store, spec)
	if type(store) ~= "table" or type(store.get) ~= "function" then
		error('saved: pass ctx.store (set "store": true in feature.json)', 2)
	end
	spec = spec or {}
	local version = spec.version or 1
	if not whole(version) then error("saved: version is a whole number from 1", 2) end
	local defaults = spec.defaults or {}
	local migrate = spec.migrate or {}

	local vals = {}
	for _, k in ipairs(store.keys()) do if k ~= VKEY then vals[k] = store.get(k) end end
	local was = store.get(VKEY)
	local from = whole(was) and was or (next(vals) ~= nil and 1 or nil)
	local data = { version = version, from = from, newer = false, failed = nil }

	if from and from > version then
		data.newer = true
	elseif from and from < version then
		local ok, why = true, nil
		for v = from, version - 1 do
			local f = migrate[v]
			if f ~= nil then
				local good, res = pcall(f, vals)
				if not good then ok, why = false, "migrating from version " .. v .. ": " .. tostring(res) break end
				if type(res) == "table" then vals = res end
			end
		end
		if ok then
			store.clear()
			local dropped = {}
			for k, v in pairs(vals) do
				local put, reason = store.set(k, v)
				if not put then dropped[#dropped + 1] = tostring(k) .. " (" .. tostring(reason) .. ")" vals[k] = nil end
			end
			store.set(VKEY, version)
			store.save()
			if #dropped > 0 then table.sort(dropped) data.dropped = dropped end
		else
			data.failed = why
			vals = {}
		end
	elseif not from then
		store.set(VKEY, version)
	end

	function data.get(key)
		local v, d = vals[key], defaults[key]
		if v == nil then return d end
		if d ~= nil and type(v) ~= type(d) then return d end
		return v
	end

	function data.set(key, value)
		if key == VKEY then return false, "that name is the module's own" end
		if data.failed then return false, "the saved values could not be converted: " .. data.failed end
		local ok, why = store.set(key, value)
		if ok then vals[key] = value end
		return ok, why
	end

	function data.save() return store.save() end

	return data
end

return S
