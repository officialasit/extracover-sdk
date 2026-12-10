---@meta
-- Types for editors (Lua Language Server): autocomplete and checks for the
-- feature interface. Never runs and never goes into the pack; only
-- src/feature.lua does. Rules and limits: docs/FORMAT.md in the SDK.

---@class ExtraCoverContext
---@field id string        The feature id from feature.json.
---@field version string   The feature version from feature.json.
---@field settings table<string, number|boolean|string>  feature.json's settings.
---@field log fun(text: any)  Write a line to %TEMP%\extracover-feature-<id>.log (bounded).
---@field store? ExtraCoverStore  Only with "store": true in feature.json.
---@field debug? ExtraCoverDebug  Only with "debug": true in feature.json: a panel shown in developer mode.
---@field sound? ExtraCoverSound  With "sound": true (the game's sounds) or "sounds" (your own) in feature.json.
---@field ui? ExtraCoverUi  Only with "props" in hooks.json.
---@field now fun(): number  Seconds (a real-time clock), for timing where a hook gives no dt. The game's own sim time stops in pauses and does not run before the toss.
---@field offline fun(matchInData: any): boolean  True for an ordinary offline match (not online, ranked, co-op, nets or training): ask it in a hook marked runsIn "anywhere" before changing play.
---@field game? ExtraCoverGame  Only with "writes" in hooks.json.
---@field files? ExtraCoverFiles  Only with "files": true in feature.json.
---@field data? ExtraCoverData  Only with a data/ folder.
---@field pictures? ExtraCoverPictures  Only with "pictures": true in feature.json.

---Sets one of the game fields hooks.json "writes" lists. Values: nil,
---true/false, finite numbers, text up to 4096, or a small plain table of those
---(copied). Put back at the feature's reset or switch-off, unless the game
---changed it since.
---@class ExtraCoverGame
---@field set fun(object: any, field: string, value: any): boolean, string?

---A folder of the feature's own (64 files, 4 MB each, 16 MB in all, 16 writes a
---second). Names: a-z, 0-9, _ and -, an optional .extension. Players can edit
---or add files: check what you read back.
---@class ExtraCoverFiles
---@field read fun(name: string): string|nil, string?
---@field write fun(name: string, text: string): boolean, string?
---@field remove fun(name: string): boolean
---@field list fun(): string[]
---@field size fun(): number

---The files in the feature's data/ folder, byte for byte.
---@class ExtraCoverData
---@field read fun(name: string): string|nil, string?
---@field list fun(): string[]
---A .png in data/ as pixels: width, height, then RGBA (4 bytes a pixel, top
---row first), ready for ctx.pictures.fromPixels; or nil and why. Up to
---512x512 each, 524288 pixels in all; 8-bit, not interlaced.
---@field image fun(name: string): integer|nil, integer|string|nil, string?

---A picture or pixels, made over a few frames: state "working", then
---"ready" or "failed" (why).
---@class ExtraCoverPicture
---@field state string
---@field why string?
---@field picture any?   fromPixels: a picture for an "image" prop
---@field pixels string?  readPixels: 4 bytes a pixel
---@field width number?
---@field height number?

---@class ExtraCoverPictures
---@field fromPixels fun(engine: any, width: number, height: number, rgba: string): ExtraCoverPicture|nil, string?
---@field readPixels fun(engine: any, texture: any): ExtraCoverPicture|nil, string?
---@field release fun(handle: ExtraCoverPicture)
---@field step fun()

---Loads src/<name>.lua once and returns what it returned.
---@type fun(name: string): any
use = use

---The game's own sounds. play(name) asks the game's sound player to play one
---of its sound names (e.g. "Select"); a name the game does not know plays
---nothing. At most 8 a second.
---Extra Cover's debug panel (developer mode only; the calls do nothing for players).
---@class ExtraCoverDebug
---@field set fun(key: string, value: any): boolean, string?  A row (16 at most).
---@field clear fun(key?: string): boolean  One row, or all.
---@field note fun(text: any): boolean  A line in the last 5.
---@field show fun(on: boolean): boolean
---@field on fun(): boolean  Whether the panel is built in (developer mode).

