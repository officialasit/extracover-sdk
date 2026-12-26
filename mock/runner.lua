-- Extra Cover SDK test runner (LuaJIT or Lua 5.1).
-- Loads your feature the way Extra Cover does: in an environment where the
-- names it does not allow read as nil, with ctx = { id, version, settings,
-- log } (and store, sound, ui when the feature asks for them). Your tests build a pretend game with plain tables (no real game code
-- here) and call your feature the way the hooks would.
--
-- Usage (ec-feature test does this): luajit runner.lua <config.lua>

local cfg = dofile(arg[1])

-- What a feature or its tests print is shown as text: control characters
-- (terminal escapes) become "?".
local rawPrint = print
local function print(...)
	local t = { ... }
	for i = 1, select("#", ...) do t[i] = tostring(t[i]):gsub("[%z\1-\8\11\12\14-\31\127]", "?"):gsub("\194[\128-\159]", "?") end
	rawPrint(unpack(t, 1, select("#", ...)))
end

-- ctx.debug.inspect's writer, Extra Cover's own (lib/inspect.js)
local inspectWrite = dofile(cfg.inspect)

-- test/fixtures.lua (ec-feature fixture writes it): plain values, read with
-- nothing else in reach, as the global `fixtures` in every test file
local fixtures = {}
if cfg.fixtures then
	local chunk, err = loadfile(cfg.fixtures)
	if not chunk then print("FAIL test/fixtures.lua: " .. tostring(err)) os.exit(1) end
	setfenv(chunk, {})
	local ran, t = pcall(chunk)
	if not ran or type(t) ~= "table" then print("FAIL test/fixtures.lua: " .. (ran and "it must return a table" or tostring(t))) os.exit(1) end
	fixtures = t
end

local BLOCKED = {}
for _, name in ipairs(cfg.blocked) do BLOCKED[name] = true end

local function copy(t) local o = {} for k, v in pairs(t or {}) do o[k] = v end return o end

-- Extra Cover's time limit, as in the game: one call past CALL_LIMIT seconds is
-- stopped and the feature is off for the session (f.stopped() says why). The
-- feature's code runs without the JIT, as in the game, unless feature.json says
-- "fast" (then nothing can stop a runaway loop, here or in the game).
local CALL_LIMIT = 1
-- and its other limits: over WINDOW seconds a feature may take at most HEAVY of
-- the time (past that it is off for the session too), and MAX_ERRORS errors
-- switch it off until the next reset.
local WINDOW, HEAVY, MAX_ERRORS = 5, 0.5, 25
local sethook, gethook, getinfo = debug and debug.sethook, debug and debug.gethook, debug and debug.getinfo
local function timed(name, fn, ...)
	local t0 = os.clock()
	local over = false
	local hook
	hook = function()
		if not over then if os.clock() - t0 <= CALL_LIMIT then return end over = true sethook(hook, "", 1) end
		local info = getinfo(2, "S")
		if info and info.source == "=feature.lua" then error("stopped: one call ran past " .. CALL_LIMIT .. " s", 2) end
	end
	local oh, om, oc
	if sethook then oh, om, oc = gethook() sethook(hook, "", 10000) end
	local res = { n = 0 }
	local function keep(...) res = { n = select("#", ...), ... } end
	keep(pcall(fn, ...))
	if sethook then if type(oh) == "function" then sethook(oh, om, oc) else sethook() end end
	local took = os.clock() - t0
	res.took = took
	if took > CALL_LIMIT then res.stop = string.format("%s took %.2f s: Extra Cover stops a call past %d s and switches the feature off", name, took, CALL_LIMIT) end
	return res
end

-- An error message from the joined source (src/feature.lua and its modules)
-- names the file and line it came from.
local function where(msg)
	return (tostring(msg):gsub("%f[%w/]feature%.lua:(%d+):", function(n)
		n = tonumber(n)
		for _, m in ipairs(cfg.map or {}) do if n >= m.from and n <= m.to then return m.file .. ":" .. (n - m.from + 1) .. ":" end end
		return "feature.lua:" .. n .. ":"
	end))
end

-- What a feature and the tests may use: the plain language and its safe
-- libraries, nothing that reaches files, programs or loaders. A short allowed
-- list, never the whole global table, so a folder someone sent you cannot
-- run anything on your computer through `ec-feature test`.
local SAFE = {
	assert = assert, error = error, ipairs = ipairs, next = next, pairs = pairs, pcall = pcall,
	print = print, rawequal = rawequal, rawget = rawget, select = select, setmetatable = setmetatable,
	getmetatable = getmetatable, tonumber = tonumber, tostring = tostring,
	-- The game's own type(): anything with a metatable reads as its __type
	-- (a game class or view model: "NVMLineupPlayer", not "table"); rawtype
	-- is the plain one.
	type = function(v) return getmetatable(v) and v.__type or type(v) end, rawtype = type,
	unpack = unpack, xpcall = xpcall,
	string = { byte = string.byte, char = string.char, find = string.find, format = string.format,
		gmatch = string.gmatch, gsub = string.gsub, len = string.len, lower = string.lower,
		match = string.match, rep = string.rep, reverse = string.reverse, sub = string.sub, upper = string.upper },
	table = copy(table), math = copy(math), bit = bit and copy(bit) or nil,
	coroutine = copy(coroutine),
}
for name in pairs(BLOCKED) do SAFE[name] = nil end

