// Triangle-mesh toolkit for the statue bake (node, no dependencies).
// A Mesh is flat arrays: P (xyz per vertex), T (3 indices per triangle), optional per-vertex attributes A[name] =
// { dim, d } and optional skin weights W[v] = [bone, w, bone, w, ...]. Everything is plain JS arrays so that
// operations can grow them freely; sizes here are at most a few hundred thousand.

export class Mesh {
  constructor(P = [], T = []) { this.P = P; this.T = T; this.A = {}; this.W = null; }
  get nv() { return this.P.length / 3; }
  get nt() { return this.T.length / 3; }
  attr(name, dim = 1, fill = 0) {
    if (!this.A[name]) this.A[name] = { dim, d: new Array(this.nv * dim).fill(fill) };
    return this.A[name];
  }
  clone() {
    const m = new Mesh(this.P.slice(), this.T.slice());
    for (const k in this.A) m.A[k] = { dim: this.A[k].dim, d: this.A[k].d.slice() };
    if (this.W) m.W = this.W.map((w) => w.slice());
    return m;
  }
  /** append a vertex interpolated between existing ones: list of [index, weight] */
  mix(list) {
    const P = this.P; let x = 0, y = 0, z = 0;
    for (const [i, w] of list) { x += P[i * 3] * w; y += P[i * 3 + 1] * w; z += P[i * 3 + 2] * w; }
    const n = this.nv; P.push(x, y, z);
    for (const k in this.A) {
      const a = this.A[k];
      for (let c = 0; c < a.dim; c++) { let s = 0; for (const [i, w] of list) s += a.d[i * a.dim + c] * w; a.d.push(s); }
    }
    if (this.W) {
      const acc = new Map();
      for (const [i, w] of list) { const L = this.W[i]; for (let j = 0; j < L.length; j += 2) acc.set(L[j], (acc.get(L[j]) || 0) + L[j + 1] * w); }
      const out = []; for (const [b, w] of acc) if (w > 1e-4) out.push(b, w);
      this.W.push(out);
    }
    return n;
  }
}

// ------------------------------------------------------------------ small vector helpers
export const V = {
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a) => Math.hypot(a[0], a[1], a[2]),
  norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
  dist: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]),
};
export const getP = (m, i) => [m.P[i * 3], m.P[i * 3 + 1], m.P[i * 3 + 2]];
export const setP = (m, i, p) => { m.P[i * 3] = p[0]; m.P[i * 3 + 1] = p[1]; m.P[i * 3 + 2] = p[2]; };
export const smoothstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// seeded random + value noise
export function rng(seed = 1) { let s = seed >>> 0 || 1; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function hash3(i, j, k) { let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 1440662683); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; }
export function noise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  let fx = x - xi, fy = y - yi, fz = z - zi; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  const L = (a, b, t) => a + (b - a) * t;
  return L(L(L(hash3(xi, yi, zi), hash3(xi + 1, yi, zi), fx), L(hash3(xi, yi + 1, zi), hash3(xi + 1, yi + 1, zi), fx), fy),
    L(L(hash3(xi, yi, zi + 1), hash3(xi + 1, yi, zi + 1), fx), L(hash3(xi, yi + 1, zi + 1), hash3(xi + 1, yi + 1, zi + 1), fx), fy), fz) * 2 - 1;
}
export function fbm(x, y, z, o = 3) { let s = 0, a = 0.5, f = 1; for (let i = 0; i < o; i++) { s += a * noise3(x * f, y * f, z * f); f *= 2.03; a *= 0.5; } return s; }

