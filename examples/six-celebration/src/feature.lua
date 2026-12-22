-- Six Celebration: a camera shot round the batter after a six.
--
-- Four parts together, and no hooks of its own:
--   moments   "boundary" says it was a six; "ballDead" says when it may be shown
--   players   where the batter stands and which way they face
--   camera    a short shot, only while the ball is dead
--   time      half speed for the first moments; Extra Cover puts it back
-- Anything can be missing (no batter found, the camera busy): then nothing is
-- shown, and the game carries on as it was.
--
-- Required Notice: Copyright 2026 Asit Joshi (Extra Cover SDK)
-- Licence: https://polyformproject.org/licenses/shield/1.0.0 (SDK code only: what you write is yours)

---@type ExtraCoverFeature
local M = {}

local ctx
local due = false        -- a six was hit this ball, not shown yet

local AWAY, HIGH, CHEST = 4.5, 1.6, 1.3      -- metres
local SWING = math.rad(35)                   -- the shot goes from one side to the other

---@param c ExtraCoverContext
function M.setup(c) ctx = c end
function M.reset() due = false end

-- a place AWAY metres from the batter, turned from the way they face
local function round(batter, turn)
	local f = batter.facing or { 0, 1 }
	local cos, sin = math.cos(turn), math.sin(turn)
	return { batter.at[1] + (f[1] * cos - f[2] * sin) * AWAY, HIGH, batter.at[3] + (f[1] * sin + f[2] * cos) * AWAY }
end

local function show()
	local batter = ctx.players.find("striker")
	if not batter then ctx.log("no batter to show") return end
	local ok, why = ctx.camera.shot{
		at = round(batter, -SWING), look = { batter.at[1], CHEST, batter.at[3] },
		fov = 30, seconds = ctx.settings.seconds, to = { at = round(batter, SWING) },
	}
	if not ok then ctx.log("no shot: " .. why) return end
	if ctx.settings.slowMotion then ctx.time.slow(0.5, ctx.settings.seconds / 2) end
end

function M.onMoment(name, info)
	if name == "boundary" then due = info.six == true
	elseif name == "ball" then due = false
	elseif name == "ballDead" and due then due = false show() end
end

return M
