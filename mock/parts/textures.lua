-- ctx.textures, with Extra Cover's checks: the game path of one of the
-- feature's own pictures, as a hook answers it. canvas.image takes the name.
return function(m)
	m.ctx.textures = {
		path = function(name)
			local at = m.ownTextures[type(name) == "string" and name or ""]
			if at then return at end
			return nil, "not one of this feature's pictures"
		end,
	}
end
