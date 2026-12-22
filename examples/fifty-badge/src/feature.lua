-- Fifty Badge: your own picture on the screen.
--
--   data/badge.png       the picture, brought by the feature
--   ctx.data.image       its pixels
--   ctx.pictures         turns pixels into a picture the game can draw. It needs
--                        the game's engine object, so it is made in update, whose
--                        hook passes it, and it takes a few frames to be ready
--   canvas.image         draws it, in draw
--
-- Until the picture is ready, or if it cannot be made, the words show without it.
-- The badge slides with the library's ui module (ec-feature add ui).
--
-- Required Notice: Copyright 2026 Asit Joshi (Extra Cover SDK)
-- Licence: https://polyformproject.org/licenses/shield/1.0.0 (SDK code only: what you write is yours)

local ui = use("ui")

---@type ExtraCoverFeature
local M = {}

local ctx
local badge                 -- the picture's handle; false when it cannot be made
local runs = {}             -- each batter's runs when last seen, by name
local shown                 -- { text, t }: what is on the screen

---@param c ExtraCoverContext
function M.setup(c) ctx = c end

-- Extra Cover frees every picture at a reset, so it is made again after one
function M.reset() badge, runs, shown = nil, {}, nil end

-- EmotesDisplayHud.update(self, engine, ...): every frame of a match
function M.update(dt, hud, engine)
	if badge ~= nil or not engine then return end
	local w, h, rgba = ctx.data.image("badge.png")        -- or nil and why
	local why = h
	if w then badge, why = ctx.pictures.fromPixels(engine, w, h, rgba) end
	if not badge then badge = false ctx.log("no picture: " .. tostring(why)) end
end

-- The hundred or fifty a batter has just reached, or nil. The first look at a
-- batter only takes note: they may have been in for an hour.
function M.reached(name, now)
	local before = runs[name]
	runs[name] = now
	if not before then return nil end
	for _, mark in ipairs{ 100, 50 } do
		if before < mark and now >= mark then return mark end
	end
end

local function look()
	local m = ctx.match.get()
	if not m then return end
	for _, b in ipairs{ m.striker or false, m.nonStriker or false } do
		if b and b.name and b.runs then
			local mark = M.reached(b.name, b.runs)
			if mark then shown = { text = b.name, mark = mark == 100 and "HUNDRED" or "FIFTY", t = 0 } end
		end
	end
end

local WIDE, HIGH, Y, SLIDE = 460, 120, 200, 0.4

function M.draw(canvas, dt)
	look()
	if not shown then return end
	shown.t = shown.t + dt
	local left = ctx.settings.seconds - shown.t
	if left <= 0 then shown = nil return end
	-- in from the right edge, and out again
	local x = 1920 - (WIDE + 40) * ui.ease(math.min(shown.t, left) / SLIDE)
	canvas.box(x, Y, WIDE, HIGH, { 0.02, 0.04, 0.09, 0.88 })
	canvas.box(x, Y, 6, HIGH, { 0.96, 0.75, 0.26, 1 })
	if badge and badge.state == "ready" then canvas.image(badge, x + 20, Y + 12, 96, 96) end
	canvas.text(x + 132, Y + 14, shown.mark, { size = "large", width = WIDE - 150, colour = { 0.96, 0.75, 0.26, 1 } })
	canvas.text(x + 132, Y + 66, shown.text, { size = "medium", width = WIDE - 150 })
end

return M
