// MakeHuman (CC0) base mesh: load, morph with targets, skeleton from joint helpers, posing with dual-quaternion
// skinning. Reads only data files (obj / target / json) from the folder given on the command line.
import fs from 'node:fs';
import path from 'node:path';
import { Mesh, V } from './mesh.mjs';

// ------------------------------------------------------------------ quaternions [x, y, z, w]
export const Q = {
  id: () => [0, 0, 0, 1],
  axis: (ax, a) => { const n = V.norm(ax), s = Math.sin(a / 2); return [n[0] * s, n[1] * s, n[2] * s, Math.cos(a / 2)]; },
  mul: (a, b) => [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]],
  conj: (a) => [-a[0], -a[1], -a[2], a[3]],
  rot: (q, v) => { // v + 2w(q x v) + 2 q x (q x v)
    const u = [q[0], q[1], q[2]], w = q[3], c1 = V.cross(u, v), c2 = V.cross(u, c1);
    return [v[0] + 2 * (w * c1[0] + c2[0]), v[1] + 2 * (w * c1[1] + c2[1]), v[2] + 2 * (w * c1[2] + c2[2])];
  },
  arc: (a, b) => { // shortest rotation a -> b
    a = V.norm(a); b = V.norm(b); const d = V.dot(a, b);
    if (d < -0.999999) { let ax = V.cross([1, 0, 0], a); if (V.len(ax) < 1e-6) ax = V.cross([0, 1, 0], a); return Q.axis(ax, Math.PI); }
    const c = V.cross(a, b); const q = [c[0], c[1], c[2], 1 + d]; const l = Math.hypot(...q); return q.map((x) => x / l);
  },
  norm: (q) => { const l = Math.hypot(...q); return q.map((x) => x / l); },
  /** rotation taking (a1, a2) frame to (b1, b2) frame (a1 -> b1 exactly, a2 -> b2 as well as possible) */
  align: (a1, a2, b1, b2) => {
    const q1 = Q.arc(a1, b1); const a2r = Q.rot(q1, a2);
    const n = V.norm(b1); const p = V.norm(V.sub(a2r, V.mul(n, V.dot(a2r, n)))), t = V.norm(V.sub(b2, V.mul(n, V.dot(b2, n))));
    const ang = Math.atan2(V.dot(V.cross(p, t), n), V.dot(p, t));
    return Q.mul(Q.axis(n, ang), q1);
  },
};

// ------------------------------------------------------------------ loading
export function loadMH(dir) {
  const base = path.join(dir, 'makehuman', 'data');
  const lines = fs.readFileSync(path.join(base, '3dobjs', 'base.obj'), 'utf8').split('\n');
  const P = [], groups = {}; let g = '';
  for (const l of lines) {
    if (l.startsWith('v ')) { const s = l.trim().split(/\s+/); P.push(+s[1], +s[2], +s[3]); }
    else if (l.startsWith('g ')) g = l.slice(2).trim();
    else if (l.startsWith('f ')) { const f = l.trim().split(/\s+/).slice(1).map((s) => parseInt(s, 10) - 1); (groups[g] ||= []).push(f); }
  }
  const skel = JSON.parse(fs.readFileSync(path.join(base, 'rigs', 'default.mhskel'), 'utf8'));
  const wj = JSON.parse(fs.readFileSync(path.join(base, 'rigs', 'default_weights.mhw'), 'utf8')).weights;
  const boneNames = Object.keys(skel.bones);
  const bid = Object.fromEntries(boneNames.map((b, i) => [b, i]));
  const W = Array.from({ length: P.length / 3 }, () => []);
  for (const b in wj) for (const [v, w] of wj[b]) W[v].push(bid[b], w);
  for (const L of W) { let s = 0; for (let i = 1; i < L.length; i += 2) s += L[i]; if (s > 0) for (let i = 1; i < L.length; i += 2) L[i] /= s; }
  const targetCache = new Map();
  const target = (name) => {
    if (targetCache.has(name)) return targetCache.get(name);
    const f = path.join(base, 'targets', name + '.target');
    const d = []; for (const l of fs.readFileSync(f, 'utf8').split('\n')) { if (!l || l[0] === '#') continue; const s = l.trim().split(/\s+/); if (s.length >= 4) d.push(+s[0], +s[1], +s[2], +s[3]); }
    targetCache.set(name, d); return d;
  };
  return { P, groups, skel, boneNames, bid, W, target };
}

/** apply targets [[name, weight], ...] to a copy of the base positions */
export function morph(mh, targets) {
  const P = mh.P.slice();
  for (const [name, w] of targets) {
    if (!w) continue; const d = mh.target(name);
    for (let i = 0; i < d.length; i += 4) { const v = d[i] * 3; P[v] += d[i + 1] * w; P[v + 1] += d[i + 2] * w; P[v + 2] += d[i + 3] * w; }
  }
  return P;
}

/** mesh (triangulated) from the named groups of the base, with skin weights; vertex ids map back to the base */
export function groupMesh(mh, P, names) {
  const m = new Mesh(); const map = new Map(); const ids = [];
  const vid = (v) => { if (map.has(v)) return map.get(v); const i = map.size; map.set(v, i); ids.push(v); m.P.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); return i; };
  for (const g of names) for (const f of mh.groups[g] || []) {
    const q = f.map(vid);
    if (q.length === 4) m.T.push(q[0], q[1], q[2], q[0], q[2], q[3]); else m.T.push(q[0], q[1], q[2]);
  }
  m.W = ids.map((v) => mh.W[v].slice());
  m.ids = ids;
  return m;
}

