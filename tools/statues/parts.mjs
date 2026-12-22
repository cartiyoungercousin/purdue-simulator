// Shared figure parts: rest-coordinate tagging, sculpted eyes, hair shells, boots with soles, props.
import {
  Mesh, V, getP, setP, normals, neighbors, subdivide, clip, smooth, offset, PointGrid, panel, smoothstep, clamp, fbm, noise3,
  sphere, tube, lathe, roundBox, basis, merge, weld, subset, boundaryLoops, smoothScalar,
} from './mesh.mjs';
import { groupMesh } from './mh.mjs';

/** remember rest positions as attribute 'r' so posed meshes can be cut by rest-space fields */
export function tagRest(m) { m.A.r = { dim: 3, d: m.P.slice() }; return m; }
export const rest = (m, i) => [m.A.r.d[i * 3], m.A.r.d[i * 3 + 1], m.A.r.d[i * 3 + 2]];
/** cut a posed mesh by a field of rest coordinates (keep f <= 0) */
export function cutRest(m, f) { return clip(m, Array.from({ length: m.nv }, (_, i) => f(rest(m, i), i, getP(m, i)))); }

/**
 * Sculpted eyes: smooth balls with a lightly incised iris ring and a shallow drilled pupil, the way a bronze
 * modeller cuts them. centre/radius from MakeHuman's eye helper (posed); gaze = posed eye bone direction.
 */
export function eyes(fig, posedHelper, pose, { s = 1, iris = 0.5, depth = 0.00045, pupil = 0.0007, gaze = null } = {}) {
  const out = [];
  for (const side of ['L', 'R']) {
    const b = fig.B['eye.' + side];
    // helper vertices of this eye: those nearer this eye's bone than the other one
    const other = pose.H[fig.B['eye.' + (side === 'L' ? 'R' : 'L')].i], mine = pose.H[b.i];
    const sel = []; for (let i = 0; i < posedHelper.nv; i++) { const p = getP(posedHelper, i); if (V.dist(p, mine) < V.dist(p, other)) sel.push(p); }
    let c = [0, 0, 0]; for (const p of sel) c = V.add(c, p); c = V.mul(c, 1 / sel.length);
    let r = 0; for (const p of sel) r += V.dist(p, c); r /= sel.length;
    let g = V.norm(V.sub(pose.tail(b.i), pose.H[b.i])); if (gaze) g = V.norm(gaze);
    // turned about the line of gaze, finely sampled across the front so the carving stays crisp
    const prof = [];
    for (let k = 0; k <= 30; k++) {
      const a = 0.004 + (k / 30) ** 1.6 * 2.2;
      let R = r * 0.985;
      R += r * 0.06 * smoothstep(iris + 0.08, 0.0, a);                        // cornea swell
      R -= depth * s * Math.exp(-Math.pow((a - iris) / 0.05, 2));            // incised iris edge
      R -= pupil * s * smoothstep(0.2, 0.12, a);                              // drilled pupil
      prof.push([R * Math.sin(a), R * Math.cos(a)]);
    }
    const bs = basis(g);
    out.push(orientOutward(lathe(prof, 28, { o: c, ax: bs.ax, ay: bs.az, az: bs.ay })));
  }
  return out;
}
function icosa(c, r) {
  const t = (1 + Math.sqrt(5)) / 2, m = new Mesh();
  const v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]];
  for (const p of v) { const n = V.norm(p); m.P.push(c[0] + n[0] * r, c[1] + n[1] * r, c[2] + n[2] * r); }
  m.T = [0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8, 3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1];
  m.sphere = { c, r };
  return m;
}
/** after subdividing an icosahedron, re-project to the sphere */
export function sphereMesh(c, r, levels = 3) {
  const m = subdivide(icosa(c, r), levels);
  for (let i = 0; i < m.nv; i++) setP(m, i, V.add(c, V.mul(V.norm(V.sub(getP(m, i), c)), r)));
  return m;
}
// eyes() subdivides an icosahedron without re-projection; do it properly there
const _sub = subdivide;

/**
 * Hair shell on the posed scalp. keep(restP) > 0 marks the hair region (smooth field, used as a cut at 0).
 * thick(restP) -> thickness; locks(restP, posedP) -> extra displacement (grooves). levels: subdivision.
 */
