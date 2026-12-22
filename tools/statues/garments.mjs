// Clothing for the posed figures. Garments are cut in the rest pose from MakeHuman's "tights" fitting proxy (a
// smooth body shell that carries skin weights), shaped there (loose trouser legs, flattened chests), skinned with
// the body, then given cloth behaviour in the pose: pushed clear of the layers under them, creased at bent joints,
// lightly rumpled, and finally given thickness with rounded edges. Hanging cloth (coat skirts) is draped with a
// small position-based cloth solver against the figure and the seat.
import {
  Mesh, V, getP, setP, normals, neighbors, subdivide, clip, smooth, offset, PointGrid, panel, smoothstep, clamp, fbm,
  boundaryLoops, merge, weld, subset, cleanup,
} from './mesh.mjs';
import { groupMesh, skin } from './mh.mjs';

/** subdivided tights proxy in the rest pose (with weights) */
export function tights(fig, levels = 1) {
  const m = groupMesh(fig.mh, fig.P, ['helper-tights']);
  const s = subdivide(m, levels);
  return s;
}
export function bodyRest(fig) { return groupMesh(fig.mh, fig.P, ['body']); }

/** per-vertex summed weight of bones whose names match re */
export function boneWeight(fig, m, re) {
  const ids = new Set(fig.sk.bones.filter((b) => re.test(b.name)).map((b) => b.i));
  return Array.from({ length: m.nv }, (_, i) => { const L = m.W[i]; let s = 0; for (let k = 0; k < L.length; k += 2) if (ids.has(L[k])) s += L[k + 1]; return s; });
}
/** cut a mesh by a rest-space field f(p, i) <= 0 keeps */
export function cut(m, f) { return clip(m, Array.from({ length: m.nv }, (_, i) => f(getP(m, i), i))); }

/** copy skin weights to `m` from the nearest vertex of `src` (both rest pose) */
export function weightsFrom(m, src, cell = 0.03) {
  const g = new PointGrid(src, cell);
  m.W = [];
  for (let i = 0; i < m.nv; i++) { let j = g.nearest(getP(m, i), cell); if (j < 0) j = g.nearest(getP(m, i), 0.3); m.W.push(j >= 0 ? src.W[j].slice() : []); }
  return m;
}
/** distance from p to segment ab, and param t */
export function segDist(p, a, b) {
  const ab = V.sub(b, a), t = clamp(V.dot(V.sub(p, a), ab) / V.dot(ab, ab), 0, 1);
  return { d: V.dist(p, V.add(a, V.mul(ab, t))), t, c: V.add(a, V.mul(ab, t)) };
}
/** rest pose: push vertices radially away from segment ab to at least rmin(t) (loose sleeves / trouser legs) */
export function inflate(m, a, b, rmin, mask = () => 1, ovalZ = 1) {
  for (let i = 0; i < m.nv; i++) {
    const p = getP(m, i), w = mask(p, i); if (w <= 0) continue;
    const ab = V.sub(b, a), t = V.dot(V.sub(p, a), ab) / V.dot(ab, ab); if (t < -0.05 || t > 1.05) continue;
    const c = V.add(a, V.mul(ab, clamp(t, 0, 1))), r = V.sub(p, c); const d = V.len(r); if (d < 1e-6) continue;
    const want = rmin(clamp(t, 0, 1), V.mul(r, 1 / d));
    if (d < want) setP(m, i, V.add(c, V.mul(r, 1 + (want / d - 1) * w)));
  }
  return m;
}

/** posed: push `m` outside the surface `grid` (a PointGrid over posed inner layers) by at least clear(i) */
export function pushOut(m, grid, clear, { iters = 3, maxR = 0.08, relax = 2, onlyIn = false } = {}) {
  const nb = neighbors(m);
  for (let it = 0; it < iters; it++) {
    for (let i = 0; i < m.nv; i++) {
      const p = getP(m, i), q = grid.sd(p, maxR); if (q.i < 0) continue;
      const c = typeof clear === 'function' ? clear(i, p) : clear;
      if (q.d < c) setP(m, i, V.add(p, V.mul(q.n, c - q.d)));
    }
    if (relax && it < iters - 1) smooth(m, relax, 0.6, { nb });
  }
  return m;
}

