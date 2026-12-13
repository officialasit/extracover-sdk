'use strict';

// ctx.debug.inspect's writer: one value as Lua text on one line, which the
// SDK's `ec-feature fixture` turns back into test data. Extra Cover's stub
// embeds SOURCE and the SDK's mock runner loads it, so a value reads the same
// in the game and in tests. The SDK keeps an identical copy (lib/inspect.js);
// tools/feature-sdk-compat-test.js holds the two equal.
//
// SOURCE is a Lua chunk returning write(value, getmt): getmt is the
// getmetatable to read a game class's name with (__type), or nil.
// What it writes evaluates in an empty environment: numbers exact (the shortest of %.14g and %.17g that reads back,
// 1/0, -1/0, 0/0), strings with every byte outside printable ASCII as \ddd,
// tables in a fixed order (the array part, then the other keys sorted).
// Functions, userdata, threads, cycles and what is past the limits are
// written as `nil` or `{}` with a comment saying what was there; nothing is
// ever called (no tostring on a table, no metamethod).

// work: table slots looked at in one call, all tables together, so a value
// with huge tables costs a bounded time however few characters it writes.
const LIMITS = Object.freeze({ depth: 6, entries: 100, keys: 2000, chars: 6000, string: 1000, work: 20000 });

const SOURCE = String.raw`
local type, next, ipairs, tostring, tonumber, format, floor, sort, concat, pcall, rawget = type, next, ipairs, tostring, tonumber, string.format, math.floor, table.sort, table.concat, pcall, rawget
local DEPTH, ENTRIES, KEYS, CHARS, STRING, WORK = LIMIT_DEPTH, LIMIT_ENTRIES, LIMIT_KEYS, LIMIT_CHARS, LIMIT_STRING, LIMIT_WORK
local WORDS = {}
for w in ("and break do else elseif end false for function goto if in local nil not or repeat return then true until while"):gmatch("%a+") do WORDS[w] = true end
local function str(s)
	local cut = #s > STRING
	if cut then s = s:sub(1, STRING) end
	s = '"' .. s:gsub('[%z\1-\31"\\\127-\255]', function(c) return format("\\%03d", c:byte()) end) .. '"'
	return cut and (s .. " --[[cut]]") or s
end
local function num(v)
	if v ~= v then return "0/0" end
	if v == 1 / 0 then return "1/0" end
	if v == -1 / 0 then return "-1/0" end
	if v == floor(v) and v > -1e15 and v < 1e15 then return format("%d", v) end
	local short = format("%.14g", v)
	if tonumber(short) == v then return short end
	return format("%.17g", v)
end
local ORDER = { number = 1, string = 2, boolean = 3 }
local function before(a, b)
	local ta, tb = type(a), type(b)
	if ta ~= tb then return ORDER[ta] < ORDER[tb] end
	if ta == "boolean" then return (not a) and b end
	return a < b
end
return function(value, getmt)
	local out, n, full, seen, work, open = {}, 0, false, {}, 0, 0
	local function put(s)
		if full then return end
		if n + #s > CHARS then full = true return end
		n = n + #s
		out[#out + 1] = s
	end
	local val
	local function key(k)
		local t = type(k)
		if t == "string" then
			if k:match("^[%a_][%w_]*$") and not WORDS[k] then return k end
			return "[" .. str(k) .. "]"
		end
		if t == "number" then return "[" .. num(k) .. "]" end
		return "[" .. tostring(k) .. "]"
	end
	local function tbl(t, depth)
		if full then return end
		if seen[t] then return put("nil --[[cycle]]") end
		if depth >= DEPTH then return put("{} --[[deeper, not shown]]") end
		seen[t] = true
		local class
		if getmt then
			local ok, mt = pcall(getmt, t)
			if ok and type(mt) == "table" then
				local c = rawget(mt, "__type")
				if type(c) == "string" then class = c:gsub("[^%w_.]", ""):sub(1, 60) end
			end
		end
		put(class and class ~= "" and ("{ --[[" .. class .. "]]") or "{")
		if full then return end
		open = open + 1
		local count, len, keys, more, uncounted = 0, 0, {}, 0, false
		while work < WORK and rawget(t, len + 1) ~= nil and len < KEYS do len = len + 1 work = work + 1 end
		local k = next(t)
		while k ~= nil do
			work = work + 1
			if work > WORK then uncounted = true break end
			local kt = type(k)
			if not (kt == "number" and k >= 1 and k <= len and k == floor(k)) then
				if ORDER[kt] and (kt ~= "number" or k == k) then
					if #keys < KEYS then keys[#keys + 1] = k else more = more + 1 end
				else more = more + 1 end
			end
			k = next(t, k)
		end
		sort(keys, before)
		local first = true
		local function item(k, v)
			if full then return end
			if count >= ENTRIES then more = more + 1 return end
			count = count + 1
			put(first and " " or ", ")
			first = false
			if k ~= nil then put(key(k) .. " = ") end
			val(v, depth + 1)
		end
		for i = 1, len do item(nil, rawget(t, i)) end
		for _, kk in ipairs(keys) do item(kk, rawget(t, kk)) end
		if more > 0 or uncounted then put((first and " " or ", ") .. "--[[" .. (uncounted and "more, not counted" or (more .. " more")) .. "]]") first = false end
		put(first and "}" or " }")
		if not full then open = open - 1 end
		seen[t] = nil
	end
	val = function(v, depth)
		local t = type(v)
		if t == "nil" then put("nil")
		elseif t == "boolean" then put(v and "true" or "false")
		elseif t == "number" then put(num(v))
		elseif t == "string" then put(str(v))
		elseif t == "table" then tbl(v, depth)
		else put("nil --[[" .. t .. "]]") end
	end
	val(value, 0)
	-- cut short: still a value that reads back (a key whose value was due
	-- gets nil, every table still open is closed), as ec-feature trace and
	-- fixture parse it (an in-game trace once ended "actionProducer =  }")
	if full then
		local last = out[#out]
		if last == nil then out[1] = "nil"
		elseif last:sub(-3) == " = " then out[#out + 1] = "nil" end
		out[#out + 1] = " --[[cut: more than " .. CHARS .. " characters]]"
		for _ = 1, open do out[#out + 1] = " }" end
	end
	return concat(out)
end
`.split('LIMIT_DEPTH').join(String(LIMITS.depth)).split('LIMIT_ENTRIES').join(String(LIMITS.entries)).split('LIMIT_KEYS').join(String(LIMITS.keys))
  .split('LIMIT_CHARS').join(String(LIMITS.chars)).split('LIMIT_STRING').join(String(LIMITS.string)).split('LIMIT_WORK').join(String(LIMITS.work));

// A log line carries at most CHUNK characters of the text: longer values are
// written as numbered parts ("inspect <label> [i/n] <part>").
const CHUNK = 320;   // "inspect <40-character label> [17/19] <part>" stays under the stub's 400 a line
const LABEL = /^[A-Za-z0-9_.-]{1,40}$/;

module.exports = { SOURCE, LIMITS, CHUNK, LABEL };
