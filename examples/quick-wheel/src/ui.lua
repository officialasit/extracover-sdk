-- ec-feature library: ui (SDK 0.3.0). Update it with: ec-feature add ui
-- ui: short messages and a four-way wheel, drawn with the overlay's canvas.
--
--   local ui = use("ui").new()
--   function M.draw(canvas, dt) ui.draw(canvas, dt) end      -- last, so it is on top
--   function M.reset() ui.clear() end
--
--   ui.toast("Fifty up", 3)                     -- 3 seconds; more than one wait their turn
--   ui.open{ up = "Cheer", right = "Wave", down = "Clap", left = "Salute", hint = "..." }
--   ui.point(x, y)                              -- a stick: right and up are above 0
--   local picked = ui.close()                   -- "up", "right", "down", "left" or nil
--   ui.isOpen()  ui.choice()
--
-- It reads no buttons itself: your onInput, onInputRelease and ctx.input.axis do,
-- so you decide when the wheel may open. new{ accent = { r, g, b }, dark =
-- { r, g, b }, toastY = 120 } changes the look. Movement of your own:
--
--   local slide = use("ui").tween(-200, 40, 0.3)      -- from, to, seconds
--   local x, done = slide(dt)                         -- each frame
--
-- Required Notice: Copyright 2026 Asit Joshi (Extra Cover SDK)
-- Licence: https://polyformproject.org/licenses/shield/1.0.0 (SDK code only: what you write is yours)
local U = {}

-- 0 to 1, slow at both ends
function U.ease(u)
	u = tonumber(u) or 0
	if u ~= u or u <= 0 then return 0 end
	if u >= 1 then return 1 end
	return u * u * (3 - 2 * u)
end

function U.tween(from, to, seconds)
	local t = 0
	return function(dt)
		t = t + (tonumber(dt) or 0)
		local u = seconds > 0 and t / seconds or 1
		return from + (to - from) * U.ease(u), u >= 1
	end
end

local ORDER = { "up", "right", "down", "left" }
local DEAD, FADE, WAITING = 0.5, 0.18, 5          -- stick travel, seconds, toasts kept waiting
local CX, CY, W, H = 960, 520, 220, 56
local SPOT = { up = { 0, -150 }, right = { 190, 0 }, down = { 0, 150 }, left = { -190, 0 } }

function U.new(look)
	look = look or {}
	local dark, accent = look.dark or { 0.02, 0.04, 0.09 }, look.accent or { 1, 0.78, 0.25 }
	local toastY = look.toastY or 120
	local ui, wheel, choice, shown, toasts = {}, nil, nil, 0, {}
	local function tone(c, a) return { c[1], c[2], c[3], a } end

	function ui.toast(text, seconds)
		seconds = tonumber(seconds) or 2
		if seconds ~= seconds or seconds < 0.5 then seconds = 0.5 elseif seconds > 10 then seconds = 10 end
		if #toasts > WAITING then return false end
		toasts[#toasts + 1] = { text = tostring(text), seconds = seconds, t = 0 }
		return true
	end

	function ui.open(options)
		wheel, choice, shown = {}, nil, 0
		for _, k in ipairs(ORDER) do if options[k] ~= nil then wheel[k] = tostring(options[k]) end end
		wheel.hint = options.hint and tostring(options.hint) or nil
	end
	function ui.isOpen() return wheel ~= nil end
	function ui.choice() return choice end

	-- the option a stick points at; inside the dead zone the last one stays
	function ui.point(x, y)
		x, y = tonumber(x) or 0, tonumber(y) or 0
		if not wheel or x * x + y * y < DEAD * DEAD then return choice end
		local key
		if math.abs(x) > math.abs(y) then key = x > 0 and "right" or "left" else key = y > 0 and "up" or "down" end
		if wheel[key] then choice = key end
		return choice
	end
	function ui.close()
		local picked = wheel and choice or nil
		wheel, choice = nil, nil
		return picked
	end
	function ui.clear() wheel, choice, toasts = nil, nil, {} end

	function ui.draw(canvas, dt)
		dt = tonumber(dt) or 0
		if wheel then
			shown = shown + dt
			local a = U.ease(shown / FADE)
			canvas.box(CX - 340, CY - 230, 680, 460, tone(dark, 0.55 * a))
			for _, k in ipairs(ORDER) do
				if wheel[k] then
					local on = k == choice
					local x, y = CX + SPOT[k][1] - W / 2, CY + SPOT[k][2] - H / 2
					canvas.box(x, y, W, H, on and tone(accent, 0.95 * a) or tone(dark, 0.9 * a))
					canvas.text(x, y + 10, wheel[k], { size = "medium", align = "centre", width = W, colour = on and tone(dark, a) or { 1, 1, 1, a } })
				end
			end
			if wheel.hint then canvas.text(CX - 300, CY + 240, wheel.hint, { align = "centre", width = 600, colour = { 1, 1, 1, a } }) end
		end
		local t = toasts[1]
		if t then t.t = t.t + dt end
		-- the next one starts in the frame this one ends: no blank between them
		if t and t.t >= t.seconds then table.remove(toasts, 1) t = toasts[1] end
		if t then
			local a = U.ease(math.min(t.t / FADE, (t.seconds - t.t) / FADE))
			local y = toastY - 16 * (1 - a)
			canvas.box(CX - 260, y, 520, 52, tone(dark, 0.85 * a))
			canvas.box(CX - 260, y + 48, 520, 4, tone(accent, a))
			canvas.text(CX - 260, y + 7, t.text, { size = "medium", align = "centre", width = 520, colour = { 1, 1, 1, a } })
		end
	end
	return ui
end

return U
