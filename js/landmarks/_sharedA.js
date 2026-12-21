// Shared helpers for landmark set A (bellTower, engineeringFountain, blockP, loebFountain,
// johnPurdue, boilermakerSpecial). Only those modules import this file.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PH, PHQ, PHA, PH_LAYER, loadPhotoTextures, photoArrayUniforms, photoArrayPars } from '../world/photo.js';

export const PAL = {
  gold: 0xcfb991, goldDeep: 0xb08d4a, black: 0x121212, limestone: 0xe6dcc3,
  brick: 0x8c3f2b, bronze: 0x7a5534, granite: 0x55565b, concrete: 0xc9c3b6,
};

// ---------------------------------------------------------------- random / noise
export function rng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash3(i, j, k) {
  let h = Math.imul(i | 0, 374761393) ^ Math.imul(j | 0, 668265263) ^ Math.imul(k | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}
export function noise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const l = (a, b, t) => a + (b - a) * t;
  const c000 = hash3(xi, yi, zi), c100 = hash3(xi + 1, yi, zi), c010 = hash3(xi, yi + 1, zi), c110 = hash3(xi + 1, yi + 1, zi);
  const c001 = hash3(xi, yi, zi + 1), c101 = hash3(xi + 1, yi, zi + 1), c011 = hash3(xi, yi + 1, zi + 1), c111 = hash3(xi + 1, yi + 1, zi + 1);
  return l(l(l(c000, c100, u), l(c010, c110, u), v), l(l(c001, c101, u), l(c011, c111, u), v), w);
}
export function fbm3(x, y, z, oct = 4) {
  let s = 0, a = 0.5, f = 1, n = 0;
  for (let i = 0; i < oct; i++) { s += a * noise3(x * f, y * f, z * f); n += a; f *= 2.03; a *= 0.5; }
  return s / n;
}

// ---------------------------------------------------------------- canvas textures
const _tex = new Map();
function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}
export function canvasTex(key, w, h, draw, { srgb = true, repeat = true, aniso = 8 } = {}) {
  if (key && _tex.has(key)) return _tex.get(key);
  const c = makeCanvas(w, h);
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  if (key) _tex.set(key, t);
  return t;
}
function pixelNoise(g, w, h, amp, seed, mono = true) {
  const id = g.getImageData(0, 0, w, h);
  const d = id.data, r = rng(seed);
  for (let i = 0; i < d.length; i += 4) {
    const n = (r() - 0.5) * amp;
    d[i] += n; d[i + 1] += mono ? n : (r() - 0.5) * amp; d[i + 2] += mono ? n : (r() - 0.5) * amp;
  }
  g.putImageData(id, 0, 0);
}
function blotches(g, w, h, n, colors, rmin, rmax, alpha, seed) {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const x = r() * w, y = r() * h, rad = rmin + r() * (rmax - rmin);
    g.globalAlpha = alpha * (0.4 + r() * 0.6);
    g.fillStyle = colors[(r() * colors.length) | 0];
    g.beginPath(); g.ellipse(x, y, rad, rad * (0.5 + r()), r() * 3, 0, Math.PI * 2); g.fill();
    // wrap copies so the texture tiles
    if (x < rmax || x > w - rmax || y < rmax || y > h - rmax) {
      for (const [ox, oy] of [[w, 0], [-w, 0], [0, h], [0, -h]]) {
        g.beginPath(); g.ellipse(x + ox, y + oy, rad, rad, 0, 0, Math.PI * 2); g.fill();
      }
    }
  }
  g.globalAlpha = 1;
}

/** Running-bond brick. One tile = 1.8 m x 1.8 m (24 courses, 8 bricks). Returns {map, bump}. */
export function brickTextures(variant = 'purdue') {
  const rows = 24, cols = 8, S = 512, rh = S / rows, cw = S / cols, m = 2;
  const r = rng(variant === 'purdue' ? 11 : 12);
  const shades = [];
  for (let y = 0; y < rows; y++) for (let x = 0; x <= cols; x++) shades.push([r(), r(), r()]);
  const map = canvasTex('brick_' + variant, S, S, (g) => {
    g.fillStyle = '#b3a58f'; g.fillRect(0, 0, S, S);
    for (let y = 0; y < rows; y++) {
      const off = (y % 2) * cw * 0.5;
      for (let x = -1; x <= cols; x++) {
        const s = shades[(y * (cols + 1) + ((x + cols + 1) % (cols + 1)))];
        const hue = 8 + s[0] * 10, sat = 42 + s[1] * 20, lig = 25 + s[2] * 15 - (s[0] > 0.9 ? 8 : 0);
        g.fillStyle = `hsl(${hue},${sat}%,${lig}%)`;
        const bx = x * cw + off + m * 0.5, by = y * rh + m * 0.5;
        g.fillRect(bx, by, cw - m, rh - m);
        g.fillStyle = `rgba(255,220,190,${0.05 + s[1] * 0.06})`;
        g.fillRect(bx, by, cw - m, (rh - m) * 0.35);
        g.fillStyle = `rgba(30,10,5,${0.06 + s[2] * 0.08})`;
        g.fillRect(bx + (cw - m) * s[0] * 0.6, by, (cw - m) * 0.4, rh - m);
      }
    }
    pixelNoise(g, S, S, 26, 3);
  });
  const bump = canvasTex('brickB_' + variant, S, S, (g) => {
    g.fillStyle = '#202020'; g.fillRect(0, 0, S, S);
    g.fillStyle = '#e0e0e0';
    for (let y = 0; y < rows; y++) {
      const off = (y % 2) * cw * 0.5;
      for (let x = -1; x <= cols; x++) g.fillRect(x * cw + off + m * 0.5 + 0.5, y * rh + m * 0.5 + 0.5, cw - m - 1, rh - m - 1);
    }
    pixelNoise(g, S, S, 40, 4);
  }, { srgb: false });
  return { map, bump, size: 1.8 };
}

