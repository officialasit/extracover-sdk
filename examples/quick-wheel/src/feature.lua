-- Quick Wheel: a hold-to-open menu from the pad ("input").
--
-- "input" names l1 (a button: onInput when pressed, onRelease when let go)
-- and the right stick's two axes (values only: ctx.input.axis gives -1 to 1).
-- Holding L1 for a moment opens the wheel; the stick points at an option;
-- letting go picks it. A tap of L1 does nothing, so the button's own use in
-- the game is not stolen by every press.
--
-- The game still reads L1 and the stick while the wheel is open (a feature
-- cannot hide a press from it). Open it between balls. Which way is up on the
-- stick is the game's: check it in your game, then set "Invert stick up/down".
--
-- It only draws, so "runsIn": "anywhere".

---@type ExtraCoverFeature
local M = {}

local OPEN_AFTER, DEAD_ZONE, TOAST = 0.25, 0.5, 2   -- seconds, stick travel, seconds
local ORDER = { "up", "right", "down", "left" }

local ctx, settings
local held, open, choice, toast, toastFor = nil, false, nil, nil, 0

---@param c ExtraCoverContext
function M.setup(c) ctx, settings = c, c.settings end

function M.onSettings(s) settings = s end

function M.reset() held, open, choice, toast, toastFor = nil, false, nil, nil, 0 end

function M.onInput(name) if name == "l1" then held, open, choice = 0, false, nil end end

function M.onRelease(name)
	if name ~= "l1" then return end
	if open and choice then toast, toastFor = settings[choice], TOAST end
	held, open, choice = nil, false, nil
end

-- the option the stick points at, or nil inside the dead zone
local function pointed()
	local x, y = ctx.input.axis("rjoy-x"), ctx.input.axis("rjoy-y")
	if settings.invertY then y = -y end
	if x * x + y * y < DEAD_ZONE * DEAD_ZONE then return nil end
	if math.abs(x) > math.abs(y) then return x > 0 and "right" or "left" end
	return y > 0 and "up" or "down"
end

local NAVY, GOLD, WHITE = { 0.02, 0.04, 0.09 }, { 1, 0.78, 0.25 }, { 1, 1, 1 }
local CX, CY, R, W, H = 960, 520, 150, 220, 56
local SPOT = { up = { 0, -R }, right = { R + 40, 0 }, down = { 0, R }, left = { -R - 40, 0 } }

function M.draw(canvas, dt)
	if held then
		held = held + dt
		if not open and held >= OPEN_AFTER and ctx.input.down("l1") then open = true end
	end
	if open then
		choice = pointed() or choice
		canvas.box(CX - 340, CY - 230, 680, 460, { NAVY[1], NAVY[2], NAVY[3], 0.55 })
		for _, key in ipairs(ORDER) do
			local x, y = CX + SPOT[key][1] - W / 2, CY + SPOT[key][2] - H / 2
			local on = key == choice
			canvas.box(x, y, W, H, on and { GOLD[1], GOLD[2], GOLD[3], 0.95 } or { NAVY[1], NAVY[2], NAVY[3], 0.9 })
			canvas.text(x, y + 10, settings[key], { size = "medium", align = "centre", width = W, colour = on and NAVY or WHITE })
		end
		canvas.text(CX - 300, CY + 240, "Point the right stick, let go of L1 to pick", { align = "centre", width = 600 })
	end
	if toast and toastFor > 0 then
		toastFor = toastFor - dt
		local a = math.min(1, toastFor / 0.4)
		canvas.box(CX - 200, 120, 400, 52, { NAVY[1], NAVY[2], NAVY[3], 0.85 * a })
		canvas.text(CX - 200, 129, "Picked: " .. toast, { size = "medium", align = "centre", width = 400, colour = { 1, 1, 1, a } })
	end
end

-- For the tests.
function M.state() return { open = open, choice = choice, toast = toast } end

return M
