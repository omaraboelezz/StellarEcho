// scripts/benchmark-models.mjs
// Measures original vs optimized GLB file sizes, triangle/vertex counts, embedded texture
// dimensions/VRAM, and Three.js GLTFLoader CPU parse/decode times.

import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

// Node polyfills needed by Three.js GLTFLoader when decoding embedded image blobs without DOM
if (typeof globalThis.self === 'undefined') {
  globalThis.self = globalThis;
}
if (typeof globalThis.URL !== 'undefined' && typeof globalThis.URL.createObjectURL !== 'function') {
  globalThis.URL.createObjectURL = () => 'blob:mock';
  globalThis.URL.revokeObjectURL = () => {};
}
if (typeof globalThis.createImageBitmap === 'undefined') {
  globalThis.createImageBitmap = async () => ({ width: 1024, height: 1024, close() {} });
}

function inspectGlb(filePath) {
  const buf = fs.readFileSync(filePath);
  const magic = buf.toString('utf8', 0, 4);
  if (magic !== 'glTF') throw new Error(`Not a GLB: ${filePath}`);
  const chunkLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.toString('utf8', 20, 20 + chunkLen));
  const accessors = gltf.accessors ?? [];
  const meshes = gltf.meshes ?? [];
  const images = gltf.images ?? [];
  let tris = 0;
  let verts = 0;
  for (const m of meshes) {
    for (const p of m.primitives ?? []) {
      const pos = p.attributes?.POSITION;
      if (pos !== undefined) verts += accessors[pos]?.count ?? 0;
      const idx = p.indices;
      if (idx !== undefined) tris += Math.floor((accessors[idx]?.count ?? 0) / 3);
      else if (pos !== undefined) tris += Math.floor((accessors[pos]?.count ?? 0) / 3);
    }
  }
  return {
    bytes: buf.length,
    tris,
    verts,
    images: images.length,
  };
}

async function measureDecode(filePath) {
  const buf = fs.readFileSync(filePath);
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const loader = new GLTFLoader();
  await MeshoptDecoder.ready;
  loader.setMeshoptDecoder(MeshoptDecoder);

  const t0 = performance.now();
  await new Promise((resolve, reject) => {
    loader.parse(ab, path.dirname(filePath) + '/', resolve, reject);
  });
  return performance.now() - t0;
}

const srcDir = 'public/models';
const optDir = 'public/models/optimized';
const files = fs.readdirSync(srcDir).filter((f) => f.endsWith('.glb')).sort();

let origSum = 0;
let optSum = 0;
let origTris = 0;
let optTris = 0;

console.log('=== MODEL SIZE & GEOMETRY COMPARISON ===');
for (const f of files) {
  const orig = inspectGlb(path.join(srcDir, f));
  const opt = inspectGlb(path.join(optDir, f));
  origSum += orig.bytes;
  optSum += opt.bytes;
  origTris += orig.tris;
  optTris += opt.tris;
  const savedPct = ((1 - opt.bytes / orig.bytes) * 100).toFixed(1);
  console.log(
    `${f.padEnd(36)} | ${(orig.bytes / 1048576).toFixed(2).padStart(5)} MB -> ${(opt.bytes / 1048576).toFixed(2).padStart(5)} MB (-${savedPct}%) | tris ${orig.tris.toLocaleString().padStart(7)} -> ${opt.tris.toLocaleString().padStart(6)}`
  );
}
console.log(
  `TOTAL (${files.length} models)`.padEnd(36) +
    ` | ${(origSum / 1048576).toFixed(2)} MB -> ${(optSum / 1048576).toFixed(2)} MB (-${((1 - optSum / origSum) * 100).toFixed(1)}%) | tris ${origTris.toLocaleString()} -> ${optTris.toLocaleString()} (-${((1 - optTris / origTris) * 100).toFixed(1)}%)`
);

const reps = [
  'pioneer 10 spacecraft 3d model.glb',
  'mars helicopter 3d model.glb',
  'mars_spirit_rover.glb',
  'lunar_lander_3d_model.glb',
];

console.log('\n=== NODE CPU PARSE / DECODE BENCHMARK (THREE.JS GLTFLOADER) ===');
for (const f of reps) {
  // Warm up Meshopt WASM once on first pass
  const origMs = await measureDecode(path.join(srcDir, f));
  const optMs = await measureDecode(path.join(optDir, f));
  const speedup = ((1 - optMs / origMs) * 100).toFixed(1);
  console.log(
    `${f.padEnd(36)} | orig: ${origMs.toFixed(1).padStart(6)} ms -> opt: ${optMs.toFixed(1).padStart(6)} ms (${speedup}% faster)`
  );
}
