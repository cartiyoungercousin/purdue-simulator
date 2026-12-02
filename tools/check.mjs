// Headless smoke test for world/landmark modules (no WebGL, fake <canvas>).
// Usage:
//   node tools/check.mjs world                 -> runs buildWorld(ctx)
//   node tools/check.mjs landmark bellTower    -> runs landmarks/bellTower.js build(ctx, lm)
//   node tools/check.mjs landmarks             -> runs every landmark via landmarks/index.js
//   node tools/check.mjs module js/ui/ui.js    -> just imports the module (syntax / import errors)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const site = path.resolve(here, '..');

// ---- browser stubs ----
const noop = () => {};
const grad = { addColorStop: noop };
function fakeCtx2d(canvas) {
  return new Proxy({ canvas }, {
    get(t, k) {
      if (k in t) return t[k];
      if (k === 'createLinearGradient' || k === 'createRadialGradient' || k === 'createConicGradient') return () => grad;
      if (k === 'createPattern') return () => ({});
      if (k === 'measureText') return (s) => ({ width: String(s).length * 7, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 });
      if (k === 'getImageData' || k === 'createImageData') return (x, y, w, h) => ({ width: w ?? x.width, height: h ?? x.height, data: new Uint8ClampedArray(4 * (w ?? x.width) * (h ?? x.height)) });
      if (k === 'getLineDash') return () => [];
      return noop;
    },
    set(t, k, v) { t[k] = v; return true; },
  });
}
function fakeCanvas() {
  const c = { width: 300, height: 150, style: {}, addEventListener: noop, removeEventListener: noop };
  c.getContext = () => (c._ctx ||= fakeCtx2d(c));
  c.toDataURL = () => 'data:,';
  return c;
}
const fakeEl = () => ({ style: {}, classList: { add: noop, remove: noop, toggle: noop, contains: () => false }, appendChild: noop, append: noop, addEventListener: noop, removeEventListener: noop, setAttribute: noop, querySelector: () => fakeEl(), querySelectorAll: () => [], children: [], remove: noop, getBoundingClientRect: () => ({ width: 100, height: 100, left: 0, top: 0 }) });
globalThis.document = {
  createElement: (t) => (t === 'canvas' ? fakeCanvas() : fakeEl()),
  createElementNS: (ns, t) => (t === 'canvas' ? fakeCanvas() : fakeEl()),
  getElementById: () => fakeEl(), querySelector: () => fakeEl(), querySelectorAll: () => [],
  body: fakeEl(), head: fakeEl(), documentElement: fakeEl(), addEventListener: noop,
};
globalThis.window = globalThis;
globalThis.OffscreenCanvas = class { constructor(w, h) { Object.assign(this, fakeCanvas(), { width: w, height: h }); } };
globalThis.localStorage = { getItem: () => null, setItem: noop };
globalThis.requestAnimationFrame = noop;
globalThis.addEventListener = noop;
globalThis.devicePixelRatio = 1;
globalThis.innerWidth = 1280; globalThis.innerHeight = 720;

const THREE = await import('three');
const data = JSON.parse(fs.readFileSync(path.join(site, 'data', 'campus.json'), 'utf8'));

