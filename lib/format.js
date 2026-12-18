'use strict';

// The feature format: feature.json + hooks.json → the recipe Extra Cover
// reads. These are the published rules (docs/FORMAT.md); Extra Cover checks
// the same rules again when it installs a feature.

const ID_RE = /^[a-z0-9][a-z0-9-]{1,39}$/;
const VERSION_RE = /^\d{1,4}(\.\d{1,4}){0,3}$/;
const FILE_RE = /^[a-z0-9_]+(\/[a-z0-9_]+){0,6}\.lua$/;
const NAME = '[A-Za-z_][A-Za-z0-9_]{0,47}';
// Class.method, or a function of the file itself (one name: setupWeather)
const TARGET_RE = new RegExp(`^${NAME}(\\.${NAME}){0,3}$`);
// tune: Name.field[1].field paths in a game data file
const TUNE_PATH_RE = /^[A-Za-z_][A-Za-z0-9_]{0,47}(\.[A-Za-z_][A-Za-z0-9_]{0,47}|\[[1-9][0-9]{0,3}\])*$/;
const TUNE_TEXT_RE = /^[A-Za-z0-9 ._-]{0,64}$/;
// Where tune may set values: presentation data only (lighting, weather
// visuals, the match setup's tile labels). Tuned values apply in every mode,
// online included, so gameplay config (design/cricket/…) is never tunable.
const TUNE_PLACES = Object.freeze(['intermediatelua/visualconfig/', 'intermediatelua/lighting/', 'design/matchsettingstile_config.lua']);
const tunePlaceOk = (file) => TUNE_PLACES.some((p) => (p.endsWith('/') ? file.startsWith(p) : file === p));
const tuneKeys = (p) => p.match(/[A-Za-z_][A-Za-z0-9_]*|\[[0-9]+\]/g).map((k) => (k[0] === '[' ? Number(k.slice(1, -1)) : k));
const EVENT_RE = /^[A-Za-z][A-Za-z0-9]{0,31}$/;
const KEY_RE = /^[A-Za-z][A-Za-z0-9_]{0,31}$/;
const SETTING_TEXT_RE = /^[A-Za-z0-9 ._-]*$/;
// a colour setting (a "colour" control's value): #RRGGBB
const COLOUR_RE = /^#[0-9A-Fa-f]{6}$/;
// A game event's name, as the game names it (e.g. BowlingStartEvent).
// What a player reads beside a control: plain words only.
const LABEL_RE = /^[A-Za-z0-9 .,'()%&/+?!:-]+$/;
const GAME_EVENT_RE = /^[A-Z][A-Za-z0-9]{0,58}Event$/;
// Game events reach a feature through this game file; a feature that only
// hears events names it as its file, with no hooks.
const EVENT_FILE = 'listeners/vibration/vibration_listener.lua';
// A feature that draws ("overlay": true) draws from this game file; one that
// only draws names it as its file, with no hooks.
const OVERLAY_FILE = 'sim/hud/emotesdisplay_hud.lua';
// input: the keys and buttons a feature may react to (Extra Cover's
// features/recipe.js INPUT_NAMES; the compat test holds the two equal)
const INPUT_PAD = ['cross', 'circle', 'square', 'triangle', 'l1', 'r1', 'l2', 'r2', 'l3', 'r3', 'dpad-up', 'dpad-down', 'dpad-left', 'dpad-right'];
// the sticks: values only (ctx.input.axis), never presses; l2/r2 are both
const INPUT_AXES = ['ljoy-x', 'ljoy-y', 'rjoy-x', 'rjoy-y'];
const INPUT_NAMES = [...'abcdefghijklmnopqrstuvwxyz0123456789'].concat(Array.from({ length: 12 }, (_, i) => `F${i + 1}`), INPUT_PAD, INPUT_AXES);
// A feature that plays the game's sounds ("sound": true) reaches the game's
// sound player in this file. Properties a feature adds to the game's view
// models ("props" in hooks.json) are named Ec + a capital letter.
const SOUND_FILE = 'app/sound/sound_mixin.lua';
const PROP_RE = /^Ec[A-Z][A-Za-z0-9_]{0,29}$/;
const CLASS_RE = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/;
const PROP_TYPES = ['string', 'bool', 'number', 'int', 'image'];
// a hold hook's own limit in seconds: Extra Cover lets the game go past it (its recipe.js HOLD_MAX)
// ctx.camera's limits (Extra Cover's features/camera-shot.js; the compat test holds them equal)
const CAMERA_FILE = 'sim/universe/universe.lua';
const CAMERA = { side: 250, low: 0.3, high: 120, fovMin: 5, fovMax: 90, secondsMin: 0.5, secondsMax: 10 };
// menu: the pause menu page (Extra Cover's features/pause-menu.js): its file,
// its longest title and the controls it can show
const MENU = { file: 'app/gameplay/gameplaypaused_uistate_hub_settings_general.lua', title: 24, kinds: ['number', 'toggle', 'choice'] };
// ctx.time's limits (Extra Cover's features/slow-motion.js)
const TIME = { factorMin: 0.1, factorMax: 0.9, secondsMin: 0.2, secondsMax: 5 };
const HOLD_MAX = { min: 0.5, max: 60 };
const LIMITS = { tuneFiles: 16, tuneValues: 256, tuneDepth: 8, imports: 16, writes: 16, dataFiles: 32, dataBytes: 1024 * 1024, propClasses: 8, props: 128, anchors: 8, anchorLen: 160, hooks: 48, more: 11, events: 32, controls: 16, choices: 12, label: 40, help: 160, settings: 32, settingString: 64, fileLen: 120, name: 120, author: 120, description: 4000 };
const RESERVED = new Set(['and', 'break', 'do', 'else', 'elseif', 'end', 'false', 'for', 'function', 'goto', 'if', 'in',
  'local', 'nil', 'not', 'or', 'repeat', 'return', 'then', 'true', 'until', 'while', '_G', '_ENV']);

const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const Ui = require('./ui.js');
const Caps = require('./capabilities.js');
const Moments = require('./moments.js');
const Lines = require('./lines.js');
const { BLOCKED, FIELD_BLOCKED, FIELD_NOTED } = require('./lint.js');
// writes: the game fields ctx.game.set may change. Never a metamethod ("__"),
// a Lua keyword, or a name the restricted environment hides.
const FIELD_RE = /^[A-Za-z_][A-Za-z0-9_]{0,47}$/;
const WRITE_REFUSED = new Set([...BLOCKED, ...FIELD_BLOCKED, ...FIELD_NOTED, 'setmetatable']);
// data/ and ctx.files names: a-z, 0-9, _ and -, an optional .extension; never
// a Windows device name (con, nul, com1...).
const DATA_NAME_SHAPE = /^[a-z0-9][a-z0-9_-]{0,47}(\.[a-z0-9]{1,8})?$/;
const DEVICE_RE = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\.|$)/;
// imports: game modules (the name the game's import() takes), reached by their last part.
const IMPORT_RE = /^[a-z0-9_-]+(\.[a-z0-9_-]+){1,6}$/;
const IMPORT_SHORT_RE = /^[a-z_][a-z0-9_]{0,47}$/;
// never the game's loader and class machinery, which hands out module environments
const IMPORT_REFUSED_PREFIX = ['core.foundation.'];
const dataName = (s) => typeof s === 'string' && DATA_NAME_SHAPE.test(s) && !DEVICE_RE.test(s);

