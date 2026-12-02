// Stylised Purdue student: procedurally modelled, skinned to a procedural bone rig, with a
// physically-driven gait (foot-planting IK), idle life, jumps, landings and gadget poses.
//
// Public API (used by player.js):
//   new Character()            -> this.root (Group, feet at y=0, facing +z)
//   apply({skin, shirt, pants, shoes, hair, hat, backpack})   live recolour / toggles
//   animate(dt, speed, grounded, vy)                           every frame
//   phase   advances by PI per footstep
//   pose    'normal' | 'jetpack' | 'glide' | 'skate'  (blended over ~0.25 s)
//   lean    -1..1 banking (glide / skate / jetpack)
//   pack    the backpack mesh (visibility toggled by player.js)
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const PI = Math.PI, TAU = PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const damp = (k, dt) => 1 - Math.exp(-k * dt);
const sexp = (t, p) => (t < 0 ? -1 : 1) * Math.pow(Math.abs(t), 2 / p); // superellipse
const fin = (v) => (Number.isFinite(v) ? v : 0);

// ---------------------------------------------------------------- skeleton
const AH = 0.085, BF = 0.12, HB = 0.07;               // ankle height, ball forward, heel back
const L_TH = 0.42, L_SH = 0.42, L_UA = 0.29, L_FA = 0.255;

// head shape (head-bone local space)
const HC = [0, 0.1, 0.012], HR = [0.096, 0.121, 0.108];
function headPt(th, ph, inf, out) {
  const st = Math.sin(th), ct = Math.cos(th);
  const dx = st * Math.sin(ph), dy = ct, dz = st * Math.cos(ph);
  let x = dx * HR[0], y = dy * HR[1], z = dz * HR[2];
  if (dz < 0) z *= 1 + 0.07 * smooth(-0.6, 0.1, dy);            // fuller back of skull
  if (dy < 0) {                                                  // jaw + chin
    const t = -dy;
    x *= 1 - 0.30 * t * t;
    z *= dz < 0 ? 1 - 0.45 * t * t : 1 - 0.06 * t;
    z += 0.010 * t * t * Math.max(0, dz);
    y *= 1 + 0.05 * t;
  }
  if (dz > 0.6) z *= 1 - 0.06 * (dz - 0.6);                    // flatter face
  const k = 1 + inf;
  out[0] = HC[0] + x * k; out[1] = HC[1] + y * k; out[2] = HC[2] + z * k;
  return out;
}
const EYE_TH = 0.555 * PI, EYE_PH = 0.36;
const EYE_P = headPt(EYE_TH, EYE_PH, -0.004, [0, 0, 0]);

// name, parent, offset, euler order
const BONES = [
  ['base', -1, 0, 0, 0, 'ZXY'],
  ['hips', 0, 0, 0.97, 0, 'YXZ'],
  ['spine', 1, 0, 0.10, 0, 'YXZ'],
  ['chest', 2, 0, 0.17, 0, 'YXZ'],
  ['neck', 3, 0, 0.235, -0.005, 'YXZ'],
  ['head', 4, 0, 0.075, 0.005, 'YXZ'],
  ['eyes', 5, 0, EYE_P[1], EYE_P[2], 'XYZ'],
  ['hair', 5, 0, 0.07, -0.01, 'XYZ'],
  ['clavL', 3, 0.03, 0.17, -0.01, 'XYZ'], ['armL', 8, 0.185, 0.015, 0, 'XZY'], ['foreL', 9, 0, -L_UA, 0, 'XYZ'], ['handL', 10, 0, -L_FA, 0, 'XZY'],
  ['clavR', 3, -0.03, 0.17, -0.01, 'XYZ'], ['armR', 12, -0.185, 0.015, 0, 'XZY'], ['foreR', 13, 0, -L_UA, 0, 'XYZ'], ['handR', 14, 0, -L_FA, 0, 'XZY'],
  ['thighL', 1, 0.092, -0.045, 0, 'XZY'], ['shinL', 16, 0, -L_TH, 0, 'XYZ'], ['footL', 17, 0, -L_SH, 0, 'YXZ'], ['toeL', 18, 0, -0.065, BF, 'XYZ'],
  ['thighR', 1, -0.092, -0.045, 0, 'XZY'], ['shinR', 20, 0, -L_TH, 0, 'XYZ'], ['footR', 21, 0, -L_SH, 0, 'YXZ'], ['toeR', 22, 0, -0.065, BF, 'XYZ'],
];
const B = {}; BONES.forEach((b, i) => { B[b[0]] = i; });
const NB = BONES.length;
const BIND = BONES.map(() => [0, 0, 0]);
BONES.forEach((b, i) => { const p = b[1] >= 0 ? BIND[b[1]] : [0, 0, 0]; BIND[i] = [p[0] + b[2], p[1] + b[3], p[2] + b[4]]; });
const side = (s, l, r) => (s > 0 ? B[l] : B[r]);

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

// Generic ring-stack surface. pt(ring, phi, out, v) writes a point; phi 0 = ring "front".
function loft(rings, seg, pt, opt = {}) {
  const nr = rings.length, cols = seg + 1, n = nr * cols;
  const pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), col = new Float32Array(n * 3).fill(1);
  const p = [0, 0, 0], c = [1, 1, 1];
  for (let i = 0; i < nr; i++) for (let j = 0; j <= seg; j++) {
    const phi = (opt.phi0 || 0) + (j / seg) * (opt.arc || TAU), k = i * cols + j;
    pt(rings[i], phi, p, i / (nr - 1));
    pos[k * 3] = p[0]; pos[k * 3 + 1] = p[1]; pos[k * 3 + 2] = p[2];
    uv[k * 2] = j / seg; uv[k * 2 + 1] = i / (nr - 1);
    if (opt.color) { c[0] = c[1] = c[2] = 1; opt.color(rings[i], phi, p, c); col[k * 3] = c[0]; col[k * 3 + 1] = c[1]; col[k * 3 + 2] = c[2]; }
  }
  const idx = [];
  for (let i = 0; i < nr - 1; i++) for (let j = 0; j < seg; j++) {
    const a = i * cols + j, b = a + cols;
    idx.push(a, a + 1, b, a + 1, b + 1, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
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
    for (let j = 0; j < seg; j++) { const k = (best * cols + j) * 3; dot += (pos[k] - cx) * nrm[k] + (pos[k + 1] - cy) * nrm[k + 1] + (pos[k + 2] - cz) * nrm[k + 2]; }
    if ((dot < 0) !== !!opt.inward) {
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

// tube along a curve. a/b: half sizes (binormal / normal direction), numbers or fn(t)
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
function sweep(points, o) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), !!o.closed, 'centripetal');
  const n = o.samples || 12, rings = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, C = curve.getPointAt(t % 1 === 0 && o.closed ? 0 : t), T = curve.getTangentAt(o.closed && t === 1 ? 0 : t);
    const N = o.normalFn ? o.normalFn(C, t, _v1) : _v1.set(...(o.up || [0, 1, 0]));
    N.addScaledVector(T, -N.dot(T)); if (N.lengthSq() < 1e-8) N.set(1, 0, 0); N.normalize();
    const Bn = _v2.crossVectors(T, N);
    rings.push({ cx: C.x, cy: C.y, cz: C.z, nx: N.x, ny: N.y, nz: N.z, bx: Bn.x, by: Bn.y, bz: Bn.z,
      a: typeof o.a === 'function' ? o.a(t) : o.a, b: typeof o.b === 'function' ? o.b(t) : o.b, p: o.p || 2 });
  }
  return loft(rings, o.seg || 8, (r, phi, out) => {
    const s = sexp(Math.sin(phi), r.p) * r.a, c = sexp(Math.cos(phi), r.p) * r.b;
    out[0] = r.cx + r.bx * s + r.nx * c; out[1] = r.cy + r.by * s + r.ny * c; out[2] = r.cz + r.bz * s + r.nz * c;
  }, o);
}

