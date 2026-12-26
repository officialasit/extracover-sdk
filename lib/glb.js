'use strict';

// A model a feature brings in data/ (feature.json "trophies", "helmets"): one binary glTF
// 2.0 file (.glb), its buffer inside it. Checked here and by Extra Cover before
// it builds the game's own model from it, never in the game. A stranger's file,
// so every length and index is checked before it is used, and anything this does
// not plainly understand is refused with a reason the creator can act on.
//
// Kept: triangle meshes with POSITION, NORMAL and TEXCOORD_0, and indices.
// Refused: a buffer outside the file (a uri), other primitive modes, skins,
// morph targets, animations, cameras: a trophy or a helmet is one still model.

const MAGIC = 0x46546c67, JSON_CHUNK = 0x4e4f534a, BIN_CHUNK = 0x004e4942;
const MODEL = Object.freeze({ bytes: 4 * 1024 * 1024, vertices: 60000, triangles: 100000, meshes: 8 });
// bytes a component of an accessor takes
const COMPONENT = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const ELEMENTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

class GlbError extends Error {}
const fail = (m) => { throw new GlbError(m); };
const isGlbName = (name) => /\.glb$/i.test(String(name));

function check(buf, limits = MODEL) {
  if (!Buffer.isBuffer(buf) || buf.length < 20 || buf.readUInt32LE(0) !== MAGIC) fail('it is not a binary glTF (.glb) file');
  if (buf.readUInt32LE(4) !== 2) fail('it is not glTF 2.0');
  if (buf.length > limits.bytes) fail(`it is over ${limits.bytes / 1048576} MB`);
  if (buf.readUInt32LE(8) !== buf.length) fail('its header gives another length than the file has');
  const jsonLen = buf.readUInt32LE(12);
  if (buf.readUInt32LE(16) !== JSON_CHUNK || 20 + jsonLen > buf.length) fail('it does not start with its JSON chunk');
  let gltf;
  try { gltf = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen)); } catch { fail('its JSON chunk is not JSON'); }
  let bin = null, at = 20 + jsonLen;
  if (at + 8 <= buf.length) {
    const binLen = buf.readUInt32LE(at);
    if (buf.readUInt32LE(at + 4) !== BIN_CHUNK || at + 8 + binLen > buf.length) fail('its second chunk is not its binary buffer');
    bin = { start: at + 8, length: binLen };
  }
  if (gltf === null || typeof gltf !== 'object') fail('its JSON chunk is not a glTF');
  for (const k of ['skins', 'animations', 'cameras']) if (Array.isArray(gltf[k]) && gltf[k].length) fail(`it has ${k}: a model here is one still model`);
  const buffers = Array.isArray(gltf.buffers) ? gltf.buffers : [];
  if (buffers.length > 1 || buffers.some((b) => !b || b.uri !== undefined)) fail('its data must be inside the file: one buffer, no uri');
  if (buffers.length && (!bin || !(buffers[0].byteLength <= bin.length))) fail('its buffer is longer than its binary chunk');
  const views = Array.isArray(gltf.bufferViews) ? gltf.bufferViews : [];
  for (const [i, v] of views.entries()) {
    const off = v && Number.isInteger(v.byteOffset) ? v.byteOffset : 0;
    if (!v || v.buffer !== 0 || !Number.isInteger(v.byteLength) || off < 0 || off + v.byteLength > (bin ? bin.length : 0)) fail(`bufferView ${i} runs past its buffer`);
  }
  const accessors = Array.isArray(gltf.accessors) ? gltf.accessors : [];
  const accessor = (i, what, type) => {
    const a = Number.isInteger(i) ? accessors[i] : undefined;
    if (!a || !Number.isInteger(a.count) || a.count < 1 || COMPONENT[a.componentType] === undefined || (type && a.type !== type) || ELEMENTS[a.type] === undefined) fail(`its ${what} accessor is missing or not ${type || 'a plain accessor'}`);
    if (a.sparse !== undefined) fail(`its ${what} accessor is sparse`);
    const v = views[a.bufferView];
    if (!v) fail(`its ${what} accessor has no bufferView`);
    const size = COMPONENT[a.componentType] * ELEMENTS[a.type], stride = v.byteStride || size, off = a.byteOffset || 0;
    if (off + stride * (a.count - 1) + size > v.byteLength) fail(`its ${what} accessor runs past its bufferView`);
    return a;
  };
  const meshes = Array.isArray(gltf.meshes) ? gltf.meshes : [];
  if (!meshes.length || meshes.length > limits.meshes) fail(`it has ${meshes.length} meshes: 1-${limits.meshes}`);
  let vertices = 0, triangles = 0;
  for (const [m, mesh] of meshes.entries()) {
    const prims = mesh && Array.isArray(mesh.primitives) ? mesh.primitives : [];
    if (!prims.length) fail(`mesh ${m} has no primitives`);
    for (const p of prims) {
      if (p.mode !== undefined && p.mode !== 4) fail(`mesh ${m} is not made of triangles`);
      if (Array.isArray(p.targets) && p.targets.length) fail(`mesh ${m} has morph targets: a model here is one still model`);
      const at2 = p.attributes || {};
      const pos = accessor(at2.POSITION, `mesh ${m} POSITION`, 'VEC3');
      accessor(at2.NORMAL, `mesh ${m} NORMAL`, 'VEC3');
      const uv = accessor(at2.TEXCOORD_0, `mesh ${m} TEXCOORD_0`, 'VEC2');
      if (uv.count !== pos.count) fail(`mesh ${m}: TEXCOORD_0 and POSITION have different counts`);
      const idx = accessor(p.indices, `mesh ${m} indices`, 'SCALAR');
      if (idx.count % 3) fail(`mesh ${m}: its indices are not whole triangles`);
      // every index read from the file, not taken from the accessor's max
      if (![5121, 5123, 5125].includes(idx.componentType)) fail(`mesh ${m}: its indices are not whole numbers`);
      const iv = views[idx.bufferView], size = COMPONENT[idx.componentType], stride = iv.byteStride || size;
      const base = bin.start + (iv.byteOffset || 0) + (idx.byteOffset || 0);
      const read = size === 1 ? (o) => buf[o] : size === 2 ? (o) => buf.readUInt16LE(o) : (o) => buf.readUInt32LE(o);
      for (let k = 0; k < idx.count; k++) if (read(base + k * stride) >= pos.count) fail(`mesh ${m}: an index points past its vertices`);
      vertices += pos.count; triangles += idx.count / 3;
    }
  }
  if (vertices > limits.vertices) fail(`it has ${vertices} vertices: at most ${limits.vertices}`);
  if (triangles > limits.triangles) fail(`it has ${triangles} triangles: at most ${limits.triangles}`);
  return { meshes: meshes.length, vertices, triangles };
}

module.exports = { MODEL, GlbError, isGlbName, check };