/**
 * posed: let cloth hang taut over what is under it: Laplacian relaxation (which bridges hollows and loses
 * anatomy) alternating with push-out from the inner layers. Boundary vertices relax only along the boundary.
 */
export function clothRelax(m, grid, clear, { iters = 12, lambda = 0.5, maxR = 0.08, w = null } = {}) {
  const nb = neighbors(m), loops = boundaryLoops(m), bn = new Map();
  for (const L of loops) for (let k = 0; k < L.length; k++) bn.set(L[k], [L[(k + L.length - 1) % L.length], L[(k + 1) % L.length]]);
  const tmp = new Float64Array(m.nv * 3);
  for (let it = 0; it < iters; it++) {
    for (let i = 0; i < m.nv; i++) {
      const L = bn.get(i) || nb[i]; const k = lambda * (w ? w(i) : 1);
      let x = 0, y = 0, z = 0; for (const j of L) { x += m.P[j * 3]; y += m.P[j * 3 + 1]; z += m.P[j * 3 + 2]; }
      const n = L.length || 1;
      tmp[i * 3] = m.P[i * 3] + (x / n - m.P[i * 3]) * k; tmp[i * 3 + 1] = m.P[i * 3 + 1] + (y / n - m.P[i * 3 + 1]) * k; tmp[i * 3 + 2] = m.P[i * 3 + 2] + (z / n - m.P[i * 3 + 2]) * k;
    }
    for (let i = 0; i < tmp.length; i++) m.P[i] = tmp[i];
    pushOut(m, grid, clear, { iters: 1, maxR, relax: 0 });
  }
  // the push-out follows the nearest vertex below, which leaves small steps: settle them (the clearance absorbs it)
  for (let it = 0; it < 3; it++) {
    for (let i = 0; i < m.nv; i++) { const L = bn.get(i) || nb[i]; let x = 0, y = 0, z = 0; for (const j of L) { x += m.P[j * 3]; y += m.P[j * 3 + 1]; z += m.P[j * 3 + 2]; } const n = L.length || 1; tmp[i * 3] = (m.P[i * 3] + x / n) / 2; tmp[i * 3 + 1] = (m.P[i * 3 + 1] + y / n) / 2; tmp[i * 3 + 2] = (m.P[i * 3 + 2] + z / n) / 2; }
    for (let i = 0; i < tmp.length; i++) m.P[i] = tmp[i];
  }
  return m;
}

/** posed: creases on the inside of a bent joint. A (proximal), J (joint), C (distal) world points. */
export function jointFolds(m, A, J, C, { amp = 0.006, radius = 0.16, k = 9, phase = 0, N = normals(m), mask = () => 1, outer = 0.25 } = {}) {
  const u = V.norm(V.sub(A, J)), w = V.norm(V.sub(C, J));
  const bend = V.norm(V.add(u, w)); // into the bend
  const hinge = V.norm(V.cross(u, w));
  const e1 = bend, e2 = V.cross(hinge, bend);
  for (let i = 0; i < m.nv; i++) {
    const p = getP(m, i), mk = mask(p, i); if (mk <= 0) continue;
    const r = V.sub(p, J), d = V.len(r); if (d > radius) continue;
    const rp = V.sub(r, V.mul(hinge, V.dot(r, hinge)));
    const ang = Math.atan2(V.dot(rp, e2), V.dot(rp, e1));
    const inside = smoothstep(-0.2, 0.6, V.dot(V.norm(rp), bend));
    const fall = smoothstep(radius, radius * 0.3, d);
    const lat = V.dot(r, hinge); // wavier toward the sides
    const a = amp * fall * (inside + outer * (1 - inside)) * mk;
    const s = Math.cos(ang * k + phase + Math.sin(lat * 40) * 0.8 + fbm(p[0] * 20, p[1] * 20, p[2] * 20) * 1.5);
    const disp = a * (s > 0 ? s : s * 0.45); // sharper ridges, softer troughs
    m.P[i * 3] += N[i * 3] * disp; m.P[i * 3 + 1] += N[i * 3 + 1] * disp; m.P[i * 3 + 2] += N[i * 3 + 2] * disp;
  }
  return m;
}
/** posed: soft cloth rumple (low-frequency displacement along the normal) */
export function rumple(m, amp = 0.002, freq = 9, seed = 0, mask = () => 1, N = normals(m)) {
  for (let i = 0; i < m.nv; i++) {
    const p = getP(m, i), a = amp * mask(p, i); if (!a) continue;
    const d = fbm(p[0] * freq + seed, p[1] * freq * 0.7, p[2] * freq - seed, 3) * a;
    m.P[i * 3] += N[i * 3] * d; m.P[i * 3 + 1] += N[i * 3 + 1] * d; m.P[i * 3 + 2] += N[i * 3 + 2] * d;
  }
  return m;
}

