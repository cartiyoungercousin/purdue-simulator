// Purdue student avatar: a realistically proportioned (~7.5 heads), heavily muscled athlete (V-taper, fitted tee,
// sculpted delts/biceps/forearms with veins, square stubbled jaw), procedurally sculpted and skinned to a
// procedural bone rig with a physically driven gait (foot-planting IK), idle life, jumps, landings and gadget poses.
//
// Rendering: the whole body is ONE skinned mesh with one material. Every vertex carries a material slot
// (skin / top / pants / shoes / hair / fixed / eye / print); per-slot colour, roughness, fabric normal strength
// and a cheap wrap-lit "subsurface" term for skin come from uniform arrays, so recolouring is live and costs
// nothing. Backpack and the active hat are one extra draw each (3 draw calls total).
//
// Public API (used by player.js):
//   new Character()            -> this.root (Group, feet at y=0, facing +z)
//   apply({skin, shirt, pants, shoes, hair, hat, backpack, hairStyle, glasses, build, height})   live recolour / toggles
//   animate(dt, speed, grounded, vy)                           every frame
//   phase      advances by PI per footstep (even step index = left foot plant)
//   onStep     optional callback (foot 'L'|'R', intensity 0..1) fired at each visible foot plant and on landings
//   pose       'normal' | 'jetpack' | 'glide' | 'skate' | 'ride'  (blended over ~0.25 s)
//   lean       -1..1 banking (glide / skate / jetpack)
//   skateDeck  board deck height (m) for the skate pose
//   skatePush  0..1 push cycle phase of the back foot while skating (0 = foot on the board); skatePop 0..1 ollie crouch/pop
//   ride       IK targets for the 'ride' pose (bike / scooter, written every frame by rides.js), all root-local:
//              { hips[3], pitch, roll, spine, chest, look, hand[3] (left grip; right is mirrored in x unless handR set),
//                handR[3]|null, footL[4], footR[4] (ankle x,y,z + foot pitch), knee (pole outward 0..1) }
//   pack       the backpack mesh (visibility toggled by player.js)
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const PI = Math.PI, TAU = PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const damp = (k, dt) => 1 - Math.exp(-k * dt);
const sexp = (t, p) => (t < 0 ? -1 : 1) * Math.pow(Math.abs(t), 2 / p); // superellipse
const fin = (v) => (Number.isFinite(v) ? v : 0);
const gauss = (d, s) => Math.exp(-(d / s) * (d / s));

// ---------------------------------------------------------------- proportions
const AH = 0.085, BF = 0.12, HB = 0.07;               // ankle height, ball forward, heel back
const L_TH = 0.415, L_SH = 0.415, L_UA = 0.295, L_FA = 0.26;
const HIPS_Y = 0.96;
const HX = 0.098;                                       // hip joint half-width (athletic build: thick thighs)
const SHX = 0.205;                                      // clavicle -> shoulder joint (broad shoulders)

// Head (head-bone local space; head bone sits at the skull base, model y = 1.58)
const HC = [0, 0.08, 0.012], HR = [0.079, 0.116, 0.097];
let JAW = 1;  // 1 = athletic square jaw (player), 0 = neutral (pedestrians)
function headPt(th, ph, inf, out) {
  const st = Math.sin(th), ct = Math.cos(th);
  const dx = st * Math.sin(ph), dy = ct, dz = st * Math.cos(ph), aph = Math.abs(ph);
  let x = dx * HR[0], y = dy * HR[1], z = dz * HR[2];
  const front = smooth(-0.2, 0.6, dz), low = smooth(0.0, 0.95, -dy);
  x *= 1 - lerp(0.2, 0.12, JAW) * Math.pow(low, lerp(1.6, 1.8, JAW)) - lerp(0.2, 0.22, JAW) * Math.pow(low, lerp(3.2, 3.6, JAW)) * front; // jaw -> chin
  x *= 1 + 0.035 * JAW * gauss(dy + 0.6, 0.14) * smooth(-0.7, 0.1, dz);          // jaw angle (masseter)
  x *= 1 - 0.045 * gauss(dy - 0.28, 0.16) * gauss(aph - 1.15, 0.35);            // temples
  if (dz < 0) { z *= 1 + 0.1 * smooth(-0.55, 0.35, dy); z *= 1 - 0.55 * Math.pow(low, 1.4); } // skull back, nape
  else {
    z *= 1 - 0.1 * low;                                                            // jaw recedes
    z *= 1 - 0.07 * smooth(0.6, 1, dz) * (1 - low);                                // flatter face plane
    z += lerp(0.011, 0.015, JAW) * gauss(dy + 0.86, 0.13) * dz * dz * dz;          // chin
    z += lerp(0.0045, 0.0062, JAW) * gauss(dy - 0.19, 0.075) * smooth(0.55, 0.9, dz); // brow ridge
  }
  y *= 1 + 0.04 * low;
  // cheekbones out, eye sockets in (radial)
  const r0 = Math.hypot(x, y, z) || 1;
  const bump = 0.0045 * gauss(dy + 0.12, 0.12) * gauss(aph - 0.85, 0.3) - 0.006 * gauss(dy - 0.02, 0.075) * gauss(aph - 0.4, 0.17);
  x += (x / r0) * bump; y += (y / r0) * bump; z += (z / r0) * bump;
  const k = 1 + inf;
  out[0] = HC[0] + x * k; out[1] = HC[1] + y * k; out[2] = HC[2] + z * k;
  return out;
}
const EYE_TH = 0.512 * PI, EYE_PH = 0.4, EYE_R = 0.0115;
const EYE_S = headPt(EYE_TH, EYE_PH, 0, [0, 0, 0]);
const EC = [EYE_S[0], EYE_S[1], EYE_S[2] - EYE_R * 0.58];   // eyeball centre (left eye; mirror x)

// name, parent, offset, euler order
const BONES = [
  ['base', -1, 0, 0, 0, 'ZXY'],
  ['hips', 0, 0, HIPS_Y, 0, 'YXZ'],
  ['spine', 1, 0, 0.11, 0, 'YXZ'],
  ['chest', 2, 0, 0.18, 0, 'YXZ'],
  ['neck', 3, 0, 0.215, -0.01, 'YXZ'],
  ['head', 4, 0, 0.1, 0.01, 'YXZ'],
  ['eyes', 5, 0, EC[1], EC[2], 'XYZ'],          // upper eyelids (blink)
  ['hair', 5, 0, 0.06, -0.01, 'XYZ'],
  ['clavL', 3, 0.025, 0.17, -0.01, 'XYZ'], ['armL', 8, SHX, 0.015, 0, 'XZY'], ['foreL', 9, 0, -L_UA, 0, 'XYZ'], ['handL', 10, 0, -L_FA, 0, 'XZY'], ['fingL', 11, 0, -0.092, 0, 'XYZ'],
  ['clavR', 3, -0.025, 0.17, -0.01, 'XYZ'], ['armR', 13, -SHX, 0.015, 0, 'XZY'], ['foreR', 14, 0, -L_UA, 0, 'XYZ'], ['handR', 15, 0, -L_FA, 0, 'XZY'], ['fingR', 16, 0, -0.092, 0, 'XYZ'],
  ['thighL', 1, HX, -0.045, 0, 'XZY'], ['shinL', 18, 0, -L_TH, 0, 'XYZ'], ['footL', 19, 0, -L_SH, 0, 'YXZ'], ['toeL', 20, 0, -0.065, BF, 'XYZ'],
  ['thighR', 1, -HX, -0.045, 0, 'XZY'], ['shinR', 22, 0, -L_TH, 0, 'XYZ'], ['footR', 23, 0, -L_SH, 0, 'YXZ'], ['toeR', 24, 0, -0.065, BF, 'XYZ'],
];
const B = {}; BONES.forEach((b, i) => { B[b[0]] = i; });
const NB = BONES.length;
const BIND = BONES.map(() => [0, 0, 0]);
BONES.forEach((b, i) => { const p = b[1] >= 0 ? BIND[b[1]] : [0, 0, 0]; BIND[i] = [p[0] + b[2], p[1] + b[3], p[2] + b[4]]; });
const side = (s, l, r) => (s > 0 ? B[l] : B[r]);
const HEAD_Y = BIND[B.head][1];

// material slots
const SK = 0, TOP = 1, PANTS = 2, SHOE = 3, HAIR = 4, FIX = 5, EYE = 6, PRINT = 7, ARMS = 8, HANDS = 9; // arms / hands: skin, or coat sleeves / gloves in winter

// ---------------------------------------------------------------- geometry helpers
const W = [0, 0, 0]; // scratch skin result [bone0, bone1, weight1]
function rigid(b) { return () => { W[0] = b; W[1] = b; W[2] = 0; }; }
function chain(knots) { // knots [[bone, coord], ...] ascending; returns fn(coord)
  return (c) => {
    if (c <= knots[0][1]) { W[0] = W[1] = knots[0][0]; W[2] = 0; return; }
    for (let i = 0; i < knots.length - 1; i++) {
      const a = knots[i], b = knots[i + 1];
      if (c <= b[1]) { const t = smooth(a[1], b[1], c); W[0] = a[0]; W[1] = b[0]; W[2] = t; return; }
    }
    const l = knots[knots.length - 1]; W[0] = W[1] = l[0]; W[2] = 0;
  };
}
function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}
function resample(keys, sub) {
  const out = [], n = keys.length, f = Object.keys(keys[0]);
  for (let i = 0; i < n - 1; i++) for (let s = 0; s < sub; s++) {
    const t = s / sub, o = {};
    for (const k of f) o[k] = catmull(keys[Math.max(0, i - 1)][k], keys[i][k], keys[i + 1][k], keys[Math.min(n - 1, i + 2)][k], t);
    out.push(o);
  }
  out.push({ ...keys[n - 1] });
  return out;
}
const TILE = 0.05; // metres per fabric-texture repeat

// Generic ring-stack surface. pt(ring, phi, out, v) writes a point; phi 0 = ring "front".
function loft(rings, seg, pt, opt = {}) {
  const nr = rings.length, cols = seg + 1, n = nr * cols;
  const pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), uv1 = new Float32Array(n * 2), col = new Float32Array(n * 3).fill(1);
  const p = [0, 0, 0], c = [1, 1, 1];
  for (let i = 0; i < nr; i++) for (let j = 0; j <= seg; j++) {
    const phi = (opt.phi0 || 0) + (j / seg) * (opt.arc || TAU), k = i * cols + j;
    pt(rings[i], phi, p, i / (nr - 1));
    pos[k * 3] = p[0]; pos[k * 3 + 1] = p[1]; pos[k * 3 + 2] = p[2];
    uv1[k * 2] = j / seg; uv1[k * 2 + 1] = i / (nr - 1);
    if (opt.color) { c[0] = c[1] = c[2] = 1; opt.color(rings[i], phi, p, c); col[k * 3] = c[0]; col[k * 3 + 1] = c[1]; col[k * 3 + 2] = c[2]; }
  }
  // physical uv (consistent fabric density)
  let lu = 0, lv = 0;
  for (let i = 0; i < nr; i++) for (let j = 0; j < seg; j++) { const a = (i * cols + j) * 3; lu += Math.hypot(pos[a + 3] - pos[a], pos[a + 4] - pos[a + 1], pos[a + 5] - pos[a + 2]); }
  for (let j = 0; j <= seg; j++) for (let i = 0; i < nr - 1; i++) { const a = (i * cols + j) * 3, b = a + cols * 3; lv += Math.hypot(pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]); }
  lu /= nr; lv /= cols;
  for (let k = 0; k < n; k++) { uv[k * 2] = uv1[k * 2] * lu / TILE; uv[k * 2 + 1] = uv1[k * 2 + 1] * lv / TILE; }
  const idx = [];
  for (let i = 0; i < nr - 1; i++) for (let j = 0; j < seg; j++) {
    const a = i * cols + j, b = a + cols;
    idx.push(a, a + 1, b, a + 1, b + 1, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // orient outward (compare against the centroid of the widest ring)
  const nrm = g.attributes.normal.array;
  let best = 0, bestR = -1;
  for (let i = 0; i < nr; i++) {
    let cx = 0, cy = 0, cz = 0;
    for (let j = 0; j < seg; j++) { const k = (i * cols + j) * 3; cx += pos[k]; cy += pos[k + 1]; cz += pos[k + 2]; }
    cx /= seg; cy /= seg; cz /= seg;
    let r = 0; for (let j = 0; j < seg; j++) { const k = (i * cols + j) * 3; r += Math.hypot(pos[k] - cx, pos[k + 1] - cy, pos[k + 2] - cz); }
    if (r > bestR) { bestR = r; best = i; }
  }
  {
    let cx = 0, cy = 0, cz = 0, dot = 0;
    for (let j = 0; j < seg; j++) { const k = (best * cols + j) * 3; cx += pos[k]; cy += pos[k + 1]; cz += pos[k + 2]; }
    cx /= seg; cy /= seg; cz /= seg;
    if (opt.center) { cx = opt.center[0]; cy = opt.center[1]; cz = opt.center[2]; }
    for (let j = 0; j < seg; j++) { const k = (best * cols + j) * 3; dot += (pos[k] - cx) * nrm[k] + (pos[k + 1] - cy) * nrm[k + 1] + (pos[k + 2] - cz) * nrm[k + 2]; }
    if (dot < 0) {
      for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
      g.setIndex(idx); g.computeVertexNormals();
    }
  }
  const N = g.attributes.normal.array;
  const fullCircle = !opt.open && (!opt.arc || opt.arc >= TAU - 1e-6);
  for (let i = 0; i < nr; i++) {
    if (fullCircle) { // seam
      const a = (i * cols) * 3, b = (i * cols + seg) * 3;
      for (let q = 0; q < 3; q++) { const m = (N[a + q] + N[b + q]) * 0.5; N[a + q] = N[b + q] = m; }
    }
    if (i === 0 || i === nr - 1) { // pole
      let r = 0; const k0 = i * cols * 3;
      for (let j = 1; j <= seg; j++) { const k = (i * cols + j) * 3; r = Math.max(r, Math.abs(pos[k] - pos[k0]) + Math.abs(pos[k + 1] - pos[k0 + 1]) + Math.abs(pos[k + 2] - pos[k0 + 2])); }
      if (r < 1e-5) {
        let sx = 0, sy = 0, sz = 0;
        for (let j = 0; j <= seg; j++) { const k = (i * cols + j) * 3; sx += N[k]; sy += N[k + 1]; sz += N[k + 2]; }
        const l = Math.hypot(sx, sy, sz) || 1;
        for (let j = 0; j <= seg; j++) { const k = (i * cols + j) * 3; N[k] = sx / l; N[k + 1] = sy / l; N[k + 2] = sz / l; }
      }
    }
  }
  return g;
}

// ring stacked along y: ring {y, rx, rz (front), rb (back), cx, cz, p}
function ringY(r, phi, o) {
  const s = Math.sin(phi), c = Math.cos(phi), p = r.p || 2;
  o[0] = (r.cx || 0) + Math.max(0, r.rx) * sexp(s, p);
  o[1] = r.y;
  o[2] = (r.cz || 0) + Math.max(0, c >= 0 ? r.rz : (r.rb ?? r.rz)) * sexp(c, p);
}
function norm(keys, defs) { return keys.map((k) => ({ ...defs, ...k })); }
// point on a y-ring table at height y (linear between rings), with approximate outward normal
function surfAt(T, y, phi, out, nOut) {
  let i = 0; while (i < T.length - 2 && T[i + 1].y < y) i++;
  const a = T[i], b = T[i + 1], t = clamp((y - a.y) / ((b.y - a.y) || 1), 0, 1);
  const r = { y, rx: lerp(a.rx, b.rx, t), rz: lerp(a.rz, b.rz, t), rb: lerp(a.rb ?? a.rz, b.rb ?? b.rz, t), p: lerp(a.p || 2, b.p || 2, t), cx: lerp(a.cx || 0, b.cx || 0, t), cz: lerp(a.cz || 0, b.cz || 0, t) };
  ringY(r, phi, out);
  if (nOut) { const rz = Math.cos(phi) >= 0 ? r.rz : r.rb; const dx = (out[0] - r.cx) / (r.rx * r.rx), dz = (out[2] - r.cz) / (rz * rz); const l = Math.hypot(dx, dz) || 1; nOut[0] = dx / l; nOut[1] = 0; nOut[2] = dz / l; }
  return out;
}

// tube along a curve. a/b: half sizes (binormal / normal direction), numbers or fn(t)
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3();
function sweep(points, o) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2])), !!o.closed, 'centripetal');
  const n = o.samples || 12, rings = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, tt = o.closed && i === n ? 0 : t;
    const C = curve.getPointAt(tt), T = curve.getTangentAt(tt);
    const N = o.normalFn ? o.normalFn(C, t, _v1) : _v1.set(...(o.up || [0, 1, 0]));
    N.addScaledVector(T, -N.dot(T)); if (N.lengthSq() < 1e-8) N.set(1, 0, 0); N.normalize();
    const Bn = _v2.crossVectors(T, N);
    rings.push({ cx: C.x, cy: C.y, cz: C.z, nx: N.x, ny: N.y, nz: N.z, bx: Bn.x, by: Bn.y, bz: Bn.z,
      a: typeof o.a === 'function' ? o.a(t) : o.a, b: typeof o.b === 'function' ? o.b(t) : o.b, p: o.p || 2, t });
  }
  return loft(rings, o.seg || 8, (r, phi, out) => {
    const s = sexp(Math.sin(phi), r.p) * r.a, c = sexp(Math.cos(phi), r.p) * r.b;
    out[0] = r.cx + r.bx * s + r.nx * c; out[1] = r.cy + r.by * s + r.ny * c; out[2] = r.cz + r.bz * s + r.nz * c;
  }, o);
}
function ellip(cx, cy, cz, rx, ry, rz, ws = 10, hs = 8) { return new THREE.SphereGeometry(1, ws, hs).scale(rx, ry, rz).translate(cx, cy, cz); }
function rbox(w, h, d) { return new THREE.BoxGeometry(w, h, d); }

