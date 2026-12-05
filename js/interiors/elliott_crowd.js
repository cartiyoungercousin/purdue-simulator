// Elliott Hall of Music: the theatre seats and the seated audience / choir as cheap InstancedMeshes. People are a
// handful of boxes (about 38 triangles) posed and coloured in the vertex shader: subtle breathing, glances, applause
// between numbers; the choir sways in time and bows during the applause. Pattern follows landmarks/gameday.js.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const GLSL = /* glsl */`
attribute float aPart; attribute float aSlot; attribute vec2 iSeed;
uniform float uTime; uniform float uClap; uniform float uSing;
vec3 eRX(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x, v.y * c - v.z * s, v.y * s + v.z * c); }
vec3 eRY(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x * c + v.z * s, v.y, -v.x * s + v.z * c); }
vec3 eRZ(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x * c - v.y * s, v.x * s + v.y * c, v.z); }
void ePose(inout vec3 p, inout vec3 n) {
  float sd = iSeed.x, kind = iSeed.y;
  float r1 = fract(sd * 17.31 + 0.13), r2 = fract(sd * 53.71 + 0.37), r3 = fract(sd * 91.13 + 0.71), r4 = fract(sd * 7.77 + 0.53);
  float t = uTime;
  if (kind < 0.5) {
    float clap = uClap * step(0.1, r3) * smoothstep(0.0, 0.25 + r1 * 0.4, uClap);
    if (aPart > 2.5 && aPart < 4.5) {
      float L = aPart < 3.5 ? 1.0 : -1.0;
      vec3 sh = vec3(0.24 * L, 1.06, -0.05);
      float c = sin(t * (13.0 + r4 * 5.0) + r1 * 6.283);
      float pitch = -0.62 * clap;
      float yaw = -L * clap * (0.42 + 0.2 * c);
      p = eRY(eRX(p - sh, pitch), yaw) + sh; n = eRY(eRX(n, pitch), yaw);
    }
    if (aPart > 1.5 && aPart < 2.5) {
      vec3 nk = vec3(0.0, 1.12, -0.06);
      float look = step(0.86, fract(r2 * 7.0 + floor(t * 0.06 + r1 * 5.0) * 0.618)) * (r4 - 0.5) * 1.3 + 0.05 * sin(t * 0.37 + r1 * 6.0);
      float tilt = 0.05 * sin(t * 0.29 + r2 * 6.0) + (r3 - 0.5) * 0.14;
      p = eRZ(eRY(p - nk, look), tilt) + nk; n = eRZ(eRY(n, look), tilt);
    }
    if (aPart > 0.5) {
      vec3 hip = vec3(0.0, 0.5, -0.1);
      float lean = 0.025 * sin(t * (0.45 + r3 * 0.2) + r1 * 6.283) + (r2 - 0.5) * 0.1 + clap * 0.05;
      p = eRX(p - hip, lean) + hip; n = eRX(n, lean);
    }
  } else {
    float ph = t * 2.1;
    float sway = uSing * 0.04 * sin(ph + r1 * 0.5);
    if (aPart > 1.5 && aPart < 2.5) { vec3 nk = vec3(0.0, 1.48, 0.0); float nod = uSing * 0.05 * sin(ph * 2.0 + r3 * 1.5) - 0.06; p = eRX(p - nk, nod) + nk; n = eRX(n, nod); }
    float bow = smoothstep(0.35, 0.8, uClap) * (0.4 + r2 * 0.15);
    vec3 hip = vec3(0.0, 0.92, 0.0);
    if (aPart > 0.5) { p = eRX(p - hip, bow) + hip; n = eRX(n, bow); }
    p = eRZ(p, sway); n = eRZ(n, sway);
    p.y += uSing * 0.012 * sin(ph * 2.0 + r2);
  }
}
`;
const COLOR = /* glsl */`
  {
    float sd = iSeed.x, kind = iSeed.y;
    float r3 = fract(sd * 91.13 + 0.71), r4 = fract(sd * 7.77 + 0.53);
    float k1 = fract(sd * 3.91 + 0.21);
    vec3 skin = k1 < 0.24 ? vec3(0.78, 0.53, 0.41) : k1 < 0.46 ? vec3(0.64, 0.41, 0.29) : k1 < 0.62 ? vec3(0.47, 0.29, 0.19) : k1 < 0.78 ? vec3(0.27, 0.16, 0.1) : k1 < 0.88 ? vec3(0.14, 0.08, 0.05) : vec3(0.85, 0.6, 0.48);
    float h = fract(sd * 5.31 + 0.4);
    vec3 hair = h < 0.36 ? vec3(0.012, 0.009, 0.007) : h < 0.64 ? vec3(0.05, 0.026, 0.013) : h < 0.8 ? vec3(0.2, 0.11, 0.045) : h < 0.9 ? vec3(0.5, 0.37, 0.18) : vec3(0.55, 0.53, 0.5);
    vec3 pants = r3 < 0.45 ? vec3(0.06, 0.09, 0.16) : r3 < 0.75 ? vec3(0.02) : r3 < 0.88 ? vec3(0.28, 0.23, 0.17) : vec3(0.14);
    #ifdef USE_INSTANCING_COLOR
      vec3 shirt = instanceColor;
    #else
      vec3 shirt = vec3(0.3);
    #endif
    if (kind > 0.5) pants = kind < 1.5 ? vec3(0.012) : shirt;
    vec3 white = kind < 1.5 ? vec3(0.86) : shirt;
    float sl = aSlot; vec3 c_;
    if (sl < 0.5) c_ = pants;
    else if (sl < 1.5) c_ = shirt;
    else if (sl < 2.5) c_ = skin;
    else if (sl < 3.5) c_ = hair;
    else if (sl < 4.5) c_ = (kind > 0.5 || r4 < 0.88) ? shirt : skin;
    else if (sl < 5.5) c_ = vec3(0.015);
    else c_ = white;
    vColor = c_;
  }