// ------------------------------------------------------------------ topology
export function normals(m) {
  const N = new Float64Array(m.nv * 3), P = m.P, T = m.T;
  for (let t = 0; t < T.length; t += 3) {
    const a = T[t] * 3, b = T[t + 1] * 3, c = T[t + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const i of [a, b, c]) { N[i] += nx; N[i + 1] += ny; N[i + 2] += nz; }
  }
  for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; }
  return N;
}
export function neighbors(m) {
  const nb = Array.from({ length: m.nv }, () => []);
  const T = m.T;
  const add = (a, b) => { if (!nb[a].includes(b)) nb[a].push(b); };
  for (let t = 0; t < T.length; t += 3) for (let k = 0; k < 3; k++) { const a = T[t + k], b = T[t + (k + 1) % 3]; add(a, b); add(b, a); }
  return nb;
}
/** boundary edges as directed pairs following face winding; returns loops (arrays of vertex indices). */
export function boundaryLoops(m) {
  const T = m.T, cnt = new Map();
  for (let t = 0; t < T.length; t += 3) for (let k = 0; k < 3; k++) {
    const a = T[t + k], b = T[t + (k + 1) % 3], key = a < b ? a * 4194304 + b : b * 4194304 + a;
    cnt.set(key, (cnt.get(key) || 0) + 1);
  }
  const next = new Map();
  for (let t = 0; t < T.length; t += 3) for (let k = 0; k < 3; k++) {
    const a = T[t + k], b = T[t + (k + 1) % 3], key = a < b ? a * 4194304 + b : b * 4194304 + a;
    if (cnt.get(key) === 1) next.set(a, b);
  }
  const loops = [], seen = new Set();
  for (const s of next.keys()) {
    if (seen.has(s)) continue;
    const L = []; let v = s, guard = 0;
    while (v !== undefined && !seen.has(v) && guard++ < 1e6) { seen.add(v); L.push(v); v = next.get(v); }
    if (L.length > 2) loops.push(L);
  }
  return loops;
}
/** keep triangles for which keep(t) is true; drop unused vertices. */
export function subset(m, keep) {
  const T = [], used = new Int32Array(m.nv).fill(-1);
  for (let t = 0; t < m.nt; t++) if (keep(t)) T.push(m.T[t * 3], m.T[t * 3 + 1], m.T[t * 3 + 2]);
  return compact(m, T, used);
}
function compact(m, T, used = new Int32Array(m.nv).fill(-1)) {
  const out = new Mesh();
  let n = 0; const order = [];
  for (let i = 0; i < T.length; i++) { const v = T[i]; if (used[v] < 0) { used[v] = n++; order.push(v); } T[i] = used[v]; }
  for (const v of order) out.P.push(m.P[v * 3], m.P[v * 3 + 1], m.P[v * 3 + 2]);
  for (const k in m.A) { const a = m.A[k], d = []; for (const v of order) for (let c = 0; c < a.dim; c++) d.push(a.d[v * a.dim + c]); out.A[k] = { dim: a.dim, d }; }
  if (m.W) out.W = order.map((v) => m.W[v].slice());
  out.T = T; out.map = used;
  return out;
}
export function cleanup(m) { return compact(m, m.T.slice()); }
export function merge(list) {
  const out = new Mesh(); const keys = new Set(); for (const m of list) for (const k in m.A) keys.add(k);
  const dims = {}; for (const m of list) for (const k in m.A) dims[k] = m.A[k].dim;
  for (const k of keys) out.A[k] = { dim: dims[k], d: [] };
  for (const m of list) {
    const o = out.nv;
    for (const x of m.P) out.P.push(x);
    for (const t of m.T) out.T.push(t + o);
    for (const k of keys) { const a = m.A[k]; if (a) for (const x of a.d) out.A[k].d.push(x); else for (let i = 0; i < m.nv * dims[k]; i++) out.A[k].d.push(k === 'snw' ? 1 : 0); }
  }
  return out;
}
/** merge vertices closer than eps (keeps the first) */
export function weld(m, eps = 1e-5) {
  const map = new Map(), remap = new Int32Array(m.nv), inv = 1 / eps;
  for (let i = 0; i < m.nv; i++) {
    const k = Math.round(m.P[i * 3] * inv) + ',' + Math.round(m.P[i * 3 + 1] * inv) + ',' + Math.round(m.P[i * 3 + 2] * inv);
    if (map.has(k)) remap[i] = map.get(k); else { map.set(k, i); remap[i] = i; }
  }
  const T = [];
  for (let t = 0; t < m.T.length; t += 3) {
    const a = remap[m.T[t]], b = remap[m.T[t + 1]], c = remap[m.T[t + 2]];
    if (a !== b && b !== c && a !== c) T.push(a, b, c);
  }
  return compact(m, T);
}
export function flip(m) { for (let t = 0; t < m.T.length; t += 3) { const x = m.T[t + 1]; m.T[t + 1] = m.T[t + 2]; m.T[t + 2] = x; } return m; }
export function transform(m, f) { for (let i = 0; i < m.nv; i++) setP(m, i, f(getP(m, i), i)); return m; }

// ------------------------------------------------------------------ smoothing / offset
/** Taubin smoothing; s(i) in 0..1 per vertex (or a constant) scales the step; pinned boundary optional. */
export function smooth(m, iters = 5, s = 1, { lambda = 0.5, mu = -0.53, nb = neighbors(m), pin = null } = {}) {
  const P = m.P, n = m.nv, tmp = new Float64Array(n * 3);
  const sw = typeof s === 'function' ? Float64Array.from({ length: n }, (_, i) => s(i)) : null;
  for (let it = 0; it < iters * 2; it++) {
    const f = it % 2 ? mu : lambda;
    for (let i = 0; i < n; i++) {
      const L = nb[i]; const w = sw ? sw[i] : s;
      if (!L.length || w <= 0 || (pin && pin[i])) { tmp[i * 3] = P[i * 3]; tmp[i * 3 + 1] = P[i * 3 + 1]; tmp[i * 3 + 2] = P[i * 3 + 2]; continue; }
      let x = 0, y = 0, z = 0; for (const j of L) { x += P[j * 3]; y += P[j * 3 + 1]; z += P[j * 3 + 2]; }
      const k = f * w / L.length;
      tmp[i * 3] = P[i * 3] + (x - L.length * P[i * 3]) * k; tmp[i * 3 + 1] = P[i * 3 + 1] + (y - L.length * P[i * 3 + 1]) * k; tmp[i * 3 + 2] = P[i * 3 + 2] + (z - L.length * P[i * 3 + 2]) * k;
    }
    for (let i = 0; i < n * 3; i++) P[i] = tmp[i];
  }
  return m;
}
/** smooth a per-vertex scalar array over the mesh */
export function smoothScalar(m, arr, iters = 4, nb = neighbors(m)) {
  let a = Float64Array.from(arr), b = new Float64Array(a.length);
  for (let it = 0; it < iters; it++) {
    for (let i = 0; i < a.length; i++) { const L = nb[i]; let s = a[i]; for (const j of L) s += a[j]; b[i] = s / (L.length + 1); }
    [a, b] = [b, a];
  }
  return a;
}
export function offset(m, d, N = normals(m)) {
  for (let i = 0; i < m.nv; i++) { const k = typeof d === 'function' ? d(i) : d; m.P[i * 3] += N[i * 3] * k; m.P[i * 3 + 1] += N[i * 3 + 1] * k; m.P[i * 3 + 2] += N[i * 3 + 2] * k; }
  return m;
}

