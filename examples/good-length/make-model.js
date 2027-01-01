// Makes this example's model, data/lines.glb: flat strips across the pitch.
//   node examples/good-length/make-model.js
// You can make yours in Blender instead: export glTF Binary (.glb) with Normals
// and UVs, in metres, Y up.
const fs = require('fs');
const path = require('path');

const STUMPS = 10.06;               // each middle stump, metres from the middle of the pitch
const LENGTHS = [6, 8];             // metres from the stumps
const HALF = 1.32, THICK = 0.05;    // half the width of a line, and how thick it is
const COLOUR = [0.05, 0.3, 0.85, 1];

const pos = [], nor = [], uv = [], idx = [];
for (const end of [1, -1]) for (const m of LENGTHS) {
  const z = end * (STUMPS - m), a = z + THICK / 2, b = z - THICK / 2, n = pos.length / 3;
  pos.push(-HALF, 0, a, HALF, 0, a, HALF, 0, b, -HALF, 0, b);   // counter-clockwise from above
  for (let i = 0; i < 4; i++) nor.push(0, 1, 0);
  uv.push(0, 0, 1, 0, 1, 1, 0, 1);
  idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
}
const parts = [new Float32Array(pos), new Float32Array(nor), new Float32Array(uv), new Uint16Array(idx)].map((a) => Buffer.from(a.buffer));
let at = 0;
const bufferViews = parts.map((b) => { const v = { buffer: 0, byteOffset: at, byteLength: b.length }; at += b.length; return v; });
const count = pos.length / 3, xs = pos.filter((_, i) => i % 3 === 0), zs = pos.filter((_, i) => i % 3 === 2);
const doc = {
  asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name: 'lines' }],
  meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 }, indices: 3, material: 0 }] }],
  materials: [{ pbrMetallicRoughness: { baseColorFactor: COLOUR, metallicFactor: 0, roughnessFactor: 0.8 } }],
  accessors: [
    { bufferView: 0, componentType: 5126, count, type: 'VEC3', min: [Math.min(...xs), 0, Math.min(...zs)], max: [Math.max(...xs), 0, Math.max(...zs)] },
    { bufferView: 1, componentType: 5126, count, type: 'VEC3' },
    { bufferView: 2, componentType: 5126, count, type: 'VEC2' },
    { bufferView: 3, componentType: 5123, count: idx.length, type: 'SCALAR' },
  ],
  bufferViews, buffers: [{ byteLength: at }],
};
// a .glb is a header, the description as JSON, then the numbers, each padded to 4 bytes
const pad = (b, fill) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, fill)]);
const chunk = (type, b) => { const h = Buffer.alloc(8); h.writeUInt32LE(b.length, 0); h.write(type, 4, 'latin1'); return Buffer.concat([h, b]); };
const body = Buffer.concat([chunk('JSON', pad(Buffer.from(JSON.stringify(doc)), 0x20)), chunk('BIN\0', pad(Buffer.concat(parts), 0))]);
const head = Buffer.alloc(12);
head.write('glTF', 0, 'latin1'); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + body.length, 8);
fs.mkdirSync(path.join(__dirname, 'data'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'data', 'lines.glb'), Buffer.concat([head, body]));