function makeCtx() {
  const scene = new THREE.Scene();
  const counts = { polys: 0, circles: 0, boxes: 0, labels: 0 };
  const updaters = [];
  const env = { elapsed: 0, hour: 21, night: 1, sunDir: new THREE.Vector3(0.3, 0.8, 0.2).normalize(), weather: 'clear', wet: 0, snow: 0, player: new THREE.Vector3(), camera: new THREE.PerspectiveCamera() };
  const ctx = {
    THREE, scene, renderer: { capabilities: { getMaxAnisotropy: () => 8 }, shadowMap: {} }, camera: env.camera, data,
    settings: { get: () => undefined, set: noop, onChange: noop },
    quality: { name: 'high', shadows: true, shadowMapSize: 4096, ao: true, bloom: true, drawDistance: 1600, treeDensity: 1, anisotropy: 8, detail: 'high', fog: 0.8 },
    uniforms: { uTime: { value: 0 }, uNight: { value: 1 }, uWet: { value: 0 }, uSnow: { value: 0 } },
    palette: {},
    collide: {
      addPolygon(p, a, b) { if (!Array.isArray(p) && !(p instanceof Float32Array) || p.length < 6 || !(b > a)) throw new Error('bad addPolygon args'); counts.polys++; },
      addCircle(x, z, r, a, b) { if (![x, z, r].every(Number.isFinite)) throw new Error('bad addCircle args'); counts.circles++; },
      addBox(x, z, w, d, ry, a, b) { if (![x, z, w, d].every(Number.isFinite)) throw new Error('bad addBox args'); counts.boxes++; },
    },
    labels: { add(l) { if (!l?.name) throw new Error('label needs name'); counts.labels++; } },
    onUpdate: (fn) => updaters.push(fn),
    progress: noop,
    env,
  };
  return { ctx, counts, updaters };
}

function report(scene, counts, ms) {
  let meshes = 0, instanced = 0, instances = 0, tris = 0, nan = 0;
  const mats = new Set(), geos = new Set();
  scene.traverse((o) => {
    if (!o.isMesh && !o.isLine && !o.isPoints) return;
    meshes++;
    if (o.isInstancedMesh) { instanced++; instances += o.count; }
    const g = o.geometry; geos.add(g);
    (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => mats.add(m));
    const pos = g.attributes.position;
    if (pos) {
      const n = g.index ? g.index.count / 3 : pos.count / 3;
      tris += n * (o.isInstancedMesh ? o.count : 1);
      for (let i = 0; i < Math.min(pos.array.length, 30000); i++) if (!Number.isFinite(pos.array[i])) { nan++; break; }
    }
  });
  const box = new THREE.Box3().setFromObject(scene);
  console.log(JSON.stringify({ ms: Math.round(ms), meshes, instancedMeshes: instanced, instances, triangles: Math.round(tris), materials: mats.size, geometries: geos.size, geometriesWithNaN: nan, ...counts, bboxMin: box.min.toArray().map(Math.round), bboxMax: box.max.toArray().map(Math.round) }, null, 1));
}

const [mode, arg] = process.argv.slice(2);
const t0 = performance.now();
const { ctx, counts, updaters } = makeCtx();
if (mode === 'world') {
  const { buildWorld } = await import(pathToFileURL(path.join(site, 'js/world/world.js')));
  const res = await buildWorld(ctx);
  res?.update?.(0.016, ctx.env); updaters.forEach((f) => f(0.016, ctx.env));
  report(ctx.scene, counts, performance.now() - t0);
} else if (mode === 'landmark') {
  const mod = await import(pathToFileURL(path.join(site, `js/landmarks/${arg}.js`)));
  const res = mod.build(ctx, data.landmarks[arg] || null);
  if (res?.group && !res.group.parent) ctx.scene.add(res.group);
  res?.update?.(0.016, ctx.env); updaters.forEach((f) => f(0.016, ctx.env));
  if (mod.createBoilermakerSpecial) { const g = mod.createBoilermakerSpecial({ scale: 0.2, detail: 'low' }); if (!g?.isObject3D) throw new Error('createBoilermakerSpecial must return Object3D'); }
  report(ctx.scene, counts, performance.now() - t0);
} else if (mode === 'landmarks') {
  const { buildLandmarks } = await import(pathToFileURL(path.join(site, 'js/landmarks/index.js')));
  const res = await buildLandmarks(ctx);
  res.update(0.016, ctx.env); updaters.forEach((f) => f(0.016, ctx.env));
  report(ctx.scene, counts, performance.now() - t0);
} else if (mode === 'module') {
  await import(pathToFileURL(path.resolve(site, arg)));
  console.log('imported OK:', arg);
} else {
  console.log('usage: node tools/check.mjs world | landmark <key> | landmarks | module <path>');
}
