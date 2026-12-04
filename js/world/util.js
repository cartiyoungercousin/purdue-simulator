// Shared helpers for the world module: hashing, polygon maths, chunked geometry batching, LOD registry.
import * as THREE from 'three';

export const yieldFrame = () => new Promise((r) => setTimeout(r));

// ---------- deterministic hashing ----------
export function hash1(n) {
  n = Math.imul(n | 0, 0x27d4eb2d) ^ 0x165667b1;
  n = Math.imul(n ^ (n >>> 15), 0x85ebca6b);
  n = Math.imul(n ^ (n >>> 13), 0xc2b2ae35);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
export function hash2(x, z) {
  return hash1(Math.imul(Math.round(x * 10) | 0, 73856093) ^ Math.imul(Math.round(z * 10) | 0, 19349663));
}
export function rng(seed) {
  let a = (Math.floor(seed * 4294967296) ^ 0x9e3779b9) >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- polygon helpers (flat [x0,z0,x1,z1,...]) ----------
export function signedArea(p) {
  let a = 0;
  const n = p.length;
  for (let i = 0; i < n; i += 2) {
    const j = (i + 2) % n;
    a += p[i] * p[j + 1] - p[j] * p[i + 1];
  }
  return a / 2;
}
export function reversed(p) {
  const o = new Array(p.length);
  for (let i = 0, n = p.length / 2; i < n; i++) { o[2 * i] = p[2 * (n - 1 - i)]; o[2 * i + 1] = p[2 * (n - 1 - i) + 1]; }
  return o;
}
// Ensure CCW in the (x,z) plane treated as (x,y): outward normal of edge d is (dz,-dx).
export function ccw(p) { return signedArea(p) >= 0 ? p : reversed(p); }
export function cw(p) { return signedArea(p) <= 0 ? p : reversed(p); }

// Remove consecutive duplicates / near-collinear points.
export function cleanRing(p, eps = 0.05) {
  const out = [];
  const n = p.length / 2;
  for (let i = 0; i < n; i++) {
    const x = p[2 * i], z = p[2 * i + 1];
    const m = out.length;
    if (m && Math.abs(out[m - 2] - x) < eps && Math.abs(out[m - 1] - z) < eps) continue;
    out.push(x, z);
  }
  while (out.length >= 4 && Math.abs(out[0] - out[out.length - 2]) < eps && Math.abs(out[1] - out[out.length - 1]) < eps) out.length -= 2;
  return out;
}

export function centroid(p) {
  let a = 0, cx = 0, cz = 0;
  const n = p.length;
  for (let i = 0; i < n; i += 2) {
    const j = (i + 2) % n;
    const f = p[i] * p[j + 1] - p[j] * p[i + 1];
    a += f; cx += (p[i] + p[j]) * f; cz += (p[i + 1] + p[j + 1]) * f;
  }
  if (Math.abs(a) < 1e-6) {
    let sx = 0, sz = 0;
    for (let i = 0; i < n; i += 2) { sx += p[i]; sz += p[i + 1]; }
    return [sx / (n / 2), sz / (n / 2)];
  }
  return [cx / (3 * a), cz / (3 * a)];
}

export function pointInRing(x, z, p) {
  let inside = false;
  for (let i = 0, n = p.length, j = n - 2; i < n; j = i, i += 2) {
    const xi = p[i], zi = p[i + 1], xj = p[j], zj = p[j + 1];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
export function pointInPoly(x, z, p, holes) {
  if (!pointInRing(x, z, p)) return false;
  if (holes) for (const h of holes) if (pointInRing(x, z, h)) return false;
  return true;
}
export function bbox(p) {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < p.length; i += 2) {
    const x = p[i], z = p[i + 1];
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z;
  }
  return [x0, z0, x1, z1];
}

// Offset a ring (CCW) outward by d (negative = inward) with mitre limit. Returns new flat array.
export function offsetRing(p, d, limit = 2.5) {
  const n = p.length / 2;
  const out = new Array(p.length);
  for (let i = 0; i < n; i++) {
    const ip = (i - 1 + n) % n, inx = (i + 1) % n;
    let ax = p[2 * i] - p[2 * ip], az = p[2 * i + 1] - p[2 * ip + 1];
    let bx = p[2 * inx] - p[2 * i], bz = p[2 * inx + 1] - p[2 * i + 1];
    const la = Math.hypot(ax, az) || 1, lb = Math.hypot(bx, bz) || 1;
    ax /= la; az /= la; bx /= lb; bz /= lb;
    // outward normals
    const n0x = az, n0z = -ax, n1x = bz, n1z = -bx;
    let mx = n0x + n1x, mz = n0z + n1z;
    const ml = Math.hypot(mx, mz);
    if (ml < 1e-4) { mx = n0x; mz = n0z; } else { mx /= ml; mz /= ml; }
    let s = 1 / Math.max(0.2, mx * n0x + mz * n0z);
    if (s > limit) s = limit;
    out[2 * i] = p[2 * i] + mx * d * s;
    out[2 * i + 1] = p[2 * i + 1] + mz * d * s;
  }
  return out;
}

export function triangulate(p, holes) {
  const contour = [];
  for (let i = 0; i < p.length; i += 2) contour.push(new THREE.Vector2(p[i], p[i + 1]));
  const hv = [];
  if (holes) for (const h of holes) {
    if (h.length < 6) continue;
    const a = [];
    for (let i = 0; i < h.length; i += 2) a.push(new THREE.Vector2(h[i], h[i + 1]));
    hv.push(a);
  }
  let tris;
  try { tris = THREE.ShapeUtils.triangulateShape(contour, hv); } catch { tris = []; }
  const pts = contour.concat(...hv);
  return { pts, tris };
}

// ---------- spatial grid for points / items ----------
export class Grid {
  constructor(cell = 50) { this.cell = cell; this.map = new Map(); }
  key(ix, iz) { return ix * 73856093 ^ iz * 19349663; }
  add(x, z, item) {
    const k = this.key(Math.floor(x / this.cell), Math.floor(z / this.cell));
    let a = this.map.get(k);
    if (!a) this.map.set(k, (a = []));
    a.push(item);
  }
  addBox(x0, z0, x1, z1, item) {
    const c = this.cell;
    for (let ix = Math.floor(x0 / c); ix <= Math.floor(x1 / c); ix++)
      for (let iz = Math.floor(z0 / c); iz <= Math.floor(z1 / c); iz++) {
        const k = this.key(ix, iz);
        let a = this.map.get(k);
        if (!a) this.map.set(k, (a = []));
        a.push(item);
      }
  }
  query(x, z, r, fn) {
    const c = this.cell;
    for (let ix = Math.floor((x - r) / c); ix <= Math.floor((x + r) / c); ix++)
      for (let iz = Math.floor((z - r) / c); iz <= Math.floor((z + r) / c); iz++) {
        const a = this.map.get(this.key(ix, iz));
        if (a) for (let i = 0; i < a.length; i++) if (fn(a[i]) === true) return true;
      }
    return false;
  }
}

// Distance from point to segment (squared) + param.
export function segDist2(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const l2 = dx * dx + dz * dz;
  let t = l2 > 0 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const qx = ax + dx * t - px, qz = az + dz * t - pz;
  return qx * qx + qz * qz;
}

// ---------- geometry batching ----------
// A Batch accumulates triangles with position/normal/uv (+ optional color and extra attributes).
export class Batch {
  constructor(extra = {}) {
    this.pos = []; this.nor = []; this.uv = []; this.col = null; this.idx = [];
    this.extra = {};
    for (const k in extra) this.extra[k] = { size: extra[k], data: [] };
    this.n = 0;
  }
  // v: [x,y,z], nrm: [x,y,z], uv: [u,v], col: [r,g,b] | null, ex: {name: [..]}
  vert(x, y, z, nx, ny, nz, u, v, col, ex) {
    this.pos.push(x, y, z); this.nor.push(nx, ny, nz); this.uv.push(u, v);
    if (col) { if (!this.col) this.col = []; this.col.push(col[0], col[1], col[2]); }
    for (const k in this.extra) { const E = this.extra[k]; const e = ex && ex[k]; if (e) for (let i = 0; i < E.size; i++) E.data.push(e[i] || 0); else for (let i = 0; i < E.size; i++) E.data.push(0); }
    return this.n++;
  }
  tri(a, b, c) { this.idx.push(a, b, c); }
  quad(a, b, c, d) { this.idx.push(a, b, c, a, c, d); }
  get empty() { return this.idx.length === 0; }
  toGeometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    if (this.col && this.col.length === this.pos.length) g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    for (const k in this.extra) {
      const e = this.extra[k];
      if (e.data.length === this.n * e.size) g.setAttribute(k, new THREE.Float32BufferAttribute(e.data, e.size));
    }
    g.setIndex(this.n > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

// Chunked batches: get(matKey, x, z) returns the Batch for that material in the chunk containing (x,z).
export class ChunkedBatches {
  constructor(size, extra = {}) { this.size = size; this.extra = extra; this.map = new Map(); }
  get(mat, x, z) {
    const ix = Math.floor(x / this.size), iz = Math.floor(z / this.size);
    const key = mat + '|' + ix + '|' + iz;
    let b = this.map.get(key);
    if (!b) { b = new Batch(this.extra); b.mat = mat; this.map.set(key, b); }
    return b;
  }
  // Build meshes; materials: {matKey: material}; returns array of meshes (added to parent).
  build(parent, materials, opts = {}, lod = null) {
    const out = [];
    for (const b of this.map.values()) {
      if (b.empty) continue;
      const m = materials[b.mat];
      if (!m) continue;
      const mesh = new THREE.Mesh(b.toGeometry(), m);
      mesh.castShadow = !!(typeof opts.cast === 'function' ? opts.cast(b.mat) : opts.cast);
      mesh.receiveShadow = opts.receive !== false;
      mesh.matrixAutoUpdate = false;
      if (opts.renderOrder) mesh.renderOrder = opts.renderOrder(b.mat) || 0;
      mesh.updateMatrix();
      parent.add(mesh);
      if (lod) lod.addMesh(mesh);
      out.push(mesh);
    }
    this.map.clear();
    return out;
  }
}

// Distance culling registry for static chunk meshes.
export class LodRegistry {
  constructor() { this.items = []; }
  addMesh(mesh, extra = 0) {
    const s = mesh.geometry.boundingSphere;
    if (!s) return;
    this.items.push({ mesh, x: s.center.x, z: s.center.z, r: s.radius + extra });
  }
  update(px, pz, dist) {
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];
      const dx = it.x - px, dz = it.z - pz;
      const lim = dist + it.r;
      it.mesh.visible = dx * dx + dz * dz < lim * lim;
    }
  }
}

export function cleanName(n) {
  if (!n) return null;
  let s = String(n).trim();
  let code = '';
  const m = s.match(/^(.*?)\s*\(([A-Z0-9]{2,6})\)\s*$/);
  if (m) { s = m[1]; code = m[2]; }
  // "Haas (Felix) Hall" -> "Felix Haas Hall"
  const m2 = s.match(/^([A-Z][\w.'’-]*)\s+\(([^)]+)\)\s+(.+)$/);
  if (m2) s = `${m2[2]} ${m2[1]} ${m2[3]}`;
  return code ? `${s} · ${code}` : s;
}

// Distance-culled instanced set (hi only): add() matrices up front, update() re-bins the visible ones.
export class CullSet {
  constructor(geo, mat, cap) {
    this.geo = geo; this.mat = mat; this.cap = Math.max(1, cap); this.n = 0;
    this.xs = new Float32Array(this.cap); this.zs = new Float32Array(this.cap);
    this.mats = new Float32Array(this.cap * 16); this.cols = new Float32Array(this.cap * 3);
  }
  add(m4, color, x, z) {
    if (this.n >= this.cap) return;
    const i = this.n++;
    m4.toArray(this.mats, i * 16);
    this.cols[3 * i] = color.r; this.cols[3 * i + 1] = color.g; this.cols[3 * i + 2] = color.b;
    this.xs[i] = x; this.zs[i] = z;
  }
  finalize(parent, cast = false) {
    if (!this.n) return null;
    const m = new THREE.InstancedMesh(this.geo, this.mat, this.n);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.n * 3), 3);
    m.count = 0; m.frustumCulled = false; m.castShadow = cast; m.receiveShadow = true;
    parent.add(m);
    this.mesh = m;
    return m;
  }
  update(px, pz, dist) {
    if (!this.mesh) return;
    const d2 = dist * dist, M = this.mesh.instanceMatrix.array, C = this.mesh.instanceColor.array;
    let k = 0;
    for (let i = 0; i < this.n; i++) {
      const dx = this.xs[i] - px, dz = this.zs[i] - pz;
      if (dx * dx + dz * dz > d2) continue;
      for (let j = 0; j < 16; j++) M[k * 16 + j] = this.mats[i * 16 + j];
      C[3 * k] = this.cols[3 * i]; C[3 * k + 1] = this.cols[3 * i + 1]; C[3 * k + 2] = this.cols[3 * i + 2];
      k++;
    }
    this.mesh.count = k;
    this.mesh.instanceMatrix.needsUpdate = true; this.mesh.instanceColor.needsUpdate = true;
  }
}
