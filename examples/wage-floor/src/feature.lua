-- Wage Floor (example): a line hook. The game works out a wage in the middle
-- of ExampleOffer.make and goes on to use it; this feature sees that one
-- local right after the line that sets it, and raises it to the floor.
local M = {}
local floor = 0
local raised = 0

function M.setup(ctx)
	floor = tonumber(ctx.settings.floor) or 0
	ctx.log("wage floor: " .. floor)
end

function M.reset() raised = 0 end

-- line(event, locals...): the locals come in the order hooks.json lists them.
-- Answer nothing to leave them as they are, or "set" and their new values.
function M.line(name, wage)
	if name ~= "wage" or type(wage) ~= "number" then return end  -- check what you read
	if wage < floor then
		raised = raised + 1
		return "set", floor
	end
end

function M.raisedThisMatch() return raised end

return M
