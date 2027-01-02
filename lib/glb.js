'use strict';

// A feature's own 3D models: binary glTF (.glb), the file Blender and other
// tools export. This file is the same in the SDK and in Extra Cover, so what
// "check" accepts is what installs. It reads a file from a stranger: every
// count, offset and index is checked before it is used, and nothing outside the
// file is ever opened.
//
// Taken: still models of triangles, up to 4 materials, PNG pictures inside the
// file. Not taken: bones, shape keys, movement, compressed geometry, see-through
// materials (but a pitch marking may be).
//
// The container and size checks began as a contribution by justmanas.

const Png = require('./png.js');

const MAGIC = 0x46546c67, JSON_CHUNK = 0x4e4f534a, BIN_CHUNK = 0x004e4942;
const MODEL = Object.freeze({
  bytes: 4 * 1024 * 1024, vertices: 60000, triangles: 100000, materials: 4, together: 48 * 1024 * 1024,
  side: 1024,             // a picture's longest side
  metres: 50,             // the longest side of a model
  pitch: Object.freeze({ x: 5, z: 15, y: 0.02 }),   // a marking stays on the pitch and flat
});
// hair a maker gave another shape (the SDK's head command): many more points, and no picture of it is looked at
const HAIR = Object.freeze({ ...MODEL, bytes: 64 * 1024 * 1024, vertices: 400000, triangles: 400000 });
const IMAGE = Object.freeze({ side: MODEL.side, pixels: MODEL.side * MODEL.side });
const JSON_MAX = 1024 * 1024, NODES = 1024, DEPTH = 32;
const SIZES = Object.freeze({ 5121: 1, 5123: 2, 5125: 4, 5126: 4 });
const WIDTH = Object.freeze({ SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 });