function ellip(cx, cy, cz, rx, ry, rz, ws = 10, hs = 8) {
  return new THREE.SphereGeometry(1, ws, hs).scale(rx, ry, rz).translate(cx, cy, cz);
}
function rbox(w, h, d) { return new THREE.BoxGeometry(w, h, d); }

// add colour (+ skin attributes when wf given). col: [r,g,b] or fn(x,y,z,out)
function prep(g, col, wf, wcoord) {
  const pos = g.attributes.position, n = pos.count;
  if (!g.index) { const a = new Uint32Array(n); for (let i = 0; i < n; i++) a[i] = i; g.setIndex(new THREE.BufferAttribute(a, 1)); }
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  if (!g.attributes.normal) g.computeVertexNormals();
  if (col) {
    const c = new Float32Array(n * 3), o = [1, 1, 1], prev = g.attributes.color;
    for (let i = 0; i < n; i++) {
      if (typeof col === 'function') { o[0] = o[1] = o[2] = 1; col(pos.getX(i), pos.getY(i), pos.getZ(i), o); } else { o[0] = col[0]; o[1] = col[1]; o[2] = col[2]; }
      const m = prev ? [prev.getX(i), prev.getY(i), prev.getZ(i)] : [1, 1, 1];
      c[i * 3] = o[0] * m[0]; c[i * 3 + 1] = o[1] * m[1]; c[i * 3 + 2] = o[2] * m[2];
    }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  } else if (!g.attributes.color) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
  if (wf !== undefined) {
    const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
    const f = typeof wf === 'number' ? rigid(wf) : wf;
    for (let i = 0; i < n; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      f(wcoord === 'z' ? z : wcoord === 'xyz' ? [x, y, z] : y, x, y, z);
      si[i * 4] = W[0]; si[i * 4 + 1] = W[1]; sw[i * 4] = 1 - W[2]; sw[i * 4 + 1] = W[2];
    }
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  }
  return g;
}

