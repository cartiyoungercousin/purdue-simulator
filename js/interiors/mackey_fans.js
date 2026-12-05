// Mackey Arena interior: thousands of spectators as one cheap InstancedMesh (5 boxes, 50 triangles each) posed in
// the vertex shader: seated / standing, clapping, arms up, jumping students. Pattern follows landmarks/gameday.js.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const FAN_GLSL = /* glsl */`
attribute float aPart; attribute float aSlot; attribute vec4 iFan;
uniform float uTime; uniform float uHome; uniform float uAway; uniform float uWaveOn; uniform float uWavePos;
vec3 fRX(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x, v.y * c + v.z * s, -v.y * s + v.z * c); }
vec3 fRZ(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x * c - v.y * s, v.x * s + v.y * c, v.z); }
void fanPose(inout vec3 p, inout vec3 n) {
  float sd = iFan.x, team = iFan.y, w = iFan.z;
  float r1 = fract(sd * 17.31 + 0.13), r2 = fract(sd * 53.71 + 0.37), r3 = fract(sd * 91.13 + 0.71), r4 = fract(sd * 7.77 + 0.53);
  float stu = step(0.5, team) * step(team, 1.5);           // 1 = Paint Crew student (stands all game)
  float away = step(1.5, team) * step(team, 2.5);
  float band = step(2.5, team);
  float t = uTime;
  float ex = mix(uHome, uAway, away);
  ex = clamp(ex + 0.1 * sin(w * 31.0 + t * 0.23 + r4 * 2.0) + (r1 - 0.5) * 0.16 + stu * 0.15, 0.0, 1.0);
  float dw = abs(w - uWavePos); dw = min(dw, 1.0 - dw);
  float wave = uWaveOn * exp(-dw * dw * 900.0) * step(0.08, r3) * (1.0 - band);
  float stand = max(stu, smoothstep(0.32 + r1 * 0.4, 0.42 + r1 * 0.4, ex));
  stand = max(stand, smoothstep(0.2, 0.7, wave));
  float clap = smoothstep(0.22 + r2 * 0.22, 0.3 + r2 * 0.22, ex) * (1.0 - smoothstep(0.66 + r3 * 0.2, 0.74 + r3 * 0.2, ex));
  float up = max(smoothstep(0.66 + r3 * 0.2, 0.74 + r3 * 0.2, ex), smoothstep(0.3, 0.8, wave));
  float cl = sin(t * (11.0 + r4 * 4.0) + r1 * 6.283);
  float pump = sin(t * (6.0 + r2 * 3.0) + r3 * 6.283);
  float fl = mix(mix(0.5, 0.1, stand), 1.3, clap);
  float flL = fl, flR = fl;
  float abC = mix(0.06, -0.2 + 0.14 * cl, clap);
  float upA = 2.8 + 0.2 * pump;
  flL = mix(flL, upA, up); flR = mix(flR, mix(upA, 2.5 + 0.45 * pump, step(0.55, r4)), up);
  float ab = mix(abC, 0.32 + 0.1 * pump, up);
  // students: arms out / pointing, occasional "hands up" defence
  float stuArm = stu * step(0.5, fract(r2 * 7.0 + floor(t * 0.4 + r1 * 3.0) * 0.37));
  flR = mix(flR, 2.2 + 0.4 * sin(t * 7.0 + r1 * 6.0), stuArm * (1.0 - up));
  // band: playing (arms forward, small bob)
  flL = mix(flL, 1.25 + 0.05 * sin(t * 9.0 + r1 * 6.0), band); flR = mix(flR, 1.25 + 0.05 * sin(t * 9.0 + r2 * 6.0), band);
  ab = mix(ab, -0.12, band);
  float sit = 1.0 - stand;
  float jump = stu * 0.09 * max(0.0, sin(t * 6.5 + r1 * 6.283)) * (0.4 + ex) + (1.0 - stu) * stand * up * 0.12 * max(0.0, sin(t * 8.0 + r1 * 6.283));
  vec3 q = p, m = n;
  if (aPart > 5.5) { q += vec3(0.0, 0.48 * sit, 0.48 * sit); }                 // shins hang from the knee
  else if (aPart < 1.5) { vec3 hip = vec3(0.0, 0.88, 0.0); float th = sit * 1.5708; q = fRX(q - hip, th) + hip; m = fRX(m, th); }
  else if (aPart > 3.5) {
    bool L = aPart < 4.5;
    vec3 sh = vec3(L ? 0.265 : -0.265, 1.40, 0.0);
    float f_ = L ? flL : flR, a_ = L ? ab : -ab;
    q = fRX(fRZ(q - sh, a_), f_) + sh; m = fRX(fRZ(m, a_), f_);
  }
  if (aPart > 1.5 && aPart < 5.5) { vec3 piv = vec3(0.0, 0.88, 0.0); float lean = 0.1 * stand * clap + 0.05 * sit + 0.08 * band * sin(t * 4.5 + r1 * 6.0); q = fRX(q - piv, -lean) + piv; m = fRX(m, -lean); }
  q += vec3(0.0, -0.46 * sit + jump, -0.38 * sit);
  p = q; n = m;
}
`;
const FAN_COLOR = /* glsl */`
  {
    float sd = iFan.x;
    float h1 = fract(sd * 13.7 + 0.21), h2 = fract(sd * 29.3 + 0.43), h3 = fract(sd * 41.9 + 0.67);
    vec3 shirt = vec3(0.5);
    #ifdef USE_INSTANCING_COLOR
      shirt = instanceColor.rgb;
    #endif
    vec3 skin = mix(vec3(0.80, 0.52, 0.38), vec3(0.16, 0.08, 0.045), h1 * h1 * 0.9 + 0.02);
    vec3 pants = h2 < 0.45 ? vec3(0.06, 0.09, 0.18) : h2 < 0.8 ? vec3(0.018) : vec3(0.22, 0.2, 0.17);
    vec3 hair = h3 < 0.55 ? mix(vec3(0.01), vec3(0.12, 0.06, 0.025), h3 * 1.6) : h3 < 0.75 ? vec3(0.45, 0.3, 0.12) : shirt * 0.9; // last: caps
    float s = aSlot;
    vColor = s < 0.5 ? pants : s < 1.5 ? shirt : s < 2.5 ? skin : s < 3.5 ? hair : shirt;
  }