// colour (+ skin attributes + material slot). col: [r,g,b] or fn(x,y,z,out)
function prep(g, col, wf, wcoord, slot) {
  const pos = g.attributes.position, n = pos.count;
  if (!g.index) { const a = new Uint32Array(n); for (let i = 0; i < n; i++) a[i] = i; g.setIndex(new THREE.BufferAttribute(a, 1)); }
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  if (!g.attributes.uv1) g.setAttribute('uv1', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  if (!g.attributes.normal) g.computeVertexNormals();
  if (col) {
    const c = new Float32Array(n * 3), o = [1, 1, 1], prev = g.attributes.color;
    for (let i = 0; i < n; i++) {
      if (typeof col === 'function') { o[0] = o[1] = o[2] = 1; col(pos.getX(i), pos.getY(i), pos.getZ(i), o); } else { o[0] = col[0]; o[1] = col[1]; o[2] = col[2]; }
      const m0 = prev ? prev.getX(i) : 1, m1 = prev ? prev.getY(i) : 1, m2 = prev ? prev.getZ(i) : 1;
      c[i * 3] = o[0] * m0; c[i * 3 + 1] = o[1] * m1; c[i * 3 + 2] = o[2] * m2;
    }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  } else if (!g.attributes.color) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
  if (wf !== undefined && wf !== null) {
    const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
    const f = typeof wf === 'number' ? rigid(wf) : wf;
    for (let i = 0; i < n; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      f(wcoord === 'z' ? z : y, x, y, z);
      si[i * 4] = W[0]; si[i * 4 + 1] = W[1]; sw[i * 4] = 1 - W[2]; sw[i * 4 + 1] = W[2];
    }
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  }
  if (slot !== undefined) g.setAttribute('aSlot', new THREE.BufferAttribute(new Float32Array(n).fill(slot), 1));
  return g;
}

// ---------------------------------------------------------------- textures
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function fabricNormal() { // fine knit/weave + fibre noise, tileable
  const N = 64, c = canvas(N, N), g = c.getContext('2d');
  const h = new Float32Array(N * N);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const cx = (x % 8) / 8, cy = (y % 4) / 4;
    h[y * N + x] = Math.sin(PI * cx) * (0.6 + 0.4 * Math.sin(PI * (cy + cx * 0.5))) + rnd() * 0.3;
  }
  const img = g.createImageData(N, N), d = img.data;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const hx = h[y * N + ((x + 1) % N)] - h[y * N + ((x + N - 1) % N)];
    const hy = h[((y + 1) % N) * N + x] - h[((y + N - 1) % N) * N + x];
    const l = Math.hypot(hx, hy, 1.2), i = (y * N + x) * 4;
    if (d) { d[i] = (-hx / l * 0.5 + 0.5) * 255; d[i + 1] = (-hy / l * 0.5 + 0.5) * 255; d[i + 2] = (1.2 / l * 0.5 + 0.5) * 255; d[i + 3] = 255; }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
function printTexture() {
  const c = canvas(256, 96), g = c.getContext('2d');
  g.clearRect(0, 0, 256, 96);
  g.fillStyle = '#ffffff';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '900 58px "Arial Black", Impact, "Helvetica Neue", Arial, sans-serif';
  g.fillText('PURDUE', 128, 44, 244);
  g.fillRect(52, 80, 152, 6);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.channel = 1;
  return t;
}
function stripeTexture() {
  const c = canvas(32, 8), g = c.getContext('2d');
  g.fillStyle = '#25385e'; g.fillRect(0, 0, 32, 8);
  g.fillStyle = '#eef0f2'; g.fillRect(9, 0, 6, 8); g.fillRect(25, 0, 6, 8);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(9, 1); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// one material for the whole body (see header)
function bodyMaterial(U, fabric, print) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.8, normalMap: fabric, normalScale: new THREE.Vector2(1, 1), map: print });
  m.customProgramCacheKey = () => 'purdue-character-v3';
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float aSlot; uniform vec3 uSlotCol[10]; uniform vec3 uSlotPar[10];
        varying vec3 vSlotPar; varying float vPrint;`)
      .replace('#include <color_vertex>', `#include <color_vertex>
        { int si_ = int(aSlot + 0.5); vColor *= uSlotCol[si_]; vSlotPar = uSlotPar[si_]; vPrint = si_ == 7 ? 1.0 : 0.0; }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec3 uPrintCol; varying vec3 vSlotPar; varying float vPrint;`)
      .replace('#include <map_fragment>', '')
      .replace('#include <color_fragment>', `diffuseColor.rgb *= vColor;
        #ifdef USE_MAP
          diffuseColor.rgb = mix(diffuseColor.rgb, uPrintCol, texture2D(map, vMapUv).a * vPrint);
        #endif`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vSlotPar.x;')
      .replace('#include <normal_fragment_maps>', `
        #ifdef USE_NORMALMAP_TANGENTSPACE
          vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
          mapN.xy *= normalScale * vSlotPar.y;
          normal = normalize( tbn * mapN );
        #endif`)
      .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>
        // skin: wrap lighting with a warm scatter tint (cheap subsurface look)
        void RE_Direct_Skin( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
          RE_Direct_Physical( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
          float ndl = dot( geometryNormal, directLight.direction );
          float wrap = saturate( ( ndl + 0.5 ) / 1.5 ) - saturate( ndl );
          reflectedLight.directDiffuse += vSlotPar.z * wrap * directLight.color * material.diffuseColor * vec3( 0.8, 0.46, 0.36 );
        }
        #undef RE_Direct
        #define RE_Direct RE_Direct_Skin`);
  };
  return m;
}

// ---------------------------------------------------------------- body shape tables
// Athletic, heavily muscled build in a fitted tee: narrow waist flaring to wide lats, a deep chest and big
// traps sloping into a thick neck (the classic V-taper).
const TORSO = resample(norm([
  { y: 0.903, rx: 0.158, rz: 0.113, rb: 0.110, p: 2.2 },
  { y: 0.895, rx: 0.163, rz: 0.118, rb: 0.115, p: 2.2 },
  { y: 0.950, rx: 0.164, rz: 0.119, rb: 0.115, p: 2.2 },
  { y: 0.958, rx: 0.166, rz: 0.122, rb: 0.117, p: 2.2 },
  { y: 1.030, rx: 0.154, rz: 0.117, rb: 0.111, p: 2.25 },
  { y: 1.110, rx: 0.160, rz: 0.120, rb: 0.115, p: 2.3 },
  { y: 1.200, rx: 0.185, rz: 0.130, rb: 0.124, p: 2.45 },
  { y: 1.285, rx: 0.205, rz: 0.140, rb: 0.130, p: 2.6 },
  { y: 1.355, rx: 0.212, rz: 0.139, rb: 0.128, p: 2.8 },
  { y: 1.415, rx: 0.222, rz: 0.122, rb: 0.121, p: 2.8 },
  { y: 1.445, rx: 0.214, rz: 0.108, rb: 0.114, p: 2.6 },
  { y: 1.468, rx: 0.188, rz: 0.093, rb: 0.105, p: 2.3 },
  { y: 1.490, rx: 0.144, rz: 0.083, rb: 0.095, p: 2.15 },
  { y: 1.508, rx: 0.105, rz: 0.078, rb: 0.083, p: 2.0 },
  { y: 1.524, rx: 0.078, rz: 0.072, rb: 0.074, p: 2.0 },
], { p: 2 }), 3);
const torsoW = chain([[B.hips, 0.95], [B.spine, 1.07], [B.chest, 1.25]]);
// muscle relief pressed through the tee (metres along the surface normal); phi 0 = front, PI = back
function torsoBump(y, phi) {
  let a = phi % TAU; if (a < 0) a += TAU; if (a > PI) a = TAU - a;
  const pecV = y > 1.335 ? gauss(y - 1.335, 0.062) : gauss(y - 1.335, 0.032);      // crisp lower pec line
  let d = 0.021 * pecV * gauss(a - 0.5, 0.34) - 0.0075 * gauss(a, 0.075) * gauss(y - 1.33, 0.07);
  const absY = smooth(0.985, 1.045, y) * smooth(1.26, 1.2, y);                       // abs, softened by fabric
  d += absY * (0.0038 * gauss(a - 0.2, 0.12) * (0.55 + 0.45 * Math.cos((y - 1.005) * TAU / 0.072)) - 0.0028 * gauss(a, 0.05));
  d += 0.005 * gauss(a - 1.05, 0.22) * gauss(y - 1.17, 0.06);                         // serratus / obliques
  d += 0.012 * gauss(a - 2.05, 0.42) * gauss(y - 1.27, 0.09);                         // lats
  d += 0.016 * gauss(a - PI, 0.75) * gauss(y - 1.455, 0.04);                          // traps
  d += 0.004 * gauss(a - 2.55, 0.25) * gauss(y - 1.33, 0.05);                         // shoulder blades
  d -= 0.0065 * gauss(a - PI, 0.09) * smooth(0.98, 1.08, y) * smooth(1.42, 1.34, y);  // spine groove between the erectors
  return d;
}
function bumpRing(r, phi, o, bump) {
  ringY(r, phi, o);
  const rz = Math.cos(phi) >= 0 ? r.rz : (r.rb ?? r.rz);
  const dx = (o[0] - (r.cx || 0)) / ((r.rx * r.rx) || 1), dz = (o[2] - (r.cz || 0)) / ((rz * rz) || 1), l = Math.hypot(dx, dz);
  if (l > 1e-9) { const b = bump(r.y, phi); o[0] += dx / l * b; o[2] += dz / l * b; }
}
const torsoPt = (r, phi, o) => bumpRing(r, phi, o, torsoBump);
function torsoSurf(T, y, phi, out, nOut) { // surfAt + muscle relief (the tee follows the body)
  const n = nOut || [0, 0, 0];
  surfAt(T, y, phi, out, n);
  const b = torsoBump(y, phi); out[0] += n[0] * b; out[2] += n[2] * b;
  return out;
}
const PELVIS = resample(norm([
  { y: 0.828, rx: 0.0, rz: 0.0, rb: 0.0 }, { y: 0.838, rx: 0.05, rz: 0.044, rb: 0.064 }, { y: 0.865, rx: 0.122, rz: 0.075, rb: 0.106 }, { y: 0.89, rx: 0.145, rz: 0.087, rb: 0.11, cz: -0.002 },
  { y: 0.95, rx: 0.148, rz: 0.097, rb: 0.1 }, { y: 1.02, rx: 0.142, rz: 0.093, rb: 0.091 },
], { cz: 0, rb: 0.1 }), 2);
// jeans over big quads (vastus medialis teardrop above the knee) and calves that fill the back of the leg
function legTable(s) {
  return resample(norm([
    { y: 0.092, rx: 0.062, rz: 0.066, rb: 0.066 }, { y: 0.126, rx: 0.064, rz: 0.068, rb: 0.068 }, { y: 0.134, rx: 0.059, rz: 0.063, rb: 0.063 },
    { y: 0.25, rx: 0.056, rz: 0.058, rb: 0.063 }, { y: 0.37, rx: 0.068, rz: 0.064, rb: 0.086, cz: -0.004 }, { y: 0.50, rx: 0.062, rz: 0.066, rb: 0.064 },
    { y: 0.62, rx: 0.079, rz: 0.083, rb: 0.076 }, { y: 0.74, rx: 0.091, rz: 0.095, rb: 0.089 }, { y: 0.83, rx: 0.09, rz: 0.095, rb: 0.094 }, { y: 0.89, rx: 0.054, rz: 0.076, rb: 0.084 },
    { y: 0.93, rx: 0.04, rz: 0.055, rb: 0.058 }, { y: 0.95, rx: 0, rz: 0, rb: 0 },
  ], { cx: s * HX, cz: 0 }), 2);
}