// ------------------------------------------------------------------ clipping by a scalar field
/** keep the part where f(i) <= 0; triangles crossing the zero set are cut (new vertices interpolated). */
export function clip(m, f) {
  const F = Array.isArray(f) || ArrayBuffer.isView(f) ? Array.from(f) : Array.from({ length: m.nv }, (_, i) => f(i));
  const work = m.clone(), cache = new Map(), T = [];
  const E = (a, b) => {
    const key = a < b ? a + '_' + b : b + '_' + a;
    if (cache.has(key)) return cache.get(key);
    const t = F[a] / (F[a] - F[b]);
    const v = work.mix([[a, 1 - t], [b, t]]); F.push(0); cache.set(key, v); return v;
  };
  for (let t = 0; t < m.T.length; t += 3) {
    const v = [m.T[t], m.T[t + 1], m.T[t + 2]], ins = v.map((i) => F[i] <= 0), n = ins.filter(Boolean).length;
    if (n === 3) { T.push(...v); continue; }
    if (n === 0) continue;
    let r = 0; // rotate so the odd vertex is first
    if (n === 1) r = ins.indexOf(true); else r = ins.indexOf(false);
    const a = v[r], b = v[(r + 1) % 3], c = v[(r + 2) % 3];
    const eab = E(a, b), eac = E(a, c);
    if (n === 1) T.push(a, eab, eac);
    else { T.push(eab, b, c, eab, c, eac); }
  }
  return compact(work, T);
}

// ------------------------------------------------------------------ Loop subdivision (with boundaries)
export function subdivide(m, levels = 1) {
  let cur = m;
  for (let l = 0; l < levels; l++) cur = loopOnce(cur);
  return cur;
}
function loopOnce(m) {
  const T = m.T, nv = m.nv, edges = new Map(), out = new Mesh();
  const key = (a, b) => (a < b ? a * 4194304 + b : b * 4194304 + a);
  for (let t = 0; t < T.length; t += 3) for (let k = 0; k < 3; k++) {
    const a = T[t + k], b = T[t + (k + 1) % 3], c = T[t + (k + 2) % 3], kk = key(a, b);
    let e = edges.get(kk); if (!e) { e = { a, b, opp: [] }; edges.set(kk, e); } e.opp.push(c);
  }
  const nb = Array.from({ length: nv }, () => new Set()), bnd = Array.from({ length: nv }, () => []);
  for (const e of edges.values()) { nb[e.a].add(e.b); nb[e.b].add(e.a); if (e.opp.length === 1) { bnd[e.a].push(e.b); bnd[e.b].push(e.a); } }
  const P = m.P, NP = new Array(nv * 3);
  const keysA = Object.keys(m.A);
  for (const k of keysA) out.A[k] = { dim: m.A[k].dim, d: m.A[k].d.slice() };
  for (let i = 0; i < nv; i++) {
    if (bnd[i].length >= 2) {
      const [a, b] = bnd[i];
      for (let c = 0; c < 3; c++) NP[i * 3 + c] = 0.75 * P[i * 3 + c] + 0.125 * (P[a * 3 + c] + P[b * 3 + c]);
    } else {
      const L = [...nb[i]], n = L.length; if (!n) { for (let c = 0; c < 3; c++) NP[i * 3 + c] = P[i * 3 + c]; continue; }
      const beta = n === 3 ? 3 / 16 : 3 / (8 * n);
      for (let c = 0; c < 3; c++) { let s = 0; for (const j of L) s += P[j * 3 + c]; NP[i * 3 + c] = (1 - n * beta) * P[i * 3 + c] + beta * s; }
    }
  }
  out.P = NP;
  const ev = new Map();
  for (const [kk, e] of edges) {
    const idx = out.P.length / 3;
    for (let c = 0; c < 3; c++) {
      if (e.opp.length === 2) out.P.push(0.375 * (P[e.a * 3 + c] + P[e.b * 3 + c]) + 0.125 * (P[e.opp[0] * 3 + c] + P[e.opp[1] * 3 + c]));
      else out.P.push(0.5 * (P[e.a * 3 + c] + P[e.b * 3 + c]));
    }
    for (const k of keysA) { const a = out.A[k]; for (let c = 0; c < a.dim; c++) a.d.push(0.5 * (m.A[k].d[e.a * a.dim + c] + m.A[k].d[e.b * a.dim + c])); }
    ev.set(kk, idx);
  }
  if (m.W) {
    out.W = m.W.map((w) => w.slice());
    for (const [, e] of edges) { const tmp = new Mesh(); tmp.W = [m.W[e.a], m.W[e.b]]; tmp.P = [0, 0, 0, 0, 0, 0]; tmp.mix([[0, 0.5], [1, 0.5]]); out.W.push(tmp.W[2]); }
  }
  for (let t = 0; t < T.length; t += 3) {
    const a = T[t], b = T[t + 1], c = T[t + 2];
    const ab = ev.get(key(a, b)), bc = ev.get(key(b, c)), ca = ev.get(key(c, a));
    out.T.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
  }
  return out;
}

