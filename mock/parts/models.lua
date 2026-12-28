-- ctx.models, with Extra Cover's checks: the game path of one of the feature's
-- own models, as a hook answers it. A model with "on": "pitch" has none: Extra
-- Cover lays it itself as the ground loads.
return function(m)
	m.ctx.models = {
		path = function(name)
			local at = m.ownModels[type(name) == "string" and name or ""]
			if at then return at end
			if at == false then return nil, name .. " is painted on the pitch by Extra Cover: it has no path" end
			return nil, "not one of this feature's models"
		end,
	}
end