/** Ashlar limestone. One tile = 2.4 m; courses every 0.6 m. */
export function limestoneTex(joints = true) {
  return canvasTex('lime_' + joints, 512, 512, (g, w, h) => {
    g.fillStyle = '#e4dac2'; g.fillRect(0, 0, w, h);
    blotches(g, w, h, 70, ['#d8ccb0', '#efe6d2', '#d2c6aa'], 10, 50, 0.35, 21);
    blotches(g, w, h, 300, ['#bfae8c', '#a99a7a'], 0.6, 2.2, 0.5, 22);
    pixelNoise(g, w, h, 14, 23);
    if (joints) {
      g.strokeStyle = 'rgba(120,105,80,0.45)'; g.lineWidth = 2;
      for (let i = 0; i < 4; i++) {
        const y = i * 128 + 1; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke();
        const off = (i % 2) * 128;
        for (let x = off; x < w + 256; x += 256) { g.beginPath(); g.moveTo(x % w, y); g.lineTo(x % w, y + 128); g.stroke(); }
      }
    }
  });
}
export function concreteTex() {
  return canvasTex('concrete', 512, 512, (g, w, h) => {
    g.fillStyle = '#cbc5b8'; g.fillRect(0, 0, w, h);
    blotches(g, w, h, 60, ['#bfb8aa', '#d6d0c4', '#b8b1a2'], 15, 60, 0.3, 31);
    blotches(g, w, h, 1500, ['#8e877a', '#efe9de', '#a69f91', '#6f685c'], 0.5, 1.6, 0.6, 32);
    pixelNoise(g, w, h, 18, 33);
    g.strokeStyle = 'rgba(90,85,75,0.25)'; g.lineWidth = 1.5;
    for (let y = 0; y < h; y += 64) { g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(w, y + 0.5); g.stroke(); }
  });
}
export function graniteTex(dark = true) {
  return canvasTex('granite_' + dark, 512, 512, (g, w, h) => {
    g.fillStyle = dark ? '#4c4d52' : '#9a9690'; g.fillRect(0, 0, w, h);
    blotches(g, w, h, 4000, dark ? ['#1c1c1f', '#7a7b80', '#2e2e33', '#a9a9ad', '#5d4f4a'] : ['#5a5650', '#d8d4cc', '#7a6d66', '#3a3836'], 0.6, 2.4, 0.8, 41);
    pixelNoise(g, w, h, 20, 42);
  });
}
export function bronzeTex() {
  return canvasTex('bronze', 512, 512, (g, w, h) => {
    g.fillStyle = '#6e4a2c'; g.fillRect(0, 0, w, h);
    blotches(g, w, h, 90, ['#5a3a20', '#86603a', '#4a2f1a'], 10, 60, 0.4, 51);
    blotches(g, w, h, 60, ['#4d7060', '#5d8270', '#3e5a4c'], 6, 30, 0.22, 52);
    const r = rng(53);
    g.globalAlpha = 0.18; g.strokeStyle = '#4f7564';
    for (let i = 0; i < 40; i++) { const x = r() * w; g.lineWidth = 1 + r() * 3; g.beginPath(); g.moveTo(x, r() * h); g.lineTo(x + (r() - 0.5) * 10, r() * h); g.stroke(); }
    g.globalAlpha = 1;
    pixelNoise(g, w, h, 16, 54);
  });
}
/** Generic grey noise for bump maps. */
export function noiseBump(key = 'nb', scale = 1) {
  return canvasTex('noiseBump_' + key, 256, 256, (g, w, h) => {
    g.fillStyle = '#808080'; g.fillRect(0, 0, w, h);
    blotches(g, w, h, 400 * scale, ['#606060', '#a0a0a0', '#505050', '#b0b0b0'], 1, 8, 0.5, 61);
    pixelNoise(g, w, h, 50, 62);
  }, { srgb: false });
}
/** Brick / concrete pavers (running bond, 0.2 x 0.1 m, tile 1.6 m). */
export function paverTex(kind = 'brick') {
  return canvasTex('paver_' + kind, 512, 512, (g, w, h) => {
    const brick = kind === 'brick';
    g.fillStyle = brick ? '#6b4a3a' : '#8a867f'; g.fillRect(0, 0, w, h);
    const rows = 16, cols = 8, rh = h / rows, cw = w / cols, r = rng(brick ? 71 : 72);
    for (let y = 0; y < rows; y++) for (let x = -1; x <= cols; x++) {
      const off = (y % 2) * cw / 2, s = r();
      g.fillStyle = brick ? `hsl(${10 + s * 12},${35 + s * 15}%,${30 + r() * 12}%)` : `hsl(30,${4 + s * 6}%,${52 + r() * 14}%)`;
      g.fillRect(x * cw + off + 1.5, y * rh + 1.5, cw - 3, rh - 3);
    }
    pixelNoise(g, w, h, 22, 73);
  });
}
/** Vertical falling-water streaks with alpha, for sheet cascades (scroll offset.y). */
export function streakTex() {
  return canvasTex('streak', 128, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const r = rng(81);
    for (let i = 0; i < 90; i++) {
      const x = r() * w, len = 30 + r() * 140, y = r() * h, a = 0.25 + r() * 0.5;
      const gr = g.createLinearGradient(0, y, 0, y + len);
      gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, `rgba(235,245,255,${a})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; const lw = 1 + r() * 3;
      g.fillRect(x, y, lw, len); g.fillRect(x, y - h, lw, len);
    }
    g.fillStyle = 'rgba(210,230,245,0.18)'; g.fillRect(0, 0, w, h);
  }, { srgb: true });
}
/** Single-use text texture. lines: [{text, font, color, y}] in canvas pixels. */
export function textTex(w, h, painter, { srgb = true } = {}) {
  const t = canvasTex(null, w, h, painter, { srgb, repeat: false });
  return t;
}

// ---------------------------------------------------------------- geometry merging
/** Planar box-projection UVs in the geometry's current space; s = metres per texture tile. */
export function boxUV(g, s = 1) {
  const p = g.attributes.position.array, n = p.length / 3;
  const uv = new Float32Array(n * 2);
  for (let t = 0; t + 2 < n; t += 3) {
    const i = t * 3;
    const ax = p[i + 3] - p[i], ay = p[i + 4] - p[i + 1], az = p[i + 5] - p[i + 2];
    const bx = p[i + 6] - p[i], by = p[i + 7] - p[i + 1], bz = p[i + 8] - p[i + 2];
    const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    const anx = Math.abs(nx), any = Math.abs(ny), anz = Math.abs(nz);
    for (let k = 0; k < 3; k++) {
      const j = (t + k) * 3, x = p[j], y = p[j + 1], z = p[j + 2];
      let u, v;
      if (anx >= any && anx >= anz) { u = nx > 0 ? -z : z; v = y; }
      else if (any >= anz) { u = x; v = ny > 0 ? -z : z; }
      else { u = nz > 0 ? x : -x; v = y; }
      uv[(t + k) * 2] = u / s; uv[(t + k) * 2 + 1] = v / s;
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3();
/** Compose a matrix from position / euler rotation / scale. */
export function mat(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  return new THREE.Matrix4().compose(_v.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz));
}

/** Accumulates geometries per material key and merges each key into one mesh. */
export class Merger {
  constructor() { this.parts = new Map(); }
  /** uv: number = box-project at that tile size (after transform); 'keep' = keep geometry uvs. */
  add(key, geom, matrix, uv = 'keep') {
    let g = geom.index ? geom.toNonIndexed() : geom;
    if (matrix) g.applyMatrix4(matrix);
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (typeof uv === 'number') boxUV(g, uv);
    else if (!g.attributes.uv) boxUV(g, 1);
    g.clearGroups();
    if (!this.parts.has(key)) this.parts.set(key, []);
    this.parts.get(key).push(g);
    return g;
  }
  box(key, w, h, d, x, y, z, ry = 0, uv = 1, rx = 0, rz = 0) {
    return this.add(key, new THREE.BoxGeometry(w, h, d), mat(x, y, z, rx, ry, rz), uv);
  }
  has(key) { return this.parts.has(key); }
  /** materials: {key: Material}; opts.noCast / opts.noReceive: arrays of keys. */
  build(materials, { noCast = [], noReceive = [], group = new THREE.Group() } = {}) {
    const meshes = {};
    for (const [key, list] of this.parts) {
      const m = materials[key];
      if (!m) throw new Error('Merger: no material for ' + key);
      const geo = list.length === 1 ? list[0] : mergeGeometries(list, false);
      if (!geo) throw new Error('Merger: merge failed for ' + key);
      geo.computeBoundingSphere(); geo.computeBoundingBox();
      const mesh = new THREE.Mesh(geo, m);
      mesh.castShadow = !noCast.includes(key);
      mesh.receiveShadow = !noReceive.includes(key);
      mesh.name = key;
      meshes[key] = mesh;
      group.add(mesh);
    }
    return { group, meshes };
  }
}

/** Flat-shaded copy (for faceted stone / polygonal basins). */
export function flat(geom) {
  const g = geom.index ? geom.toNonIndexed() : geom;
  g.deleteAttribute('normal');
  g.computeVertexNormals();
  return g;
}
/** Lathe from flat [r0,y0,r1,y1,...] profile (CCW in r/y = outward normals). */
export function lathe(profile, segs = 32, phi0 = 0, phiLen = Math.PI * 2) {
  const pts = [];
  for (let i = 0; i < profile.length; i += 2) pts.push(new THREE.Vector2(profile[i], profile[i + 1]));
  return new THREE.LatheGeometry(pts, segs, phi0, phiLen);
}
/** Extrude a Shape built from flat [x,y,...] points along +z by depth (centered if center). */
export function extrudePoly(pts, depth, { bevel = 0, center = true, holes = [] } = {}) {
  const sh = new THREE.Shape();
  sh.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) sh.lineTo(pts[i], pts[i + 1]);
  sh.closePath();
  for (const h of holes) {
    const p = new THREE.Path(); p.moveTo(h[0], h[1]);
    for (let i = 2; i < h.length; i += 2) p.lineTo(h[i], h[i + 1]);
    p.closePath(); sh.holes.push(p);
  }
  const g = new THREE.ExtrudeGeometry(sh, {
    depth: Math.max(0.001, depth - 2 * bevel), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, curveSegments: 12,
  });
  if (center) g.translate(0, 0, -depth / 2 + bevel);
  return g;
}

// ---------------------------------------------------------------- materials
export function makeNightList() {
  const list = [];
  return {
    add(material, day = 0, night = 1) { list.push([material, day, night]); return material; },
    update(n) { for (const [m, d, k] of list) m.emissiveIntensity = d + (k - d) * n; },
  };
}
export function stdMat(opts) { return new THREE.MeshStandardMaterial(opts); }
export function bronzeMat(polished = false) {
  return new THREE.MeshStandardMaterial({
    map: bronzeTex(), color: polished ? 0xd8b080 : 0xb89070, metalness: 0.85, roughness: polished ? 0.32 : 0.48,
    bumpMap: noiseBump('bronze'), bumpScale: 0.6,
  });
}
export function goldMat() {
  return new THREE.MeshStandardMaterial({ color: PAL.gold, metalness: 1.0, roughness: 0.28 });
}
export function decalMat(map, extra = {}) {
  return new THREE.MeshStandardMaterial({
    map, transparent: true, alphaTest: 0.05, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    roughness: 0.4, metalness: 0.2, ...extra,
  });
}
/** Ground-overlay material (sits a few cm above y=0, polygon offset so it beats the world ground). */
export function groundMat(map, extra = {}) {
  return new THREE.MeshStandardMaterial({ map, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4, ...extra });
}
/** Ring/disc with polar UVs: u along circumference (m / tile), v along radius. */
export function polarRing(r0, r1, segs, tile = 1.6, y = 0.03, phi0 = 0, phiLen = Math.PI * 2) {
  const g = new THREE.RingGeometry(Math.max(r0, 0.001), r1, segs, 2, phi0, phiLen);
  g.rotateX(-Math.PI / 2);
  g.translate(0, y, 0);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z);
    const a = Math.atan2(z, x);
    uv.setXY(i, (a * Math.max(r, (r0 + r1) / 2)) / tile, r / tile);
  }
  return g;
}

/** Animated ripple water (MeshPhysicalMaterial + analytic normal from uTime). */
export function rippleWaterMat(ctx, { color = 0x3d6f7a, opacity = 0.82, center = [0, 0], strength = 1, rings = 1, key = 'A' } = {}) {
  const m = new THREE.MeshPhysicalMaterial({
    color, roughness: 0.04, metalness: 0.05, transparent: true, opacity, clearcoat: 0, ior: 1.33,
    emissive: 0xffd9a0, emissiveIntensity: 0, depthWrite: false,
  });
  const uC = { value: new THREE.Vector2(center[0], center[1]) };
  const uS = { value: strength }, uR = { value: rings };
  addPatch(m, 'ripA', (sh) => {
    sh.uniforms.uTime = ctx.uniforms.uTime;
    sh.uniforms.uRipC = uC; sh.uniforms.uRipS = uS; sh.uniforms.uRipR = uR;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRipW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvRipW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRipW;\nuniform float uTime;\nuniform vec2 uRipC;\nuniform float uRipS;\nuniform float uRipR;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      {
        vec2 p = vRipW.xz; float t = uTime;
        vec2 g = vec2(0.0);
        g += vec2(0.8, 0.6) * cos(dot(p, vec2(0.8, 0.6)) * 2.7 + t * 1.9) * 0.035;
        g += vec2(-0.5, 0.86) * cos(dot(p, vec2(-0.5, 0.86)) * 4.3 + t * 2.6) * 0.025;
        g += vec2(0.95, -0.3) * cos(dot(p, vec2(0.95, -0.3)) * 7.9 + t * 3.7) * 0.018;
        g += vec2(-0.2, -0.98) * cos(dot(p, vec2(-0.2, -0.98)) * 13.0 + t * 5.1) * 0.012;
        vec2 d = p - uRipC; float r = length(d) + 0.001;
        g += (d / r) * cos(r * 6.0 - t * 4.5) * 0.07 * uRipR * exp(-r * 0.12);
        g *= uRipS;
        vec3 nW = normalize(vec3(-g.x, 1.0, -g.y));
        normal = normalize((viewMatrix * vec4(nW, 0.0)).xyz);
      }`);
  });
  return m;
}