// ------------------------------------------------------------------ panels (cloth with thickness)
/**
 * Give an open sheet thickness: top = sheet + n*tOut, bottom = sheet - n*tIn (if closed), rounded rim on every
 * boundary loop. round: how far the rim bulges past the edge (default half the thickness).
 */
export function panel(sheet, tOut, tIn = 0, { closed = false, round = null, N = normals(sheet), lip = 0 } = {}) {
  const loops = boundaryLoops(sheet), nv = sheet.nv;
  const th = tOut + tIn, r = round ?? th * 0.5;
  const top = sheet.clone(); offset(top, tOut, N);
  const parts = [top];
  const res = new Mesh(); // we build one mesh: top verts [0,nv), bottom [nv,2nv) if closed, rim verts after
  res.P = top.P.slice(); res.T = top.T.slice();
  for (const k in sheet.A) res.A[k] = { dim: sheet.A[k].dim, d: sheet.A[k].d.slice() };
  const pushV = (p, src) => { const i = res.nv; res.P.push(p[0], p[1], p[2]); for (const k in res.A) { const a = res.A[k]; for (let c = 0; c < a.dim; c++) a.d.push(sheet.A[k].d[src * a.dim + c]); } return i; };
  let botBase = -1;
  if (closed) {
    botBase = res.nv;
    for (let i = 0; i < nv; i++) pushV([sheet.P[i * 3] - N[i * 3] * tIn, sheet.P[i * 3 + 1] - N[i * 3 + 1] * tIn, sheet.P[i * 3 + 2] - N[i * 3 + 2] * tIn], i);
    for (let t = 0; t < sheet.T.length; t += 3) res.T.push(botBase + sheet.T[t], botBase + sheet.T[t + 2], botBase + sheet.T[t + 1]);
  }
  for (const L of loops) {
    const n = L.length;
    // outward direction in the tangent plane at each boundary vertex
    const out = L.map((v, i) => {
      const p = getP(sheet, v), a = getP(sheet, L[(i - 1 + n) % n]), b = getP(sheet, L[(i + 1) % n]);
      const nn = [N[v * 3], N[v * 3 + 1], N[v * 3 + 2]];
      const e = V.norm(V.sub(b, a));
      return V.norm(V.cross(e, nn)); // boundary follows face winding: cross(edge, normal) points outward
    });
    const mid = [], bot = [];
    L.forEach((v, i) => {
      const p = getP(sheet, v), nn = [N[v * 3], N[v * 3 + 1], N[v * 3 + 2]], o = out[i];
      mid.push(pushV(V.add(p, V.add(V.mul(nn, (tOut - tIn) * 0.5), V.mul(o, r))), v));
      if (closed) bot.push(botBase + v);
      else bot.push(pushV(V.add(p, V.add(V.mul(nn, -tIn), V.mul(o, -lip))), v));
    });
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, a = L[i], b = L[j];
      // top edge a->b (face winding) => rim uses b->a
      res.T.push(b, a, mid[i], b, mid[i], mid[j]);
      res.T.push(mid[j], mid[i], bot[i], mid[j], bot[i], bot[j]);
    }
  }
  return res;
}