`;

function fanGeometry() {
  const parts = [];
  const box = (w, h, d, x, y0, z, part, slot, drop, topSlot = -1, botSlot = -1) => {
    const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y0 + h / 2, z);
    const n = g.attributes.position.count;
    const sl = new Float32Array(n).fill(slot);
    if (topSlot >= 0) for (let i = 8; i < 12; i++) sl[i] = topSlot;
    if (botSlot >= 0) for (let i = 12; i < 16; i++) sl[i] = botSlot;
    if (drop) { const idx = g.index.array, keep = []; for (let f = 0; f < 6; f++) if (!drop.includes(f)) for (let k = 0; k < 6; k++) keep.push(idx[f * 6 + k]); g.setIndex(keep); }
    g.deleteAttribute('uv'); g.clearGroups();
    g.setAttribute('aPart', new THREE.Float32BufferAttribute(new Float32Array(n).fill(part), 1));
    g.setAttribute('aSlot', new THREE.Float32BufferAttribute(sl, 1));
    parts.push(g);
  };
  box(0.34, 0.5, 0.2, 0, 0.38, 0, 1, 0, [2]);                 // thighs (top hidden in the torso)
  box(0.42, 0.56, 0.24, 0, 0.86, 0, 2, 1, [3]);               // torso
  box(0.2, 0.24, 0.22, 0, 1.44, 0.0, 3, 2, [3], 3);           // head, top = hair / cap
  box(0.1, 0.58, 0.11, 0.265, 0.84, 0, 4, 4, [2], -1, 2);     // left arm, hand end skin
  box(0.1, 0.58, 0.11, -0.265, 0.84, 0, 5, 4, [2], -1, 2);    // right arm
  const g = mergeGeometries(parts, false);
  g.computeBoundingSphere();
  return g;
}

// rounded near version with the same parts / pivots / colour slots (thighs 1, torso 2, head 3, arms 4 L / 5 R)
function tagF(g, part, slot, slotFn = null) {
  g.deleteAttribute('uv'); g.clearGroups();
  const n = g.attributes.position.count, sl = new Float32Array(n);
  if (slotFn) { const nr = g.attributes.normal; for (let i = 0; i < n; i++) sl[i] = slotFn(nr.getX(i), nr.getY(i), nr.getZ(i)); } else sl.fill(slot);
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(new Float32Array(n).fill(part), 1));
  g.setAttribute('aSlot', new THREE.Float32BufferAttribute(sl, 1));
  return g;
}
function limbF(a, b, r0, r1, part, slot, seg = 7) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length();
  const g = new THREE.CylinderGeometry(r1, r0, L, seg, 1);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
  return tagF(g, part, slot);
}
function blobF(rx, ry, rz, x, y, z, part, slot, ws = 9, hs = 7, slotFn = null) {
  const g = new THREE.SphereGeometry(1, ws, hs); g.scale(rx, ry, rz); g.translate(x, y, z);
  return tagF(g, part, slot, slotFn);
}
function fanGeometryHi() {
  const P = [];
  for (const L of [1, -1]) P.push(limbF([0.095 * L, 0.88, 0], [0.1 * L, 0.4, 0.01], 0.088, 0.068, 1, 0));   // thighs
  for (const L of [1, -1]) { P.push(limbF([0.1 * L, 0.41, 0.01], [0.105 * L, 0.06, 0.0], 0.062, 0.05, 6, 0)); P.push(blobF(0.055, 0.04, 0.12, 0.105 * L, 0.045, 0.05, 6, 0, 7, 5)); } // shins + shoes
  P.push(blobF(0.19, 0.11, 0.12, 0, 0.88, 0, 1, 0, 9, 6));                                              // hips
  P.push(tagF(new THREE.CylinderGeometry(0.205, 0.17, 0.52, 10, 1).scale(1, 1, 0.62).translate(0, 1.14, 0), 2, 1)); // torso
  P.push(blobF(0.22, 0.085, 0.13, 0, 1.38, 0, 2, 1, 10, 6));                                           // shoulders
  P.push(limbF([0, 1.38, 0], [0, 1.47, 0.01], 0.05, 0.045, 3, 2, 6));                                     // neck
  const hs = (nx, ny, nz) => (ny > 0.32 || nz < -0.25 || (ny > 0.0 && nz < 0.15) ? 3 : 2);
  P.push(blobF(0.092, 0.118, 0.104, 0, 1.56, 0.0, 3, 2, 12, 9, hs));                                    // head (+z = face)
  P.push(blobF(0.016, 0.026, 0.012, 0, 1.55, 0.104, 3, 2, 5, 4));                                         // nose
  for (const L of [1, -1]) {
    const part = L > 0 ? 4 : 5, x = 0.24 * L;
    P.push(blobF(0.065, 0.07, 0.07, x, 1.37, 0, part, 4, 7, 5));
    P.push(limbF([x, 1.37, 0], [x * 1.04, 1.1, 0.0], 0.055, 0.047, part, 4));
    P.push(limbF([x * 1.04, 1.1, 0.0], [x * 1.06, 0.88, 0.02], 0.045, 0.038, part, 4));
    P.push(blobF(0.035, 0.06, 0.028, x * 1.06, 0.84, 0.02, part, 2, 6, 4));
  }
  const g = mergeGeometries(P, false); g.computeBoundingSphere(); return g;
}

/**
 * fans: flat array of [x, y, z, yaw, team] (team 0 home, 1 student, 2 away, 3 band); colours picked here.
 * Returns { mesh, U } where U holds the shader uniforms to animate (uHome, uAway, uWaveOn, uWavePos).
 */
export function buildFans(ctx, list, seed = 99) {
  let s = seed >>> 0; const r = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const U = { uTime: ctx.uniforms?.uTime || { value: 0 }, uHome: { value: 0.3 }, uAway: { value: 0.15 }, uWaveOn: { value: 0 }, uWavePos: { value: 0 } };
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.86, metalness: 0 });
  mat.customProgramCacheKey = () => 'mackey-fans-v3';
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + FAN_GLSL)
      .replace('#include <color_vertex>', '#include <color_vertex>\n' + FAN_COLOR)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n vec3 fP_ = position; fanPose(fP_, objectNormal);')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed = fP_;');
  };
  const pal = (arr) => arr.map(([h, w]) => [new THREE.Color(h), w]);
  const HOME = pal([['#121212', 0.32], ['#ececea', 0.16], ['#c9b37e', 0.17], ['#d2a52a', 0.09], ['#7d8083', 0.08], ['#3a3a3c', 0.07], ['#a8926a', 0.04], ['#2c3a55', 0.04], ['#5d7896', 0.03]]);
  const STU = pal([['#0e0e0e', 0.44], ['#e0ad16', 0.3], ['#c9b37e', 0.14], ['#efefed', 0.1], ['#5b5d60', 0.02]]);
  const AWAY = pal([['#a3121d', 0.62], ['#7e0f15', 0.12], ['#efefed', 0.18], ['#1a1a1a', 0.08]]);
  const BAND = pal([['#c99a1e', 0.55], ['#111111', 0.45]]);
  const pick = (P, x) => { for (const [c, w] of P) { if (x < w) return c; x -= w; } return P[0][0]; };
  const n = list.length / 5;
  // per-fan data, written into a near (rounded) or far (box) InstancedMesh by camera distance
  const D = new Float32Array(n * 8); // x, y, z, yaw, sc, r, g, b
  const F = new Float32Array(n * 4);
  for (let k = 0; k < n; k++) {
    const o = k * 5, x = list[o], y = list[o + 1], z = list[o + 2], yaw = list[o + 3], team = list[o + 4];
    const kid = r() < 0.04, sc = kid ? 0.76 : 0.9 + r() * 0.15;
    const cc = pick(team === 1 ? STU : team === 2 ? AWAY : team === 3 ? BAND : HOME, r());
    D.set([x, y, z, yaw, sc, cc.r, cc.g, cc.b], k * 8);
    F[k * 4] = r(); F[k * 4 + 1] = team; F[k * 4 + 2] = ((Math.atan2(z, x) / (Math.PI * 2)) + 1) % 1; F[k * 4 + 3] = 0;
  }
  const mk = (geo0, name, cap) => {
    const g = new THREE.BufferGeometry();
    g.index = geo0.index; for (const k in geo0.attributes) g.setAttribute(k, geo0.attributes[k]);
    const iFan = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iFan', iFan);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 6, 0), 60);
    const m = new THREE.InstancedMesh(g, mat, cap);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3).setUsage(THREE.DynamicDrawUsage);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false; m.castShadow = false; m.receiveShadow = true; m.name = name; m.count = 0;
    return { m, iFan };
  };
  const far = mk(fanGeometry(), 'mackeyFans', n), near = mk(fanGeometryHi(), 'mackeyFansNear', n);
  const mesh = far.m, meshNear = near.m;
  const NEAR2 = 24 * 24; let lx = 1e9, ly = 1e9, lz = 1e9;
  function sort(cx, cy, cz, force) {
    if (!force && (cx - lx) ** 2 + (cy - ly) ** 2 + (cz - lz) ** 2 < 2.25) return;
    lx = cx; ly = cy; lz = cz;
    let kn = 0, kf = 0;
    for (let k = 0; k < n; k++) {
      const o = k * 8, x = D[o], y = D[o + 1], z = D[o + 2];
      const isN = (x - cx) ** 2 + (y + 1 - cy) ** 2 + (z - cz) ** 2 < NEAR2, T = isN ? near : far, j = isN ? kn++ : kf++;
      const M = T.m.instanceMatrix.array, sc = D[o + 4], c = Math.cos(D[o + 3]) * sc, sn = Math.sin(D[o + 3]) * sc, m = j * 16;
      M[m] = c; M[m + 1] = 0; M[m + 2] = -sn; M[m + 3] = 0; M[m + 4] = 0; M[m + 5] = sc; M[m + 6] = 0; M[m + 7] = 0;
      M[m + 8] = sn; M[m + 9] = 0; M[m + 10] = c; M[m + 11] = 0; M[m + 12] = x; M[m + 13] = y; M[m + 14] = z; M[m + 15] = 1;
      const C = T.m.instanceColor.array; C[j * 3] = D[o + 5]; C[j * 3 + 1] = D[o + 6]; C[j * 3 + 2] = D[o + 7];
      T.iFan.array.set(F.subarray(k * 4, k * 4 + 4), j * 4);
    }
    for (const [T, c] of [[near, kn], [far, kf]]) { T.m.count = c; T.m.instanceMatrix.needsUpdate = true; T.m.instanceColor.needsUpdate = true; T.iFan.needsUpdate = true; }
  }
  sort(0, 1e6, 0, true);
  return { mesh, meshNear, sort, U, count: n, tris: n * 50 };
}