-- A loaded feature: its module, the ctx it got, and what it logged.
local function load_feature(opts)
	opts = opts or {}
	local game = opts.game or {}
	local fh = assert(io.open(cfg.feature, "rb")) local text = fh:read("*a") fh:close()
	-- named "feature.lua", so messages read feature.lua:<line>, mapped back to src/
	local chunk, err = loadstring(text, "=feature.lua")
	if not chunk then error("the feature does not compile: " .. where(err), 2) end
	-- The game's own globals (your pretend ones), then the safe library.
	local base = setmetatable(game, { __index = SAFE })
	local env = setmetatable({}, { __index = function(_, key)
		if BLOCKED[key] then return nil end
		return base[key]
	end })
	setfenv(chunk, env)
	if not cfg.fast and type(jit) == "table" and type(jit.off) == "function" then jit.off(chunk, true) end
	local ok, mod = pcall(chunk)
	if not ok then error("the feature failed to start: " .. where(mod), 2) end
	if type(mod) ~= "table" then error("the feature must return its module table", 2) end
	local settings = copy(cfg.settings)
	for k, v in pairs(opts.settings or {}) do settings[k] = v end
	local log = {}
	local ctx = { id = cfg.id, version = cfg.version, settings = settings, log = function(m) log[#log + 1] = tostring(m) end }
	-- ctx.store, kept in memory with Extra Cover's limits (64 values, numbers,
	-- true/false or text up to 256 characters, 8192 bytes in all). Start it
	-- with load_feature{ store = { ... } }; read it back with f.stored().
	local data, count, size = {}, 0, 0
	if cfg.store then
		local function okKey(k) return type(k) == "string" and #k <= 32 and k:match("^%a[%w_]*$") ~= nil end
		local function okVal(v)
			local t = type(v)
			if t == "number" then return v == v and v ~= math.huge and v ~= -math.huge end
			return t == "boolean" or (t == "string" and #v <= 256)
		end
		local function cost(k, v) return #k + (type(v) == "string" and #v or 8) + 4 end
		local store = {}
		function store.get(k) if okKey(k) then return data[k] end return nil end
		function store.set(k, v)
			if not okKey(k) then return false, "a key is a name of up to 32 letters, digits and _" end
			local old = data[k]
			if v == nil then
				if old ~= nil then data[k] = nil count = count - 1 size = size - cost(k, old) end
				return true
			end
			if not okVal(v) then return false, "a value is a number, true/false or text of up to 256 characters" end
			local nsize = size - (old ~= nil and cost(k, old) or 0) + cost(k, v)
			local ncount = count + (old == nil and 1 or 0)
			if ncount > 64 or nsize > 8192 then return false, "the store is full (64 values, 8192 bytes)" end
			data[k], count, size = v, ncount, nsize
			return true
		end
		function store.keys() local out = {} for k in pairs(data) do out[#out + 1] = k end table.sort(out) return out end
		function store.clear() data, count, size = {}, 0, 0 end
		function store.save() end
		for k, v in pairs(opts.store or {}) do assert(store.set(k, v), "load_feature store: " .. tostring(k) .. " is not a value the store keeps") end
		ctx.store = store
	elseif opts.store then
		error("load_feature: store given, but feature.json has no \"store\": true", 2)
	end
	-- ctx.sound, with Extra Cover's checks: a plain sound name, at most 8 a
	-- second. Time here moves only with the dt you pass f.update. What it would
	-- play: f.sounds(); what is still playing of its own: f.playing() (a sound
	-- plays until stopped, until f.finishSound(name), or until a reset). The
	-- game's own sounds for isPlaying: f.gameSound(name, true/false). (In the
	-- game a name it does not know plays nothing.)
	local now, sounds, own, gameSounds, stops = 0, {}, {}, {}, {}
	local function soundName(name) return type(name) == "string" and #name <= 48 and name:match("^%a[%w_]*$") ~= nil end
	local ownSounds = cfg.ownSounds or {}
	if cfg.gameSounds or next(ownSounds) then
		local window, count = -1, 0
		ctx.sound = {
			-- the game's own names ("sound": true) or the feature's own ("sounds"); own sounds play in matches
			play = function(name)
				if not soundName(name) then return false, "a sound is one of the game's sound names, or one of the feature's own" end
				if not cfg.gameSounds and not ownSounds[name] then return false, name .. " is not one of this feature's sounds" end
				if now - window >= 1 then window, count = now, 0 end
				if count >= 8 then return false, "at most 8 sounds a second" end
				count = count + 1
				sounds[#sounds + 1] = name
				if #own >= 32 then table.remove(own, 1) end
				own[#own + 1] = name
				return true
			end,
			-- only the sounds this feature started; nil = all of them; fade 0-5 s
			stop = function(name, fade)
				if name ~= nil and not soundName(name) then return false, "stop(name) takes one of the game's sound names, or nothing for all of yours" end
				local keep = {}
				for _, n in ipairs(own) do if name ~= nil and n ~= name then keep[#keep + 1] = n end end
				own = keep
				stops[#stops + 1] = name or "*"
				return true
			end,
			isPlaying = function(name)
				if not soundName(name) then return false end
				if gameSounds[name] then return true end
				for _, n in ipairs(own) do if n == name then return true end end
				return false
			end,
		}
	end
	-- ctx.debug, with Extra Cover's limits (16 rows, keys 24 and values 80
	-- characters, the last 5 notes). In the game the panel shows only in
	-- developer mode; here f.debug() returns what it would show.
	-- ctx.input: the keys and buttons feature.json "input" names. In the game
	-- Extra Cover reads them each frame of a match; here f.press(name) is a
	-- press (onInput, with the key held during it), f.release(name) a release
	-- (onInputRelease), f.hold(name, on) holds one and f.axis(name, v) sets a stick or
	-- trigger's value (-1 to 1) for ctx.input.axis. Sticks give no presses.
	local held, inputNames, axisValues = {}, {}, {}
	local STICKS = { ["ljoy-x"] = true, ["ljoy-y"] = true, ["rjoy-x"] = true, ["rjoy-y"] = true }
	local VALUES = { ["ljoy-x"] = true, ["ljoy-y"] = true, ["rjoy-x"] = true, ["rjoy-y"] = true, l2 = true, r2 = true }
	for _, k in ipairs(cfg.input or {}) do inputNames[k] = true end
	if cfg.input and #cfg.input > 0 then
		ctx.input = {
			down = function(name) return type(name) == "string" and held[name] == true end,
			axis = function(name) local v = type(name) == "string" and axisValues[name] return type(v) == "number" and v or 0 end,
		}
	end
	-- ctx.match.get(): a copy of what f.setMatch gave (nil until then, as
	-- outside a match in the game), with what Extra Cover copies: numbers,
	-- true/false and text of up to 64 characters, in the fields it knows.
	-- Only the fields Extra Cover reads, each as it reads it: numbers within
	-- +-1e9 (tonumber, as the game's own may be text), freeHit and completed
	-- true only when true, names and teams text of up to 64 characters.
	-- Anything else is left out, as in the game.
	local matchNow
	local N, B, T = "n", "b", "t"
	local MATCH_FIELDS = { innings = N, overs = N, balls = N, wickets = N, runs = N, freeHit = B, completed = B, fieldingTeam = T, battingTeam = T, target = N, maxOvers = N, ballsPerOver = N }
	local PLAYER_FIELDS = {
		striker = { name = T, runs = N, balls = N }, nonStriker = { name = T, runs = N, balls = N },
		bowler = { name = T, overs = N, wickets = N, runs = N },
	}
	local function field(kind, v)
		if kind == N then v = tonumber(v) if v and v == v and v > -1e9 and v < 1e9 then return v end return nil end
		if kind == B then return v == true end
		if type(v) == "string" then return (v:gsub("%c", " "):sub(1, 64)) end
		return nil
	end
	local function copyMatch(t)
		if type(t) ~= "table" then return nil end
		local o = {}
		for k, kind in pairs(MATCH_FIELDS) do if t[k] ~= nil then o[k] = field(kind, t[k]) end end
		for k, fields in pairs(PLAYER_FIELDS) do
			if type(t[k]) == "table" then
				local p = {}
				for pk, kind in pairs(fields) do if t[k][pk] ~= nil then p[pk] = field(kind, t[k][pk]) end end
				o[k] = p
			end
		end
		return o
	end
	if cfg.match then ctx.match = { get = function() return matchNow and copyMatch(matchNow) or nil end } end
	-- ctx.util.colour("#RRGGBB", alpha): a colour as canvas takes it. ctx.colour is
	-- its old place, there only with a colour control, as in Extra Cover.
	ctx.util = {}
	function ctx.util.colour(hex, a)
		a = tonumber(a) or 1
		if type(hex) ~= "string" or not hex:match("^#%x%x%x%x%x%x$") then return { 1, 1, 1, a } end
		return { tonumber(hex:sub(2, 3), 16) / 255, tonumber(hex:sub(4, 5), 16) / 255, tonumber(hex:sub(6, 7), 16) / 255, a }
	end
	for _, c in pairs(cfg.controls or {}) do if c.kind == "colour" then ctx.colour = ctx.util.colour end end
	local dbg = { rows = {}, order = {}, notes = {}, shown = true, last = {}, labels = 0, inspected = {} }
	if cfg.debug then
		local function txt(v, n) return (tostring(v == nil and "" or v):gsub("%c", " "):sub(1, n)) end
		ctx.debug = {
			set = function(key, value)
				if type(key) ~= "string" or key == "" then return false, "debug.set(key, value): key is text" end
				key = txt(key, 24)
				if dbg.rows[key] == nil then
					if #dbg.order >= 16 then return false, "at most 16 debug rows" end
					dbg.order[#dbg.order + 1] = key
				end
				dbg.rows[key] = txt(value, 80)
				return true
			end,
			clear = function(key)
				if key == nil then dbg.rows, dbg.order = {}, {} return true end
				key = txt(key, 24)
				if dbg.rows[key] == nil then return false end
				dbg.rows[key] = nil
				for i = #dbg.order, 1, -1 do if dbg.order[i] == key then table.remove(dbg.order, i) end end
				return true
			end,
			note = function(text)
				dbg.notes[#dbg.notes + 1] = txt(text, 100)
				while #dbg.notes > 5 do table.remove(dbg.notes, 1) end
				return true
			end,
			show = function(on) dbg.shown = on ~= false return true end,
			on = function() return true end,
			-- the value as Lua text, as Extra Cover writes it to the log (in
			-- developer mode, once while it is unchanged); f.inspected() reads it
			inspect = function(value, label)
				if label == nil then label = "value" end
				if type(label) ~= "string" or #label > 40 or not label:match("^[%w_.%-]+$") then return false, "debug.inspect(value, label): the label is 1-40 letters, digits, _ . or -" end
				local text = inspectWrite(value, getmetatable)
				if dbg.last[label] == text then return true end
				if dbg.last[label] == nil then
					if dbg.labels >= 64 then return false, "at most 64 inspect labels" end
					dbg.labels = dbg.labels + 1
				end
				dbg.last[label] = text
				dbg.inspected[#dbg.inspected + 1] = { label, text }
				ctx.debug.note("inspect " .. label .. " = " .. text)
				return true
			end,
		}
	end

	-- ctx.ui, with Extra Cover's checks: only the properties hooks.json "props"
	-- adds, on a view model of that class, the value converted to its type. Make
	-- a pretend view model with f.viewModel("ClassName").
	local props = cfg.props or {}
	if next(props) then
		ctx.ui = { set = function(vm, name, value)
			if type(vm) ~= "table" or type(name) ~= "string" then return false, "ctx.ui.set(viewModel, name, value)" end
			local mt = getmetatable(vm)
			local d = type(mt) == "table" and props[rawget(mt, "__type") or false]
			local kind = d and d[name]
			if not kind then return false, tostring(name) .. " is not a property this feature added to that view model" end
			if kind == "string" then value = (tostring(value == nil and "" or value):gsub("%c", " "):sub(1, 256))
			elseif kind == "bool" then value = value and true or false
			elseif kind == "image" then
				-- in the game only a native object; here any table stands in for one
				local t = type(value)
				if value ~= nil and t ~= "userdata" and t ~= "table" then return false, name .. " takes a picture the game made (native.CNoesisTextureSource), or nil" end
			else
				value = tonumber(value)
				if not value or value ~= value or value == math.huge or value == -math.huge then return false, name .. " takes a number" end
				if kind == "int" then value = math.max(-2147483648, math.min(2147483647, math.floor(value))) end
			end
			rawset(vm, name, value)
			return true
		end }
	end
	-- ctx.now(): seconds. Here: the time the dt you pass f.update adds up to.
	ctx.now = function() return now end
	-- ctx.offline(matchInData): Extra Cover's test for an ordinary offline match
	-- (not online, co-op, ranked, nets, a tutorial or training, and one of the
	-- plain offline modes). Here as there: false unless the table you pass has a
	-- gameMode that is one of those modes (its name, e.g. "Career"; a game value
	-- whose tostring gives the name works too) and none of those flags.
	local OFFLINE_MODES = {}
	for _, m in ipairs({ "Casual", "Competition", "Tournament", "Tour", "Career", "Management", "Ashes", "TheHundred", "CaribbeanPremierLeague", "WorldChampionship" }) do OFFLINE_MODES[m] = true end
	ctx.offline = function(mid)
		local ok, yes = pcall(function()
			if mid == nil then return false end
			for _, k in ipairs({ "onlineMultiplayer", "onlineCoopMultiplayer", "localCoopMultiplayer", "rankedMatch", "onlineRankedMode", "isNets", "tutorialMode", "trainingMode" }) do
				if mid[k] then return false end
			end
			local gm = mid.gameMode
			return gm ~= nil and OFFLINE_MODES[tostring(gm)] == true
		end)
		return ok and yes == true
	end

	-- ctx.game.set, with Extra Cover's checks: only the fields hooks.json
	-- "writes" lists, plain values (nil, true/false, finite numbers, text up
	-- to 4096, a small table of those, copied). f.reset() puts each field back
	-- unless something changed it since, as Extra Cover does at a reset, a
	-- switch-off, or when an offline-only feature leaves an offline match.
	local wrote = setmetatable({}, { __mode = "k" })
	local function restore()
		for obj, rec in pairs(wrote) do
			for field, w in pairs(rec) do if rawequal(rawget(obj, field), w.val) then rawset(obj, field, w.orig) end end
		end
		wrote = setmetatable({}, { __mode = "k" })
	end
	-- whether the feature may act now (set below, once the match check is made)
	local actGate = { now = function() return true end }
	if #(cfg.writes or {}) > 0 then
		local allowed = {}
		for _, w in ipairs(cfg.writes) do allowed[w] = true end
		local function plain(v, depth)
			local t = type(v)
			if t == "nil" or t == "boolean" then return true, v end
			if t == "number" then return v == v and v ~= math.huge and v ~= -math.huge, v end
			if t == "string" then return #v <= 4096, v end
			-- a value the game made (an enum value, a vector): passed as it is
			if t == "userdata" then return true, v end
			if t == "table" and depth < 2 and getmetatable(v) == nil then
				local out, n = {}, 0
				for k, x in pairs(v) do
					n = n + 1
					local kt = type(k)
					if n > 64 or (kt ~= "string" and kt ~= "number") then return false end
					local good, c = plain(x, depth + 1)
					if not good then return false end
					out[k] = c
				end
				return true, out
			end
			return false
		end
		ctx.game = { set = function(obj, field, value)
			if type(obj) ~= "table" and type(obj) ~= "userdata" then return false, "ctx.game.set(object, field, value)" end
			if type(field) ~= "string" or not allowed[field] then return false, tostring(field) .. " is not a field this feature lists in writes" end
			if not actGate.now() then return false, "only in a match this feature may act in" end
			local good, v = plain(value, 0)
			if not good then return false, field .. " takes nil, true/false, a number, text, a game value or a small plain table" end
			local rec = wrote[obj]
			if not rec then rec = {} wrote[obj] = rec end
			if not rec[field] then rec[field] = { orig = rawget(obj, field) } end
			rawset(obj, field, v)
			rec[field].val = v
			return true
		end }
	end

	-- ctx.files, in memory with Extra Cover's limits: names a-z, 0-9, _ and -
	-- with an optional .extension (never a Windows device name), 4 MB a file,
	-- 16 MB and 64 files in all, 16 writes a second. Files a player put in the
	-- folder: load_feature{ files = { ["name.txt"] = "..." } } (readable, not
	-- listed, as in the game). What it wrote: f.files().
	local owned, unlisted, nfiles, total = {}, {}, 0, 0
	if cfg.files then
		local function okName(n)
			if type(n) ~= "string" or #n > 57 then return false end
			local stem, ext = n:match("^([%l%d][%l%d_%-]*)%.([%l%d]+)$")
			if not stem then stem, ext = n:match("^[%l%d][%l%d_%-]*$"), "" end
			if stem == nil or #stem > 48 or #ext > 8 then return false end
			if stem == "con" or stem == "prn" or stem == "aux" or stem == "nul" or stem:match("^com%d$") or stem:match("^lpt%d$") then return false end
			return true
		end
		local BADNAME = "a file name is a-z, 0-9, _ and -, with an optional .extension"
		for k, v in pairs(opts.files or {}) do assert(okName(k) and type(v) == "string", "load_feature files: " .. tostring(k)) unlisted[k] = v end
		local winT, winN = -1, 0
		local files = {}
		function files.read(name)
			if not okName(name) then return nil, BADNAME end
			local v = owned[name] or unlisted[name]
			if v == nil then return nil, "no such file" end
			return v
		end
		function files.write(name, text)
			if not okName(name) then return false, BADNAME end
			if type(text) ~= "string" then return false, "write(name, text)" end
			if #text > 4 * 1024 * 1024 then return false, "a file holds at most 4194304 bytes" end
			if now - winT >= 1 then winT, winN = now, 0 end
			if winN >= 16 then return false, "at most 16 writes a second" end
			local old = owned[name]
			if not old and nfiles >= 64 then return false, "at most 64 files" end
			if total - (old and #old or 0) + #text > 16 * 1024 * 1024 then return false, "the folder holds at most 16777216 bytes" end
			winN = winN + 1
			if not old then nfiles = nfiles + 1 end
			total = total - (old and #old or 0) + #text
			owned[name] = text
			unlisted[name] = nil
			return true
		end
		function files.remove(name)
			if not okName(name) then return false, BADNAME end
			if owned[name] then total = total - #owned[name] nfiles = nfiles - 1 owned[name] = nil end
			unlisted[name] = nil
			return true
		end
		function files.list() local out = {} for n in pairs(owned) do out[#out + 1] = n end table.sort(out) return out end
		function files.size() return total end
		ctx.files = files
	elseif opts.files then
		error("load_feature: files given, but feature.json has no \"files\": true", 2)
	end

	-- ctx.data: the files in your data/ folder, byte for byte.
	if next(cfg.data or {}) then
		local bytes = {}
		for name, file in pairs(cfg.data) do local h = assert(io.open(file, "rb")) bytes[name] = h:read("*a") h:close() end
		ctx.data = {
			read = function(name) if type(name) ~= "string" then return nil, "read(name)" end local v = bytes[name] if v == nil then return nil, "no data file called " .. name end return v end,
			list = function() local out = {} for n in pairs(bytes) do out[#out + 1] = n end table.sort(out) return out end,
			-- a .png in data/ as pixels: width, height, RGBA (decoded as Extra Cover decodes it)
			image = function(name)
				if type(name) ~= "string" then return nil, "image(name)" end
				local img = (cfg.images or {})[name]
				if not img then return nil, "no picture called " .. name .. " in data/ (a .png)" end
				local f = assert(io.open(img[3], "rb")) local px = f:read("*a") f:close()
				return img[1], img[2], px
			end,
		}
	end

	-- ctx.pictures: as in the game, a call returns a handle at once; it is
	-- "ready" (or "failed", with .why) at the next hook call (the game takes a
	-- few frames). Pretend objects: f.engine() for the game's engine,
	-- f.texture(w, h, pixels) for a texture the game made. f.reset() frees
	-- every picture; f.pictures() says how many are alive and working.
	local jobs, alive, nAlive, textures = {}, {}, 0, setmetatable({}, { __mode = "k" })
	local engines = setmetatable({}, { __mode = "k" })
	if cfg.pictures then
		local pictures = {}
		local function start(job)
			local working = 0
			for _ in pairs(jobs) do working = working + 1 end
			if working >= 8 then return nil, "at most 8 pictures at a time" end
			if nAlive >= 64 then return nil, "at most 64 pictures: release some" end
			local h = { state = "working" }
			jobs[h] = job
			return h
		end
		function pictures.fromPixels(engine, w, h, pixels)
			if not engines[engine] then return nil, "pass the game's engine first (from a hook's arguments; in tests, f.engine())" end
			w, h = tonumber(w), tonumber(h)
			if not w or not h or w ~= math.floor(w) or h ~= math.floor(h) or w < 1 or h < 1 or w > 2048 or h > 2048 or w * h > 1048576 then
				return nil, "a picture is 1-2048 pixels a side, at most 1048576 pixels"
			end
			if type(pixels) ~= "string" or #pixels ~= w * h * 4 then return nil, "pixels are width x height x 4 bytes (RGBA)" end
			return start({ kind = "from", w = w, h = h, pixels = pixels })
		end
		function pictures.readPixels(engine, texture)
			if not engines[engine] then return nil, "pass the game's engine first (from a hook's arguments; in tests, f.engine())" end
			local own = type(texture) == "table" and alive[texture]
			local tex = own and own.tex or textures[texture]
			if not tex then return nil, "readPixels(engine, texture): a texture the game made, or one of this feature's pictures" end
			return start({ kind = "read", tex = tex })
		end
		function pictures.release(h)
			if type(h) ~= "table" then return end
			if jobs[h] then jobs[h] = nil h.state, h.why = "failed", "released" end
			if alive[h] then alive[h] = nil nAlive = nAlive - 1 end
			h.picture = nil
		end
		function pictures.step() end
		ctx.pictures = pictures
	end
	local function stepPictures()
		for h, job in pairs(jobs) do
			jobs[h] = nil
			if job.kind == "from" then
				local tex = { width = job.w, height = job.h, pixels = job.pixels }
				alive[h] = { tex = tex }
				nAlive = nAlive + 1
				h.picture = setmetatable({ texture = tex }, { __type = "CNoesisTextureSource" })
				h.width, h.height, h.state = job.w, job.h, "ready"
			else
				h.pixels, h.width, h.height, h.state = job.tex.pixels, job.tex.width, job.tex.height, "ready"
			end
		end
	end
	local function freePictures()
		for h in pairs(jobs) do h.state, h.why = "failed", "reset" end
		jobs = {}
		for h in pairs(alive) do h.picture = nil end
		alive, nAlive = {}, 0
	end


	local errors = 0
	local f = { module = mod, ctx = ctx, log = log, game = game }
	function f.engine() local e = { getAsyncFileSystem = function() end } engines[e] = true return e end
	function f.texture(w, h, pixels)
		assert(type(pixels) == "string" and #pixels == w * h * 4, "f.texture(w, h, pixels): pixels are w x h x 4 bytes")
		local t = setmetatable({ textureId = 1 }, { __type = "CTexture" })
		textures[t] = { width = w, height = h, pixels = pixels }
		return t
	end
	function f.pictures() local working = 0 for _ in pairs(jobs) do working = working + 1 end return { alive = nAlive, working = working } end
	function f.files() local out = {} for k, v in pairs(owned) do out[k] = v end return out end
	function f.sounds() local out = {} for i, v in ipairs(sounds) do out[i] = v end return out end
	-- what the debug panel would show: { shown, rows = { {key, value}, ... }, notes = { ... } }
	function f.debug()
		local rows = {}
		for _, k in ipairs(dbg.order) do rows[#rows + 1] = { k, dbg.rows[k] } end
		local notes = {}
		for i, n in ipairs(dbg.notes) do notes[i] = n end
		return { shown = dbg.shown, rows = rows, notes = notes }
	end
	-- what ctx.debug.inspect wrote: f.inspected("label") is the latest text for
	-- that label (or nil), f.inspected() every { label, text } in order
	function f.inspected(label)
		if label ~= nil then return dbg.last[label] end
		local out = {}
		for i, v in ipairs(dbg.inspected) do out[i] = { v[1], v[2] } end
		return out
	end
	function f.playing() local out = {} for i, v in ipairs(own) do out[i] = v end return out end
	function f.stops() local out = {} for i, v in ipairs(stops) do out[i] = v end return out end
	function f.finishSound(name) local keep = {} for _, n in ipairs(own) do if n ~= name then keep[#keep + 1] = n end end own = keep end
	function f.gameSound(name, on) gameSounds[name] = on and true or nil end
	function f.viewModel(class)
		local d = props[class]
		if not d then error("f.viewModel: hooks.json props adds nothing to " .. tostring(class), 2) end
		local vm = setmetatable({}, { __type = class })
		-- as Extra Cover starts them: text "", bool false, numbers 0, an image nil
		for k, t in pairs(d) do
			if t == "string" then vm[k] = "" elseif t == "bool" then vm[k] = false elseif t ~= "image" then vm[k] = 0 end
		end
		return vm
	end
	function f.stored() local out = {} for k, v in pairs(data) do out[k] = v end return out end
	-- Calls as the hooks make them, with Extra Cover's rules: an error counts,
	-- 25 switch the feature off until the next reset, a call past the time limit
	-- switches it off for the session (f.stopped() says why).
	local stopped, off = nil, false
	-- The parts with a stand-in of their own (mock/parts/<part>.lua), given what
	-- they share: ctx and f to add to, the time that passed, whether the feature
	-- may act and is on, whether the ball is dead (f.ballDead(false) sends it
	-- live), and what to put back at a reset or a switch-off.
	local ballDead, mayAct, undos = true, function() return true end, {}
	local shared = {
		ctx = ctx, f = f,
		now = function() return now end,
		mayAct = function() return mayAct() end,
		on = function() return not off end,
		ballDead = function() function f.ballDead(v) ballDead = v ~= false end return function() return ballDead end end,
		undo = function(fn) undos[#undos + 1] = fn end,
	}
	for _, p in ipairs(cfg.parts or {}) do dofile(p.file)(shared, p.limits) end
	local function undo() restore() freePictures() own = {} for _, fn in ipairs(undos) do fn() end end
	local function stop(why) if not stopped then stopped = why off = true log[#log + 1] = "switched off for this session: " .. why undo() end end
	-- an optional hook's error (hk) counts for that hook alone: 25 switch off
	-- just that hook until the next reset, as in the game
	local hookErrors, hookOff = {}, {}
	local faults, lastFault = 0, nil
	local function fault(what, hk)
		log[#log + 1] = what
		faults, lastFault = faults + 1, what
		if hk then
			hookErrors[hk] = (hookErrors[hk] or 0) + 1
			if hookErrors[hk] >= MAX_ERRORS and not hookOff[hk] then hookOff[hk] = true log[#log + 1] = "hook " .. hk .. " switched off after " .. MAX_ERRORS .. " errors (it is optional: the rest of the feature keeps running)" end
			return
		end
		errors = errors + 1
		if errors >= MAX_ERRORS and not off then off = true log[#log + 1] = "switched off after " .. MAX_ERRORS .. " errors" undo() end
	end
	function f.stopped() return stopped end
	-- every error so far (optional hooks' too, never cleared) and the last one
	function f.faults() return faults, lastFault end
	-- f.off(): switched off (errors or time); f.off("prefix", name) and the
	-- like: that optional hook switched off by its own errors
	function f.off(how, event)
		if how == nil then return off end
		return hookOff[how .. ":" .. tostring(event)] == true
	end
	-- the share of the time it took: past HEAVY over WINDOW seconds, off for
	-- the session. The time that passed is the test's own or the game time its
	-- f.update(dt) calls stand for, whichever is more: a test has no frames
	-- between calls, so a long loop of quick updates is not "heavy".
	local cost = { win = os.clock(), sim = 0, used = 0 }
	local function charge(r)
		if r.stop then stop(r.stop) return end
		cost.used = cost.used + (r.took or 0)
		local t = os.clock()
		local passed = math.max(t - cost.win, now - cost.sim)
		if passed >= WINDOW then
			local share = cost.used / passed
			if share > HEAVY then stop(string.format("it took %d%% of the time for %.0f s (Extra Cover allows at most %d%%)", math.floor(share * 100 + 0.5), passed, HEAVY * 100)) end
			cost.win, cost.sim, cost.used = t, now, 0
		end
	end
	-- Where the feature may act. Tests start in an ordinary offline match;
	-- f.match{ offline = false } leaves it (a menu, an online or ranked match,
	-- nets...). Out of one, a call from a hook without runsIn "anywhere" does
	-- not reach the feature, what it changed goes back at its next call (in the
	-- game, the next frame: Extra Cover does the same), and a reset
	-- that came meanwhile is delivered before its next allowed call.
	local inMatch, wasAllowed, resetDue, settingsDue = true, true, false, false
	local pendingSettings   -- this feature's own: one test never sees another's
	local function allowed() return cfg.runsIn == "anywhere" or inMatch end
	mayAct = allowed
	actGate.now = allowed
	local function gate()
		if allowed() then wasAllowed = true return true end
		if wasAllowed then wasAllowed = false undo() end
		return false
	end
	function f.match(m)
		if type(m) ~= "table" or type(m.offline) ~= "boolean" then error("f.match{ offline = true or false }", 2) end
		inMatch = m.offline
	end
	-- How the hooks calling this way (call, and event if given) run: gated
	-- unless all of them have runsIn "anywhere", resetting first only if all of
	-- them have reset: true. No such hook: gated, no reset.
	-- The third answer is the hook's key when every such hook is optional
	-- (its errors then count for it alone).
	local function hookInfo(how, event)
		local any, gated, reset, optional = false, false, true, true
		for _, h in ipairs(cfg.hooks or {}) do
			if h.call == how and (event == nil or h.event == event) then
				any = true
				if not h.anywhere then gated = true end
				if not h.reset then reset = false end
				if not h.optional then optional = false end
			end
		end
		if not any then return true, false, nil end
		return gated, reset, optional and (how .. ":" .. tostring(event)) or nil
	end
	local function run(name, fn, hk, ...)
		local r = timed(name, fn, ...)
		charge(r)
		if not r[1] then fault(name .. ": " .. where(r[2]), hk) end
		return r
	end
	local lastAnswer
	local function dueReset()
		if not resetDue or not allowed() then return end
		resetDue = false
		-- settings that changed at that reset come first, as at any reset
		if settingsDue then settingsDue = false local sf = rawget(mod, "onSettings") if type(sf) == "function" then run("onSettings", sf, nil, settings) end end
		local rf = rawget(mod, "reset") if type(rf) == "function" then run("reset", rf, nil) end
	end
	local function callH(hk, gated, name, ...)
		lastAnswer = nil
		if off or (hk and hookOff[hk]) then return end
		if gated and name ~= "setup" and not gate() then if name == "reset" then resetDue = true end return end
		if name == "reset" then resetDue = false elseif name == "onSettings" then settingsDue = false elseif name ~= "setup" then dueReset() if off then return end end
		stepPictures()
		-- read raw, as Extra Cover reads them: a module metatable is never asked
		local fn = rawget(mod, name)
		-- a callback by its old name, as Extra Cover takes it
		if fn == nil and cfg.were[name] then fn = rawget(mod, cfg.were[name]) end
		if type(fn) ~= "function" then return end
		local r = run(name, fn, hk, ...)
		-- what it answered, for the few callers that read it (f.page)
		lastAnswer = r and r[1] and r[2] or nil
	end
	local function call(name, ...) return callH(nil, true, name, ...) end
	-- f.setMatch{ innings = 1, overs = 3, balls = 2, runs = 24, wickets = 1, striker = { name = "...", runs = 10, balls = 8 }, ... }
	function f.setMatch(t)
		if not cfg.match then error("f.setMatch: feature.json has no \"match\": true", 2) end
		matchNow = t
	end
	function f.setSettings(t)
		if type(t) ~= "table" then error("f.setSettings{ key = value, ... }", 2) end
		local next = {}
		for k, v in pairs(t) do
			local c = (cfg.controls or {})[k]
			if not c then error("f.setSettings: feature.json has no control for \"" .. tostring(k) .. "\"", 2) end
			local fits
			if c.kind == "number" then fits = type(v) == "number" and v >= c.min and v <= c.max
			elseif c.kind == "toggle" then fits = type(v) == "boolean"
			elseif c.kind == "choice" then fits = false for _, ch in ipairs(c.choices) do if v == ch then fits = true end end
			elseif c.kind == "text" then
				-- as Extra Cover: maxLength characters, 4 bytes each at most,
				-- no control, C1 or line-separator characters
				fits = type(v) == "string" and #v <= c.maxLength * 4 and select(2, v:gsub("[^\128-\191]", "")) <= c.maxLength
					and not v:find("[%z\1-\31\127]") and not v:find("\194[\128-\159]") and not v:find("\226\128[\168\169]")
			elseif c.kind == "colour" then fits = type(v) == "string" and v:match("^#%x%x%x%x%x%x$") ~= nil end
			if not fits then error("f.setSettings: " .. tostring(v) .. " does not fit the control \"" .. k .. "\"", 2) end
			next[k] = v
		end
		pendingSettings = pendingSettings or {}
		for k, v in pairs(next) do pendingSettings[k] = v end
		return next
	end
	-- f.menu{ key = value }: the player changes settings on the feature's page
	-- in the pause menu: numbers, switches and choices, taken at once, in the
	-- middle of a match. Offered only where the feature may act.
	if cfg.menu then
		function f.menu(t)
			if not allowed() then error("f.menu: the page shows only in matches this feature may act in", 2) end
			for k in pairs(type(t) == "table" and t or {}) do
				local c = (cfg.controls or {})[k]
				if c and (c.kind == "text" or c.kind == "colour") then error("f.menu: \"" .. k .. "\" is a " .. c.kind .. " control: players change it in Extra Cover, not in the pause menu", 2) end
			end
			local now = f.setSettings(t)
			for k, v in pairs(now) do
				pendingSettings[k] = nil
				if settings[k] ~= v then settings[k] = v settingsDue = true call("onSettings", settings) end
			end
		end
	end
	-- A change taken while the feature is switched off or may not act stays
	-- due until onSettings has run (at the next allowed reset), as in the game.
	local function takeSettings()
		if pendingSettings then
			for k, v in pairs(pendingSettings) do if settings[k] ~= v then settings[k] = v settingsDue = true end end
			pendingSettings = nil
		end
		if settingsDue then call("onSettings", settings) end
	end
	function f.press(name)
		if not inputNames[name] then error("f.press: feature.json \"input\" does not name " .. tostring(name), 2) end
		if STICKS[name] then error("f.press: " .. name .. " is a stick: it has a value (f.axis), not presses", 2) end
		local was = held[name]
		held[name] = true
		local out = call("onInput", name)
		held[name] = was
		return out
	end
	function f.release(name)
		if not inputNames[name] then error("f.release: feature.json \"input\" does not name " .. tostring(name), 2) end
		if STICKS[name] then error("f.release: " .. name .. " is a stick: it has a value (f.axis), not presses", 2) end
		held[name] = nil
		return call("onInputRelease", name)
	end
	function f.axis(name, v)
		if not inputNames[name] then error("f.axis: feature.json \"input\" does not name " .. tostring(name), 2) end
		if not VALUES[name] then error("f.axis: " .. name .. " is a button: only the sticks and l2/r2 have values", 2) end
		v = tonumber(v) or 0
		if v ~= v then v = 0 elseif v > 1 then v = 1 elseif v < -1 then v = -1 end
		axisValues[name] = v
	end
	function f.hold(name, on)
		if not inputNames[name] then error("f.hold: feature.json \"input\" does not name " .. tostring(name), 2) end
		held[name] = on ~= false or nil
	end
	-- a reset, as at the start of a match: what the feature changed goes back,
	-- its error count and an error switch-off are cleared (a time stop is not)
	local function doReset() undo() errors = 0 off = stopped ~= nil hookErrors, hookOff = {}, {} takeSettings() call("reset") end
	-- load_feature{ replay = true } (a trace's replay): the trace holds every
	-- reset the game made, so a hook with reset: true does not add one
	local autoReset = opts.replay ~= true
	function f.update(dt, ...)
		local gated, reset, hk = hookInfo("update")
		if reset and autoReset then doReset() end
		now = now + (tonumber(dt) or 0)
		callH(hk, gated, "update", dt, ...)
	end
	-- time passes and no hook is called (f.update also calls the feature's update)
	function f.wait(seconds) now = now + (tonumber(seconds) or 0) end
	function f.event(name, ...)
		local gated, reset, hk = hookInfo("event", name)
		if reset and autoReset then doReset() end
		callH(hk, gated, "onHook", name, ...)
	end
	function f.reset() doReset() end
	-- a game event, as Extra Cover passes it: the event's name, then what the game sends
	function f.gameEvent(name, ...) call("onGameEvent", name, ...) end
	-- f.moment(name, info): a match moment hooks.json names (moments), as Extra
	-- Cover delivers it: onMoment(name, info), info a fresh table of plain values.
	-- A field that moment never has, or of another type, is a mistake in the test.
	local momentNames = {}
	for _, m in ipairs(cfg.moments or {}) do momentNames[m] = true end
	function f.moment(name, info)
		if not momentNames[name] then error("f.moment: hooks.json \"moments\" does not name " .. tostring(name), 2) end
		if info ~= nil and type(info) ~= "table" then error("f.moment(name, { field = value })", 2) end
		local has, given = cfg.momentInfo[name] or {}, {}
		for k, v in pairs(info or {}) do
			local want = has[k]
			if not want then
				local list = {}
				for x in pairs(has) do list[#list + 1] = x end
				table.sort(list)
				error("f.moment: \"" .. name .. "\" never has \"" .. tostring(k) .. "\" (" .. (#list > 0 and "it has " .. table.concat(list, ", ") or "it brings an empty table") .. ")", 2)
			end
			local fits = type(v) == want.type
			if fits and want.values then fits = false for _, x in ipairs(want.values) do if x == v then fits = true end end end
			if not fits then error("f.moment: " .. name .. "." .. k .. " is " .. (want.values and "one of " .. table.concat(want.values, ", ") or "a " .. want.type) .. ", not " .. tostring(v), 2) end
			given[k] = v
		end
		return call("onMoment", name, given)
	end
	-- prefix / postfix, as Extra Cover reads their answers: a verb it accepts
	-- and the values after it, or nil for "the game's own way". An error or a
	-- verb it does not accept counts as an error and gives nil.
	local function filter(fname, verbs, name, ...)
		local gated, reset, hk = hookInfo(fname, name)
		-- a hook marked reset resets first, as each of its calls does in the game
		if reset and autoReset then doReset() end
		if off or (hk and hookOff[hk]) or (gated and not gate()) then return nil end
		dueReset()
		if off then return nil end
		stepPictures()
		local fn = rawget(mod, fname)
		if type(fn) ~= "function" then return nil end
		local packed = run(fname, fn, hk, name, ...)   -- called exactly once
		if off and stopped then return nil end
		local count = packed.n
		local ok, verb = packed[1], packed[2]
		if not ok then return nil end
		if verb == nil or verb == false then return nil end
		if not verbs[verb] then fault(fname .. ": answered " .. tostring(verb), hk) return nil end
		return unpack(packed, 2, count)
	end
	function f.prefix(name, ...) return filter("prefix", { skip = true, args = true }, name, ...) end
	function f.postfix(name, results, ...) return filter("postfix", { replace = true }, name, results, ...) end
	-- a hold hook, as Extra Cover runs it: true while the game is held (its
	-- function would not run), false when it goes on. The hook's max is Extra
	-- Cover's limit: past it the game goes on whatever M.hold answers, until
	-- M.hold has let go once; over 2 s without a call starts the count afresh.
	-- Time is the dt you pass f.update, as for ctx.now. (f.hold is a button.)
	local holds = {}
	function f.holdAnswer(name, ...) return filter("hold", { hold = true }, name, ...) end
	function f.holding(name, ...)
		local max
		for _, h in ipairs(cfg.hooks or {}) do if h.call == "hold" and h.event == name then max = h.max end end
		if not max then error("f.holding: hooks.json has no hold hook with event " .. tostring(name), 2) end
		local s = holds[name] or {}
		holds[name] = s
		if f.holdAnswer(name, ...) ~= "hold" then s.since, s.last, s.spent = nil, nil, nil return false end
		if s.last and now - s.last > 2 then s.since, s.spent = nil, nil end
		s.last, s.since = now, s.since or now
		if not s.spent and now - s.since >= max then s.spent = true log[#log + 1] = "hold " .. name .. ": let go at its limit of " .. max .. " s" end
		return not s.spent
	end
	-- a line hook (hooks.json "lines"), as Extra Cover reads M.line's answer:
	-- "set", values (new values for its locals, in order) or, only for a line
	-- hook with canReturn, "return", values. Pass the locals in hooks.json order.
	function f.line(name, ...)
		local canReturn = (cfg.lines or {})[name]
		if canReturn == nil then error("f.line: hooks.json has no line hook with event " .. tostring(name), 2) end
		return filter("line", canReturn and { set = true, ["return"] = true } or { set = true }, name, ...)
	end
	function f.errors() return errors end
	-- f.draw(dt): calls draw(canvas, dt) as each frame does and returns what it
	-- drew: { boxes = { {x, y, w, h, colour}, ... }, texts = { {x, y, text, size, align, width, colour}, ... },
	-- images = { {texture or picture, x, y, w, h, alpha, crop, colour}, ... } }, with Extra Cover's caps (64 boxes,
	-- 32 texts, 120 characters, 16 images) and clamping.
	-- The canvas does nothing outside draw(), as in the game.
	local frame
	local function n(v, lo, hi, d) v = tonumber(v) if not v or v ~= v then return d end if v < lo then return lo end if v > hi then return hi end return v end
	local function rgba(c)
		if type(c) ~= "table" then return { 1, 1, 1, 1 } end
		return { n(c[1], 0, 1, 1), n(c[2], 0, 1, 1), n(c[3], 0, 1, 1), n(c[4], 0, 1, 1) }
	end
	local canvas = { width = 1920, height = 1080 }
	function canvas.box(x, y, w, h, colour)
		if not frame or #frame.boxes >= frame.caps.boxes then return false end
		frame.boxes[#frame.boxes + 1] = { x = n(x, -1920, 3840, 0), y = n(y, -1080, 2160, 0), w = n(w, 0, 3840, 0), h = n(h, 0, 2160, 0), colour = rgba(colour) }
		return true
	end
	local SIZES, ALIGNS = cfg.textSizes, { left = "left", centre = "centre", center = "centre", right = "right" }
	function canvas.text(x, y, text, opts)
		if not frame or #frame.texts >= frame.caps.texts then return false end
		if type(opts) ~= "table" then opts = {} end
		frame.texts[#frame.texts + 1] = { x = n(x, -1920, 3840, 0), y = n(y, -1080, 2160, 0),
			text = (tostring(text == nil and "" or text):gsub("%c", " "):sub(1, 120)),
			size = SIZES[opts.size] and opts.size or "small", align = ALIGNS[opts.align] or "left",
			width = n(opts.width, 1, 1920, 600), colour = rgba(opts.colour) }
		return true
	end
	-- canvas.image(src, x, y, w, h, opts): a name from the game's UI textures
	-- (the mock cannot know which names the game has: any plain name draws) or
	-- one of this feature's ready pictures; 16 a frame. On in Extra Cover
	-- since it was seen in game (2026-12-13); load_feature{ images = false }
	-- draws as an older Extra Cover does, where it returns false.
	local imagesOn = opts.images ~= false
	function canvas.image(src, x, y, w, h, opts)
		if not frame then return false end
		if not cfg.imagesWanted and not frame.page then return false, 'feature.json has no "overlayImages": true' end
		if not imagesOn then return false, "images on the overlay are not switched on in this Extra Cover" end
		if #frame.images >= frame.caps.images then return false end
		local entry
		if type(src) == "string" then
			if #src > 80 or not src:match("^[%a_][%w_]*$") then return false, "not the name of one of the game's UI textures" end
			entry = { texture = src }
		else
			if not (type(src) == "table" and alive[src]) then return false, "not a ready picture of this feature's: pass the handle from ctx.pictures.fromPixels itself (not its .picture), once its state is \"ready\"" end
			entry = { picture = src }
		end
		if type(opts) ~= "table" then opts = {} end
		-- opts.crop = { u0, v0, u1, v1 }: one cell of an image sheet (0-1, top
		-- left to bottom right); a bad one draws nothing and says why, as in
		-- Extra Cover. opts.colour = { r, g, b } tints the picture.
		if opts.crop ~= nil then
			local c = opts.crop
			if type(c) ~= "table" then return false, "crop is { u0, v0, u1, v1 }" end
			local u0, v0, u1, v1 = tonumber(c[1]), tonumber(c[2]), tonumber(c[3]), tonumber(c[4])
			if not (u0 and v0 and u1 and v1) or u0 < 0 or v0 < 0 or u1 > 1 or v1 > 1 or u1 <= u0 or v1 <= v0 then return false, "crop is { u0, v0, u1, v1 }, each 0-1, u0 < u1 and v0 < v1" end
			entry.crop = { u0, v0, u1, v1 }
		end
		if opts.colour ~= nil then local c = rgba(opts.colour) entry.colour = { c[1], c[2], c[3] } end
		entry.x, entry.y, entry.w, entry.h = n(x, -1920, 3840, 0), n(y, -1080, 2160, 0), n(w, 0, 3840, 0), n(h, 0, 2160, 0)
		entry.alpha = n(opts.alpha, 0, 1, 1)
		frame.images[#frame.images + 1] = entry
		return true
	end
	function f.draw(dt)
		if not cfg.overlay then error("f.draw: feature.json has no \"overlay\": true", 2) end
		frame = { boxes = {}, texts = {}, images = {}, refused = {}, caps = { boxes = 64, texts = 32, images = 16 } }
		call("draw", canvas, dt or 0)
		local out = frame
		frame = nil
		out.caps = nil
		return out
	end
	-- f.page(page, dt): calls drawPage(canvas, page, dt) as Extra Cover would while
	-- the game shows its scorecard or innings report ("page": true; proposal,
	-- extracover-sdk#39). page = { screen = "scorecard" | "inningsReport",
	-- innings = n, batting = true/false }, a fresh copy each call. Returns what it
	-- drew, as f.draw does, with the page's own caps (400 boxes, 200 texts,
	-- 16 images), and .hidesGame: true when drawPage answered true (the game's
	-- own page is not drawn that frame).
	local SCREENS = { scorecard = true, inningsReport = true }
	function f.page(page, dt)
		if not cfg.page then error("f.page: feature.json has no \"page\": true", 2) end
		page = type(page) == "table" and page or {}
		local screen = page.screen == nil and "scorecard" or page.screen
		if not SCREENS[screen] then error("f.page: screen is \"scorecard\" or \"inningsReport\"", 2) end
		local info = { screen = screen, innings = tonumber(page.innings) or 1, batting = page.batting ~= false }
		frame = { boxes = {}, texts = {}, images = {}, refused = {}, caps = { boxes = 400, texts = 200, images = 16 }, page = true }
		call("drawPage", canvas, info, dt or 0)
		local answer = lastAnswer
		local out = frame
		frame = nil
		out.caps, out.page = nil, nil
		out.hidesGame = answer == true
		return out
	end
	-- an image that is refused draws nothing and only its answer says why: keep
	-- the reason with the frame, so preview can show it
	local drawImage = canvas.image
	function canvas.image(...)
		local ok, why = drawImage(...)
		if not ok and why and frame then frame.refused[#frame.refused + 1] = why end
		return ok, why
	end
	callH(nil, false, "setup", ctx)
	return f
end

local tests = {}
local function test(name, fn) tests[#tests + 1] = { name = name, fn = fn } end
local function expect(cond, msg) if not cond then error(msg or "expected true", 2) end end
local function expect_eq(a, b, msg)
	if a ~= b then error((msg and msg .. ": " or "") .. "expected " .. tostring(b) .. ", got " .. tostring(a), 2) end
end
local function expect_near(a, b, eps, msg)
	if type(a) ~= "number" or math.abs(a - b) > (eps or 1e-6) then
		error((msg and msg .. ": " or "") .. "expected about " .. tostring(b) .. ", got " .. tostring(a), 2)
	end
end

-- game_value(fields, name): a stand-in for a value the game makes (an enum
-- value, a vector): userdata, as in the game, reading its fields and methods
-- from `fields`. name is what tostring gives.
local function game_value(fields, name)
	local v = newproxy(true)
	local mt = getmetatable(v)
	mt.__index = fields or {}
	mt.__tostring = function() return tostring(name or "game value") end
	return v
end

-- scene(name, fn) (ec-feature preview, test/preview.lua): fn sets the
-- feature up as it should look and returns it (load_feature, then events,
-- f.setMatch, f.press ...); preview draws it. Ignored by ec-feature test.
local scenes = {}
local function scene(name, fn)
	if type(name) ~= "string" or type(fn) ~= "function" then error('scene("name", function() ... return f end)', 2) end
	scenes[#scenes + 1] = { name = name, fn = fn }
end

-- screen(name, [file,] fn) (ec-feature preview, test/preview.lua): fn
-- returns the values the screen shows (its view model as a table: the
-- feature's own properties set as its hooks set them, the game's as you
-- give them); preview draws the screen ui.json edits with them. file: the
-- screen (views/hud/prematchhud.xaml) when the feature edits more than one.
local screens = {}
local function screen(name, a, b)
	local file, fn = a, b
	if type(a) == "function" then file, fn = nil, a end
	if type(name) ~= "string" or type(fn) ~= "function" or (file ~= nil and type(file) ~= "string") then error('screen("name", [file,] function() ... return values end)', 2) end
	screens[#screens + 1] = { name = name, file = file, fn = fn }
end

local api = { scene = scene, screen = screen, test = test, expect = expect, expect_eq = expect_eq, expect_near = expect_near, load_feature = load_feature, game_value = game_value, fixtures = fixtures }
for _, file in ipairs(cfg.tests) do
	local chunk, err = loadfile(file)
	if not chunk then print("FAIL " .. file .. ": " .. tostring(err)) os.exit(1) end
	setfenv(chunk, setmetatable(copy(api), { __index = SAFE }))
	local ran, why = pcall(chunk)
	if not ran then print("FAIL " .. file .. ": " .. tostring(why)) os.exit(1) end
end
-- traces/*.trace (ec-feature trace): the calls that reached the feature in
-- the game, replayed in order with what the game passed. Each answer and
-- error must be as it was. What the feature reads by itself (ctx.match, the
-- store, time, update) is the test's, not the game's.
-- replay(list): every call checked against the game. replay(list, upto)
-- (ec-feature preview --trace): the first `upto` calls, unchecked, and the
-- feature as they left it.
local function replay(list, upto)
	local recs = {}
	for i = 2, #list do recs[#recs + 1] = list[i] end
	local first = recs[1]
	local settings = first and first.call == "setup" and type(first.args) == "table" and type(first.args[1]) == "table" and first.args[1] or nil
	local start = {}
	for k, v in pairs(settings or {}) do if cfg.settings[k] ~= nil and type(v) == type(cfg.settings[k]) then start[k] = v end end
	local f = load_feature{ settings = start, replay = true }
	local shown, count = {}, 0
	local function differs(r, what)
		count = count + 1
		if #shown < 8 then shown[#shown + 1] = string.format("  #%d %s%s: %s", tonumber(r.seq) or 0, tostring(r.call), r.name ~= nil and (" " .. tostring(r.name)) or "", what) end
	end
	local function text(v) local t = inspectWrite(v, nil) if #t > 160 then t = t:sub(1, 157) .. "..." end return t end
	for i, r in ipairs(recs) do
		if upto and i > upto then break end
		local args = type(r.args) == "table" and r.args or { n = 0 }
		local n = tonumber(args.n) or #args
		local before = f.faults()
		local got, why = nil, nil
		local ok, err = pcall(function()
			if r.call == "reset" then
				if type(args[1]) == "table" then
					local change = {}
					for k, v in pairs(args[1]) do if (cfg.controls or {})[k] and settings and v ~= f.ctx.settings[k] then change[k] = v end end
					if next(change) then pcall(f.setSettings, change) end
				end
				f.reset()
			elseif r.call == "event" then f.event(r.name, unpack(args, 1, n))
			elseif r.call == "gameEvent" then f.gameEvent(r.name, unpack(args, 1, n))
			elseif r.call == "moment" then
				-- a trace may be from a newer Extra Cover, which says more
				local known, has = {}, cfg.momentInfo[r.name] or {}
				for k, v in pairs(type(args[1]) == "table" and args[1] or {}) do if has[k] then known[k] = v end end
				f.moment(r.name, known)
			elseif r.call == "input" then f.press(r.name)
			elseif r.call == "release" then f.release(r.name)
			elseif r.call == "prefix" or r.call == "postfix" or r.call == "line" or r.call == "hold" then
				local res = { n = 0 }
				local function keep(...) res = { n = select("#", ...), ... } end
				keep((r.call == "hold" and f.holdAnswer or f[r.call])(r.name, unpack(args, 1, n)))
				if res.n == 0 or res[1] == nil or res[1] == false then got = false else got = res end
			end
		end)
		local after, last = f.faults()
		if not ok then why = tostring(err) elseif after > before then why = last end
		if r.call ~= "setup" then
			if why and r.error == nil then differs(r, "an error now, none in the game: " .. tostring(why))
			elseif not why and r.error ~= nil then differs(r, "no error now; in the game: " .. tostring(r.error))
			elseif not why and r.answer ~= nil and got ~= nil and text(got) ~= text(r.answer) then differs(r, "answered " .. text(got) .. ", in the game " .. text(r.answer)) end
		end
	end
	if upto then return f, #recs end
	if count > 0 then
		error(string.format("%d of %d calls differ from the game:\n%s%s\n  (a trace holds values, not the game's functions: a call to one, obj:method(), fails in a replay. What the feature reads by itself, ctx.match, the store and time, is the test's.)", count, #recs, table.concat(shown, "\n"), count > #shown and string.format("\n  (%d more)", count - #shown) or ""), 0)
	end
end
for _, tr in ipairs(cfg.traces or {}) do
	local chunk, err = loadfile(tr.file)
	if not chunk then print("FAIL " .. tr.name .. ": " .. tostring(err)) os.exit(1) end
	setfenv(chunk, {})
	local ran, list = pcall(chunk)
	if not ran or type(list) ~= "table" then print("FAIL " .. tr.name .. ": not a trace") os.exit(1) end
	test(string.format("replay %s (%d calls%s)", tr.name, #list - 1, tr.cut > 0 and string.format(", %d with values cut short", tr.cut) or ""), function() replay(list) end)
end
-- The lifecycle check: every feature, after its own tests and traces, through
-- what each match brings in the game, whatever it hooks: the menus before a
-- match, the start of the innings (no batters or bowler yet), play, every
-- value each setting allows, the innings break, the end of the match and the
-- menus, an online match, a second match, and a restart of the game with the
-- saved data read back, garbage included (players can edit it). A phase fails
-- if the feature raises an error, switches off or is stopped by the time
-- limit there. Only what the SDK itself knows is driven: never invented game
-- objects, so a pass here is not a pass in the game, and a failure is a real one.
-- an ordinary field for the lifecycle check and preview --match: two batters,
-- the bowler at his mark, the keeper and nine fielders; the ball in his hand
local function standIn(f, m)
	if not cfg.players then return end
	if type(m) ~= "table" or not m.striker then f.setPlayers(nil) f.setBall(nil) return end
	local n = function(p) return type(p) == "table" and p.name or nil end
	local l = { { id = 1, side = "batting", role = "striker", name = n(m.striker), at = { 0.5, 0, -9 }, facing = { 0, 1 } },
		{ id = 2, side = "batting", role = "nonStriker", name = n(m.nonStriker), at = { -1.2, 0, 9 }, facing = { 0, -1 } },
		{ id = 12, side = "fielding", role = "bowler", name = n(m.bowler), at = { 1, 0, 26 }, facing = { 0, -1 } },
		{ id = 13, side = "fielding", role = "keeper", name = "K Keeper", at = { 0.3, 0, -21 }, facing = { 0, 1 } } }
	for i, p in ipairs{ { 4, -20 }, { 24, -12 }, { 26, 14 }, { 14, 30 }, { -16, 30 }, { -26, 10 }, { -24, -14 }, { 48, -38 }, { -50, -34 } } do
		l[#l + 1] = { id = 13 + i, side = "fielding", name = "Fielder " .. i, at = { p[1], 0, p[2] }, facing = { 0, 1 } }
	end
	f.setPlayers(l) f.setBall{ 1, 1.2, 26 }
end
local lifeTests = {}
if cfg.lifecycle then
	local f
	local function frames(n) if cfg.overlay then for _ = 1, n do f.draw(1 / 60) end end end
	local function phase(name, fn)
		lifeTests[#lifeTests + 1] = { name = "lifecycle: " .. name, fn = function()
			if not f then f = load_feature{} end
			-- f.faults never clears (a reset clears f.errors, as Extra Cover does);
			-- a restart's new load starts its own count
			local was = f
			local before = (f.faults())
			fn()
			if f ~= was then before = 0 end
			local n, last = f.faults()
			if n > before then error(string.format("%d error(s); the last: %s", n - before, tostring(last)), 0) end
			if f.off() then error("switched off: " .. tostring(last), 0) end
			if f.stopped() then error("stopped by the time limit: " .. tostring(f.stopped()), 0) end
		end }
	end
	local function setMatch(t) if cfg.match then f.setMatch(t) end standIn(f, t) end
	local BAT, BOWL = "Home XI", "Away XI"
	local function innings(i, overs)
		return { innings = i, overs = overs, balls = 2, runs = 40 + overs * 7, wickets = 1, freeHit = false, completed = false,
			battingTeam = i == 1 and BAT or BOWL, fieldingTeam = i == 1 and BOWL or BAT, maxOvers = 20, ballsPerOver = 6, target = i == 2 and 181 or nil,
			striker = { name = "A Batter", runs = 21, balls = 17 }, nonStriker = { name = "B Batter", runs = 9, balls = 11 },
			bowler = { name = "C Bowler", overs = 2, wickets = 1, runs = 14 } }
	end
	phase("menus before a match", function()
		f.match{ offline = false } frames(30) f.match{ offline = true }
	end)
	phase("the innings starts: no batters or bowler yet", function()
		setMatch(nil) frames(10)
		setMatch({ innings = 1, overs = 0, balls = 0, runs = 0, wickets = 0, battingTeam = BAT, fieldingTeam = BOWL }) frames(30)
	end)
	phase("play, with every key and button", function()
		setMatch(innings(1, 3)) frames(30)
		local sticks = { ["ljoy-x"] = true, ["ljoy-y"] = true, ["rjoy-x"] = true, ["rjoy-y"] = true }
		for _, k in ipairs(cfg.input or {}) do
			if sticks[k] then
				if f.axis then for _, v in ipairs({ -1, 1, 0 }) do f.axis(k, v) frames(2) end end
			else
				f.press(k) f.hold(k, true) frames(20) f.hold(k, false)
				if f.release then f.release(k) end
				frames(5)
				if (k == "l2" or k == "r2") and f.axis then f.axis(k, 1) frames(2) f.axis(k, 0) end
			end
		end
	end)
	if cfg.moments and #cfg.moments > 0 then
		phase("every match moment it listens for", function()
			setMatch(innings(1, 3))
			-- with all it can say, then with nothing (any value can be nil)
			for _, m in ipairs(cfg.moments) do
				local full = {}
				for k, want in pairs(cfg.momentInfo[m] or {}) do
					if want.values then full[k] = want.values[1] elseif want.type == "boolean" then full[k] = true elseif want.type == "number" then full[k] = 1 else full[k] = "A Player" end
				end
				f.moment(m, full) frames(5)
				f.moment(m) frames(5)
			end
		end)
	end
	-- every value each control allows: its ends and middle, each choice, empty
	-- and full text, black and white
	local function values(c)
		if c.kind == "number" then return { c.min, c.max, (c.min + c.max) / 2 } end
		if c.kind == "toggle" then return { true, false } end
		if c.kind == "choice" then return c.choices end
		if c.kind == "text" then return { "", string.rep("W", c.maxLength or 32), "Ünïcödé" } end
		if c.kind == "colour" then return { "#000000", "#FFFFFF", "#4A8BF5" } end
		return {}
	end
	local keys = {}
	for k in pairs(cfg.controls or {}) do keys[#keys + 1] = k end
	table.sort(keys)
	if #keys > 0 then
		if cfg.menu then
			phase("settings changed in the pause menu, in the middle of a match", function()
				setMatch(innings(1, 4)) frames(5)
				for _, k in ipairs(keys) do
					local c = cfg.controls[k]
					if c.kind == "number" or c.kind == "toggle" or c.kind == "choice" then
						for _, v in ipairs(values(c)) do f.menu{ [k] = v } frames(5) end
					end
				end
			end)
		end
		phase("every value each setting allows", function()
			for _, k in ipairs(keys) do
				for _, v in ipairs(values(cfg.controls[k])) do
					local ok = pcall(f.setSettings, { [k] = v })
					if ok then f.reset() setMatch(innings(1, 4)) frames(5) end
				end
			end
		end)
	end
	phase("the innings break", function()
		setMatch({ innings = 1, overs = 20, balls = 0, runs = 180, wickets = 6, battingTeam = BAT, fieldingTeam = BOWL, maxOvers = 20, ballsPerOver = 6 }) frames(10)
		setMatch({ innings = 2, overs = 0, balls = 0, runs = 0, wickets = 0, battingTeam = BOWL, fieldingTeam = BAT, maxOvers = 20, ballsPerOver = 6, target = 181 }) frames(10)
		setMatch(innings(2, 1)) frames(20)
	end)
	phase("the match ends, back to the menus", function()
		local done = innings(2, 19) done.completed = true
		setMatch(done) frames(30)
		f.match{ offline = false } setMatch(nil) frames(30)
	end)
	phase("an online match: an offline feature does nothing there", function()
		setMatch(innings(1, 2)) frames(30) f.match{ offline = true }
	end)
	phase("a second match", function()
		f.reset() setMatch(nil) frames(5) setMatch(innings(1, 1)) frames(30)
	end)
	if cfg.store then
		phase("the game restarts: saved data read back", function()
			local saved = f.stored()
			f = load_feature{ store = saved }
			setMatch(innings(1, 1)) frames(20)
		end)
		phase("the game restarts: saved data a player edited", function()
			local saved, junk = f.stored(), {}
			local other = { number = "edited", string = 12345, boolean = "yes" }
			for k, v in pairs(saved) do junk[k] = other[type(v)] or false end
			f = load_feature{ store = junk }
			setMatch(innings(1, 1)) frames(20)
		end)
	end
end
-- ec-feature preview: draw each scene and write what it drew as JSON
if cfg.preview then
	local function esc(v) return (v:gsub('[%c"\\]', function(c) return string.format("\\u%04x", c:byte()) end)) end
	local B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
	local function b64(data)
		local out = {}
		for i = 1, #data, 3 do
			local a, b, c = data:byte(i, i + 2)
			local n = a * 65536 + (b or 0) * 256 + (c or 0)
			local q = { math.floor(n / 262144) % 64, math.floor(n / 4096) % 64, math.floor(n / 64) % 64, n % 64 }
			out[#out + 1] = B64:sub(q[1] + 1, q[1] + 1) .. B64:sub(q[2] + 1, q[2] + 1) .. (b and B64:sub(q[3] + 1, q[3] + 1) or "=") .. (c and B64:sub(q[4] + 1, q[4] + 1) or "=")
		end
		return table.concat(out)
	end
	local json
	local function isArray(t) local n = 0 for _ in pairs(t) do n = n + 1 end return n == #t end
	json = function(v)
		local t = type(v)
		if t == "number" then return (v ~= v or v == math.huge or v == -math.huge) and "0" or string.format("%.4f", v):gsub("%.?0+$", "") end
		if t == "boolean" then return tostring(v) end
		if t == "string" then return '"' .. esc(v) .. '"' end
		if t == "table" then
			local out = {}
			if isArray(v) then for i = 1, #v do out[i] = json(v[i]) end return "[" .. table.concat(out, ",") .. "]" end
			for k, x in pairs(v) do out[#out + 1] = '"' .. esc(tostring(k)) .. '":' .. json(x) end
			return "{" .. table.concat(out, ",") .. "}"
		end
		return "null"
	end
	local MAX_PIXELS = 512 * 512
	if cfg.preview.trace then
		local tr = cfg.traces[1]
		local chunk = tr and loadfile(tr.file)
		if chunk then setfenv(chunk, {}) end
		local ran, list = false, nil
		if chunk then ran, list = pcall(chunk) end
		if ran and type(list) == "table" then
			local at = tonumber(cfg.preview.at)
			local total = #list - 1
			scene(string.format("%s, after %d of %d calls", tr.name, math.min(at or total, total), total), function() return (replay(list, at or total)) end)
		else
			scene(tostring(tr and tr.name or "trace"), function() error("not a trace", 0) end)
		end
	end
	if #scenes == 0 and cfg.overlay and not cfg.preview.match then scene("as it loads", function() return load_feature{} end) end
	-- plain values only (a view model's own fields), at most 8 deep and 4000 in all
	local function plain(v, depth, budget)
		local t = type(v)
		if t == "string" or t == "boolean" then return v end
		if t == "number" then return (v ~= v or v == math.huge or v == -math.huge) and 0 or v end
		if t ~= "table" or depth > 8 or budget.n <= 0 then return nil end
		local out = {}
		for k, x in pairs(v) do
			budget.n = budget.n - 1
			if budget.n <= 0 then break end
			if type(k) == "string" or type(k) == "number" then
				local y = plain(x, depth + 1, budget)
				if y ~= nil then out[tostring(k)] = y end
			end
		end
		return out
	end
	local shown = {}
	for _, sc in ipairs(screens) do
		local res = { name = sc.name, file = sc.file }
		local ok, v = pcall(sc.fn)
		if not ok then res.error = where(v)
		elseif type(v) ~= "table" then res.error = "the screen scene did not return the screen's values (a table)"
		else res.data = plain(v, 1, { n = 4000 }) end
		shown[#shown + 1] = res
	end
	local frames = tonumber(cfg.preview.frames) or 1
	local results = {}
	local function keep(res, drew)
		res.boxes, res.texts, res.refused = drew.boxes, drew.texts, drew.refused
		for _, im in ipairs(drew.images) do
			local e = { x = im.x, y = im.y, w = im.w, h = im.h, alpha = im.alpha, texture = im.texture, crop = im.crop, colour = im.colour }
			local tex = im.picture and im.picture.picture and im.picture.picture.texture
			if im.picture then
				e.picture = true
				if tex and tex.width * tex.height <= MAX_PIXELS then e.pw, e.ph, e.rgba = tex.width, tex.height, b64(tex.pixels) end
			end
			res.images[#res.images + 1] = e
		end
	end
	-- --match: a short scripted passage of play through ONE running feature: the
	-- toss, an over with a four, a six, a wide and a wicket, the innings break, the
	-- winning runs and the menus after. Each step gives the score, the moments and
	-- the ball going dead, then two seconds pass; its picture is the last frame.
	-- Hooks into the game's own functions are not called: there is no game here.
	if cfg.preview.match then
		scenes = {}
		local f = load_feature{}
		local listens = {}
		for _, m in ipairs(cfg.moments or {}) do listens[m] = true end
		local BAT, BOWL = "Home XI", "Away XI"
		local m = { innings = 1, overs = 0, balls = 0, runs = 0, wickets = 0, freeHit = false, completed = false, battingTeam = BAT, fieldingTeam = BOWL, maxOvers = 1, ballsPerOver = 6 }
		local A, B, C, D = { name = "A Batter", runs = 0, balls = 0 }, { name = "B Batter", runs = 0, balls = 0 }, { name = "C Batter", runs = 0, balls = 0 }, { name = "D Bowler", overs = 0, wickets = 0, runs = 0 }
		local dead = true
		local said, heard, faulted = 0, 0, 0
		local res
		local function live(v) dead = v if f.ballDead then f.ballDead(v) end end
		local function score()
			standIn(f, m)
			if not cfg.match then return end
			f.setMatch(m)
		end
		local function did(s) for _, x in ipairs(res.did) do if x == s then return end end res.did[#res.did + 1] = s end
		local drew
		local function play(seconds)
			for _ = 1, math.floor(seconds * 30 + 0.5) do
				f.wait(1 / 30)
				if cfg.overlay then drew = f.draw(1 / 30) end
				if f.camera and f.camera() then did("a camera shot of its own") end
				if f.speed and f.speed() ~= 1 then did(string.format("the game at %d%% speed", math.floor(f.speed() * 100 + 0.5))) end
			end
		end
		-- what each moment says, from the score as it stands
		local happened = {}
		local function info(name)
			local bat, bowl = A.name, D.name
			local t = ({ innings = { innings = m.innings, battingTeam = m.battingTeam }, ball = { batter = bat, bowler = bowl },
				release = { bowler = bowl, speed = 138.4, kind = "pace", delivery = "outSwing", length = "good", slower = false, effort = false },
				shot = { contact = true, timing = "ideal", thinEdge = false, fullToss = false, batter = bat }, wide = { bowler = bowl },
				boundary = { batter = bat }, wicket = { how = "caught", batter = bat, bowler = bowl }, over = { bowler = bowl, overs = m.overs },
				bowlerChange = { bowler = m.bowler and m.bowler.name }, matchEnd = { draw = false, winner = m.battingTeam } })[name] or {}
			for k, v in pairs(happened[name] or {}) do t[k] = v end
			return t
		end
		local function now(...) for _, name in ipairs{ ... } do if listens[name] then f.moment(name, info(name)) end play(0.2) end end
		local function ball(runs, extra)
			happened = { shot = runs == 0 and { timing = "early" } or nil, boundary = { runs = runs == 6 and 6 or 4, six = runs == 6 } }
			live(false) now("ball", "release")
			if extra then m.runs = m.runs + 1 D.runs = D.runs + 1 else
				m.runs, A.runs, A.balls, D.runs, m.balls = m.runs + runs, A.runs + runs, A.balls + 1, D.runs + runs, m.balls + 1
			end
		end
		local function stop() live(true) score() now("ballDead") end
		local function step(name, fn)
			res = { name = name, boxes = {}, texts = {}, images = {}, did = {} }
			drew = nil
			local ok, err = pcall(function() fn() play(2) end)
			if not ok then res.error = where(err) end
			if m.battingTeam and cfg.preview.scores ~= false and not res.noScore then res.score = string.format("%d/%d, %d.%d overs", m.runs, m.wickets, m.overs, m.balls) end
			local n, last = f.faults()
			if n > faulted then res.faults, res.lastFault, faulted = n - faulted, tostring(last), n end
			res.log = {} for i = said + 1, #f.log do res.log[#res.log + 1] = f.log[i] end said = #f.log
			if f.sounds then local s = f.sounds() for i = heard + 1, #s do did("the sound " .. tostring(type(s[i]) == "table" and (s[i].name or s[i][1]) or s[i])) end heard = #s end
			if f.off() then did("switched off") end
			if drew then keep(res, drew) end
			results[#results + 1] = res
		end
		step("the toss", function() res.noScore = true f.reset() if cfg.match then f.setMatch(nil) end standIn(f, nil) now("toss") end)
		step("the innings starts", function() score() now("innings") m.striker, m.nonStriker, m.bowler = A, B, D score() end)
		step("a dot ball", function() ball(0) now("shot") stop() end)
		step("a four", function() ball(4) now("shot", "boundary") stop() end)
		step("a six", function() ball(6) now("shot", "boundary") stop() end)
		step("a wide", function() ball(0, true) now("wide") stop() end)
		step("a wicket", function() ball(0) happened.shot = { timing = "late", edge = "outside", thinEdge = true } m.wickets, D.wickets = 1, 1 now("shot", "appeal", "wicket") stop() end)
		step("a new batter", function() A = C m.striker = A score() now("replay", "newBatter") end)
		step("a single, and the over ends", function()
			ball(1) now("shot") stop() m.striker, m.nonStriker, A = B, C, B score()
			ball(0) now("shot") stop()
			m.overs, m.balls, D.overs = 1, 0, 1 score() now("over") m.bowler = { name = "E Bowler", overs = 0, wickets = 0, runs = 0 } score() now("bowlerChange")
		end)
		step("the second innings starts", function()
			A, B, D = { name = "F Batter", runs = 0, balls = 0 }, { name = "G Batter", runs = 0, balls = 0 }, { name = "H Bowler", overs = 0, wickets = 0, runs = 0 }
			m = { innings = 2, overs = 0, balls = 0, runs = 0, wickets = 0, freeHit = false, completed = false, battingTeam = BOWL, fieldingTeam = BAT, striker = A, nonStriker = B, bowler = D, maxOvers = 1, ballsPerOver = 6, target = m.runs + 1 }
			score() now("innings")
		end)
		step("the winning six", function()
			ball(6) now("shot", "boundary") stop()
			ball(6) now("shot", "boundary") m.completed = true stop() now("matchEnd")
		end)
		step("back in the menus", function() res.noScore = true f.match{ offline = false } if cfg.match then f.setMatch(nil) end standIn(f, nil) play(1) end)
	end
	for _, sc in ipairs(scenes) do
		local res = { name = sc.name, boxes = {}, texts = {}, images = {} }
		local ok, f = pcall(sc.fn)
		if not ok then res.error = where(f)
		elseif type(f) ~= "table" or type(f.draw) ~= "function" then res.error = "the scene did not return the feature (return f)"
		else
			local drew
			local ok2, err = pcall(function() for _ = 1, frames do drew = f.draw(1 / 60) end end)
			if not ok2 then res.error = where(err) end
			local n, last = f.faults()
			if n and n > 0 then res.faults, res.lastFault = n, tostring(last) end
			res.log = f.log
			if drew then
				keep(res, drew)
			end
		end
		results[#results + 1] = res
	end
	local out = io.open(cfg.preview.out, "wb")
	out:write(json({ scenes = results, screens = shown, match = cfg.preview.match == true }))
	out:close()
	os.exit(0)
end
-- no tests only with --replay-only and no trace (test refuses a folder with no test file): the lifecycle check still runs
if #tests == 0 and (#(cfg.tests or {}) > 0 or #lifeTests == 0) then print("FAIL no tests: call test(\"name\", function() ... end) in test/*_test.lua") os.exit(1) end

local passed, failed = 0, 0
for _, t in ipairs(tests) do
	local ok, err = pcall(t.fn)
	if ok then passed = passed + 1; print("  ok   " .. t.name)
	else failed = failed + 1; print("  FAIL " .. t.name .. ": " .. where(err)) end
end
print(string.format("%d passed, %d failed", passed, failed))
-- the lifecycle check, on a line of its own after the feature's own tests
local lpassed, lfailed = 0, 0
for _, t in ipairs(lifeTests) do
	local ok, err = pcall(t.fn)
	if ok then lpassed = lpassed + 1; print("  ok   " .. t.name)
	else lfailed = lfailed + 1; print("  FAIL " .. t.name .. ": " .. where(err)) end
end
if #lifeTests > 0 then print(string.format("lifecycle: %d passed, %d failed", lpassed, lfailed)) end
os.exit((failed > 0 or lfailed > 0) and 1 or 0)
