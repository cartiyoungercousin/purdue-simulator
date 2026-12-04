// Progressive photo-scanned (CC0, ambientCG) texture sets. The world is built with procedural textures first;
// each set here loads in the background and, when its colour + normal + packed (roughness, AO, height) maps are
// all in, flips its shared uniform flag (PH.<name>.on) so the shaders switch to the photo path. A failed fetch
// simply leaves the procedural look. Paths resolve relative to this module (works on GitHub Pages subpaths).
import * as THREE from 'three';

export const PHOTO_SETS = ['brick', 'limestone', 'concrete', 'asphalt', 'pavers', 'rooftile', 'slate', 'gravel', 'mulch'];

// shared uniform objects, referenced by every material that uses a set
export const PH = {};
for (const n of PHOTO_SETS) PH[n] = { c: { value: null }, n: { value: null }, r: { value: null }, on: { value: 0 } };
// quality: 1 = high (normal maps + second anti-tiling scale), 0 = low/medium
export const PHQ = { value: 1 };

// ---- texture-array API (sampler-budget friendly): all sets packed as layers of three sampler2DArrays
// (colour sRGB 1024^2, normal 1024^2, rah 512^2). Built once every set has finished loading (or failed); missing
// layers are neutral and their flag stays 0. PHA.on[name] is 1 only when the arrays exist AND that set loaded.
export const PH_LAYER = {};
PHOTO_SETS.forEach((n, i) => { PH_LAYER[n] = i; });
export const PHA = { c: { value: null }, n: { value: null }, r: { value: null }, ready: { value: 0 }, on: {} };
for (const n of PHOTO_SETS) PHA.on[n] = { value: 0 };

function buildArrays() {
  if (PHA.ready.value) return;
  const layer = (size, fill, srgb, slot) => {
    const L = PHOTO_SETS.length, data = new Uint8Array(size * size * 4 * L);
    const cv = document.createElement('canvas'); cv.width = cv.height = size;
    const g = cv.getContext('2d', { willReadFrequently: true });
    PHOTO_SETS.forEach((name, i) => {
      const img = PH[name].on.value > 0.5 ? PH[name][slot].value?.image : null;
      const off = i * size * size * 4;
      if (img) {
        g.clearRect(0, 0, size, size);
        g.drawImage(img, 0, 0, size, size);
        // canvas rows are top-down, three textures flipY=false for data arrays -> copy rows flipped
        const px = g.getImageData(0, 0, size, size).data;
        const row = size * 4;
        for (let y = 0; y < size; y++) data.set(px.subarray((size - 1 - y) * row, (size - y) * row), off + y * row);
      } else {
        for (let p = 0; p < size * size; p++) data.set(fill, off + p * 4);
      }
    });
    const t = new THREE.DataArrayTexture(data, size, size, L);
    t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = 4;
    t.needsUpdate = true;
    return t;
  };
  try {
    PHA.c.value = layer(1024, [128, 128, 128, 255], true, 'c');
    PHA.n.value = layer(1024, [128, 128, 255, 255], false, 'n');
    PHA.r.value = layer(512, [200, 255, 128, 255], false, 'r');
    PHA.ready.value = 1;
    for (const n of PHOTO_SETS) PHA.on[n].value = PH[n].on.value;
  } catch (e) { console.warn('[world] photo arrays failed, staying procedural', e); }
}

let started = false;
export function loadPhotoTextures(ctx) {
  if (started) return;
  started = true;
  PHQ.value = (ctx.quality?.detail || 'high') === 'high' ? 1 : 0;
  if (typeof document === 'undefined' || typeof window === 'undefined' || !window.Image || !('naturalWidth' in (new window.Image()))) return; // headless harness: stay procedural
  const base = new URL('../../assets/tex/', import.meta.url).href;
  const loader = new THREE.TextureLoader();
  const aniso = Math.max(1, Math.min(16, ctx.quality?.anisotropy || 4));
  const setup = (t, srgb) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = aniso;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.needsUpdate = true;
    return t;
  };
  let finished = 0;
  const setDone = () => { if (++finished === PHOTO_SETS.length) buildArrays(); };
  setTimeout(buildArrays, 30000); // never wait forever on a slow/failed set
  // stagger requests a little so first frames are not starved
  PHOTO_SETS.forEach((name, i) => {
    setTimeout(() => {
      const u = PH[name];
      let got = 0, bad = false;
      const one = (file, slot, srgb) => loader.load(base + name + '/' + file, (t) => {
        u[slot].value = setup(t, srgb);
        if (++got === 3) { u.on.value = 1; setDone(); }
      }, undefined, () => { if (!bad) { bad = true; setDone(); } });
      one('color.jpg', 'c', true);
      one('normal.jpg', 'n', false);
      one('rah.jpg', 'r', false);
    }, 200 + i * 120);
  });
}

// uniform map for a patch(): {tBrickC, tBrickN, tBrickR, uBrickOn, ...} for the given sets
export function photoUniforms(names) {
  const u = { uPHQ: PHQ };
  for (const n of names) {
    const k = n[0].toUpperCase() + n.slice(1);
    u['t' + k + 'C'] = PH[n].c; u['t' + k + 'N'] = PH[n].n; u['t' + k + 'R'] = PH[n].r; u['u' + k + 'On'] = PH[n].on;
  }
  return u;
}
export function photoPars(names) {
  let s = 'uniform float uPHQ;\n';
  for (const n of names) {
    const k = n[0].toUpperCase() + n.slice(1);
    s += `uniform sampler2D t${k}C; uniform sampler2D t${k}N; uniform sampler2D t${k}R; uniform float u${k}On;\n`;
  }
  return s;
}

// ---- array API for patch(): photoArrayUniforms(sets, maps) + photoArrayPars(sets, maps)
// maps: any of 'C','N','R' (only declare the samplers you sample -> 1..3 sampler units for all sets).
// GLSL: phTC(layer, uv) / phTN(layer, uv) / phTR(layer, uv) return vec4; layers are PH_<SET> constants (e.g. PH_BRICK);
// u<Set>On flags (e.g. uBrickOn) are 1 when the arrays are ready and that set loaded; uPHQ = quality.
export function photoArrayUniforms(names, maps = 'CNR') {
  const u = { uPHQ: PHQ };
  if (maps.includes('C')) u.tPhC = PHA.c;
  if (maps.includes('N')) u.tPhN = PHA.n;
  if (maps.includes('R')) u.tPhR = PHA.r;
  for (const n of names) u['u' + n[0].toUpperCase() + n.slice(1) + 'On'] = PHA.on[n];
  return u;
}
export function photoArrayPars(names, maps = 'CNR') {
  const NL = String.fromCharCode(10);
  let s = 'uniform float uPHQ;' + NL;
  for (const [k, m] of [['C', 'tPhC'], ['N', 'tPhN'], ['R', 'tPhR']]) {
    if (!maps.includes(k)) continue;
    s += 'uniform highp sampler2DArray ' + m + ';' + NL + 'vec4 phT' + k + '(float L, vec2 uv) { return texture(' + m + ', vec3(uv, L)); }' + NL;
  }
  for (const n of names) s += 'uniform float u' + n[0].toUpperCase() + n.slice(1) + 'On;' + NL;
  PHOTO_SETS.forEach((n, i) => { s += '#define PH_' + n.toUpperCase() + ' ' + i + '.0' + NL; });
  return s;
}