// ------------------------------------------------------------------ primitives
export function sphere(c, r, seg = 16, ring = 12, scale = [1, 1, 1]) {
  const m = new Mesh();
  for (let i = 0; i <= ring; i++) {
    const th = (i / ring) * Math.PI;
    for (let j = 0; j < seg; j++) {
      const ph = (j / seg) * Math.PI * 2;
      m.P.push(c[0] + r * scale[0] * Math.sin(th) * Math.cos(ph), c[1] + r * scale[1] * Math.cos(th), c[2] + r * scale[2] * Math.sin(th) * Math.sin(ph));
    }
  }
  for (let i = 0; i < ring; i++) for (let j = 0; j < seg; j++) {
    const a = i * seg + j, b = i * seg + (j + 1) % seg, c2 = a + seg, d = b + seg;
    if (i > 0) m.T.push(a, b, c2); if (i < ring - 1) m.T.push(b, d, c2);
  }
  return weld(m, 1e-7);
}
/** tube along a polyline with per-point radius (number or [rx, ry]) and optional fixed side vector; capped ends */
export function tube(pts0, rad, { seg = 12, side = null, cap = true, closedLoop = false } = {}) {
  const pts = pts0.filter((p, i) => i === 0 || V.dist(p, pts0[i - 1]) > 1e-4);
  const m = new Mesh(), n = pts.length;
  let prevN = null;
  const frames = pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    const t = closedLoop ? V.norm(V.sub(pts[(i + 1) % n], pts[(i - 1 + n) % n])) : V.norm(V.sub(b, a));
    let s = side ? (typeof side === 'function' ? side(i) : side) : (prevN || (Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
    let nn = V.norm(V.sub(s, V.mul(t, V.dot(s, t))));
    prevN = nn;
    return { t, n: nn, b: V.cross(t, nn) };
  });
  pts.forEach((p, i) => {
    const r = typeof rad === 'function' ? rad(i / (n - 1)) : Array.isArray(rad) ? rad[i] : rad;
    const [rx, ry] = Array.isArray(r) ? r : [r, r];
    const F = frames[i];
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * Math.PI * 2;
      m.P.push(...V.add(p, V.add(V.mul(F.n, Math.cos(a) * rx), V.mul(F.b, Math.sin(a) * ry))));
    }
  });
  const rings = closedLoop ? n : n - 1;
  for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) {
    const i2 = (i + 1) % n, a = i * seg + j, b = i * seg + (j + 1) % seg, c = i2 * seg + j, d = i2 * seg + (j + 1) % seg;
    m.T.push(a, c, b, b, c, d);
  }
  if (cap && !closedLoop) {
    for (const [i, dir] of [[0, -1], [n - 1, 1]]) {
      const ci = m.nv; m.P.push(...V.add(pts[i], V.mul(frames[i].t, 0)));
      for (let j = 0; j < seg; j++) { const a = i * seg + j, b = i * seg + (j + 1) % seg; if (dir > 0) m.T.push(a, b, ci); else m.T.push(b, a, ci); }
    }
  }
  return m;
}
/** lathe a profile [[r, y], ...] about +y, then place with a basis (x, y, z axes) and origin */
export function lathe(prof, seg = 24, { o = [0, 0, 0], ax = [1, 0, 0], ay = [0, 1, 0], az = [0, 0, 1], a0 = 0, a1 = Math.PI * 2, scale = [1, 1] } = {}) {
  const m = new Mesh(); const full = Math.abs(a1 - a0 - Math.PI * 2) < 1e-6, cols = full ? seg : seg + 1;
  for (const [r, y] of prof) for (let j = 0; j < cols; j++) {
    const a = a0 + (j / seg) * (a1 - a0), x = Math.cos(a) * r * scale[0], z = Math.sin(a) * r * scale[1];
    m.P.push(o[0] + ax[0] * x + ay[0] * y + az[0] * z, o[1] + ax[1] * x + ay[1] * y + az[1] * z, o[2] + ax[2] * x + ay[2] * y + az[2] * z);
  }
  for (let i = 0; i < prof.length - 1; i++) for (let j = 0; j < seg; j++) {
    const a = i * cols + j, b = i * cols + (full ? (j + 1) % seg : j + 1), c = a + cols, d = b + cols;
    m.T.push(a, b, c, b, d, c);
  }
  return weld(m, 1e-7);
}
/** rounded box: half sizes h, corner radius r, placed with basis/origin */
export function roundBox(h, r, { o = [0, 0, 0], ax = [1, 0, 0], ay = [0, 1, 0], az = [0, 0, 1], seg = 3 } = {}) {
  // build a subdivided cube, project onto a rounded box
  const m = new Mesh(), N = 2 + seg * 2;
  const idx = new Map();
  const vert = (x, y, z) => { const k = x + ',' + y + ',' + z; if (idx.has(k)) return idx.get(k); const i = m.nv; m.P.push(x, y, z); idx.set(k, i); return i; };
  const faces = [[0, 1, 2, 1], [0, 1, 2, -1], [1, 2, 0, 1], [1, 2, 0, -1], [2, 0, 1, 1], [2, 0, 1, -1]];
  for (const [u, v, w, s] of faces) {
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const q = (a, b) => { const p = [0, 0, 0]; p[u] = a / N * 2 - 1; p[v] = b / N * 2 - 1; p[w] = s; return vert(p[0], p[1], p[2]); };
      const a = q(i, j), b = q(i + 1, j), c = q(i, j + 1), d = q(i + 1, j + 1);
      if (s > 0) m.T.push(a, b, d, a, d, c); else m.T.push(a, d, b, a, c, d);
    }
  }
  // orientation check per face type was done via s; now map to rounded box
  for (let i = 0; i < m.nv; i++) {
    let [x, y, z] = getP(m, i);
    // spread points toward the edges so the rounding gets vertices
    const sp = (t) => Math.sign(t) * Math.pow(Math.abs(t), 0.6);
    x = sp(x); y = sp(y); z = sp(z);
    const inner = [h[0] - r, h[1] - r, h[2] - r];
    const px = x * h[0], py = y * h[1], pz = z * h[2];
    const cx = clamp(px, -inner[0], inner[0]), cy = clamp(py, -inner[1], inner[1]), cz = clamp(pz, -inner[2], inner[2]);
    let d = V.norm([px - cx, py - cy, pz - cz]);
    if (V.len([px - cx, py - cy, pz - cz]) < 1e-9) d = [0, 0, 0];
    const p = [cx + d[0] * r, cy + d[1] * r, cz + d[2] * r];
    setP(m, i, [o[0] + ax[0] * p[0] + ay[0] * p[1] + az[0] * p[2], o[1] + ax[1] * p[0] + ay[1] * p[1] + az[1] * p[2], o[2] + ax[2] * p[0] + ay[2] * p[1] + az[2] * p[2]]);
  }
  fixWinding(m);
  return m;
}
/** make every triangle face away from the mesh centroid (for convex-ish primitives) */
export function fixWinding(m) {
  let c = [0, 0, 0]; for (let i = 0; i < m.nv; i++) c = V.add(c, getP(m, i)); c = V.mul(c, 1 / m.nv);
  for (let t = 0; t < m.T.length; t += 3) {
    const a = getP(m, m.T[t]), b = getP(m, m.T[t + 1]), d = getP(m, m.T[t + 2]);
    const n = V.cross(V.sub(b, a), V.sub(d, a)), mid = V.mul(V.add(V.add(a, b), d), 1 / 3);
    if (V.dot(n, V.sub(mid, c)) < 0) { const x = m.T[t + 1]; m.T[t + 1] = m.T[t + 2]; m.T[t + 2] = x; }
  }
  return m;
}
/** orthonormal basis from a primary axis z and an up hint */
export function basis(z, up = [0, 1, 0]) {
  z = V.norm(z); let x = V.cross(up, z); if (V.len(x) < 1e-6) x = V.cross([1, 0, 0], z); x = V.norm(x); const y = V.cross(z, x);
  return { ax: x, ay: y, az: z };
}