// Bare muscular arm (bind pose: hanging straight down, palm facing the body). Base cross-section table
// (rx across, rz front-back) plus deltoid, biceps, triceps and forearm bulges. c = front (+z) component,
// u = outward component of the ring direction.
const ARM_T = [
  [0.872, 0.022, 0.029], [0.90, 0.025, 0.032], [0.95, 0.033, 0.038], [1.0, 0.044, 0.045], [1.05, 0.052, 0.05],
  [1.09, 0.054, 0.051], [1.13, 0.048, 0.048], [1.17, 0.051, 0.053], [1.22, 0.058, 0.06], [1.28, 0.063, 0.066],
  [1.34, 0.065, 0.066], [1.40, 0.062, 0.062], [1.43, 0.056, 0.056], [1.452, 0.045, 0.047], [1.466, 0.028, 0.031], [1.476, 0.0, 0.0],
];
const pos0 = (v) => (v > 0 ? v : 0);
function armBase(y) {
  let i = 0; while (i < ARM_T.length - 2 && ARM_T[i + 1][0] < y) i++;
  const a = ARM_T[i], b = ARM_T[i + 1], t = smooth(a[0], b[0], y);
  return [lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}
function armBump(y, c, u) {
  const top = smooth(1.48, 1.445, y);               // the cap closes over the shoulder
  return top * (
    0.017 * gauss(y - 1.255, 0.065) * Math.pow(pos0(c), 1.3) * (1 - 0.3 * Math.abs(u))           // biceps
    + 0.014 * gauss(y - 1.31, 0.075) * Math.pow(pos0(-c * 0.75 + u * 0.45), 1.3)                // triceps (horseshoe)
    + 0.012 * gauss(y - 1.39, 0.05) * (0.3 + 0.7 * pos0(u))                                        // deltoid cap (lateral head)
    + 0.004 * gauss(y - 1.385, 0.03) * pos0(c * 0.8 + u * 0.3)                                     // front delt
    + 0.011 * gauss(y - 1.065, 0.05) * pos0(c * 0.6 + u * 0.6)                                     // brachioradialis
    + 0.008 * gauss(y - 1.045, 0.06) * pos0(-u * 0.8 + c * 0.3)                                    // forearm flexors
    + 0.004 * gauss(y - 1.135, 0.02) * pos0(-c));                                                  // elbow point
}
// point on arm side s at height y, ring angle phi (0 front, +PI/2 outward), pushed out by inf
function armPt(s, y, phi, inf, out) {
  const [rx, rz] = armBase(y), sn = Math.sin(phi), cs = Math.cos(phi);
  const ex = rx * sn, ez = rz * cs;
  let nx = rx > 1e-6 ? sn / rx : 0, nz = rz > 1e-6 ? cs / rz : 0; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
  const d = (rx > 1e-6 ? armBump(y, cs, sn) : 0) + inf * smooth(1.48, 1.455, y);
  const lean = 0.05 * Math.pow(smooth(1.36, 1.48, y), 1.5); // the top of the arm tucks in under the trapezius
  out[0] = s * (BIND[B.armL][0] - lean + ex + nx * d); out[1] = y; out[2] = BIND[B.armL][2] + ez + nz * d;
  return out;
}

// patch hugging a ring table: (u,v) in [0,1]^2 -> (y, phi); raised by lift(u,v)
function patchOn(T, nu, nv, map, lift, color, surf = surfAt) {
  const rings = []; for (let i = 0; i <= nv; i++) rings.push({ v: i / nv });
  const P = [0, 0, 0], Nn = [0, 0, 0], yp = [0, 0];
  return loft(rings, nu, (r, phi, o) => {
    const u = phi / TAU; map(u, r.v, yp);
    surf(T, yp[0], yp[1], P, Nn);
    const l = lift(u, r.v);
    o[0] = P[0] + Nn[0] * l; o[1] = P[1]; o[2] = P[2] + Nn[2] * l;
  }, { color: color ? (r, phi, p, c) => color(phi / TAU, r.v, c) : null, open: true, center: [0, 1.1, 0] });
}

// where the player's hair ends, as a polar angle on the head for each compass angle (0 = face)
const hairTheta = (ph) => PI * (0.4625 - 0.135 * Math.cos(ph) + 0.0025 * Math.cos(2 * ph))
  + 0.06 * PI * gauss(Math.abs(ph) - 1.32, 0.15) - 0.025 * PI * gauss(Math.abs(ph) - 0.75, 0.2);

// ---------------------------------------------------------------- Character
const POSES = ['normal', 'jetpack', 'glide', 'skate', 'ride'];
const SIDES = [1, -1];
const BUF = NB * 4 + 6;                       // quats + base pos + hips pos
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion();
const _qP = new THREE.Quaternion(), _qR = new THREE.Quaternion(), _qD = new THREE.Quaternion();
const _e = new THREE.Euler(), _A = new THREE.Vector3(), _T = new THREE.Vector3(), _t = new THREE.Vector3();
const _k = new THREE.Vector3(), _p = new THREE.Vector3(), _c = new THREE.Vector3(), _X = new THREE.Vector3(1, 0, 0);
const _m4 = new THREE.Matrix4(), _bx = new THREE.Vector3(), _by = new THREE.Vector3(), _bz = new THREE.Vector3();
const _foot = { x: 0, y: 0, z: 0, p: 0, yaw: 0, zr: 0, st: 0 };

// what the player actually has on: snow puts a coat (their shirt colour, black instead of the stock old gold) and,
// if bare-headed, a beanie over the chosen outfit. "Coat when it snows" in Get dressed turns this off.
export function outfitFor(c = {}, weather) {
  if (weather !== 'snow' || c.coat === false) return { ...c, winter: false };
  return { ...c, shirt: !c.shirt || c.shirt === '#cfb991' ? '#2a2a30' : c.shirt, hat: !c.hat || c.hat === 'none' ? 'beanie' : c.hat, winter: true };
}

export class Character {
  constructor() {
    this.root = new THREE.Group();
    this.root.name = 'character';
    this.phase = 0;
    this.pose = 'normal';
    this.lean = 0;
    this.skateDeck = 0.11;
    this.skatePush = 0; this.skatePop = 0;
    this.ride = { hips: new Float32Array([0, 0.98, -0.25]), pitch: 0.3, roll: 0, spine: 0.12, chest: 0.08, look: 0,
      hand: new Float32Array([0.27, 1.02, 0.3]), handR: null, footL: new Float32Array([0.12, 0.3, 0, 0]), footR: new Float32Array([-0.12, 0.3, 0, 0]), knee: 0.15 };
    this.onStep = null;
    this.time = 0;

    // per-slot uniforms: colour, (roughness, fabric normal strength, skin scatter)
    const C = () => new THREE.Color(1, 1, 1);
    this.U = {
      uSlotCol: { value: [C(), C(), C(), C(), C(), C(), C(), C(), C(), C()] },
      uSlotPar: { value: [
        new THREE.Vector3(0.46, 0.0, 0.5),   // skin (slight sheen over muscle, warm scatter)
        new THREE.Vector3(0.9, 0.7, 0.0),    // top
        new THREE.Vector3(0.78, 0.6, 0.0),   // pants
        new THREE.Vector3(0.55, 0.15, 0.0),  // shoes
        new THREE.Vector3(0.48, 0.0, 0.0),   // hair
        new THREE.Vector3(0.6, 0.0, 0.0),    // fixed colours
        new THREE.Vector3(0.12, 0.0, 0.0),   // eyes (glossy)
        new THREE.Vector3(0.86, 0.35, 0.0),  // print
        new THREE.Vector3(0.46, 0.0, 0.5),   // arms (skin; coat sleeves in winter)
        new THREE.Vector3(0.46, 0.0, 0.5),   // hands (skin; gloves in winter)
      ] },
      uPrintCol: { value: new THREE.Color(0x141414) },
    };
    const std = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, ...o });
    this.mats = {
      body: bodyMaterial(this.U, fabricNormal(), printTexture()),
      pack: std({ color: '#ffffff', roughness: 0.78 }),
      cap: std({ color: '#ffffff', roughness: 0.8 }),
      hard: std({ color: '#ffffff', roughness: 0.32, metalness: 0.05 }),
      eng: std({ color: '#ffffff', roughness: 0.85, map: stripeTexture() }),
    };

    // ---- bones
    this.bones = BONES.map((b) => { const o = new THREE.Bone(); o.name = b[0]; o.position.set(b[2], b[3], b[4]); o.rotation.order = b[5]; return o; });
    BONES.forEach((b, i) => (b[1] >= 0 ? this.bones[b[1]] : this.root).add(this.bones[i]));
    this.root.updateMatrixWorld(true);
    this.skeleton = new THREE.Skeleton(this.bones);

    this._buildBody();
    this._buildCoat();
    this._buildPack();
    this._buildHats();
    this._buildExtras();
    this.bones[B.head].scale.setScalar(1.05);   // after binding: a slightly bigger head suits the broad frame

    // ---- animation state
    this.buf = POSES.map(() => new Float32Array(BUF));
    this.out = new Float32Array(BUF);
    this.w = new Float32Array(POSES.length); this.w[0] = 1;
    this.s = {
      init: false, lx: 0, lz: 0, lyaw: 0, vMeas: 0, yawRate: 0,
      moveW: 0, runW: 0, airW: 0, vyS: 0, rise: 0, turn: 0,
      wasGrounded: true, airVy: 0, lastPose: 0, crouch: 0, crouchV: 0,
      hair: 0, hairV: 0, lastVy: 0, stepIdx: 0, fAirL: false, fAirR: false,
      blinkT: 2.5, blink: -1, lookT: 3, lookHold: 0, lookY: 0, lookP: 0, lookTY: 0, lookTP: 0,
    };
    this.hatHair = 1;
    this.apply({ skin: '#c99a74', shirt: '#cfb991', pants: '#1c1c1c', shoes: '#f2f2f2', hair: '#2b1d14', hat: 'none', backpack: true, build: 'regular', height: 1.05 });
    this.animate(0, 0, true, 0);
    this.s.stepIdx = Math.floor(this.phase / PI);
  }

  // ============================================================ modelling
  _buildBody() {
    const parts = [];
    const add = (slot, g, col, wf, wc) => { parts.push(prep(g, col, wf, wc, slot)); return g; };
    const hp = (g) => g.translate(0, HEAD_Y, 0); // head-local -> model
    const P = [0, 0, 0];

    // ---------- head
    {
      const rings = []; for (let i = 0; i <= 40; i++) rings.push({ t: i / 40 });
      const g = loft(rings, 48, (r, ph, o) => headPt(r.t * PI, ph, 0, o), {
        color: (r, ph, p, c) => { // cheeks warmer, darker under the jaw, short stubble along jaw, chin and upper lip
          const a = Math.abs(ph > PI ? ph - TAU : ph), dy = Math.cos(r.t * PI);
          const blush = 0.07 * gauss(dy + 0.2, 0.18) * gauss(a - 0.75, 0.3);
          const shade = 0.035 * smooth(-0.75, -1, dy);
          const sb = smooth(1.05, 1.5, a);
          const st = smooth(-0.33 + 0.27 * sb, -0.47 + 0.27 * sb, dy) * smooth(1.9, 1.55, a) * (1 - 0.6 * smooth(-0.85, -1, dy));
          // depth cues: eye sockets, smile lines (nose wing -> mouth corner), temple hollows, under-cheekbone shadow
          const socket = 0.11 * gauss(dy - 0.03, 0.075) * gauss(a - 0.4, 0.16);
          const fold = 0.09 * gauss(a - (0.3 + 0.32 * clamp((-dy - 0.36) / 0.2, 0, 1)), 0.035) * smooth(-0.32, -0.38, dy) * smooth(-0.6, -0.54, dy);
          const hollow = 0.05 * gauss(dy + 0.36, 0.1) * gauss(a - 1.05, 0.2);
          const sa = Math.abs(ph > PI ? ph - TAU : ph), hl = hairTheta(sa);        // tapered fade under the hairline
          const fade = 0.55 * smooth(hl + 0.1 * PI, hl - 0.01 * PI, r.t * PI) * smooth(0.7, 1.3, sa);
          const dk = (1 - socket - fold - hollow) * (1 - fade);
          c[0] = (1 - shade) * (1 - 0.22 * st) * dk; c[1] = (1 - blush - shade) * (1 - 0.22 * st) * dk; c[2] = (1 - blush * 1.1 - shade) * (1 - 0.16 * st) * dk;
        },
      });
      add(SK, hp(g), null, B.head);
      // nose: bridge -> tip -> alae
      const NOSE = [
        { th: 0.50, w: 0.0062, d: 0.002 }, { th: 0.54, w: 0.0068, d: 0.0068 }, { th: 0.585, w: 0.0078, d: 0.011 },
        { th: 0.607, w: 0.01, d: 0.0138 }, { th: 0.618, w: 0.0155, d: 0.0104 }, { th: 0.627, w: 0.0138, d: 0.0062 }, { th: 0.631, w: 0.0, d: 0.0 },
      ];
      const nose = loft(resample(NOSE, 2), 10, (r, ph, o) => {
        headPt(r.th * PI, 0, 0, P);
        const s = Math.sin(ph), c = Math.cos(ph);
        o[0] = Math.max(0, r.w) * s; o[1] = P[1]; o[2] = P[2] - Math.max(0, r.d) * 0.35 + Math.max(0, r.d) * c;
      }, { color: (r, ph, p, c) => { const k = r.th > 0.62 && Math.cos(ph) < 0.2 ? 0.55 : 1; c[0] = k; c[1] = k * 0.95; c[2] = k * 0.95; } });
      add(SK, hp(nose), null, B.head);
      // lips + mouth line
      headPt(0.655 * PI, 0, -0.022, P);
      add(SK, hp(ellip(0, 0, 0, 0.0195, 0.0038, 0.0046, 14, 6).rotateX(-0.25).translate(P[0], P[1], P[2])), (x, y, z, o) => { const e = clamp(Math.abs(x) / 0.0195, 0, 1); o[0] = lerp(0.87, 0.96, e * e); o[1] = lerp(0.68, 0.92, e * e); o[2] = lerp(0.66, 0.92, e * e); }, B.head);
      headPt(0.68 * PI, 0, -0.021, P);
      add(SK, hp(ellip(0, 0, 0, 0.0176, 0.0047, 0.0054, 14, 6).rotateX(0.2).translate(P[0], P[1], P[2])), (x, y, z, o) => { const e = clamp(Math.abs(x) / 0.0176, 0, 1); o[0] = lerp(0.89, 0.96, e * e); o[1] = lerp(0.71, 0.92, e * e); o[2] = lerp(0.68, 0.92, e * e); }, B.head);
      {
        const pts = []; for (let i = 0; i <= 6; i++) { const u = i / 6 * 2 - 1; headPt(0.6665 * PI - 0.004 * u * u, u * 0.19, 0.04, P); pts.push([P[0], P[1], P[2]]); }
        add(SK, hp(sweep(pts, { a: 0.0012, b: 0.0012, seg: 4, samples: 8, up: [0, 0, 1] })), [0.6, 0.42, 0.4], B.head);
      }
      // ears with a helix rim
      for (let si = 0; si < 2; si++) {
        const s = SIDES[si];
        headPt(0.535 * PI, s * PI / 2, 0, P);
        const E = [P[0] + s * 0.003, P[1], P[2] - 0.012];
        const orient = (g) => g.rotateX(0.18).rotateY(-s * 0.22).translate(E[0], E[1], E[2]);
        add(SK, hp(orient(ellip(0, 0, 0, 0.0065, 0.029, 0.018, 7, 6))), (x, y, z, o) => { const k = 1 - 0.18 * clamp((Math.abs(x) - Math.abs(E[0])) / 0.006, 0, 1); o[0] = k; o[1] = k * 0.92; o[2] = k * 0.92; }, B.head);
        const rim = []; for (let i = 0; i <= 8; i++) { const u = -0.7 + i / 8 * 3.6; rim.push([s * 0.0045, 0.026 * Math.cos(u), -0.0165 * Math.sin(u)]); }
        add(SK, hp(orient(sweep(rim, { a: 0.003, b: 0.0034, seg: 4, samples: 8, normalFn: (C2, t, o) => o.set(s, 0, 0) }))), null, B.head);
      }
      // eyes: eyeball, iris, pupil, catch-light; eyelids on the blink bone; lashes; brows
      for (let si = 0; si < 2; si++) {
        const s = SIDES[si], ex = s * EC[0], ey = EC[1], ez = EC[2];
        add(EYE, hp(new THREE.SphereGeometry(EYE_R, 8, 6, 0, PI, 0, PI).translate(ex, ey, ez)), [0.93, 0.91, 0.87], B.head);
        const cap = (r, th, col) => add(EYE, hp(new THREE.SphereGeometry(r, 10, 2, 0, TAU, 0, th).rotateX(PI / 2).translate(ex, ey, ez)), col, B.head);
        cap(EYE_R * 1.004, 0.5, (x, y, z, o) => { const d = Math.hypot(x - ex, y - HEAD_Y - ey) / 0.0055; const k = 0.75 + 0.35 * d; o[0] = 0.3 * k; o[1] = 0.19 * k; o[2] = 0.1 * k; });
        cap(EYE_R * 1.008, 0.21, [0.02, 0.015, 0.012]);
        add(FIX, hp(new THREE.SphereGeometry(EYE_R * 1.012, 6, 2, 0, TAU, 0, 0.09).rotateX(PI / 2).rotateY(-0.25).rotateX(-0.3).translate(ex, ey, ez)), [1.6, 1.6, 1.6], B.head);
        // upper lid (blink bone), lower lid
        add(SK, hp(new THREE.SphereGeometry(EYE_R * 1.12, 10, 3, 0, PI, 0, 0.345 * PI).translate(ex, ey, ez)), (x, y, z, o) => { o[0] = 0.95; o[1] = 0.9; o[2] = 0.88; }, B.eyes);
        add(SK, hp(new THREE.SphereGeometry(EYE_R * 1.08, 10, 1, 0, PI, 0.64 * PI, 0.14 * PI).translate(ex, ey, ez)), null, B.head);
        const lash = []; for (let i = 0; i <= 6; i++) { const ph = (0.08 + 0.84 * i / 6) * PI, th = 0.345 * PI + 0.02 * Math.sin(ph); const r = EYE_R * 1.14; lash.push([ex - r * Math.cos(ph) * Math.sin(th), ey + r * Math.cos(th), ez + r * Math.sin(ph) * Math.sin(th)]); }
        add(FIX, hp(sweep(lash, { a: (t) => 0.0007 + 0.0009 * Math.sin(PI * t), b: 0.0009, seg: 4, samples: 8, up: [0, 1, 0] })), [0.05, 0.035, 0.03], B.eyes);
        const brow = []; for (let i = 0; i <= 4; i++) { const u = i / 5; headPt(0.442 * PI - 0.018 * Math.sin(PI * u * 0.9) + 0.008 * u, s * (0.14 + 0.44 * u), 0.012, P); brow.push([P[0], P[1], P[2]]); }
        add(HAIR, hp(sweep(brow, { a: (t) => 0.0032 * Math.sin(PI * (0.14 + 0.78 * t)) + 0.0008, b: 0.0015, seg: 4, samples: 6, normalFn: (C2, t, o) => o.set(C2.x - HC[0], C2.y - HC[1], C2.z - HC[2]) })), null, B.head);
      }
      // hair: a solid textured crop, fuller on top with a lifted fringe, tight at the sides
      const hr = []; for (let i = 0; i <= 22; i++) hr.push({ t: i / 22 });
      const comb = (ph, t) => Math.sin(ph * 14 + t * 8 + Math.sin(ph * 5) * 2.2);
      add(HAIR, hp(loft(hr, 64, (r, phi, o) => {
        const ph = phi > PI ? phi - TAU : phi, t = r.t;
        const top = 0.095 * (1 - smooth(0.24, 0.74, t)) * (0.8 + 0.2 * Math.cos(ph)), fringe = 0.07 * gauss(ph - 0.25, 0.65) * gauss(t - 0.76, 0.2);
        const tex = (0.018 * comb(ph, t) + 0.008 * comb(ph * 2.3 + 1, t * 1.7)) * smooth(0.05, 0.3, t) * (1 - 0.75 * smooth(0.78, 1, t));
        headPt(t * hairTheta(ph) * (1 + 0.005 * Math.sin(ph * 11) * t * t), ph, 0.037 + top + fringe + tex * 0.9, o);
      }, { color: (r, phi, p, c) => { const ph = phi > PI ? phi - TAU : phi, t = r.t; c[0] = c[1] = c[2] = (0.92 + 0.34 * comb(ph, t) + 0.16 * comb(ph * 2.3 + 1, t * 1.7)) * (1 - 0.2 * smooth(0.82, 1, t)); } })), null, B.hair);
    }

    // ---------- neck (thick, with sternocleidomastoid ridges running down to the collarbone)
    add(SK, loft(resample(norm([
      { y: 1.40, rx: 0.078, rz: 0.072 }, { y: 1.50, rx: 0.076, rz: 0.071 }, { y: 1.55, rx: 0.065, rz: 0.062, cz: 0.004 }, { y: 1.61, rx: 0.058, rz: 0.055, cz: 0.006 },
    ], { cz: 0 }), 3), 16, (r, phi, o) => bumpRing(r, phi, o, (y, ph) => {
      let a = ph % TAU; if (a < 0) a += TAU; if (a > PI) a = TAU - a;
      const ka = lerp(0.35, 1.25, smooth(1.47, 1.6, y));                 // SCM: from the sternum (front) up behind the ear
      return 0.0045 * gauss(a - ka, 0.22) * smooth(1.46, 1.5, y) * smooth(1.62, 1.57, y) - 0.003 * gauss(a, 0.2) * gauss(y - 1.5, 0.02);
    }), { color: (r, ph, p, c) => { const k = 1 - 0.19 * smooth(1.5, 1.6, r.y); c[0] = k; c[1] = k * 0.975; c[2] = k * 0.965; } }), null, chain([[B.chest, 1.44], [B.neck, 1.49], [B.head, 1.57]]));

    // ---------- fitted athletic tee: hugs the chest, lats and arms; crew-neck rib; PURDUE across the chest
    add(TOP, loft(TORSO, 36, torsoPt, { color: (r, ph, p, c) => {
      let a = ph % TAU; if (a > PI) a = TAU - a;
      // fabric stretched over the pecs reads a touch lighter; soft tension shading under the chest and in the spine groove
      const k = 1 + 0.05 * gauss(r.y - 1.35, 0.05) * gauss(a - 0.5, 0.3) - 0.07 * gauss(r.y - 1.27, 0.018) * gauss(a - 0.5, 0.35) - 0.05 * gauss(a - PI, 0.1) * smooth(1.0, 1.1, r.y);
      c[0] = c[1] = c[2] = r.y < 0.951 ? 0.84 : k;
    } }), null, torsoW);
    {
      const col = []; for (let i = 0; i <= 24; i++) { const a = PI + i / 24 * TAU; /* seam at the back */ col.push([0.078 * Math.sin(a), 1.523 - 0.016 * Math.pow(Math.max(0, Math.cos(a)), 2), 0.073 * Math.cos(a) + 0.002]); }
      add(TOP, sweep(col, { closed: true, a: 0.0068, b: 0.005, seg: 5, samples: 28, normalFn: (Cp, t, o) => o.set(Cp.x, 0, Cp.z) }), [0.88, 0.88, 0.88], chain([[B.chest, 1.48], [B.neck, 1.53]]));
    }
    add(PRINT, patchOn(TORSO, 16, 4, (u, v, o) => { o[0] = 1.305 + 0.082 * v; o[1] = (u - 0.5) * 1.06; }, () => 0.0032, null, torsoSurf), null, torsoW);

    // ---------- arms: muscular bare arms (deltoids under the sleeve, biceps, triceps, forearms, veins), watch, hands
    for (let si = 0; si < 2; si++) {
      const s = SIDES[si], sx = s * BIND[B.armL][0], sz = BIND[B.armL][2];
      const ARM = side(s, 'armL', 'armR'), FORE = side(s, 'foreL', 'foreR'), HAND = side(s, 'handL', 'handR'), FING = side(s, 'fingL', 'fingR');
      const armW = chain([[FORE, 1.1], [ARM, 1.19], [ARM, 1.38], [side(s, 'clavL', 'clavR'), 1.476]]);
      const ar = []; for (let i = 0; i <= 44; i++) ar.push({ y: lerp(0.872, 1.405, i / 44) });
      add(ARMS, loft(ar, 20, (r, phi, o) => armPt(s, r.y, phi, 0, o), { color: (r, phi, p, c) => {
        const cs = Math.cos(phi), sn = Math.sin(phi);
        // crease in the elbow pit, a little shading where biceps meet triceps, warmer knuckle-side wrist
        const k = 1 - 0.09 * gauss(r.y - 1.145, 0.022) * Math.max(0, cs) - 0.04 * gauss(Math.abs(sn) - 1, 0.25) * gauss(r.y - 1.27, 0.06);
        c[0] = k; c[1] = k * (1 - 0.02 * gauss(r.y - 1.145, 0.03)); c[2] = k;
      } }), null, armW);
      // sleeve: hugs the arm, rib hem at mid-biceps
      const sl = []; for (let i = 0; i <= 18; i++) sl.push({ y: lerp(1.285, 1.48, i / 18) });
      add(TOP, loft(sl, 24, (r, phi, o) => armPt(s, r.y, phi, r.y < 1.3 ? 0.0042 : 0.0058 + 0.002 * smooth(1.33, 1.42, r.y), o), {
        color: (r, phi, p, c) => { const hem = r.y < 1.302 ? 0.86 : 1; const tension = 1 + 0.04 * gauss(r.y - 1.41, 0.04) * Math.max(0, Math.sin(phi)); c[0] = c[1] = c[2] = hem * tension; },
      }), null, armW);
      // veins: cephalic up the forearm and over the biceps, basilic branch on the inner forearm
      const vein = (pts, bone) => {
        const P3 = pts.map(([y, ph]) => armPt(s, y, ph, 0.0002, [0, 0, 0]));
        add(ARMS, sweep(P3, { a: 0.0017, b: 0.0011, seg: 4, samples: 14, normalFn: (Cp, t, o) => o.set(Cp.x - sx, 0, Cp.z - sz) }), [0.97, 0.95, 0.98], bone);
      };
      vein([[0.905, 0.25], [0.96, 0.32], [1.01, 0.22], [1.06, 0.3], [1.11, 0.12]], armW);
      vein([[0.94, -0.5], [0.99, -0.42], [1.035, -0.25], [1.08, -0.05], [1.12, 0.05]], armW);
      vein([[1.17, 0.42], [1.21, 0.35], [1.25, 0.42], [1.28, 0.36]], armW);
      if (s > 0) { // watch, sized to the wrist
        const [wrx, wrz] = armBase(0.902);
        add(FIX, new THREE.TorusGeometry(1, 0.17, 4, 14).rotateX(PI / 2).scale(wrx + 0.0035, 0.03, wrz + 0.003).translate(sx, 0.902, sz), [0.08, 0.08, 0.09], FORE);
        add(FIX, new THREE.CylinderGeometry(0.0115, 0.0115, 0.006, 12).rotateZ(PI / 2).translate(sx + s * (wrx + 0.004), 0.902, sz), (x, y, z, o) => { const rim = Math.hypot(y - 0.902, z - sz) > 0.0085 || Math.abs(x - sx) < wrx + 0.005 ? 1 : 0; o[0] = rim ? 0.78 : 0.1; o[1] = rim ? 0.66 : 0.12; o[2] = rim ? 0.45 : 0.14; }, FORE);
      }
      const wy = BIND[HAND][1], hk = [];
      // palm (hand-bone local, palm faces -s*x)
      hk.push([loft(resample(norm([
        { y: 0.004, rx: 0.017, rz: 0.025 }, { y: -0.03, rx: 0.016, rz: 0.036, cx: -s * 0.002 }, { y: -0.075, rx: 0.0145, rz: 0.041, cx: -s * 0.004 }, { y: -0.094, rx: 0.012, rz: 0.038, cx: -s * 0.005 },
      ], { cx: 0, p: 2.4 }), 2), 8, ringY), HAND]);
      // fingers: knuckle -> proximal -> curled distal (finger bone, local origin at the knuckles)
      const fz = [0.027, 0.009, -0.009, -0.026], fl = [0.07, 0.077, 0.072, 0.057];
      for (let f = 0; f < 4; f++) {
        const L = fl[f], z0 = fz[f] * 0.97, k0 = -0.092;
        hk.push([sweep([[-s * 0.004, k0 + 0.006, z0], [-s * 0.005, k0 - L * 0.45, z0], [-s * 0.014, k0 - L * 0.8, z0 * 0.98], [-s * 0.024, k0 - L * 0.97, z0 * 0.96]],
          { a: (t) => 0.0084 - 0.0016 * t, b: (t) => (t > 0.9 ? 0.0074 * Math.sqrt(Math.max(0, (1 - t) / 0.1)) + 0.0012 : 0.0076 - 0.001 * t), seg: 4, samples: 5, up: [s, 0, 0] }), FING]);
      }
      hk.push([sweep([[-s * 0.006, -0.012, 0.022], [-s * 0.016, -0.036, 0.038], [-s * 0.024, -0.058, 0.044], [-s * 0.028, -0.07, 0.042]],
        { a: (t) => 0.0102 - 0.002 * t, b: (t) => (t > 0.9 ? 0.0092 * Math.sqrt(Math.max(0, (1 - t) / 0.1)) + 0.001 : 0.0092), seg: 4, samples: 5, up: [s, 0, 0] }), HAND]);
      for (const [g, bone] of hk) add(HANDS, g.translate(sx, wy, sz), (x, y, z, o) => { const tip = clamp((wy - 0.14 - y) / 0.03, 0, 1); o[1] = 1 - 0.05 * tip; o[2] = 1 - 0.07 * tip; }, bone);
    }

    // ---------- jeans: seat, legs with side seams + inseams, rolled hems, back-pocket stitching
    add(PANTS, loft(PELVIS, 14, ringY), null, (y, x) => {
      W[0] = B.hips; W[1] = x >= 0 ? B.thighL : B.thighR; W[2] = 0.45 * smooth(0.89, 0.80, y) * smooth(0.0, 0.07, Math.abs(x));
    });
    const pelvisW = (y, x) => { W[0] = B.hips; W[1] = x >= 0 ? B.thighL : B.thighR; W[2] = 0.45 * smooth(0.89, 0.80, y) * smooth(0.0, 0.07, Math.abs(x)); };
    for (let si = 0; si < 2; si++) {
      const s = SIDES[si];
      const TH = side(s, 'thighL', 'thighR'), SH = side(s, 'shinL', 'shinR'), legW = chain([[SH, 0.465], [TH, 0.545]]);
      const LT = legTable(s);
      add(PANTS, loft(LT, 10, ringY, {
        color: (r, ph, p, c) => { // rolled hem darker; denim fade on the thigh/knee fronts
          let k = r.y < 0.13 ? 0.78 : 1;
          const front = Math.max(0, Math.cos(ph));
          k *= 1 + 0.12 * front * front * (gauss(r.y - 0.72, 0.12) + 0.6 * gauss(r.y - 0.5, 0.06));
          c[0] = c[1] = c[2] = k;
        },
      }), null, legW);
      for (const ph of [s * PI / 2, -s * PI / 2]) { // outer seam + inseam
        const pts = []; for (let i = 0; i <= 8; i++) { const y = lerp(0.14, ph * s > 0 ? 0.86 : 0.8, i / 8); surfAt(LT, y, ph, P); pts.push([P[0] + Math.sign(P[0] - s * HX) * 0.0012, y, P[2]]); }
        add(PANTS, sweep(pts, { a: 0.0018, b: 0.0012, seg: 3, samples: 10, normalFn: (Cp, t, o) => o.set(Cp.x - s * HX, 0, 0) }), [0.62, 0.62, 0.62], legW);
      }
      const pk = []; for (let i = 0; i <= 6; i++) { const u = i / 6; const y = 0.892 - 0.062 * Math.sin(PI * u); surfAt(PELVIS, y, s * (2.55 + 0.42 * (u - 0.5) * 2) * 1, P); pk.push([P[0], y, P[2] - 0.0012]); }
      add(PANTS, sweep(pk, { a: 0.0016, b: 0.0012, seg: 3, samples: 10, normalFn: (Cp, t, o) => o.set(Cp.x, 0, Cp.z) }), [0.6, 0.6, 0.6], pelvisW);
    }

    // ---------- sneakers
    for (let si = 0; si < 2; si++) {
      const s = SIDES[si];
      const FOOT = side(s, 'footL', 'footR'), TOE = side(s, 'toeL', 'toeR'), cx = s * (HX + 0.002);
      const fw = (z) => { W[0] = FOOT; W[1] = TOE; W[2] = smooth(0.085, 0.145, z); };
      const shoePt = (r, ph, o) => {
        const sn = Math.sin(ph), cs = Math.cos(ph), h = (r.yt - r.yb) / 2;
        o[0] = cx + r.w * sexp(sn, r.p) * (sn * s < 0 ? 1.0 : 0.94); o[1] = r.yb + h + h * sexp(cs, r.p); o[2] = r.z;
      };
      const up = resample([
        { z: -0.086, w: 0.0, yb: 0.04, yt: 0.07, p: 2.4 },
        { z: -0.083, w: 0.026, yb: 0.022, yt: 0.098, p: 2.4 }, { z: -0.07, w: 0.038, yb: 0.02, yt: 0.112, p: 2.6 }, { z: -0.04, w: 0.043, yb: 0.02, yt: 0.12, p: 2.6 },
        { z: -0.005, w: 0.045, yb: 0.02, yt: 0.117, p: 2.6 }, { z: 0.035, w: 0.048, yb: 0.02, yt: 0.098, p: 2.6 }, { z: 0.085, w: 0.05, yb: 0.02, yt: 0.077, p: 2.6 },
        { z: 0.135, w: 0.049, yb: 0.02, yt: 0.064, p: 2.6 }, { z: 0.172, w: 0.042, yb: 0.022, yt: 0.056, p: 2.5 }, { z: 0.196, w: 0.027, yb: 0.025, yt: 0.05, p: 2.3 },
        { z: 0.204, w: 0.0, yb: 0.032, yt: 0.044, p: 2 },
      ], 1);
      add(SHOE, loft(up, 12, shoePt, { color: (r, ph, p, c) => {
        let k = (r.z > 0.135 && p[1] < 0.07) || (r.z < -0.035 && p[1] < 0.088) ? 0.82 : 1;     // toe cap + heel counter
        if (r.z > -0.02 && r.z < 0.11 && p[1] > 0.035 && p[1] < 0.06 && Math.abs(Math.sin(ph)) > 0.8) k *= 0.9; // side panel
        c[0] = c[1] = c[2] = k;
      } }), null, fw, 'z');
      const sole = resample([
        { z: -0.093, w: 0.0, yb: 0.004, yt: 0.026, p: 4 }, { z: -0.09, w: 0.033, yb: 0.0, yt: 0.03, p: 4 }, { z: -0.07, w: 0.046, yb: 0.0, yt: 0.031, p: 4 },
        { z: 0.0, w: 0.049, yb: 0.0, yt: 0.03, p: 4 }, { z: 0.085, w: 0.057, yb: 0.0, yt: 0.029, p: 4 }, { z: 0.15, w: 0.055, yb: 0.003, yt: 0.03, p: 4 },
        { z: 0.193, w: 0.041, yb: 0.01, yt: 0.033, p: 3.5 }, { z: 0.212, w: 0.021, yb: 0.017, yt: 0.035, p: 3 }, { z: 0.216, w: 0.0, yb: 0.022, yt: 0.034, p: 2 },
      ], 1);
      add(FIX, loft(sole, 10, shoePt, { color: (r, ph, p, c) => { const out = p[1] < r.yb + 0.007, line = Math.abs(p[1] - 0.02) < 0.002; c[0] = out ? 0.34 : line ? 0.78 : 0.95; c[1] = out ? 0.34 : line ? 0.77 : 0.94; c[2] = out ? 0.36 : line ? 0.74 : 0.91; } }), null, fw, 'z');
      add(SHOE, ellip(0, 0, 0, 0.028, 0.011, 0.05, 6, 4).rotateX(-0.45).translate(cx, 0.106, 0.0), [0.92, 0.92, 0.92], fw, 'z');
      for (let i = 0; i < 4; i++) {
        const z = -0.002 + i * 0.026, y = 0.117 - i * 0.012;
        add(FIX, rbox(0.044, 0.005, 0.008).rotateX(0.45).rotateY((i % 2 ? 1 : -1) * 0.12).translate(cx, y, z), [0.97, 0.96, 0.94], fw, 'z');
      }
      add(FIX, rbox(0.018, 0.03, 0.01).translate(cx, 0.098, -0.086), [0.78, 0.64, 0.38], fw, 'z');
    }

    const g = mergeGeometries(parts, false);
    const m = new THREE.SkinnedMesh(g, this.mats.body);
    m.name = 'character_body'; m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false;
    this.root.add(m); m.bind(this.skeleton, new THREE.Matrix4());
    this.body = m;
  }

  // puffer coat, worn over the tee when it snows: quilted baffles, stand collar, zip, welt pockets, small chest print
  _buildCoat() {
    const parts = [], P = [0, 0, 0], N = [0, 0, 0];
    const add = (slot, g, col, wf) => parts.push(prep(g, col, wf, undefined, slot));
    const baffle = (y) => Math.pow(Math.abs(Math.sin(PI * (y - 0.955) / 0.092)), 0.45);
    const fill = (y) => (y < 0.955 ? 0.017 : y > 1.47 ? 0.013 : 0.015 + 0.012 * baffle(y));
    const shade = (y) => (y < 0.955 ? 0.72 : y > 1.47 ? 0.95 : 0.74 + 0.26 * baffle(y));
    const onBody = (y, ph, off, out) => {
      surfAt(TORSO, y, ph, out, N);
      const d = off + 0.8 * Math.max(0, torsoBump(y, ph));
      out[0] += N[0] * d; out[2] += N[2] * d; return out;
    };
    const rr = []; for (let i = 0; i <= 56; i++) rr.push({ y: lerp(0.9, 1.522, i / 56) });
    add(ARMS, loft(rr, 44, (r, ph, o) => onBody(r.y, ph, fill(r.y), o), { color: (r, ph, p, c) => { c[0] = c[1] = c[2] = shade(r.y); } }), null, torsoW);
    // stand collar, lined dark inside the rim
    const col = resample(norm([{ y: 1.498, rx: 0.102, rz: 0.09 }, { y: 1.53, rx: 0.09, rz: 0.085 }, { y: 1.562, rx: 0.082, rz: 0.079 }, { y: 1.566, rx: 0.072, rz: 0.069 }, { y: 1.545, rx: 0.069, rz: 0.066 }], { cz: 0.002 }), 1);
    add(ARMS, loft(col, 32, ringY, { color: (r, ph, p, c) => { c[0] = c[1] = c[2] = r.rx < 0.075 ? 0.55 : 0.92; } }), null, chain([[B.chest, 1.49], [B.neck, 1.56]]));
    const line = (pts, a, b, color, wf) => add(FIX, sweep(pts, { a, b, seg: 4, samples: 20, normalFn: (C2, t, o) => o.set(C2.x, 0, C2.z) }), color, wf);
    const zip = []; for (let i = 0; i <= 12; i++) { const y = lerp(0.91, 1.5, i / 12); onBody(y, 0, fill(y) + 0.0025, P); zip.push([0, y, P[2]]); }
    zip.push([0, 1.532, 0.0895], [0, 1.56, 0.0828]);
    line(zip, 0.0045, 0.0022, [0.05, 0.05, 0.055], torsoW);
    add(FIX, rbox(0.009, 0.026, 0.004).translate(0, 1.478, zip[11][2] + 0.004), [0.62, 0.48, 0.22], B.chest);
    for (const s of SIDES) {
      const welt = []; for (let i = 0; i <= 5; i++) { const t = i / 5, y = lerp(1.01, 1.13, t); onBody(y, s * lerp(0.95, 0.62, t), fill(y) + 0.003, P); welt.push([P[0], y, P[2]]); }
      line(welt, 0.004, 0.0022, [0.04, 0.04, 0.045], torsoW);
    }
    // old-gold hem piping and sleeve bands, so he still reads against a night sky
    const band = (y0, y1) => loft([{ y: y0 }, { y: y1 }], 44, (r, ph, o) => onBody(r.y, ph, fill(r.y) + 0.0022, o));
    add(FIX, band(0.946, 0.962), [0.6, 0.45, 0.2], torsoW);
    add(PRINT, patchOn(TORSO, 12, 4, (u, v, o) => { o[0] = 1.33 + 0.042 * v; o[1] = 0.11 + 0.39 * u; }, () => 0.033, null, torsoSurf), null, torsoW);
    // sleeves to the wrist with ribbed cuffs
    for (let si = 0; si < 2; si++) {
      const s = SIDES[si];
      const w = chain([[side(s, 'foreL', 'foreR'), 1.1], [side(s, 'armL', 'armR'), 1.19], [side(s, 'armL', 'armR'), 1.38], [side(s, 'clavL', 'clavR'), 1.476]]);
      const q = (y) => Math.pow(Math.abs(Math.sin(PI * (y - 0.945) / 0.106)), 0.45);
      const sl = []; for (let i = 0; i <= 52; i++) sl.push({ y: lerp(0.915, 1.474, i / 52) });
      const puff = (y) => (y < 0.945 ? 0.006 : 0.01 + 0.0065 * q(y));
      add(ARMS, loft(sl, 24, (r, phi, o) => armPt(s, r.y, phi, puff(r.y), o), { color: (r, ph, p, c) => { c[0] = c[1] = c[2] = r.y < 0.945 ? 0.68 : 0.76 + 0.24 * q(r.y); } }), null, w);
      for (const y0 of [1.286, 1.316]) add(FIX, loft([{ y: y0 }, { y: y0 + 0.015 }], 24, (r, phi, o) => armPt(s, r.y, phi, puff(r.y) + 0.0022, o)), [0.6, 0.45, 0.2], w);
    }
    const g = mergeGeometries(parts, false);
    const m = new THREE.SkinnedMesh(g, this.mats.body);
    m.name = 'character_coat'; m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; m.visible = false;
    this.root.add(m); m.bind(this.skeleton, new THREE.Matrix4());
    this.coat = m;
  }

  // backpack moulded to the back; a second copy sits further out over the coat
  _buildPack() {
    this.packGeo = [this._packGeometry(0.004, 0.008), this._packGeometry(0.03, 0.036)];
    this.pack = new THREE.Mesh(this.packGeo[0], this.mats.pack);
    this.pack.name = 'backpack'; this.pack.castShadow = this.pack.receiveShadow = true;
    this.bones[B.chest].add(this.pack);
  }

  _packGeometry(off, strapOff) {
    const C = BIND[B.chest][1];
    const dark = [0.022, 0.023, 0.028], mid = [0.036, 0.038, 0.046], gold = [0.6, 0.45, 0.2], strapC = [0.014, 0.014, 0.017];
    const pcs = [], P = (g, c) => pcs.push(prep(g, c)), tp = [0, 0, 0], tn = [0, 0, 0];
    const back = (y) => surfAt(TORSO, y, PI, tp)[2] - off;
    // cross sections that hug the spine: the front face of every ring rests on the back
    const hug = (keys, extra = 0) => resample(norm(keys.map((k) => ({ ...k, cz: back(k.y) - k.rz - extra })), { p: 3.2 }), 2);
    const BODY = [{ y: 1.03, rx: 0, rz: 0.001 }, { y: 1.036, rx: 0.105, rz: 0.04 }, { y: 1.07, rx: 0.138, rz: 0.062 }, { y: 1.14, rx: 0.144, rz: 0.068 },
      { y: 1.27, rx: 0.14, rz: 0.064 }, { y: 1.35, rx: 0.13, rz: 0.057 }, { y: 1.405, rx: 0.108, rz: 0.044 }, { y: 1.436, rx: 0.07, rz: 0.028 }, { y: 1.446, rx: 0, rz: 0.001 }];
    P(loft(hug(BODY), 24, ringY), dark);
    P(loft(hug([{ y: 1.052, rx: 0, rz: 0.001 }, { y: 1.058, rx: 0.09, rz: 0.018 }, { y: 1.085, rx: 0.112, rz: 0.026 }, { y: 1.205, rx: 0.108, rz: 0.026 }, { y: 1.235, rx: 0.088, rz: 0.018 }, { y: 1.242, rx: 0, rz: 0.001 }], 0.116), 18, ringY), mid);
    const rear = (y, more) => back(y) - 0.132 - more;
    const arc = (pts, a, c) => P(sweep(pts, { a, b: a * 0.7, seg: 4, samples: 14, up: [0, 0, -1] }), c);
    arc([[-0.098, 1.2, rear(1.2, 0.05)], [-0.06, 1.225, rear(1.225, 0.046)], [0, 1.233, rear(1.233, 0.044)], [0.06, 1.225, rear(1.225, 0.046)], [0.098, 1.2, rear(1.2, 0.05)]], 0.0042, gold);
    arc([[-0.104, 1.315, rear(1.315, -0.016)], [-0.06, 1.35, rear(1.35, -0.012)], [0, 1.362, rear(1.362, -0.016)], [0.06, 1.35, rear(1.35, -0.012)], [0.104, 1.315, rear(1.315, -0.016)]], 0.0038, strapC);
    P(rbox(0.046, 0.03, 0.006).translate(0, 1.135, rear(1.135, 0.052)), gold);
    P(new THREE.CylinderGeometry(0.03, 0.028, 0.17, 12).translate(0.158, 1.13, back(1.13) - 0.066), mid);
    P(new THREE.CylinderGeometry(0.022, 0.022, 0.07, 10).translate(0.158, 1.245, back(1.245) - 0.066), gold);
    P(sweep([[-0.042, 1.43, back(1.43) - 0.022], [-0.032, 1.47, back(1.45) - 0.024], [0.032, 1.47, back(1.45) - 0.024], [0.042, 1.43, back(1.43) - 0.022]], { a: 0.009, b: 0.006, seg: 5, samples: 8, up: [0, 0, 1] }), strapC);
    for (let si = 0; si < 2; si++) {
      const s = SIDES[si];
      const on = (y, ph, extra = 0) => { torsoSurf(TORSO, y, s * ph, tp, tn); const d = strapOff + extra; return [tp[0] + tn[0] * d, y, tp[2] + tn[2] * d]; };
      const pts = [
        [s * 0.105, 1.39, back(1.39) - 0.012], on(1.462, PI - 0.62), [s * 0.128, 1.49 + strapOff, -0.006], on(1.462, 0.6), on(1.40, 0.6),
        on(1.30, 0.66), on(1.19, 0.72), on(1.095, 0.9), on(1.055, 1.5), on(1.05, 2.25), [s * 0.12, 1.055, back(1.055) - 0.02],
      ];
      P(sweep(pts, { a: 0.022, b: 0.0055, p: 3, seg: 4, samples: 34, phi0: PI / 4, normalFn: (Cp, t, o) => o.set(Cp.x, (Cp.y - 1.3) * 1.6, Cp.z) }), strapC);
      const bk = on(1.22, 0.7, 0.007);
      P(rbox(0.052, 0.022, 0.008).rotateY(s * 0.55).translate(bk[0], bk[1], bk[2]), [0.12, 0.125, 0.14]);
    }
    return mergeGeometries(pcs, false).translate(0, -C, 0);
  }

  _buildHats() {
    const head = this.bones[B.head], hats = {};
    const crown = (inf, thFront, thBack, seg, rings, col) => {
      const rr = []; for (let i = 0; i <= rings; i++) rr.push({ t: i / rings });
      return loft(rr, seg, (r, phi, o) => {
        const ph = phi > PI ? phi - TAU : phi;
        headPt(r.t * lerp(thBack, thFront, 0.5 + 0.5 * Math.cos(ph)), ph, inf(r.t), o);
      }, { color: col });
    };
    const mk = (pcs, mat, name) => {
      const m = new THREE.Mesh(mergeGeometries(pcs.map((g) => prep(g, null)), false), mat);
      m.name = name; m.castShadow = m.receiveShadow = true; m.visible = false; head.add(m); return m;
    };
    const P = [0, 0, 0];
    const brim = (thF, inf, width, span, droop, thick) => {
      const pts = []; const n = 12;
      for (let i = 0; i <= n; i++) { const ph = (i / n * 2 - 1) * span; headPt(thF, ph, inf, P); const w = width(ph); const l = Math.hypot(P[0], P[2] - HC[2]) || 1; pts.push([P[0] + P[0] / l * w * 0.5, P[1] - droop(ph), P[2] + (P[2] - HC[2]) / l * w * 0.5]); }
      return sweep(pts, { a: (t) => Math.max(0.002, width((t * 2 - 1) * span) * 0.5), b: thick, seg: 6, samples: 16, p: 3, normalFn: (C2, t, o) => o.set(0, 1, 0) });
    };
    const logoP = (th, inf, col, scale = 1) => {
      headPt(th, 0, inf, P);
      const a = -(PI / 2 - th);
      const stem = rbox(0.0085 * scale, 0.036 * scale, 0.004).translate(0.0085 * scale, 0, 0);
      const bowl = new THREE.TorusGeometry(0.0095 * scale, 0.0042 * scale, 4, 8, PI).rotateZ(-PI / 2).translate(0.0085 * scale, 0.0085 * scale, 0);
      const bar = rbox(0.008 * scale, 0.0085 * scale, 0.004).translate(0.004 * scale, 0.0085 * scale + 0.0095 * scale, 0);
      const bar2 = rbox(0.008 * scale, 0.0085 * scale, 0.004).translate(0.004 * scale, 0.0085 * scale - 0.0095 * scale, 0);
      return [stem, bowl, bar, bar2].map((g) => prep(g.translate(-0.002 * scale, 0, 0).rotateX(a).translate(P[0], P[1], P[2]), col));
    };
    {
      const capC = [0.07, 0.07, 0.08];
      const pcs = [prep(crown((t) => 0.19 - 0.03 * t * t, 0.38 * PI, 0.5 * PI, 26, 8, (r, ph, p, c) => { const k = r.t > 0.9 ? 0.75 : 1; c[0] = capC[0] * k; c[1] = capC[1] * k; c[2] = capC[2] * k; }), null)];
      pcs.push(prep(brim(0.38 * PI, 0.16, (ph) => 0.08 * Math.pow(Math.max(0, Math.cos(ph * 1.15)), 0.6), 1.25, (ph) => 0.006 + 0.012 * ph * ph, 0.0045), capC));
      headPt(0, 0, 0.19, P); pcs.push(prep(ellip(P[0], P[1] + 0.002, P[2], 0.01, 0.006, 0.01, 8, 4), capC));
      pcs.push(...logoP(0.24 * PI, 0.195, [0.81, 0.69, 0.47]));
      hats.cap = mk(pcs, this.mats.cap, 'hat_cap');
    }
    {
      const hc = [0.86, 0.6, 0.16];
      const pcs = [prep(crown((t) => 0.225 - 0.015 * t, 0.4 * PI, 0.5 * PI, 26, 8, null), hc)];
      const ridge = []; for (let i = 0; i <= 10; i++) { const u = i / 10, th = (u * 2 - 1) * 0.36 * PI; headPt(Math.abs(th), th < 0 ? PI : 0, 0.227, P); ridge.push([P[0], P[1], P[2]]); }
      pcs.push(prep(sweep(ridge, { a: 0.012, b: 0.013, seg: 6, samples: 14, normalFn: (C2, t, o) => o.set(C2.x - HC[0], C2.y - HC[1], C2.z - HC[2]) }), hc));
      const wf = (ph) => 0.012 + 0.05 * Math.max(0, Math.cos(ph)) ** 2 + 0.02 * Math.max(0, -Math.cos(ph));
      const rim = []; for (let i = 0; i < 24; i++) { const ph = i / 24 * TAU; const w = wf(ph); headPt(lerp(0.5 * PI, 0.4 * PI, 0.5 + 0.5 * Math.cos(ph)), ph, 0.21, P); const l = Math.hypot(P[0], P[2] - HC[2]); rim.push([P[0] + P[0] / l * w * 0.5, P[1] - 0.004, P[2] + (P[2] - HC[2]) / l * w * 0.5]); }
      pcs.push(prep(sweep(rim, { closed: true, a: (t) => 0.5 * wf(t * TAU), b: 0.0045, p: 3, seg: 5, samples: 28, normalFn: (C2, t, o) => o.set(0, 1, 0) }), hc));
      pcs.push(...logoP(0.27 * PI, 0.228, [0.08, 0.08, 0.08], 0.95));
      hats.hardhat = mk(pcs, this.mats.hard, 'hat_hardhat');
    }
    {
      const rx = HR[0] * 1.2, rzf = HR[2] * 1.14, rzb = HR[2] * 1.2;
      const rr = resample([
        { y: 0.1, k: 1.0 }, { y: 0.135, k: 1.06 }, { y: 0.17, k: 1.1 }, { y: 0.19, k: 1.06 }, { y: 0.201, k: 0.72 }, { y: 0.205, k: 0 },
      ], 3);
      const g = loft(rr, 28, (r, phi, o) => { const sn = Math.sin(phi), cs = Math.cos(phi); o[0] = sn * rx * r.k; o[1] = r.y + 0.008 * cs * (r.y - 0.1) / 0.1; o[2] = HC[2] + 0.004 + cs * (cs > 0 ? rzf : rzb) * r.k; },
        { color: (r, ph, p, c) => { const k = r.y < 0.112 ? 0.55 : 1; c[0] = c[1] = c[2] = k; } });
      const pcs = [prep(g, null)];
      const b = brim(0.39 * PI, 0.16, (ph) => 0.052 * Math.pow(Math.max(0, Math.cos(ph * 1.25)), 0.6), 1.12, (ph) => 0.008 + 0.006 * ph * ph, 0.004);
      const uv = b.attributes.uv.array; for (let i = 0; i < uv.length; i += 2) { uv[i] = 0.02; uv[i + 1] = 0.5; }
      pcs.push(prep(b, [0.7, 0.7, 0.7]));
      hats.engineer = mk(pcs, this.mats.eng, 'hat_engineer');
    }
    this.hats = hats;
  }

  // ============================================================ extra looks (customisation menu)
  // beanie hat, hairstyles (buzz / crop / curly / bun / ponytail / long), glasses. All rigid on the head bone,
  // hair pieces share a hair-coloured material set in apply().
  _buildExtras() {
    const head = this.bones[B.head], P = [0, 0, 0];
    this.mats.hairX = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, side: THREE.DoubleSide });
    this.mats.frame = new THREE.MeshStandardMaterial({ color: '#111214', roughness: 0.35, metalness: 0.3 });
    this.mats.lens = new THREE.MeshStandardMaterial({ color: '#9fb4c4', roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.22, depthWrite: false });
    const mk = (pcs, mat, name, cast = true) => {
      const m = new THREE.Mesh(mergeGeometries(pcs.map((g) => prep(g, null)), false), mat);
      m.name = name; m.castShadow = cast; m.receiveShadow = true; m.visible = false; head.add(m); return m;
    };
    const capLoft = (thAt, inf, seg, rings, col) => {
      const rr = []; for (let i = 0; i <= rings; i++) rr.push({ t: i / rings });
      return loft(rr, seg, (r, phi, o) => { const ph = phi > PI ? phi - TAU : phi; headPt(r.t * thAt(ph), ph, inf(r.t, ph), o); }, { color: col });
    };
    const frontBack = (f, b) => (ph) => lerp(b, f, 0.5 + 0.5 * Math.cos(ph));
    // ---- beanie: black knit with a folded gold-striped cuff and a gold pom
    {
      const pcs = [prep(capLoft(frontBack(0.39 * PI, 0.53 * PI), (t) => 0.2 - 0.07 * t + 0.025 * (t > 0.72 ? 1 : 0), 28, 12,
        (r, ph, p, c) => { const k = r.t > 0.72 ? (r.t > 0.8 && r.t < 0.86 ? -1 : 0.8 + 0.12 * Math.abs(Math.sin(ph * 24))) : 0.9 + 0.1 * Math.abs(Math.sin(ph * 30));
          if (k < 0) { c[0] = 0.6; c[1] = 0.47; c[2] = 0.26; } else { c[0] = c[1] = c[2] = 0.028 * k; } }), null)];
      headPt(0, 0, 0.2, P); pcs.push(prep(new THREE.IcosahedronGeometry(0.04, 1).translate(P[0], P[1] + 0.03, P[2]), (x, y, z, o) => { const k = 0.8 + 0.3 * Math.abs(Math.sin(x * 400 + y * 300)); o[0] = 0.6 * k; o[1] = 0.47 * k; o[2] = 0.26 * k; }));
      this.hats.beanie = mk(pcs, this.mats.cap, 'hat_beanie');
    }
    // ---- bucket hat: soft old-gold crown, a downturned brim (truncated cone, tilted with the rim line)
    {
      const gold = [0.47, 0.35, 0.18];
      this.mats.capD = this.mats.capD || new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
      const pcs = [prep(capLoft(frontBack(0.41 * PI, 0.5 * PI), (t) => 0.17 - 0.03 * t, 26, 8, null), gold)];
      headPt(0.41 * PI, 0, 0.17, P); const yF = P[1], zF = P[2]; headPt(0.5 * PI, PI, 0.17, P); const yB = P[1], zB = P[2];
      headPt(0.455 * PI, PI / 2, 0.17, P); const rx = P[0];
      const rz = (zF - zB) / 2, cz = (zF + zB) / 2, tilt = Math.atan2(yF - yB, zF - zB);
      const brim = new THREE.CylinderGeometry(1, 1.38, 0.045, 36, 1, true).translate(0, -0.0225, 0).scale(rx, 1, rz).rotateX(-tilt).translate(0, (yF + yB) / 2 + 0.004, cz);
      const band = new THREE.CylinderGeometry(1.005, 1.005, 0.018, 36, 1, true).translate(0, 0.009, 0).scale(rx, 1, rz).rotateX(-tilt).translate(0, (yF + yB) / 2 + 0.004, cz);
      const mb = new THREE.Mesh(mergeGeometries([prep(brim, gold), prep(band, [0.05, 0.05, 0.05])].map((g) => prep(g, null)), false), this.mats.capD);
      mb.castShadow = true; mb.receiveShadow = true;
      this.hats.bucket = mk(pcs, this.mats.cap, 'hat_bucket'); this.hats.bucket.add(mb);
    }
    // ---- hairstyles
    const hairCol = (x, y, z, o) => { const k = 0.72 + 0.22 * (0.5 + 0.5 * Math.sin(x * 260 + z * 170 + y * 90)); o[0] = o[1] = o[2] = k; };
    const hair = {};
    { // curly / afro volume: lumpy shell, hairline kept above the brow
      const g = capLoft(frontBack(0.36 * PI, 0.6 * PI), (t, ph) => 0.4 * (1 - 0.5 * t * t * t) + 0.05 * Math.sin(ph * 9 + t * 11) * Math.sin(t * 13 + ph * 3), 36, 14, null);
      const pcs = [prep(g, hairCol)];
      // tight curl clusters scattered over the volume
      let sd = 7; const rr = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < 150; i++) {
        const ph = (rr() * 2 - 1) * PI, t = Math.sqrt(rr()) * 0.98, th = t * lerp(0.6 * PI, 0.36 * PI, 0.5 + 0.5 * Math.cos(ph));
        headPt(th, ph, 0.4 * (1 - 0.5 * t * t * t) + 0.01, P);
        const r = 0.014 + rr() * 0.01;
        pcs.push(prep(new THREE.IcosahedronGeometry(r, 1).translate(P[0], P[1], P[2]), (x, y, z, o) => { o[0] = o[1] = o[2] = 0.7 + 0.3 * rr(); }));
      }
      hair.curly = mk(pcs, this.mats.hairX, 'hair_curly');
    }
    { // bun high on the back of the crown
      headPt(0.24 * PI, PI, 0.26, P);
      const g = new THREE.IcosahedronGeometry(0.046, 2).translate(P[0], P[1], P[2]);
      headPt(0.3 * PI, PI, 0.1, P);
      hair.bun = mk([prep(g, hairCol), prep(new THREE.TorusGeometry(0.03, 0.007, 5, 12).rotateX(0.9).translate(P[0], P[1] + 0.012, P[2] - 0.012), [0.15, 0.15, 0.16])], this.mats.hairX, 'hair_bun');
    }
    { // ponytail: tie at the back, tapered tail falling to the shoulders
      headPt(0.42 * PI, PI, 0.1, P); const T0 = [P[0], P[1], P[2]];
      const pts = [T0, [0, T0[1] - 0.03, T0[2] - 0.045], [0, T0[1] - 0.12, T0[2] - 0.06], [0, T0[1] - 0.21, T0[2] - 0.045], [0, T0[1] - 0.27, T0[2] - 0.03]];
      const tail = sweep(pts, { a: (t) => 0.026 * (1 - 0.7 * t) + 0.006 + 0.01 * Math.sin(t * PI), b: (t) => 0.02 * (1 - 0.65 * t) + 0.005, seg: 8, samples: 14, normalFn: (C2, t, o) => o.set(1, 0, 0) });
      hair.ponytail = mk([prep(tail, hairCol), prep(new THREE.TorusGeometry(0.02, 0.006, 5, 10).rotateX(1.2).translate(T0[0], T0[1] - 0.005, T0[2] - 0.012), [0.75, 0.62, 0.38])], this.mats.hairX, 'hair_ponytail');
    }
    { // long: fuller shell over the crown and sides, then a curtain down the back to the shoulder blades
      const shell = capLoft(frontBack(0.38 * PI, 0.62 * PI), (t) => 0.1 * (1 - 0.3 * t) + 0.012, 32, 12, null);
      const sides = []; for (let i = 0; i <= 8; i++) sides.push({ t: i / 8 });
      const curtain = loft(sides, 24, (r, phi, o) => {
        const ph = PI * 0.5 + (phi / TAU) * PI;          // back half, ear to ear
        headPt(lerp(0.58 * PI, 0.5 * PI, Math.max(0, Math.cos(ph - PI)) * 0), ph, 0.1, o);
        const drop = r.t * 0.26, flare = 1 + 0.25 * r.t;
        o[0] *= flare * (1 - 0.15 * r.t); o[1] -= drop; o[2] = HC[2] + (o[2] - HC[2]) * flare - 0.02 * r.t;
        o[0] += 0.004 * Math.sin(ph * 14 + r.t * 6);
      });
      hair.long = mk([prep(shell, hairCol), prep(curtain, hairCol)], this.mats.hairX, 'hair_long');
    }
    this.hairX = hair;
    // ---- glasses: rounded rectangular frames, lenses, bridge and temples back to the ears
    {
      const pcs = [], lens = [];
      const ex = EYE_S[0], ey = EYE_S[1] + 0.002, ez = EYE_S[2] + 0.016;
      for (const s of [-1, 1]) {
        const ring = new THREE.TorusGeometry(0.019, 0.0024, 4, 18); ring.scale(1.12, 0.84, 1);
        pcs.push(ring.rotateY(s * 0.12).translate(s * ex, ey, ez));
        lens.push(new THREE.CircleGeometry(0.019, 18).scale(1.12, 0.84, 1).rotateY(s * 0.12).translate(s * ex, ey, ez - 0.001));
        headPt(0.52 * PI, s * 1.5, 0.06, P);
        const a = new THREE.Vector3(s * (ex + 0.021), ey + 0.004, ez - 0.004), b2 = new THREE.Vector3(P[0], P[1] + 0.006, P[2]);
        const L = a.distanceTo(b2), arm = new THREE.BoxGeometry(0.003, 0.004, L);
        arm.lookAt(b2.clone().sub(a)); arm.translate((a.x + b2.x) / 2, (a.y + b2.y) / 2, (a.z + b2.z) / 2); pcs.push(arm);
      }
      const br = new THREE.TorusGeometry(ex - 0.021, 0.0022, 4, 8, PI); br.scale(1, 0.35, 1); pcs.push(br.translate(0, ey + 0.004, ez + 0.002));
      this.glasses = mk(pcs, this.mats.frame, 'glasses', false);
      this.glassesLens = mk(lens, this.mats.lens, 'glasses_lens', false);
    }
  }

  // ============================================================ customisation
  apply(c) {
    if (!c) return;
    const U = this.U.uSlotCol.value;
    const set = (i, v) => { if (typeof v === 'string' || typeof v === 'number') { try { U[i].set(v); } catch { /* bad colour */ } } };
    set(SK, c.skin); set(TOP, c.shirt); set(PANTS, c.pants); set(SHOE, c.shoes); set(HAIR, c.hair);
    // winter kit: the coat's sleeves run to the wrist and the hands go into gloves; otherwise both are bare skin
    const P = this.U.uSlotPar.value, wk = !!c.winter;
    if (wk) { U[ARMS].copy(U[TOP]); U[HANDS].set('#17171a'); P[ARMS].set(0.56, 0.22, 0); P[HANDS].set(0.82, 0.6, 0); }
    else { U[ARMS].copy(U[SK]); U[HANDS].copy(U[SK]); P[ARMS].copy(P[SK]); P[HANDS].copy(P[SK]); }
    U[PRINT].copy(U[TOP]);
    // print colour: near-black on light tops, gold on dark ones
    const s = U[TOP], lum = 0.2126 * s.r + 0.7152 * s.g + 0.0722 * s.b;
    this.U.uPrintCol.value.set(lum > 0.32 ? '#141414' : '#cfb991');
    for (const [k, h] of Object.entries(this.hats)) h.visible = c.hat === k;
    this.hatHair = this.hats[c.hat] ? 0.86 : 1;
    if (this.coat) this.coat.visible = wk;
    if (this.pack) { this.pack.visible = !!c.backpack; this.pack.geometry = this.packGeo[wk ? 1 : 0]; }
    // hairstyle (curly volume and the bun sit under a hat's crown, so they hide while one is worn), glasses, build
    const style = c.hairStyle || 'crop', hatOn = !!this.hats[c.hat];
    if (this.mats.hairX) { this.mats.hairX.color.set(typeof c.hair === 'string' ? c.hair : '#2b1d14'); }
    if (this.hairX) for (const [k, m] of Object.entries(this.hairX)) m.visible = k === style && !(hatOn && (k === 'curly' || k === 'bun'));
    this.hairStyleK = style === 'buzz' ? 0.968 : 1; // any lower and the shell sinks into the scalp
    if (this.glasses) { this.glasses.visible = this.glassesLens.visible = !!c.glasses; }
    // physique: uniform chest scale (bigger torso / shoulders, no shear on the swinging arms), neck counter-scaled
    // so the head keeps its size; thicker upper arms and thighs in their cross-section only; overall height on the root
    const PH = { slim: [0.985, 0.97, 0.97, 0.98], regular: [1.035, 1.075, 1.06, 1.03], broad: [1.065, 1.13, 1.1, 1.05] }[c.build] || [1.035, 1.075, 1.06, 1.03];
    const [ch, arm, th, sh] = PH, Bn = this.bones;
    Bn[B.chest].scale.setScalar(ch); Bn[B.neck].scale.setScalar(1 / ch);
    for (const k of [B.armL, B.armR]) Bn[k].scale.set(arm, 1, arm);
    for (const k of [B.foreL, B.foreR]) Bn[k].scale.set(1 / Math.sqrt(arm), 1, 1 / Math.sqrt(arm));
    for (const k of [B.thighL, B.thighR]) Bn[k].scale.set(th, 1, th);
    for (const k of [B.shinL, B.shinR]) Bn[k].scale.set(sh / th, 1, sh / th);
    const hgt = Math.min(1.1, Math.max(0.94, +c.height || 1.05));
    this.root.scale.setScalar(hgt);
  }

  // ============================================================ animation
  _R(buf, i, x, y, z) { _e.set(x, y, z, BONES[i][5]); _q.setFromEuler(_e); _q.toArray(buf, i * 4); }
  _apply(buf) {
    const bs = this.bones;
    for (let i = 0; i < NB; i++) bs[i].quaternion.fromArray(buf, i * 4);
    bs[B.base].position.fromArray(buf, NB * 4);
    bs[B.hips].position.fromArray(buf, NB * 4 + 3);
  }
  _read(buf, list) { for (let j = 0; j < list.length; j++) this.bones[list[j]].quaternion.toArray(buf, list[j] * 4); }
  _fingers(buf, curl) { this._R(buf, B.fingL, 0, 0, -curl); this._R(buf, B.fingR, 0, 0, curl); }

  // two-bone IK in world space. sign +1: knee bends back (legs), -1: elbow bends forward (arms)
  _ik(upper, lower, L1, L2, sign, target, pole) {
    const ub = this.bones[upper], lb = this.bones[lower], par = ub.parent;
    par.getWorldQuaternion(_qP);
    _A.copy(ub.position).applyMatrix4(par.matrixWorld);
    _t.subVectors(target, _A);
    const D = clamp(_t.length(), Math.abs(L1 - L2) + 0.02, (L1 + L2) * 0.997);
    const k = Math.acos(clamp((D * D - L1 * L1 - L2 * L2) / (2 * L1 * L2), -1, 1)), a = sign * k;
    _c.set(0, -L1 - L2 * Math.cos(a), -L2 * Math.sin(a)).normalize();
    _qa.copy(_qP).invert();
    _t.applyQuaternion(_qa).normalize();
    _q.setFromUnitVectors(_c, _t);
    _k.set(0, -1, 0).applyQuaternion(_q);
    _p.copy(pole).applyQuaternion(_qa);
    _k.addScaledVector(_t, -_k.dot(_t)); _p.addScaledVector(_t, -_p.dot(_t));
    if (_k.lengthSq() > 1e-10 && _p.lengthSq() > 1e-10) {
      _k.normalize(); _p.normalize();
      const ang = Math.atan2(_A.crossVectors(_k, _p).dot(_t), _k.dot(_p));
      _q2.setFromAxisAngle(_t, ang); _q.premultiply(_q2);
    }
    ub.quaternion.copy(_q);
    _q2.setFromAxisAngle(_X, a); lb.quaternion.copy(_q2);
    _qb.copy(_qP).multiply(_q).multiply(_q2);      // world quaternion of the lower bone
    return _qb;
  }
  _setEndWorld(end, lowerWorld, desired) { this.bones[end].quaternion.copy(lowerWorld).invert().multiply(desired); }

  // leg to root-space ankle target with foot pitch/yaw
  _leg(s, x, y, z, pitch, yaw, poleX, poleZ) {
    const th = s > 0 ? B.thighL : B.thighR;
    _T.set(x, y, z); this.root.localToWorld(_T);
    _bx.set(poleX, 0, poleZ).applyQuaternion(_qR);
    const lw = this._ik(th, th + 1, L_TH, L_SH, 1, _T, _bx);
    _e.set(pitch, yaw, 0, 'YXZ'); _qD.setFromEuler(_e).premultiply(_qR);
    this._setEndWorld(th + 2, lw, _qD);
  }

  _gaitFoot(s, duty, travel, run, r, out) {
    let psi = (this.phase + (s > 0 ? 0 : PI)) % TAU; if (psi < 0) psi += TAU;
    const st = TAU * duty, zf = travel * (0.5 + 0.08 * (1 - run)), zb = zf - travel;
    const strikeP = lerp(-0.3, 0.06, Math.max(run * 0.4, r)), offP = 0.75 + 0.25 * r;
    let zr, lift = 0, p, stance;
    if (psi < st) {
      const u = psi / st; stance = 1; zr = zf - travel * u;
      p = u < 0.15 ? strikeP * (1 - u / 0.15) : u > 0.5 ? offP * Math.pow((u - 0.5) / 0.5, 1.6) : 0;
    } else {
      const u = (psi - st) / (TAU - st); stance = 0;
      zr = zb + travel * (u * u * (3 - 2 * u));
      lift = (0.07 + 0.05 * run + 0.26 * r) * Math.sin(PI * Math.pow(u, 1 - 0.4 * r));
      p = lerp(offP, strikeP, smooth(0, 0.85, u));
    }
    if (p >= 0) { out.y = AH * Math.cos(p) + BF * Math.sin(p); out.z = zr + BF + AH * Math.sin(p) - BF * Math.cos(p); }
    else { out.y = AH * Math.cos(p) - HB * Math.sin(p); out.z = zr - HB + AH * Math.sin(p) + HB * Math.cos(p); }
    out.y += lift; out.p = p; out.zr = zr; out.st = stance;
    return out;
  }

  _evalNormal(buf, speed) {
    const S = this.s, m = S.moveW, r = S.runW, a = S.airW, t = this.time, v = Math.max(speed, 0.01);
    const fs = 1.7 + 0.28 * v, stepLen = v / fs;
    const duty = clamp((0.75 + 0.35 * r) * fs / (2 * v), 0.26, 0.62), travel = 2 * duty * stepLen;
    const run = smooth(0.52, 0.40, duty), g = (1 - a);
    const crouch = Math.max(0, S.crouch);
    const breath = Math.sin(t * TAU / 3.8), ws = Math.sin(t * TAU / 8.5) * (1 - m) * g;
    const rise = S.rise;
    const fL = this._gaitFoot(1, duty, travel, run, r, _foot); const zL = fL.zr, yL = fL.y, aZL = fL.z, pL = fL.p, stL = fL.st;
    const fR = this._gaitFoot(-1, duty, travel, run, r, _foot); const zR = fR.zr, yR = fR.y, aZR = fR.z, pR = fR.p, stR = fR.st;
    const swing = clamp((zL - zR) / Math.max(0.35, travel), -1, 1) * m * g;
    // pelvis: bob (inverted pendulum when walking, compression when running), sway, rotation, drop
    const s01 = ((this.phase / PI) % 1 + 1) % 1;
    const bobA = (0.01 + 0.014 * run + 0.022 * r) * m * g;
    const bob = bobA * lerp(1, -1, run) * Math.cos(TAU * (s01 - duty));
    let hipsY = HIPS_Y - 0.01 * m - 0.012 * run * m - 0.035 * r * m + bob - crouch * 0.17 - 0.008 * (1 - m);
    hipsY = lerp(hipsY, HIPS_Y - 0.005, a);
    const sway = 0.016 * (1 - run) * m * g * Math.cos(this.phase - duty * PI);
    const yawP = -0.13 * (zL - zR) * m * g;
    const rollP = 0.04 * m * g * (1 - 0.5 * run) * Math.cos(this.phase - duty * PI) + 0.035 * ws;
    const hipsX = 0.06 * r * m + crouch * 0.12;
    buf[NB * 4] = 0; buf[NB * 4 + 1] = 0; buf[NB * 4 + 2] = 0;
    buf[NB * 4 + 3] = sway + 0.028 * ws; buf[NB * 4 + 4] = hipsY; buf[NB * 4 + 5] = 0;
    this._R(buf, B.base, 0, 0, -S.turn * m);
    this._R(buf, B.hips, hipsX, yawP, rollP);
    // spine / head (head stabilised against trunk motion)
    const lean = 0.03 * m + 0.24 * r * m + a * lerp(0.07, -0.05, rise) + crouch * 0.35;
    const spX = lean * 0.45 + 0.005 * breath, spY = -yawP * 0.7, spZ = -rollP * 0.6 - 0.03 * ws;
    const chX = lean * 0.55 + 0.014 * breath * (1 - 0.5 * m), chY = -yawP * 0.9, chZ = -rollP * 0.3 - 0.01 * ws;
    this._R(buf, B.spine, spX, spY, spZ);
    this._R(buf, B.chest, chX, chY, chZ);
    const totX = hipsX + spX + chX, totY = yawP + spY + chY, totZ = rollP + spZ + chZ;
    const look = 1 - m;
    this._R(buf, B.neck, -totX * 0.35 + S.lookP * 0.4 * look, -totY * 0.4 + S.lookY * 0.4 * look, -totZ * 0.4);
    this._R(buf, B.head, -totX * 0.5 + S.lookP * 0.6 * look - 0.02 - 0.08 * crouch - 0.4 * bob, -totY * 0.55 + S.lookY * 0.6 * look, -totZ * 0.55 + 0.02 * ws);
    this._R(buf, B.eyes, 0, 0, 0); this._R(buf, B.hair, 0, 0, 0);
    // arms swing counter to the legs; sprint pumps with bent elbows
    const ampA = lerp(0.4, 0.6, run) * (1 - r) + 0.95 * r;
    for (let si = 0; si < 2; si++) { const s = SIDES[si];
      const own = s > 0 ? swing : -swing; // + = arm forward
      let ax = -own * ampA - 0.05 * r * m + 0.04 + 0.015 * Math.sin(t * 1.3 + s) * (1 - m);
      let az = s * (0.22 + 0.02 * m + 0.07 * r);           // lats push the arms out
      let fx = -(0.18 + 0.1 * m + 0.22 * run * m + 1.15 * r * m) - 0.25 * Math.max(0, own) * m;
      const lead = s < 0 ? 1 : 0;
      const airX = lerp(-0.3, lead ? -0.75 : 0.35, rise), airZ = s * lerp(0.85, 0.3, rise), airF = lerp(-0.35, -0.75, rise);
      ax = lerp(ax, airX, a); az = lerp(az, airZ, a); fx = lerp(fx, airF, a);
      ax -= 0.2 * crouch; az += s * 0.25 * crouch; fx -= 0.3 * crouch;
      this._R(buf, s > 0 ? B.clavL : B.clavR, 0, 0, s * 0.014 * breath * (1 - m) + s * 0.03 * a * (1 - rise));
      this._R(buf, s > 0 ? B.armL : B.armR, ax, -s * (0.25 - 0.12 * r), az);
      this._R(buf, s > 0 ? B.foreL : B.foreR, fx, 0, 0);
      this._R(buf, s > 0 ? B.handL : B.handR, -0.1 - 0.1 * r, 0, s * (0.04 + 0.15 * a * (1 - rise)));
    }
    this._fingers(buf, 0.3 + 0.15 * m + 0.75 * r * m + 0.15 * a);
    // legs: blend idle / gait / air targets, solve IK
    this._apply(buf);
    this.root.updateWorldMatrix(true, false);
    this.root.getWorldQuaternion(_qR);
    for (let si = 0; si < 2; si++) { const s = SIDES[si];
      const L = s > 0;
      let x = lerp(s * 0.115, s * (0.102 - 0.012 * m), m), z = lerp(s * 0.03, L ? aZL : aZR, m), y = lerp(AH, L ? yL : yR, m);
      let p = (L ? pL : pR) * m, yaw = lerp(s * 0.14, s * 0.05, m);
      const st = (L ? stL : stR) * m;
      const hy = hipsY - 0.045, ldr = L ? 1 : 0;
      const ay = hy + lerp(ldr ? -0.79 : -0.78, ldr ? -0.44 : -0.63, rise), az = lerp(ldr ? 0.1 : -0.04, ldr ? 0.2 : -0.2, rise), ap = lerp(ldr ? -0.05 : 0.15, ldr ? 0.45 : 0.75, rise);
      x = lerp(x, s * 0.101, a); y = lerp(y, ay, a); z = lerp(z, az, a); p = lerp(p, ap, a); yaw = lerp(yaw, s * 0.08, a);
      this._R(buf, (L ? B.toeL : B.toeR), -clamp(p, 0, 0.9) * lerp(0.2, 1, st) * g, 0, 0);
      this.bones[L ? B.toeL : B.toeR].quaternion.fromArray(buf, (L ? B.toeL : B.toeR) * 4);
      const cy = Math.cos(yaw), sy = Math.sin(yaw);
      this._leg(s, x, y, z, p, yaw, s * 0.12 * cy + sy, -s * 0.12 * sy + cy);
    }
    this._read(buf, LEG_BONES);
  }

  _evalSkate(buf) {
    const S = this.s, t = this.time, ln = clamp(fin(this.lean), -1, 1);
    // travel = root +z (board nose), rider side-on facing -x, left foot forward. skatePush: back foot pushes off the
    // ground on the toe side while the body opens toward the nose; skatePop: ollie (tail snap + tucked knees).
    const u = clamp(fin(this.skatePush), 0, 1), pw = u > 0 ? smooth(0, 0.15, u) * (1 - smooth(0.85, 1, u)) : 0;
    const pt = 1 - clamp(fin(this.skatePop), 0, 1), popOn = this.skatePop > 0;
    const pAng = popOn && pt < 0.42 ? 0.42 * Math.sin(PI * pt / 0.42) : 0, tuck = popOn ? 0.13 * Math.sin(PI * Math.min(1, pt / 0.7)) : 0;
    const c = 0.03 + 0.07 * smooth(0, 11, S.vMeas) + Math.max(0, S.crouch) * 0.15 + 0.06 * pw + (popOn ? 0.12 * Math.sin(PI * Math.min(1, pt / 0.7)) : 0);
    const open = 0.85 * pw;                          // hips / shoulders turn toward the nose while pushing
    buf.fill(0, NB * 4, NB * 4 + 6);
    buf[NB * 4 + 3] = ln * 0.05 - 0.05 * pw; buf[NB * 4 + 4] = HIPS_Y - 0.085 - c + 0.004 * Math.sin(t * 1.7); buf[NB * 4 + 5] = 0.06 * pw;
    this._R(buf, B.base, 0, 0, 0);
    this._R(buf, B.hips, 0.1 + c * 0.6 - ln * 0.12, -1.38 + open, 0);
    this._R(buf, B.spine, 0.1 + c * 0.5 - ln * 0.18, 0.22 - open * 0.2, 0);
    this._R(buf, B.chest, 0.05, 0.2 + 0.03 * Math.sin(t * 0.9) - open * 0.25, 0);
    this._R(buf, B.neck, -0.12 - c * 0.3 + ln * 0.1, 0.35 - open * 0.25, 0);
    this._R(buf, B.head, -0.1 - c * 0.4 + ln * 0.1, 0.55 - open * 0.3, 0);
    this._R(buf, B.eyes, 0, 0, 0); this._R(buf, B.hair, 0, 0, 0);
    for (let si = 0; si < 2; si++) { const s = SIDES[si];
      const front = s > 0;
      this._R(buf, front ? B.clavL : B.clavR, 0, 0, 0);
      this._R(buf, front ? B.armL : B.armR, front ? -0.25 : 0.15, -s * 0.3, s * ((front ? 0.55 : 0.45) + 0.05 * Math.sin(t * 1.2 + s)));
      this._R(buf, front ? B.foreL : B.foreR, front ? -0.45 : -0.35, 0, 0);
      this._R(buf, front ? B.handL : B.handR, -0.1, 0, s * 0.1);
      this._R(buf, front ? B.toeL : B.toeR, 0, 0, 0);
    }
    this._fingers(buf, 0.4);
    this._apply(buf);
    this.root.updateWorldMatrix(true, false);
    this.root.getWorldQuaternion(_qR);
    const deck = (z) => this.skateDeck + AH + tuck + Math.sin(pAng) * (0.36 + z);
    // front foot: across the board, swivels to point at the nose while pushing
    this._leg(1, 0.0, deck(0.21), 0.21, 0, -1.25 + 1.0 * pw, -1, 0.25 + 0.6 * pw);
    // back foot: on the tail, or the push stroke (lift -> plant ahead on the toe side -> drive back -> return)
    let bx = 0.0, by = deck(-0.23), bz = -0.23, bp = 0, byaw = -1.65;
    if (u > 0) {
      if (u < 0.2) { const a = smooth(0, 0.2, u); bx = -0.2 * a; by = lerp(by, AH, a) + 0.09 * Math.sin(PI * a); bz = lerp(-0.23, 0.12, a); byaw = lerp(-1.65, -0.2, a); }
      else if (u < 0.65) { const a = (u - 0.2) / 0.45; bx = -0.2; by = AH + 0.03 * a; bz = 0.12 - 0.62 * a; bp = 0.55 * a; byaw = -0.2; }
      else { const a = smooth(0.65, 1, u); bx = -0.2 * (1 - a); by = lerp(AH + 0.03, deck(-0.23), a) + 0.14 * Math.sin(PI * a); bz = lerp(-0.5, -0.23, a); bp = 0.55 * (1 - a); byaw = lerp(-0.2, -1.65, a); }
    }
    this._leg(-1, bx, by, bz, bp, byaw, -1, -0.25);
    this._read(buf, LEG_BONES);
  }

  _basePivot(buf, rx, rz, px, py, pz, tx, ty, tz) { // base rotation with pivot P mapped to target T
    _e.set(rx, 0, rz, 'ZXY'); _q.setFromEuler(_e); _q.toArray(buf, B.base * 4);
    _A.set(px, py, pz).applyQuaternion(_q);
    buf[NB * 4] = tx - _A.x; buf[NB * 4 + 1] = ty - _A.y; buf[NB * 4 + 2] = tz - _A.z;
  }

  _evalJetpack(buf) {
    const t = this.time, ln = clamp(fin(this.lean), -1, 1);
    this._basePivot(buf, 0, -ln * 0.12, 0, 1.18, 0, 0, 1.18, 0);
    buf[NB * 4 + 3] = 0; buf[NB * 4 + 4] = HIPS_Y; buf[NB * 4 + 5] = 0;
    this._R(buf, B.hips, 0.05, 0, 0);
    this._R(buf, B.spine, 0.08 + 0.004 * Math.sin(t * 2.2), 0, 0);
    this._R(buf, B.chest, 0.05, 0, 0);
    this._R(buf, B.neck, -0.06, 0, ln * 0.05);
    this._R(buf, B.head, -0.06, 0, ln * 0.06);
    this._R(buf, B.eyes, 0, 0, 0); this._R(buf, B.hair, 0, 0, 0);
    for (let si = 0; si < 2; si++) { const s = SIDES[si];
      const L = s > 0, ph = t * 1.8 + s;
      this._R(buf, L ? B.clavL : B.clavR, 0, 0, 0);
      this._R(buf, L ? B.armL : B.armR, 0.4 + 0.03 * Math.sin(t * 1.4 + s), -s * 0.15, s * 0.3);
      this._R(buf, L ? B.foreL : B.foreR, -0.25, 0, 0);
      this._R(buf, L ? B.handL : B.handR, 0.25, 0, s * 0.1);
      this._R(buf, L ? B.thighL : B.thighR, 0.2 + 0.06 * Math.sin(ph), 0, s * 0.05);
      this._R(buf, L ? B.shinL : B.shinR, 0.42 + 0.1 * Math.sin(ph + 0.7), 0, 0);
      this._R(buf, L ? B.footL : B.footR, 0.5, s * 0.05, 0);
      this._R(buf, L ? B.toeL : B.toeR, 0, 0, 0);
    }
    this._fingers(buf, 0.35);
  }

  _evalGlide(buf) {
    const t = this.time, ln = clamp(fin(this.lean), -1, 1);
    const S0 = BIND[B.armL][1];
    this._basePivot(buf, 1.05, -ln * 0.3, 0, S0, 0, 0, 1.26, -0.12);
    buf[NB * 4 + 3] = 0; buf[NB * 4 + 4] = HIPS_Y; buf[NB * 4 + 5] = 0;
    this._R(buf, B.hips, 0, 0, 0);
    this._R(buf, B.spine, 0, 0, 0);
    this._R(buf, B.chest, -0.06, 0, 0);
    this._R(buf, B.neck, -0.42, 0, ln * 0.1);
    this._R(buf, B.head, -0.48, 0, ln * 0.15);
    this._R(buf, B.eyes, 0, 0, 0); this._R(buf, B.hair, 0, 0, 0);
    for (let si = 0; si < 2; si++) { const s = SIDES[si];
      const L = s > 0;
      this._R(buf, L ? B.clavL : B.clavR, 0, 0, s * 0.05);
      this._R(buf, L ? B.armL : B.armR, -2.2, 0, s * 0.3);
      this._R(buf, L ? B.foreL : B.foreR, -0.5, 0, 0);
      this._R(buf, L ? B.handL : B.handR, 0, 0, 0);
      this._R(buf, L ? B.thighL : B.thighR, 0.06, 0, -s * 0.02);
      this._R(buf, L ? B.shinL : B.shinR, 0.14 + 0.05 * Math.sin(t * 2.3 + s * 1.2), 0, 0);
      this._R(buf, L ? B.footL : B.footR, 0.65, 0, 0);
      this._R(buf, L ? B.toeL : B.toeR, 0, 0, 0);
    }
    this._fingers(buf, 1.3);
    this._apply(buf);
    this.root.updateWorldMatrix(true, false);
    this.root.getWorldQuaternion(_qR);
    for (let si = 0; si < 2; si++) { const s = SIDES[si];
      const up = s > 0 ? B.armL : B.armR;
      _T.set(s * 0.3, 1.55, 0.15); this.root.localToWorld(_T);
      _bx.set(s * 0.7, -0.7, -0.1).normalize().applyQuaternion(_qR);
      const lw = this._ik(up, up + 1, L_UA, L_FA, -1, _T, _bx);
      // overhand grip: fingers continue the forearm, palm faces down
      _by.set(0, 1, 0).applyQuaternion(lw);
      _bz.set(0, -1, 0).applyQuaternion(_qR);
      _bz.addScaledVector(_by, -_bz.dot(_by)).normalize();
      _bx.copy(_bz).multiplyScalar(-s);
      _bz.crossVectors(_bx, _by);
      _m4.makeBasis(_bx, _by, _bz); _qD.setFromRotationMatrix(_m4);
      this._setEndWorld(up + 2, lw, _qD);
    }
    this._read(buf, ARM_BONES);
  }

  // bike / scooter: pelvis + trunk from this.ride, hands IK'd to the grips (overhand), feet IK'd to pedals / deck
  _evalRide(buf) {
    const R = this.ride, t = this.time, c = Math.max(0, this.s.crouch);
    buf.fill(0, NB * 4, NB * 4 + 6);
    buf[NB * 4 + 3] = R.hips[0]; buf[NB * 4 + 4] = R.hips[1] - c * 0.06; buf[NB * 4 + 5] = R.hips[2];
    this._R(buf, B.base, 0, 0, 0);
    this._R(buf, B.hips, R.pitch + c * 0.1, 0, R.roll);
    this._R(buf, B.spine, R.spine + 0.004 * Math.sin(t * 1.9), 0, -R.roll * 0.6);
    this._R(buf, B.chest, R.chest, 0, -R.roll * 0.3);
    const tot = R.pitch + R.spine + R.chest + c * 0.1;
    this._R(buf, B.neck, -tot * 0.4 + R.look * 0.4, 0, -R.roll * 0.1);
    this._R(buf, B.head, -tot * 0.5 + R.look * 0.6, 0, -R.roll * 0.1);
    this._R(buf, B.eyes, 0, 0, 0); this._R(buf, B.hair, 0, 0, 0);
    for (let si = 0; si < 2; si++) { const s = SIDES[si];
      this._R(buf, s > 0 ? B.clavL : B.clavR, 0, 0, 0);
      this._R(buf, s > 0 ? B.toeL : B.toeR, 0, 0, 0);
    }
    this._fingers(buf, 1.25);
    this._apply(buf);
    this.root.updateWorldMatrix(true, false);
    this.root.getWorldQuaternion(_qR);
    for (let si = 0; si < 2; si++) { const s = SIDES[si];
      const up = s > 0 ? B.armL : B.armR, h = s > 0 || !R.handR ? R.hand : R.handR;
      _T.set(s > 0 || !R.handR ? s * h[0] : h[0], h[1], h[2]); this.root.localToWorld(_T);
      _bx.set(s * 0.65, -0.55, -0.5).normalize().applyQuaternion(_qR);
      const lw = this._ik(up, up + 1, L_UA, L_FA, -1, _T, _bx);
      _by.set(0, 1, 0).applyQuaternion(lw);
      _bz.set(0, -1, 0).applyQuaternion(_qR);
      _bz.addScaledVector(_by, -_bz.dot(_by)).normalize();
      _bx.copy(_bz).multiplyScalar(-s);
      _bz.crossVectors(_bx, _by);
      _m4.makeBasis(_bx, _by, _bz); _qD.setFromRotationMatrix(_m4);
      this._setEndWorld(up + 2, lw, _qD);
    }
    for (let si = 0; si < 2; si++) { const s = SIDES[si];
      const f = s > 0 ? R.footL : R.footR;
      this._leg(s, f[0], f[1], f[2], f[3], s * 0.06, s * R.knee, 1);
    }
    this._read(buf, ARM_BONES); this._read(buf, LEG_BONES);
  }

  _step(foot, intensity) {
    if (typeof this.onStep === 'function') { try { this.onStep(foot, clamp(intensity, 0, 1)); } catch { /* listener errors must not break animation */ } }
  }

  animate(dt, speed, grounded, vy) {
    dt = clamp(fin(dt), 0, 0.1);
    speed = Math.max(0, fin(speed)); vy = fin(vy); grounded = !!grounded;
    const S = this.s;
    this.time += dt;
    // motion measured from the root (used for turn lean and the skate crouch)
    const rp = this.root.position, ry = this.root.rotation.y;
    if (S.init && dt > 0) {
      const v = Math.hypot(rp.x - S.lx, rp.z - S.lz) / dt;
      if (v < 40) S.vMeas += (v - S.vMeas) * damp(6, dt);
      let dy = ry - S.lyaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      S.yawRate += (clamp(dy / dt, -6, 6) - S.yawRate) * damp(6, dt);
    }
    S.lx = rp.x; S.lz = rp.z; S.lyaw = ry; S.init = true;

    // pose weights (~0.25 s blends)
    let target = POSES.indexOf(this.pose); if (target < 0) target = 0;
    let sum = 0;
    for (let i = 0; i < POSES.length; i++) { this.w[i] += ((i === target ? 1 : 0) - this.w[i]) * damp(12, dt); if (this.w[i] < 1e-3 && i !== target) this.w[i] = 0; sum += this.w[i]; }
    for (let i = 0; i < POSES.length; i++) this.w[i] /= sum || 1;

    // locomotion blend weights
    S.moveW += (smooth(0.1, 1.4, speed) - S.moveW) * damp(7, dt);
    S.runW += (smooth(4.8, 8.6, speed) - S.runW) * damp(4, dt);
    S.airW += ((grounded ? 0 : 1) - S.airW) * damp(grounded ? 14 : 9, dt);
    S.vyS += (vy - S.vyS) * damp(10, dt);
    S.rise = smooth(-3.5, 3.5, S.vyS);
    S.turn += (clamp(S.yawRate * speed * 0.025, -0.22, 0.22) - S.turn) * damp(5, dt);

    // landing impulse (scaled by vertical speed before touchdown) + both feet hit the ground
    if (grounded && !S.wasGrounded && target !== 2 && S.lastPose !== 2) {
      const imp = clamp((-S.airVy - 1.5) / 12, 0, 1);
      S.crouchV += imp * 19;
      if (target === 0 || target === 3) { const k = clamp(0.35 + imp, 0, 1); this._step('L', k); this._step('R', k * 0.85); }
      S.fAirL = S.fAirR = false;
    }
    if (!grounded) S.airVy = vy;
    if (dt > 0) S.hairV -= (vy - S.lastVy) * 0.004;
    S.lastVy = vy;
    S.wasGrounded = grounded; S.lastPose = target;
    for (let rem = dt; rem > 1e-6;) {                 // springs, fixed sub-steps
      const h = Math.min(rem, 1 / 120); rem -= h;
      S.crouchV += (-150 * S.crouch - 17 * S.crouchV) * h; S.crouch += S.crouchV * h;
      S.hairV += (-500 * S.hair - 14 * S.hairV) * h; S.hair += S.hairV * h;
    }
    S.crouch = clamp(S.crouch, -0.3, 1.2); S.hair = clamp(S.hair, -0.12, 0.12);

    // gait phase: PI per footstep. A stance starts (heel strike) exactly when floor(phase / PI) changes:
    // even index = left foot, odd = right foot.
    if (target === 0 && grounded) this.phase += dt * PI * (1.7 + 0.28 * speed) * clamp(speed / 0.5, 0, 1);

    // idle look-around + blinks
    const idle = (1 - S.moveW) * (1 - S.airW) * (target === 0 ? 1 : 0);
    S.lookT -= dt;
    if (S.lookT <= 0) {
      if (S.lookHold === 0 && idle > 0.8) { S.lookTY = (Math.random() * 2 - 1) * 0.7; S.lookTP = Math.random() * 0.22 - 0.1; S.lookHold = 1; S.lookT = 1.2 + Math.random() * 1.8; }
      else { S.lookTY = 0; S.lookTP = 0; S.lookHold = 0; S.lookT = 2.5 + Math.random() * 4; }
    }
    if (idle < 0.5) { S.lookTY = 0; S.lookTP = 0; }
    S.lookY += (S.lookTY - S.lookY) * damp(4, dt); S.lookP += (S.lookTP - S.lookP) * damp(4, dt);
    S.blinkT -= dt;
    if (S.blinkT <= 0) { S.blink = 0; S.blinkT = 2 + Math.random() * 3.5; }

    // evaluate active poses and blend
    const out = this.out;
    let first = -1;
    for (let i = 0; i < POSES.length; i++) {
      if (this.w[i] <= 0) continue;
      const buf = this.buf[i];
      if (i === 0) this._evalNormal(buf, speed);
      else if (i === 1) this._evalJetpack(buf);
      else if (i === 2) this._evalGlide(buf);
      else if (i === 3) this._evalSkate(buf);
      else this._evalRide(buf);
      const w = this.w[i];
      if (first < 0) { first = i; for (let k = 0; k < BUF; k++) out[k] = buf[k] * w; continue; }
      const ref = this.buf[first];
      for (let b = 0; b < NB; b++) {
        const o = b * 4, d = ref[o] * buf[o] + ref[o + 1] * buf[o + 1] + ref[o + 2] * buf[o + 2] + ref[o + 3] * buf[o + 3];
        const ws = d < 0 ? -w : w;
        out[o] += buf[o] * ws; out[o + 1] += buf[o + 1] * ws; out[o + 2] += buf[o + 2] * ws; out[o + 3] += buf[o + 3] * ws;
      }
      for (let k = NB * 4; k < BUF; k++) out[k] += buf[k] * w;
    }
    for (let b = 0; b < NB; b++) {
      const o = b * 4, l = Math.hypot(out[o], out[o + 1], out[o + 2], out[o + 3]) || 1;
      out[o] /= l; out[o + 1] /= l; out[o + 2] /= l; out[o + 3] /= l;
    }
    this._apply(out);

    // foot-plant events from the solved pose: a foot that lifted during swing fires onStep when it actually
    // touches down (so audio matches the visible contact even when the stride over-reaches)
    if (target === 0 && grounded && S.moveW > 0.3 && speed > 0.6 && this.w[0] > 0.5) {
      const k = 0.25 + 0.75 * smooth(0.5, 9, speed), ry0 = this.root.position.y;
      for (let si2 = 0; si2 < 2; si2++) {
        const L = si2 === 0, fy = this.bones[L ? B.footL : B.footR].getWorldPosition(_A).y - ry0;
        if (fy > AH + 0.035) { if (L) S.fAirL = true; else S.fAirR = true; }
        else if (fy < AH + 0.022 && (L ? S.fAirL : S.fAirR)) { if (L) S.fAirL = false; else S.fAirR = false; this._step(L ? 'L' : 'R', k); }
      }
    } else if (!grounded || target !== 0) { S.fAirL = S.fAirR = false; }

    // eyelids + hair
    let lid = 0;
    if (S.blink >= 0) { S.blink += dt / 0.16; if (S.blink >= 1) S.blink = -1; else lid = Math.sin(PI * S.blink); }
    this.bones[B.eyes].rotation.x = 0.62 * lid;
    const hs = this.hatHair * (this.hairStyleK || 1);
    this.bones[B.hair].scale.set(hs > 0.99 ? 1 : 0.985, hs * (1 + S.hair), hs > 0.99 ? 1 : 0.985);
  }
}
const LEG_BONES = [B.thighL, B.shinL, B.footL, B.thighR, B.shinR, B.footR];
const ARM_BONES = [B.armL, B.foreL, B.handL, B.armR, B.foreR, B.handR];