/** Sheet-water curtain material with scrolling streaks; call scroll(dt) per frame. */
export function curtainMat() {
  const map = streakTex().clone();
  map.needsUpdate = true;
  const m = new THREE.MeshStandardMaterial({
    map, color: 0xffffff, transparent: true, opacity: 0.85, roughness: 0.08, metalness: 0.1, depthWrite: false,
    side: THREE.DoubleSide, emissive: 0xffe0a8, emissiveIntensity: 0,
  });
  return { material: m, scroll(dt, speed = 1.2) { map.offset.y = (map.offset.y + dt * speed) % 1; } };
}

// ---------------------------------------------------------------- GPU particle jets
/**
 * Ballistic water particles animated entirely on the GPU.
 * jets: [{ o:[x,y,z], v:[vx,vy,vz], spread, count, size, floorY, life? , g? }]  (group-local coords)
 */
export function createJets(ctx, jets, { color = 0xe8f4ff, opacity = 0.75, glow = 0xffdca0, seed = 7 } = {}) {
  const r = rng(seed);
  let total = 0;
  for (const j of jets) total += j.count;
  const pos = new Float32Array(total * 3), vel = new Float32Array(total * 3), par = new Float32Array(total * 4);
  const box = new THREE.Box3();
  let k = 0;
  for (const j of jets) {
    const g = j.g ?? 1, sp = j.spread ?? 0.05;
    for (let i = 0; i < j.count; i++, k++) {
      const vx = j.v[0] * (1 + (r() - 0.5) * sp) + (r() - 0.5) * sp * 4;
      const vy = j.v[1] * (1 + (r() - 0.5) * sp);
      const vz = j.v[2] * (1 + (r() - 0.5) * sp) + (r() - 0.5) * sp * 4;
      const ox = j.o[0] + (r() - 0.5) * (j.jitter ?? 0.02), oy = j.o[1], oz = j.o[2] + (r() - 0.5) * (j.jitter ?? 0.02);
      // time until it falls back to floorY
      const a = 4.9 * g, dy = oy - (j.floorY ?? 0);
      let life = j.life ?? (vy + Math.sqrt(Math.max(0, vy * vy + 4 * a * dy))) / (2 * a);
      if (!Number.isFinite(life) || life <= 0) life = 1;
      pos.set([ox, oy, oz], k * 3); vel.set([vx, vy, vz], k * 3);
      par.set([r(), life, (j.size ?? 0.06) * (0.6 + r() * 0.8), g], k * 4);
      box.expandByPoint(_v.set(ox, oy, oz));
      box.expandByPoint(_v.set(ox + vx * life * 0.5, oy + (vy * vy) / (4 * a) + 0.1, oz + vz * life * 0.5));
      box.expandByPoint(_v.set(ox + vx * life, j.floorY ?? 0, oz + vz * life));
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aVel', new THREE.BufferAttribute(vel, 3));
  geo.setAttribute('aPar', new THREE.BufferAttribute(par, 4));
  geo.boundingBox = box;
  geo.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    uScale: { value: 600 }, uColor: { value: new THREE.Color(color) }, uGlow: { value: new THREE.Color(glow) }, uOpacity: { value: opacity },
  }]);
  uniforms.uTime = ctx.uniforms.uTime;
  uniforms.uNight = ctx.uniforms.uNight;
  const material = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, fog: true,
    vertexShader: /* glsl */`
      uniform float uTime; uniform float uScale;
      attribute vec3 aVel; attribute vec4 aPar;
      varying float vA;
      #include <fog_pars_vertex>
      void main() {
        float life = aPar.y;
        float t = mod(uTime + aPar.x * life, life);
        vec3 p = position + aVel * t;
        p.y -= 4.9 * aPar.w * t * t;
        float k = t / life;
        vA = smoothstep(0.0, 0.06, k) * (1.0 - smoothstep(0.85, 1.0, k));
        vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        gl_PointSize = clamp(aPar.z * uScale / max(0.3, -mvPosition.z), 1.0, 64.0);
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor; uniform vec3 uGlow; uniform float uNight; uniform float uOpacity;
      varying float vA;
      #include <fog_pars_fragment>
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float d = dot(c, c);
        if (d > 0.25) discard;
        float a = (1.0 - d * 4.0); a *= a * (1.0 + 0.4 * a); // soft edge: overlapping spray reads as water, not beads
        vec3 col = uColor * mix(1.0, 0.25, uNight) + uGlow * uNight * 0.9;
        gl_FragColor = vec4(col, a * vA * uOpacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  const points = new THREE.Points(geo, material);
  points.name = 'jets';
  const tmp = new THREE.Vector2();
  return {
    points,
    update() {
      const cam = ctx.camera, rd = ctx.renderer;
      let h = 800;
      if (rd && rd.getDrawingBufferSize) h = rd.getDrawingBufferSize(tmp).y || h;
      const fov = cam && cam.fov ? cam.fov : 70;
      uniforms.uScale.value = h / (2 * Math.tan((fov * Math.PI) / 360));
    },
  };
}

// ---------------------------------------------------------------- human figure (for bronze statues)
/**
 * Builds a stylised human (faces +z, feet at y=0) from primitives.
 * pose: Euler triples [x,y,z] (radians) for joints: pelvis, spine, head, lShoulder, lElbow, rShoulder, rElbow,
 *       lHip, lKnee, rHip, rKnee, lAnkle, rAnkle, lWrist, rWrist. Also hipY offset (m).
 * opts: { scale, coat (frock coat skirt), sleeve (extra arm radius), hair, cap, attach: { rHand:[geom], lHand:[geom], head:[geom] } }
 * Returns { geoms: [BufferGeometry], points: { lHand, rHand, head } } in figure space.
 */
export function buildFigure(pose = {}, opts = {}) {
  const P = (k) => pose[k] || [0, 0, 0];
  const sc = opts.scale ?? 1, sl = opts.sleeve ?? 0;
  const root = new THREE.Object3D();
  const node = (parent, x, y, z, rot) => { const o = new THREE.Object3D(); o.position.set(x, y, z); o.rotation.set(rot[0], rot[1], rot[2]); parent.add(o); return o; };
  const pelvis = node(root, 0, 0.95 + (pose.hipY || 0), 0, P('pelvis'));
  const spine = node(pelvis, 0, 0.04, 0, P('spine'));
  const neck = node(spine, 0, 0.5, 0, P('head'));
  const lSh = node(spine, 0.2, 0.43, 0, P('lShoulder')), rSh = node(spine, -0.2, 0.43, 0, P('rShoulder'));
  const lEl = node(lSh, 0, -0.3, 0, P('lElbow')), rEl = node(rSh, 0, -0.3, 0, P('rElbow'));
  const lWr = node(lEl, 0, -0.26, 0, P('lWrist')), rWr = node(rEl, 0, -0.26, 0, P('rWrist'));
  const lHip = node(pelvis, 0.1, -0.04, 0, P('lHip')), rHip = node(pelvis, -0.1, -0.04, 0, P('rHip'));
  const lKn = node(lHip, 0, -0.44, 0, P('lKnee')), rKn = node(rHip, 0, -0.44, 0, P('rKnee'));
  const lAn = node(lKn, 0, -0.42, 0, P('lAnkle')), rAn = node(rKn, 0, -0.42, 0, P('rAnkle'));
  root.scale.setScalar(sc);
  root.updateMatrixWorld(true);
  const geoms = [];
  const put = (n, g, m) => { if (m) g.applyMatrix4(m); g.applyMatrix4(n.matrixWorld); geoms.push(g); };
  const limb = (n, r0, r1, L, seg = 10) => {
    put(n, new THREE.CylinderGeometry(r0, r1, L, seg, 1, true), mat(0, -L / 2, 0));
    put(n, new THREE.SphereGeometry(r0, seg, 6), null);
  };
  // torso
  const torso = lathe([0.001, 0, 0.15, 0, 0.165, 0.08, 0.15, 0.2, 0.165, 0.3, 0.19, 0.4, 0.2, 0.46, 0.15, 0.5, 0.07, 0.53, 0.001, 0.535], 16);
  torso.scale(1 + sl, 1, 0.62 + sl);
  put(spine, torso, mat(0, -0.04, 0));
  put(pelvis, new THREE.SphereGeometry(0.17, 14, 8), mat(0, 0, 0, 0, 0, 0, 1, 0.72, 0.72));
  // neck + head
  put(neck, new THREE.CylinderGeometry(0.05, 0.06, 0.12, 10), mat(0, 0.03, 0));
  put(neck, new THREE.SphereGeometry(0.105, 16, 12), mat(0, 0.17, 0.01, 0, 0, 0, 0.88, 1.12, 1.0));
  put(neck, new THREE.SphereGeometry(0.05, 8, 6), mat(0, 0.1, 0.045, 0, 0, 0, 1.2, 0.8, 1.0)); // jaw
  put(neck, new THREE.BoxGeometry(0.025, 0.05, 0.04), mat(0, 0.17, 0.105, 0.3, 0, 0)); // nose
  put(neck, new THREE.SphereGeometry(0.02, 6, 4), mat(0.093, 0.17, 0.0, 0, 0, 0, 0.5, 1.2, 0.9)); // ears
  put(neck, new THREE.SphereGeometry(0.02, 6, 4), mat(-0.093, 0.17, 0.0, 0, 0, 0, 0.5, 1.2, 0.9));
  if (opts.hair !== false) put(neck, new THREE.SphereGeometry(0.11, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), mat(0, 0.185, -0.012, -0.25, 0, 0, 0.92, 1.0, 1.0));
  if (opts.beard) put(neck, new THREE.SphereGeometry(0.08, 10, 8), mat(0, 0.1, 0.035, 0, 0, 0, 1.05, 0.9, 0.9));
  // arms
  for (const [sh, el, wr] of [[lSh, lEl, lWr], [rSh, rEl, rWr]]) {
    limb(sh, 0.052 + sl, 0.045 + sl, 0.3);
    limb(el, 0.043 + sl, 0.034 + sl * 0.7, 0.26);
    put(wr, new THREE.SphereGeometry(0.05, 10, 8), mat(0, -0.07, 0.0, 0, 0, 0, 0.55, 1.3, 0.85));
    put(wr, new THREE.SphereGeometry(0.02, 6, 4), mat(0.035, -0.05, 0.02, 0, 0, 0, 1, 1.6, 1)); // thumb
  }
  // legs
  for (const [hp, kn, an] of [[lHip, lKn, lAn], [rHip, rKn, rAn]]) {
    limb(hp, 0.075, 0.055, 0.44);
    limb(kn, 0.052, 0.04, 0.42);
    put(an, new THREE.BoxGeometry(0.1, 0.07, 0.26), mat(0, -0.035, 0.06));
    put(an, new THREE.SphereGeometry(0.05, 8, 6), mat(0, -0.035, 0.17, 0, 0, 0, 1, 0.7, 0.9));
  }
  if (opts.coat) {
    // frock-coat skirt hanging from the waist, plus lapels/collar
    put(pelvis, new THREE.CylinderGeometry(0.2, 0.27, 0.5, 16, 1, true, 0.35, Math.PI * 2 - 0.7), mat(0, -0.2, 0, 0, 0, 0, 1, 1, 0.75));
    put(spine, new THREE.TorusGeometry(0.07, 0.025, 6, 14), mat(0, 0.5, 0, Math.PI / 2, 0, 0, 1.2, 1, 1));
    put(spine, new THREE.BoxGeometry(0.06, 0.25, 0.02), mat(0.06, 0.33, 0.115, 0, 0, -0.35));
    put(spine, new THREE.BoxGeometry(0.06, 0.25, 0.02), mat(-0.06, 0.33, 0.115, 0, 0, 0.35));
  }
  if (opts.cap) {
    put(neck, new THREE.SphereGeometry(0.115, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), mat(0, 0.2, -0.005));
    put(neck, new THREE.CylinderGeometry(0.09, 0.09, 0.012, 14, 1, false, -Math.PI / 2, Math.PI), mat(0, 0.2, 0.08, 0, 0, 0, 1, 1, 1.0));
  }
  const at = opts.attach || {};
  for (const g of at.rHand || []) put(rWr, g, mat(0, -0.08, 0));
  for (const g of at.lHand || []) put(lWr, g, mat(0, -0.08, 0));
  for (const g of at.head || []) put(neck, g, null);
  const wp = (n, y) => new THREE.Vector3(0, y, 0).applyMatrix4(n.matrixWorld);
  return { geoms, points: { lHand: wp(lWr, -0.08), rHand: wp(rWr, -0.08), head: wp(neck, 0.17) } };
}

/** World position of a group-local (x, z) point for an un-parented group with rotation.y and position. */
export function toWorld(group, lx, ly, lz) {
  group.updateMatrix();
  return new THREE.Vector3(lx, ly, lz).applyMatrix4(group.matrix);
}

// ---------------------------------------------------------------- chained shader patches
/** Registers an onBeforeCompile patch; several patches on one material compose in order. */
export function addPatch(m, key, fn) {
  const list = m.userData._patches || (m.userData._patches = []);
  list.push({ key, fn });
  m.onBeforeCompile = (sh, r) => { for (const p of list) p.fn(sh, r); };
  m.customProgramCacheKey = () => list.map((p) => p.key).join('|');
  return m;
}

const WX_GLSL = `
varying vec3 vWxN; varying vec3 vWxP;
uniform float uWet; uniform float uSnow; uniform vec2 uWxK;
float wxHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float wxNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(wxHash(i), wxHash(i + vec2(1.0, 0.0)), f.x), mix(wxHash(i + vec2(0.0, 1.0)), wxHash(i + vec2(1.0, 1.0)), f.x), f.y);
}`;
/**
 * Rain darkening (uWet) and snow caps on up-facing surfaces (uSnow), using the world-space normal.
 * wet: darkening strength (porous stone ~0.45, paint ~0.1); snow: 0..1 how much snow may settle.
 */
export function addWeather(m, ctx, { wet = 0.45, snow = 1 } = {}) {
  const k = { value: new THREE.Vector2(wet, snow) };
  return addPatch(m, 'wxA', (sh) => {
    sh.uniforms.uWet = ctx.uniforms.uWet; sh.uniforms.uSnow = ctx.uniforms.uSnow; sh.uniforms.uWxK = k;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWxN; varying vec3 vWxP;')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvWxN = normalize(mat3(modelMatrix) * objectNormal);')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWxP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + WX_GLSL)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
      {
        float up = clamp(normalize(vWxN).y, 0.0, 1.0);
        float n = wxNoise(vWxP.xz * 1.7) * 0.6 + wxNoise(vWxP.xz * 7.3 + vWxP.y) * 0.4;
        float wetK = uWet * uWxK.x * (0.55 + 0.45 * up) * (0.8 + 0.4 * n);
        diffuseColor.rgb *= 1.0 - wetK;
        roughnessFactor = mix(roughnessFactor, 0.1, clamp(uWet * uWxK.x * 1.6, 0.0, 0.85) * (0.35 + 0.65 * up));
        float sm = smoothstep(0.72 - 0.3 * uSnow, 0.92 - 0.25 * uSnow, up + (n - 0.5) * 0.3);
        sm *= smoothstep(0.05, 0.5, uSnow + (n - 0.5) * 0.35) * uWxK.y;
        sm = clamp(sm, 0.0, 1.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.93, 0.97), sm);
        roughnessFactor = mix(roughnessFactor, 0.78, sm);
        metalnessFactor = mix(metalnessFactor, 0.0, sm);
      }`);
  });
}
/** Permanent wet streaks (cascade-soaked stone). Requires material.map (uses vMapUv). */
export function addWetStreaks(m, strength = 0.45, vScale = 0.35) {
  const tex = canvasTex('wetStreakMask', 256, 256, (g, w, h) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    const r = rng(91);
    for (let i = 0; i < 120; i++) {
      const x = r() * w, wd = 2 + r() * 14, a = 0.2 + r() * 0.6;
      g.fillStyle = `rgba(255,255,255,${a})`;
      g.fillRect(x, 0, wd, h); g.fillRect(x - w, 0, wd, h);
    }
  }, { srgb: false });
  const u = { value: tex }, s = { value: new THREE.Vector2(strength, vScale) };
  return addPatch(m, 'wetStrA', (sh) => {
    sh.uniforms.uWetStr = u; sh.uniforms.uWetStrK = s;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uWetStr; uniform vec2 uWetStrK;')
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
      #ifdef USE_MAP
      { float ws = texture2D(uWetStr, vMapUv * vec2(1.0, uWetStrK.y)).r;
        diffuseColor.rgb *= 1.0 - uWetStrK.x * (0.45 + 0.55 * ws);
        roughnessFactor = mix(roughnessFactor, 0.08, 0.5 + 0.5 * ws); }
      #endif`);
  });
}
/** Soldier-course brick (bricks on end), tile 1.8 m with 8 courses of 0.225 m. */
export function soldierTex() {
  return canvasTex('soldier', 512, 512, (g, w, h) => {
    g.fillStyle = '#ab9d87'; g.fillRect(0, 0, w, h);
    const rows = 8, cols = 24, rh = h / rows, cw = w / cols, r = rng(95);
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      g.fillStyle = `hsl(${9 + r() * 8},${46 + r() * 16}%,${22 + r() * 12}%)`;
      g.fillRect(x * cw + 1, y * rh + 1, cw - 2, rh - 2);
      g.fillStyle = 'rgba(255,220,190,0.07)'; g.fillRect(x * cw + 1, y * rh + 1, (cw - 2) * 0.35, rh - 2);
    }
    pixelNoise(g, w, h, 24, 96);
  });
}
/** Soft radial glow for halos (additive). */
export function haloTex() {
  return canvasTex('halo', 128, 128, (g, w) => {
    const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    gr.addColorStop(0, 'rgba(255,240,205,1)'); gr.addColorStop(0.45, 'rgba(255,222,160,0.55)');
    gr.addColorStop(0.75, 'rgba(255,200,120,0.15)'); gr.addColorStop(1, 'rgba(255,190,110,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, w);
  }, { repeat: false });
}
/** Carved-stone (stone=true) or cast-bronze text panel: returns { map, bump }. lines: [{text, font, y(0..1)}]. */
export function plaqueTextures(key, w, h, lines, { stone = true } = {}) {
  const paint = (g, forBump) => {
    if (stone) {
      g.fillStyle = forBump ? '#c0c0c0' : '#e2d8c0'; g.fillRect(0, 0, w, h);
      if (!forBump) blotches(g, w, h, 60, ['#d6cab0', '#eee5d1'], 4, 24, 0.35, 101);
      g.strokeStyle = forBump ? '#404040' : 'rgba(90,75,55,0.6)'; g.lineWidth = Math.max(3, h * 0.03);
      g.strokeRect(h * 0.06, h * 0.06, w - h * 0.12, h - h * 0.12);
    } else {
      const gr = g.createLinearGradient(0, 0, w, h);
      gr.addColorStop(0, forBump ? '#707070' : '#6d4c2c'); gr.addColorStop(1, forBump ? '#606060' : '#4a321b');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.strokeStyle = forBump ? '#f0f0f0' : '#d8b779'; g.lineWidth = Math.max(4, h * 0.025);
      g.strokeRect(h * 0.05, h * 0.05, w - h * 0.1, h - h * 0.1);
    }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const L of lines) {
      g.font = L.font;
      if (stone) {
        if (!forBump) { g.fillStyle = 'rgba(255,250,235,0.8)'; g.fillText(L.text, w / 2 + 2, L.y * h + 2); }
        g.fillStyle = forBump ? '#000' : '#5e5040'; g.fillText(L.text, w / 2, L.y * h);
      } else {
        g.fillStyle = forBump ? '#ffffff' : '#ecd29c'; g.fillText(L.text, w / 2, L.y * h);
      }
    }
  };
  const map = canvasTex(key, w, h, (g) => paint(g, false), { repeat: false });
  const bump = canvasTex(key + '_b', w, h, (g) => paint(g, true), { repeat: false, srgb: false });
  return { map, bump };
}
export const WARM_LIGHT = 0xffe3b0;     // warm white with a hint of gold (underwater lights, lit jets)
export const GOLD_LIGHT = 0xffc65a;

