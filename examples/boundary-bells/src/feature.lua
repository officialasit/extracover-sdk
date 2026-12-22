-- Boundary Bells (example): your own sounds ("sounds" in feature.json).
--
-- Each sound is a .wav in data/ (made by make-sounds.js: never the game's
-- own). ctx.sound.play(name) plays one in a match; a feature can
-- have up to 32, 30 seconds each and 60 together.
--
--   events   the game's own match events, heard through the vibration
--            listener: a new delivery, a boundary, a wicket (onGameEvent)
--   prefix   SoundListenerSfx.onBatStrikeEvent picks and plays the game's bat
--            sound. With "tock" on, when the bat meets the ball, the feature
--            plays its tock and answers "skip", so the game's own does not
--            play. "optional": a game update that removes that function only
--            loses the tock; the bells still ring.
--
-- Required Notice: Copyright 2026 Asit Joshi (Extra Cover SDK)
-- Licence: https://polyformproject.org/licenses/shield/1.0.0 (SDK code only: what you write is yours)

---@type ExtraCoverFeature
local M = {}

local ctx
local struck = false   -- one bat sound a delivery, as the game plays one

-- Play one of its own sounds; true when the game took it.
local function play(name)
	if ctx.sound.isPlaying(name) then ctx.sound.stop(name, 0.1) end  -- ring it again from the start
	local ok, why = ctx.sound.play(name)
	if not ok then ctx.log("could not play " .. name .. ": " .. tostring(why)) end
	return ok
end

---@param c ExtraCoverContext
function M.setup(c) ctx = c end

function M.reset() struck = false end

function M.onGameEvent(name)
	if name == "BowlingStartEvent" then
		struck = false
	elseif ctx.settings.bells ~= true then
		return
	elseif name == "BoundaryCrossEvent" then
		play("boundary")
	elseif name == "FallOfWicketEvent" then
		play("wicket")
	end
end

-- Before SoundListenerSfx.onBatStrikeEvent(self, strike, ...). A miss stays
-- the game's; so does anything unexpected (answer nothing).
function M.prefix(name, self, strike)
	if name ~= "batStrike" or ctx.settings.tock ~= true or type(strike) ~= "table" then return end
	local connect = type(battingblendhelper) == "table" and battingblendhelper.Batting_Connect
	local hit = (connect ~= nil and strike.connectionType == connect) or strike.contactOccurred == true
	if not hit then return end
	if struck then return "skip" end    -- the game may call it again for the same ball
	if not play("tock") then return end -- not played: let the game's own sound play
	struck = true
	return "skip"
end

return M
