-- {{name}}: an Extra Cover feature.
--
-- Extra Cover calls these from the game functions listed in hooks.json:
--   setup(ctx)          once, when the game file loads
--   update(dt, ...)     from an "update" hook. dt: seconds since the last
--                       update; ...: the game function's own arguments
--   onHook(name, ...)  from an "event" hook
--   reset()             before a hook marked "reset" (a new match):
--                       forget everything about the last one
-- ctx.settings holds feature.json's settings; ctx.log(text) writes to the
-- feature's own log. io, os, ffi, debug, require and load* are not available.
-- A feature can also hear game events (onGameEvent), change what the game
-- does (prefix, postfix), offer settings and remember things (ctx.store):
-- see docs/REFERENCE.md and examples/ in the SDK.
--
-- Required Notice: Copyright 2026 Asit Joshi (Extra Cover SDK)
-- Licence: https://polyformproject.org/licenses/shield/1.0.0 (SDK code only: what you write is yours)

---@type ExtraCoverFeature
local M = {}

local settings
local log
local match = {}   -- this match only; reset() clears it

---@param ctx ExtraCoverContext
function M.setup(ctx)
	settings = ctx.settings
	log = ctx.log
end

function M.reset()
	match = {}
end

function M.onHook(name)
	if name == "matchStart" then
		match.updates = 0
		log("match started")
	end
end

function M.update(dt, hud)
	if not settings.enabled then return end
	match.updates = (match.updates or 0) + 1
	match.seconds = (match.seconds or 0) + dt
end

-- For the tests: what the feature has counted this match.
function M.matchState() return match end

return M