// ---------------------------------------------------------------- photo-scanned CC0 sets (js/world/photo.js)
// Uses the world's shared sampler2DArray API (colour / normal / packed rah), so every photo material costs at
// most 3 sampler units in total (1 on low/medium), whatever the set. Real-world size (m) of one repeat per set:
const PHOTO_TILE = { brick: [2.05, 1.65], limestone: [3.3, 3.3], concrete: [3.0, 3.0], pavers: [1.8, 1.8], slate: [2.5, 2.5], gravel: [2.2, 2.2] };
const _phReady = {};   // per set: { on: {value}, mean: {value: Vector3 linear} } — on flips once arrays are ready + mean measured
let _phPoll = null;
const _isBrowser = () => typeof window !== 'undefined' && typeof window.Image === 'function' && typeof document !== 'undefined' && 'naturalWidth' in new window.Image();
function phState(set) {
  if (!_phReady[set]) _phReady[set] = { on: { value: 0 }, mean: { value: new THREE.Vector3(0.4, 0.4, 0.4) }, done: false };
  return _phReady[set];
}
/** Once the texture arrays are ready and a set loaded, measure its colour map's mean (linear) and enable it. */
function startPhotoPoll() {
  if (_phPoll || !_isBrowser()) return;
  const t0 = performance.now();
  _phPoll = setInterval(() => {
    let pending = 0;
    for (const [set, st] of Object.entries(_phReady)) {
      if (st.done) continue;
      const img = PHA.on[set]?.value > 0.5 && PH[set]?.c.value?.image;
      if (!img) { pending++; continue; }
      try {
        const cv = document.createElement('canvas'); cv.width = cv.height = 16;
        const g = cv.getContext('2d'); g.drawImage(img, 0, 0, 16, 16);
        const d = g.getImageData(0, 0, 16, 16).data, acc = [0, 0, 0];
        const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
        for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) acc[k] += lin(d[i + k]);
        const n = d.length / 4;
        st.mean.value.set(Math.max(0.02, acc[0] / n), Math.max(0.02, acc[1] / n), Math.max(0.02, acc[2] / n));
      } catch (e) { st.mean.value.set(0.4, 0.4, 0.4); }
      st.done = true; st.on.value = 1;
    }
    if (pending === 0 || performance.now() - t0 > 180000) { clearInterval(_phPoll); _phPoll = null; }
  }, 400);
}
const PHOTO_GLSL = `
uniform float uPhOn; uniform float uPhL;
uniform vec3 uPhMean; uniform vec3 uPhTint; uniform vec2 uPhK; uniform vec4 uPhOpt;
varying vec3 vPhW; varying vec3 vPhN;
mat3 phTBN(vec3 eye, vec3 N, vec2 uv) {
  vec3 q0 = dFdx(eye), q1 = dFdy(eye); vec2 st0 = dFdx(uv), st1 = dFdy(uv);
  vec3 q1p = cross(q1, N), q0p = cross(N, q0);
  vec3 T = q1p * st0.x + q0p * st1.x, B = q1p * st0.y + q0p * st1.y;
  float det = max(dot(T, T), dot(B, B));
  float s = det == 0.0 ? 0.0 : inversesqrt(det);
  return mat3(T * s, B * s, N);
}`;
/**
 * Swap a landmark material onto a photo-scanned set when it is loaded (procedural fallback otherwise).
 * Mapping uses the geometry's real-scale UVs (vMapUv = metres / tile); colour is the photo re-normalised to
 * `color` (linear albedo, keeps the photo's variation); on high also roughness/AO from the packed array and the
 * photo normal (2 extra samples). Adds grade grime + faint vertical streaks on walls (both paths).
 * opts: tile (m per uv unit of the geometry), color [r,g,b] linear, normal strength, grime, streak.
 */