// Returns { recipe, manifest, problems: [text] }. `ui` is ui.json's value, if
// any. With ui and no hooks (hooks null), a feature made only of UI edits.
// `data` is { name: size } for the files in data/, if any.
function compose(feature, hooks, ui, data) {
  const problems = [];
  const bad = (m) => problems.push(m);
  const only = (obj, keys, where) => { for (const k of Object.keys(obj)) if (!keys.includes(k)) bad(`${where}: unknown field "${k}"`); };

  if (!isPlain(feature)) { bad('feature.json must be an object'); feature = {}; }
  if (hooks === null && ui !== undefined && ui !== null) {
    if (data && Object.keys(data).length) bad('data/: a feature made only of UI edits has no Lua, so no data files');
    return composeUiOnly(feature, ui, problems);
  }
  if (!isPlain(hooks)) { bad('hooks.json must be an object'); hooks = {}; }
  only(feature, ['id', 'name', 'version', 'author', 'description', 'settings', 'runsIn', 'controls', 'store', 'overlay', 'sound', 'files', 'pictures', 'fast', 'sounds', 'debug', 'input', 'match', 'images', 'camera', 'time', 'menu', 'players'], 'feature.json');
  for (const k of ['files', 'pictures', 'fast', 'debug', 'match', 'images', 'camera', 'time', 'players']) if (feature[k] !== undefined && typeof feature[k] !== 'boolean') bad(`feature.json ${k}: true or false`);
  if (feature.sound !== undefined && typeof feature.sound !== 'boolean') bad('feature.json sound: true or false');
  if (feature.overlay !== undefined && typeof feature.overlay !== 'boolean') bad('feature.json overlay: true or false');
  // images: canvas.image in draw(); only with overlay
  if (feature.images === true && feature.overlay !== true) bad('feature.json images: pictures are drawn with canvas.image in draw(), so it needs "overlay": true');
  // input: keys and buttons the feature reacts to (onInput, ctx.input.down)
  let keys = [];
  if (feature.input !== undefined) {
    if (!Array.isArray(feature.input) || !feature.input.length || feature.input.length > 12) bad('feature.json input: a list of 1-12 key, button or stick names');
    else {
      for (const k of feature.input) if (typeof k !== 'string' || !INPUT_NAMES.includes(k)) bad(`feature.json input: "${String(k).slice(0, 32)}" is not a key or button Extra Cover reads (a-z, 0-9, F1-F12, ${INPUT_PAD.join(', ')}, ${INPUT_AXES.join(', ')})`);
      if (new Set(feature.input).size !== feature.input.length) bad('feature.json input: each key once');
      keys = feature.input.filter((k) => typeof k === 'string' && INPUT_NAMES.includes(k));
    }
  }
  if (feature.store !== undefined && typeof feature.store !== 'boolean') bad('feature.json store: true or false');
  // Where it may act: "offline" (default) = ordinary offline matches only;
  // "anywhere" = online, ranked and co-op too (for features that cannot change play).
  if (feature.runsIn !== undefined && feature.runsIn !== 'offline' && feature.runsIn !== 'anywhere') {
    bad('feature.json runsIn: "offline" (the default) or "anywhere"');
  }
  only(hooks, ['file', 'anchors', 'hooks', 'lines', 'more', 'events', 'moments', 'props', 'writes', 'imports', 'tune'], 'hooks.json');
  // tune: values set in game data files each time they load
  let tune = [];
  if (hooks.tune !== undefined) {
    if (!Array.isArray(hooks.tune) || !hooks.tune.length || hooks.tune.length > LIMITS.tuneFiles) bad(`hooks.json tune: a list of 1-${LIMITS.tuneFiles} game files`);
    else {
      const seen = new Set();
      let count = 0;
      for (const [i, x] of hooks.tune.entries()) {
        const where = `hooks.json tune ${i + 1}`;
        if (!isPlain(x)) { bad(`${where}: an object { file, values }`); continue; }
        only(x, ['file', 'values'], where);
        if (typeof x.file !== 'string' || x.file.length > LIMITS.fileLen || !FILE_RE.test(x.file)) { bad(`${where}: file must be a game Lua path`); continue; }
        if (!tunePlaceOk(x.file)) { bad(`${where}: tune only changes presentation data (${TUNE_PLACES.join(', ')}), never gameplay`); continue; }
        if (seen.has(x.file)) bad(`${where}: ${x.file} is listed twice`);
        seen.add(x.file);
        if (!isPlain(x.values) || !Object.keys(x.values).length) { bad(`${where}: values is an object of path → value`); continue; }
        const values = {};
        for (const [p, v] of Object.entries(x.values)) {
          count++;
          if (p.length > 160 || !TUNE_PATH_RE.test(p) || tuneKeys(p).length > LIMITS.tuneDepth || WRITE_REFUSED.has(tuneKeys(p)[0]) || RESERVED.has(tuneKeys(p)[0])) { bad(`${where}: "${String(p).slice(0, 60)}" is not a path in a data file (Name.field[1].field)`); continue; }
          if (!((typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 1e9) || typeof v === 'boolean' || (typeof v === 'string' && TUNE_TEXT_RE.test(v)))) { bad(`${where}: ${p}: a number, true/false or short plain text`); continue; }
          values[p] = v;
        }
        tune.push({ file: x.file, values });
      }
      if (count > LIMITS.tuneValues) bad(`hooks.json tune: at most ${LIMITS.tuneValues} values in all`);
    }
  }
  // imports: game modules Extra Cover loads for the feature
  let imports = [];
  if (hooks.imports !== undefined) {
    if (!Array.isArray(hooks.imports) || !hooks.imports.length || hooks.imports.length > LIMITS.imports) bad(`hooks.json imports: a list of 1-${LIMITS.imports} game module names`);
    else {
      const shorts = new Set();
      for (const m of hooks.imports) {
        const short = typeof m === 'string' ? m.split('.').pop() : '';
        if (typeof m !== 'string' || m.length > 120 || !IMPORT_RE.test(m) || IMPORT_REFUSED_PREFIX.some((x) => m.startsWith(x)) || !IMPORT_SHORT_RE.test(short) || RESERVED.has(short) || WRITE_REFUSED.has(short)) bad(`hooks.json imports: "${String(m).slice(0, 60)}" is not a game module a feature may import`);
        else if (shorts.has(short)) bad(`hooks.json imports: two modules end in "${short}"`);
        shorts.add(short);
      }
      imports = [...hooks.imports];
    }
  }
  // writes: [field names] ctx.game.set may change
  let writes = [];
  if (hooks.writes !== undefined) {
    if (!Array.isArray(hooks.writes) || !hooks.writes.length || hooks.writes.length > LIMITS.writes) bad(`hooks.json writes: a list of 1-${LIMITS.writes} game field names`);
    else {
      for (const w of hooks.writes) {
        if (typeof w !== 'string' || !FIELD_RE.test(w) || w.startsWith('__') || RESERVED.has(w) || WRITE_REFUSED.has(w)) bad(`hooks.json writes: "${String(w).slice(0, 48)}" is not a field a feature may set`);
      }
      if (new Set(hooks.writes).size !== hooks.writes.length) bad('hooks.json writes: each field once');
      writes = [...hooks.writes];
    }
  }
  // data/: name → size of each file the pack brings
  let dataSizes = null;
  if (data && Object.keys(data).length) {
    const names = Object.keys(data).sort();
    if (names.length > LIMITS.dataFiles) bad(`data/: at most ${LIMITS.dataFiles} files`);
    let total = 0;
    dataSizes = {};
    for (const n of names) {
      if (!dataName(n)) bad(`data/${n}: a data file name is a-z, 0-9, _ and -, an optional .extension (not a Windows device name)`);
      total += data[n];
      dataSizes[n] = data[n];
    }
    if (total > LIMITS.dataBytes) bad(`data/: at most ${LIMITS.dataBytes} bytes in all`);
  }
  // sounds: the feature's own sounds, name -> a .wav in data/ (Extra Cover
  // puts each on one of its carriers; ctx.sound.play(name) in matches)
  const ownSounds = {};
  if (feature.sounds !== undefined) {
    if (!isPlain(feature.sounds) || !Object.keys(feature.sounds).length || Object.keys(feature.sounds).length > 3) bad('feature.json sounds: 1-3 sounds, name -> a .wav in data/');
    else {
      for (const [name, file] of Object.entries(feature.sounds)) {
        if (!/^[a-z][a-z0-9_]{0,23}$/.test(name) || name.startsWith('sfx')) bad(`feature.json sounds: "${String(name).slice(0, 30)}" is not a sound name (lowercase letters, digits and _, up to 24, not starting sfx)`);
        else if (typeof file !== 'string' || !/\.wav$/i.test(file) || !dataSizes || dataSizes[file] === undefined) bad(`feature.json sounds: ${name} must name a .wav in data/`);
        else ownSounds[name] = file;
      }
    }
  }
  // props: [{ file, class, add: { EcName: "string" | "bool" | "number" | "int" } }]
  const props = [];
  if (hooks.props !== undefined) {
    if (!Array.isArray(hooks.props) || !hooks.props.length || hooks.props.length > LIMITS.propClasses) bad(`hooks.json props: a list of 1-${LIMITS.propClasses} view model classes`);
    else {
      const seenClass = new Set();
      hooks.props.forEach((p, i) => {
        const where = `hooks.json props ${i + 1}`;
        if (!isPlain(p)) { bad(`${where}: an object { file, class, add }`); return; }
        only(p, ['file', 'class', 'add'], where);
        if (typeof p.file !== 'string' || p.file.length > LIMITS.fileLen || !FILE_RE.test(p.file)) bad(`${where}: file must be a game Lua path (a-z, 0-9, _ and /, ending .lua)`);
        if (typeof p.class !== 'string' || !CLASS_RE.test(p.class) || RESERVED.has(p.class)) bad(`${where}: class must be the name of a game view model class`);
        else if (seenClass.has(p.class)) bad(`${where}: ${p.class} is listed twice`);
        seenClass.add(p.class);
        const add = {};
        if (!isPlain(p.add) || !Object.keys(p.add).length || Object.keys(p.add).length > LIMITS.props) bad(`${where}: add is 1-${LIMITS.props} properties, name → type`);
        else for (const [name, type] of Object.entries(p.add)) {
          if (!PROP_RE.test(name)) bad(`${where}: "${String(name).slice(0, 40)}" must start with Ec and a capital letter (letters, digits and _, up to 32)`);
          else if (!PROP_TYPES.includes(type)) bad(`${where}: ${name} is "string", "bool", "number", "int" or "image"`);
          else add[name] = type;
        }
        props.push({ file: p.file, class: p.class, add });
      });
    }
  }
  let events = [];
  if (hooks.events !== undefined) {
    if (!Array.isArray(hooks.events) || !hooks.events.length || hooks.events.length > LIMITS.events) bad(`hooks.json events: a list of 1-${LIMITS.events} game event names`);
    else {
      for (const e of hooks.events) if (typeof e !== 'string' || !GAME_EVENT_RE.test(e)) bad(`hooks.json events: "${String(e).slice(0, 64)}" is not a game event name (e.g. BowlingStartEvent)`);
      if (new Set(hooks.events).size !== hooks.events.length) bad('hooks.json events: each event once');
      events = [...hooks.events];
    }
  }
  // moments: cricket moments by name (lib/moments.js); onMoment(name), nothing from the game
  let moments = [];
  if (hooks.moments !== undefined) {
    if (!Array.isArray(hooks.moments) || !hooks.moments.length || hooks.moments.length > Moments.NAMES.length) bad(`hooks.json moments: a list of 1-${Moments.NAMES.length} moment names`);
    else {
      for (const m of hooks.moments) if (typeof m !== 'string' || !Moments.NAMES.includes(m)) bad(`hooks.json moments: "${String(m).slice(0, 32)}" is not a moment (${Moments.NAMES.join(', ')})`);
      if (new Set(hooks.moments).size !== hooks.moments.length) bad('hooks.json moments: each moment once');
      moments = hooks.moments.filter((m) => Moments.NAMES.includes(m));
    }
  }

  if (typeof feature.id !== 'string' || !ID_RE.test(feature.id)) bad('feature.json id: 2-40 of a-z, 0-9 and "-", starting with a letter or digit');
  if (typeof feature.version !== 'string' || !VERSION_RE.test(feature.version)) bad('feature.json version: plain dotted numbers, e.g. 1.0.0');
  for (const k of ['name', 'author', 'description']) {
    const v = feature[k];
    if (k !== 'description' && (typeof v !== 'string' || !v.trim())) bad(`feature.json ${k}: required text`);
    else if (v !== undefined && (typeof v !== 'string' || v.length > LIMITS[k])) bad(`feature.json ${k}: text of at most ${LIMITS[k]} characters`);
  }

  const settings = {};
  if (feature.settings !== undefined) {
    if (!isPlain(feature.settings)) bad('feature.json settings: an object of name → value');
    else {
      const keys = Object.keys(feature.settings);
      if (keys.length > LIMITS.settings) bad(`feature.json settings: at most ${LIMITS.settings}`);
      for (const k of keys) {
        const v = feature.settings[k];
        if (!KEY_RE.test(k) || RESERVED.has(k)) { bad(`setting "${k}": names are letters, digits and _, starting with a letter`); continue; }
        if (typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 1e9) ||
            (typeof v === 'string' && v.length <= LIMITS.settingString && (SETTING_TEXT_RE.test(v) || COLOUR_RE.test(v)))) settings[k] = v;
        else bad(`setting "${k}": a number, true/false, a colour #RRGGBB, or short text of letters, digits, spaces and . _ -`);
      }
    }
  }

  // controls: the settings a player may change in Extra Cover. The setting's
  // own value is the default; a number control needs its range.
  const controls = {};
  if (feature.controls !== undefined) {
    const keys = isPlain(feature.controls) ? Object.keys(feature.controls) : [];
    if (!isPlain(feature.controls) || !keys.length || keys.length > LIMITS.controls) bad(`feature.json controls: an object of 1-${LIMITS.controls} setting name → control`);
    for (const k of keys) {
      const where = `feature.json control "${String(k).slice(0, 40)}"`;
      const c = feature.controls[k];
      if (!Object.prototype.hasOwnProperty.call(settings, k)) { bad(`${where}: there is no setting by that name`); continue; }
      if (!isPlain(c)) { bad(`${where}: an object { label, ... }`); continue; }
      const def = settings[k];
      // a text setting is a choice, or with type "text" or "colour" a field the player fills
      if (c.type !== undefined && (typeof def !== 'string' || !['text', 'colour'].includes(c.type))) { bad(`${where}: type is "text" or "colour", for a text setting`); continue; }
      const kind = typeof def === 'number' ? 'number' : typeof def === 'boolean' ? 'toggle' : c.type === 'text' ? 'text' : c.type === 'colour' ? 'colour' : 'choice';
      only(c, ['label', 'help', ...(kind === 'number' ? ['min', 'max', 'step'] : kind === 'choice' ? ['choices'] : kind === 'text' ? ['type', 'maxLength'] : kind === 'colour' ? ['type'] : [])], where);
      const text = (v, max, what) => { if (typeof v !== 'string' || !v.trim() || v.length > max || !LABEL_RE.test(v)) bad(`${where}: ${what} is 1-${max} characters of plain text`); };
      text(c.label, LIMITS.label, 'label');
      if (c.help !== undefined) text(c.help, LIMITS.help, 'help');
      const out = { label: c.label, ...(c.help !== undefined ? { help: c.help } : {}) };
      if (kind === 'number') {
        const num = (v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 1e9;
        if (!num(c.min) || !num(c.max) || c.min >= c.max) bad(`${where}: min and max are numbers, min below max`);
        else if (def < c.min || def > c.max) bad(`${where}: the setting's value ${def} is outside ${c.min}-${c.max}`);
        if (c.step !== undefined && (!num(c.step) || c.step <= 0 || !(c.step <= c.max - c.min))) bad(`${where}: step is a number above 0, no more than max - min`);
        Object.assign(out, { min: c.min, max: c.max, ...(c.step !== undefined ? { step: c.step } : {}) });
      } else if (kind === 'choice') {
        if (!Array.isArray(c.choices) || c.choices.length < 2 || c.choices.length > LIMITS.choices) bad(`${where}: choices is a list of 2-${LIMITS.choices}`);
        else {
          if (c.choices.some((v) => typeof v !== 'string' || v.length > LIMITS.settingString || !SETTING_TEXT_RE.test(v))) bad(`${where}: each choice is short plain text`);
          if (new Set(c.choices).size !== c.choices.length) bad(`${where}: each choice once`);
          if (!c.choices.includes(def)) bad(`${where}: the setting's value "${def}" is not one of its choices`);
          out.choices = [...c.choices];
        }
      } else if (kind === 'text') {
        if (c.maxLength !== undefined && (!Number.isInteger(c.maxLength) || c.maxLength < 1 || c.maxLength > LIMITS.settingString)) bad(`${where}: maxLength is a whole number from 1 to ${LIMITS.settingString}`);
        out.type = 'text';
        out.maxLength = Number.isInteger(c.maxLength) ? c.maxLength : 32;
        if (def.length > out.maxLength) bad(`${where}: the setting's value is longer than maxLength`);
      } else if (kind === 'colour') {
        if (!COLOUR_RE.test(def)) bad(`${where}: the setting's value is a colour, #RRGGBB`);
        out.type = 'colour';
      }
      controls[k] = out;
    }
  }

  // menu: "Title": a page with these controls in the game's Pause > Settings
  if (feature.menu !== undefined) {
    if (typeof feature.menu !== 'string' || !feature.menu.trim() || feature.menu.length > MENU.title || !LABEL_RE.test(feature.menu)) bad(`feature.json menu: the page's title, 1-${MENU.title} characters of plain text`);
    const kindOf = (k) => (typeof settings[k] === 'number' ? 'number' : typeof settings[k] === 'boolean' ? 'toggle' : controls[k].type || 'choice');
    if (!Object.keys(controls).some((k) => MENU.kinds.includes(kindOf(k)))) bad('feature.json menu: the page shows your controls: add a number, switch or choice to "controls"');
  }

  // One game file: its path, anchors and hooks. `pre` names it in messages.
  const seen = new Set();
  let hookCount = 0, lineCount = 0;
  // Line hooks (FORMAT.md "Line hooks"): a call to M.line at one line inside
  // a game function, with some of the locals on that line. Same rules as
  // Extra Cover's app/features/recipe.js.
  const readLines = (part, pre) => {
    const out = [];
    if (part.lines === undefined) return out;
    if (!Array.isArray(part.lines) || !part.lines.length || part.lines.length > Lines.LIMITS.lines) { bad(`${pre} lines: a list of 1-${Lines.LIMITS.lines} line hooks`); return out; }
    for (const [i, l] of part.lines.entries()) {
      const where = `${pre} line hook ${i + 1}`;
      if (!isPlain(l)) { bad(`${where}: an object { at, side, event, ... }`); continue; }
      only(l, ['at', 'side', 'target', 'locals', 'event', 'optional', 'runsIn', 'canReturn'], where);
      const atOk = typeof l.at === 'string' && l.at.trim().length > 0 && l.at.length <= LIMITS.anchorLen && !/[\u0000-\u001f\u007f]/.test(l.at);
      if (!atOk) bad(`${where}: at is 1-${LIMITS.anchorLen} characters of one line, copied from the game file`);
      if (l.side !== 'before' && l.side !== 'after') bad(`${where}: side is "before" or "after" (the line)`);
      if (l.target !== undefined && (typeof l.target !== 'string' || !TARGET_RE.test(l.target) || l.target.split('.').some((p) => RESERVED.has(p)))) bad(`${where}: target is the game function the line is in, e.g. ClassName.method`);
      const locals = l.locals === undefined ? [] : l.locals;
      if (!Array.isArray(locals) || locals.length > Lines.LIMITS.locals) bad(`${where}: locals is a list of at most ${Lines.LIMITS.locals} numbered names`);
      else {
        const atNames = new Set(atOk ? l.at.match(/\b(?:arg|var|iter)_\d+_\d+\b/g) || [] : []);
        for (const n of locals) {
          if (typeof n !== 'string' || !Lines.NUMBERED_RE.test(n)) bad(`${where}: locals are numbered names from the game file, e.g. var_4_8 or arg_4_2`);
          else if (!atNames.has(n) && !(l.target !== undefined && Lines.ARG_RE.test(n))) bad(`${where}: ${n} is not in "at"${l.target !== undefined ? ' and is not an argument of the target' : ' (with no target, only names on the line)'}`);
        }
        if (new Set(locals).size !== locals.length) bad(`${where}: each local once`);
      }
      if (typeof l.event !== 'string' || !EVENT_RE.test(l.event)) bad(`${where}: a line hook names itself in "event" (letters and digits)`);
      if (l.optional !== undefined && typeof l.optional !== 'boolean') bad(`${where}: optional is true or false`);
      if (l.runsIn !== undefined && l.runsIn !== 'anywhere') bad(`${where}: runsIn on a line hook can only be "anywhere"`);
      if (l.canReturn !== undefined && typeof l.canReturn !== 'boolean') bad(`${where}: canReturn is true or false`);
      if (l.canReturn === true && l.target === undefined) bad(`${where}: canReturn needs a target (the function that returns)`);
      const key = `${part.file}|line|${l.target || ''}|${l.side}|${l.at}`;
      if (seen.has(key)) bad(`${where}: the same line is already hooked ${l.side}`);
      seen.add(key);
      out.push({ at: l.at, side: l.side, ...(l.target !== undefined ? { target: l.target } : {}), locals: Array.isArray(locals) ? [...locals] : [], event: l.event,
        ...(l.optional === true ? { optional: true } : {}), ...(l.runsIn === 'anywhere' ? { runsIn: 'anywhere' } : {}), ...(l.canReturn === true ? { canReturn: true } : {}) });
    }
    return out;
  };
  const readPart = (part, pre, minHooks = 1) => {
    if (typeof part.file !== 'string' || part.file.length > LIMITS.fileLen || !FILE_RE.test(part.file)) {
      bad(`${pre} file: one game Lua path, e.g. folder/name.lua (a-z, 0-9, _ and /)`);
    }

    const anchors = [];
    if (part.anchors !== undefined && (!Array.isArray(part.anchors) || part.anchors.length > LIMITS.anchors)) bad(`${pre} anchors: a list of at most ${LIMITS.anchors}`);
    else for (const [i, a] of (part.anchors || []).entries()) {
      const where = `${pre} anchor ${i + 1}`;
      if (!isPlain(a)) { bad(`${where}: an object { line, count }`); continue; }
      only(a, ['line', 'count'], where);
      if (typeof a.line !== 'string' || !a.line.length || a.line.length > LIMITS.anchorLen || /[\u0000-\u001f\u007f]/.test(a.line)) bad(`${where}: line must be 1-${LIMITS.anchorLen} characters of one line, copied from the game file`);
      if (!Number.isInteger(a.count) || a.count < 1 || a.count > 64) bad(`${where}: count must be 1-64 (how often the line is in the file)`);
      anchors.push({ line: a.line, count: a.count });
    }

    const lines = readLines(part, pre);
    lineCount += lines.length;
    if (lines.length) minHooks = 0;   // a file may have only line hooks
    if (lines.length && part.hooks === undefined) part = { ...part, hooks: [] };
    const list = [];
    if (!Array.isArray(part.hooks) || part.hooks.length < minHooks || part.hooks.length > LIMITS.hooks) bad(`${pre} hooks: a list of ${minHooks}-${LIMITS.hooks}`);
    else {
      for (const [i, h] of part.hooks.entries()) {
        const where = `${pre} hook ${i + 1}`;
        if (!isPlain(h)) { bad(`${where}: an object`); continue; }
        only(h, ['target', 'when', 'call', 'event', 'reset', 'optional', 'runsIn', 'max'], where);
        // runsIn "anywhere": this hook also runs in menus and while a match is set up
        if (h.runsIn !== undefined && h.runsIn !== 'anywhere') bad(`${where}: runsIn on a hook can only be "anywhere"`);
        if (typeof h.target === 'string' && !h.target.includes('.') && (WRITE_REFUSED.has(h.target) || ['import', 'register', 'load', 'require', 'module'].includes(h.target))) bad(`${where}: ${h.target} cannot be hooked`);
        if (typeof h.target !== 'string' || !TARGET_RE.test(h.target) || h.target.split('.').some((p) => RESERVED.has(p))) bad(`${where}: target is the game's function, e.g. ClassName.method`);
        if (h.when !== 'before' && h.when !== 'after') bad(`${where}: when is "before" or "after"`);
        if (!['update', 'event', 'prefix', 'postfix', 'hold'].includes(h.call)) bad(`${where}: call is "update", "event", "prefix", "postfix" or "hold"`);
        if (h.call === 'prefix' && h.when !== 'before') bad(`${where}: a prefix hook runs "before"`);
        if (h.call === 'postfix' && h.when !== 'after') bad(`${where}: a postfix hook runs "after"`);
        if (h.call === 'hold' && h.when !== 'before') bad(`${where}: a hold hook runs "before"`);
        if (h.call === 'hold' && !(typeof h.max === 'number' && Number.isFinite(h.max) && h.max >= HOLD_MAX.min && h.max <= HOLD_MAX.max)) bad(`${where}: a hold hook has max, its limit in seconds (${HOLD_MAX.min}-${HOLD_MAX.max})`);
        if (h.call !== 'hold' && h.max !== undefined) bad(`${where}: only a hold hook has max`);
        const named = h.call === 'event' || h.call === 'prefix' || h.call === 'postfix' || h.call === 'hold';
        if (named && (typeof h.event !== 'string' || !EVENT_RE.test(h.event))) bad(`${where}: an ${h.call} hook names itself in "event" (letters and digits)`);
        if (!named && h.event !== undefined) bad(`${where}: an update hook names no event`);
        if (h.reset !== undefined && typeof h.reset !== 'boolean') bad(`${where}: reset is true or false`);
        if (h.optional !== undefined && typeof h.optional !== 'boolean') bad(`${where}: optional is true or false`);
        const key = `${part.file}|${h.target}|${h.when}`;
        if (seen.has(key)) bad(`${where}: ${h.target} is already hooked ${h.when}`);
        seen.add(key);
        list.push({ target: h.target, when: h.when, call: h.call, ...(named ? { event: h.event } : {}), ...(h.call === 'hold' ? { max: h.max } : {}), ...(h.reset === true ? { reset: true } : {}), ...(h.optional === true ? { optional: true } : {}), ...(h.runsIn === 'anywhere' ? { runsIn: 'anywhere' } : {}) });
      }
    }

    hookCount += list.length;
    return { file: part.file, anchors, hooks: list, ...(lines.length ? { lines } : {}) };
  };
  // only the event file may have no hooks: it carries the subscriptions
  if (feature.time === true && feature.runsIn === 'anywhere') bad('feature.json time: slow motion is for offline features only (runsIn "offline"): game time is shared online');
  const bare = (feature.menu !== undefined && hooks.file === MENU.file) || ((feature.camera === true || feature.time === true) && hooks.file === CAMERA_FILE) || ((events.length || moments.length) && hooks.file === EVENT_FILE) || ((feature.overlay === true || feature.debug === true || feature.input !== undefined || feature.match === true || feature.players === true) && hooks.file === OVERLAY_FILE) || (feature.sound === true && hooks.file === SOUND_FILE) || props.some((p) => p.file === hooks.file) || (feature.sounds !== undefined && hooks.file === 'simlisteners/sound/sound_system.lua');
  const main = readPart(hooks, 'hooks.json', bare ? 0 : 1);
  // more: up to 11 further game files, one instance of the feature for all
  const more = [];
  if (hooks.more !== undefined) {
    if (!Array.isArray(hooks.more) || hooks.more.length > LIMITS.more) bad(`hooks.json more: a list of at most ${LIMITS.more} further game files`);
    else for (const [i, m] of hooks.more.entries()) {
      if (!isPlain(m)) { bad(`hooks.json more ${i + 1}: an object { file, anchors, hooks }`); continue; }
      only(m, ['file', 'anchors', 'hooks', 'lines'], `hooks.json more ${i + 1}`);
      more.push(readPart(m, `hooks.json more ${i + 1}`));
    }
  }
  const files = [main.file, ...more.map((m) => m.file)];
  if (new Set(files).size !== files.length) bad('hooks.json: each game file appears once (put all of a file\'s hooks in one place)');
  if (hookCount > LIMITS.hooks) bad(`hooks.json: at most ${LIMITS.hooks} hooks in all files together`);
  if (lineCount > Lines.LIMITS.lines) bad(`hooks.json: at most ${Lines.LIMITS.lines} line hooks in all files together`);
  const { anchors, hooks: list } = main;

  let uiEdits = null;
  if (ui !== undefined && ui !== null) {
    const r = Ui.read(ui);
    problems.push(...r.problems);
    if (r.edits.length) uiEdits = r.edits;
  }

  const recipe = { format: 1, id: feature.id, version: feature.version, file: main.file, anchors, hooks: list, ...(main.lines ? { lines: main.lines } : {}), settings,
    runsIn: feature.runsIn === 'anywhere' ? 'anywhere' : 'offline', ...(more.length ? { more } : {}), ...(events.length ? { events } : {}), ...(moments.length ? { moments } : {}), ...(Object.keys(controls).length ? { controls } : {}), ...(feature.menu !== undefined ? { menu: feature.menu } : {}), ...(feature.store === true ? { store: true } : {}), ...(feature.overlay === true ? { overlay: true } : {}), ...(feature.sound === true ? { sound: true } : {}), ...(props.length ? { props } : {}), ...(uiEdits ? { ui: uiEdits } : {}),
    ...(feature.files === true ? { files: true } : {}), ...(feature.pictures === true ? { pictures: true } : {}), ...(writes.length ? { writes } : {}), ...(dataSizes ? { data: dataSizes } : {}), ...(imports.length ? { imports } : {}), ...(tune.length ? { tune } : {}), ...(feature.fast === true ? { fast: true } : {}), ...(Object.keys(ownSounds).length ? { sounds: ownSounds } : {}), ...(feature.debug === true ? { debug: true } : {}), ...(keys.length ? { input: [...new Set(keys)] } : {}), ...(feature.match === true ? { match: true } : {}), ...(feature.players === true ? { players: true } : {}), ...(feature.images === true ? { images: true } : {}), ...(feature.camera === true ? { camera: true } : {}), ...(feature.time === true ? { time: true } : {}) };
  // what it uses, said so Extra Cover can tell a feature made for a newer version
  recipe.needs = Caps.of(recipe);
  const manifest = {
    id: feature.id, name: feature.name, version: feature.version, author: feature.author,
    ...(feature.description ? { description: feature.description } : {}),
    kind: 'feature', files: [], feature: { format: 1, unsigned: true },
  };
  return { recipe, manifest, problems };
}

