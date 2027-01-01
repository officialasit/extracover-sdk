-- Face Off: 3D portraits of the players in this match ("portraits" in feature.json).
--
--   ctx.players.find     who is on strike and who bowls, with their id
--   ctx.portraits.get    that player's portrait, by the same id
--   canvas.image         draws it once its state is "ready"
--
-- A portrait takes about half a second to make, so both are asked for as the
-- ball starts, and a plain panel stands in until then. get(id) gives the same
-- portrait every time, so it is asked again in each draw and never kept:
-- portraits go at a reset and at the end of a match, and the next match numbers
-- its players from the start again.
--
-- Required Notice: Copyright 2026 Asit Joshi (Extra Cover SDK)
-- Licence: https://polyformproject.org/licenses/shield/1.0.0 (SDK code only: what you write is yours)

---@type ExtraCoverFeature
local M = {}

local ctx
local newOver = true        -- the next ball is the first of an over
local shown                 -- { batter, bowler, left }: who is on the card, and for how long

---@param c ExtraCoverContext
function M.setup(c) ctx = c end

function M.reset() newOver, shown = true, nil end

function M.onMoment(name)
	if name == "over" then newOver = true return end
	if not newOver then return end
	local batter, bowler = ctx.players.find("striker"), ctx.players.find("bowler")
	if not batter or not bowler then return end    -- nobody to show yet: try the next ball
	newOver = false
	shown = { batter = batter, bowler = bowler, left = ctx.settings.seconds }
end

local W, H, FACE_W, FACE_H, Y = 360, 300, 192, 240, 640
local NAVY, PANEL, BLUE = { 0.02, 0.04, 0.09, 0.88 }, { 0.10, 0.14, 0.22, 1 }, { 0.20, 0.55, 0.95, 1 }

local function side(canvas, x, player, label)
	canvas.box(x, Y, W, H, NAVY)
	canvas.box(x, Y, W, 4, BLUE)
	local fx = x + (W - FACE_W) / 2
	canvas.box(fx, Y + 4, FACE_W, FACE_H, PANEL)
	local face = ctx.portraits.get(player.id)          -- nil, "working", "ready" or "failed"
	if face and face.state == "ready" then canvas.image(face, fx, Y + 4, FACE_W, FACE_H) end
	canvas.text(x + 12, Y + 250, player.name or label, { size = "medium", width = W - 24, align = "center" })
end

function M.draw(canvas, dt)
	if not shown then return end
	shown.left = shown.left - dt
	if shown.left <= 0 then shown = nil return end
	side(canvas, 960 - W - 10, shown.batter, "Batter")
	side(canvas, 970, shown.bowler, "Bowler")
end

return M