// ------------------------------------------------------------------ BVH + ray casting (for AO)
export class BVH {
  constructor(m) {
    this.m = m; const nt = m.nt, P = m.P, T = m.T;
    this.tri = new Int32Array(nt).map((_, i) => i);
    this.cen = new Float64Array(nt * 3); this.bb = new Float64Array(nt * 6);
    for (let t = 0; t < nt; t++) {
      let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
      for (let k = 0; k < 3; k++) { const v = T[t * 3 + k]; for (let c = 0; c < 3; c++) { mn[c] = Math.min(mn[c], P[v * 3 + c]); mx[c] = Math.max(mx[c], P[v * 3 + c]); } }
      for (let c = 0; c < 3; c++) { this.bb[t * 6 + c] = mn[c]; this.bb[t * 6 + 3 + c] = mx[c]; this.cen[t * 3 + c] = (mn[c] + mx[c]) / 2; }
    }
    this.nodes = []; this.root = this.build(0, nt);
  }
  build(s, e) {
    const node = { mn: [1e9, 1e9, 1e9], mx: [-1e9, -1e9, -1e9], s, e, l: null, r: null };
    for (let i = s; i < e; i++) { const t = this.tri[i]; for (let c = 0; c < 3; c++) { node.mn[c] = Math.min(node.mn[c], this.bb[t * 6 + c]); node.mx[c] = Math.max(node.mx[c], this.bb[t * 6 + 3 + c]); } }
    if (e - s <= 6) return node;
    const ext = [0, 1, 2].map((c) => node.mx[c] - node.mn[c]); const ax = ext.indexOf(Math.max(...ext));
    const sub = Array.from(this.tri.subarray(s, e)); sub.sort((a, b) => this.cen[a * 3 + ax] - this.cen[b * 3 + ax]);
    this.tri.set(sub, s); const mid = (s + e) >> 1;
    node.l = this.build(s, mid); node.r = this.build(mid, e);
    return node;
  }
  /** any hit within tmax? */
  occluded(o, d, tmax, skipTri = -1) {
    const inv = [1 / d[0], 1 / d[1], 1 / d[2]], P = this.m.P, T = this.m.T;
    const stack = [this.root];
    while (stack.length) {
      const n = stack.pop();
      let t0 = 0, t1 = tmax;
      for (let c = 0; c < 3; c++) {
        let a = (n.mn[c] - o[c]) * inv[c], b = (n.mx[c] - o[c]) * inv[c]; if (a > b) { const x = a; a = b; b = x; }
        t0 = Math.max(t0, a); t1 = Math.min(t1, b); if (t0 > t1) break;
      }
      if (t0 > t1) continue;
      if (!n.l) {
        for (let i = n.s; i < n.e; i++) {
          const t = this.tri[i]; if (t === skipTri) continue;
          const a = T[t * 3] * 3, b = T[t * 3 + 1] * 3, c = T[t * 3 + 2] * 3;
          const e1x = P[b] - P[a], e1y = P[b + 1] - P[a + 1], e1z = P[b + 2] - P[a + 2];
          const e2x = P[c] - P[a], e2y = P[c + 1] - P[a + 1], e2z = P[c + 2] - P[a + 2];
          const px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x;
          const det = e1x * px + e1y * py + e1z * pz; if (Math.abs(det) < 1e-12) continue;
          const id = 1 / det, tx = o[0] - P[a], ty = o[1] - P[a + 1], tz = o[2] - P[a + 2];
          const u = (tx * px + ty * py + tz * pz) * id; if (u < 0 || u > 1) continue;
          const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
          const v = (d[0] * qx + d[1] * qy + d[2] * qz) * id; if (v < 0 || u + v > 1) continue;
          const tt = (e2x * qx + e2y * qy + e2z * qz) * id;
          if (tt > 1e-5 && tt < tmax) return true;
        }
      } else { stack.push(n.l, n.r); }
    }
    return false;
  }
}
/** ambient occlusion per vertex (1 = open) against `occ` mesh (defaults to m) */
export function bakeAO(m, { rays = 24, dist = 0.25, occ = m, N = normals(m), seed = 3 } = {}) {
  const bvh = new BVH(occ), R = rng(seed), out = new Float64Array(m.nv);
  const dirs = []; for (let i = 0; i < rays; i++) { const u = (i + 0.5) / rays, a = i * 2.399963; const r = Math.sqrt(u); dirs.push([r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - u)]); }
  for (let i = 0; i < m.nv; i++) {
    const n = [N[i * 3], N[i * 3 + 1], N[i * 3 + 2]], B = basis(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]);
    const o = V.add(getP(m, i), V.mul(n, dist * 0.004 + 0.0004));
    const rot = R() * Math.PI * 2, cr = Math.cos(rot), sr = Math.sin(rot);
    let hit = 0;
    for (const [x0, y0, z] of dirs) {
      const x = x0 * cr - y0 * sr, y = x0 * sr + y0 * cr;
      const d = [B.ax[0] * x + B.ay[0] * y + B.az[0] * z, B.ax[1] * x + B.ay[1] * y + B.az[1] * z, B.ax[2] * x + B.ay[2] * y + B.az[2] * z];
      if (bvh.occluded(o, d, dist)) hit++;
    }
    out[i] = 1 - hit / rays;
  }
  return out;
}
/** signed mean-curvature-ish convexity (positive on ridges), normalised by scale */
export function convexity(m, scale = 0.01, N = normals(m), nb = neighbors(m)) {
  const out = new Float64Array(m.nv);
  for (let i = 0; i < m.nv; i++) {
    const L = nb[i]; if (!L.length) continue;
    let c = [0, 0, 0]; for (const j of L) c = V.add(c, getP(m, j)); c = V.mul(c, 1 / L.length);
    let avgLen = 0; for (const j of L) avgLen += V.dist(getP(m, j), getP(m, i)); avgLen /= L.length;
    const d = V.sub(getP(m, i), c);
    out[i] = V.dot(d, [N[i * 3], N[i * 3 + 1], N[i * 3 + 2]]) / Math.max(1e-6, avgLen * avgLen) * scale;
  }
  return out;
}