// ================================================================ pedestrians
// Shared proportions for the instanced crowd (js/world/life.js). Local +z forward, feet at y=0, ~1.76 m.
// Attributes: position, normal, color (shading multiplier), aPart (rig part), aCat (colour category), aDet (1 = near-LOD detail).
//   aPart: 0 pelvis, 1 torso, 2 head, 3 thighL, 4 shinL, 5 thighR, 6 shinR, 7 upper armL, 8 forearmL, 9 upper armR, 10 forearmR,
//          11 phone (right hand), 12 umbrella, 13 frisbee, 14 long hair, 15 backpack, 16 backwards cap, 17 hair bun, 18 football
//   aCat:  0 skin, 1 top, 2 pants, 3 shoes, 4 pack, 5 hair, 6 fixed colour, 7 umbrella, 8 lower leg (pants/skin), 9 frisbee, 10 forearm (sleeve/skin),
//          11 chest letter panel (top colour + Greek letters, uses aUv), 12 cap, 13 football
//   aUv:   0..1 across the chest panel (zero elsewhere)
// pedestrians keep the original average build (the player avatar is the athletic one)
const PED_TORSO = resample(norm([
  { y: 0.903, rx: 0.160, rz: 0.114, rb: 0.109, p: 2.2 },
  { y: 0.895, rx: 0.166, rz: 0.120, rb: 0.115, p: 2.2 },
  { y: 0.950, rx: 0.167, rz: 0.122, rb: 0.117, p: 2.2 },
  { y: 0.958, rx: 0.171, rz: 0.127, rb: 0.120, p: 2.2 },
  { y: 1.030, rx: 0.169, rz: 0.125, rb: 0.115, p: 2.2 },
  { y: 1.110, rx: 0.164, rz: 0.120, rb: 0.111, p: 2.25 },
  { y: 1.210, rx: 0.171, rz: 0.125, rb: 0.112, p: 2.35 },
  { y: 1.300, rx: 0.180, rz: 0.130, rb: 0.114, p: 2.5 },
  { y: 1.370, rx: 0.186, rz: 0.123, rb: 0.112, p: 2.7 },
  { y: 1.420, rx: 0.190, rz: 0.106, rb: 0.100, p: 2.9 },
  { y: 1.452, rx: 0.152, rz: 0.086, rb: 0.087, p: 2.7 },
  { y: 1.474, rx: 0.088, rz: 0.072, rb: 0.073, p: 2.2 },
  { y: 1.484, rx: 0.062, rz: 0.063, rb: 0.064, p: 2.0 },
], { p: 2 }), 2);

