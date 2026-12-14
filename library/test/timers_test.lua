-- Run by the SDK's tests in a feature whose src/feature.lua is
-- `return { lib = use("timers") }`.
local function fresh() return load_feature{}.module.lib.new() end

test("after runs once, when due", function()
	local t, ran = fresh(), 0
	t.after(1, function() ran = ran + 1 end)
	t.update(0.5) expect_eq(ran, 0)
	t.update(0.5) expect_eq(ran, 1)
	t.update(5) expect_eq(ran, 1)
	expect_eq(t.count(), 0)
end)

test("every repeats, without a burst after a long frame", function()
	local t, ran = fresh(), 0
	t.every(0.5, function() ran = ran + 1 end)
	t.update(0.5) t.update(0.5) expect_eq(ran, 2)
	t.update(10) expect_eq(ran, 3, "a long frame runs it once")
	t.update(0.5) expect_eq(ran, 4)
end)

test("cancel and clear", function()
	local t, ran = fresh(), 0
	local id = t.every(1, function() ran = ran + 1 end)
	t.after(1, function() ran = ran + 10 end)
	t.cancel(id)
	t.update(1) expect_eq(ran, 10)
	t.every(1, function() ran = ran + 1 end)
	t.clear()
	t.update(5) expect_eq(ran, 10)
end)

test("in the order they fall due; a timer may cancel a later one", function()
	local t, seen = fresh(), {}
	local late
	t.after(0.3, function() seen[#seen + 1] = "b" end)
	t.after(0.1, function() seen[#seen + 1] = "a" t.cancel(late) end)
	late = t.after(0.2, function() seen[#seen + 1] = "never" end)
	t.update(1)
	expect_eq(table.concat(seen, ","), "a,b")
end)

test("bad input", function()
	local t = fresh()
	expect(not pcall(t.after, 1, nil), "after needs a function")
	expect(not pcall(t.every, 0, function() end), "every needs a period above 0")
	t.after(-5, function() end) t.update(0) expect_eq(t.count(), 0, "a negative delay is now")
end)
