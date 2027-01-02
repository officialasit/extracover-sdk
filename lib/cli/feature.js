'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { compose } = require('../format.js');
const { lint, notes: lintNotes, codeOnly } = require('../lint.js');
const { findLua, runLua } = require('../lua.js');
const Bundle = require('../bundle.js');
const Png = require('../png.js');
const Wav = require('../wav.js');
const Glb = require('../glb.js');
const Head = require('../head-shape.js');
const Parts = require('../parts/index.js');
const Caps = require('../capabilities.js');
const { InputError } = require('./io.js');
const { LIMITS, readInside, readJson, readSource, readData } = require('./files.js');

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// Does the file hand something back when it runs? A `return` outside every
// function; without one Extra Cover would find no feature in it.
function returnsSomething(code) {
  const open = [];
  for (const [word] of code.matchAll(/[A-Za-z_]\w*/g)) {
    if (word === 'function' || word === 'do' || word === 'repeat' || word === 'if') open.push(word);
    else if (word === 'end' || word === 'until') open.pop();
    else if (word === 'return' && !open.includes('function')) return true;
  }
  return false;
}

// Everything `check` looks at; problems as text.
function inspect(dir) {
  // the wrong folder is one mistake, not a list of missing files
  if (!fs.existsSync(dir)) throw new InputError(`${dir} does not exist.`);
  if (!['feature.json', 'hooks.json', 'ui.json', 'src'].some((f) => fs.existsSync(path.join(dir, f)))) {
    throw new InputError(`${dir} is not a feature folder: it has no feature.json. Go into your feature's folder first, or start one with ec-feature init <id>.`);
  }
  const problems = [];
  const feature = readJson(dir, 'feature.json');
  const ui = readJson(dir, 'ui.json', { max: LIMITS.ui, optional: true });
  // ui.json and no hooks.json: a feature made only of UI edits, with no Lua.
  const uiOnly = ui.value !== undefined && readInside(dir, 'hooks.json', LIMITS.json, { optional: true }) === null;
  const hooks = uiOnly ? { value: null } : readJson(dir, 'hooks.json');
  for (const j of [feature, hooks, ui]) if (j.error) problems.push(j.error);
  let data = {};
  try { data = readData(dir); } catch (err) { problems.push(err.message); }
  // PNGs in data/ are pictures (ctx.data.image): decoded as Extra Cover decodes them at install
  let images = {};
  try { const own = Parts.byId('data').ownFiles(feature.value || {}); images = Png.decodeAll(Object.fromEntries(Object.entries(data).filter(([n]) => own[n] !== 'textures' && own[n] !== 'heads'))); } catch (err) { problems.push(err.message); }
  const sizes = Object.fromEntries(Object.entries(data).map(([n, b]) => [n, b.length]));
  const { recipe, manifest, problems: formatProblems, renamed = [] } = compose(feature.value || {}, uiOnly ? null : hooks.value || {}, ui.value, sizes);
  if (feature.value && (uiOnly || hooks.value)) problems.push(...formatProblems);
  let source = null, map = null, modules = [], chunks = [];
  if (uiOnly) {
    if (readInside(dir, 'src/feature.lua', LIMITS.source, { optional: true }) !== null) problems.push('src/feature.lua is there but hooks.json is not: add hooks.json, or delete src/ for a feature made only of UI edits');
  } else {
    try { ({ source, map, modules, chunks } = readSource(dir)); }
    catch (err) { problems.push(err.message); }
  }
  // messages name the file and line the code came from, even with modules
  const at = (line) => (map ? Bundle.where(map, line) : `line ${line}`);
  if (source !== null) for (const p of lint(source)) problems.push(`${at(p.line)}: ${p.text}`);
  const reviewNotes = source !== null ? lintNotes(source).map((p) => `${at(p.line)}: ${p.text}`) : [];
  if (modules.length) reviewNotes.unshift(`source in ${modules.length + 1} files (src/feature.lua, ${modules.join(', ')}): every one is read in the review`);
  // old names: they work for good, and the new ones read better
  const code = source === null ? '' : codeOnly(source);
  const older = [...renamed, ...Object.entries(Parts.WERE.callbacks).filter(([, old]) => new RegExp(`[.:]${old}\\s*(=[^=]|\\()`).test(code)).map(([now, old]) => `${old} is now ${now}`), ...(/\bctx\s*\.\s*colour\b/.test(code) ? ['ctx.colour is now ctx.util.colour'] : [])];
  // what each part it uses asks of the review (parts/)
  reviewNotes.unshift(...Caps.notes(recipe));
  // own sounds: each WAV turned into the game's format as Extra Cover will at install
  let playing = 0;
  for (const [name, file] of Object.entries(recipe.sounds || {})) {
    try { const w = Wav.toWwisePcm(data[file], { rate: 44100, channels: 2 }); playing += w.seconds; if (w.peak > 0.99) reviewNotes.push(`sounds: ${name} touches full scale: it may be loud beside the game's own sounds`); }
    catch (err) { problems.push(`data/${file}: cannot be used as a sound: ${err.message}`); }
  }
  const most = recipe.moreSounds ? Wav.SOUND.more : Wav.SOUND.together;
  if (playing > most) problems.push(`sounds: ${Math.round(playing)} s together: at most ${most} s for one feature${recipe.moreSounds ? '' : ` ("moreSounds": true for up to ${Wav.SOUND.more} s)`}`);
  // own models: each read as Extra Cover reads it at install
  let inGame = 0;
  for (const [name, m] of Object.entries(recipe.models || {})) {
    const { fileOf, onPitch } = Parts.byId('models'), file = fileOf(m);
    try {
      const g = Glb.read(data[file], { on: onPitch(m) ? 'pitch' : undefined });
      inGame += g.gameBytes;
      reviewNotes.push(`models: ${name}: ${g.size.map((v) => v.toFixed(2)).join(' × ')} m, ${g.vertices} vertices, ${g.triangles} triangles, ${g.materials.length} material${g.materials.length === 1 ? '' : 's'}${g.notes.map((n) => `; ${n}`).join('')}`);
    } catch (err) { problems.push(`data/${file}: cannot be used as a model: ${err.message}`); }
  }
  if (inGame > Glb.MODEL.together) problems.push(`models: ${Math.round(inGame / 1048576)} MB together in the game: at most ${Glb.MODEL.together / 1048576} MB, so use smaller pictures`);
  // own pictures: each read as Extra Cover reads it at install
  const textures = {};
  let pixels = 0;
  for (const [name, file] of Object.entries(recipe.textures || {})) {
    try { textures[name] = Png.decode(data[file], Png.TEXTURE); pixels += textures[name].width * textures[name].height; }
    catch (err) { problems.push(`data/${file}: cannot be used as a picture: ${err.message}`); }
  }
  if (pixels > Png.TEXTURE.allPixels) problems.push(`textures: ${Math.round(pixels / 262144)} MB together in the game: at most ${Png.TEXTURE.allPixels / 262144} MB (a picture takes width × height × 4 bytes), so use smaller pictures`);
  else if (pixels) reviewNotes.push(`textures: ${Object.keys(textures).length}, ${(pixels / 262144).toFixed(1)} MB in the game`);
  // own heads: each file read as Extra Cover reads it at install
  for (const [name, h] of Object.entries(recipe.heads || {})) {
    const { FILES, hairFiles, partOf } = Parts.byId('heads');
    for (const { part, kind, file } of hairFiles(h)) {
      try {
        const s = Head.read(data[file], Head.HAIR), cap = kind === 'cap', from = partOf(h, part).like || h.like;
        if (s.like !== Head.hairId(from, part, cap)) throw new Error(`it was not made from the ${part}${cap ? ' under a cap' : ''} of ${from}`);
        reviewNotes.push(`heads: ${name}: ${part}${cap ? ' under a cap' : ''}: its shape moves ${s.moves.length} points, at most ${(s.moves.reduce((m, v) => Math.max(m, Math.hypot(...v)), 0) * 1000).toFixed(1)} mm`);
      } catch (err) { problems.push(`data/${file}: cannot be used as the shape of hair: ${err.message}`); }
    }
    for (const kind of Object.keys(FILES).filter((k) => h[k])) {
      try {
        if (kind !== 'shape') { Head.picture(Png.decode(data[h[kind]], Png.HEAD)); continue; }
        const s = Head.read(data[h.shape]), far = Math.max(...s.moves.map((m) => Math.hypot(...m)));
        if (s.like !== Head.idOf(h.like)) throw new Error(`it was not made from ${h.like}: make it again from that head's template`);
        reviewNotes.push(`heads: ${name}: its shape moves ${s.moves.length} points, at most ${(far * 1000).toFixed(1)} mm`);
      } catch (err) { problems.push(`data/${h[kind]}: cannot be used on a head: ${err.message}`); }
    }
  }
  let cover = null;
  try {
    cover = readInside(dir, 'cover.png', LIMITS.cover, { optional: true });
    if (cover && !cover.subarray(0, 8).equals(PNG)) throw new InputError('cover.png is not a PNG picture');
  } catch (err) { problems.push(err.message); cover = null; }
  const lua = uiOnly ? null : findLua({ untrusted: [dir] });
  // Compiled only when everything else is clean: a file with byte 27 never
  // reaches LuaJIT's loader.
  if (source !== null && lua && !problems.length) {
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'ec-check-'));
    try {
      const compiles = (file) => runLua(lua, ['-e', 'local f, e = loadfile(os.getenv("EC_FEATURE_SRC")) if not f then io.stderr:write(e) os.exit(1) end'],
        { env: { EC_FEATURE_SRC: file } });
      // with modules, every file compiles on its own first (as signing checks):
      // a file that is not a complete chunk could reach outside its wrapper
      if (modules.length) {
        for (const [i, c] of chunks.entries()) {
          const one = path.join(work, `chunk-${i}.lua`);
          fs.writeFileSync(one, c.text);
          const r1 = compiles(one);
          if (r1.status !== 0) problems.push(`${c.file} does not compile on its own: ${(r1.stderr || 'timed out').trim().replace(/^.*chunk-\d+\.lua:/, 'line ')}`);
        }
      }
      const file = path.join(work, 'feature.lua');
      fs.writeFileSync(file, source);
      // a missing "end" is reported past the last line, so stay inside the file;
      // the line it was opened on is named in the message too
      const last = map[map.length - 1].to;
      const inFile = (n) => at(Math.min(Number(n), last));
      const r = problems.length ? { status: 0 } : compiles(file);
      if (r.status !== 0) {
        const msg = (r.stderr || 'timed out').trim();
        const m = /feature\.lua:(\d+):\s*(.*)$/s.exec(msg);
        const loc = m ? inFile(m[1]) : '';
        const lm = /^(.*):(\d+)$/.exec(loc);
        problems.push(lm ? `${lm[1]} does not compile: line ${lm[2]}: ${m[2].replace(/\bat line (\d+)/, (_, n) => `at line ${inFile(n).replace(`${lm[1]}:`, '')}`)}` : `src/feature.lua does not compile: ${msg}`);
      }
    } finally { fs.rmSync(work, { recursive: true, force: true }); }
  }
  if (source !== null && !problems.length) {
    const main = map.find((m) => m.file === 'src/feature.lua');
    if (!returnsSomething(codeOnly(source).split('\n').slice(main.from - 1, main.to).join('\n'))) problems.push('src/feature.lua never hands its feature back, so Extra Cover would find nothing in it: end the file with "return M" (M being the table your functions are in)');
  }
  return { dir, problems, older, notes: reviewNotes, recipe, manifest, source, map, modules, data, images, textures, cover, lua, uiOnly };
}

module.exports = { inspect, returnsSomething };