// ------------------------------------------------------------------ skeleton
export function skeleton(mh, P) {
  const jp = (name) => { const a = mh.skel.joints[name]; const p = [0, 0, 0]; for (const i of a) { p[0] += P[i * 3]; p[1] += P[i * 3 + 1]; p[2] += P[i * 3 + 2]; } return V.mul(p, 1 / a.length); };
  const bones = mh.boneNames.map((name, i) => {
    const b = mh.skel.bones[name];
    return { name, i, parent: b.parent ? mh.bid[b.parent] : -1, head: jp(b.head), tail: jp(b.tail) };
  });
  // order: parents first
  const order = []; const done = new Set();
  const visit = (b) => { if (done.has(b.i)) return; if (b.parent >= 0) visit(bones[b.parent]); done.add(b.i); order.push(b.i); };
  bones.forEach(visit);
  const byName = Object.fromEntries(bones.map((b) => [b.name, b]));
  return { bones, order, byName };
}

/**
 * Forward kinematics. spec[name] = list or single op, applied in order after the parent's rotation:
 *   { dir: [x,y,z] }            aim the bone (carried rest direction -> dir), shortest arc
 *   { twist: a }                rotate about the bone's current direction
 *   { rot: [ax, ay, az], a }    rotate about a world axis
 *   { frame: [restA, restB, toA, toB] } map rest vectors (carried by parent) to targets
 *   { q }                       raw world quaternion pre-multiplied
 * root offset: spec.$move = [x,y,z]
 */
export function fk(sk, spec) {
  const R = [], H = [];
  for (const i of sk.order) {
    const b = sk.bones[i];
    let r = b.parent >= 0 ? R[b.parent].slice() : Q.id();
    if (b.parent >= 0) { const pb = sk.bones[b.parent]; H[i] = V.add(H[b.parent], Q.rot(R[b.parent], V.sub(b.head, pb.head))); }
    else H[i] = V.add(b.head, spec.$move || [0, 0, 0]);
    let ops = spec[b.name]; if (ops && !Array.isArray(ops)) ops = [ops];
    for (const op of ops || []) {
      const cur = Q.rot(r, V.sub(b.tail, b.head));
      if (op.dir) r = Q.mul(Q.arc(cur, op.dir), r);
      if (op.frame) { const [ra, rb, ta, tb] = op.frame; r = Q.mul(Q.align(Q.rot(r, ra), Q.rot(r, rb), ta, tb), r); }
      if (op.rot) r = Q.mul(Q.axis(op.rot, op.a), r);
      if (op.raxis) r = Q.mul(Q.axis(Q.rot(r, op.raxis), op.a), r);
      if (op.twist) r = Q.mul(Q.axis(Q.rot(r, V.sub(b.tail, b.head)), op.twist), r);
      if (op.q) r = Q.mul(op.q, r);
      if (op.world) r = op.world.slice();
    }
    R[i] = Q.norm(r);
  }
  return { R, H, tail: (i) => V.add(H[i], Q.rot(R[i], V.sub(sk.bones[i].tail, sk.bones[i].head))) };
}

/** dual-quaternion skinning of mesh m (with W) by pose */
export function skin(m, sk, pose) {
  const dq = sk.bones.map((b, i) => {
    const q = pose.R[i]; if (!q) return null;
    const t = V.sub(pose.H[i], Q.rot(q, b.head));
    const d = Q.mul([t[0], t[1], t[2], 0], q).map((x) => x * 0.5);
    return [q, d];
  });
  const out = m.clone();
  for (let v = 0; v < m.nv; v++) {
    const L = m.W[v]; if (!L || !L.length) continue;
    let b0 = [0, 0, 0, 0], b1 = [0, 0, 0, 0], ref = null;
    // dominant bone first for sign reference
    let mi = 1; for (let k = 3; k < L.length; k += 2) if (L[k] > L[mi]) mi = k;
    ref = dq[L[mi - 1]][0];
    for (let k = 0; k < L.length; k += 2) {
      const [q, d] = dq[L[k]]; let w = L[k + 1];
      if (q[0] * ref[0] + q[1] * ref[1] + q[2] * ref[2] + q[3] * ref[3] < 0) w = -w;
      for (let c = 0; c < 4; c++) { b0[c] += q[c] * w; b1[c] += d[c] * w; }
    }
    const l = Math.hypot(...b0); b0 = b0.map((x) => x / l); b1 = b1.map((x) => x / l);
    const p = [m.P[v * 3], m.P[v * 3 + 1], m.P[v * 3 + 2]];
    const r = Q.rot(b0, p);
    const tq = Q.mul(b1, Q.conj(b0)); // translation = 2 * dual * conj(real)
    out.P[v * 3] = r[0] + 2 * tq[0]; out.P[v * 3 + 1] = r[1] + 2 * tq[1]; out.P[v * 3 + 2] = r[2] + 2 * tq[2];
  }
  return out;
}

/** two-bone IK: from root position a, lengths l1 l2, reach target t with the middle joint toward pole. Returns [dir1, dir2]. */
export function ik2(a, l1, l2, t, pole) {
  const d = V.sub(t, a); let L = V.len(d); const dn = V.norm(d);
  L = Math.min(L, (l1 + l2) * 0.9995);
  const cosA = (l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), A = Math.acos(Math.max(-1, Math.min(1, cosA)));
  const pn = V.norm(V.sub(pole, V.mul(dn, V.dot(pole, dn))));
  const d1 = V.add(V.mul(dn, Math.cos(A)), V.mul(pn, Math.sin(A)));
  const mid = V.add(a, V.mul(d1, l1));
  const d2 = V.norm(V.sub(V.add(a, V.mul(dn, L)), mid));
  return [d1, d2, mid];
}
