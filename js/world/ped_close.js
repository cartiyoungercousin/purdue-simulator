// Close-range pedestrian for the crowd (js/world/life.js): drawn only for the handful of people within a few metres
// of the camera (conversation partners, people you walk past). Same rig parts / colour categories / attributes as
// pedestrianGeometry() in js/core/character.js, so the crowd shader animates and colours it identically, but built
// at several times the resolution with rounded shoulders, a sculpted head (ears, nose, brows, eyes, lips, hairline),
// a shaped backpack with pocket and straps, hands with thumbs and smooth normals everywhere (~9k triangles).
//   aPart: 0 pelvis, 1 torso, 2 head, 3 thighL, 4 shinL, 5 thighR, 6 shinR, 7 upper armL, 8 forearmL, 9 upper armR,
//          10 forearmR, 11 phone, 12 umbrella, 13 frisbee, 14 long hair, 15 backpack, 16 cap, 17 bun, 18 football
//   aCat:  0 skin, 1 top, 2 pants, 3 shoes, 4 pack, 5 hair, 6 fixed colour, 7 umbrella, 8 lower leg, 9 frisbee,
//          10 forearm, 11 chest panel (aUv), 12 cap, 13 football
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PED_PIVOTS } from '../core/character.js';

const PI = Math.PI, TAU = 2 * PI;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const gauss = (d, s) => Math.exp(-(d / s) * (d / s));
const sexp = (t, p) => (t < 0 ? -1 : 1) * Math.pow(Math.abs(t), 2 / p);

// ring-stack surface: pt(ring, phi, out) ; indexed, smooth normals, seam + pole normals welded
function loft0(rings, seg, pt, closedRing = true) {
  const nr = rings.length, cols = seg + 1;
  const pos = new Float32Array(nr * cols * 3), o = [0, 0, 0];
  for (let i = 0; i < nr; i++) for (let j = 0; j <= seg; j++) {
    pt(rings[i], (j / seg) * TAU, o);
    const k = (i * cols + j) * 3; pos[k] = o[0]; pos[k + 1] = o[1]; pos[k + 2] = o[2];
  }
  const idx = [];
  for (let i = 0; i < nr - 1; i++) for (let j = 0; j < seg; j++) { const a = i * cols + j, b = a + cols; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // make normals point away from the ring centre (rings may be listed either way up)
  const N = g.attributes.normal.array;
  let dot = 0;
  const mi = Math.floor(nr / 2);
  let cx = 0, cy = 0, cz = 0;
  for (let j = 0; j < seg; j++) { const k = (mi * cols + j) * 3; cx += pos[k]; cy += pos[k + 1]; cz += pos[k + 2]; }
  cx /= seg; cy /= seg; cz /= seg;
  for (let j = 0; j < seg; j++) { const k = (mi * cols + j) * 3; dot += (pos[k] - cx) * N[k] + (pos[k + 1] - cy) * N[k + 1] + (pos[k + 2] - cz) * N[k + 2]; }
  if (dot < 0) { for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; } g.setIndex(idx); g.computeVertexNormals(); }
  const M = g.attributes.normal.array;
  for (let i = 0; i < nr; i++) {
    if (closedRing) { const a = i * cols * 3, b = (i * cols + seg) * 3; for (let q = 0; q < 3; q++) { const m = (M[a + q] + M[b + q]) / 2; M[a + q] = M[b + q] = m; } }
    if (i === 0 || i === nr - 1) {
      const k0 = i * cols * 3; let r = 0;
      for (let j = 1; j <= seg; j++) { const k = (i * cols + j) * 3; r = Math.max(r, Math.abs(pos[k] - pos[k0]) + Math.abs(pos[k + 1] - pos[k0 + 1]) + Math.abs(pos[k + 2] - pos[k0 + 2])); }
      if (r < 1e-5) { let sx = 0, sy = 0, sz = 0; for (let j = 0; j <= seg; j++) { const k = (i * cols + j) * 3; sx += M[k]; sy += M[k + 1]; sz += M[k + 2]; } const l = Math.hypot(sx, sy, sz) || 1; for (let j = 0; j <= seg; j++) { const k = (i * cols + j) * 3; M[k] = sx / l; M[k + 1] = sy / l; M[k + 2] = sz / l; } }
    }
  }
  for (let i = 0; i < M.length; i += 3) { const l = Math.hypot(M[i], M[i + 1], M[i + 2]) || 1; M[i] /= l; M[i + 1] /= l; M[i + 2] /= l; }
  return g;
}
function catmull(p0, p1, p2, p3, t) { const t2 = t * t, t3 = t2 * t; return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3); }
function resample0(keys, sub) {
  const out = [], n = keys.length, f = Object.keys(keys[0]);
  for (let i = 0; i < n - 1; i++) for (let s = 0; s < sub; s++) {
    const o = {}; for (const k of f) o[k] = catmull(keys[Math.max(0, i - 1)][k], keys[i][k], keys[i + 1][k], keys[Math.min(n - 1, i + 2)][k], s / sub); out.push(o);
  }
  out.push({ ...keys[n - 1] });
  return out;
}
// ring {y, rx, rz (front), rb (back), cx, cz, p}
const ringY = (r, phi, o) => {
  const s = Math.sin(phi), c = Math.cos(phi), p = r.p || 2;
  o[0] = (r.cx || 0) + Math.max(0, r.rx) * sexp(s, p); o[1] = r.y; o[2] = (r.cz || 0) + Math.max(0, c >= 0 ? r.rz : (r.rb ?? r.rz)) * sexp(c, p);
};
const tubeY0 = (keys, seg, defs = {}, sub = 3) => loft0(resample0(keys.map((k) => ({ cx: 0, cz: 0, p: 2, rb: k.rz, ...defs, ...k })), sub), seg, ringY);
const ellip0 = (cx, cy, cz, rx, ry, rz, ws = 16, hs = 12) => new THREE.SphereGeometry(1, ws, hs).scale(rx, ry, rz).translate(cx, cy, cz);

