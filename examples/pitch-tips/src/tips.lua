-- Tips: reading "Band=Tip" lines, and which band a wind speed is in.
-- A module of the feature: src/feature.lua loads it with use("tips").
--
-- Required Notice: Copyright 2026 Asit Joshi (Extra Cover SDK)
-- Licence: https://polyformproject.org/licenses/shield/1.0.0 (SDK code only: what you write is yours)

local T = {}

-- "Still=..." lines → { Still = "...", ... }. Anything else is skipped: a
-- player may have written the file by hand.
function T.parse(text)
	local out = {}
	for line in tostring(text or ""):gmatch("[^\r\n]+") do
		local band, tip = line:match("^%s*(%a+)%s*=%s*(.-)%s*$")
		if band and tip ~= "" then out[band] = tip:sub(1, 120) end
	end
	return out
end

-- "14km/h" → "Breezy"
function T.band(windText)
	local kmh = tonumber(tostring(windText or ""):match("^(%d+)"))
	if not kmh then return nil end
	if kmh < 8 then return "Still" end
	if kmh < 20 then return "Breezy" end
	return "Windy"
end

return T