export const PED_PIVOTS = { hipX: 0.09, hipY: 0.915, kneeY: 0.5, shX: 0.19, shY: 1.435, shZ: -0.01, elY: 1.14, neckY: 1.5, pelvisY: 0.96, headY: 1.565 };
export function pedestrianGeometry() { JAW = 0; try { return _pedestrianGeometry(); } finally { JAW = 1; } }
function _pedestrianGeometry() {
  const parts = [];
  const HY = PED_PIVOTS.headY, P = [0, 0, 0];
  const add = (g, part, cat, det = 0, col = null) => {
    prep(g, col);
    const u1 = g.attributes.uv1, n = g.attributes.position.count;
    g.setAttribute('aUv', cat === 11 && u1 ? new THREE.BufferAttribute(u1.array.slice(), 2) : new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    g.deleteAttribute('uv'); if (g.attributes.uv1) g.deleteAttribute('uv1');
    g.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(n).fill(part), 1));
    g.setAttribute('aCat', new THREE.BufferAttribute(new Float32Array(n).fill(cat), 1));
    g.setAttribute('aDet', new THREE.BufferAttribute(new Float32Array(n).fill(det), 1));
    parts.push(g);
  };
  const rr = (n) => { const a = []; for (let i = 0; i <= n; i++) a.push({ t: i / n }); return a; };
  // head, hair, face hints
  add(loft(rr(6), 10, (r, ph, o) => headPt(r.t * PI, ph, 0, o)).translate(0, HY, 0), 2, 0);
  add(loft(rr(3), 10, (r, phi, o) => { const ph = phi > PI ? phi - TAU : phi; headPt(r.t * PI * (0.48 - 0.13 * Math.cos(ph)), ph, 0.06 * (1 - r.t * r.t) + 0.013, o); }).translate(0, HY, 0), 2, 5);
  add(ellip(0, HY + 0.01, -0.03, 0.09, 0.15, 0.07, 6, 4), 14, 5);
  for (const s of SIDES) add(ellip(s * EYE_S[0], HY + EYE_S[1], EYE_S[2] - 0.003, 0.0075, 0.006, 0.004, 4, 2), 2, 6, 1, [0.06, 0.05, 0.05]);
  headPt(0.6 * PI, 0, 0.0, P); add(ellip(0, HY + P[1], P[2], 0.009, 0.016, 0.012, 4, 3), 2, 0, 1);
  // neck + torso (hoodie/tee), hood lump on the back
  add(loft(norm([{ y: 1.42, rx: 0.058, rz: 0.06 }, { y: 1.62, rx: 0.05, rz: 0.05 }], {}), 6, ringY), 1, 0);
  add(loft(norm([
    { y: 0.895, rx: 0.166, rz: 0.12, rb: 0.115 }, { y: 0.95, rx: 0.168, rz: 0.122, rb: 0.117 }, { y: 1.06, rx: 0.166, rz: 0.123, rb: 0.113 }, { y: 1.21, rx: 0.171, rz: 0.125, rb: 0.112 },
    { y: 1.34, rx: 0.184, rz: 0.127, rb: 0.113 }, { y: 1.42, rx: 0.19, rz: 0.106, rb: 0.1 }, { y: 1.474, rx: 0.088, rz: 0.072, rb: 0.073 },
  ], { p: 2.4 }), 8, ringY, { color: (r, ph, p, c) => { if (r.y < 0.951) c[0] = c[1] = c[2] = 0.82; } }), 1, 1);
  add(ellip(0, 0, 0, 0.11, 0.08, 0.028, 5, 3).rotateX(-0.2).translate(0, 1.4, -0.11), 1, 1, 1, [0.92, 0.92, 0.92]);
  // pelvis + legs
  add(loft(norm([{ y: 0.792, rx: 0, rz: 0, rb: 0 }, { y: 0.84, rx: 0.146, rz: 0.098, rb: 0.106 }, { y: 0.9, rx: 0.14, rz: 0.096, rb: 0.1 }, { y: 1.0, rx: 0.13, rz: 0.09, rb: 0.088 }], { p: 2 }), 8, ringY), 0, 2);
  for (const s of SIDES) {
    const L = s > 0, cx = s * 0.09;
    add(loft(norm([{ y: 0.52, rx: 0.06, rz: 0.063 }, { y: 0.7, rx: 0.071, rz: 0.075 }, { y: 0.86, rx: 0.079, rz: 0.083 }, { y: 0.94, rx: 0.05, rz: 0.055 }], { cx }), 6, ringY), L ? 3 : 5, 2);
    add(loft(norm([{ y: 0.11, rx: 0.058, rz: 0.062 }, { y: 0.24, rx: 0.052, rz: 0.056 }, { y: 0.38, rx: 0.057, rz: 0.063, cz: -0.005 }, { y: 0.54, rx: 0.059, rz: 0.062 }], { cx, cz: 0 }), 6, ringY), L ? 4 : 6, 8);
    const shoe = (r, ph, o) => { const sn = Math.sin(ph), cs = Math.cos(ph), h = (r.yt - r.yb) / 2; o[0] = cx + r.w * sexp(sn, r.p); o[1] = r.yb + h + h * sexp(cs, r.p); o[2] = r.z; };
    add(loft([{ z: -0.088, w: 0, yb: 0.03, yt: 0.08, p: 2.4 }, { z: -0.07, w: 0.038, yb: 0.018, yt: 0.11, p: 2.6 }, { z: 0.0, w: 0.045, yb: 0.018, yt: 0.115, p: 2.6 }, { z: 0.12, w: 0.048, yb: 0.018, yt: 0.07, p: 2.6 }, { z: 0.205, w: 0, yb: 0.03, yt: 0.045, p: 2 }], 6, shoe), L ? 4 : 6, 3);
    add(loft([{ z: -0.092, w: 0, yb: 0.002, yt: 0.024, p: 4 }, { z: -0.075, w: 0.045, yb: 0, yt: 0.026, p: 4 }, { z: 0.15, w: 0.05, yb: 0.004, yt: 0.026, p: 4 }, { z: 0.214, w: 0, yb: 0.018, yt: 0.03, p: 2 }], 6, shoe), L ? 4 : 6, 6, 0, [0.92, 0.91, 0.88]);
    // arms + hands
    const ax = s * PED_PIVOTS.shX, az = PED_PIVOTS.shZ;
    add(loft(norm([{ y: 1.13, rx: 0.044, rz: 0.047 }, { y: 1.27, rx: 0.048, rz: 0.052 }, { y: 1.42, rx: 0.05, rz: 0.054 }, { y: 1.462, rx: 0, rz: 0 }], { cx: ax, cz: az }), 6, ringY), L ? 7 : 9, 1);
    add(loft(norm([{ y: 0.885, rx: 0.025, rz: 0.03 }, { y: 1.0, rx: 0.034, rz: 0.037 }, { y: 1.15, rx: 0.042, rz: 0.045 }], { cx: ax, cz: az }), 6, ringY), L ? 8 : 10, 10);
    add(ellip(ax - s * 0.004, 0.805, az + 0.004, 0.016, 0.078, 0.038, 5, 4), L ? 8 : 10, 0);
  }
  // backpack (+ straps), phone (right hand), umbrella, frisbee
  add(loft(norm([{ y: 1.0, rx: 0, rz: 0 }, { y: 1.02, rx: 0.14, rz: 0.066 }, { y: 1.33, rx: 0.14, rz: 0.07 }, { y: 1.43, rx: 0.09, rz: 0.05 }, { y: 1.445, rx: 0, rz: 0 }], { cz: -0.19, p: 3.2 }), 6, ringY), 15, 4);
  for (const s of SIDES) {
    const pts = []; for (const [y, ph] of [[1.44, 1.6], [1.47, 0.9], [1.4, 0.62], [1.2, 0.7], [1.06, 1.1]]) { surfAt(PED_TORSO, y, s * ph, P); pts.push([P[0] * 1.06, y, P[2] * 1.08 + (y > 1.43 ? 0.01 : 0)]); }
    add(sweep(pts, { a: 0.02, b: 0.004, seg: 3, samples: 5, normalFn: (C2, t, o) => o.set(C2.x, C2.y - 1.24, C2.z) }), 15, 4, 1, [0.6, 0.6, 0.6]);
  }
  add(rbox(0.075, 0.009, 0.15).rotateX(0.77).translate(-PED_PIVOTS.shX + 0.012, 0.8, 0.03), 11, 6, 0, [0.1, 0.11, 0.13]);
  add(loft(norm([{ y: 1.93, rx: 0.52, rz: 0.52 }, { y: 2.0, rx: 0.33, rz: 0.33 }, { y: 2.06, rx: 0, rz: 0 }], { cx: -0.14, cz: 0.3 }), 7, ringY), 12, 7);
  add(new THREE.CylinderGeometry(0.008, 0.008, 0.88, 4, 1).translate(-0.205, 1.6, 0.4), 12, 6, 1, [0.15, 0.15, 0.15]);
  add(ellip(0, 0, 0, 0.135, 0.014, 0.135, 6, 3), 13, 9);
  add(ellip(0, 0, 0, 0.09, 0.055, 0.055, 6, 3), 18, 13);                                   // football (shares the frisbee flight)
  // chest panel for Greek letters (raised 3 mm over the torso front)
  add(patchOn(PED_TORSO, 10, 2, (u, v, o) => { o[0] = 1.2 + 0.13 * v; o[1] = (u - 0.5) * 1.5; }, () => 0.012, null), 1, 11);
  // backwards cap (crown + brim at the back) and a hair bun
  add(loft(rr(3), 8, (r, phi, o) => { const ph = phi > PI ? phi - TAU : phi; headPt(r.t * PI * 0.42, ph, 0.13 - 0.02 * r.t, o); }).translate(0, HY, 0), 16, 12);
  { headPt(0.47 * PI, PI, 0.12, P); add(ellip(0, 0, 0, 0.075, 0.008, 0.06, 6, 2).rotateX(-0.25).translate(0, HY + P[1] - 0.004, P[2] - 0.045), 16, 12); }
  { headPt(0.3 * PI, PI, 0.08, P); add(ellip(0, HY + P[1] + 0.02, P[2] - 0.02, 0.045, 0.042, 0.045, 5, 4), 17, 5); }
  const g = mergeGeometries(parts, false);
  g.computeBoundingSphere();
  return g;
}

