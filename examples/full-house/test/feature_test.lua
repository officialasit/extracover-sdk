-- Run with: ec-feature test
-- The tuned values are data: ec-feature check proves each one is in your game's
-- file (after ec-feature game pull). What is left to test is the log line.

test("says it is on when an innings starts", function()
	local f = load_feature()
	f.moment("innings", { innings = 1 })
	expect(table.concat(f.log, "\n"):find("full stands are on", 1, true), "in the log")
	expect_eq(f.errors(), 0)
end)
