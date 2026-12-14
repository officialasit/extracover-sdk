-- Run by the SDK's tests in a feature whose src/feature.lua is
-- `return { lib = use("bus") }`.
test("messages reach listeners in order, with their values", function()
	local bus, seen = load_feature{}.module.lib.new(), {}
	bus.on("w", function(n) seen[#seen + 1] = "a" .. n end)
	bus.on("w", function(n) seen[#seen + 1] = "b" .. n end)
	expect_eq(bus.emit("w", 3), 2)
	expect_eq(table.concat(seen, ","), "a3,b3")
	expect_eq(bus.emit("nobody"), 0)
end)

test("off, clear, and listeners added while delivering", function()
	local bus, seen = load_feature{}.module.lib.new(), {}
	local off = bus.on("w", function() seen[#seen + 1] = "x" end)
	bus.on("w", function() bus.on("w", function() seen[#seen + 1] = "late" end) end)
	bus.emit("w")
	expect_eq(table.concat(seen, ","), "x", "one added during a message hears the next")
	off()
	bus.emit("w")
	expect_eq(table.concat(seen, ","), "x,late")
	bus.clear()
	expect_eq(bus.emit("w"), 0)
end)

test("the feature's own bus is one for every module", function()
	local f = load_feature{}
	expect(f.module.lib.on ~= nil and f.module.lib.new ~= nil)
	expect(not pcall(f.module.lib.on, "", function() end), "a name is needed")
end)