// Far LOD (~250 triangles): same rig parts and colour categories, merged/simplified body, no face, fingers, straps or phone.
export function pedestrianGeometryFar() { JAW = 0; try { return _pedestrianGeometryFar(); } finally { JAW = 1; } }
function _pedestrianGeometryFar() {
  const parts = [];
  const HY = PED_PIVOTS.headY;
  const add = (g, part, cat) => {
    prep(g, null);
    g.deleteAttribute('uv'); if (g.attributes.uv1) g.deleteAttribute('uv1');
    const n = g.attributes.position.count;
    g.setAttribute('aUv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    g.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(n).fill(part), 1));
    g.setAttribute('aCat', new THREE.BufferAttribute(new Float32Array(n).fill(cat), 1));
    g.setAttribute('aDet', new THREE.BufferAttribute(new Float32Array(n), 1));
    parts.push(g);
  };
  const rr = (n) => { const a = []; for (let i = 0; i <= n; i++) a.push({ t: i / n }); return a; };
  add(loft(rr(3), 5, (r, ph, o) => headPt(r.t * PI, ph, 0, o)).translate(0, HY, 0), 2, 0);
  add(loft(rr(1), 5, (r, phi, o) => { const ph = phi > PI ? phi - TAU : phi; headPt(r.t * PI * 0.42, ph, 0.13, o); }).translate(0, HY, 0), 16, 12);
  add(loft(rr(1), 6, (r, phi, o) => { const ph = phi > PI ? phi - TAU : phi; headPt(r.t * PI * (0.48 - 0.13 * Math.cos(ph)), ph, 0.06 * (1 - r.t) + 0.014, o); }).translate(0, HY, 0), 2, 5);
  add(ellip(0, HY + 0.01, -0.03, 0.09, 0.15, 0.07, 4, 3), 14, 5);
  add(loft(norm([{ y: 0.895, rx: 0.166, rz: 0.12, rb: 0.115 }, { y: 1.25, rx: 0.175, rz: 0.126, rb: 0.112 }, { y: 1.43, rx: 0.18, rz: 0.1, rb: 0.096 }, { y: 1.6, rx: 0.05, rz: 0.05, rb: 0.05 }], { p: 2.4 }), 6, ringY), 1, 1);
  add(loft(norm([{ y: 0.8, rx: 0.1, rz: 0.07, rb: 0.075 }, { y: 0.88, rx: 0.145, rz: 0.098, rb: 0.104 }, { y: 1.0, rx: 0.13, rz: 0.09, rb: 0.088 }], { p: 2 }), 6, ringY), 0, 2);
  for (const s of SIDES) {
    const L = s > 0, cx = s * 0.09, ax = s * PED_PIVOTS.shX, az = PED_PIVOTS.shZ;
    add(loft(norm([{ y: 0.52, rx: 0.062, rz: 0.066 }, { y: 0.93, rx: 0.075, rz: 0.08 }], { cx }), 4, ringY), L ? 3 : 5, 2);
    add(loft(norm([{ y: 0.1, rx: 0.055, rz: 0.06 }, { y: 0.54, rx: 0.06, rz: 0.064 }], { cx }), 4, ringY), L ? 4 : 6, 8);
    add(rbox(0.095, 0.08, 0.27).translate(cx, 0.04, 0.055), L ? 4 : 6, 3);
    add(loft(norm([{ y: 1.13, rx: 0.045, rz: 0.048 }, { y: 1.45, rx: 0.048, rz: 0.052 }], { cx: ax, cz: az }), 4, ringY), L ? 7 : 9, 1);
    add(loft(norm([{ y: 0.88, rx: 0.026, rz: 0.03 }, { y: 1.15, rx: 0.042, rz: 0.045 }], { cx: ax, cz: az }), 4, ringY), L ? 8 : 10, 10);
    add(ellip(ax - s * 0.004, 0.81, az + 0.004, 0.017, 0.075, 0.036, 4, 2), L ? 8 : 10, 0);
  }
  add(rbox(0.27, 0.4, 0.13).translate(0, 1.22, -0.19), 15, 4);
  add(loft(norm([{ y: 1.93, rx: 0.52, rz: 0.52 }, { y: 2.06, rx: 0, rz: 0 }], { cx: -0.14, cz: 0.3 }), 6, ringY), 12, 7);
  const g = mergeGeometries(parts, false);
  g.computeBoundingSphere();
  return g;
}