// ------------------------------------------------------------------ quadric edge-collapse decimation
export function decimate(m, target, { keepBoundary = 1e3 } = {}) {
  const nv = m.nv, P = m.P.slice(), Q = new Float64Array(nv * 10);
  const T = m.T.slice(); const alive = new Uint8Array(m.nt).fill(1);
  const addQ = (v, a, b, c, d, w = 1) => { const q = Q.subarray(v * 10, v * 10 + 10); q[0] += a * a * w; q[1] += a * b * w; q[2] += a * c * w; q[3] += a * d * w; q[4] += b * b * w; q[5] += b * c * w; q[6] += b * d * w; q[7] += c * c * w; q[8] += c * d * w; q[9] += d * d * w; };
  const vt = Array.from({ length: nv }, () => []);
  for (let t = 0; t < m.nt; t++) for (let k = 0; k < 3; k++) vt[T[t * 3 + k]].push(t);
  const plane = (t) => { const a = T[t * 3] * 3, b = T[t * 3 + 1] * 3, c = T[t * 3 + 2] * 3; const n = V.cross([P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]]); const area = V.len(n); const nn = V.mul(n, 1 / (area || 1)); return [...nn, -V.dot(nn, [P[a], P[a + 1], P[a + 2]]), area]; };
  for (let t = 0; t < m.nt; t++) { const [a, b, c, d, ar] = plane(t); for (let k = 0; k < 3; k++) addQ(T[t * 3 + k], a, b, c, d, ar); }
  // boundary constraint planes
  const ecount = new Map(), ek = (a, b) => (a < b ? a * 4194304 + b : b * 4194304 + a);
  for (let t = 0; t < m.nt; t++) for (let k = 0; k < 3; k++) { const kk = ek(T[t * 3 + k], T[t * 3 + (k + 1) % 3]); ecount.set(kk, (ecount.get(kk) || 0) + 1); }
  for (let t = 0; t < m.nt; t++) for (let k = 0; k < 3; k++) {
    const a = T[t * 3 + k], b = T[t * 3 + (k + 1) % 3];
    if (ecount.get(ek(a, b)) !== 1) continue;
    const [nx, ny, nz] = plane(t), e = V.sub([P[b * 3], P[b * 3 + 1], P[b * 3 + 2]], [P[a * 3], P[a * 3 + 1], P[a * 3 + 2]]);
    const pn = V.norm(V.cross(e, [nx, ny, nz])); const d = -V.dot(pn, [P[a * 3], P[a * 3 + 1], P[a * 3 + 2]]);
    const w = V.len(e) * V.len(e) * keepBoundary; addQ(a, ...pn, d, w); addQ(b, ...pn, d, w);
  }
  const err = (q, x, y, z) => q[0] * x * x + 2 * q[1] * x * y + 2 * q[2] * x * z + 2 * q[3] * x + q[4] * y * y + 2 * q[5] * y * z + 2 * q[6] * y + q[7] * z * z + 2 * q[8] * z + q[9];
  const parent = new Int32Array(nv).map((_, i) => i); const find = (v) => { while (parent[v] !== v) v = parent[v] = parent[parent[v]]; return v; };
  // heap of edges
  const heap = []; const push = (e) => { heap.push(e); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p].c <= heap[i].c) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = i * 2 + 1, r = l + 1; let s = i; if (l < heap.length && heap[l].c < heap[s].c) s = l; if (r < heap.length && heap[r].c < heap[s].c) s = r; if (s === i) break; [heap[s], heap[i]] = [heap[i], heap[s]]; i = s; } } return top; };
  const ver = new Int32Array(nv);
  const cost = (a, b) => {
    const q = new Float64Array(10); for (let i = 0; i < 10; i++) q[i] = Q[a * 10 + i] + Q[b * 10 + i];
    const cands = [[(P[a * 3] + P[b * 3]) / 2, (P[a * 3 + 1] + P[b * 3 + 1]) / 2, (P[a * 3 + 2] + P[b * 3 + 2]) / 2], [P[a * 3], P[a * 3 + 1], P[a * 3 + 2]], [P[b * 3], P[b * 3 + 1], P[b * 3 + 2]]];
    let best = null, bc = Infinity; for (const p of cands) { const c = err(q, ...p); if (c < bc) { bc = c; best = p; } }
    return { c: bc, p: best };
  };
  const seenE = new Set();
  for (let t = 0; t < m.nt; t++) for (let k = 0; k < 3; k++) { const a = T[t * 3 + k], b = T[t * 3 + (k + 1) % 3], kk = ek(a, b); if (seenE.has(kk)) continue; seenE.add(kk); const r = cost(a, b); push({ a, b, c: r.c, p: r.p, va: 0, vb: 0 }); }
  let tris = m.nt;
  const triNormal = (t, sub, rep) => { const v = [0, 1, 2].map((k) => { let x = find(T[t * 3 + k]); return x === sub ? rep : x; }); return v; };
  while (tris > target && heap.length) {
    const e = pop(); const a = find(e.a), b = find(e.b);
    if (a === b || e.va !== ver[e.a] || e.vb !== ver[e.b]) { if (a !== b && (e.a !== a || e.b !== b)) { const r = cost(a, b); push({ a, b, c: r.c, p: r.p, va: ver[a], vb: ver[b] }); } continue; }
    // flip check
    let bad = false; const np = e.p;
    for (const v of [a, b]) for (const t of vt[v]) {
      if (!alive[t]) continue; const ids = [0, 1, 2].map((k) => find(T[t * 3 + k])); if (ids.includes(a) && ids.includes(b)) continue;
      const pts = ids.map((x) => [P[x * 3], P[x * 3 + 1], P[x * 3 + 2]]); const n0 = V.cross(V.sub(pts[1], pts[0]), V.sub(pts[2], pts[0]));
      const p2 = ids.map((x, k) => (x === a || x === b ? np : pts[k])); const n1 = V.cross(V.sub(p2[1], p2[0]), V.sub(p2[2], p2[0]));
      if (V.dot(n0, n1) <= 1e-12 * V.len(n0) * V.len(n0) + 0) { bad = true; break; }
      if (V.dot(V.norm(n0), V.norm(n1)) < 0.2) { bad = true; break; }
    }
    if (bad) continue;
    parent[b] = a; P[a * 3] = np[0]; P[a * 3 + 1] = np[1]; P[a * 3 + 2] = np[2];
    for (let i = 0; i < 10; i++) Q[a * 10 + i] += Q[b * 10 + i];
    for (const t of vt[b]) vt[a].push(t);
    ver[a]++;
    const nbrs = new Set();
    for (const t of vt[a]) {
      if (!alive[t]) continue; const ids = [0, 1, 2].map((k) => find(T[t * 3 + k]));
      if (ids[0] === ids[1] || ids[1] === ids[2] || ids[0] === ids[2]) { alive[t] = 0; tris--; continue; }
      for (const x of ids) if (x !== a) nbrs.add(x);
    }
    vt[a] = vt[a].filter((t) => alive[t]);
    for (const x of nbrs) { const r = cost(a, x); push({ a, b: x, c: r.c, p: r.p, va: ver[a], vb: ver[x] }); }
  }
  const out = new Mesh(); out.P = P;
  for (const k in m.A) out.A[k] = { dim: m.A[k].dim, d: m.A[k].d.slice() };
  for (let t = 0; t < m.nt; t++) if (alive[t]) { const ids = [0, 1, 2].map((k) => find(T[t * 3 + k])); if (ids[0] !== ids[1] && ids[1] !== ids[2] && ids[0] !== ids[2]) out.T.push(...ids); }
  return compact(out, out.T.slice());
}

