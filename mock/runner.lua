-- Extra Cover SDK test runner (LuaJIT or Lua 5.1).
-- Loads your feature the way Extra Cover does: in an environment where the
-- names it does not allow read as nil, with ctx = { id, version, settings,
-- log }. Your tests build a pretend game with plain tables (no real game code
-- here) and call your feature the way the hooks would.
--
-- Usage (ec-feature test does this): luajit runner.lua <config.lua>

local cfg = dofile(arg[1])

local BLOCKED = {}
for _, name in ipairs(cfg.blocked) do BLOCKED[name] = true end

local function copy(t) local o = {} for k, v in pairs(t or {}) do o[k] = v end return o end

-- What a feature and the tests may use: the plain language and its safe
-- libraries, nothing that reaches files, programs or loaders. A short allowed
-- list, never the whole global table, so a folder someone sent you cannot
-- run anything on your computer through `ec-feature test`.
local SAFE = {
	assert = assert, error = error, ipairs = ipairs, next = next, pairs = pairs, pcall = pcall,
	print = print, rawequal = rawequal, rawget = rawget, select = select, setmetatable = setmetatable,
	getmetatable = getmetatable, tonumber = tonumber, tostring = tostring, type = type,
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
	local chunk, err = loadfile(cfg.feature)
	if not chunk then error("the feature does not compile: " .. tostring(err), 2) end
	-- The game's own globals (your pretend ones), then the safe library.
	local base = setmetatable(game, { __index = SAFE })
	local env = setmetatable({}, { __index = function(_, key)
		if BLOCKED[key] then return nil end
		return base[key]
	end })
	setfenv(chunk, env)
	local ok, mod = pcall(chunk)
	if not ok then error("the feature failed to start: " .. tostring(mod), 2) end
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
	local errors = 0
	local f = { module = mod, ctx = ctx, log = log, game = game }
	function f.stored() local out = {} for k, v in pairs(data) do out[k] = v end return out end
	-- Calls as the hooks make them; an error counts like it would in the game.
	local function call(name, ...)
		local fn = mod[name]
		if type(fn) ~= "function" then return end
		local good, e = pcall(fn, ...)
		if not good then errors = errors + 1; log[#log + 1] = name .. ": " .. tostring(e) end
	end
	function f.update(dt, ...) call("update", dt, ...) end
	function f.event(name, ...) call("onEvent", name, ...) end
	function f.reset() errors = 0; call("reset") end
	-- a game event, as Extra Cover passes it: the event's name, then what the game sends
	function f.gameEvent(name, ...) call("onGameEvent", name, ...) end
	-- prefix / postfix, as Extra Cover reads their answers: a verb it accepts
	-- and the values after it, or nil for "the game's own way". An error or a
	-- verb it does not accept counts as an error and gives nil.
	local function filter(fname, verbs, ...)
		local fn = mod[fname]
		if type(fn) ~= "function" then return nil end
		local function pack(...) return { n = select("#", ...), ... } end
		local packed = pack(pcall(fn, ...))   -- called exactly once
		local count = packed.n
		local ok, verb = packed[1], packed[2]
		if not ok then errors = errors + 1; log[#log + 1] = fname .. ": " .. tostring(verb) return nil end
		if verb == nil or verb == false then return nil end
		if not verbs[verb] then errors = errors + 1; log[#log + 1] = fname .. ": answered " .. tostring(verb) return nil end
		return unpack(packed, 2, count)
	end
	function f.prefix(name, ...) return filter("prefix", { skip = true, args = true }, name, ...) end
	function f.postfix(name, results, ...) return filter("postfix", { replace = true }, name, results, ...) end
	function f.errors() return errors end
	-- f.draw(dt): calls draw(canvas, dt) as each frame does and returns what it
	-- drew: { boxes = { {x, y, w, h, colour}, ... }, texts = { {x, y, text, size, align, width, colour}, ... } },
	-- with Extra Cover's caps (64 boxes, 32 texts, 120 characters) and clamping.
	-- The canvas does nothing outside draw(), as in the game.
	local frame
	local function n(v, lo, hi, d) v = tonumber(v) if not v or v ~= v then return d end if v < lo then return lo end if v > hi then return hi end return v end
	local function rgba(c)
		if type(c) ~= "table" then return { 1, 1, 1, 1 } end
		return { n(c[1], 0, 1, 1), n(c[2], 0, 1, 1), n(c[3], 0, 1, 1), n(c[4], 0, 1, 1) }
	end
	local canvas = { width = 1920, height = 1080 }
	function canvas.box(x, y, w, h, colour)
		if not frame or #frame.boxes >= 64 then return false end
		frame.boxes[#frame.boxes + 1] = { x = n(x, -1920, 3840, 0), y = n(y, -1080, 2160, 0), w = n(w, 0, 3840, 0), h = n(h, 0, 2160, 0), colour = rgba(colour) }
		return true
	end
	local SIZES, ALIGNS = { small = true, medium = true }, { left = "left", centre = "centre", center = "centre", right = "right" }
	function canvas.text(x, y, text, opts)
		if not frame or #frame.texts >= 32 then return false end
		if type(opts) ~= "table" then opts = {} end
		frame.texts[#frame.texts + 1] = { x = n(x, -1920, 3840, 0), y = n(y, -1080, 2160, 0),
			text = (tostring(text == nil and "" or text):gsub("%c", " "):sub(1, 120)),
			size = SIZES[opts.size] and opts.size or "small", align = ALIGNS[opts.align] or "left",
			width = n(opts.width, 1, 1920, 600), colour = rgba(opts.colour) }
		return true
	end
	function f.draw(dt)
		if not cfg.overlay then error("f.draw: feature.json has no \"overlay\": true", 2) end
		frame = { boxes = {}, texts = {} }
		call("draw", canvas, dt or 0)
		local out = frame
		frame = nil
		return out
	end
	call("setup", ctx)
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

local api = { test = test, expect = expect, expect_eq = expect_eq, expect_near = expect_near, load_feature = load_feature }
for _, file in ipairs(cfg.tests) do
	local chunk, err = loadfile(file)
	if not chunk then print("FAIL " .. file .. ": " .. tostring(err)) os.exit(1) end
	setfenv(chunk, setmetatable(copy(api), { __index = SAFE }))
	local ran, why = pcall(chunk)
	if not ran then print("FAIL " .. file .. ": " .. tostring(why)) os.exit(1) end
end
if #tests == 0 then print("FAIL no tests: call test(\"name\", function() ... end) in test/*_test.lua") os.exit(1) end

local passed, failed = 0, 0
for _, t in ipairs(tests) do
	local ok, err = pcall(t.fn)
	if ok then passed = passed + 1; print("  ok   " .. t.name)
	else failed = failed + 1; print("  FAIL " .. t.name .. ": " .. tostring(err)) end
end
print(string.format("%d passed, %d failed", passed, failed))
os.exit(failed > 0 and 1 or 0)