class GlbError extends Error {}
const fail = (text) => { throw new GlbError(text); };
const isGlbName = (n) => /\.glb$/i.test(n);
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const whole = (v, max = 0x7fffffff) => Number.isInteger(v) && v >= 0 && v <= max;
const finite = (v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 1e9;

// The file's two chunks: its description and its bytes.
function open(buf, most) {
  if (!Buffer.isBuffer(buf) || buf.length < 20 || buf.readUInt32LE(0) !== MAGIC) fail('not a binary glTF file (.glb)');
  if (buf.length > most.bytes) fail(`over ${most.bytes / 1048576} MB`);
  if (buf.readUInt32LE(4) !== 2) fail('not glTF 2.0');
  if (buf.readUInt32LE(8) !== buf.length) fail('damaged: its length does not match');
  let json = null, bin = null;
  for (let at = 12; at < buf.length;) {
    if (at + 8 > buf.length) fail('damaged: a chunk is cut short');
    const size = buf.readUInt32LE(at), type = buf.readUInt32LE(at + 4);
    if (size > buf.length - at - 8) fail('damaged: a chunk is cut short');
    const body = buf.subarray(at + 8, at + 8 + size);
    if (type === JSON_CHUNK) { if (json) fail('damaged: two descriptions'); if (size > JSON_MAX) fail('its description is over 1 MB'); json = body; }
    else if (type === BIN_CHUNK) { if (bin) fail('damaged: two data chunks'); bin = body; }
    at += 8 + size;
  }
  if (!json) fail('damaged: no description');
  let doc;
  try { doc = JSON.parse(json.toString('utf8')); } catch { fail('damaged: its description is not JSON'); }
  if (!isObject(doc)) fail('damaged: its description is not an object');
  return { doc, bin: bin || Buffer.alloc(0) };
}

const list = (doc, key) => { const v = doc[key]; if (v === undefined) return []; if (!Array.isArray(v) || !v.every(isObject)) fail(`damaged: ${key}`); return v; };
const item = (all, i, what) => { if (!whole(i) || i >= all.length) fail(`damaged: ${what} it names is not there`); return all[i]; };

function view(g, i) {
  const v = item(g.views, i, 'a part of the data');
  if (v.buffer !== 0 || !isObject(g.buffers[0]) || g.buffers[0].uri !== undefined) fail('its data must be inside the file: export as one .glb');
  if (v.extensions && Object.keys(v.extensions).length) fail('compressed geometry: export without compression');
  const at = v.byteOffset === undefined ? 0 : v.byteOffset;
  if (!whole(at) || !whole(v.byteLength) || at + v.byteLength > g.bin.length) fail('damaged: a part of the data is outside the file');
  if (v.byteStride !== undefined && (!whole(v.byteStride, 252) || v.byteStride < 4)) fail('damaged: a stride');
  return { bytes: g.bin.subarray(at, at + v.byteLength), stride: v.byteStride };
}

// One accessor as numbers, in the kinds a still model needs.
function numbers(g, i, what, type, kinds) {
  const a = item(g.accessors, i, what);
  if (a.type !== type || !kinds.includes(a.componentType)) fail(`${what}: not a kind Extra Cover reads`);
  if (a.sparse !== undefined || a.bufferView === undefined) fail(`${what}: sparse data: export again without it`);
  if (!whole(a.count) || !a.count) fail(`${what}: empty`);
  if (a.count > 3 * g.most.triangles) fail(`${what}: too many`);
  const size = SIZES[a.componentType], n = WIDTH[type], v = view(g, a.bufferView);
  const at = a.byteOffset === undefined ? 0 : a.byteOffset, step = v.stride || size * n;
  if (!whole(at) || step < size * n || at + (a.count - 1) * step + size * n > v.bytes.length) fail(`damaged: ${what} is outside its data`);
  const scale = a.componentType === 5126 ? 1 : a.normalized === true ? (size === 1 ? 255 : 65535) : 1;
  if (scale === 1 && a.componentType !== 5126 && type !== 'SCALAR') fail(`${what}: whole numbers that are not normalized`);
  const out = a.componentType === 5126 ? new Float32Array(a.count * n) : type === 'SCALAR' ? new Uint32Array(a.count) : new Float32Array(a.count * n);
  for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) {
    const p = at + k * step + c * size;
    const x = a.componentType === 5126 ? v.bytes.readFloatLE(p) : size === 1 ? v.bytes[p] : size === 2 ? v.bytes.readUInt16LE(p) : v.bytes.readUInt32LE(p);
    if (!Number.isFinite(x) || Math.abs(x) > 1e9 && a.componentType === 5126) fail(`${what}: a number that is not usable`);
    out[k * n + c] = x / scale;
  }
  return out;
}