`;

// BoxGeometry faces: 0 +x, 1 -x, 2 +y, 3 -y, 4 +z, 5 -z
function part(w, h, d, x, y, z, { p = 0, slot = 0, slots = null, faces = [0, 1, 2, 3, 4, 5], rx = 0 } = {}) {
  const g = new THREE.BoxGeometry(w, h, d); if (rx) g.rotateX(rx); g.translate(x, y, z);
  const n = g.attributes.position.count, sl = new Float32Array(n);
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) sl[f * 4 + k] = slots ? slots[f] : slot;
  const idx = g.index.array, keep = []; for (const f of faces) for (let k = 0; k < 6; k++) keep.push(idx[f * 6 + k]);
  g.setIndex(keep); g.deleteAttribute('uv');
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(new Float32Array(n).fill(p), 1));
  g.setAttribute('aSlot', new THREE.Float32BufferAttribute(sl, 1));
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(1), 3));
  return g;
}
const HEAD_SLOTS = [2, 2, 3, 2, 2, 3]; // top and back of the head = hair

// Seated person, local +z = facing the stage, origin on the tier floor under the seat (seat top at 0.45).
function seatedGeometry() {
  const P = [
    part(0.36, 0.14, 0.46, 0, 0.53, 0.11, { p: 0, slot: 0, faces: [2, 4] }),
    part(0.32, 0.5, 0.1, 0, 0.25, 0.33, { p: 0, slot: 0, faces: [4] }),
    part(0.42, 0.58, 0.24, 0, 0.81, -0.06, { p: 1, slot: 1, faces: [0, 1, 2, 4, 5] }),
    part(0.2, 0.24, 0.22, 0, 1.25, -0.04, { p: 2, slots: HEAD_SLOTS, faces: [0, 1, 2, 4, 5] }),
    part(0.1, 0.5, 0.11, 0.25, 0.84, 0.0, { p: 3, slot: 4, faces: [0, 2, 4], rx: -0.3 }),
    part(0.1, 0.5, 0.11, -0.25, 0.84, 0.0, { p: 4, slot: 4, faces: [1, 2, 4], rx: -0.3 }),
  ];
  const g = mergeGeometries(P, false); g.computeBoundingSphere(); return g;
}
// Standing chorister holding a black folder, origin at the feet.
function choirGeometry() {
  const P = [
    part(0.34, 0.86, 0.2, 0, 0.43, 0, { p: 0, slot: 0, faces: [0, 1, 4, 5] }),
    part(0.42, 0.6, 0.24, 0, 1.17, 0, { p: 1, slot: 1, faces: [0, 1, 2, 4, 5] }),
    part(0.13, 0.38, 0.01, 0, 1.24, 0.125, { p: 1, slot: 6, faces: [4] }),
    part(0.2, 0.24, 0.22, 0, 1.6, 0.0, { p: 2, slots: HEAD_SLOTS, faces: [0, 1, 2, 4, 5] }),
    part(0.1, 0.48, 0.11, 0.25, 1.2, 0.08, { p: 3, slot: 4, faces: [0, 2, 4], rx: -0.55 }),
    part(0.1, 0.48, 0.11, -0.25, 1.2, 0.08, { p: 4, slot: 4, faces: [1, 2, 4], rx: -0.55 }),
    part(0.34, 0.25, 0.02, 0, 1.12, 0.3, { p: 5, slot: 5, faces: [2, 4, 5], rx: -0.9 }),
  ];
  const g = mergeGeometries(P, false); g.computeBoundingSphere(); return g;
}
// Theatre seat: velvet back + cushion, walnut/gold arm standard. Origin on the tier floor, +z = front.
function seatGeometry() {
  const col = (g, c) => { const a = g.attributes.color; for (let i = 0; i < a.count; i++) a.setXYZ(i, c[0], c[1], c[2]); return g; };
  const VEL = [0.42, 0.06, 0.09], VELD = [0.22, 0.03, 0.05], ARM = [0.32, 0.2, 0.11];
  const back = part(0.5, 0.56, 0.08, 0, 0.72, -0.24, { faces: [2, 4, 5], rx: -0.12 });
  { const a = back.attributes.color; for (let i = 0; i < a.count; i++) { const f = Math.floor(i / 4); const c = f === 5 ? VELD : VEL; a.setXYZ(i, c[0], c[1], c[2]); } }
  const P = [back, col(part(0.48, 0.1, 0.44, 0, 0.42, 0.0, { faces: [2, 4] }), VEL), col(part(0.05, 0.62, 0.5, 0.26, 0.31, -0.04, { faces: [0, 1, 2] }), ARM)];
  const g = mergeGeometries(P, false); g.computeBoundingSphere(); return g;
}

// ---- detailed (near) versions: same part ids / colour slots / pivots as the box people, rounded forms
function tag(g, p, slot, slotFn = null) {
  if (!g.index) g = mergeGeometries([g]);
  g.deleteAttribute('uv');
  const n = g.attributes.position.count, sl = new Float32Array(n);
  if (slotFn) { const pos = g.attributes.position, nr = g.attributes.normal; for (let i = 0; i < n; i++) sl[i] = slotFn(pos.getX(i), pos.getY(i), pos.getZ(i), nr.getX(i), nr.getY(i), nr.getZ(i)); }
  else sl.fill(slot);
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(new Float32Array(n).fill(p), 1));
  g.setAttribute('aSlot', new THREE.Float32BufferAttribute(sl, 1));
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(1), 3));
  return g;
}
// limb: tapered cylinder from point a to point b
function limb(a, b, r0, r1, p, slot, seg = 7) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length();
  const g = new THREE.CylinderGeometry(r1, r0, L, seg, 1, false);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
  return tag(g, p, slot);
}
function blob(rx, ry, rz, x, y, z, p, slot, ws = 9, hs = 7, slotFn = null) {
  const g = new THREE.SphereGeometry(1, ws, hs); g.scale(rx, ry, rz); g.translate(x, y, z);
  return tag(g, p, slot, slotFn ? (px, py, pz, nx, ny, nz) => slotFn(nx, ny, nz) : null);
}
// head: skin face, hair on top / back / sides-back (face is +z)
const headSlot = (nx, ny, nz) => (ny > 0.32 || nz < -0.25 || (ny > 0.0 && nz < 0.15) ? 3 : 2);
function headParts(y, z, p = 2) {
  return [
    blob(0.092, 0.118, 0.104, 0, y, z, p, 2, 12, 9, headSlot),
    blob(0.016, 0.026, 0.012, 0.0, y - 0.01, z + 0.104, p, 2, 5, 4),          // nose
    blob(0.016, 0.028, 0.02, 0.091, y - 0.005, z, p, 2, 5, 4), blob(0.016, 0.028, 0.02, -0.091, y - 0.005, z, p, 2, 5, 4), // ears
    limb([0, y - 0.17, z - 0.02], [0, y - 0.08, z - 0.01], 0.05, 0.045, p, 2, 6),   // neck
  ];
}
// seated audience member, +z faces the stage, seat top 0.45 (matches seatedGeometry pivots)
function seatedGeometryHi() {
  const P = [];
  for (const L of [1, -1]) {
    const x = 0.1 * L;
    P.push(limb([x, 0.52, -0.12], [x * 1.05, 0.5, 0.3], 0.085, 0.07, 0, 0));          // thigh
    P.push(limb([x * 1.05, 0.5, 0.3], [x * 1.1, 0.08, 0.36], 0.062, 0.05, 0, 0));      // shin
    P.push(blob(0.055, 0.04, 0.12, x * 1.1, 0.045, 0.42, 0, 5, 7, 5));                 // shoe
  }
  P.push(blob(0.19, 0.12, 0.13, 0, 0.56, -0.1, 0, 0, 9, 6));                            // seat / hips
  P.push(tag(new THREE.CylinderGeometry(0.205, 0.17, 0.5, 10, 1).scale(1, 1, 0.62).translate(0, 0.83, -0.07), 1, 1)); // torso
  P.push(blob(0.215, 0.085, 0.13, 0, 1.06, -0.07, 1, 1, 10, 6));                        // shoulders
  P.push(...headParts(1.25, -0.04));
  for (const L of [1, -1]) {
    const p = L > 0 ? 3 : 4, sx = 0.215 * L;
    P.push(blob(0.065, 0.07, 0.07, sx, 1.03, -0.06, p, 4, 7, 5));                       // deltoid
    P.push(limb([sx, 1.03, -0.06], [sx * 1.05, 0.79, 0.02], 0.055, 0.047, p, 4));       // upper arm
    P.push(limb([sx * 1.05, 0.79, 0.02], [0.12 * L, 0.63, 0.24], 0.045, 0.038, p, 4));  // forearm
    P.push(blob(0.04, 0.026, 0.06, 0.11 * L, 0.61, 0.28, p, 2, 6, 4));                  // hand
  }
  const g = mergeGeometries(P, false); g.computeBoundingSphere(); return g;
}
// standing chorister with folder (matches choirGeometry pivots: hip 0.92, neck 1.48)
function choirGeometryHi() {
  const P = [];
  for (const L of [1, -1]) {
    const x = 0.095 * L;
    P.push(limb([x, 0.92, 0], [x, 0.48, 0.01], 0.085, 0.065, 0, 0));
    P.push(limb([x, 0.48, 0.01], [x, 0.07, 0], 0.062, 0.05, 0, 0));
    P.push(blob(0.055, 0.04, 0.12, x, 0.04, 0.05, 0, 5, 7, 5));
  }
  P.push(blob(0.19, 0.11, 0.12, 0, 0.92, 0, 0, 0, 9, 6));
  P.push(tag(new THREE.CylinderGeometry(0.205, 0.17, 0.56, 10, 1).scale(1, 1, 0.62).translate(0, 1.17, 0), 1, 1));
  P.push(tag(new THREE.PlaneGeometry(0.12, 0.36).translate(0, 1.22, 0.128), 1, 6));     // shirt front / bib
  P.push(blob(0.215, 0.085, 0.13, 0, 1.42, 0, 1, 1, 10, 6));
  P.push(...headParts(1.6, 0.0));
  for (const L of [1, -1]) {
    const p = L > 0 ? 3 : 4, sx = 0.215 * L;
    P.push(limb([sx, 1.4, 0], [sx * 1.04, 1.13, 0.06], 0.055, 0.047, p, 4));
    P.push(limb([sx * 1.04, 1.13, 0.06], [0.13 * L, 1.1, 0.3], 0.045, 0.038, p, 4));
    P.push(blob(0.04, 0.026, 0.06, 0.12 * L, 1.1, 0.33, p, 2, 6, 4));
  }
  P.push(tag(new THREE.BoxGeometry(0.34, 0.25, 0.02).rotateX(-0.9).translate(0, 1.12, 0.3), 5, 5)); // folder
  const g = mergeGeometries(P, false); g.computeBoundingSphere(); return g;
}

function writeMatrix(M, k, x, y, z, yaw, s) {
  const c = Math.cos(yaw) * s, sn = Math.sin(yaw) * s, m = k * 16;
  M[m] = c; M[m + 1] = 0; M[m + 2] = -sn; M[m + 3] = 0; M[m + 4] = 0; M[m + 5] = s; M[m + 6] = 0; M[m + 7] = 0;
  M[m + 8] = sn; M[m + 9] = 0; M[m + 10] = c; M[m + 11] = 0; M[m + 12] = x; M[m + 13] = y; M[m + 14] = z; M[m + 15] = 1;
}

/**
 * seats: flat [x, y, z, yaw, ...]; people: [{x,y,z,yaw,col:[r,g,b],kind,seed,s}] (kind 0 seated, 1 choir tux, 2 choir dress)
 * Returns { meshes, U } where U holds the animation uniforms (uClap, uSing).
 */
export function buildCrowd(ctx, seats, people) {
  const U = { uTime: ctx.uniforms?.uTime || { value: 0 }, uClap: { value: 0 }, uSing: { value: 1 } };
  const meshes = [];
  // seats
  {
    const n = seats.length / 4;
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 });
    mat.name = 'elliottSeats';
    const mesh = new THREE.InstancedMesh(seatGeometry(), mat, n);
    const M = mesh.instanceMatrix.array;
    for (let k = 0; k < n; k++) writeMatrix(M, k, seats[k * 4], seats[k * 4 + 1], seats[k * 4 + 2], seats[k * 4 + 3], 1);
    mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.name = 'elliottSeats';
    meshes.push(mesh);
  }
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0 });
  mat.name = 'elliottCrowd';
  mat.customProgramCacheKey = () => 'elliott-crowd-v2';
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + GLSL)
      .replace('#include <color_vertex>', COLOR)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n vec3 eP_ = position; ePose(eP_, objectNormal);')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed = eP_;');
  };
  // near (rounded) + far (boxes) mesh per group; re-sorted by camera distance when the camera moves
  const groups = [];
  const mkMesh = (geo, n, name) => {
    const mesh = new THREE.InstancedMesh(new THREE.BufferGeometry(), mat, n);
    const g = new THREE.BufferGeometry(); g.index = geo.index; for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]);
    const sd = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iSeed', sd); g.boundingSphere = geo.boundingSphere;
    mesh.geometry = g; mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.name = name; mesh.count = 0;
    meshes.push(mesh);
    return { mesh, sd };
  };
  for (const [lo, hi, list] of [[seatedGeometry(), seatedGeometryHi(), people.filter((p) => !p.kind)], [choirGeometry(), choirGeometryHi(), people.filter((p) => p.kind)]]) {
    const n = list.length; if (!n) continue;
    groups.push({ list, near: mkMesh(hi, n, 'elliottPeopleNear'), far: mkMesh(lo, n, 'elliottPeople') });
  }
  const NEAR = 22, NEAR2 = NEAR * NEAR;
  let lx = 1e9, ly = 1e9, lz = 1e9;
  function sort(cx, cy, cz, force) {
    if (!force && (cx - lx) ** 2 + (cy - ly) ** 2 + (cz - lz) ** 2 < 2.25) return;
    lx = cx; ly = cy; lz = cz;
    for (const G of groups) {
      let kn = 0, kf = 0;
      const Mn = G.near.mesh.instanceMatrix.array, Mf = G.far.mesh.instanceMatrix.array;
      const Cn = G.near.mesh.instanceColor.array, Cf = G.far.mesh.instanceColor.array, Sn = G.near.sd.array, Sf = G.far.sd.array;
      for (const p of G.list) {
        const d2 = (p.x - cx) ** 2 + (p.y + 1 - cy) ** 2 + (p.z - cz) ** 2;
        const nr = d2 < NEAR2, k = nr ? kn++ : kf++, M = nr ? Mn : Mf, C = nr ? Cn : Cf, S = nr ? Sn : Sf;
        writeMatrix(M, k, p.x, p.y, p.z, p.yaw, p.s || 1);
        C[k * 3] = p.col[0]; C[k * 3 + 1] = p.col[1]; C[k * 3 + 2] = p.col[2];
        S[k * 2] = p.seed; S[k * 2 + 1] = p.kind || 0;
      }
      for (const [T, c] of [[G.near, kn], [G.far, kf]]) {
        T.mesh.count = c; T.mesh.instanceMatrix.needsUpdate = true; T.mesh.instanceColor.needsUpdate = true; T.sd.needsUpdate = true;
      }
    }
  }
  sort(0, 1e6, 0, true);
  return { meshes, U, sort };
}
