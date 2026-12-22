-- Quick Wheel: a hold-to-open menu from the pad ("input").
--
-- "input" names l1 (a button: onInput when pressed, onInputRelease when let go)
-- and the right stick's two axes (values only: ctx.input.axis gives -1 to 1).
-- Holding L1 for a moment opens the wheel; the stick points at an option;
-- letting go picks it. A tap of L1 does nothing, so the button's own use in
-- the game is not stolen by every press.
--
-- The game still reads L1 and the stick while the wheel is open (a feature
-- cannot hide a press from it). Open it between balls. Which way is up on the
-- stick is the game's: check it in your game, then set "Invert stick up/down".
--
-- The wheel and the toast are the SDK's library module `ui` (ec-feature add
-- ui): this file is only what is the feature's own. It only draws, so "runsIn": "anywhere".
--
-- Required Notice: Copyright 2026 Asit Joshi (Extra Cover SDK)
-- Licence: https://polyformproject.org/licenses/shield/1.0.0 (SDK code only: what you write is yours)

---@type ExtraCoverFeature
local M = {}

local OPEN_AFTER = 0.25   -- seconds
local ui = use("ui").new()
local ctx, settings
local held, toast = nil, nil   -- seconds L1 has been held; the last pick, for the tests

---@param c ExtraCoverContext
function M.setup(c) ctx, settings = c, c.settings end

function M.onSettings(s) settings = s end

function M.reset() held, toast = nil, nil ui.clear() end

function M.onInput(name) if name == "l1" then held = 0 end end

function M.onInputRelease(name)
	if name ~= "l1" then return end
	held = nil
	local picked = ui.close()
	if picked then toast = settings[picked] ui.toast("Picked: " .. toast) end
end

function M.draw(canvas, dt)
	if held then
		held = held + dt
		if held >= OPEN_AFTER and ctx.input.down("l1") and not ui.isOpen() then
			ui.open{ up = settings.up, right = settings.right, down = settings.down, left = settings.left,
				hint = "Point the right stick, let go of L1 to pick" }
		end
		local y = ctx.input.axis("rjoy-y")
		ui.point(ctx.input.axis("rjoy-x"), settings.invertY and -y or y)
	end
	ui.draw(canvas, dt)
end

-- For the tests.
function M.state() return { open = ui.isOpen(), choice = ui.choice(), toast = toast } end

return M