// ── where each mesh stands (4 × 4, column by column, as glTF writes them) ────
const ONE = Object.freeze([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
const mul = (a, b) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
function placed(n) {
  const vec = (v, size, none) => { if (v === undefined) return none; if (!Array.isArray(v) || v.length !== size || !v.every(finite)) fail('damaged: where a part stands'); return v; };
  if (n.matrix !== undefined) { const m = vec(n.matrix, 16); if (m[3] || m[7] || m[11] || m[15] !== 1) fail('damaged: where a part stands'); return m; }
  const [tx, ty, tz] = vec(n.translation, 3, [0, 0, 0]), [sx, sy, sz] = vec(n.scale, 3, [1, 1, 1]);
  let q = vec(n.rotation, 4, [0, 0, 0, 1]);
  const len = Math.hypot(...q);
  if (len < 1e-6) fail('damaged: a rotation');
  const [x, y, z, w] = q.map((v) => v / len);
  return [(1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0, tx, ty, tz, 1];
}

// Every mesh the scene shows, with its place: [{ mesh, m }].
function shown(doc) {
  const nodes = list(doc, 'nodes'), scenes = list(doc, 'scenes');
  const scene = item(scenes, doc.scene === undefined ? 0 : doc.scene, 'the scene');
  const out = [], seen = new Set();
  const walk = (ids, m, depth) => {
    if (!Array.isArray(ids)) fail('damaged: its scene');
    for (const i of ids) {
      const n = item(nodes, i, 'a part of the scene');
      if (seen.has(i) || seen.size >= NODES || depth > DEPTH) fail('damaged: its scene goes round, or is too deep or too large');
      seen.add(i);
      if (n.skin !== undefined) fail('it has bones: apply the pose and remove the armature');
      if (n.extensions && Object.keys(n.extensions).length) fail('a part of the scene uses a glTF extension: export plain meshes');
      const here = mul(m, placed(n));
      if (n.mesh !== undefined) out.push({ mesh: n.mesh, m: here });
      if (n.children !== undefined) walk(n.children, here, depth + 1);
    }
  };
  walk(scene.nodes === undefined ? [] : scene.nodes, ONE, 0);
  if (!out.length) fail('its scene shows no mesh');
  return out;
}

// ── materials ────────────────────────────────────────────────────────────────
function picture(g, info, what) {
  if (info === undefined) return null;
  if (!isObject(info)) fail(`damaged: ${what}`);
  if (info.texCoord) fail(`${what}: uses a second UV map: use the first`);
  if (info.extensions && info.extensions.KHR_texture_transform) fail(`${what}: moved or scaled with a mapping node: apply it to the UV map`);
  const image = item(g.images, item(g.textures, info.index, `${what}: the texture`).source, `${what}: the picture`);
  if (image.uri !== undefined || image.bufferView === undefined) fail(`${what}: the picture must be inside the file: export as one .glb`);
  if (image.mimeType !== 'image/png') fail(`${what}: not a PNG: export with PNG pictures`);
  if (g.decoded.has(image)) return g.decoded.get(image);
  let made;
  try { made = Png.decode(Buffer.from(view(g, image.bufferView).bytes), IMAGE); } catch (err) { if (err instanceof GlbError) throw err; fail(`${what}: ${err.message}`); }
  const power = (n) => n >= 4 && (n & (n - 1)) === 0;
  if (!power(made.width) || !power(made.height)) fail(`${what}: ${made.width}×${made.height}: each side must be 4, 8, 16 … ${MODEL.side}`);
  g.decoded.set(image, made);
  return made;
}

const share = (v, none, what) => { if (v === undefined) return none; if (!finite(v) || v < 0 || v > 1) fail(`${what}: 0 to 1`); return v; };
function material(g, i, on) {
  if (i === undefined) return { name: 'plain', color: [0.8, 0.8, 0.8, 1], metal: 0, rough: 0.8, images: {} };
  const m = item(g.materials, i, 'a material'), at = `material ${i + 1}`;
  const p = m.pbrMetallicRoughness === undefined ? {} : m.pbrMetallicRoughness;
  if (!isObject(p)) fail(`damaged: ${at}`);
  if (m.alphaMode !== undefined && m.alphaMode !== 'OPAQUE' && on !== 'pitch') fail(`${at}: see-through: set its blend mode to opaque`);
  const f = p.baseColorFactor === undefined ? [1, 1, 1, 1] : p.baseColorFactor;
  if (!Array.isArray(f) || f.length !== 4) fail(`damaged: ${at}`);
  return {
    name: String(m.name === undefined ? at : m.name).replace(/[^\x20-\x7e]/g, '?').slice(0, 40),
    color: f.map((v) => share(v, 1, `${at}: its colour`)),
    metal: share(p.metallicFactor, 1, `${at}: metallic`), rough: share(p.roughnessFactor, 1, `${at}: roughness`),
    images: {
      color: picture(g, p.baseColorTexture, `${at}: its colour picture`),
      // green is roughness, blue is metal; red of the next is how much light reaches it
      surface: picture(g, p.metallicRoughnessTexture, `${at}: its metallic and roughness picture`),
      shade: picture(g, m.occlusionTexture, `${at}: its occlusion picture`),
      normal: picture(g, m.normalTexture, `${at}: its normal picture`),
    },
  };
}

// ── the whole model ──────────────────────────────────────────────────────────
// → { parts: [{ material, positions, normals, uvs, indices }], materials,
//     vertices, triangles, min, max, notes }. One part for each material.
// on: 'pitch' for a marking on the pitch; 'hair' for hair, with its second UV map (uvs2), or null without one.
function read(buf, { on } = {}) {
  const hair = on === 'hair', most = hair ? HAIR : MODEL, { doc, bin } = open(buf, most);
  if (Array.isArray(doc.extensionsRequired) && doc.extensionsRequired.length) fail(`needs a glTF extension (${doc.extensionsRequired.map((x) => String(x).slice(0, 40)).join(', ')}): export without it`);
  if (list(doc, 'animations').length) fail('it has movement: export a still model');
  const g = { most, bin, buffers: list(doc, 'buffers'), views: list(doc, 'bufferViews'), accessors: list(doc, 'accessors'), images: list(doc, 'images'), textures: list(doc, 'textures'), materials: list(doc, 'materials'), decoded: new Map() };
  const meshes = list(doc, 'meshes'), places = shown(doc), notes = new Set();
  // counted first, so nothing large is made for a file that is over
  let vertices = 0, triangles = 0;
  const pieces = [];
  for (const { mesh, m } of places) {
    const prims = item(meshes, mesh, 'a mesh').primitives;
    if (!Array.isArray(prims) || !prims.length || !prims.every(isObject)) fail('damaged: a mesh');
    for (const p of prims) {
      if (p.mode !== undefined && p.mode !== 4) fail('a mesh is not made of triangles');
      if (p.targets !== undefined) fail('it has shape keys: apply them first');
      if (p.extensions && Object.keys(p.extensions).length) fail('compressed geometry: export without compression');
      const a = p.attributes;
      if (!isObject(a) || a.POSITION === undefined) fail('a mesh has no positions');
      if (a.NORMAL === undefined) fail('a mesh has no normals: tick Normals when you export');
      const count = item(g.accessors, a.POSITION, 'positions').count, index = p.indices === undefined ? count : item(g.accessors, p.indices, 'triangles').count;
      if (!whole(count) || !whole(index)) fail('damaged: a count');
      vertices += count; triangles += index / 3;
      if (vertices > most.vertices) fail(`over ${most.vertices} vertices`);
      if (triangles > most.triangles) fail(`over ${most.triangles} triangles`);
      if (index % 3) fail('damaged: a triangle is cut short');
      if (a.COLOR_0 !== undefined) notes.add('its vertex colours are not used: put colour in the material');
      pieces.push({ p, a, m, count });
    }
  }
  const byMaterial = new Map();
  for (const piece of pieces) { const k = hair ? undefined : piece.p.material; if (!byMaterial.has(k)) byMaterial.set(k, []); byMaterial.get(k).push(piece); }
  if (byMaterial.size > MODEL.materials) fail(`${byMaterial.size} materials: at most ${MODEL.materials}`);
  const materials = [], parts = [], min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const [k, all] of byMaterial) {
    const mat = material(g, k, on);
    const pictured = Object.values(mat.images).some(Boolean);
    const total = all.reduce((n, x) => n + x.count, 0);
    const positions = new Float32Array(total * 3), normals = new Float32Array(total * 3), uvs = new Float32Array(total * 2), indices = [];
    const uvs2 = hair && all.every(({ a }) => a.TEXCOORD_1 !== undefined) ? new Float32Array(total * 2) : null;
    let base = 0;
    for (const { p, a, m, count } of all) {
      const pos = numbers(g, a.POSITION, 'positions', 'VEC3', [5126]), nor = numbers(g, a.NORMAL, 'normals', 'VEC3', [5126]);
      if (nor.length !== pos.length) fail('damaged: not one normal for each vertex');
      let uv = null;
      if (a.TEXCOORD_0 !== undefined) { uv = numbers(g, a.TEXCOORD_0, 'the UV map', 'VEC2', [5126, 5121, 5123]); if (uv.length !== count * 2) fail('damaged: not one UV for each vertex'); }
      else if (pictured) fail(`${mat.name}: has a picture and no UV map`);
      if (uvs2) { const two = numbers(g, a.TEXCOORD_1, 'the second UV map', 'VEC2', [5126, 5121, 5123]); if (two.length !== count * 2) fail('damaged: not one UV for each vertex'); uvs2.set(two, base * 2); }
      // normals turn by the inverse transpose: the cofactors, so a squashed part is right too
      const c = [m[5] * m[10] - m[6] * m[9], m[6] * m[8] - m[4] * m[10], m[4] * m[9] - m[5] * m[8],
        m[2] * m[9] - m[1] * m[10], m[0] * m[10] - m[2] * m[8], m[1] * m[8] - m[0] * m[9],
        m[1] * m[6] - m[2] * m[5], m[2] * m[4] - m[0] * m[6], m[0] * m[5] - m[1] * m[4]];
      const det = m[0] * c[0] + m[1] * c[1] + m[2] * c[2];
      if (!(Math.abs(det) > 1e-12)) fail('a part has no size: its scale is 0');
      const side = det < 0 ? -1 : 1;
      for (let i = 0; i < count; i++) {
        const [x, y, z] = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]], o = (base + i) * 3;
        for (let r = 0; r < 3; r++) {
          const v = m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r];
          positions[o + r] = v;
          if (v < min[r]) min[r] = v;
          if (v > max[r]) max[r] = v;
        }
        const n = [0, 1, 2].map((r) => side * (c[r] * nor[i * 3] + c[3 + r] * nor[i * 3 + 1] + c[6 + r] * nor[i * 3 + 2]));
        const len = Math.hypot(...n);
        for (let r = 0; r < 3; r++) normals[o + r] = len > 1e-12 ? n[r] / len : (r === 1 ? 1 : 0);
        if (uv) { uvs[(base + i) * 2] = uv[i * 2]; uvs[(base + i) * 2 + 1] = uv[i * 2 + 1]; }
      }
      const idx = p.indices === undefined ? Uint32Array.from({ length: count }, (_, i) => i) : numbers(g, p.indices, 'triangles', 'SCALAR', [5121, 5123, 5125]);
      for (let i = 0; i < idx.length; i += 3) {
        const t = side < 0 ? [idx[i], idx[i + 2], idx[i + 1]] : [idx[i], idx[i + 1], idx[i + 2]];
        for (const v of t) { if (v >= count) fail('damaged: a triangle names a vertex that is not there'); indices.push(base + v); }
      }
      base += count;
    }
    // half numbers hold a UV: a map tiled thousands of times over is a mistake
    for (const v of uvs) if (Math.abs(v) > 1024) fail(`${mat.name}: its UV map runs past 1024`);
    parts.push({ material: materials.length, positions, normals, uvs, ...(hair ? { uvs2 } : {}), indices: Uint32Array.from(indices) });
    materials.push(mat);
  }
  // what it takes in the game: the colour at half a byte a pixel, the rest at one and two, each with its smaller sizes
  const side = (img, k) => (img ? img[k] : 4), px = (img) => side(img, 'width') * side(img, 'height');
  const gameBytes = Math.ceil(materials.reduce((n, { images: i }) => n + (px(i.color) * (on === 'pitch' ? 1 : 0.5)
    + (on === 'pitch' ? 0 : px(i.normal) + 2 * Math.max(side(i.surface, 'width'), side(i.shade, 'width')) * Math.max(side(i.surface, 'height'), side(i.shade, 'height')))) * 4 / 3, vertices * 40 + triangles * 6));
  const size = max.map((v, i) => v - min[i]);
  if (Math.max(...size) > MODEL.metres) fail(`${Math.round(Math.max(...size))} m long: at most ${MODEL.metres} m (1 unit is 1 metre)`);
  if (on === 'pitch') {
    const L = MODEL.pitch;
    if (Math.max(Math.abs(min[1]), Math.abs(max[1])) > L.y) fail('a pitch marking lies flat at height 0');
    if (Math.max(-min[0], max[0]) > L.x || Math.max(-min[2], max[2]) > L.z) fail(`a pitch marking stays within ${L.x} m of the middle stumps across and ${L.z} m of the pitch's centre along it`);
  }
  if (Math.max(...size) < 0.01) notes.add('it is under 1 cm: is 1 unit 1 metre?');
  if (parts.some((p) => materials[p.material].images.color === null && list(doc, 'images').length)) notes.add('a material has no colour picture: its plain colour is used');
  return { parts, materials, vertices, triangles, min, max, size, gameBytes, notes: [...notes] };
}

module.exports = { MODEL, HAIR, IMAGE, GlbError, isGlbName, read };