export function addPhoto(m, ctx, set, { tile = 1, color = [0.4, 0.4, 0.4], normal = 0.8, grime = 1, streak = 1 } = {}) {
  loadPhotoTextures(ctx);                       // sets PHQ for this session before the material compiles
  const st = phState(set);
  startPhotoPoll();
  const hi = PHQ.value > 0.5;
  const maps = hi ? 'CNR' : 'C';
  const pt = PHOTO_TILE[set] || [2, 2];
  const U = {
    ...photoArrayUniforms([], maps),
    uPhOn: st.on, uPhL: { value: PH_LAYER[set] ?? 0 }, uPhMean: st.mean,
    uPhTint: { value: new THREE.Vector3(...color) }, uPhK: { value: new THREE.Vector2(tile / pt[0], tile / pt[1]) },
    uPhOpt: { value: new THREE.Vector4(normal, grime, streak, 0) },
  };
  return addPatch(m, 'phB' + maps, (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPhW; varying vec3 vPhN;')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvPhN = normalize(mat3(modelMatrix) * objectNormal);')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvPhW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + photoArrayPars([], maps) + PHOTO_GLSL)
      .replace('#include <map_fragment>', `#include <map_fragment>
      vec2 phUv = vec2(0.0); vec3 phRah = vec3(-1.0);
      #ifdef USE_MAP
      if (uPhOn > 0.5) {
        phUv = vMapUv * uPhK;
        diffuseColor.rgb = uPhTint * phTC(uPhL, phUv).rgb / uPhMean;
        ${hi ? 'phRah = phTR(uPhL, phUv).rgb;' : ''}
      }
      #endif
      {
        float vert_ = smoothstep(0.3, 0.75, 1.0 - abs(normalize(vPhN).y));
        float grime_ = 1.0 - 0.24 * uPhOpt.y * vert_ * (1.0 - smoothstep(0.0, 1.2, vPhW.y));
        float sx_ = floor(vPhW.x * 2.7 + vPhW.z * 2.3);
        float sk_ = step(0.72, fract(sin(sx_ * 91.7) * 43758.5453)) * (0.55 + 0.45 * sin(vPhW.y * 0.9 + sx_));
        diffuseColor.rgb *= grime_ * (1.0 - 0.07 * uPhOpt.z * vert_ * sk_);
      }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      if (phRah.x >= 0.0) { roughnessFactor = mix(0.55, 0.98, phRah.x); diffuseColor.rgb *= mix(1.0, phRah.y, 0.7); }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      #ifdef USE_MAP
      if (uPhOn > 0.5) {
        // photo replaces the procedural bump (its mortar/joints would not line up with the photo)
        #ifndef FLAT_SHADED
        vec3 nb_ = normalize(vNormal) * faceDirection;
        #else
        vec3 nb_ = normal;
        #endif
        ${hi ? `vec3 pm_ = phTN(uPhL, phUv).xyz * 2.0 - 1.0; pm_.xy *= uPhOpt.x;
        normal = normalize(phTBN(-vViewPosition, nb_, phUv) * pm_);` : 'normal = nb_;'}
      }
      #endif`);
  });
}
