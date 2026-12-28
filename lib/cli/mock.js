'use strict';

// Running a feature without the game: what mock/runner.lua is told about it.

const fs = require('fs');
const path = require('path');
const { BLOCKED } = require('../lint.js');
const { INFO: MOMENT_INFO } = require('../moments.js');
const Inspect = require('../inspect.js');
const Trace = require('../trace.js');
const Parts = require('../parts/index.js');
const { SDK } = require('./io.js');

const TEST_TIMEOUT_MS = 60 * 1000;

// a type from the parts ("number", or the values it can be) for the mock runner
const momentType = (t) => (/^(?:string|number|boolean)$/.test(t) ? `{ type = "${t}" }` : `{ type = "${t[0] === '"' ? 'string' : 'number'}", values = { ${t.split('|').join(', ')} } }`);
function luaValue(v) {
  if (typeof v === 'string') return luaString(v);
  if (typeof v === 'number') return String(v);
  return v ? 'true' : 'false';
}
// A Lua string literal for any text: quotes, backslashes and control characters escaped.
const luaString = (s) => `"${String(s).replace(/[\\"\u0000-\u001f\u007f]/g, (c) => `\\${String(c.charCodeAt(0)).padStart(3, '0')}`)}"`;

// The mock runner's config for a feature (test and preview): the source as
// Extra Cover compiles it, its recipe, and the test or scene files to run
// (absolute paths). Written into `work`; returns the config file.
function mockConfig(r, work, { names = [], fixtures = false, traces = [], preview = null, lifecycle = false } = {}) {
  const cfg = path.join(work, 'config.lua');
  // the source as Extra Cover compiles it (with its modules), and a map back to src/
  const inspectFile = path.join(work, 'inspect.lua');
  fs.writeFileSync(inspectFile, Inspect.SOURCE);
  const featureFile = path.join(work, 'feature.lua');
  fs.writeFileSync(featureFile, r.source);
  fs.writeFileSync(cfg, [
    'return {',
    `  feature = ${luaString(featureFile)},`,
    `  map = { ${(r.map || []).map((m) => `{ file = ${luaString(m.file)}, from = ${m.from}, to = ${m.to} }`).join(', ')} },`,
    // its own sounds, models and pictures are files of the game's, not in ctx.data
    `  data = { ${Object.keys(r.data || {}).filter((n) => Parts.byId('data').ownFiles(r.recipe)[n] === undefined).sort().map((n) => `[${luaString(n)}] = ${luaString(path.join(r.dir, 'data', n))}`).join(', ')} },`,
    // decoded pictures, as raw RGBA files in the work folder
    `  images = { ${Object.keys(r.images || {}).sort().map((n, i) => { const raw = path.join(work, `image-${i}.rgba`); fs.writeFileSync(raw, r.images[n].rgba); return `[${luaString(n)}] = { ${r.images[n].width}, ${r.images[n].height}, ${luaString(raw)} }`; }).join(', ')} },`,
    // the parts it uses: a flag each, and the stand-ins that have a file of their own (mock/parts/)
    ...Parts.FIELDS.filter((p) => p.flag).map((p) => `  ${p.field} = ${r.recipe[p.field] === true},`),
    `  parts = { ${Parts.usedBy(r.recipe).map((p) => ({ p, file: path.join(SDK, 'mock', 'parts', `${p.id}.lua`) })).filter((x) => fs.existsSync(x.file)).map(({ p, file }) => `{ file = ${luaString(file)}, limits = { ${Object.entries(p.limits || {}).map(([k, v]) => `${k} = ${Array.isArray(v) ? `{ ${v.map(luaString).join(', ')} }` : v}`).join(', ')} } }`).join(', ')} },`,
    `  writes = { ${(r.recipe.writes || []).map((w) => luaString(w)).join(', ')} },`,
    `  id = ${luaString(r.recipe.id)}, version = ${luaString(r.recipe.version)},`,
    `  settings = { ${Object.entries(r.recipe.settings || {}).map(([k, v]) => `${k} = ${luaValue(v)}`).join(', ')} },`,
    `  were = { ${Object.entries(Parts.WERE.callbacks).map(([now, old]) => `${now} = ${luaString(old)}`).join(', ')} },`,
    `  blocked = { ${BLOCKED.map((b) => luaString(b)).join(', ')} },`,
    `  input = { ${(r.recipe.input || []).map((k) => luaString(k)).join(', ')} },`,
    `  textSizes = { ${Object.keys(Parts.byId('overlay').TEXT_SIZES).map((k) => `${k} = true`).join(', ')} },`,
    `  moments = { ${(r.recipe.moments || []).map((k) => luaString(k)).join(', ')} },`,
    `  momentInfo = { ${(r.recipe.moments || []).map((m) => `${m} = { ${Object.entries(MOMENT_INFO[m] || {}).map(([k, [type]]) => `${k} = ${momentType(type)}`).join(', ')} }`).join(', ')} },`,
    `  menu = ${r.recipe.menu ? 'true' : 'false'},`,
    `  imagesWanted = ${r.recipe.overlayImages ? 'true' : 'false'},`,
    // the controls, as Extra Cover checks a live change (f.setSettings)
    `  controls = { ${Object.entries(r.recipe.controls || {}).map(([k, c]) => `${k} = { kind = ${luaString(typeof (r.recipe.settings || {})[k] === 'number' ? 'number' : typeof (r.recipe.settings || {})[k] === 'boolean' ? 'toggle' : c.type || 'choice')}${c.min !== undefined ? `, min = ${luaValue(c.min)}, max = ${luaValue(c.max)}` : ''}${c.choices ? `, choices = { ${c.choices.map((v) => luaString(v)).join(', ')} }` : ''}${c.maxLength ? `, maxLength = ${c.maxLength}` : ''} }`).join(', ')} },`,
    `  ownSounds = { ${Object.keys(r.recipe.sounds || {}).map((n) => `${n} = true`).join(', ')} },`,
    `  ownModels = { ${Object.entries(r.recipe.models || {}).map(([n, m]) => `${n} = ${Parts.byId('models').onPitch(m) ? 'false' : luaString(Parts.byId('models').gamePath(r.recipe.id, n))}`).join(', ')} },`,
    `  ownTextures = { ${Object.keys(r.recipe.textures || {}).map((n) => `[${luaString(n)}] = ${luaString(Parts.byId('textures').gamePath(r.recipe.id, n))}`).join(', ')} },`,
    // line hooks by event: whether one of them may answer "return"
    `  lines = { ${[...[r.recipe, ...(r.recipe.alsoFiles || [])].flatMap((p) => p.lines || []).reduce((m, l) => m.set(l.event, m.get(l.event) || l.canReturn === true), new Map())].map(([e, c]) => `[${luaString(e)}] = ${c}`).join(', ')} },`,
    // how each hook calls the feature, for f.match: where it runs, whether it resets first
    `  runsIn = ${luaString(r.recipe.runsIn || 'offline')},`,
    `  hooks = { ${[r.recipe, ...(r.recipe.alsoFiles || [])].flatMap((p) => [...(p.hooks || []), ...(p.lines || []).map((l) => ({ ...l, call: 'line' }))]).map((h) => `{ call = ${luaString(h.call)}, event = ${h.event ? luaString(h.event) : 'nil'}, anywhere = ${h.runsIn === 'anywhere'}, reset = ${h.reset === true}, optional = ${h.optional === true}${h.call === 'hold' ? `, max = ${h.max}` : ''} }`).join(', ')} },`,
    `  props = { ${(r.recipe.props || []).map((p) => `[${luaString(p.class)}] = { ${Object.entries(p.add).map(([n, t]) => `${n} = ${luaString(t)}`).join(', ')} }`).join(', ')} },`,
    `  tests = { ${names.map((n) => luaString(n)).join(', ')} },`,
    `  lifecycle = ${lifecycle ? 'true' : 'false'},`,
    `  preview = ${preview ? `{ out = ${luaString(preview.out)}, frames = ${preview.frames}, trace = ${preview.trace ? 'true' : 'false'}, at = ${preview.at == null ? 'nil' : preview.at}, match = ${preview.match ? 'true' : 'false'} }` : 'nil'},`,
    `  inspect = ${luaString(inspectFile)},`,
    `  fixtures = ${fixtures ? luaString(path.join(r.dir, 'test', 'fixtures.lua')) : 'nil'},`,
    `  traces = { ${traces.map((t, i) => { const f = path.join(work, `trace-${i}.lua`); fs.writeFileSync(f, Trace.toLua(t.trace)); return `{ name = ${luaString(`traces/${t.name}`)}, file = ${luaString(f)}, cut = ${t.trace.cut} }`; }).join(', ')} },`,
    '}',
  ].join('\n'));
  return cfg;
}

module.exports = { TEST_TIMEOUT_MS, mockConfig };