// ---------------------------------------------------------------- textures
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function fabricNormal(kind) {
  const N = 64, c = canvas(N, N), g = c.getContext('2d');
  const h = new Float32Array(N * N);
  let seed = kind === 'knit' ? 7 : 13;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let v;
    if (kind === 'knit') { const cx = (x % 8) / 8, cy = (y % 4) / 4; v = Math.sin(PI * cx) * (0.6 + 0.4 * Math.sin(PI * (cy + cx * 0.5))); }
    else v = 0.5 + 0.5 * Math.sin(((x + y) / N) * TAU * 10);
    h[y * N + x] = v + rnd() * 0.35;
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
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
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

// ---------------------------------------------------------------- body shape tables
const TORSO = resample(norm([
  { y: 0.903, rx: 0.161, rz: 0.115, rb: 0.110, p: 2.2 },
  { y: 0.895, rx: 0.167, rz: 0.121, rb: 0.117, p: 2.2 },
  { y: 0.950, rx: 0.168, rz: 0.123, rb: 0.118, p: 2.2 },
  { y: 0.958, rx: 0.171, rz: 0.129, rb: 0.121, p: 2.2 },
  { y: 1.030, rx: 0.168, rz: 0.126, rb: 0.114, p: 2.2 },
  { y: 1.110, rx: 0.163, rz: 0.123, rb: 0.110, p: 2.25 },
  { y: 1.210, rx: 0.173, rz: 0.129, rb: 0.112, p: 2.35 },
  { y: 1.300, rx: 0.184, rz: 0.132, rb: 0.114, p: 2.5 },
  { y: 1.370, rx: 0.190, rz: 0.124, rb: 0.112, p: 2.7 },
  { y: 1.420, rx: 0.200, rz: 0.108, rb: 0.102, p: 2.9 },
  { y: 1.452, rx: 0.165, rz: 0.088, rb: 0.088, p: 2.7 },
  { y: 1.476, rx: 0.088, rz: 0.072, rb: 0.074, p: 2.2 },
  { y: 1.486, rx: 0.060, rz: 0.060, rb: 0.062, p: 2.0 },
], { p: 2 }), 2);
function torsoSurf(y, phi, out, nOut) {
  let i = 0; while (i < TORSO.length - 2 && TORSO[i + 1].y < y) i++;
  const a = TORSO[i], b = TORSO[i + 1], t = clamp((y - a.y) / (b.y - a.y), 0, 1);
  const r = { y, rx: lerp(a.rx, b.rx, t), rz: lerp(a.rz, b.rz, t), rb: lerp(a.rb, b.rb, t), p: lerp(a.p, b.p, t) };
  ringY(r, phi, out);
  if (nOut) { const rz = Math.cos(phi) >= 0 ? r.rz : r.rb; const l = Math.hypot(out[0] / (r.rx * r.rx), out[2] / (rz * rz)) || 1; nOut[0] = out[0] / (r.rx * r.rx) / l; nOut[1] = 0; nOut[2] = out[2] / (rz * rz) / l; }
  return out;
}
const torsoW = chain([[B.hips, 0.95], [B.spine, 1.07], [B.chest, 1.25]]);

// patch hugging the torso: (u,v) in [0,1]^2 -> (y, phi); raised by lift(u,v)
function torsoPatch(nu, nv, map, lift, color) {
  const rings = []; for (let i = 0; i <= nv; i++) rings.push({ v: i / nv });
  const P = [0, 0, 0], Nn = [0, 0, 0], yp = [0, 0];
  return loft(rings, nu, (r, phi, o) => {
    const u = phi / TAU; map(u, r.v, yp);
    torsoSurf(yp[0], yp[1], P, Nn);
    const l = lift(u, r.v);
    o[0] = P[0] + Nn[0] * l; o[1] = P[1]; o[2] = P[2] + Nn[2] * l;
  }, { color: color ? (r, phi, p, c) => color(phi / TAU, r.v, c) : null, open: true });
}

// ---------------------------------------------------------------- Character
const POSES = ['normal', 'jetpack', 'glide', 'skate'];
const SIDES = [1, -1];
const BUF = NB * 4 + 6;                       // quats + base pos + hips pos
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion();
const _qP = new THREE.Quaternion(), _qR = new THREE.Quaternion(), _qD = new THREE.Quaternion();
const _e = new THREE.Euler(), _A = new THREE.Vector3(), _T = new THREE.Vector3(), _t = new THREE.Vector3();
const _k = new THREE.Vector3(), _p = new THREE.Vector3(), _c = new THREE.Vector3(), _X = new THREE.Vector3(1, 0, 0);
const _m4 = new THREE.Matrix4(), _bx = new THREE.Vector3(), _by = new THREE.Vector3(), _bz = new THREE.Vector3();
const _foot = { x: 0, y: 0, z: 0, p: 0, yaw: 0, zr: 0, st: 0 };

export class Character {
  constructor() {
    this.root = new THREE.Group();
    this.root.name = 'character';
    this.phase = 0;
    this.pose = 'normal';
    this.lean = 0;
    this.skateDeck = 0.11;   // board deck height (m) for the skate pose
    this.time = 0;

    const fabricKnit = fabricNormal('knit'); fabricKnit.repeat.set(10, 8);
    const fabricTwill = fabricNormal('twill'); fabricTwill.repeat.set(6, 10);
    const std = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, ...o });
    this.mats = {
      skin: std({ color: '#c99a74', roughness: 0.55 }),
      shirt: std({ color: '#cfb991', roughness: 0.88, normalMap: fabricKnit, normalScale: new THREE.Vector2(0.45, 0.45) }),
      pants: std({ color: '#1c1c1c', roughness: 0.82, normalMap: fabricTwill, normalScale: new THREE.Vector2(0.4, 0.4) }),
      shoes: std({ color: '#f2f2f2', roughness: 0.6 }),
      hair: std({ color: '#2b1d14', roughness: 0.62 }),
      palette: std({ color: '#ffffff', roughness: 0.55 }),
      print: new THREE.MeshStandardMaterial({ color: '#111111', roughness: 0.75, map: printTexture(), alphaTest: 0.45, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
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
    this._buildPack();
    this._buildHats();

    // ---- animation state
    this.buf = POSES.map(() => new Float32Array(BUF));
    this.out = new Float32Array(BUF);
    this.w = new Float32Array(POSES.length); this.w[0] = 1;
    this.s = {
      init: false, lx: 0, lz: 0, lyaw: 0, vMeas: 0, yawRate: 0,
      moveW: 0, runW: 0, airW: 0, vyS: 0, rise: 0, turn: 0,
      wasGrounded: true, airVy: 0, lastPose: 0, crouch: 0, crouchV: 0,
      hair: 0, hairV: 0, lastVy: 0,
      blinkT: 2.5, blink: -1, lookT: 3, lookHold: 0, lookY: 0, lookP: 0, lookTY: 0, lookTP: 0,
    };
    this.hatHair = 1;
    this.apply({ skin: '#c99a74', shirt: '#cfb991', pants: '#1c1c1c', shoes: '#f2f2f2', hair: '#2b1d14', hat: 'none', backpack: true });
    this.animate(0, 0, true, 0);
  }

  // ============================================================ modelling
  _buildBody() {
    const M = this.mats, parts = { skin: [], shirt: [], pants: [], shoes: [], hair: [], palette: [], print: [] };
    const add = (k, g) => parts[k].push(g);
    const HEAD_Y = BIND[B.head][1];
    const hp = (g) => g.translate(0, HEAD_Y, 0); // head-local -> model

    // ---------- head
    {
      const rings = []; for (let i = 0; i <= 20; i++) rings.push({ t: i / 20 });
      const blush = [0, 0, 0];
      const g = loft(rings, 28, (r, ph, o) => headPt(r.t * PI, ph, 0, o), {
        color: (r, ph, p, c) => { // cheeks + subtle lips tone
          headPt(0.6 * PI, 0.62, 0, blush); const d1 = Math.hypot(Math.abs(p[0]) - blush[0], p[1] - blush[1], p[2] - blush[2]);
          const k = Math.exp(-(d1 * d1) / (0.022 * 0.022)) * 0.10;
          c[0] = 1; c[1] = 1 - k; c[2] = 1 - k * 1.1;
        },
      });
      add('skin', prep(hp(g), null, B.head));
      // ears
      for (const s of [-1, 1]) {
        const P = headPt(0.535 * PI, s * PI / 2, -0.06, [0, 0, 0]);
        const e = ellip(0, 0, 0, 0.011, 0.029, 0.02, 10, 8).rotateY(-s * 0.35).rotateZ(s * 0.08).translate(P[0] + s * 0.006, P[1], P[2] - 0.004);
        add('skin', prep(hp(e), (x, y, z, o) => { const inner = clamp((Math.abs(x) - Math.abs(P[0]) - 0.004) / 0.01, 0, 1); o[0] = 1 - 0.12 * inner; o[1] = o[2] = 1 - 0.22 * inner; }, B.head));
      }
      // nose
      { const P = headPt(0.605 * PI, 0, 0.0, [0, 0, 0]); add('skin', prep(hp(ellip(P[0], P[1] + 0.002, P[2] - 0.001, 0.0105, 0.0145, 0.011, 8, 6)), null, B.head)); }
      // mouth: a soft smile
      {
        const pts = []; const P = [0, 0, 0];
        for (let i = 0; i <= 6; i++) { const u = i / 6 * 2 - 1; headPt(0.69 * PI - 0.022 * u * u, u * 0.16, 0.002, P); pts.push([P[0], P[1], P[2]]); }
        add('skin', prep(hp(sweep(pts, { a: (t) => 0.0028 * Math.sin(PI * clamp(t * 1.1 - 0.05, 0, 1)) + 0.0006, b: 0.0022, seg: 6, samples: 10, up: [0, 0, 1] })), [0.62, 0.42, 0.4], B.head));
      }
      // eyes (dark, glossy, with catch-lights) -> eyes bone for blinking
      for (const s of [-1, 1]) {
        const P = headPt(EYE_TH, s * EYE_PH, -0.004, [0, 0, 0]);
        const e = ellip(0, 0, 0, 0.0115, 0.0165, 0.007, 10, 8).rotateY(s * EYE_PH * 0.9).translate(P[0], P[1], P[2]);
        add('palette', prep(hp(e), [0.06, 0.045, 0.04], B.eyes));
        const hl = ellip(0, 0, 0, 0.0036, 0.0036, 0.002, 6, 4).translate(P[0] + s * 0.0035 + 0.002, P[1] + 0.0055, P[2] + 0.006);
        add('palette', prep(hp(hl), [1, 1, 1], B.eyes));
      }
      // brows (hair material)
      for (const s of [-1, 1]) {
        const pts = []; const P = [0, 0, 0];
        for (let i = 0; i <= 4; i++) { const u = i / 4; headPt(0.465 * PI - 0.02 * Math.sin(PI * u) + 0.01 * u, s * (0.17 + 0.33 * u), 0.012, P); pts.push([P[0], P[1], P[2]]); }
        add('hair', prep(hp(sweep(pts, { a: (t) => 0.0062 * (1 - 0.55 * t) + 0.0008, b: 0.0032, seg: 6, samples: 8, up: [0, 0, 1] })), null, B.head));
      }
      // hair: swept short cut with a quiff
      const hairTheta = (ph) => PI * (0.48125 - 0.1475 * Math.cos(ph) + 0.00125 * Math.cos(2 * ph))
        + 0.05 * PI * Math.exp(-(((Math.abs(ph) - 1.3) / 0.18) ** 2))
        + 0.035 * PI * (0.5 + 0.5 * Math.sin(ph * 11 + 0.9)) * Math.exp(-((ph / 0.8) ** 2));
      const hr = []; for (let i = 0; i <= 14; i++) hr.push({ t: i / 14 });
      const hairG = loft(hr, 44, (r, phi, o) => {
        const ph = phi > PI ? phi - TAU : phi, t = r.t;
        const sw = ph + 0.5 * (1 - t) * Math.exp(-((ph / 1.2) ** 2));          // strands sweep toward one side
        const quiff = 0.13 * Math.exp(-(((ph - 0.25) / 0.85) ** 2)) * Math.exp(-(((t - 0.78) / 0.22) ** 2)) + 0.03 * Math.exp(-((ph / 1.2) ** 2)) * (1 - t);
        const clump = 0.034 * Math.sin(8 * sw + 3 * t + 1.3 * Math.sin(3 * ph)) * Math.pow(t, 0.6);
        const inf = 0.12 * (1 - t * t * t) + 0.012 + quiff + clump * (1 - 0.5 * t * t);
        headPt(t * hairTheta(ph), ph, inf, o);
      }, { color: (r, phi, p, c) => { const ph = phi > PI ? phi - TAU : phi; const k = 0.8 + 0.14 * (1 - r.t) + 0.06 * Math.sin(8 * ph + 3 * r.t + 1.3 * Math.sin(3 * ph)); c[0] = c[1] = c[2] = k; } });
      add('hair', prep(hp(hairG), null, B.hair));
    }

    // ---------- neck
    add('skin', prep(loft(resample(norm([
      { y: 1.40, rx: 0.050, rz: 0.052 }, { y: 1.50, rx: 0.046, rz: 0.049 }, { y: 1.555, rx: 0.045, rz: 0.048, cz: 0.004 }, { y: 1.60, rx: 0.044, rz: 0.044, cz: 0.006 },
    ], { cz: 0 }), 2), 12, ringY), null, chain([[B.chest, 1.45], [B.neck, 1.49], [B.head, 1.56]])));

    // ---------- hoodie
    add('shirt', prep(loft(TORSO, 28, ringY, { color: (r, ph, p, c) => { if (r.y < 0.951) c[0] = c[1] = c[2] = 0.8; } }), null, torsoW));
    // hood lying around the neck
    {
      const pts = [[0.022, 1.385, 0.118], [0.075, 1.425, 0.085], [0.108, 1.462, 0.02], [0.098, 1.49, -0.055], [0.05, 1.502, -0.098], [0, 1.506, -0.108]];
      const all = pts.concat(pts.slice(0, -1).reverse().map((p) => [-p[0], p[1], p[2]]));
      const hood = sweep(all, {
        a: (t) => 0.012 + 0.024 * Math.sin(PI * t) + 0.012 * Math.pow(Math.sin(PI * t), 6), b: (t) => 0.012 + 0.018 * Math.sin(PI * t),
        seg: 8, samples: 24, normalFn: (C, t, o) => o.set(C.x, 0.25, C.z),
      });
      add('shirt', prep(hood, (x, y, z, o) => { o[0] = o[1] = o[2] = 0.93; }, B.chest));
      const drape = ellip(0, 0, 0, 0.118, 0.09, 0.03, 12, 8).rotateX(-0.2).translate(0, 1.39, -0.113);
      add('shirt', prep(drape, (x, y, z, o) => { const k = clamp((-z - 0.12) / 0.03, 0, 1); o[0] = o[1] = o[2] = 0.97 - 0.1 * k; }, B.chest));
    }
    // drawstrings + aglets
    for (const s of [-1, 1]) {
      const pts = [[s * 0.032, 1.40, 0.118], [s * 0.036, 1.36, 0.132], [s * 0.04, 1.31, 0.139], [s * 0.043, 1.275, 0.141]];
      add('palette', prep(sweep(pts, { a: 0.0042, b: 0.0042, seg: 6, samples: 8, up: [0, 0, 1] }), [0.94, 0.93, 0.9], B.chest));
      add('palette', prep(new THREE.CylinderGeometry(0.005, 0.0045, 0.018, 6).translate(s * 0.0435, 1.266, 0.141), [0.75, 0.62, 0.38], B.chest));
    }
    // kangaroo pocket
    add('shirt', prep(torsoPatch(12, 6, (u, v, o) => { o[0] = 0.985 + 0.13 * v; o[1] = (u * 2 - 1) * (0.62 - 0.2 * v); },
      (u, v) => { const e = Math.min(u, 1 - u, v * 0.6, 1 - v) ; return 0.002 + 0.008 * smooth(0, 0.12, e); },
      (u, v, c) => { const open = (u < 0.12 || u > 0.88) && v > 0.25 ? 0.72 : 1; const top = v > 0.92 ? 0.85 : 1; c[0] = c[1] = c[2] = Math.min(open, top) * 0.96; }), null, torsoW));
    // chest print
    {
      const pr = torsoPatch(14, 4, (u, v, o) => { o[0] = 1.175 + 0.10 * v; o[1] = (u - 0.5) * 1.12; }, () => 0.0035, null);
      add('print', prep(pr, null, torsoW));
    }
    // sleeves (pushed-up, scrunched cuffs) + forearms + hands + watch
    for (const s of [-1, 1]) {
      const sx = s * 0.215;
      const ARM = side(s, 'armL', 'armR'), FORE = side(s, 'foreL', 'foreR'), HAND = side(s, 'handL', 'handR');
      const sl = resample(norm([
        { y: 0.965, rx: 0.039, rz: 0.041 }, { y: 0.972, rx: 0.042, rz: 0.044 }, { y: 1.008, rx: 0.043, rz: 0.045 },
        { y: 1.016, rx: 0.047, rz: 0.050 }, { y: 1.05, rx: 0.049, rz: 0.052 }, { y: 1.135, rx: 0.049, rz: 0.053 },
        { y: 1.25, rx: 0.051, rz: 0.055 }, { y: 1.35, rx: 0.053, rz: 0.057 }, { y: 1.405, rx: 0.051, rz: 0.055 },
        { y: 1.44, rx: 0.038, rz: 0.042 }, { y: 1.455, rx: 0.0, rz: 0.0 },
      ], { cx: sx, p: 2 }), 2);
      add('shirt', prep(loft(sl, 12, ringY, { color: (r, ph, p, c) => { if (r.y < 1.012) c[0] = c[1] = c[2] = 0.8; } }), null, chain([[FORE, 1.09], [ARM, 1.18]])));
      // forearm skin
      add('skin', prep(loft(resample(norm([{ y: 0.87, rx: 0.025, rz: 0.029 }, { y: 0.93, rx: 0.031, rz: 0.034 }, { y: 1.0, rx: 0.035, rz: 0.038 }], { cx: sx }), 2), 12, ringY), null, FORE));
      if (s > 0) { // watch on the left wrist
        const wb = new THREE.TorusGeometry(1, 0.17, 4, 12).rotateX(PI / 2).scale(0.03, 0.03, 0.033).translate(sx, 0.905, 0);
        add('palette', prep(wb, [0.08, 0.08, 0.09], FORE));
        const face = new THREE.CylinderGeometry(0.0125, 0.0125, 0.007, 14).rotateZ(PI / 2).translate(sx + s * 0.031, 0.905, 0);
        add('palette', prep(face, (x, y, z, o) => { const rim = Math.hypot(y - 0.905, z) > 0.009 || Math.abs(x - sx) < s * 0.033 ? 1 : 0; o[0] = rim ? 0.82 : 0.1; o[1] = rim ? 0.68 : 0.12; o[2] = rim ? 0.42 : 0.14; }, FORE));
      }
      // hand (hand-bone local, then moved to the wrist)
      const wy = BIND[HAND][1], hpcs = [];
      const palm = loft(resample(norm([
        { y: 0.004, rx: 0.020, rz: 0.026 }, { y: -0.03, rx: 0.019, rz: 0.036, cx: -s * 0.002 }, { y: -0.072, rx: 0.016, rz: 0.040, cx: -s * 0.004 }, { y: -0.086, rx: 0.012, rz: 0.036, cx: -s * 0.006 },
      ], { cx: 0, p: 2.4 }), 2), 14, ringY);
      hpcs.push(palm);
      const fz = [0.027, 0.009, -0.009, -0.026], fl = [0.066, 0.073, 0.069, 0.055];
      for (let f = 0; f < 4; f++) {
        const L = fl[f], z0 = fz[f] * 0.96;
        hpcs.push(sweep([[-s * 0.002, -0.068, z0], [-s * 0.008, -0.068 - L * 0.5, z0 * 1.02], [-s * 0.022, -0.068 - L * 0.88, z0], [-s * 0.03, -0.068 - L, z0 * 0.98]],
          { a: (t) => 0.0088 - 0.0016 * t, b: (t) => (t > 0.92 ? 0.0075 * Math.sqrt(Math.max(0, (1 - t) / 0.08)) + 0.001 : 0.0078), seg: 6, samples: 6, up: [s, 0, 0] }));
      }
      hpcs.push(sweep([[-s * 0.006, -0.012, 0.022], [-s * 0.016, -0.036, 0.038], [-s * 0.026, -0.058, 0.044], [-s * 0.03, -0.068, 0.043]],
        { a: (t) => 0.0105 - 0.002 * t, b: (t) => (t > 0.9 ? 0.0095 * Math.sqrt(Math.max(0, (1 - t) / 0.1)) + 0.001 : 0.0095), seg: 6, samples: 6, up: [s, 0, 0] }));
      for (const g of hpcs) add('skin', prep(g.translate(sx, wy, 0), (x, y, z, o) => { const tip = clamp((wy - 0.13 - y) / 0.02, 0, 1); o[1] = 1 - 0.05 * tip; o[2] = 1 - 0.06 * tip; }, HAND));
    }

    // ---------- trousers
    add('pants', prep(loft(resample(norm([
      { y: 0.792, rx: 0.0, rz: 0.0, rb: 0.0 }, { y: 0.80, rx: 0.07, rz: 0.05, rb: 0.055 }, { y: 0.84, rx: 0.146, rz: 0.098, rb: 0.106 }, { y: 0.885, rx: 0.14, rz: 0.096, rb: 0.1, cz: -0.002 },
      { y: 0.95, rx: 0.134, rz: 0.094, rb: 0.094 }, { y: 1.02, rx: 0.13, rz: 0.09, rb: 0.088 },
    ], { cz: 0, rb: 0.1 }), 2), 18, ringY), null, (y, x) => {
      const th = x >= 0 ? B.thighL : B.thighR;
      const w = 0.45 * smooth(0.89, 0.80, y) * smooth(0.0, 0.07, Math.abs(x));
      W[0] = B.hips; W[1] = th; W[2] = w;
    }));
    for (const s of [-1, 1]) {
      const TH = side(s, 'thighL', 'thighR'), SH = side(s, 'shinL', 'shinR');
      const lg = resample(norm([
        { y: 0.092, rx: 0.061, rz: 0.064 }, { y: 0.128, rx: 0.063, rz: 0.066 }, { y: 0.136, rx: 0.058, rz: 0.061 },
        { y: 0.25, rx: 0.056, rz: 0.059 }, { y: 0.39, rx: 0.061, rz: 0.066, cz: -0.006 }, { y: 0.505, rx: 0.061, rz: 0.064 },
        { y: 0.62, rx: 0.069, rz: 0.072 }, { y: 0.75, rx: 0.076, rz: 0.079 }, { y: 0.84, rx: 0.079, rz: 0.083 }, { y: 0.89, rx: 0.066, rz: 0.076 },
        { y: 0.93, rx: 0.048, rz: 0.055 }, { y: 0.95, rx: 0, rz: 0 },
      ], { cx: s * 0.092, cz: 0 }), 2);
      add('pants', prep(loft(lg, 14, ringY, {
        color: (r, ph, p, c) => { let k = r.y < 0.132 ? 0.78 : 1; k *= 1 - 0.1 * Math.exp(-(((Math.sin(ph) * s) - 1) ** 2) / 0.02); c[0] = c[1] = c[2] = k; },
      }), null, chain([[SH, 0.47], [TH, 0.55]])));
    }

    // ---------- sneakers
    for (const s of [-1, 1]) {
      const FOOT = side(s, 'footL', 'footR'), TOE = side(s, 'toeL', 'toeR'), cx = s * 0.094;
      const fw = (z) => { W[0] = FOOT; W[1] = TOE; W[2] = smooth(0.085, 0.145, z); };
      const shoePt = (r, ph, o) => {
        const sn = Math.sin(ph), cs = Math.cos(ph), h = (r.yt - r.yb) / 2;
        o[0] = cx + r.w * sexp(sn, r.p) * (sn * s < 0 ? 1.0 : 0.94); o[1] = r.yb + h + h * sexp(cs, r.p); o[2] = r.z;
      };
      const up = resample([
        { z: -0.086, w: 0.0, yb: 0.04, yt: 0.07, p: 2.4 },
        { z: -0.083, w: 0.026, yb: 0.022, yt: 0.098, p: 2.4 }, { z: -0.07, w: 0.039, yb: 0.02, yt: 0.112, p: 2.6 }, { z: -0.04, w: 0.044, yb: 0.02, yt: 0.12, p: 2.6 },
        { z: -0.005, w: 0.046, yb: 0.02, yt: 0.117, p: 2.6 }, { z: 0.035, w: 0.049, yb: 0.02, yt: 0.098, p: 2.6 }, { z: 0.085, w: 0.052, yb: 0.02, yt: 0.078, p: 2.6 },
        { z: 0.135, w: 0.051, yb: 0.02, yt: 0.065, p: 2.6 }, { z: 0.172, w: 0.044, yb: 0.022, yt: 0.057, p: 2.5 }, { z: 0.196, w: 0.028, yb: 0.025, yt: 0.051, p: 2.3 },
        { z: 0.204, w: 0.0, yb: 0.032, yt: 0.044, p: 2 },
      ], 2);
      add('shoes', prep(loft(up, 14, shoePt, { color: (r, ph, p, c) => { const k = (r.z > 0.135 && p[1] < 0.07) || (r.z < -0.035 && p[1] < 0.085) ? 0.84 : 1; c[0] = c[1] = c[2] = k; } }), null, fw, 'z'));
      const sole = resample([
        { z: -0.093, w: 0.0, yb: 0.004, yt: 0.026, p: 4 }, { z: -0.09, w: 0.034, yb: 0.0, yt: 0.03, p: 4 }, { z: -0.07, w: 0.047, yb: 0.0, yt: 0.031, p: 4 },
        { z: 0.0, w: 0.051, yb: 0.0, yt: 0.03, p: 4 }, { z: 0.085, w: 0.059, yb: 0.0, yt: 0.029, p: 4 }, { z: 0.15, w: 0.057, yb: 0.003, yt: 0.03, p: 4 },
        { z: 0.193, w: 0.042, yb: 0.01, yt: 0.033, p: 3.5 }, { z: 0.212, w: 0.022, yb: 0.017, yt: 0.035, p: 3 }, { z: 0.216, w: 0.0, yb: 0.022, yt: 0.034, p: 2 },
      ], 2);
      add('palette', prep(loft(sole, 12, shoePt, { color: (r, ph, p, c) => { const out = p[1] < r.yb + 0.007; c[0] = out ? 0.36 : 0.95; c[1] = out ? 0.36 : 0.94; c[2] = out ? 0.38 : 0.91; } }), null, fw, 'z'));
      // tongue + laces + heel tab
      add('shoes', prep(ellip(0, 0, 0, 0.03, 0.012, 0.05, 8, 5).rotateX(-0.45).translate(cx, 0.108, 0.0), (x, y, z, o) => { o[0] = o[1] = o[2] = 0.9; }, fw, 'z'));
      for (let i = 0; i < 4; i++) {
        const z = -0.002 + i * 0.026, y = 0.117 - i * 0.012;
        add('palette', prep(rbox(0.046, 0.006, 0.009).rotateX(0.45).translate(cx, y, z), [0.97, 0.96, 0.94], fw, 'z'));
      }
      add('palette', prep(rbox(0.018, 0.032, 0.012).translate(cx, 0.098, -0.086), [0.81, 0.68, 0.42], fw, 'z'));
    }

    // ---------- create skinned meshes (one per material)
    this.meshes = {};
    for (const k of Object.keys(parts)) {
      const g = mergeGeometries(parts[k], false);
      const m = new THREE.SkinnedMesh(g, M[k]);
      m.name = 'char_' + k; m.castShadow = k !== 'print'; m.receiveShadow = true; m.frustumCulled = false;
      this.root.add(m); m.bind(this.skeleton, new THREE.Matrix4());
      this.meshes[k] = m;
    }
  }

  _buildPack() {
    const C = BIND[B.chest][1];
    const dark = [0.15, 0.16, 0.18], mid = [0.22, 0.23, 0.26], gold = [0.81, 0.69, 0.47], strapC = [0.09, 0.09, 0.1];
    const pcs = [];
    const P = (g, c) => pcs.push(prep(g, c));
    const body = resample(norm([
      { y: 0.997, rx: 0, rz: 0 }, { y: 1.0, rx: 0.115, rz: 0.05 }, { y: 1.018, rx: 0.145, rz: 0.069 }, { y: 1.05, rx: 0.152, rz: 0.075 },
      { y: 1.29, rx: 0.151, rz: 0.075 }, { y: 1.36, rx: 0.144, rz: 0.072 }, { y: 1.41, rx: 0.118, rz: 0.062 }, { y: 1.437, rx: 0.07, rz: 0.042 }, { y: 1.446, rx: 0, rz: 0 },
    ], { cz: -0.192, p: 3.2 }), 2);
    P(loft(body, 20, ringY), dark);
    P(loft([{ y: 1.288, rx: 0.1535, rz: 0.0765, cz: -0.192, p: 3.2 }, { y: 1.31, rx: 0.1535, rz: 0.0765, cz: -0.192, p: 3.2 }], 20, ringY), gold);
    const pocket = resample(norm([
      { y: 1.035, rx: 0, rz: 0 }, { y: 1.04, rx: 0.1, rz: 0.022 }, { y: 1.06, rx: 0.118, rz: 0.03 }, { y: 1.19, rx: 0.116, rz: 0.03 }, { y: 1.215, rx: 0.098, rz: 0.024 }, { y: 1.222, rx: 0, rz: 0 },
    ], { cz: -0.286, p: 3 }), 2);
    P(loft(pocket, 16, ringY), mid);
    P(rbox(0.05, 0.03, 0.006).translate(0, 1.13, -0.318), gold);                    // tag
    P(rbox(0.012, 0.03, 0.008).translate(0.085, 1.172, -0.318), gold);               // zip pulls
    P(rbox(0.012, 0.03, 0.008).translate(0.12, 1.39, -0.25).rotateZ(0.0), gold);
    P(sweep([[-0.045, 1.425, -0.2], [-0.035, 1.468, -0.2], [0.035, 1.468, -0.2], [0.045, 1.425, -0.2]], { a: 0.009, b: 0.006, seg: 6, samples: 10, up: [0, 0, 1] }), strapC);
    // shoulder straps that follow the hoodie
    const tp = [0, 0, 0], tn = [0, 0, 0];
    for (const s of [-1, 1]) {
      const on = (y, ph, off) => { torsoSurf(y, s * ph, tp, tn); return [tp[0] + tn[0] * off, y, tp[2] + tn[2] * off]; };
      const pts = [
        [s * 0.095, 1.405, -0.125], [s * 0.12, 1.462, -0.075], [s * 0.128, 1.482, 0.0], on(1.455, 0.5, 0.012), on(1.40, 0.6, 0.012),
        on(1.30, 0.66, 0.011), on(1.19, 0.72, 0.011), on(1.09, 0.86, 0.011), on(1.045, 1.45, 0.011), [s * 0.135, 1.035, -0.125],
      ];
      P(sweep(pts, { a: 0.021, b: 0.0048, p: 3, seg: 4, samples: 26, phi0: PI / 4, normalFn: (Cp, t, o) => o.set(Cp.x, Cp.y - 1.24, Cp.z) }), strapC);
      const bk = on(1.215, 0.71, 0.017);
      P(rbox(0.05, 0.022, 0.008).rotateY(s * 0.55).translate(bk[0], bk[1], bk[2]), [0.55, 0.56, 0.58]);
    }
    const g = mergeGeometries(pcs, false).translate(0, -C, 0);
    this.pack = new THREE.Mesh(g, this.mats.pack);
    this.pack.name = 'backpack'; this.pack.castShadow = this.pack.receiveShadow = true;
    this.bones[B.chest].add(this.pack);
  }

  _buildHats() {
    const head = this.bones[B.head], hats = {};
    const crown = (inf, thFront, thBack, seg, rings, col) => {
      const rr = []; for (let i = 0; i <= rings; i++) rr.push({ t: i / rings });
      return loft(rr, seg, (r, phi, o) => {
        const ph = phi > PI ? phi - TAU : phi;
        const tm = lerp(thBack, thFront, 0.5 + 0.5 * Math.cos(ph));
        headPt(r.t * tm, ph, inf(r.t), o);
      }, { color: col });
    };
    const mk = (pcs, mat, name) => {
      const m = new THREE.Mesh(mergeGeometries(pcs.map((g) => prep(g, null)), false), mat);
      m.name = name; m.castShadow = m.receiveShadow = true; m.visible = false; head.add(m); return m;
    };
    const P = [0, 0, 0];
    const brim = (thF, inf, width, span, droop, thick, col) => {
      const pts = []; const n = 12;
      for (let i = 0; i <= n; i++) { const ph = (i / n * 2 - 1) * span; headPt(thF, ph, inf, P); const w = width(ph); const l = Math.hypot(P[0], P[2] - HC[2]) || 1; pts.push([P[0] + P[0] / l * w * 0.5, P[1] - droop(ph), P[2] + (P[2] - HC[2]) / l * w * 0.5]); }
      return sweep(pts, { a: (t) => Math.max(0.002, width((t * 2 - 1) * span) * 0.5), b: thick, seg: 8, samples: 20, p: 3, normalFn: (C, t, o) => o.set(0, 1, 0) });
    };
    const logoP = (th, inf, col, scale = 1) => { // a little extruded "P"
      headPt(th, 0, inf, P);
      const a = -(PI / 2 - th);
      const stem = rbox(0.0085 * scale, 0.036 * scale, 0.004).translate(0.0085 * scale, 0, 0);
      const bowl = new THREE.TorusGeometry(0.0095 * scale, 0.0042 * scale, 5, 10, PI).rotateZ(-PI / 2).translate(0.0085 * scale, 0.0085 * scale, 0);
      const bar = rbox(0.008 * scale, 0.0085 * scale, 0.004).translate(0.004 * scale, 0.0085 * scale + 0.0095 * scale, 0);
      const bar2 = rbox(0.008 * scale, 0.0085 * scale, 0.004).translate(0.004 * scale, 0.0085 * scale - 0.0095 * scale, 0);
      return [stem, bowl, bar, bar2].map((g) => prep(g.translate(-0.002 * scale, 0, 0).rotateX(a).translate(P[0], P[1], P[2]), col));
    };

    // ball cap: black with a gold P
    {
      const capC = [0.07, 0.07, 0.08];
      const pcs = [prep(crown((t) => 0.2 - 0.03 * t * t, 0.40 * PI, 0.5 * PI, 32, 10, (r, ph, p, c) => { const k = r.t > 0.9 ? 0.75 : 1; c[0] = capC[0] * k; c[1] = capC[1] * k; c[2] = capC[2] * k; }), null)];
      pcs.push(prep(brim(0.40 * PI, 0.17, (ph) => 0.082 * Math.pow(Math.max(0, Math.cos(ph * 1.15)), 0.6), 1.25, (ph) => 0.006 + 0.012 * ph * ph, 0.0045), capC));
      headPt(0, 0, 0.2, P); pcs.push(prep(ellip(P[0], P[1] + 0.002, P[2], 0.01, 0.006, 0.01, 8, 4), capC));
      pcs.push(...logoP(0.25 * PI, 0.205, [0.81, 0.69, 0.47]));
      hats.cap = mk(pcs, this.mats.cap, 'hat_cap');
    }
    // hard hat: Boilermaker gold, ridge + brim
    {
      const hc = [0.86, 0.6, 0.16];
      const pcs = [prep(crown((t) => 0.215 - 0.015 * t, 0.42 * PI, 0.5 * PI, 32, 10, null), hc)];
      const ridge = []; for (let i = 0; i <= 10; i++) { const u = i / 10, th = (u * 2 - 1) * 0.36 * PI; headPt(Math.abs(th), th < 0 ? PI : 0, 0.217, P); ridge.push([P[0], P[1], P[2]]); }
      pcs.push(prep(sweep(ridge, { a: 0.012, b: 0.013, seg: 8, samples: 16, normalFn: (C, t, o) => o.set(C.x - HC[0], C.y - HC[1], C.z - HC[2]) }), hc));
      const rim = []; for (let i = 0; i < 24; i++) { const ph = i / 24 * TAU; const w = 0.012 + 0.05 * Math.max(0, Math.cos(ph)) ** 2 + 0.02 * Math.max(0, -Math.cos(ph)); headPt(lerp(0.5 * PI, 0.42 * PI, 0.5 + 0.5 * Math.cos(ph)), ph, 0.2, P); const l = Math.hypot(P[0], P[2] - HC[2]); rim.push([P[0] + P[0] / l * w * 0.5, P[1] - 0.004, P[2] + (P[2] - HC[2]) / l * w * 0.5, w]); }
      pcs.push(prep(sweep(rim.map((r) => r.slice(0, 3)), { closed: true, a: (t) => { const ph = t * TAU; return 0.5 * (0.012 + 0.05 * Math.max(0, Math.cos(ph)) ** 2 + 0.02 * Math.max(0, -Math.cos(ph))); }, b: 0.0045, p: 3, seg: 6, samples: 32, normalFn: (C, t, o) => o.set(0, 1, 0) }), hc));
      pcs.push(...logoP(0.27 * PI, 0.218, [0.08, 0.08, 0.08], 0.95));
      hats.hardhat = mk(pcs, this.mats.hard, 'hat_hardhat');
    }
    // railroad engineer cap: puffy hickory-stripe crown, short brim
    {
      const rr = resample([
        { y: 0.125, k: 1.0 }, { y: 0.17, k: 1.07 }, { y: 0.212, k: 1.13 }, { y: 0.236, k: 1.08 }, { y: 0.248, k: 0.72 }, { y: 0.252, k: 0 },
      ], 3);
      const g = loft(rr, 32, (r, phi, o) => { const sn = Math.sin(phi), cs = Math.cos(phi); o[0] = sn * 0.103 * r.k; o[1] = r.y + 0.008 * cs * (r.y - 0.125) / 0.12; o[2] = HC[2] + 0.005 + cs * (cs > 0 ? 0.112 : 0.118) * r.k; },
        { color: (r, ph, p, c) => { const k = r.y < 0.137 ? 0.55 : 1; c[0] = c[1] = c[2] = k; } });
      const pcs = [prep(g, null)];
      const b = brim(0.405 * PI, 0.17, (ph) => 0.055 * Math.pow(Math.max(0, Math.cos(ph * 1.25)), 0.6), 1.12, (ph) => 0.012 + 0.006 * ph * ph, 0.004);
      const uv = b.attributes.uv.array; for (let i = 0; i < uv.length; i += 2) { uv[i] = 0.02; uv[i + 1] = 0.5; }
      pcs.push(prep(b, [0.7, 0.7, 0.7]));
      hats.engineer = mk(pcs, this.mats.eng, 'hat_engineer');
    }
    this.hats = hats;
  }

  // ============================================================ customisation
  apply(c) {
    if (!c) return;
    const M = this.mats, set = (m, v) => { if (typeof v === 'string' || typeof v === 'number') { try { m.color.set(v); } catch { /* bad colour */ } } };
    set(M.skin, c.skin); set(M.shirt, c.shirt); set(M.pants, c.pants); set(M.shoes, c.shoes); set(M.hair, c.hair);
    // print colour: gold on dark shirts, near-black on light ones
    const s = M.shirt.color, lum = 0.2126 * s.r + 0.7152 * s.g + 0.0722 * s.b;
    M.print.color.set(lum > 0.32 ? '#141414' : '#cfb991');
    if (lum < 0.32 && s.g > s.b * 1.3 && s.r > 0.25) M.print.color.set('#f2efe8');
    for (const [k, h] of Object.entries(this.hats)) h.visible = c.hat === k;
    this.hatHair = this.hats[c.hat] ? 0.86 : 1;
    if (this.pack) this.pack.visible = !!c.backpack;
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
    const breath = Math.sin(t * TAU / 3.6), ws = Math.sin(t * TAU / 8.5) * (1 - m) * g;
    const rise = S.rise;
    // feet
    const fL = this._gaitFoot(1, duty, travel, run, r, _foot); const zL = fL.zr, yL = fL.y, aZL = fL.z, pL = fL.p, stL = fL.st;
    const fR = this._gaitFoot(-1, duty, travel, run, r, _foot); const zR = fR.zr, yR = fR.y, aZR = fR.z, pR = fR.p, stR = fR.st;
    const swing = clamp((zL - zR) / Math.max(0.35, travel), -1, 1) * m * g;
    // pelvis
    const s01 = ((this.phase / PI) % 1 + 1) % 1;
    const bobA = (0.01 + 0.014 * run + 0.022 * r) * m * g;
    const bob = bobA * lerp(1, -1, run) * Math.cos(TAU * (s01 - duty));
    let hipsY = 0.97 - 0.01 * m - 0.012 * run * m - 0.035 * r * m + bob - crouch * 0.17 - 0.008 * (1 - m);
    hipsY = lerp(hipsY, 0.965, a);
    const sway = 0.016 * (1 - run) * m * g * Math.cos(this.phase - duty * PI);
    const yawP = -0.13 * (zL - zR) * m * g;
    const rollP = 0.04 * m * g * (1 - 0.5 * run) * Math.cos(this.phase - duty * PI) + 0.035 * ws;
    const hipsX = 0.06 * r * m + crouch * 0.12;
    buf[NB * 4] = 0; buf[NB * 4 + 1] = 0; buf[NB * 4 + 2] = 0;
    buf[NB * 4 + 3] = sway + 0.028 * ws; buf[NB * 4 + 4] = hipsY; buf[NB * 4 + 5] = 0;
    this._R(buf, B.base, 0, 0, -S.turn * m);
    this._R(buf, B.hips, hipsX, yawP, rollP);
    // spine / head
    const lean = 0.03 * m + 0.24 * r * m + a * lerp(0.07, -0.05, rise) + crouch * 0.35;
    const spX = lean * 0.45 + 0.004 * breath, spY = -yawP * 0.7, spZ = -rollP * 0.6 - 0.03 * ws;
    const chX = lean * 0.55 + 0.012 * breath * (1 - 0.5 * m), chY = -yawP * 0.9, chZ = -rollP * 0.3 - 0.01 * ws;
    this._R(buf, B.spine, spX, spY, spZ);
    this._R(buf, B.chest, chX, chY, chZ);
    const totX = hipsX + spX + chX, totY = yawP + spY + chY, totZ = rollP + spZ + chZ;
    const look = 1 - m;
    this._R(buf, B.neck, -totX * 0.35 + S.lookP * 0.4 * look, -totY * 0.4 + S.lookY * 0.4 * look, -totZ * 0.4);
    this._R(buf, B.head, -totX * 0.45 + S.lookP * 0.6 * look - 0.02 - 0.08 * crouch, -totY * 0.5 + S.lookY * 0.6 * look, -totZ * 0.5 + 0.02 * ws);
    this._R(buf, B.eyes, 0, 0, 0); this._R(buf, B.hair, 0, 0, 0);
    // arms
    const ampA = lerp(0.45, 0.62, run) * (1 - r) + 0.95 * r;
    for (let si = 0; si < 2; si++) { const s = SIDES[si];
      const own = s > 0 ? swing : -swing; // + = arm forward
      let ax = -own * ampA - 0.05 * r * m + 0.03 + 0.015 * Math.sin(t * 1.3 + s) * (1 - m);
      let az = s * (0.11 + 0.03 * m + 0.13 * r);
      let fx = -(0.16 + 0.12 * m + 0.22 * run * m + 1.15 * r * m) - 0.25 * Math.max(0, own) * m;
      // airborne
      const lead = s < 0 ? 1 : 0;
      const airX = lerp(-0.3, lead ? -0.75 : 0.35, rise), airZ = s * lerp(0.85, 0.3, rise), airF = lerp(-0.35, -0.75, rise);
      ax = lerp(ax, airX, a); az = lerp(az, airZ, a); fx = lerp(fx, airF, a);
      ax -= 0.2 * crouch; az += s * 0.25 * crouch; fx -= 0.3 * crouch;
      this._R(buf, s > 0 ? B.clavL : B.clavR, 0, 0, s * 0.012 * breath * (1 - m) + s * 0.03 * a * (1 - rise));
      this._R(buf, s > 0 ? B.armL : B.armR, ax, -s * (0.25 - 0.12 * r), az);
      this._R(buf, s > 0 ? B.foreL : B.foreR, fx, 0, 0);
      this._R(buf, s > 0 ? B.handL : B.handR, -0.12 - 0.1 * r, 0, s * (0.04 + 0.15 * a * (1 - rise)));
    }
    // legs: blend idle / gait / air targets, solve IK
    this._apply(buf);
    this.root.updateWorldMatrix(true, false);
    this.root.getWorldQuaternion(_qR);
    for (let si = 0; si < 2; si++) { const s = SIDES[si];
      const L = s > 0;
      let x = lerp(s * 0.11, s * (0.098 - 0.012 * m), m), z = lerp(s * 0.03, L ? aZL : aZR, m), y = lerp(AH, L ? yL : yR, m);
      let p = (L ? pL : pR) * m, yaw = lerp(s * 0.14, s * 0.05, m);
      const st = (L ? stL : stR) * m;
      // airborne: relative to the hip joint
      const hy = hipsY - 0.045, ldr = L ? 1 : 0;
      const ay = hy + lerp(ldr ? -0.8 : -0.79, ldr ? -0.44 : -0.64, rise), az = lerp(ldr ? 0.1 : -0.04, ldr ? 0.2 : -0.2, rise), ap = lerp(ldr ? -0.05 : 0.15, ldr ? 0.45 : 0.75, rise);
      x = lerp(x, s * 0.095, a); y = lerp(y, ay, a); z = lerp(z, az, a); p = lerp(p, ap, a); yaw = lerp(yaw, s * 0.08, a);
      this._R(buf, (L ? B.toeL : B.toeR), -clamp(p, 0, 0.9) * lerp(0.2, 1, st) * g, 0, 0);
      this.bones[L ? B.toeL : B.toeR].quaternion.fromArray(buf, (L ? B.toeL : B.toeR) * 4);
      const cy = Math.cos(yaw), sy = Math.sin(yaw);
      this._leg(s, x, y, z, p, yaw, s * 0.12 * cy + sy, -s * 0.12 * sy + cy);
    }
    this._read(buf, LEG_BONES);
  }

  _evalSkate(buf) {
    const S = this.s, t = this.time, ln = clamp(fin(this.lean), -1, 1);
    const c = 0.03 + 0.07 * smooth(0, 11, S.vMeas) + Math.max(0, S.crouch) * 0.15;
    buf.fill(0, NB * 4, NB * 4 + 6);
    buf[NB * 4 + 3] = ln * 0.05; buf[NB * 4 + 4] = 0.885 - c + 0.004 * Math.sin(t * 1.7);
    this._R(buf, B.base, 0, 0, 0);
    this._R(buf, B.hips, 0.1 + c * 0.6 - ln * 0.12, -1.38, 0);
    this._R(buf, B.spine, 0.1 + c * 0.5 - ln * 0.18, 0.22, 0);
    this._R(buf, B.chest, 0.05, 0.2 + 0.03 * Math.sin(t * 0.9), 0);
    this._R(buf, B.neck, -0.12 - c * 0.3 + ln * 0.1, 0.35, 0);
    this._R(buf, B.head, -0.1 - c * 0.4 + ln * 0.1, 0.55, 0);
    this._R(buf, B.eyes, 0, 0, 0); this._R(buf, B.hair, 0, 0, 0);
    for (let si = 0; si < 2; si++) { const s = SIDES[si];
      const front = s > 0;
      this._R(buf, front ? B.clavL : B.clavR, 0, 0, 0);
      this._R(buf, front ? B.armL : B.armR, front ? -0.25 : 0.15, -s * 0.3, s * ((front ? 0.55 : 0.45) + 0.05 * Math.sin(t * 1.2 + s)));
      this._R(buf, front ? B.foreL : B.foreR, front ? -0.45 : -0.35, 0, 0);
      this._R(buf, front ? B.handL : B.handR, -0.1, 0, s * 0.1);
      this._R(buf, front ? B.toeL : B.toeR, 0, 0, 0);
    }
    this._apply(buf);
    this.root.updateWorldMatrix(true, false);
    this.root.getWorldQuaternion(_qR);
    const y = this.skateDeck + AH;
    this._leg(1, 0.0, y, 0.21, 0, -1.25, -1, 0.25);
    this._leg(-1, 0.0, y, -0.23, 0, -1.65, -1, -0.25);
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
    buf[NB * 4 + 3] = 0; buf[NB * 4 + 4] = 0.97; buf[NB * 4 + 5] = 0;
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
  }

  _evalGlide(buf) {
    const t = this.time, ln = clamp(fin(this.lean), -1, 1);
    const S0 = BIND[B.armL][1];
    this._basePivot(buf, 1.05, -ln * 0.3, 0, S0, 0, 0, 1.26, -0.12);
    buf[NB * 4 + 3] = 0; buf[NB * 4 + 4] = 0.97; buf[NB * 4 + 5] = 0;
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
    this._apply(buf);
    this.root.updateWorldMatrix(true, false);
    this.root.getWorldQuaternion(_qR);
    for (let si = 0; si < 2; si++) { const s = SIDES[si];
      const up = s > 0 ? B.armL : B.armR;
      _T.set(s * 0.3, 1.55, 0.15); this.root.localToWorld(_T);
      _bx.set(s * 0.7, -0.7, -0.1).normalize().applyQuaternion(_qR);
      const lw = this._ik(up, up + 1, L_UA, L_FA, -1, _T, _bx);
      // overhand grip: fingers continue the forearm, palm faces down
      _by.set(0, 1, 0).applyQuaternion(lw);                  // forearm "up" axis (toward elbow)
      _bz.set(0, -1, 0).applyQuaternion(_qR);                 // palm normal (down)
      _bz.addScaledVector(_by, -_bz.dot(_by)).normalize();
      _bx.copy(_bz).multiplyScalar(-s);                      // palm faces -s*x
      _bz.crossVectors(_bx, _by);
      _m4.makeBasis(_bx, _by, _bz); _qD.setFromRotationMatrix(_m4);
      this._setEndWorld(up + 2, lw, _qD);
    }
    this._read(buf, ARM_BONES);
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

    // landing impulse (scaled by vertical speed before touchdown)
    if (grounded && !S.wasGrounded && target !== 2 && S.lastPose !== 2) {
      const imp = clamp((-S.airVy - 1.5) / 12, 0, 1);
      S.crouchV += imp * 19;
    }
    if (!grounded) S.airVy = vy;
    // hair inertia
    if (dt > 0) S.hairV -= (vy - S.lastVy) * 0.004;
    S.lastVy = vy;
    S.wasGrounded = grounded; S.lastPose = target;
    for (let rem = dt; rem > 1e-6;) {                 // springs, fixed sub-steps
      const h = Math.min(rem, 1 / 120); rem -= h;
      S.crouchV += (-150 * S.crouch - 17 * S.crouchV) * h; S.crouch += S.crouchV * h;
      S.hairV += (-500 * S.hair - 14 * S.hairV) * h; S.hair += S.hairV * h;
    }
    S.crouch = clamp(S.crouch, -0.3, 1.2); S.hair = clamp(S.hair, -0.12, 0.12);

    // gait phase: PI per footstep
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
      else this._evalSkate(buf);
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

    // face + hair details
    let eye = 1;
    if (S.blink >= 0) { S.blink += dt / 0.14; if (S.blink >= 1) S.blink = -1; else eye = 1 - 0.9 * Math.sin(PI * S.blink); }
    this.bones[B.eyes].scale.set(1, eye, 1);
    const hs = this.hatHair;
    this.bones[B.hair].scale.set(hs > 0.99 ? 1 : 0.965, hs * (1 + S.hair), hs > 0.99 ? 1 : 0.965);
  }
}
const LEG_BONES = [B.thighL, B.shinL, B.footL, B.thighR, B.shinR, B.footR];
const ARM_BONES = [B.armL, B.foreL, B.handL, B.armR, B.foreR, B.handR];
