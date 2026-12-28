'use strict';

// Small .glb files for the tests: a box or a flat strip, with or without a
// picture. change(doc) edits its description before it is written.
const zlib = require('zlib');
const { crc32 } = require('../lib/png.js');

function png(width, height, at) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) Buffer.from(at(x, y)).copy(raw, y * (width * 4 + 1) + 1 + x * 4);
  const chunk = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(type, 4, 'latin1'); data.copy(b, 8); b.writeUInt32BE(crc32(b, 4, 8 + data.length) >>> 0, 8 + data.length); return b; };
  const head = Buffer.alloc(13); head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4); head[8] = 8; head[9] = 6;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

function pack(doc, bin) {
  const pad = (b, c) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, c)]);
  const j = pad(Buffer.from(JSON.stringify(doc)), 0x20), d = pad(bin, 0), h = Buffer.alloc(12), c1 = Buffer.alloc(8), c2 = Buffer.alloc(8);
  h.writeUInt32LE(0x46546c67, 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + j.length + d.length, 8);
  c1.writeUInt32LE(j.length, 0); c1.writeUInt32LE(0x4e4f534a, 4); c2.writeUInt32LE(d.length, 0); c2.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([h, c1, j, c2, d]);
}

// quads: [[four corners, counter-clockwise from the front], normal]
function glb(quads, { material = { pbrMetallicRoughness: { baseColorFactor: [1, 0.2, 0, 1], metallicFactor: 0, roughnessFactor: 0.5 } }, picture = null, node = {}, change = null } = {}) {
  const pos = [], nor = [], uv = [], idx = [];
  quads.forEach(([corners, n], q) => { corners.forEach((p, i) => { pos.push(...p); nor.push(...n); uv.push(...[[0, 0], [1, 0], [1, 1], [0, 1]][i]); }); idx.push(...[0, 1, 2, 0, 2, 3].map((i) => q * 4 + i)); });
  const f32 = (a) => Buffer.from(Float32Array.from(a).buffer), u16 = Buffer.alloc(idx.length * 2);
  idx.forEach((v, i) => u16.writeUInt16LE(v, i * 2));
  const blobs = [f32(pos), f32(nor), f32(uv), Buffer.concat([u16, Buffer.alloc((4 - (u16.length % 4)) % 4)]), ...(picture ? [picture] : [])];
  let at = 0;
  const bufferViews = blobs.map((b) => { const v = { buffer: 0, byteOffset: at, byteLength: b.length }; at += b.length; return v; });
  const n = quads.length * 4;
  const mat = picture ? { ...material, pbrMetallicRoughness: { ...material.pbrMetallicRoughness, baseColorTexture: { index: 0 } } } : material;
  const doc = {
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, ...node }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 }, indices: 3, material: 0 }] }],
    materials: [mat],
    accessors: [{ bufferView: 0, componentType: 5126, count: n, type: 'VEC3' }, { bufferView: 1, componentType: 5126, count: n, type: 'VEC3' },
      { bufferView: 2, componentType: 5126, count: n, type: 'VEC2' }, { bufferView: 3, componentType: 5123, count: idx.length, type: 'SCALAR' }],
    bufferViews, buffers: [{ byteLength: at }],
    ...(picture ? { textures: [{ source: 0 }], images: [{ bufferView: 4, mimeType: 'image/png' }] } : {}),
  };
  if (change) change(doc);
  return pack(doc, Buffer.concat(blobs));
}

// a box standing on the ground, and flat strips [x0, z0, x1, z1]
function box(w, h, d, options) {
  const x = w / 2, z = d / 2;
  return glb([
    [[[-x, 0, z], [x, 0, z], [x, h, z], [-x, h, z]], [0, 0, 1]], [[[x, 0, -z], [-x, 0, -z], [-x, h, -z], [x, h, -z]], [0, 0, -1]],
    [[[x, 0, z], [x, 0, -z], [x, h, -z], [x, h, z]], [1, 0, 0]], [[[-x, 0, -z], [-x, 0, z], [-x, h, z], [-x, h, -z]], [-1, 0, 0]],
    [[[-x, h, z], [x, h, z], [x, h, -z], [-x, h, -z]], [0, 1, 0]],
  ], options);
}
const strips = (list, options) => glb(list.map(([x0, z0, x1, z1]) => [[[x0, 0, z1], [x1, 0, z1], [x1, 0, z0], [x0, 0, z0]], [0, 1, 0]]), options);

module.exports = { png, glb, box, strips };