---@class ExtraCoverSound
---@field play fun(name: string): boolean, string?  false and a reason if it did not ask (bad name, too many, the player not running yet).
---@field stop fun(name?: string, fade?: number): boolean, string?  Stops the copies your feature started (nil: all of yours), fading over fade seconds (0-5, default 0.3). Never the game's own.
---@field isPlaying fun(name: string): boolean  Any copy of that sound, the game's included.

---Sets a property hooks.json "props" added to one of the game's view models,
---on a view model the game passed your code. The value is converted to the
---declared type (text: up to 256 characters, no control characters; an image
---is a picture the game made, native.CNoesisTextureSource(texture), or nil).
---@class ExtraCoverUi
---@field set fun(viewModel: table, name: string, value: any): boolean, string?  false and a reason if it is not one of yours, or not a number for a number.

---A few values kept between sessions on the player's PC (64 at most:
---numbers, true/false or text up to 256 characters, 8192 bytes in all).
---A player can edit or clear the file: check what you read back.
---@class ExtraCoverStore
---@field get fun(key: string): number|boolean|string|nil
---@field set fun(key: string, value: number|boolean|string|nil): boolean, string?  nil removes; false and a reason if it does not fit.
---@field keys fun(): string[]
---@field clear fun()
---@field save fun()  Write now (at most every 2 s; Extra Cover also saves at each new match).

---@class ExtraCoverFeature
---Once, when the game loads the hooked file.
---@field setup? fun(ctx: ExtraCoverContext)
---From each "update" hook: seconds since the previous update (0 the first
---time), then the hooked game function's own arguments (e.g. self).
---@field update? fun(dt: number, ...: any)
---From each "event" hook: the event's name from hooks.json, then the game
---function's own arguments.
---@field onEvent? fun(name: string, ...: any)
---From each game event in hooks.json "events": its name (e.g. "BowlingStartEvent"),
---then what the game sends (the event, then its own extras). Read what you need
---and keep only numbers and text: never keep the event or a player after returning.
---@field onGameEvent? fun(name: string, event: any, ...: any)
---Before a hook marked "reset" (a new match): forget everything about the last one.
---@field reset? fun()
---From a "prefix" hook, before the game function: return nothing to leave it
---alone, "args", ... to call it with new arguments, or "skip", ... to return
---these values without calling it.
---@field prefix? fun(name: string, ...: any): (string|nil), ...
---From a "postfix" hook, after it: return nothing to keep its results, or
---"replace", ... to return these instead. results is a copy (results.n values).
---@field postfix? fun(name: string, results: table, ...: any): (string|nil), ...
---From a line hook (hooks.json "lines"), at one line inside a game function:
---the line hook's event, then its locals in the order hooks.json lists them.
---Return nothing to let the game carry on, "set", ... to give those locals new
---values (in order, as many as you give), or, only for a line hook with
---"canReturn": true, "return", ... to end the game function with these values.
---@field line? fun(name: string, ...: any): (string|nil), ...
---Every frame of a match, with "overlay": true: draw with canvas (it does
---nothing outside this call; never keep it). dt: seconds since the last frame.
---@field draw? fun(canvas: ExtraCoverCanvas, dt: number)

---What a feature draws on, in 1920 x 1080 screen pixels (0, 0 top left).
---At most 64 boxes and 32 texts a frame; each call returns false past that.
---Colours are { r, g, b, a } from 0 to 1.
---@class ExtraCoverCanvas
---@field width number   1920
---@field height number  1080
---@field box fun(x: number, y: number, w: number, h: number, colour?: number[]): boolean  A filled rectangle.
---@field text fun(x: number, y: number, text: any, opts?: { size?: "small"|"medium", align?: "left"|"centre"|"right", width?: number, colour?: number[] }): boolean  One line (120 characters), vertically centred on y + half its height.
