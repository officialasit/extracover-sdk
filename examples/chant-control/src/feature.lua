-- Chant Control (example): game fields with ctx.game.set ("writes"), an
-- optional hook, and the debug panel.
--
-- The game's crowd sound listener (SoundListenerCrowd, in
-- simlisteners/sound/listeners/soundlistener_crowd.lua) keeps two fields this
-- feature changes, both listed in hooks.json "writes":
--   chantsEnabled                 the crowd chants at all
--   ballsSinceLastAmbientChant    counts up each dead ball; the crowd only
--                                 starts a chant once it reaches 9
-- Extra Cover puts both back at the feature's reset, when it switches off,
-- and when it leaves an ordinary offline match.
--
-- Required Notice: Copyright 2026 Asit Joshi (Extra Cover SDK)
-- Licence: https://polyformproject.org/licenses/shield/1.0.0 (SDK code only: what you write is yours)

---@type ExtraCoverFeature
local M = {}

local settings, game, panel
local stats = { silenced = 0, nudged = 0 }

local function mode()
	local m = settings.chants
	if m == "off" or m == "more" then return m end
	return "game"
end

local function show()
	if not panel then return end
	panel.set("chants", mode())
	panel.set("silenced", stats.silenced)
	panel.set("nudged", stats.nudged)
end

---@param ctx ExtraCoverContext
function M.setup(ctx)
	settings, game, panel = ctx.settings, ctx.game, ctx.debug
	show()
end

function M.reset()
	stats = { silenced = 0, nudged = 0 }
	show()
end

-- Every frame, before the crowd updates: with "off", switch its chants off.
-- (Only ever off: when the game itself has chants off, it stays that way.)
function M.update(dt, crowd)
	if mode() ~= "off" or crowd == nil or crowd.chantsEnabled ~= true then return end
	local ok, why = game.set(crowd, "chantsEnabled", false)
	if ok then
		stats.silenced = stats.silenced + 1
		show()
	elseif panel then
		panel.note("could not switch chants off: " .. tostring(why))
	end
end

-- Each dead ball, before the crowd decides whether to chant ("optional": a
-- game update that removes this function leaves "off" working). With "more",
-- the count is already one short of 9, so a chant can start whenever the
-- game's other conditions allow.
function M.onHook(name, crowd)
	if name ~= "ballDead" or mode() ~= "more" or crowd == nil or crowd.chantsEnabled ~= true then return end
	local balls = crowd.ballsSinceLastAmbientChant
	if type(balls) ~= "number" or balls >= 8 then return end
	if game.set(crowd, "ballsSinceLastAmbientChant", 8) then
		stats.nudged = stats.nudged + 1
		show()
	end
end

return M
