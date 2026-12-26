---@meta
-- Types for editors (Lua Language Server): the helpers `ec-feature test`
-- gives test/*_test.lua. Never runs and never goes into the pack. The full
-- list, with Extra Cover's rules: docs/REFERENCE.md → Test API in the SDK.

---A test: fn runs once; a failed check or an error fails it.
---@param name string
---@param fn fun()
function test(name, fn) end

---Fails the test with msg unless cond is true.
---@param cond any
---@param msg? string
function expect(cond, msg) end

---Fails the test unless a == b (the value you got first, then the one you expected).
---@param a any
---@param b any
---@param msg? string
function expect_eq(a, b, msg) end

---Fails the test unless a is a number within eps (default 1e-6) of b.
---@param a any
---@param b number
---@param eps? number
---@param msg? string
function expect_near(a, b, eps, msg) end

---A stand-in for a value the game makes (an enum value, a vector): userdata,
---as in the game, reading its fields and methods from fields. name is what
---tostring gives.
---@param fields? table
---@param name? string
---@return userdata
function game_value(fields, name) end

---Values from test/fixtures.lua (written by `ec-feature fixture` from what
---ctx.debug.inspect logged in the game), by label. Empty without the file.
---@type table<string, any>
fixtures = {}

---@class ExtraCoverLoadOptions
---@field settings? table<string, number|boolean|string>  Values instead of feature.json's defaults.
---@field game? table  Pretend game globals (classes, tables, functions) the feature reads.
---@field store? table<string, number|boolean|string>  Starting values of ctx.store (needs "store": true).
---@field files? table<string, string>  Files a player put in the feature's folder (needs "files": true).

---Loads the feature as Extra Cover does and runs its setup. Tests start in an
---ordinary offline match.
---@param opts? ExtraCoverLoadOptions
---@return ExtraCoverTestFeature
function load_feature(opts) end

---@class ExtraCoverDrawn
---@field boxes { x: number, y: number, w: number, h: number, colour: number[] }[]
---@field texts { x: number, y: number, text: string, size: string, align: string, width: number, colour: number[] }[]
---@field images { texture?: string, picture?: table, x: number, y: number, w: number, h: number, alpha: number }[]
---@field hidesGame? boolean  Only from f.page: drawPage answered true.

---A loaded feature, called as the hooks would call it, with Extra Cover's
---rules: 25 errors switch it off until a reset (an optional hook's switch off
---only that hook), a call past the time limits switches it off for the session.
---@class ExtraCoverTestFeature
---@field module ExtraCoverFeature  The feature's module table.
---@field ctx ExtraCoverContext  The ctx it got in setup.
---@field log string[]  The lines it logged.
---@field update fun(dt?: number, ...: any)  As an "update" hook. Time (for sounds) moves with dt.
---@field event fun(name: string, ...: any)  As an "event" hook with this event.
---@field gameEvent fun(name: string, event: any, ...: any)  A game event from hooks.json "events".
---@field reset fun()  A reset, as at a match start: puts back what ctx.game.set wrote, frees pictures, clears the error count.
---@field match fun(where: { offline: boolean })  f.match{ offline = false } leaves the offline match: only runsIn "anywhere" hooks reach the feature until f.match{ offline = true }.
---@field prefix fun(name: string, ...: any): (string|nil), ...  The answer Extra Cover would act on ("skip"/"args" and values), or nothing.
---@field postfix fun(name: string, results: table, ...: any): (string|nil), ...  The answer Extra Cover would act on ("replace" and values), or nothing.
---@field line fun(name: string, ...: any): (string|nil), ...  A line hook by its event, its locals in hooks.json order; "set" (or "return" with canReturn) and values, or nothing.
---@field errors fun(): integer  Errors so far.
---@field off fun(how?: string, event?: string): boolean  f.off(): switched off. f.off("prefix", name) and the like: that optional hook switched off by its own errors.
---@field stopped fun(): string|nil  Why it was switched off for taking too long, or nil.
---@field stored fun(): table  A copy of ctx.store (needs "store": true).
---@field draw fun(dt?: number): ExtraCoverDrawn  One frame of draw, as drawn (needs "overlay": true).
---@field page? fun(page?: { screen?: "scorecard"|"inningsReport", innings?: integer, batting?: boolean }, dt?: number): ExtraCoverDrawn  One frame of drawPage, as drawn with the page's caps; .hidesGame is true when drawPage answered true (needs "page": true).
---@field sounds fun(): string[]  The sounds asked for, in order (needs "gameSounds": true).
---@field playing fun(): string[]  Your own sounds still playing.
---@field stops fun(): string[]  The names stop was called with ("*" for all).
---@field finishSound fun(name: string)  End one of your sounds, as the game would.
---@field gameSound fun(name: string, on: boolean)  Pretend the game is (or is not) playing one of its own, for isPlaying.
---@field debug fun(): { shown: boolean, rows: { [1]: string, [2]: any }[], notes: string[] }  What the debug panel would show (needs "debug": true).
---@field wait fun(seconds: number)  Time passes (camera shots, slow motion, sounds, holds) and no hook of yours is called.
---@field setSettings fun(values: table<string, number|boolean|string>)  The player saves settings while the game runs: each value must fit its control; ctx.settings changes and onSettings runs at the next reset.
---@field menu? fun(values: table<string, number|boolean|string>)  Only with "menu": the player changes settings on your page in the pause menu: numbers, switches and choices, taken at once, in the middle of a match.
---@field setPlayers? fun(list: ExtraCoverPlayer[]|nil)  Who ctx.players sees from now on (needs "players": true); nil: nobody, as out of a match.
---@field setBall? fun(at: number[]|nil)  Where ctx.players.ball() says the ball is: { x, y, z }.
---@field moment fun(name: string, info?: ExtraCoverMoment)  A match moment hooks.json "moments" names, with what happened. Only the fields that moment has (docs/REFERENCE.md); an empty table when left out.
---@field setMatch fun(m: ExtraCoverMatch)  What ctx.match.get() returns from now on (needs "match": true).
---@field press fun(name: string): any  A press of a key or button feature.json "input" names: calls onInput(name), with it held meanwhile.
---@field hold fun(name: string, on?: boolean)  Hold (or let go of) one of the feature's keys, for ctx.input.down.
---@field inspected fun(label?: string): string|{ [1]: string, [2]: string }[]|nil  What ctx.debug.inspect wrote: the latest text for a label, or every { label, text }.
---@field engine fun(): table  A pretend game engine, for ctx.pictures.
---@field texture fun(w: integer, h: integer, pixels: string): table  A pretend game texture (w x h x 4 bytes), for ctx.pictures.
---@field pictures fun(): { alive: integer, working: integer }  Pictures turn ready at the next hook call.
---@field files fun(): table<string, string>  A copy of the files the feature wrote (needs "files": true).
---@field viewModel fun(class: string): table  A pretend view model of a props class, its properties at their defaults.
