-- Run by the SDK's tests in a feature with "store": true whose
-- src/feature.lua is `return { lib = use("saved") }`.
local function open(storeStart, spec)
	local f = load_feature{ store = storeStart }
	return f.module.lib.open(f.ctx.store, spec), f
end

test("a fresh store gets the version and the defaults", function()
	local data, f = open(nil, { version = 3, defaults = { best = 0 } })
	expect_eq(data.get("best"), 0)
	expect_eq(data.from, nil)
	expect(data.set("best", 7))
	expect_eq(data.get("best"), 7)
	expect_eq(f.stored().ec_saved_v, 3)
end)

test("values from before the module are version 1, and migrate", function()
	local data, f = open({ high = 40 }, {
		version = 2, defaults = { best = 0 },
		migrate = { [1] = function(old) old.best, old.high = old.high, nil return old end },
	})
	expect_eq(data.from, 1)
	expect_eq(data.get("best"), 40)
	expect_eq(f.stored().high, nil)
	expect_eq(f.stored().best, 40)
	expect_eq(f.stored().ec_saved_v, 2)
end)

test("a migration that fails changes nothing saved", function()
	local data, f = open({ ec_saved_v = 1, best = 5 }, {
		version = 2, defaults = { best = 0 },
		migrate = { [1] = function() error("oops") end },
	})
	expect(data.failed and data.failed:find("oops"), "says why")
	expect_eq(data.get("best"), 0, "defaults meanwhile")
	expect_eq(f.stored().best, 5)
	expect_eq(f.stored().ec_saved_v, 1)
	expect(not data.set("best", 9), "and refuses to write over it")
end)

test("a value of another type than its default reads as the default", function()
	local data = open({ ec_saved_v = 1, best = "lots" }, { version = 1, defaults = { best = 0 } })
	expect_eq(data.get("best"), 0)
end)

test("values from a newer release are left alone", function()
	local data, f = open({ ec_saved_v = 5, best = 3 }, { version = 2, defaults = { best = 0 } })
	expect(data.newer)
	expect_eq(data.get("best"), 3)
	expect_eq(f.stored().ec_saved_v, 5)
end)

test("bad input", function()
	local f = load_feature{ store = {} }
	expect(not pcall(f.module.lib.open, nil), "needs ctx.store")
	expect(not pcall(f.module.lib.open, f.ctx.store, { version = 1.5 }), "a whole version")
end)