export function hairShell(bodyPosed, keepField, thick, locks, { levels = 2, rim = 0.0015 } = {}) {
  let h = cutRest(bodyPosed, (r) => -keepField(r));
  h = subdivide(h, levels);
  const N = normals(h);
  // distance-to-boundary falloff so the shell rises from the scalp at the hairline
  const loops = boundaryLoops(h); const bset = new Set(); for (const L of loops) for (const v of L) bset.add(v);
  const nb = neighbors(h); const dist = new Float64Array(h.nv).fill(1e9); const Q = [];
  for (const v of bset) { dist[v] = 0; Q.push(v); }
  for (let qi = 0; qi < Q.length; qi++) { const v = Q[qi]; for (const w of nb[v]) { const d = dist[v] + V.dist(getP(h, v), getP(h, w)); if (d < dist[w] - 1e-9) { dist[w] = d; Q.push(w); } } }
  const top = h.clone();
  for (let i = 0; i < h.nv; i++) {
    const r = rest(h, i), p = getP(h, i);
    const t = thick(r, p) * smoothstep(0, 0.018, dist[i]) + rim;
    const l = locks ? locks(r, p, dist[i]) : 0;
    setP(top, i, V.add(p, V.mul([N[i * 3], N[i * 3 + 1], N[i * 3 + 2]], t + l)));
  }
  smooth(top, 1, 0.5, { nb });
  // rim: join the shell's edge down to the scalp
  const out = new Mesh(top.P.slice(), top.T.slice());
  for (const L of loops) {
    const base = L.map((v) => { const i = out.nv; out.P.push(...V.sub(getP(h, v), V.mul([N[v * 3], N[v * 3 + 1], N[v * 3 + 2]], 0.001))); return i; });
    for (let k = 0; k < L.length; k++) { const a = L[k], b = L[(k + 1) % L.length]; out.T.push(b, a, base[k], b, base[k], base[(k + 1) % L.length]); }
  }
  return out;
}

/**
 * An ankle boot shaped round the posed foot: a lofted last (superelliptic sections fitted to the foot's width and
 * height, no toes), a shaft round the ankle, and a welted sole slab under it.
 * foot: posed points of the foot; a: ankle joint; toe: a toe joint (for the foot's direction); leg: unit vector up
 * the shin; legR(h): radius of the leg at height h above the ankle.
 */
