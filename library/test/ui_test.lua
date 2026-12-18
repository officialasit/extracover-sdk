local function lib() return load_feature{}.module.lib end
-- a canvas that remembers what one frame drew
local function frame(ui, dt)
	local d = { boxes = {}, texts = {} }
	ui.draw({ box = function(x, y, w, h, c) d.boxes[#d.boxes + 1] = { x = x, y = y, w = w, h = h, c = c } end,
		text = function(x, y, s, o) d.texts[#d.texts + 1] = { s = s, o = o } end }, dt or 0.1)
	return d
end

test("toasts show one at a time, in order, with no blank between, then go", function()
	local ui, seen = lib().new(), {}
	ui.toast("one", 1) ui.toast("two", 1)
	for _ = 1, 30 do
		local d = frame(ui)
		expect(#d.texts <= 1)
		seen[#seen + 1] = d.texts[1] and d.texts[1].s or "-"
	end
	expect(table.concat(seen, " "):match("^one [one ]+two [two ]+%-[%- ]+$"), table.concat(seen, " "))
	expect_eq(#frame(ui).boxes, 0)
end)

test("a flood of toasts is refused, odd times are kept sane", function()
	local ui, kept = lib().new(), 0
	for i = 1, 50 do if ui.toast(i, 0 / 0) then kept = kept + 1 end end
	expect(kept <= 6) expect_eq(frame(ui).texts[1].s, "1")
end)

test("the wheel: point, keep the choice in the dead zone, close picks", function()
	local ui = lib().new()
	expect_eq(ui.point(1, 0), nil, "closed: nothing to point at")
	ui.open{ up = "A", right = "B", down = "C", left = "D", hint = "pick" }
	expect_eq(#frame(ui).texts, 5)
	expect_eq(ui.point(0.9, 0.1), "right") expect_eq(ui.point(0.1, 0.1), "right")
	expect_eq(ui.point(0, 1), "up") expect_eq(ui.point(0, -1), "down")
	expect_eq(ui.close(), "down") expect_eq(ui.isOpen(), false) expect_eq(ui.close(), nil)
end)

test("an option left out cannot be picked or drawn", function()
	local ui = lib().new()
	ui.open{ up = "A", down = "C" }
	expect_eq(ui.point(1, 0), nil) expect_eq(#frame(ui).texts, 2)
	ui.clear() expect_eq(#frame(ui).boxes, 0)
end)

test("tween and ease", function()
	local U = lib()
	expect_eq(U.ease(-1), 0) expect_eq(U.ease(2), 1) expect_eq(U.ease(0 / 0), 0)
	local s = U.tween(0, 10, 1)
	local v, done = s(0.5) expect_near(v, 5, 1e-9) expect_eq(done, false)
	v, done = s(0.6) expect_eq(v, 10) expect_eq(done, true)
end)