// No Lua: feature.json names it, ui.json holds the edits. Nothing that needs
// Lua (settings, controls, store, overlay) is allowed.
function composeUiOnly(feature, ui, problems) {
  const bad = (m) => problems.push(m);
  for (const k of Object.keys(feature)) if (!['id', 'name', 'version', 'author', 'description', 'settings', 'runsIn'].includes(k)) {
    bad(['controls', 'store', 'overlay', 'sound', 'files', 'pictures', 'fast', 'sounds', 'debug', 'input', 'match', 'images', 'camera', 'time', 'menu', 'players'].includes(k) ? `feature.json ${k}: a feature made only of UI edits has no Lua, so no ${k}` : `feature.json: unknown field "${k}"`);
  }
  if (feature.settings !== undefined && (!isPlain(feature.settings) || Object.keys(feature.settings).length)) bad('feature.json settings: a feature made only of UI edits has no Lua, so no settings');
  if (feature.runsIn !== undefined && feature.runsIn !== 'offline' && feature.runsIn !== 'anywhere') bad('feature.json runsIn: "offline" (the default) or "anywhere"');
  if (typeof feature.id !== 'string' || !ID_RE.test(feature.id)) bad('feature.json id: 2-40 of a-z, 0-9 and "-", starting with a letter or digit');
  if (typeof feature.version !== 'string' || !VERSION_RE.test(feature.version)) bad('feature.json version: plain dotted numbers, e.g. 1.0.0');
  for (const k of ['name', 'author', 'description']) {
    const v = feature[k];
    if (k !== 'description' && (typeof v !== 'string' || !v.trim())) bad(`feature.json ${k}: required text`);
    else if (v !== undefined && (typeof v !== 'string' || v.length > LIMITS[k])) bad(`feature.json ${k}: text of at most ${LIMITS[k]} characters`);
  }
  const r = Ui.read(ui);
  problems.push(...r.problems);
  const recipe = { format: 1, id: feature.id, version: feature.version, ui: r.edits };
  recipe.needs = Caps.of(recipe);
  const manifest = {
    id: feature.id, name: feature.name, version: feature.version, author: feature.author,
    ...(feature.description ? { description: feature.description } : {}),
    kind: 'feature', files: [], feature: { format: 1, unsigned: true },
  };
  return { recipe, manifest, problems };
}

const hasLua = (recipe) => typeof recipe.file === 'string';

module.exports = { MENU, TIME, CAMERA, CAMERA_FILE, HOLD_MAX, FIELD_RE, WRITE_REFUSED, dataName, DEVICE_RE, compose, hasLua, LIMITS, ID_RE, EVENT_FILE, GAME_EVENT_RE, OVERLAY_FILE, SOUND_FILE, PROP_RE, PROP_TYPES, INPUT_NAMES, INPUT_PAD };