export function boot(foot, a, toe, leg, legR, { soleY = 0.02, sole0 = null, thick = 0.007, shaftH = 0.12, welt = 0.004, n = 22, seg = 24 } = {}) {
  const up = [0, 1, 0], f = V.norm([toe[0] - a[0], 0, toe[2] - a[2]]), s = V.cross(up, f);
  const us = foot.map((p) => V.dot(V.sub(p, a), f)), umin = Math.min(...us), umax = Math.max(...us);
  const L = umax - umin, du = L / n;
  const sl = [];
  for (let k = 0; k <= n; k++) {
    const u = umin + L * (0.5 - 0.5 * Math.cos((k / n) * Math.PI));
    let wl = -1, wr = -1, top = soleY + 0.03;
    foot.forEach((p, i) => { if (Math.abs(us[i] - u) > du * 0.9) return; const x = V.dot(V.sub(p, a), s); wl = Math.max(wl, x); wr = Math.max(wr, -x); top = Math.max(top, p[1]); });
    sl.push({ u, wl: Math.max(wl, 0.01), wr: Math.max(wr, 0.01), top });
  }
  // smooth the profiles (no toe bumps), give a rounded toe and a firm heel
  for (let it = 0; it < 4; it++) for (const key of ['wl', 'wr', 'top']) { const v = sl.map((x) => x[key]); for (let k = 1; k < n; k++) sl[k][key] = (v[k - 1] + 2 * v[k] + v[k + 1]) / 4; }
  const rings = [];
  const ringAt = (o, hw, y0, y1, ex = 2.6) => {
    const pts = [], yc = (y0 + y1) / 2, hh = (y1 - y0) / 2;
    for (let j = 0; j < seg; j++) {
      const t = (j / seg) * Math.PI * 2, c = Math.cos(t), sn = Math.sin(t);
      const e = sn < 0 ? 3.2 : ex;
      const x = Math.sign(c) * Math.pow(Math.abs(c), 2 / e) * hw, y = yc + Math.sign(sn) * Math.pow(Math.abs(sn), 2 / e) * hh;
      pts.push(V.add(o, V.add(V.mul(s, x), [0, y - o[1], 0])));
    }
    return pts;
  };
  sl.forEach((x, k) => {
    const t = k / n, toeK = smoothstep(0.7, 1.0, t), heelK = smoothstep(0.12, 0.0, t);
    const hw = (x.wl + x.wr) / 2 + thick, off = (x.wl - x.wr) / 2;
    const o = V.add(a, V.add(V.mul(f, x.u + (k === 0 ? -thick : k === n ? thick : 0)), V.mul(s, off)));
    const top = Math.max(x.top + thick, soleY + 0.045) * (1 - 0.0 * toeK);
    const shrink = k === 0 || k === n ? 0.55 : 1 - 0.18 * Math.pow(toeK, 3) - 0.1 * Math.pow(heelK, 2);
    rings.push(ringAt(o, hw * shrink, soleY, soleY + (top - soleY) * (k === 0 || k === n ? 0.75 : 1)));
  });
  const last = loft(rings, { capA: true, capB: true });
  orientOutward(last);
  // shaft round the ankle (its top is hidden under the trouser hem)
  const sh = [];
  for (const h of [-0.035, 0.0, 0.04, 0.08, shaftH]) {
    const o = V.add(a, V.mul(leg, h));
    const ref = f;
    sh.push(Array.from({ length: seg }, (_, j) => { const t = (j / seg) * Math.PI * 2; const z = V.norm(V.cross(leg, V.cross(ref, leg))); const xx = V.cross(leg, z); return V.add(o, V.add(V.mul(z, Math.cos(t) * (legR(h) + thick) * 1.05), V.mul(xx, Math.sin(t) * (legR(h) + thick)))); }));
  }
  const shaft = orientOutward(loft(sh, { capA: true }));
  // sole
  const bottom = []; for (const r of rings) for (const p of r) if (p[1] < soleY + 0.004) bottom.push([p[0], p[2]]);
  const outline = resample(convexHull(bottom), 48);
  let cx = 0, cz = 0; for (const [x, z] of outline) { cx += x; cz += z; } cx /= outline.length; cz /= outline.length;
  const grown = outline.map(([x, z]) => { const d = Math.hypot(x - cx, z - cz) || 1; return [x + (x - cx) / d * welt, z + (z - cz) / d * welt]; });
  const sole = slab(grown, sole0 ?? 0, soleY + 0.002, 0.003);
  return [last, shaft, sole];
}
function loft(rings, { capA = false, capB = false } = {}) {
  const m = new Mesh(); const n = rings[0].length;
  for (const r of rings) for (const p of r) m.P.push(p[0], p[1], p[2]);
  for (let k = 0; k < rings.length - 1; k++) for (let j = 0; j < n; j++) { const a = k * n + j, b = k * n + (j + 1) % n, c = a + n, d = b + n; m.T.push(a, c, b, b, c, d); }
  const cap = (k, fl) => { let c = [0, 0, 0]; for (const p of rings[k]) c = V.add(c, p); c = V.mul(c, 1 / n); const ci = m.nv; m.P.push(...c); for (let j = 0; j < n; j++) { const a = k * n + j, b = k * n + (j + 1) % n; if (fl) m.T.push(a, ci, b); else m.T.push(a, b, ci); } };
  if (capA) cap(0, false); if (capB) cap(rings.length - 1, true);
  return m;
}
export function convexHull(pts) {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (const q of p.slice().reverse()) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}
export function resample(poly, n) {
  const L = []; let tot = 0; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); L.push(l); tot += l; }
  const out = []; let seg = 0, acc = 0;
  for (let k = 0; k < n; k++) {
    const d = (k / n) * tot; while (acc + L[seg] < d && seg < poly.length - 1) { acc += L[seg]; seg++; }
    const a = poly[seg], b = poly[(seg + 1) % poly.length], t = (d - acc) / (L[seg] || 1);
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  // smooth corners
  for (let it = 0; it < 3; it++) { const c = out.map((p) => p.slice()); for (let k = 0; k < n; k++) { const a = c[(k + n - 1) % n], b = c[(k + 1) % n]; out[k] = [(a[0] + 2 * c[k][0] + b[0]) / 4, (a[1] + 2 * c[k][1] + b[1]) / 4]; } }
  return out;
}
/** vertical slab from an outline (x, z) between y0 and y1 with a rounded top edge r */
export function slab(outline, y0, y1, r = 0.003) {
  const n = outline.length; let cx = 0, cz = 0; for (const [x, z] of outline) { cx += x; cz += z; } cx /= n; cz /= n;
  const inset = (k) => outline.map(([x, z]) => { const d = Math.hypot(x - cx, z - cz) || 1; return [x - (x - cx) / d * k, z - (z - cz) / d * k]; });
  const rings = [[inset(r), y0], [outline, y0 + r], [outline, y1 - r], [inset(r), y1]];
  const m = new Mesh();
  for (const [o, y] of rings) for (const [x, z] of o) m.P.push(x, y, z);
  // orientation: outline from convex hull is CCW in (x, z)
  for (let k = 0; k < rings.length - 1; k++) for (let j = 0; j < n; j++) { const a = k * n + j, b = k * n + (j + 1) % n, c = a + n, d = b + n; m.T.push(a, b, c, b, d, c); }
  for (const [k, top] of [[0, false], [3, true]]) { const ci = m.nv; m.P.push(cx, rings[k][1], cz); for (let j = 0; j < n; j++) { const a = k * n + j, b = k * n + (j + 1) % n; if (top) m.T.push(a, ci, b); else m.T.push(a, b, ci); } }
  orientOutward(m);
  return m;
}
/** flip a closed mesh so its triangles face away from its centroid on average */
export function orientOutward(m) {
  let c = [0, 0, 0]; for (let i = 0; i < m.nv; i++) c = V.add(c, getP(m, i)); c = V.mul(c, 1 / m.nv);
  let s = 0; for (let t = 0; t < m.nt; t++) { const a = getP(m, m.T[t * 3]), b = getP(m, m.T[t * 3 + 1]), d = getP(m, m.T[t * 3 + 2]); s += V.dot(V.cross(V.sub(b, a), V.sub(d, a)), V.sub(a, c)); }
  if (s < 0) for (let t = 0; t < m.T.length; t += 3) { const x = m.T[t + 1]; m.T[t + 1] = m.T[t + 2]; m.T[t + 2] = x; }
  return m;
}
export { _sub };
