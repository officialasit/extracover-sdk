-- tune check: runs one stock game data file in a stand-in game (no io, os or
-- loader; every native.* is a harmless stand-in) and says, for each tuned
-- path, whether the file defines it with a value of the same type.
-- Usage: luajit tunecheck.lua <data file> <paths file>
-- The paths file has one "path<TAB>type" per line (number, boolean, string).
-- Prints one line per path: "ok", "missing", "type <stock type>", or "unknown"
-- (the value comes from the game's own code, which only the game can run).
-- Shared by the signing review (tools/signing) and the SDK's check (lib/),
-- held equal by tools/feature-sdk-compat-test.js.
local file, list = arg[1], arg[2]

-- what a stand-in made: its type says nothing about the game's value
local made = setmetatable({}, { __mode = "k" })
local function stand()
	local s
	s = setmetatable({}, {
		__index = function() return s end,
		__call = function() return s end,
	})
	made[s] = true
	return s
end
-- the game's text lookup gives text
local native = setmetatable({ Localise = function(s) return tostring(s) end }, { __index = function() return stand() end })
local env = setmetatable({ native = native }, { __index = function(_, k)
	local safe = { pairs = pairs, ipairs = ipairs, type = type, tostring = tostring, tonumber = tonumber,
		select = select, unpack = unpack, next = next, pcall = pcall, error = error, assert = assert,
		math = math, string = string, table = table, setmetatable = setmetatable, rawget = rawget }
	if safe[k] ~= nil then return safe[k] end
	return stand()
end })

-- Text only: LuaJIT runs a bytecode chunk (it starts with byte 27) unchecked,
-- and the file may come from a folder someone else made.
local fh = io.open(file, "rb")
if not fh then io.stderr:write("cannot read: " .. tostring(file) .. "\n") os.exit(2) end
local text = fh:read("*a") fh:close()
if text:find("\27", 1, true) or text:find("\0", 1, true) then io.stderr:write("cannot read: not plain Lua text\n") os.exit(2) end
local chunk, err = load(text, "=data", "t")
if not chunk then io.stderr:write("cannot read: " .. tostring(err) .. "\n") os.exit(2) end
setfenv(chunk, env)
local ok, runErr = pcall(chunk)
if not ok then io.stderr:write("does not run: " .. tostring(runErr) .. "\n") os.exit(3) end

local function keys(p)
	local out = {}
	for part in p:gmatch("[^%.%[%]]+") do out[#out + 1] = tonumber(part) or part end
	return out
end

for line in io.lines(list) do
	local p, want = line:match("^([^\t]+)\t(%a+)$")
	if p then
		local ks = keys(p)
		local t = rawget(env, ks[1])
		for k = 2, #ks do
			if type(t) ~= "table" then t = nil break end
			t = rawget(t, ks[k])
		end
		if t == nil then print("missing")
		elseif made[t] then print("unknown")
		elseif type(t) ~= want then print("type " .. type(t))
		else print("ok") end
	end
end