/**
 * A lofted band (collar, cuff, boot top, belt): rings[k] = array of points (closed loops of equal length). Returns
 * a mesh (open at both ends unless capped). Optionally closed=false for open strips (columns not wrapped).
 */
export function loft(rings, { wrap = true, capA = false, capB = false } = {}) {
  const m = new Mesh(); const n = rings[0].length;
  for (const r of rings) for (const p of r) m.P.push(p[0], p[1], p[2]);
  const cols = wrap ? n : n - 1;
  for (let k = 0; k < rings.length - 1; k++) for (let j = 0; j < cols; j++) {
    const a = k * n + j, b = k * n + (j + 1) % n, c = a + n, d = b + n;
    m.T.push(a, c, b, b, c, d);
  }
  const cap = (k, flipIt) => { let c = [0, 0, 0]; for (const p of rings[k]) c = V.add(c, p); c = V.mul(c, 1 / n); const ci = m.nv; m.P.push(...c); for (let j = 0; j < n; j++) { const a = k * n + j, b = k * n + (j + 1) % n; if (flipIt) m.T.push(a, ci, b); else m.T.push(a, b, ci); } };
  if (capA) cap(0, false); if (capB) cap(rings.length - 1, true);
  return m;
}
/** ring of n points around axis (o, dir) with radius function r(theta) and reference direction ref (theta = 0) */
export function ring(o, dir, ref, n, r) {
  const z = V.norm(dir), x = V.norm(V.sub(ref, V.mul(z, V.dot(ref, z)))), y = V.cross(z, x);
  return Array.from({ length: n }, (_, j) => { const a = (j / n) * Math.PI * 2, rr = typeof r === 'function' ? r(a) : r; return V.add(o, V.add(V.mul(x, Math.cos(a) * rr), V.mul(y, Math.sin(a) * rr))); });
}
/** rays from an axis to a surface: radius of `grid` surface around (o, dir) at angle a (rest pose) */
export function surfaceRadius(mesh, o, dir, ref, n, { maxR = 0.4, band = 0.02 } = {}) {
  const z = V.norm(dir), x = V.norm(V.sub(ref, V.mul(z, V.dot(ref, z)))), y = V.cross(z, x);
  const best = new Array(n).fill(0);
  for (let i = 0; i < mesh.nv; i++) {
    const p = getP(mesh, i), r = V.sub(p, o), h = V.dot(r, z); if (Math.abs(h) > band) continue;
    const px = V.dot(r, x), py = V.dot(r, y), d = Math.hypot(px, py); if (d > maxR) continue;
    let a = Math.atan2(py, px); if (a < 0) a += Math.PI * 2;
    const j = Math.round(a / (Math.PI * 2) * n) % n; best[j] = Math.max(best[j], d);
  }
  // fill gaps
  for (let pass = 0; pass < 3; pass++) for (let j = 0; j < n; j++) if (!best[j]) best[j] = Math.max(best[(j + n - 1) % n], best[(j + 1) % n]);
  const sm = best.map((_, j) => (best[(j + n - 1) % n] + 2 * best[j] + best[(j + 1) % n]) / 4);
  return (a) => { let t = (a / (Math.PI * 2)) * n; t = ((t % n) + n) % n; const j = Math.floor(t), f = t - j; return sm[j] * (1 - f) + sm[(j + 1) % n] * f; };
}

/**
 * Drape a hanging sheet with position-based dynamics.
 * top: array of fixed points (the seam), len: hanging length, rows: particles down; collide(p) -> corrected p;
 * returns Mesh (grid) whose first row is the seam.
 */