// neutral head (same proportions as the crowd head: centre y = headY + 0.08, radii 0.079 / 0.116 / 0.097)
const HY = PED_PIVOTS.headY, HC = [0, HY + 0.08, 0.012], HR = [0.079, 0.116, 0.097];
function headPt(th, ph, off, o) {
  const st = Math.sin(th), ct = Math.cos(th);
  const dx = st * Math.sin(ph), dy = ct, dz = st * Math.cos(ph), aph = Math.abs(ph);
  let x = dx * (HR[0] + off), y = dy * (HR[1] + off), z = dz * (HR[2] + off);
  const front = smooth(-0.2, 0.6, dz), low = smooth(0.0, 0.95, -dy);
  x *= 1 - 0.19 * Math.pow(low, 1.6) - 0.2 * Math.pow(low, 3.2) * front;
  x *= 1 - 0.045 * gauss(dy - 0.28, 0.16) * gauss(aph - 1.15, 0.35);
  if (dz < 0) { z *= 1 + 0.1 * smooth(-0.55, 0.35, dy); z *= 1 - 0.55 * Math.pow(low, 1.4); }
  else {
    z *= 1 - 0.1 * low; z *= 1 - 0.07 * smooth(0.6, 1, dz) * (1 - low);
    z += 0.011 * gauss(dy + 0.86, 0.13) * dz * dz * dz;                         // chin
    z += 0.005 * gauss(dy - 0.19, 0.07) * smooth(0.55, 0.9, dz);                // brow
    z -= 0.006 * gauss(dy - 0.07, 0.07) * gauss(Math.abs(dx) - 0.36, 0.13) * front; // eye sockets
    x *= 1 + 0.03 * gauss(dy + 0.25, 0.15) * gauss(Math.abs(dx) - 0.6, 0.2);     // cheekbones
  }
  o[0] = HC[0] + x; o[1] = HC[1] + y; o[2] = HC[2] + z;
  return o;
}
function headShell0(thMaxFn, off, seg = 32, rows = 18) {
  const rings = []; for (let i = 0; i <= rows; i++) rings.push({ t: i / rows });
  return loft0(rings, seg, (r, phi, o) => { const ph = phi > PI ? phi - TAU : phi; headPt(r.t * thMaxFn(ph), ph, off(r.t, ph), o); });
}

