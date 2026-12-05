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
	local errors = 0
	local f = { module = mod, ctx = ctx, log = log, game = game }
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