export function drape(top, len, rows, collide, { iters = 240, sub = 4, gravity = [0, -9.8, 0], init = null, stiff = 1, bendK = 0.3, dt = 1 / 60, damp = 0.985, wrap = false } = {}) {
  const cols = top.length, n = rows * cols;
  const P = new Array(n), Pp = new Array(n);
  const ds = len / (rows - 1);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const p = init ? init(c, r, r * ds) : V.add(top[c], [0, -r * ds, 0]);
    P[r * cols + c] = p; Pp[r * cols + c] = p.slice();
  }
  const cons = [];
  const addC = (a, b, k) => cons.push([a, b, V.dist(P[a], P[b]), k]);
  const id = (r, c) => r * cols + c;
  const cc = wrap ? cols : cols - 1;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cc; c++) addC(id(r, c), id(r, (c + 1) % cols), stiff);
  for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols; c++) addC(id(r, c), id(r + 1, c), stiff);
  for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cc; c++) { addC(id(r, c), id(r + 1, (c + 1) % cols), stiff * 0.5); addC(id(r, (c + 1) % cols), id(r + 1, c), stiff * 0.5); }
  for (let r = 0; r < rows - 2; r++) for (let c = 0; c < cols; c++) addC(id(r, c), id(r + 2, c), bendK);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cc - 1; c++) addC(id(r, c), id(r, (c + 2) % cols), bendK);
  // rest lengths from the intended (flat) layout: rows spaced ds, columns spaced like the seam
  for (const C of cons) {
    const [a, b] = C; const ra = Math.floor(a / cols), ca = a % cols, rb = Math.floor(b / cols), cb = b % cols;
    const seamD = (c0, c1) => V.dist(top[c0], top[c1]);
    const dr = Math.abs(rb - ra) * ds, dc = ca === cb ? 0 : seamD(ca, cb) * (1 + 0.15 * Math.min(ra, rb) / rows); // skirts flare
    C[2] = Math.hypot(dr, dc);
  }
  for (let it = 0; it < iters; it++) {
    for (let s = 0; s < sub; s++) {
      const h = dt / sub;
      for (let i = cols; i < n; i++) {
        const p = P[i], q = Pp[i];
        const v = V.mul(V.sub(p, q), damp);
        Pp[i] = p.slice();
        P[i] = V.add(V.add(p, v), V.mul(gravity, h * h));
      }
      for (let k = 0; k < 2; k++) for (const [a, b, L, kk] of cons) {
        const pa = P[a], pb = P[b], d = V.sub(pb, pa), l = V.len(d) || 1e-9, diff = (l - L) / l * 0.5 * kk;
        const fa = a < cols ? 0 : 1, fb = b < cols ? 0 : 1; const tot = fa + fb; if (!tot) continue;
        const corr = V.mul(d, diff * 2 / tot);
        if (fa) P[a] = V.add(pa, V.mul(corr, 1)); if (fb) P[b] = V.sub(pb, V.mul(corr, 1));
      }
      for (let i = cols; i < n; i++) P[i] = collide(P[i], i);
    }
  }
  const m = new Mesh(); for (const p of P) m.P.push(...p);
  for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cc; c++) {
    const a = id(r, c), b = id(r, (c + 1) % cols), c2 = id(r + 1, c), d = id(r + 1, (c + 1) % cols);
    m.T.push(a, b, c2, b, d, c2);
  }
  m.cols = cols; m.rows = rows;
  return m;
}

/** remove body triangles whose vertices are all hidden (vis(i) false) */
export function keepVisible(m, vis) {
  const v = Array.from({ length: m.nv }, (_, i) => vis(getP(m, i), i));
  return subset(m, (t) => v[m.T[t * 3]] || v[m.T[t * 3 + 1]] || v[m.T[t * 3 + 2]]);
}
export { skin };

/** smooth the cut edges of a garment along themselves (no jagged steps where it was cut from the coarse proxy) */
export function smoothEdges(m, iters = 8) {
  for (const L of boundaryLoops(m)) {
    const n = L.length; if (n < 5) continue;
    for (let it = 0; it < iters; it++) {
      const P0 = L.map((v) => getP(m, v));
      L.forEach((v, k) => setP(m, v, V.add(V.mul(P0[k], 0.5), V.mul(V.add(P0[(k + n - 1) % n], P0[(k + 1) % n]), 0.25))));
    }
  }
  return m;
}