// ------------------------------------------------------------------ nearest-point queries (spatial hash)
export class PointGrid {
  constructor(m, cell = 0.03, N = normals(m)) {
    this.m = m; this.N = N; this.cell = cell; this.map = new Map();
    for (let i = 0; i < m.nv; i++) { const k = this.key(m.P[i * 3], m.P[i * 3 + 1], m.P[i * 3 + 2]); let a = this.map.get(k); if (!a) this.map.set(k, (a = [])); a.push(i); }
  }
  key(x, y, z) { const c = this.cell; return Math.floor(x / c) + ',' + Math.floor(y / c) + ',' + Math.floor(z / c); }
  nearest(p, maxR = this.cell) {
    const c = this.cell, r = Math.ceil(maxR / c), ix = Math.floor(p[0] / c), iy = Math.floor(p[1] / c), iz = Math.floor(p[2] / c);
    let best = -1, bd = maxR * maxR; const P = this.m.P;
    for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) for (let d = -r; d <= r; d++) {
      const L = this.map.get((ix + a) + ',' + (iy + b) + ',' + (iz + d)); if (!L) continue;
      for (const i of L) { const dx = P[i * 3] - p[0], dy = P[i * 3 + 1] - p[1], dz = P[i * 3 + 2] - p[2], dd = dx * dx + dy * dy + dz * dz; if (dd < bd) { bd = dd; best = i; } }
    }
    return best;
  }
  /** signed distance estimate: along the nearest vertex normal */
  sd(p, maxR = this.cell) {
    const i = this.nearest(p, maxR); if (i < 0) return { d: Infinity, i };
    const v = getP(this.m, i), n = [this.N[i * 3], this.N[i * 3 + 1], this.N[i * 3 + 2]];
    return { d: V.dot(V.sub(p, v), n), i, n, v };
  }
}