// q scales the tessellation: the same sculpted person serves every distance (1 = ~20k triangles). Every level keeps the
// same silhouette and proportions, so people don't change shape as you walk up to them.
export function pedestrianGeometryClose(q = 1) {
  const S = (n, min) => Math.max(min, Math.round(n * q)), sq = (n) => Math.max(1, Math.round(n * Math.min(1, q * 1.3)));
  const loft = (rings, seg, pt, c) => loft0(rings, S(seg, 5), pt, c);
  const resample = (keys, sub) => resample0(keys, sq(sub));
  const tubeY = (keys, seg, defs, sub = 3) => tubeY0(keys, S(seg, 5), defs, sq(sub));
  const ellip = (cx, cy, cz, rx, ry, rz, ws = 16, hs = 12) => ellip0(cx, cy, cz, rx, ry, rz, S(ws, 5), S(hs, 3));
  const sag = q >= 0.9 ? 0 : Math.min(0.011, 0.0022 / q);          // hair / cap lift, so coarse facets never dip under the scalp
  const headShell = (f, off, seg = 32, rows = 18) => headShell0(f, off ? (t, ph) => { const v = off(t, ph); return v ? v + sag * (1 - 0.6 * t) : 0; } : off, S(seg, 8), S(rows, 4));
  const fine = q >= 0.36, mid = q >= 0.2;                              // face details / hands only where they can be seen
  const parts = [];
  const add = (g, part, cat, det = 0, col = null) => {
    if (!g.index) { const n0 = g.attributes.position.count, a = new Uint32Array(n0); for (let i = 0; i < n0; i++) a[i] = i; g.setIndex(new THREE.BufferAttribute(a, 1)); }
    if (!g.attributes.normal) g.computeVertexNormals();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'color' && k !== 'aUv') g.deleteAttribute(k);
    const n = g.attributes.position.count;
    if (!g.attributes.color || col) { const c = new Float32Array(n * 3); for (let i = 0; i < n; i++) { c[3 * i] = col ? col[0] : 1; c[3 * i + 1] = col ? col[1] : 1; c[3 * i + 2] = col ? col[2] : 1; } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); }
    if (!g.attributes.aUv) g.setAttribute('aUv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    g.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(n).fill(part), 1));
    g.setAttribute('aCat', new THREE.BufferAttribute(new Float32Array(n).fill(cat), 1));
    g.setAttribute('aDet', new THREE.BufferAttribute(new Float32Array(n).fill(det), 1));
    parts.push(g);
  };
  const P = [0, 0, 0];
  // ---- head, face, ears, hair
  add(headShell(() => PI, () => 0, 36, 22), 2, 0);
  // hairline: covers the crown, comes down to the brow at the front and the nape at the back
  {
    // hair: full on top, swept to one side at the front, tapered at the temples and nape; strands in the vertex colours
    const strand = (ph) => 0.5 * Math.sin(ph * 9 + 0.6) + 0.3 * Math.sin(ph * 17 + 2.1) + 0.2 * Math.sin(ph * 29);
    const hair = headShell((ph) => PI * (0.485 - 0.165 * Math.cos(ph) + 0.075 * gauss(Math.abs(ph) - 1.4, 0.3) + (Math.cos(ph) > 0 ? 0.03 * Math.sin(ph * 1.0 + 0.5) : 0) + (fine ? 0.013 * strand(ph) : 0)),
      (t, ph) => (0.017 + 0.006 * Math.cos(ph)) * Math.pow(1 - t * t, 0.7) + 0.004 + 0.003 * Math.max(0, -Math.cos(ph)) + (fine ? 0.0022 * strand(ph) * Math.sin(PI * Math.min(1, t * 1.1)) : 0), 44, 12);
    const pp = hair.attributes.position, c = new Float32Array(pp.count * 3);
    for (let i = 0; i < pp.count; i++) { const ph = Math.atan2(pp.getX(i), pp.getZ(i) - HC[2]), v = 1 + 0.26 * strand(ph) + 0.35 * clamp((pp.getY(i) - HC[1] - 0.06) / 0.07, 0, 1); c[3 * i] = c[3 * i + 1] = c[3 * i + 2] = v; }
    hair.setAttribute('color', new THREE.BufferAttribute(c, 3));
    add(hair, 2, 5);
  }
  if (mid) for (const s of [-1, 1]) {
    // eyes: white, iris, upper lid line
    headPt(Math.acos(0.07), s * 0.36, -0.006, P);
    add(ellip(P[0], P[1], P[2] - 0.001, 0.0145, 0.0088, 0.0072, 12, 8), 2, 6, 1, [0.86, 0.84, 0.8]);
    if (fine) add(ellip(P[0] - s * 0.001, P[1], P[2] + 0.0045, 0.0066, 0.0072, 0.0035, 10, 6), 2, 6, 1, [0.12, 0.08, 0.06]);
    if (fine) add(ellip(P[0], P[1] + 0.0092, P[2] + 0.0012, 0.0152, 0.0024, 0.0062, 10, 4), 2, 0, 1, [0.82, 0.8, 0.8]);
    // brows
    headPt(Math.acos(0.2), s * 0.37, 0.002, P);
    add(ellip(0, 0, 0, 0.0165, 0.0038, 0.005, 10, 4).rotateZ(-s * 0.12).translate(P[0], P[1], P[2]), 2, 5, 1);
    // ears
    headPt(Math.acos(-0.02), s * 1.55, -0.01, P);
    const ear = ellip(0, 0, 0, 0.011, 0.029, 0.019, 12, 10); ear.rotateY(s * 0.35); ear.translate(P[0] + s * 0.006, P[1], P[2] - 0.006);
    add(ear, 2, 0);
  }
  // nose: bridge + tip + nostril wings
  headPt(Math.acos(-0.08), 0, -0.004, P);
  if (mid) add(ellip(0, P[1] + 0.004, P[2] + 0.004, 0.0085, 0.024, 0.012, 12, 10).rotateX(0), 2, 0);
  headPt(Math.acos(-0.24), 0, 0, P);
  if (mid) add(ellip(0, P[1] + 0.004, P[2] + 0.011, 0.012, 0.011, 0.011, 12, 10), 2, 0);
  if (fine) for (const s of [-1, 1]) add(ellip(s * 0.0105, P[1] + 0.001, P[2] + 0.004, 0.0065, 0.0065, 0.007, 8, 6), 2, 0, 1);
  // lips
  headPt(Math.acos(-0.47), 0, -0.002, P);
  if (fine) add(ellip(0, P[1] + 0.003, P[2] + 0.001, 0.0195, 0.0052, 0.007, 14, 6), 2, 0, 1, [0.8, 0.58, 0.56]);
  if (mid) add(ellip(0, P[1] - 0.006, P[2] + 0.0005, 0.017, 0.0058, 0.0072, 14, 6), 2, 0, 1, [0.84, 0.64, 0.6]);
  // long hair (back, shoulders), bun, backwards cap
  add(tubeY([{ y: 1.47, rx: 0.06, rz: 0.03 }, { y: 1.52, rx: 0.088, rz: 0.055 }, { y: 1.62, rx: 0.096, rz: 0.075 }, { y: 1.7, rx: 0.088, rz: 0.075 }, { y: 1.735, rx: 0.0, rz: 0.0 }], 24, { cz: -0.035, p: 2.2 }), 14, 5);
  { headPt(0.3 * PI, PI, 0.08, P); add(ellip(0, HY + P[1] - HY + 0.02, P[2] - 0.02, 0.045, 0.042, 0.045, 14, 10), 17, 5); }
  add(headShell(() => PI * 0.42, (t) => 0.014 - 0.002 * t, 32, 8), 16, 12);
  { headPt(0.47 * PI, PI, 0.012, P); add(ellip(0, 0, 0, 0.078, 0.008, 0.062, 18, 4).rotateX(-0.25).translate(0, P[1] - 0.004, P[2] - 0.045), 16, 12); }

  // ---- neck, torso (rounded shoulders that slope into the neck), collar, chest panel
  add(tubeY([{ y: 1.4, rx: 0.06, rz: 0.06 }, { y: 1.5, rx: 0.054, rz: 0.056 }, { y: 1.62, rx: 0.05, rz: 0.05 }], 20, {}, 2), 1, 0);
  const TORSO = [
    { y: 0.895, rx: 0.158, rz: 0.112, rb: 0.11, p: 2.1 }, { y: 0.95, rx: 0.156, rz: 0.112, rb: 0.11, p: 2.1 }, { y: 1.06, rx: 0.146, rz: 0.11, rb: 0.104, p: 2.05 },
    { y: 1.2, rx: 0.155, rz: 0.118, rb: 0.106, p: 2.05 }, { y: 1.31, rx: 0.165, rz: 0.12, rb: 0.107, p: 2.05 }, { y: 1.38, rx: 0.168, rz: 0.11, rb: 0.102, p: 2.0 },
    { y: 1.425, rx: 0.158, rz: 0.094, rb: 0.09, p: 2.0 }, { y: 1.455, rx: 0.13, rz: 0.084, rb: 0.084, p: 2.0 }, { y: 1.474, rx: 0.085, rz: 0.07, rb: 0.072, p: 2 }, { y: 1.482, rx: 0.06, rz: 0.062, rb: 0.064, p: 2 },
  ];
  if (q < 0.9) for (const r of TORSO) if (r.y < 1.0) { r.rx *= 1.06; r.rz *= 1.08; r.rb *= 1.08; }   // coarse hems must still clear the trousers
  const torso = loft(resample(TORSO, 3), 40, ringY);
  { const pos = torso.attributes.position, c = new Float32Array(pos.count * 3); for (let i = 0; i < pos.count; i++) { const v = pos.getY(i) < 0.95 ? 0.84 : 1; c[3 * i] = c[3 * i + 1] = c[3 * i + 2] = v; } torso.setAttribute('color', new THREE.BufferAttribute(c, 3)); }
  add(torso, 1, 1);
  // crew collar rib
  if (fine) add(new THREE.TorusGeometry(0.062, 0.008, S(6, 4), S(28, 10)).rotateX(PI / 2).scale(1, 1, 1.02).translate(0, 1.478, 0.004), 1, 1, 1, [0.9, 0.9, 0.9]);
  // chest panel for Greek letters: a patch on the torso front, aUv 0..1 (u across phi -0.75..0.75, v up 1.2..1.33)
  {
    const nu = S(12, 5), nv = S(3, 1), pos = [], uv = [], idx = [];
    const T = resample(TORSO, 3);
    const surf = (y, phi, o) => { let i = 0; while (i < T.length - 2 && T[i + 1].y < y) i++; const a = T[i], b = T[i + 1], t = clamp((y - a.y) / ((b.y - a.y) || 1), 0, 1); const r = {}; for (const k of ['rx', 'rz', 'rb', 'p']) r[k] = a[k] + (b[k] - a[k]) * t; r.y = y; ringY(r, phi, o); };
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = i / nu, v = j / nv, y = 1.2 + 0.13 * v, phi = (u - 0.5) * 1.5;
      surf(y, phi, P); const l = Math.hypot(P[0], P[2]) || 1;
      pos.push(P[0] + P[0] / l * 0.004, y, P[2] + P[2] / l * 0.004); uv.push(u, v);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + nu + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aUv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    add(g, 1, 11);
  }
  // ---- pelvis + legs
  add(tubeY([{ y: 0.79, rx: 0.0, rz: 0.0 }, { y: 0.82, rx: 0.12, rz: 0.085 }, { y: 0.86, rx: 0.148, rz: 0.1 }, { y: 0.92, rx: 0.142, rz: 0.097 }, { y: 1.0, rx: 0.132, rz: 0.091 }], 32, { p: 2.1 }, 3), 0, 2);
  for (const s of [1, -1]) {
    const L = s > 0, cx = s * PED_PIVOTS.hipX;
    add(tubeY([{ y: 0.5, rx: 0.058, rz: 0.061 }, { y: 0.6, rx: 0.065, rz: 0.069 }, { y: 0.72, rx: 0.072, rz: 0.077 }, { y: 0.85, rx: 0.079, rz: 0.083 }, { y: 0.93, rx: 0.06, rz: 0.066 }, { y: 0.955, rx: 0.03, rz: 0.035 }], 20, { cx }), L ? 3 : 5, 2);
    add(tubeY([{ y: 0.09, rx: 0.042, rz: 0.046 }, { y: 0.13, rx: 0.05, rz: 0.054 }, { y: 0.26, rx: 0.052, rz: 0.057 }, { y: 0.38, rx: 0.057, rz: 0.064 }, { y: 0.5, rx: 0.059, rz: 0.062 }, { y: 0.55, rx: 0.058, rz: 0.06 }], 20, { cx }), L ? 4 : 6, 8);
    // shoe: rounded toe box, heel counter, sole
    const shoeRings = resample([{ z: -0.09, w: 0.0, yb: 0.03, yt: 0.075 }, { z: -0.075, w: 0.036, yb: 0.016, yt: 0.105 }, { z: -0.02, w: 0.044, yb: 0.016, yt: 0.112 }, { z: 0.06, w: 0.047, yb: 0.016, yt: 0.085 }, { z: 0.15, w: 0.046, yb: 0.016, yt: 0.062 }, { z: 0.198, w: 0.026, yb: 0.02, yt: 0.05 }, { z: 0.212, w: 0.0, yb: 0.03, yt: 0.04 }], 2);
    const shoe = (r, ph, o) => { const sn = Math.sin(ph), cs = Math.cos(ph), h = (r.yt - r.yb) / 2; o[0] = cx + r.w * sexp(sn, 2.5); o[1] = r.yb + h + h * sexp(cs, 2.5); o[2] = r.z; };
    add(loft(shoeRings, 18, shoe), L ? 4 : 6, 3);
    const sole = resample([{ z: -0.094, w: 0, yb: 0.0, yt: 0.022 }, { z: -0.078, w: 0.045, yb: 0.0, yt: 0.024 }, { z: 0.05, w: 0.05, yb: 0.0, yt: 0.024 }, { z: 0.16, w: 0.049, yb: 0.002, yt: 0.026 }, { z: 0.215, w: 0.0, yb: 0.016, yt: 0.03 }], 2);
    add(loft(sole, 16, (r, ph, o) => { const sn = Math.sin(ph), cs = Math.cos(ph), h = (r.yt - r.yb) / 2; o[0] = cx + r.w * sexp(sn, 4); o[1] = r.yb + h + h * sexp(cs, 4); o[2] = r.z; }), L ? 4 : 6, 6, 0, [0.92, 0.91, 0.88]);
    // arms: deltoid cap, upper arm, forearm, hand with thumb
    const ax = s * PED_PIVOTS.shX, az = PED_PIVOTS.shZ;
    add(ellip(ax - s * 0.014, 1.398, az, 0.05, 0.054, 0.055, 20, 14), L ? 7 : 9, 1);
    add(tubeY([{ y: 1.12, rx: 0.042, rz: 0.045 }, { y: 1.2, rx: 0.046, rz: 0.05 }, { y: 1.3, rx: 0.048, rz: 0.052 }, { y: 1.38, rx: 0.048, rz: 0.052 }, { y: 1.42, rx: 0.036, rz: 0.04 }], 18, { cx: ax - s * 0.004, cz: az }), L ? 7 : 9, 1);
    add(tubeY([{ y: 0.865, rx: 0.022, rz: 0.028 }, { y: 0.9, rx: 0.026, rz: 0.032 }, { y: 1.0, rx: 0.033, rz: 0.037 }, { y: 1.1, rx: 0.04, rz: 0.044 }, { y: 1.16, rx: 0.042, rz: 0.045 }], 18, { cx: ax, cz: az }), L ? 8 : 10, 10);
    add(ellip(ax - s * 0.003, 0.81, az + 0.004, 0.017, 0.058, 0.037, 14, 12), L ? 8 : 10, 0);
    if (fine) add(ellip(ax - s * 0.012, 0.832, az + 0.03, 0.011, 0.026, 0.011, 10, 8).rotateX(0.0), L ? 8 : 10, 0);
  }
  // ---- backpack: rounded body that hugs the back, front pocket, top handle, padded straps
  {
    const pack = resample([
      { y: 1.0, rx: 0.06, rz: 0.03, p: 2.6 }, { y: 1.02, rx: 0.12, rz: 0.06, p: 2.8 }, { y: 1.08, rx: 0.138, rz: 0.07, p: 2.9 }, { y: 1.25, rx: 0.14, rz: 0.072, p: 2.9 },
      { y: 1.37, rx: 0.13, rz: 0.066, p: 2.7 }, { y: 1.425, rx: 0.1, rz: 0.05, p: 2.4 }, { y: 1.445, rx: 0.04, rz: 0.02, p: 2 },
    ], 3);
    add(loft(pack, 32, (r, phi, o) => { ringY({ ...r, cz: -0.19, rb: r.rz * 1.12 }, phi, o); o[2] += 0.012 * Math.cos(phi) * (Math.cos(phi) > 0 ? -1 : 0); }), 15, 4);
    const pocket = resample([{ y: 1.04, rx: 0.05, rz: 0.012, p: 2.6 }, { y: 1.06, rx: 0.1, rz: 0.03, p: 2.8 }, { y: 1.17, rx: 0.1, rz: 0.032, p: 2.8 }, { y: 1.2, rx: 0.04, rz: 0.012, p: 2.4 }], 2);
    if (mid) add(loft(pocket, 24, (r, phi, o) => ringY({ ...r, cz: -0.262, rb: r.rz }, phi, o)), 15, 4, 1, [0.82, 0.82, 0.82]);
    const handle = new THREE.TorusGeometry(0.025, 0.006, 6, 12, PI).translate(0, 1.44, -0.19);
    if (fine) add(handle, 15, 4, 1, [0.55, 0.55, 0.55]);
    if (mid) for (const s of [-1, 1]) {
      const pts = [[s * 0.085, 1.425, -0.15], [s * 0.1, 1.478, -0.06], [s * 0.112, 1.462, 0.04], [s * 0.125, 1.38, 0.118], [s * 0.14, 1.26, 0.132], [s * 0.158, 1.13, 0.104], [s * 0.168, 1.05, 0.0], [s * 0.15, 1.04, -0.12]];
      const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, 'centripetal');
      const tube = new THREE.TubeGeometry(curve, S(28, 8), 0.011, S(6, 3), false);
      tube.scale(1, 1, 1);
      add(tube, 15, 4, 1, [0.6, 0.6, 0.6]);
    }
  }
  // ---- phone (right hand), umbrella, frisbee, football
  add(new THREE.BoxGeometry(0.075, 0.009, 0.15, 1, 1, 1).rotateX(0.77).translate(-PED_PIVOTS.shX + 0.012, 0.8, 0.03), 11, 6, 0, [0.1, 0.11, 0.13]);
  add(tubeY([{ y: 1.93, rx: 0.52, rz: 0.52 }, { y: 2.0, rx: 0.33, rz: 0.33 }, { y: 2.06, rx: 0, rz: 0 }], 24, { cx: -0.14, cz: 0.3 }, 3), 12, 7);
  if (mid) add(new THREE.CylinderGeometry(0.008, 0.008, 0.88, S(8, 3), 1).translate(-0.205, 1.6, 0.4), 12, 6, 1, [0.15, 0.15, 0.15]);
  add(ellip(0, 0, 0, 0.135, 0.014, 0.135, 24, 6), 13, 9);
  add(ellip(0, 0, 0, 0.09, 0.055, 0.055, 16, 10), 18, 13);
  const g = mergeGeometries(parts, false);
  g.computeBoundingSphere();
  return g;
}
